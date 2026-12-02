import {
  CategoryLearner,
  AUTO_APPLY_CONFIDENCE,
  SUGGEST_CONFIDENCE,
  planRecurringMaintenance,
  generatePayments,
  calculateSpendingPlan,
  buildRiskPlan,
  calculateSpendingBaseline,
  categorize as ruleCategorize,
  commonWords,
  merchantNoiseWords,
  merchantKey,
  cleanMerchantName,
  effectivePriority,
  PRIORITY_LABELS,
  type SpendingPlan,
  type RiskPlan,
} from '@ledgr/core';
import type { BudgetDatabase } from './database';
import type { Transaction, RecurringItem, RecurringPayment, Category, CategoryRule, BillPriority } from '../shared/types';

/**
 * Self-maintaining money features: learned categories, recurring upkeep,
 * safe-to-spend-until-payday and account freshness.
 */

export interface CategorySuggestion {
  categoryId: string;
  confidence: number;
  source: 'merchant' | 'keywords' | 'rule';
  reason: string;
}

export interface ReviewGroup {
  merchant: string;
  /** Example raw description */
  sample: string;
  transactionIds: string[];
  count: number;
  /** Sum of amounts (cents, negative for spending) */
  total: number;
  latestDate: Date;
  suggestion: CategorySuggestion | null;
}

export interface MaintenanceSummary {
  datesRolledForward: number;
  paymentsMatched: number;
  paymentsRetired: number;
  amountsUpdated: Array<{ itemId: string; name: string; previous: number; amount: number }>;
  possibleDuplicates: Array<{ itemIds: [string, string]; name: string }>;
}

export interface AccountFreshness {
  accountId: string;
  name: string;
  type: string;
  lastTransactionDate: Date | null;
  daysSinceLastTransaction: number | null;
  stale: boolean;
}

export interface SpendingPlanSettings {
  /** Accounts counted as spendable; empty = all checking accounts */
  accountIds: string[];
  /** Cents to always keep */
  cushion: number;
}

export interface SpendingPlanResult {
  plan: SpendingPlan;
  risk: RiskPlan | null;
  settings: SpendingPlanSettings;
  /** Money in accounts not counted as spendable (savings), and owed on cards */
  setAside: number;
  owedOnCards: number;
  everydaySpendingPerDay: number;
  bills: Array<{ recurringItemId: string; name: string; amount: number; priority: BillPriority; priorityLabel: string; isDefault: boolean }>;
}

