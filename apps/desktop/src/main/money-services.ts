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
  buildBillHistory,
  buildBillEstimator,
  makeRecurringAmountFn,
  summarizeEquityIncome,
  findEquityStandInItems,
  findEquityDeposits,
  buildEquityPattern,
  equitySourceKey,
  DEFAULT_ESPP_TERMS,
  buildManualRsuSchedule,
  eatOutSwaps,
  compareHealthPlans,
  healthAccountLimits,
  planW4Adjustment,
  expectedRefundFromHistory,
  type ManualGrantInput,
  type EsppTerms,
  type EatOutSwaps,
  type HealthPlan,
  type HealthComparison,
  type W4Plan,
  splitEsppDeposits,
  projectEsppPurchases,
  findPaycheckItem,
  compareToHouseholds,
  findOpportunities,
  planDuplicateRepair,
  benchmarkKeyForCategory,
  merchantSimilarity,
  detectPriceIncrease,
  planNextDollar,
  calculateFreedom,
  payByYear,
  taxCheckup,
  sideIncomeSetAside,
  extraPrincipalOptions,
  refinanceBreakEven,
  type BillHistoryPoint,
  type Debt,
  type NextDollarStep,
  type FreedomResult,
  type PayYear,
  type TaxCheckup,
  type AmortizationResult,
  type ExtraPrincipalResult,
  type RefinanceResult,
  BLS_CE_2025,
  householdSizeKey,
  type EsppProjection,
  type Opportunity,
  type HouseholdComparison,
  projectRsuDeposits,
  backtestRsu,
  withholdingFractions,
  transferLagDays,
  unvestedSharesByYear,
  possibleNextGrant,
  type RsuSchedule,
  type BillEstimator,
  type RecurringAmountFn,
  type EquityIncomeSummary,
  type ForecastExtras,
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
  /** estimated = usage-based bill set to the estimate for its next due date */
  amountsUpdated: Array<{ itemId: string; name: string; previous: number; amount: number; estimated: boolean }>;
  possibleDuplicates: Array<{ itemIds: [string, string]; name: string }>;
}

export interface BillEstimateView {
  kind: 'fixed' | 'seasonal' | 'recent';
  /** Positive cents expected at the next occurrence */
  nextAmount: number;
  nextDate: Date;
  low: number;
  high: number;
  explanation: string;
  /** Typical error when this method predicted past bills (0..1) */
  backtestError: number | null;
  historySize: number;
}

/** Stock-income settings: where deposits come from, ESPP plan terms */
export interface EquitySettings {
  /** Words the user added to find deposits (e.g. "FIDELITY") */
  extraSources: string[];
  /** Sources the user said aren't stock income */
  excludedSources: Array<{ key: string; label: string }>;
  esppDiscount: number;
  esppLookback: boolean;
}

export interface ManualGrantSettings {
  symbol: string;
  grantDate: Date;
  totalShares: number;
  firstVest: Date;
  everyMonths: number;
  vestCount: number;
}

export interface EquityView {
  source: string;
  /** Every source counted */
  sources: Array<{ key: string; label: string }>;
  settings: EquitySettings;
  accountName: string;
  last12: number;
  prior12: number | null;
  growth: number;
  spread: number;
  upcoming: Array<{ date: Date; expected: number; low: number; high: number; lastYear: number }>;
  expectedNext12: number;
  lowNext12: number;
  highNext12: number;
  backtestTotalError: number | null;
  byQuarter: Array<{ quarter: string; amount: number }>;
  recentDeposits: Array<{ date: Date; amount: number }>;
  standInItems: Array<{ id: string; name: string; amount: number; frequency: string }>;
  rsu: {
    /** etrade = imported export; manual = entered by hand */
    origin: 'etrade' | 'manual';
    manualGrants: ManualGrantSettings[];
    /** Withholding the user set (manual schedules), else null */
    withholdingRate: number | null;
    symbol: string;
    importedAt: Date;
    /** Dollars per share used for projections */
    price: number;
    priceSource: 'export' | 'market';
    priceAsOf: Date;
    /** Share of each vest sold to cover taxes (0..1) */
    withheldShare: number;
    grants: Array<{ grantDate: Date; granted: number; unvested: number; endsOn: Date | null }>;
    sharesByYear: Array<{ year: number; shares: number }>;
    backtest: Array<{ vestDate: Date; error: number }>;
    /** A grant like recent ones, if the yearly grant is still to come: shown, never counted */
    possibleGrant: { expectedGrantDate: Date; shares: number; firstVest: Date; valueNext12: number } | null;
  } | null;
  espp: EsppView | null;
}

export interface EsppView {
  /** Months purchases happen (0 = January) */
  purchaseMonths: number[];
  /** contribution = from your entered amount; recent = from your latest purchases */
  basis: 'contribution' | 'recent';
  contributionPerPaycheck: number | null;
  paychecksPerPeriod: number;
  /** Positive cents per purchase period (entered x paychecks, or inferred) */
  contributionPerPeriod: number;
  /** Share sold for taxes, learned when contributions are known */
  taxShare: number;
  recentPurchases: Array<{ date: Date; amount: number }>;
}

export interface StoredRsuSchedule extends RsuSchedule {
  origin?: 'etrade' | 'manual';
  manualGrants?: ManualGrantSettings[];
  symbol: string;
  importedAt: Date;
  price: number;
  priceSource: 'export' | 'market';
  priceAsOf: Date;
}

export interface EatOutSettings {
  /** Share of visits to swap for a home version (0..1) */
  swapShare: number;
  /** Home version's cost as a share of the restaurant price (0..1) */
  homeCostShare: number;
}

export interface W4Settings {
  /** Refund expected with today's withholding (cents; negative = owe); null = use history */
  expectedRefund: number | null;
  cushion: number;
  currentStep3: number;
  currentStep4c: number;
}

export interface W4View {
  settings: W4Settings;
  /** Refund suggested by your history (smaller of the last two years) */
  fromHistory: number | null;
  /** The refund used: entered, or from history */
  expectedRefund: number | null;
  paychecksPerYear: number;
  plan: W4Plan | null;
}

export interface HealthSettings {
  plans: HealthPlan[];
  coverage: 'self' | 'family';
  federalRate: number;
  stateRate: number;
  stateTaxesHsa: boolean;
  payrollDeduction: boolean;
  /** Expected eligible costs (cents); null = from your healthcare spending */
  expectedCosts: number | null;
  /** Merchant keys left out of the estimate (not eligible, e.g. gym or cosmetic) */
  excludedMerchants: string[];
}

export interface HealthView {
  settings: HealthSettings;
  limits: { year: number; hsa: number; fsa: number; fsaCarryover: number };
  /** Healthcare spending, last 12 months, by merchant (largest first) */
  merchants: Array<{ key: string; name: string; amount: number; excluded: boolean }>;
  /** Sum of the merchants not left out */
  fromSpending: number;
  expectedCosts: number;
  comparison: HealthComparison | null;
}

export interface CashFlowSummary {
  months: number;
  windowStart: Date;
  windowEnd: Date;
  monthlyIncome: number;
  monthlySpending: number;
  /** Filed as Transfer/Savings etc.: moved, not spent (shown separately everywhere) */
  monthlyTransfers: number;
  spending: Array<{ categoryId: string; name: string; monthly: number }>;
  essentialsMonthly: number;
  uncategorizedMonthly: number;
  subscriptionsMonthly: number;
  cardInterestLast6: number;
  sideIncomeLast12: number;
  savings: Array<{ name: string; balance: number; interestLast12: number }>;
  /** Imported-twice rows left out of these numbers until the repair is run */
  duplicatesPending: number;
}

export interface GrowthProfileSettings {
  employerMatchPct: number | null;
  contributionPct: number | null;
  hsaEligible: boolean | null;
  investedBalance: number | null;
  realReturn: number;
  filingStatus: string | null;
  /** Mortgage principal + interest per month (cents), without escrow */
  mortgagePrincipalAndInterest: number | null;
  refiRate: number | null;
  refiTermMonths: number | null;
  refiCosts: number | null;
}

export interface GrowthView {
  profile: GrowthProfileSettings;
  /** What Ledgr still needs to know */
  unknowns: string[];
  cashFlow: {
    months: number;
    monthlyIncome: number;
    monthlySpending: number;
    monthlyTransfers: number;
    /** Income minus spending minus transfers */
    monthlySurplus: number;
    essentialsMonthly: number;
    emergencyFund: number;
  };
  duplicatesPending: number;
  /** Checking money not needed before payday (only when nothing is tight) */
  idleCash: number;
  nextDollar: NextDollarStep[];
  freedom: FreedomResult;
  payYears: PayYear[];
  tax: TaxCheckup | null;
  w4: W4View;
  sideIncome: { income: number; low: number; high: number } | null;
  eatOut: EatOutSwaps & { settings: EatOutSettings };
  health: HealthView;
  mortgage: {
    name: string;
    balance: number;
    rate: number;
    statedPayment: number;
    principalAndInterest: number | null;
    base: AmortizationResult | null;
    extraOptions: ExtraPrincipalResult[];
    refinance: RefinanceResult | null;
  } | null;
}

export interface OpportunitiesResult {
  household: { size: number | null; pets: number | null };
  months: number;
  windowStart: Date;
  windowEnd: Date;
  monthlyIncome: number;
  monthlySpending: number;
  comparison: HouseholdComparison[];
  opportunities: Opportunity[];
  highYieldRate: number;
  benchmark: { year: number; source: string; url: string; typicalIncome: number | null };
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
  expectedEquity: Array<{ date: Date; expected: number; low: number; high: number }>;
  /** When spending money runs short, whether savings can cover it */
  savingsBackup: SavingsBackup | null;
}

export interface SavingsBackup {
  /** Savings is already part of safe-to-spend; this is just the move to make */
  alreadyCounted?: boolean;
  /** Positive cents in savings (accounts not counted as spendable) */
  available: number;
  /** Amount to move into checking to cover bills and usual spending until payday */
  needed: number;
  /** Move it before this date (the first day checking would dip below your cushion) */
  moveBy: Date | null;
  covers: boolean;
  accountNames: string[];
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
  private estimators: Map<string, BillEstimator> | null = null;
  private estimatorsBuiltAt = 0;
  private equity: { summary: EquityIncomeSummary | null; builtAt: number } | null = null;
  private espp: EsppProjection | null = null;
  private equityKinds: Map<string, 'rsu' | 'espp' | 'other'> | null = null;
  private billHistories: Map<string, BillHistoryPoint[]> | null = null;
  private dupCache: { ids: Set<string>; builtAt: number } | null = null;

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
  // Variable (usage-based) bill amounts
  // ---------------------------------------------------------------------------

  invalidateEstimates(): void {
    this.estimators = null;
    this.equity = null;
    this.dupCache = null;
  }

  // ---------------------------------------------------------------------------
  // Stock-plan income (RSU vests, ESPP sales transferred from the brokerage)
  // ---------------------------------------------------------------------------

  // ---- Imported RSU vesting schedule (E*TRADE export), kept in settings ----

  getRsuSchedule(): StoredRsuSchedule | null {
    try {
      const raw = JSON.parse(this.db.getSetting('equity.rsuSchedule', 'null'));
      if (!raw) return null;
      return {
        ...raw,
        grants: raw.grants.map((g: { grantDate: number }) => ({ ...g, grantDate: new Date(g.grantDate) })),
        vests: raw.vests.map((v: { date: number }) => ({ ...v, date: new Date(v.date) })),
        importedAt: new Date(raw.importedAt),
        priceAsOf: new Date(raw.priceAsOf),
        origin: raw.origin ?? 'etrade',
        manualGrants: (raw.manualGrants ?? []).map((g: ManualGrantSettings) => ({ ...g, grantDate: new Date(g.grantDate), firstVest: new Date(g.firstVest) })),
      };
    } catch {
      return null;
    }
  }

  /** Replace the stored schedule (re-imports replace, never merge) */
  saveRsuSchedule(schedule: RsuSchedule, price: { price: number; source: 'export' | 'market'; asOf: Date }): StoredRsuSchedule {
    const symbol = schedule.grants.find(g => g.unvested > 0)?.symbol ?? schedule.grants[schedule.grants.length - 1]?.symbol ?? '';
    const stored: StoredRsuSchedule = { origin: 'etrade', ...schedule, symbol, importedAt: new Date(), price: price.price, priceSource: price.source, priceAsOf: price.asOf };
    this.db.setSetting('equity.rsuSchedule', JSON.stringify({
      ...stored,
      grants: stored.grants.map(g => ({ ...g, grantDate: g.grantDate.getTime() })),
      vests: stored.vests.map(v => ({ ...v, date: v.date.getTime() })),
      importedAt: stored.importedAt.getTime(),
      priceAsOf: stored.priceAsOf.getTime(),
    }));
    this.invalidateEstimates();
    return stored;
  }

  /** Grants entered by hand (brokers without a supported export) */
  saveManualRsuSchedule(grants: ManualGrantSettings[], withholdingRate: number | null, price: { price: number; source: 'export' | 'market'; asOf: Date }): StoredRsuSchedule {
    const clean: ManualGrantInput[] = grants
      .filter(g => g.symbol && g.totalShares > 0 && g.vestCount > 0 && g.everyMonths > 0)
      .map(g => ({ ...g, grantDate: new Date(g.grantDate), firstVest: new Date(g.firstVest) }));
    const schedule = buildManualRsuSchedule(clean, { withholdingRate });
    return this.saveRsuSchedule({ ...schedule, origin: 'manual', manualGrants: clean } as StoredRsuSchedule, price);
  }

  setRsuPrice(price: number, source: 'export' | 'market'): void {
    const s = this.getRsuSchedule();
    if (s) this.saveRsuSchedule(s, { price, source, asOf: new Date() });
  }

  clearRsuSchedule(): void {
    this.db.setSetting('equity.rsuSchedule', 'null');
    this.invalidateEstimates();
  }

  private jsonSetting<T>(key: string, fallback: T): T {
    try {
      const v = JSON.parse(this.db.getSetting(key, ''));
      return v ?? fallback;
    } catch {
      return fallback;
    }
  }

  getEquitySettings(): EquitySettings {
    const discount = Number(this.db.getSetting('espp.discount', ''));
    return {
      extraSources: this.jsonSetting<string[]>('equity.extraSources', []),
      excludedSources: this.jsonSetting<Array<{ key: string; label: string }>>('equity.excludedSources', []),
      esppDiscount: Number.isFinite(discount) && discount >= 0 && discount <= 0.5 && this.db.getSetting('espp.discount', '') !== ''
        ? discount : DEFAULT_ESPP_TERMS.discount,
      esppLookback: this.db.getSetting('espp.lookback', 'yes') !== 'no',
    };
  }