const LEARNER_TTL_MS = 60_000;
const STALE_DAYS: Record<string, number> = { checking: 14, credit: 35, savings: 60 };
const DAY_MS = 86_400_000;

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export class MoneyServices {
  private learner: CategoryLearner | null = null;
  private learnerBuiltAt = 0;
  private noiseWords: Set<string> | null = null;

  constructor(
    private db: BudgetDatabase,
    private getTransactions: () => Transaction[],
    private getRecurringItems: () => RecurringItem[],
  ) {}

  // ---------------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------------

  /** Call when categories change so suggestions learn immediately. */
  invalidateLearner(): void {
    this.learner = null;
  }

  private uncategorizedId(categories: Category[]): string | undefined {
    return categories.find(c => c.name.toLowerCase() === 'uncategorized')?.id;
  }

  private getLearner(): CategoryLearner {
    if (this.learner && Date.now() - this.learnerBuiltAt < LEARNER_TTL_MS) return this.learner;
    const transactions = this.getTransactions();
    const categories = this.db.getCategories();
    const uncategorized = this.uncategorizedId(categories);
    this.learner = CategoryLearner.train(transactions, uncategorized ? [uncategorized] : [], commonWords(transactions));
    this.noiseWords = merchantNoiseWords(transactions);
    this.learnerBuiltAt = Date.now();
    return this.learner;
  }

  private getNoiseWords(): Set<string> {
    if (!this.noiseWords) this.getLearner();
    return this.noiseWords ?? new Set();
  }

  /**
   * Best category for a transaction. Your own history for this merchant wins
   * over rules (it reflects your corrections); rules win over word guesses.
   */
  suggest(description: string, amount: number, rules?: CategoryRule[], categoryNames?: Map<string, string>): CategorySuggestion | null {
    const names = categoryNames ?? new Map(this.db.getCategories().map(c => [c.id, c.name]));
    const prediction = this.getLearner().predict(description, amount, id => names.get(id) ?? 'that category');
    if (prediction && prediction.source === 'merchant' && prediction.confidence >= AUTO_APPLY_CONFIDENCE) {
      return { categoryId: prediction.categoryId, confidence: prediction.confidence, source: 'merchant', reason: prediction.reason };
    }
    const allRules = rules ?? this.db.getCategoryRules();
    const ruleCategory = ruleCategorize(description, allRules);
    if (ruleCategory) {
      const rule = allRules.find(r => r.categoryId === ruleCategory);
      return {
        categoryId: ruleCategory,
        confidence: 0.95,
        source: 'rule',
        reason: rule ? `Matches your rule "${rule.pattern}"` : 'Matches one of your rules',
      };
    }
    if (prediction && prediction.confidence >= SUGGEST_CONFIDENCE) {
      return { categoryId: prediction.categoryId, confidence: prediction.confidence, source: prediction.source, reason: prediction.reason };
    }
    return null;
  }

  /** Category to file a newly imported transaction under, or null to leave for review. */
  categorizeForImport(description: string, amount: number, rules: CategoryRule[]): { categoryId: string; source: 'rule' | 'auto' } | null {
    const s = this.suggest(description, amount, rules);
    if (!s || s.confidence < AUTO_APPLY_CONFIDENCE) return null;
    return { categoryId: s.categoryId, source: s.source === 'rule' ? 'rule' : 'auto' };
  }

  suggestMany(items: Array<{ description: string; amount: number }>): Array<CategorySuggestion | null> {
    const rules = this.db.getCategoryRules();
    const names = new Map(this.db.getCategories().map(c => [c.id, c.name]));
    const cache = new Map<string, CategorySuggestion | null>();
    return items.map(({ description, amount }) => {
      const key = `${description}|${amount > 0 ? '+' : '-'}`;
      if (!cache.has(key)) cache.set(key, this.suggest(description, amount, rules, names));
      return cache.get(key) ?? null;
    });
  }

  private needsReview(t: Transaction, uncategorized?: string): boolean {
    return !t.isHidden && !t.isInternalTransfer && (!t.categoryId || t.categoryId === uncategorized);
  }

  /** Uncategorised transactions grouped by merchant, biggest first, with a suggestion each. */
  getReviewGroups(): ReviewGroup[] {
    const transactions = this.getTransactions();
    const categories = this.db.getCategories();
    const uncategorized = this.uncategorizedId(categories);
    const noise = this.getNoiseWords();
    const groups = new Map<string, ReviewGroup>();
    for (const t of transactions) {
      if (!this.needsReview(t, uncategorized)) continue;
      const key = `${merchantKey(t.description) || t.description}|${t.amount > 0 ? '+' : '-'}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          merchant: cleanMerchantName(t.description, noise),
          sample: t.description,
          transactionIds: [],
          count: 0,
          total: 0,
          latestDate: new Date(t.date),
          suggestion: null,
        };
        groups.set(key, g);
      }
      g.transactionIds.push(t.id);
      g.count++;
      g.total += t.amount;
      if (new Date(t.date) > g.latestDate) g.latestDate = new Date(t.date);
    }
    const list = [...groups.values()];
    const suggestions = this.suggestMany(list.map(g => ({ description: g.sample, amount: g.total })));
    list.forEach((g, i) => { g.suggestion = suggestions[i]; });
    return list.sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  }

  /** File every review item the learner is confident about. */
  autoCategorize(): { updated: number } {
    let updated = 0;
    for (const g of this.getReviewGroups()) {
      if (!g.suggestion || g.suggestion.confidence < AUTO_APPLY_CONFIDENCE) continue;
      updated += this.db.bulkUpdateCategoryByIds(g.transactionIds, g.suggestion.categoryId, g.suggestion.source === 'rule' ? 'rule' : 'auto');
    }
    if (updated) this.invalidateLearner();
    return { updated };
  }

  /** Category quality for the Rules screen: rules you keep overriding by hand */
  getRuleHealth(): Array<{ ruleId: string; pattern: string; matches: number; disagreements: number }> {
    const rules = this.db.getCategoryRules();
    // Your categories (manual, or legacy with no recorded source), not ones automation set
    const transactions = this.getTransactions().filter(
      t => t.categoryId && t.categorySource !== 'rule' && t.categorySource !== 'auto'
    );
    const out: Array<{ ruleId: string; pattern: string; matches: number; disagreements: number }> = [];
    for (const rule of rules) {
      let matches = 0;
      let disagreements = 0;
      for (const t of transactions) {
        if (ruleCategorize(t.description, [rule]) === null) continue;
        matches++;
        if (t.categoryId !== rule.categoryId) disagreements++;
      }
      if (disagreements >= 3 && disagreements >= matches * 0.3) out.push({ ruleId: rule.id, pattern: rule.pattern, matches, disagreements });
    }
    return out.sort((a, b) => b.disagreements - a.disagreements);
  }

  // ---------------------------------------------------------------------------
  // Recurring upkeep
  // ---------------------------------------------------------------------------

  private allPayments(): RecurringPayment[] {
    return this.db.getAllRecurringPayments();
  }

  /**
   * Roll dates forward, create expected payments, match them to transactions,
   * keep amounts current, and retire long-gone "overdue" entries.
   */
  maintainRecurring(): MaintenanceSummary {
    const items = this.getRecurringItems();
    const transactions = this.getTransactions();
    const noise = merchantNoiseWords(transactions);

    // Pass 1: dates first, so payments are generated from the right place
    const first = planRecurringMaintenance({ items, payments: this.allPayments(), transactions });
    for (const u of first.nextOccurrenceUpdates) {
      this.db.updateRecurringItem(u.itemId, { nextOccurrence: u.nextOccurrence });
    }
    const rolled = this.getRecurringItems();
    generatePayments({
      getActiveRecurringItems: () => rolled.filter(item => item.enableReminders && item.isActive),
      getPaymentsForItem: (itemId: string) => this.db.getRecurringPayments(itemId),
      createPayment: payment => this.db.createRecurringPayment(payment),
      updatePayment: (id, updates) => { this.db.updateRecurringPayment(id, updates); },
    });

    // Pass 2: match payments (including the ones just generated)
    const plan = planRecurringMaintenance({ items: rolled, payments: this.allPayments(), transactions });
    for (const m of plan.paymentMatches) {
      this.db.updateRecurringPayment(m.paymentId, { status: 'paid', transactionId: m.transactionId, paidDate: m.paidDate });
    }
    for (const id of plan.stalePaymentIds) {
      this.db.updateRecurringPayment(id, { status: 'skipped' });
    }
    const amountsUpdated: MaintenanceSummary['amountsUpdated'] = [];
    for (const u of plan.amountUpdates) {
      const item = rolled.find(i => i.id === u.itemId);
      if (!item || item.isEncrypted) continue; // encrypted amounts are edited through the item form
      this.db.updateRecurringItem(u.itemId, { amount: u.amount });
      amountsUpdated.push({ itemId: u.itemId, name: cleanMerchantName(item.description, noise), previous: u.previous, amount: u.amount });
    }

    return {
      datesRolledForward: first.nextOccurrenceUpdates.length,
      paymentsMatched: plan.paymentMatches.length,
      paymentsRetired: plan.stalePaymentIds.length,
      amountsUpdated,
      possibleDuplicates: plan.possibleDuplicates,
    };
  }

  /** Effective priority per recurring item (the user's choice, or a guess) */
  getPriorities(): Record<string, { priority: BillPriority; isDefault: boolean }> {
    const names = new Map(this.db.getCategories().map(c => [c.id, c.name]));
    const out: Record<string, { priority: BillPriority; isDefault: boolean }> = {};
    for (const item of this.getRecurringItems()) {
      out[item.id] = { priority: effectivePriority(item, names), isDefault: !item.priority };
    }
    return out;
  }

  /** Readable names for recurring items, keyed by id */
  getDisplayNames(descriptions: string[]): string[] {
    const noise = this.getNoiseWords();
    return descriptions.map(d => cleanMerchantName(d, noise));
  }

  // ---------------------------------------------------------------------------
  // Safe to spend until payday
  // ---------------------------------------------------------------------------

  getSpendingPlanSettings(): SpendingPlanSettings {
    let accountIds: string[] = [];
    try {
      accountIds = JSON.parse(this.db.getSetting('spendingPlan.accountIds', '[]'));
    } catch { /* default */ }
    const cushion = Number(this.db.getSetting('spendingPlan.cushion', '10000'));
    return { accountIds: Array.isArray(accountIds) ? accountIds : [], cushion: Number.isFinite(cushion) ? cushion : 10000 };
  }

  setSpendingPlanSettings(settings: Partial<SpendingPlanSettings>): SpendingPlanSettings {
    if (settings.accountIds) this.db.setSetting('spendingPlan.accountIds', JSON.stringify(settings.accountIds));
    if (settings.cushion !== undefined) this.db.setSetting('spendingPlan.cushion', String(Math.max(0, Math.round(settings.cushion))));
    return this.getSpendingPlanSettings();
  }

  getSpendingPlan(
    accounts: Array<{ id: string; name: string; type: string; balance: number }>,
    options: { lookbackDays?: number } = {}
  ): SpendingPlanResult {
    const settings = this.getSpendingPlanSettings();
    const chosen = settings.accountIds.length
      ? accounts.filter(a => settings.accountIds.includes(a.id))
      : accounts.filter(a => a.type === 'checking');
    const spendable = chosen.length ? chosen : accounts.filter(a => a.type !== 'credit');
    const spendableIds = new Set(spendable.map(a => a.id));

    const items = this.getRecurringItems();
    const transactions = this.getTransactions();
    const categories = this.db.getCategories();
    const categoryNames = new Map(categories.map(c => [c.id, c.name]));
    const noise = merchantNoiseWords(transactions);

    const scopedItems = items.filter(i => i.isActive && (i.accountId == null || spendableIds.has(i.accountId)));
    const baseline = calculateSpendingBaseline(
      transactions.filter(t => spendableIds.has(t.accountId)),
      scopedItems,
      {
        lookbackDays: options.lookbackDays ?? 90,
        // Card payments and savings sweeps leave these accounts too
        includeInternalTransfers: true,
        categoryTypes: Object.fromEntries(categories.map(c => [c.id, c.type])),
      }
    );
    const everyday = Math.max(0, Math.round(baseline.variableExpenseDaily - baseline.variableIncomeDaily));

    const today = startOfToday();
    const itemsById = new Map(items.map(i => [i.id, i]));
    const duePayments = this.allPayments()
      .filter(p => (p.status === 'pending' || p.status === 'overdue') && !p.transactionId && new Date(p.dueDate) <= today)
      .filter(p => {
        const item = itemsById.get(p.recurringItemId);
        return item && item.isActive && (item.accountId == null || spendableIds.has(item.accountId));
      })
      .map(p => ({
        recurringItemId: p.recurringItemId,
        description: itemsById.get(p.recurringItemId)!.description,
        amount: Math.abs(p.amount),
        dueDate: new Date(p.dueDate),
      }));

    const plan = calculateSpendingPlan({
      accounts: spendable.map(a => ({ id: a.id, name: a.name, balance: a.balance })),
      recurringItems: items,
      duePayments,
      everydaySpendingPerDay: everyday,
      cushion: settings.cushion,
      categoryNames,
      ignoreWords: noise,
    });

    const risk = plan.status === 'shortfall' ? buildRiskPlan(plan, settings.cushion) : null;

    const bills = scopedItems
      .filter(i => i.amount < 0)
      .map(i => {
        const priority = effectivePriority(i, categoryNames);
        return {
          recurringItemId: i.id,
          name: cleanMerchantName(i.description, noise),
          amount: Math.abs(i.amount),
          priority,
          priorityLabel: PRIORITY_LABELS[priority],
          isDefault: !i.priority,
        };
      });

    return {
      plan,
      risk,
      settings,
      setAside: accounts.filter(a => !spendableIds.has(a.id) && a.type !== 'credit').reduce((s, a) => s + a.balance, 0),
      owedOnCards: accounts.filter(a => a.type === 'credit').reduce((s, a) => s + Math.min(0, a.balance), 0),
      everydaySpendingPerDay: everyday,
      bills,
    };
  }

  // ---------------------------------------------------------------------------
  // Data freshness
  // ---------------------------------------------------------------------------

  getAccountFreshness(accounts: Array<{ id: string; name: string; type: string }>): AccountFreshness[] {
    const latest = new Map<string, number>();
    const counts = new Map<string, number>();
    for (const t of this.db.getTransactionDateSummary()) {
      latest.set(t.accountId, t.latest);
      counts.set(t.accountId, t.count);
    }
    const today = startOfToday().getTime();
    return accounts.map(a => {
      const last = latest.get(a.id);
      const days = last != null ? Math.floor((today - last) / DAY_MS) : null;
      const limit = STALE_DAYS[a.type] ?? 30;
      return {
        accountId: a.id,
        name: a.name,
        type: a.type,
        lastTransactionDate: last != null ? new Date(last) : null,
        daysSinceLastTransaction: days,
        // Only accounts with real history can be "stale"
        stale: days != null && days > limit && (counts.get(a.id) ?? 0) >= 10,
      };
    });
  }
}