  setEquitySettings(p: { extraSources?: string[]; excludeSource?: { key: string; label: string }; includeSource?: string; esppDiscount?: number | null; esppLookback?: boolean }): EquitySettings {
    const cur = this.getEquitySettings();
    if (p.extraSources) {
      const words = [...new Set(p.extraSources.map(w => w.trim()).filter(w => w.length >= 2 && w.length <= 60))].slice(0, 20);
      this.db.setSetting('equity.extraSources', JSON.stringify(words));
    }
    if (p.excludeSource && !cur.excludedSources.some(e => e.key === p.excludeSource!.key)) {
      this.db.setSetting('equity.excludedSources', JSON.stringify([...cur.excludedSources, p.excludeSource]));
    }
    if (p.includeSource) {
      this.db.setSetting('equity.excludedSources', JSON.stringify(cur.excludedSources.filter(e => e.key !== p.includeSource)));
    }
    if (p.esppDiscount !== undefined) {
      this.db.setSetting('espp.discount', p.esppDiscount == null ? '' : String(Math.min(0.5, Math.max(0, p.esppDiscount))));
    }
    if (p.esppLookback !== undefined) this.db.setSetting('espp.lookback', p.esppLookback ? 'yes' : 'no');
    this.invalidateEstimates();
    return this.getEquitySettings();
  }

  private equityMatch(): { pattern: RegExp; excludeSources: string[] } {
    const st = this.getEquitySettings();
    return { pattern: buildEquityPattern(st.extraSources), excludeSources: st.excludedSources.map(e => e.key) };
  }

  private esppTerms(): EsppTerms {
    const st = this.getEquitySettings();
    return { discount: st.esppDiscount, lookback: st.esppLookback };
  }

  getEquitySummary(): EquityIncomeSummary | null {
    if (this.equity && Date.now() - this.equity.builtAt < LEARNER_TTL_MS) return this.equity.summary;
    const transactions = this.getTransactions();
    const schedule = this.getRsuSchedule();
    const match = this.equityMatch();
    let summary = summarizeEquityIncome(transactions, match);
    this.espp = null;
    this.equityKinds = null;
    if (summary) {
      const all = findEquityDeposits(transactions, match.pattern, match.excludeSources)?.deposits ?? summary.deposits;
      // 1. RSU sales: deposits that follow a vest in the imported schedule (calculated exactly)
      const vestTimes = schedule ? [...new Set(schedule.vests.map(v => v.date.getTime()))] : [];
      const isVestDeposit = (d: { date: Date }) => vestTimes.some(t => d.date.getTime() >= t && d.date.getTime() - t <= 14 * DAY_MS);
      const rsuIds = new Set(all.filter(isVestDeposit).map(d => d.id));
      const horizon = Date.now() + 365 * DAY_MS;
      const rsu = schedule
        ? projectRsuDeposits(schedule, schedule.price, {
          lagDays: transferLagDays(vestTimes.filter(t => t < Date.now()).map(t => new Date(t)), all.map(d => d.date)),
        })
          .filter(p => p.date.getTime() <= horizon)
          .map(p => ({ date: p.date, expected: p.expected, low: p.low, high: p.high, lastYear: 0, kind: 'rsu' as const, shares: p.shares, netShares: p.netShares }))
        : [];

      // 2. ESPP purchases: from your contributions (or latest purchases), not last year
      const nonVest = all.filter(d => !rsuIds.has(d.id));
      const split = splitEsppDeposits(nonVest);
      const espp = split.purchaseMonths.length
        ? projectEsppPurchases(nonVest, { contributionPerPeriod: this.esppContributionPerPeriod(split.purchaseMonths.length), terms: this.esppTerms() })
        : null;
      this.espp = espp;
      const esppIds = new Set((espp?.purchases ?? []).map(p => p.id));
      this.equityKinds = new Map(all.map(d => [d.id, rsuIds.has(d.id) ? 'rsu' as const : esppIds.has(d.id) ? 'espp' as const : 'other' as const]));

      // 3. Anything else (vest deposits without a schedule, small transfers): learned by month
      const residual = summarizeEquityIncome(transactions.filter(t => !rsuIds.has(t.id) && !esppIds.has(t.id)), match);
      const learned = (residual?.upcoming ?? []).map(u => ({ ...u, kind: 'learned' as const }));

      if (schedule || espp) {
        const upcoming = [...rsu, ...(espp?.upcoming ?? []), ...learned].sort((a, b) => a.date.getTime() - b.date.getTime());
        summary = {
          ...summary,
          upcoming,
          expectedNext12: upcoming.reduce((s, u) => s + u.expected, 0),
          lowNext12: upcoming.reduce((s, u) => s + u.low, 0),
          highNext12: upcoming.reduce((s, u) => s + u.high, 0),
        };
      }
    }
    this.equity = { summary, builtAt: Date.now() };
    return summary;
  }

  // ---- ESPP contribution (entered by the user; otherwise inferred) ----

  /** Cents withheld from each paycheck for the ESPP, if entered */
  getEsppContributionPerPaycheck(): number | null {
    const v = Number(this.db.getSetting('espp.contributionPerPaycheck', ''));
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  setEsppContributionPerPaycheck(cents: number | null): void {
    this.db.setSetting('espp.contributionPerPaycheck', cents && cents > 0 ? String(Math.round(cents)) : '');
    this.invalidateEstimates();
  }

  /** Paychecks per year, from the main paycheck's schedule (default every 2 weeks) */
  private paychecksPerYear(): number {
    const pay = findPaycheckItem(this.getRecurringItems());
    return pay?.frequency === 'weekly' ? 52 : pay?.frequency === 'monthly' ? 12 : 26;
  }

  /** Contributions per purchase period, from the entered amount per paycheck */
  private esppContributionPerPeriod(purchasesPerYear: number): number | null {
    const perPaycheck = this.getEsppContributionPerPaycheck();
    if (!perPaycheck || purchasesPerYear <= 0) return null;
    return Math.round(perPaycheck * (this.paychecksPerYear() / purchasesPerYear));
  }

  /** Recurring items standing in for stock deposits (e.g. "Bonus Q1"); replaced by the learned estimate */
  getEquityStandInIds(): Set<string> {
    const summary = this.getEquitySummary();
    if (!summary) return new Set();
    return new Set(findEquityStandInItems(this.getRecurringItems(), summary.deposits, this.equityMatch().pattern));
  }

  /** Expected stock deposits for a forecast of these accounts */
  getForecastExtras(accountIds: string[], start: Date, end: Date): ForecastExtras | undefined {
    const summary = this.getEquitySummary();
    if (!summary) return undefined;
    const inScope = accountIds.includes(summary.accountId);
    return {
      flows: inScope
        ? summary.upcoming
          .filter(u => u.date >= start && u.date <= end)
          .map(u => ({
            date: u.date,
            description: u.kind === 'rsu' ? `Expected RSU vest (${u.netShares ?? ''} shares after tax)` : u.kind === 'espp' ? 'Expected ESPP purchase' : 'Expected stock deposit',
            amount: u.expected,
            categoryId: null,
            source: 'trend' as const,
            // Error band in the forecast roughly matches the year-over-year spread
            confidence: Math.max(0.2, 1 - summary.spread * 3),
          }))
        : [],
      excludeTransactionIds: new Set(summary.deposits.map(d => d.id)),
      excludeRecurringItemIds: this.getEquityStandInIds(),
    };
  }

  getEquityView(): EquityView | null {
    const summary = this.getEquitySummary();
    if (!summary) return null;
    const noise = this.getNoiseWords();
    const standIns = this.getEquityStandInIds();
    const items = this.getRecurringItems().filter(i => standIns.has(i.id));
    // Totals by calendar quarter, oldest first
    const quarters = new Map<string, number>();
    for (const d of summary.deposits) {
      const key = `${d.date.getFullYear()} Q${Math.floor(d.date.getMonth() / 3) + 1}`;
      quarters.set(key, (quarters.get(key) ?? 0) + d.amount);
    }
    const accounts = new Map(this.db.getAccounts().map(a => [a.id, a.name]));
    const labels = new Map<string, string>();
    for (const t of this.getTransactions()) {
      if (t.amount <= 0) continue;
      const key = equitySourceKey(t.description);
      if (summary.sources.includes(key) && !labels.has(key)) labels.set(key, cleanMerchantName(t.description, noise));
    }
    return {
      source: cleanMerchantName(summary.source, noise),
      sources: summary.sources.map(key => ({ key, label: labels.get(key) ?? key })),
      settings: this.getEquitySettings(),
      accountName: accounts.get(summary.accountId) ?? '',
      last12: summary.last12,
      prior12: summary.prior12,
      growth: summary.growth,
      spread: summary.spread,
      upcoming: summary.upcoming,
      expectedNext12: summary.expectedNext12,
      lowNext12: summary.lowNext12,
      highNext12: summary.highNext12,
      backtestTotalError: summary.backtestTotalError,
      byQuarter: [...quarters].map(([quarter, amount]) => ({ quarter, amount })),
      recentDeposits: summary.deposits.slice(-8).reverse().map(d => ({ date: d.date, amount: d.amount })),
      standInItems: items.map(i => ({ id: i.id, name: i.description, amount: i.amount, frequency: i.frequency })),
      rsu: this.getRsuView(summary),
      espp: this.espp
        ? {
          purchaseMonths: this.espp.purchaseMonths,
          basis: this.espp.basis,
          contributionPerPaycheck: this.getEsppContributionPerPaycheck(),
          paychecksPerPeriod: Math.round(this.paychecksPerYear() / Math.max(1, this.espp.purchaseMonths.length)),
          contributionPerPeriod: this.espp.contributionPerPeriod,
          taxShare: this.espp.taxShare,
          recentPurchases: this.espp.purchases.slice(-4).reverse().map(p => ({ date: p.date, amount: p.amount })),
        }
        : null,
    };
  }

  private getRsuView(summary: EquityIncomeSummary): EquityView['rsu'] {
    const s = this.getRsuSchedule();
    if (!s) return null;
    const deposits = summary.deposits.map(d => ({ date: d.date, amount: d.amount }));
    const backtest = backtestRsu(s, deposits, new Date(Date.now() - 365 * DAY_MS));
    const { overall } = withholdingFractions(s);
    const lastVestByGrant = new Map<string, Date>();
    for (const v of s.vests) {
      const prev = lastVestByGrant.get(v.grantNumber);
      if (!prev || v.date > prev) lastVestByGrant.set(v.grantNumber, v.date);
    }
    const next = possibleNextGrant(s);
    let possibleGrant: NonNullable<EquityView['rsu']>['possibleGrant'] = null;
    if (next) {
      const perVest = next.shares / (next.vestsPerYear * 3);
      let vestsInYear = 0;
      for (let k = 0; k < 4; k++) {
        const d = new Date(next.firstVest.getFullYear(), next.firstVest.getMonth() + (12 / next.vestsPerYear) * k, next.firstVest.getDate());
        if (d.getTime() <= Date.now() + 365 * DAY_MS) vestsInYear++;
      }
      possibleGrant = {
        expectedGrantDate: next.expectedGrantDate,
        shares: next.shares,
        firstVest: next.firstVest,
        valueNext12: Math.round(perVest * vestsInYear * (1 - overall) * s.price * 100),
      };
    }
    return {
      origin: s.origin ?? 'etrade',
      manualGrants: s.manualGrants ?? [],
      withholdingRate: s.withholdingRate ?? null,
      symbol: s.symbol,
      importedAt: s.importedAt,
      price: s.price,
      priceSource: s.priceSource,
      priceAsOf: s.priceAsOf,
      withheldShare: overall,
      grants: s.grants
        .filter(g => g.unvested > 0)
        .map(g => ({ grantDate: g.grantDate, granted: g.granted, unvested: g.unvested, endsOn: lastVestByGrant.get(g.grantNumber) ?? null })),
      sharesByYear: unvestedSharesByYear(s),
      backtest: backtest.map(b => ({ vestDate: b.vestDate, error: b.error })),
      possibleGrant,
    };
  }

  /** Turn off the fixed items the learned estimate replaces (they can be turned back on) */
  retireEquityStandIns(): { retired: number } {
    let retired = 0;
    for (const id of this.getEquityStandInIds()) {
      if (this.db.updateRecurringItem(id, { isActive: false })) retired++;
    }
    this.invalidateEstimates();
    return { retired };
  }

  /** One estimator per active recurring item with enough history */
  private getEstimators(): Map<string, BillEstimator> {
    if (this.estimators && Date.now() - this.estimatorsBuiltAt < LEARNER_TTL_MS) return this.estimators;
    const transactions = this.getTransactions();
    const noise = merchantNoiseWords(transactions);
    const linkedByItem = new Map<string, Set<string>>();
    for (const p of this.allPayments()) {
      if (!p.transactionId) continue;
      const set = linkedByItem.get(p.recurringItemId) ?? new Set<string>();
      set.add(p.transactionId);
      linkedByItem.set(p.recurringItemId, set);
    }
    const map = new Map<string, BillEstimator>();
    const histories = new Map<string, BillHistoryPoint[]>();
    for (const item of this.getRecurringItems()) {
      if (!item.isActive) continue;
      const history = buildBillHistory(item, transactions, { linkedTransactionIds: linkedByItem.get(item.id), ignoreWords: noise });
      histories.set(item.id, history);
      const est = buildBillEstimator(history, item.frequency);
      if (est) map.set(item.id, est);
    }
    this.estimators = map;
    this.billHistories = histories;
    this.estimatorsBuiltAt = Date.now();
    return map;
  }

  /** Signed per-occurrence amount for projections (variable bills estimated by date) */
  getAmountFn(): RecurringAmountFn {
    return makeRecurringAmountFn(this.getEstimators());
  }

  private variableItemIds(): Set<string> {
    return new Set([...this.getEstimators()].filter(([, e]) => e.kind !== 'fixed').map(([id]) => id));
  }

  /** How each recurring item's amount is estimated, for display */
  getBillEstimates(): Record<string, BillEstimateView> {
    const out: Record<string, BillEstimateView> = {};
    const estimators = this.getEstimators();
    for (const item of this.getRecurringItems()) {
      const e = estimators.get(item.id);
      if (!e) continue;
      const nextDate = new Date(item.nextOccurrence);
      out[item.id] = {
        kind: e.kind,
        nextAmount: e.kind === 'fixed' ? Math.abs(item.amount) : e.amountOn(nextDate),
        nextDate,
        low: e.low,
        high: e.high,
        explanation: e.explanation,
        backtestError: e.backtestError,
        historySize: e.historySize,
      };
    }
    return out;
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
    // Amounts: fixed bills follow their latest payments; usage-based bills show
    // the estimate for their next due date (projections estimate every date)
    this.invalidateEstimates();
    const estimators = this.getEstimators();
    const amountsUpdated: MaintenanceSummary['amountsUpdated'] = [];
    const setAmount = (item: RecurringItem, amount: number, estimated: boolean) => {
      if (item.isEncrypted) return; // encrypted amounts are edited through the item form
      if (Math.abs(amount - item.amount) < 100) return;
      this.db.updateRecurringItem(item.id, { amount });
      amountsUpdated.push({ itemId: item.id, name: cleanMerchantName(item.description, noise), previous: item.amount, amount, estimated });
    };
    const handled = new Set<string>();
    for (const item of rolled) {
      const est = estimators.get(item.id);
      if (!item.isActive || !est || est.kind === 'fixed') continue;
      handled.add(item.id);
      setAmount(item, Math.sign(item.amount || -1) * est.amountOn(new Date(item.nextOccurrence)), true);
    }
    for (const u of plan.amountUpdates) {
      const item = rolled.find(i => i.id === u.itemId);
      if (!item || handled.has(item.id)) continue;
      setAmount(item, u.amount, false);
    }
    // Open reminders for usage-based bills carry the estimate for their own due date
    for (const p of this.allPayments()) {
      if ((p.status !== 'pending' && p.status !== 'overdue') || p.transactionId) continue;
      const item = rolled.find(i => i.id === p.recurringItemId);
      const est = item && estimators.get(item.id);
      if (!item || !est || est.kind === 'fixed') continue;
      const amount = Math.sign(item.amount || -1) * est.amountOn(new Date(p.dueDate));
      if (Math.abs(amount - p.amount) >= 100) this.db.updateRecurringPayment(p.id, { amount });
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

  /**
   * When savings is counted in the plan, bills and everyday spending still
   * leave checking: how much to move there, and by when, so it doesn't run dry.
   */
  private checkingTransfer(
    inPlan: Array<{ name: string; type: string; balance: number }>,
    plan: SpendingPlan,
    cushion: number,
    everydayPerDay: number
  ): SavingsBackup | null {
    const checking = inPlan.filter(a => a.type === 'checking');
    const savings = inPlan.filter(a => a.type === 'savings' && a.balance > 0);
    if (!checking.length || !savings.length) return null;

    // Same walk as the plan (usual spending counts from payday), checking only
    let balance = checking.reduce((s, a) => s + a.balance, 0);
    let low = balance;
    let moveBy: Date | null = null;
    let next = 0;
    for (const day = new Date(plan.today); day <= plan.horizonEnd; day.setDate(day.getDate() + 1)) {
      while (next < plan.flows.length && plan.flows[next].date <= day) balance += plan.flows[next++].amount;
      if (plan.nextPayday && day >= plan.nextPayday.date) balance -= everydayPerDay;
      low = Math.min(low, balance);
      if (!moveBy && balance < cushion) moveBy = new Date(day);
    }
    if (!moveBy) return null;

    const available = savings.reduce((s, a) => s + a.balance, 0);
    const needed = Math.ceil((cushion - low) / 5000) * 5000; // round up to $50
    return { available, needed, moveBy, covers: available >= needed, accountNames: savings.map(a => a.name), alreadyCounted: true };
  }

  getSpendingPlan(
    accounts: Array<{ id: string; name: string; type: string; balance: number }>,
    options: { lookbackDays?: number } = {}
  ): SpendingPlanResult {
    const settings = this.getSpendingPlanSettings();
    const chosen = settings.accountIds.length
      ? accounts.filter(a => settings.accountIds.includes(a.id))
      : accounts;
    const spendable = chosen.length ? chosen : accounts;
    const spendableIds = new Set(spendable.map(a => a.id));

    const items = this.getRecurringItems();
    const transactions = this.getTransactions();
    const categories = this.db.getCategories();
    const categoryNames = new Map(categories.map(c => [c.id, c.name]));
    const noise = merchantNoiseWords(transactions);

    const equity = this.getEquitySummary();
    const equityStandIns = this.getEquityStandInIds();
    const scopedItems = items.filter(i =>
      i.isActive && (i.accountId == null || spendableIds.has(i.accountId)) && !equityStandIns.has(i.id));
    const amountFor = this.getAmountFn();
    const baseline = calculateSpendingBaseline(
      transactions.filter(t => spendableIds.has(t.accountId)),
      scopedItems,
      {
        lookbackDays: options.lookbackDays ?? 90,
        // With every account in view, moves between them net out. Otherwise
        // card payments and savings sweeps do leave the accounts in view.
        includeInternalTransfers: spendable.length < accounts.length,
        categoryTypes: Object.fromEntries(categories.map(c => [c.id, c.type])),
        amountFor,
        excludeTransactionIds: equity ? new Set(equity.deposits.map(d => d.id)) : undefined,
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

    const settledPayments = this.allPayments()
      .filter(p => p.status === 'paid' || p.status === 'skipped' || p.transactionId)
      .map(p => ({ recurringItemId: p.recurringItemId, dueDate: new Date(p.dueDate) }));

    const plan = calculateSpendingPlan({
      accounts: spendable.map(a => ({ id: a.id, name: a.name, balance: a.balance })),
      recurringItems: items,
      duePayments,
      settledPayments,
      everydaySpendingPerDay: everyday,
      cushion: settings.cushion,
      categoryNames,
      ignoreWords: noise,
      amountFor,
      variableItemIds: this.variableItemIds(),
      excludeRecurringItemIds: equityStandIns,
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

    // Money is only "tight" if savings can't cover the gap
    const reserveAccounts = accounts.filter(a => !spendableIds.has(a.id) && a.type !== 'credit' && a.balance > 0);
    const available = reserveAccounts.reduce((s, a) => s + a.balance, 0);
    let savingsBackup: SavingsBackup | null = this.checkingTransfer(spendable, plan, settings.cushion, everyday);
    if (!savingsBackup && plan.status !== 'healthy' && available > 0) {
      const gap = Math.max(0, plan.usualSpendingUntilPayday - plan.safeToSpend);
      const needed = Math.ceil(gap / 5000) * 5000; // round up to $50
      savingsBackup = {
        available,
        needed,
        moveBy: plan.breakdown.firstShortDate,
        covers: available >= needed,
        accountNames: reserveAccounts.map(a => a.name),
      };
    }

    const equityInView = equity && spendableIds.has(equity.accountId)
      ? equity.upcoming.filter(u => u.date <= plan.horizonEnd)
      : [];
    return {
      plan,
      risk,
      // Expected stock deposits in the plan window: shown, never counted until they arrive
      expectedEquity: equityInView.map(u => ({ date: u.date, expected: u.expected, low: u.low, high: u.high })),
      savingsBackup,
      settings,
      setAside: accounts.filter(a => !spendableIds.has(a.id) && a.type !== 'credit').reduce((s, a) => s + a.balance, 0),
      // Cards in the plan are already subtracted from the starting balance
      owedOnCards: accounts.filter(a => !spendableIds.has(a.id) && a.type === 'credit').reduce((s, a) => s + Math.min(0, a.balance), 0),
      everydaySpendingPerDay: everyday,
      bills,
    };
  }

  // ---------------------------------------------------------------------------
  // Ways to get ahead (opportunities + comparison with similar households)
  // ---------------------------------------------------------------------------

  getHousehold(): { size: number | null; pets: number | null } {
    const size = Number(this.db.getSetting('household.size', ''));
    const pets = Number(this.db.getSetting('household.pets', ''));
    return { size: Number.isFinite(size) && size > 0 ? size : null, pets: Number.isFinite(pets) && pets >= 0 && this.db.getSetting('household.pets', '') !== '' ? pets : null };
  }

  setHousehold(h: { size?: number | null; pets?: number | null }): void {
    if (h.size !== undefined) this.db.setSetting('household.size', h.size && h.size > 0 ? String(Math.round(h.size)) : '');
    if (h.pets !== undefined) this.db.setSetting('household.pets', h.pets != null && h.pets >= 0 ? String(Math.round(h.pets)) : '');
  }

  private getDismissed(): Record<string, number> {
    try {
      const v = JSON.parse(this.db.getSetting('opportunities.dismissed', '{}'));
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  }

  dismissOpportunity(id: string, days = 90): void {
    const d = this.getDismissed();
    d[id] = Date.now() + days * DAY_MS;
    this.db.setSetting('opportunities.dismissed', JSON.stringify(d));
  }

  getHighYieldRate(): number {
    const v = Number(this.db.getSetting('opportunities.highYieldRate', '0.04'));
    return Number.isFinite(v) && v > 0 && v < 0.2 ? v : 0.04;
  }

  setHighYieldRate(rate: number): void {
    if (rate > 0 && rate < 0.2) this.db.setSetting('opportunities.highYieldRate', String(rate));
  }

  // ---- One set of income/spending numbers for every page ----

  /** Transactions the duplicate repair would remove (not yet confirmed): left out of totals */
  private pendingDuplicateIds(): Set<string> {
    if (this.dupCache && Date.now() - this.dupCache.builtAt < LEARNER_TTL_MS) return this.dupCache.ids;
    const encrypted = new Set(this.db.getAccounts().filter(a => a.isEncrypted).map(a => a.id));
    const plan = planDuplicateRepair(this.db.getTransactions().filter(t => !encrypted.has(t.accountId)), {
      referenced: this.db.getReferencedTransactionIds(),
      uncategorizedId: this.uncategorizedId(this.db.getCategories()),
    });
    const ids = new Set(plan.merges.map(m => m.removeId));
    this.dupCache = { ids, builtAt: Date.now() };
    return ids;
  }

  private cleanTransactions(): Transaction[] {
    const dup = this.pendingDuplicateIds();
    return this.getTransactions().filter(t => !dup.has(t.id));
  }

  /**
   * Average monthly income and spending over the last 6 full months. Shared by
   * the Dashboard suggestions and the Grow page so they always agree.
   */
  getCashFlow(accounts: Array<{ id: string; name: string; type: string; balance: number }>): CashFlowSummary {
    const now = new Date();
    const months = 6;
    const windowEnd = new Date(now.getFullYear(), now.getMonth(), 1);
    const windowStart = new Date(now.getFullYear(), now.getMonth() - months, 1);
    const yearAgo = new Date(now.getTime() - 365 * DAY_MS);
    const sixMonthsAgo = new Date(now.getTime() - 183 * DAY_MS);

    const categories = this.db.getCategories();
    const catById = new Map(categories.map(c => [c.id, c]));
    const uncategorizedId = this.uncategorizedId(categories);
    // Money moved rather than spent
    const notSpending = (name: string) => /^(transfer|transfers|savings|credit card payment|investments?)$/i.test(name);

    const equity = this.getEquitySummary();
    const equityIds = new Set((equity?.deposits ?? []).map(d => d.id));
    const transactions = this.cleanTransactions();

    const byCategory = new Map<string, number>();
    let excluded = 0;
    let uncategorized = 0;
    let income = 0;
    let cardInterestLast6 = 0;
    let sideIncomeLast12 = 0;
    for (const t of transactions) {
      if (t.isHidden) continue;
      const d = new Date(t.date);
      const cat = t.categoryId ? catById.get(t.categoryId) : undefined;
      if (t.amount < 0 && d >= sixMonthsAgo && /INTEREST CHARGE|FINANCE CHARGE/i.test(t.description)) cardInterestLast6 += -t.amount;
      if (t.amount > 0 && d >= yearAgo && cat && /freelance|side|self.?employ|1099|consult/i.test(cat.name)) sideIncomeLast12 += t.amount;
      if (t.isInternalTransfer) continue;
      if (d < windowStart || d >= windowEnd) continue;
      const isUncat = !cat || cat.id === uncategorizedId;
      if (t.amount > 0) {
        if (equityIds.has(t.id) || cat?.type === 'income' || (isUncat && !/TRANSFER|TRNSFR/i.test(t.description))) income += t.amount;
        else if (cat && cat.type === 'expense' && !notSpending(cat.name)) {
          byCategory.set(cat.id, (byCategory.get(cat.id) ?? 0) - t.amount); // refund
        }
        continue;
      }
      const spent = -t.amount;
      if (cat && notSpending(cat.name)) { excluded += spent; continue; }
      if (isUncat) uncategorized += spent;
      const key = cat?.id ?? '__none';
      byCategory.set(key, (byCategory.get(key) ?? 0) + spent);
    }
    const spendingTotal = [...byCategory.values()].reduce((s, v) => s + Math.max(0, v), 0);
    const spending = [...byCategory]
      .filter(([id]) => id !== '__none' && id !== uncategorizedId)
      .map(([id, total]) => ({ categoryId: id, name: catById.get(id)?.name ?? 'Other', monthly: Math.round(Math.max(0, total) / months) }));
    const essentials = spending
      .filter(c => ['shelter', 'utilities', 'foodHome', 'healthcare', 'transportation'].includes(benchmarkKeyForCategory(c.name) ?? ''))
      .reduce((s2, c) => s2 + c.monthly, 0);

    const savings = accounts
      .filter(a => a.type === 'savings' && a.balance > 0)
      .map(a => ({
        name: a.name,
        balance: a.balance,
        interestLast12: transactions
          .filter(t => t.accountId === a.id && t.amount > 0 && /INTEREST/i.test(t.description) && new Date(t.date) >= yearAgo)
          .reduce((s2, t) => s2 + t.amount, 0),
      }));

    return {
      months,
      windowStart,
      windowEnd,
      monthlyIncome: Math.round(income / months),
      monthlySpending: Math.round(spendingTotal / months),
      monthlyTransfers: Math.round(excluded / months),
      spending,
      essentialsMonthly: essentials,
      uncategorizedMonthly: Math.round(uncategorized / months),
      subscriptionsMonthly: spending.filter(c => /subscription/i.test(c.name)).reduce((s2, c) => s2 + c.monthly, 0),
      cardInterestLast6,
      sideIncomeLast12,
      savings,
      duplicatesPending: this.pendingDuplicateIds().size,
    };
  }

  /** Fixed-price bills that went up, and bills worth shopping around yearly */
  private billWatch(): { priceIncreases: Array<{ name: string; previous: number; current: number; since: Date; perYear: number }>; shopAround: Array<{ name: string; annualCost: number }> } {
    const estimators = this.getEstimators();
    const histories = this.billHistories ?? new Map();
    const noise = this.getNoiseWords();
    const categories = new Map(this.db.getCategories().map(c => [c.id, c.name]));
    const perYear: Record<string, number> = { weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1, daily: 365 };
    const priceIncreases: Array<{ name: string; previous: number; current: number; since: Date; perYear: number }> = [];
    const shopAround: Array<{ name: string; annualCost: number }> = [];
    for (const item of this.getRecurringItems()) {
      if (!item.isActive || item.amount >= 0) continue;
      const name = cleanMerchantName(item.description, noise);
      const est = estimators.get(item.id);
      const history = histories.get(item.id);
      // Not usage-based bills: those rise and fall with the seasons
      const usageBased = /utilit|electric|water|sewer|trash|garbage|\bgas\b|power|energy|city of|town of|county of/i.test(`${item.description} ${item.categoryId ? categories.get(item.categoryId) ?? '' : ''}`);
      if (est && !usageBased && history) {
        const inc = detectPriceIncrease(history);
        if (inc && inc.since.getTime() > Date.now() - 365 * DAY_MS) {
          priceIncreases.push({ name, previous: inc.previous, current: inc.current, since: inc.since, perYear: (inc.current - inc.previous) * (perYear[item.frequency] ?? 12) });
        }
      }
      const cat = item.categoryId ? categories.get(item.categoryId) ?? '' : '';
      if (/insurance|internet|cable|phone|mobile|wireless|\bins\b|cox|comcast|xfinity|verizon|t-mobile|at&t/i.test(`${item.description} ${cat}`)) {
        shopAround.push({ name, annualCost: Math.abs(item.amount) * (perYear[item.frequency] ?? 12) });
      }
    }
    return { priceIncreases, shopAround };
  }

  getOpportunities(accounts: Array<{ id: string; name: string; type: string; balance: number }>): OpportunitiesResult {
    const household = this.getHousehold();
    const cf = this.getCashFlow(accounts);
    const comparison: HouseholdComparison[] = household.size ? compareToHouseholds(cf.spending, household.size) : [];
    const watch = this.billWatch();
    const all = findOpportunities({
      months: cf.months,
      monthlyIncome: cf.monthlyIncome,
      monthlySpending: cf.monthlySpending,
      comparison,
      householdSize: household.size ?? 0,
      pets: household.pets,
      savings: cf.savings,
      highYieldRate: this.getHighYieldRate(),
      espp: this.espp ? { paychecksPerYear: this.paychecksPerYear(), discount: this.getEquitySettings().esppDiscount } : null,
      uncategorizedMonthly: cf.uncategorizedMonthly,
      subscriptionsMonthly: cf.subscriptionsMonthly,
      excludedMonthly: cf.monthlyTransfers,
      priceIncreases: watch.priceIncreases,
      shopAround: watch.shopAround,
      cardInterestLast6: cf.cardInterestLast6,
    });
    const dismissed = this.getDismissed();
    return {
      household,
      months: cf.months,
      windowStart: cf.windowStart,
      windowEnd: cf.windowEnd,
      monthlyIncome: cf.monthlyIncome,
      monthlySpending: cf.monthlySpending,
      comparison,
      opportunities: all.filter(o => !(dismissed[o.id] && dismissed[o.id] > Date.now())),
      highYieldRate: this.getHighYieldRate(),
      benchmark: {
        year: BLS_CE_2025.year,
        source: BLS_CE_2025.source,
        url: BLS_CE_2025.url,
        typicalIncome: household.size ? BLS_CE_2025.incomeBeforeTaxes[householdSizeKey(household.size)] * 100 : null,
      },
    };
  }

  // ---- Grow page: profile, next dollar, freedom, pay & taxes, mortgage ----

  getGrowthProfile(): GrowthProfileSettings {
    const num = (k: string) => {
      const raw = this.db.getSetting(k, '');
      const v = Number(raw);
      return raw !== '' && Number.isFinite(v) ? v : null;
    };
    const hsa = this.db.getSetting('growth.hsaEligible', '');
    return {
      employerMatchPct: num('growth.employerMatchPct'),
      contributionPct: num('growth.contributionPct'),
      hsaEligible: hsa === '' ? null : hsa === 'yes',
      investedBalance: num('growth.investedBalance'),
      realReturn: num('growth.realReturn') ?? 0.05,
      filingStatus: this.db.getSetting('growth.filingStatus', '') || null,
      mortgagePrincipalAndInterest: num('growth.mortgagePI'),
      refiRate: num('growth.refiRate'),
      refiTermMonths: num('growth.refiTermMonths'),
      refiCosts: num('growth.refiCosts'),
    };
  }

  setGrowthProfile(p: Partial<GrowthProfileSettings>): GrowthProfileSettings {
    const put = (k: string, v: number | string | null | undefined) => {
      if (v === undefined) return;
      this.db.setSetting(k, v === null ? '' : String(v));
    };
    put('growth.employerMatchPct', p.employerMatchPct);
    put('growth.contributionPct', p.contributionPct);
    if (p.hsaEligible !== undefined) put('growth.hsaEligible', p.hsaEligible === null ? null : p.hsaEligible ? 'yes' : 'no');
    put('growth.investedBalance', p.investedBalance);
    if (p.realReturn !== undefined && p.realReturn !== null && p.realReturn > -0.05 && p.realReturn < 0.15) put('growth.realReturn', p.realReturn);
    put('growth.filingStatus', p.filingStatus);
    put('growth.mortgagePI', p.mortgagePrincipalAndInterest);
    put('growth.refiRate', p.refiRate);
    put('growth.refiTermMonths', p.refiTermMonths);
    put('growth.refiCosts', p.refiCosts);
    return this.getGrowthProfile();
  }

  getEatOutSettings(): EatOutSettings {
    const v = this.jsonSetting<Partial<EatOutSettings>>('growth.eatOut', {});
    const share = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : d);
    return { swapShare: share(v.swapShare, 0.5), homeCostShare: share(v.homeCostShare, 0.3) };
  }

  getW4Settings(): W4Settings {
    const v = this.jsonSetting<Partial<W4Settings>>('growth.w4', {});
    const n = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    return {
      expectedRefund: typeof v.expectedRefund === 'number' ? v.expectedRefund : null,
      cushion: Math.max(0, n(v.cushion, 30000)),
      currentStep3: Math.max(0, n(v.currentStep3, 0)),
      currentStep4c: Math.max(0, n(v.currentStep4c, 0)),
    };
  }

  getHealthSettings(): HealthSettings {
    const v = this.jsonSetting<Partial<HealthSettings>>('growth.health', {});
    const rate = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x < 0.6 ? x : d);
    return {
      plans: Array.isArray(v.plans) ? v.plans.slice(0, 3) : [],
      coverage: v.coverage === 'family' ? 'family' : 'self',
      federalRate: rate(v.federalRate, 0.22),
      stateRate: rate(v.stateRate, 0),
      stateTaxesHsa: !!v.stateTaxesHsa,
      payrollDeduction: v.payrollDeduction !== false,
      expectedCosts: typeof v.expectedCosts === 'number' && v.expectedCosts >= 0 ? v.expectedCosts : null,
      excludedMerchants: Array.isArray(v.excludedMerchants) ? v.excludedMerchants : [],
    };
  }

  setGrowthTools(p: { eatOut?: Partial<EatOutSettings>; w4?: Partial<W4Settings>; health?: Partial<HealthSettings> }): void {
    if (p.eatOut) this.db.setSetting('growth.eatOut', JSON.stringify({ ...this.getEatOutSettings(), ...p.eatOut }));
    if (p.w4) this.db.setSetting('growth.w4', JSON.stringify({ ...this.getW4Settings(), ...p.w4 }));
    if (p.health) this.db.setSetting('growth.health', JSON.stringify({ ...this.getHealthSettings(), ...p.health }));
  }

  /** Dining transactions in the cash-flow window (and this month), duplicates left out */
  private getEatOut(cf: CashFlowSummary): GrowthView['eatOut'] {
    const settings = this.getEatOutSettings();
    const dining = new Set(this.db.getCategories().filter(c => benchmarkKeyForCategory(c.name) === 'foodAway').map(c => c.id));
    const rows = this.cleanTransactions()
      .filter(t => !t.isHidden && !t.isInternalTransfer && t.categoryId && dining.has(t.categoryId))
      .map(t => ({ date: new Date(t.date), amount: t.amount, description: t.description }));
    const swaps = eatOutSwaps(rows, {
      windowStart: cf.windowStart,
      windowEnd: cf.windowEnd,
      months: cf.months,
      swapShare: settings.swapShare,
      homeCostShare: settings.homeCostShare,
      ignoreWords: this.getNoiseWords(),
    });
    return { ...swaps, settings };
  }

  private getHealthView(): HealthView {
    const settings = this.getHealthSettings();
    const now = new Date();
    const lim = healthAccountLimits(now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()); // open enrollment plans next year
    const limits = { year: lim.year, hsa: settings.coverage === 'family' ? lim.hsaFamily : lim.hsaSelf, fsa: lim.fsa, fsaCarryover: lim.fsaCarryover };
    const yearAgo = new Date(now.getTime() - 365 * DAY_MS);
    const healthCats = new Set(this.db.getCategories().filter(c => benchmarkKeyForCategory(c.name) === 'healthcare').map(c => c.id));
    const noise = this.getNoiseWords();
    const byMerchant = new Map<string, { name: string; amount: number }>();
    for (const t of this.cleanTransactions()) {
      if (t.isHidden || t.isInternalTransfer || !t.categoryId || !healthCats.has(t.categoryId) || new Date(t.date) < yearAgo) continue;
      const key = merchantKey(t.description).toLowerCase() || t.description.toLowerCase();
      const e = byMerchant.get(key) ?? { name: cleanMerchantName(t.description, noise), amount: 0 };
      e.amount -= t.amount;
      byMerchant.set(key, e);
    }
    const excluded = new Set(settings.excludedMerchants);
    const merchants = [...byMerchant]
      .filter(([, e]) => e.amount > 0)
      .map(([key, e]) => ({ key, name: e.name, amount: e.amount, excluded: excluded.has(key) }))
      .sort((a, b) => b.amount - a.amount);
    const fromSpending = merchants.filter(m => !m.excluded).reduce((s2, m) => s2 + m.amount, 0);
    const expectedCosts = settings.expectedCosts ?? fromSpending;
    const usable = settings.plans.filter(pl => pl.name && pl.outOfPocketMax > 0);
    const comparison = usable.length >= 2
      ? compareHealthPlans({
        plans: usable,
        expectedCosts,
        federalRate: settings.federalRate,
        stateRate: settings.stateRate,
        stateTaxesHsa: settings.stateTaxesHsa,
        payrollDeduction: settings.payrollDeduction,
        hsaLimit: limits.hsa,
        fsaLimit: limits.fsa,
      })
      : null;
    return { settings, limits, merchants: merchants.slice(0, 15), fromSpending, expectedCosts, comparison };
  }

  private getW4View(tax: TaxCheckup | null): W4View {
    const settings = this.getW4Settings();
    const fromHistory = expectedRefundFromHistory(tax);
    const expectedRefund = settings.expectedRefund ?? fromHistory;
    const paychecksPerYear = this.paychecksPerYear();
    const plan = expectedRefund == null ? null : planW4Adjustment({
      expectedRefund,
      cushion: settings.cushion,
      paychecksPerYear,
      currentStep3: settings.currentStep3,
      currentStep4c: settings.currentStep4c,
    });
    return { settings, fromHistory, expectedRefund, paychecksPerYear, plan };
  }

  getGrowth(
    accounts: Array<{ id: string; name: string; type: string; balance: number }>,
    liabilities: Array<{ name: string; type: string; balance: number; interestRate: number; monthlyPayment: number }>
  ): GrowthView {
    const profile = this.getGrowthProfile();
    const cf = this.getCashFlow(accounts);
    const surplus = cf.monthlyIncome - cf.monthlySpending - cf.monthlyTransfers;
    const emergencyFund = cf.savings.reduce((s2, a) => s2 + a.balance, 0);

    // Idle cash: only when checking is healthy (otherwise money should move the other way)
    const plan = this.getSpendingPlan(accounts);
    const savingsIds = new Set(this.db.getAccounts().filter(a => a.type === 'savings').map(a => a.id));
    const idleCash = plan.plan.status === 'healthy' && !plan.savingsBackup
      ? Math.max(0, Math.floor((plan.plan.safeToSpend - plan.plan.usualSpendingUntilPayday - 50000
        - plan.plan.breakdown.accounts.filter(a => savingsIds.has(a.id)).reduce((s, a) => s + a.balance, 0)) / 5000) * 5000)
      : 0;

    const debts: Debt[] = [
      ...liabilities.filter(l => l.balance > 0).map(l => ({ name: l.name, balance: l.balance, rate: l.interestRate ?? null })),
      ...accounts.filter(a => a.type === 'credit' && a.balance < 0).map(a => ({ name: a.name, balance: -a.balance, rate: null })),
    ];
    const nextDollar = planNextDollar({
      profile,
      monthlySurplus: surplus,
      emergencyFund,
      monthlyEssentials: cf.essentialsMonthly,
      debts,
      cardInterestLast6: cf.cardInterestLast6,
      esppFound: !!this.espp,
      esppDiscount: this.getEquitySettings().esppDiscount,
      highYieldRate: this.getHighYieldRate(),
    });

    const freedom = calculateFreedom({
      annualSpending: (cf.monthlySpending + cf.monthlyTransfers) * 12,
      annualSaving: surplus * 12,
      annualIncome: cf.monthlyIncome * 12,
      investedBalance: profile.investedBalance,
      realReturn: profile.realReturn,
    });

    // Pay by year: paychecks + stock deposits by kind (duplicates left out)
    const clean = this.cleanTransactions();
    const paycheckItem = findPaycheckItem(this.getRecurringItems());
    const salaryCats = new Set(this.db.getCategories().filter(c => /salary|payroll|wages|paycheck/i.test(c.name)).map(c => c.id));
    const paychecks = clean
      .filter(t => t.amount > 0 && !t.isHidden && (/PAYROLL|DIRECT DEP|DIR DEP|SALARY/i.test(t.description) ||
        (t.categoryId && salaryCats.has(t.categoryId)) ||
        (paycheckItem && merchantSimilarity(paycheckItem.description, t.description) >= 0.99)))
      .map(t => ({ id: t.id, date: new Date(t.date), amount: t.amount }));
    const kinds = this.equityKinds ?? new Map<string, 'rsu' | 'espp' | 'other'>();
    const cleanIds = new Set(clean.map(t => t.id));
    const stock = (this.getEquitySummary()?.deposits ?? [])
      .filter(d => cleanIds.has(d.id))
      .map(d => ({ id: d.id, date: d.date, amount: d.amount, kind: kinds.get(d.id) ?? ('other' as const) }));
    const payYears = payByYear(paychecks, stock);

    const tax = taxCheckup(clean.map(t => ({ date: new Date(t.date), amount: t.amount, description: t.description })));
    const side = sideIncomeSetAside(cf.sideIncomeLast12);

    // Mortgage: needs the principal-and-interest payment (the bank payment often includes escrow)
    const m = liabilities.find(l => l.type === 'mortgage' && l.balance > 0);
    let mortgage: GrowthView['mortgage'] = null;
    if (m) {
      const pi = profile.mortgagePrincipalAndInterest;
      const extra = pi ? extraPrincipalOptions(m.balance, m.interestRate, pi) : null;
      const refi = pi && profile.refiRate && profile.refiTermMonths && profile.refiCosts != null
        ? refinanceBreakEven(m.balance, m.interestRate, pi, profile.refiRate, profile.refiTermMonths, profile.refiCosts)
        : null;
      mortgage = {
        name: m.name,
        balance: m.balance,
        rate: m.interestRate,
        statedPayment: m.monthlyPayment,
        principalAndInterest: pi,
        base: extra?.base ?? null,
        extraOptions: extra?.options ?? [],
        refinance: refi,
      };
    }

    const unknowns: string[] = [];
    if (profile.employerMatchPct == null || profile.contributionPct == null) unknowns.push('401(k) match and contribution');
    if (profile.hsaEligible == null) unknowns.push('HSA eligibility');
    if (profile.investedBalance == null) unknowns.push('retirement and investment balances');
    if (m && !profile.mortgagePrincipalAndInterest) unknowns.push('mortgage principal & interest payment');

    return {
      profile,
      unknowns,
      cashFlow: {
        months: cf.months,
        monthlyIncome: cf.monthlyIncome,
        monthlySpending: cf.monthlySpending,
        monthlyTransfers: cf.monthlyTransfers,
        monthlySurplus: surplus,
        essentialsMonthly: cf.essentialsMonthly,
        emergencyFund,
      },
      duplicatesPending: cf.duplicatesPending,
      idleCash,
      nextDollar,
      freedom,
      payYears,
      tax,
      w4: this.getW4View(tax),
      sideIncome: side,
      eatOut: this.getEatOut(cf),
      health: this.getHealthView(),
      mortgage,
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
