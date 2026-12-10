import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Responsive, WidthProvider, Layout, Layouts } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { Account, Transaction, Category, TransactionSplit, SavingsGoalAlert, RecurringItem, AgeOfMoneyResult, RecurringSuggestion } from '../../shared/types';
import type { SpendingPlanResult, AccountFreshness, DuplicateReport } from '../../shared/money-types';
import DuplicateReviewModal from './DuplicateReviewModal';
import EmptyState from './EmptyState';
import MoneyOverview from './MoneyOverview';
import OpportunitiesPanel from './OpportunitiesPanel';
import SpendingPlanModal from './SpendingPlanModal';
import { useHousehold } from '../contexts/HouseholdContext';
import { readStoredLookbackDays, readStoredSpendingModel } from '../forecastPreferences';

const ResponsiveGridLayout = WidthProvider(Responsive);

type LayoutItem = Layout;
type ResponsiveLayouts = Layouts;

interface DashboardProps {
  onNavigate: (view: string, accountId?: string) => void;
}

/**
 * Reduce a forecast's day-by-day warnings to the one that matters most:
 * the first day the balance goes negative, else the first low-balance day.
 */
function mostSevereWarning<W extends { type: string; date: Date | string }>(warnings: W[]): W | null {
  const byDate = (a: W, b: W) => new Date(a.date).getTime() - new Date(b.date).getTime();
  const negative = warnings.filter(w => w.type === 'negative_balance').sort(byDate);
  if (negative.length > 0) return negative[0];
  const low = warnings.filter(w => w.type === 'low_balance').sort(byDate);
  return low[0] ?? null;
}

interface BalanceWarning {
  accountName: string;
  type: 'negative_balance' | 'low_balance';
  date: Date;
  balance: number;
  message: string;
}

interface DashboardStats {
  totalBalance: number;
  monthlySpending: number;
  monthlyIncome: number;
  recentTransactions: Transaction[];
  accounts: Account[];
  topCategories: { category: Category; amount: number }[];
  /** Month the top categories cover, e.g. "November 2026" */
  topCategoriesPeriod: string;
  /** True when this month has no spending yet and last month is shown instead */
  topCategoriesIsFallback: boolean;
}

interface UpcomingBill {
  name: string;
  amount: number;
  /** Local-midnight date ('' when unknown); kept as a Date so it isn't shifted by UTC */
  dueDate: Date | '';
  accountId?: string;
}

type WidgetId =
  | 'balance-summary'
  | 'spending'
  | 'income'
  | 'top-categories'
  | 'recent-transactions'
  | 'savings-goals'
  | 'net-worth'
  | 'budget-progress'
  | 'upcoming-bills'
  | 'safe-to-spend'
  | 'age-of-money';

interface WidgetDef {
  id: WidgetId;
  title: string;
  defaultLayout: { w: number; h: number; x: number; y: number };
  minW?: number;
  minH?: number;
}

const ALL_WIDGETS: WidgetDef[] = [
  { id: 'balance-summary', title: 'Balance Summary', defaultLayout: { x: 0, y: 0, w: 4, h: 5 }, minW: 3, minH: 3 },
  { id: 'spending', title: 'Monthly Spending', defaultLayout: { x: 4, y: 0, w: 4, h: 5 }, minW: 3, minH: 3 },
  { id: 'income', title: 'Monthly Income', defaultLayout: { x: 8, y: 0, w: 4, h: 5 }, minW: 3, minH: 3 },
  { id: 'top-categories', title: 'Top Spending Categories', defaultLayout: { x: 0, y: 5, w: 6, h: 9 }, minW: 4, minH: 5 },
  { id: 'recent-transactions', title: 'Recent Transactions', defaultLayout: { x: 0, y: 14, w: 12, h: 11 }, minW: 6, minH: 6 },
  { id: 'savings-goals', title: 'Savings Goals', defaultLayout: { x: 6, y: 5, w: 6, h: 9 }, minW: 4, minH: 5 },
  { id: 'net-worth', title: 'Net Worth', defaultLayout: { x: 0, y: 25, w: 4, h: 6 }, minW: 3, minH: 4 },
  { id: 'budget-progress', title: 'Budget Progress', defaultLayout: { x: 4, y: 25, w: 4, h: 6 }, minW: 3, minH: 4 },
  { id: 'upcoming-bills', title: 'Upcoming Bills', defaultLayout: { x: 8, y: 25, w: 4, h: 6 }, minW: 3, minH: 4 },
  { id: 'safe-to-spend', title: 'Safe to Spend', defaultLayout: { x: 0, y: 31, w: 4, h: 6 }, minW: 3, minH: 4 },
  { id: 'age-of-money', title: 'Age of Money', defaultLayout: { x: 4, y: 31, w: 4, h: 6 }, minW: 3, minH: 4 },
];

const DEFAULT_VISIBLE: WidgetId[] = [
  'balance-summary', 'spending', 'income', 'top-categories',
  'recent-transactions', 'savings-goals', 'safe-to-spend', 'age-of-money',
];

function buildDefaultLayouts(visibleIds: WidgetId[]): ResponsiveLayouts {
  const items: LayoutItem[] = [];
  for (const id of visibleIds) {
    const def = ALL_WIDGETS.find((w) => w.id === id);
    if (!def) continue;
    items.push({
      i: id,
      ...def.defaultLayout,
      minW: def.minW,
      minH: def.minH,
    });
  }
  return { lg: items };
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const { householdFilter, filterByOwnership } = useHousehold();
  const [stats, setStats] = useState<DashboardStats>({
    totalBalance: 0,
    monthlySpending: 0,
    monthlyIncome: 0,
    recentTransactions: [],
    accounts: [],
    topCategories: [],
    topCategoriesPeriod: '',
    topCategoriesIsFallback: false,
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [balanceWarnings, setBalanceWarnings] = useState<BalanceWarning[]>([]);
  const [savingsAlerts, setSavingsAlerts] = useState<SavingsGoalAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [uncategorizedCount, setUncategorizedCount] = useState(0);

  // New widget data
  const [netWorthData, setNetWorthData] = useState<{ current: number; change: number } | null>(null);
  const [budgetProgressData, setBudgetProgressData] = useState<{ onTrack: number; total: number } | null>(null);
  const [upcomingBills, setUpcomingBills] = useState<UpcomingBill[]>([]);
  const [spendingPlan, setSpendingPlan] = useState<SpendingPlanResult | null>(null);
  const [freshness, setFreshness] = useState<AccountFreshness[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [showPlan, setShowPlan] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateReport | null>(null);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [untrackedBills, setUntrackedBills] = useState<RecurringSuggestion[]>([]);
  const [uncategorizedTotal, setUncategorizedTotal] = useState(0);
  const [ageOfMoneyData, setAgeOfMoneyData] = useState<AgeOfMoneyResult | null>(null);

  // Layout state
  const [visibleWidgets, setVisibleWidgets] = useState<Set<WidgetId>>(new Set(DEFAULT_VISIBLE));
  const [layouts, setLayouts] = useState<ResponsiveLayouts>(() => buildDefaultLayouts(DEFAULT_VISIBLE));
  const [showCustomize, setShowCustomize] = useState(false);
  const [layoutLoaded, setLayoutLoaded] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load saved layout on mount
  useEffect(() => {
    (async () => {
      try {
        const [savedLayout, savedWidgets] = await Promise.all([
          window.api.dashboardLayout.get(),
          window.api.dashboardLayout.getWidgets(),
        ]);

        let parsedWidgets: WidgetId[] | null = null;
        if (savedWidgets) {
          try {
            parsedWidgets = JSON.parse(savedWidgets);
          } catch { /* use defaults */ }
        }

        const widgetSet = parsedWidgets
          ? new Set<WidgetId>(parsedWidgets)
          : new Set<WidgetId>(DEFAULT_VISIBLE);
        setVisibleWidgets(widgetSet);

        if (savedLayout) {
          try {
            const parsed = JSON.parse(savedLayout);
            setLayouts(parsed);
          } catch {
            setLayouts(buildDefaultLayouts(Array.from(widgetSet)));
          }
        } else {
          setLayouts(buildDefaultLayouts(Array.from(widgetSet)));
        }
      } catch {
        // Persist APIs not available — use defaults
      } finally {
        setLayoutLoaded(true);
      }
    })();
  }, []);

  // Debounced save
  const saveLayout = useCallback((newLayouts: ResponsiveLayouts, newWidgets: Set<WidgetId>) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      window.api.dashboardLayout.set(JSON.stringify(newLayouts)).catch(() => {});
      window.api.dashboardLayout.setWidgets(JSON.stringify(Array.from(newWidgets))).catch(() => {});
    }, 500);
  }, []);

  const handleLayoutChange = useCallback((_currentLayout: readonly LayoutItem[], allLayouts: ResponsiveLayouts) => {
    setLayouts(allLayouts);
    saveLayout(allLayouts, visibleWidgets);
  }, [saveLayout, visibleWidgets]);

  const toggleWidget = useCallback((widgetId: WidgetId) => {
    setVisibleWidgets((prev) => {
      const next = new Set(prev);
      if (next.has(widgetId)) {
        next.delete(widgetId);
      } else {
        next.add(widgetId);
      }

      // Update layouts for new widget set
      setLayouts((prevLayouts: ResponsiveLayouts) => {
        if (!next.has(widgetId)) {
          const updated: ResponsiveLayouts = {};
          for (const [bp, bpItems] of Object.entries(prevLayouts)) {
            if (bpItems) {
              updated[bp] = bpItems.filter((l) => l.i !== widgetId);
            }
          }
          saveLayout(updated, next);
          return updated;
        } else {
          const def = ALL_WIDGETS.find((w) => w.id === widgetId);
          if (!def) return prevLayouts;
          const newItem: LayoutItem = {
            i: widgetId,
            ...def.defaultLayout,
            minW: def.minW,
            minH: def.minH,
          };
          const updated: ResponsiveLayouts = {};
          for (const [bp, bpItems] of Object.entries(prevLayouts)) {
            if (bpItems) {
              updated[bp] = [...bpItems, newItem];
            }
          }
          if (!updated.lg) {
            updated.lg = [newItem];
          }
          saveLayout(updated, next);
          return updated;
        }
      });

      return next;
    });
  }, [saveLayout]);

  useEffect(() => {
    loadDashboardData();
  }, [householdFilter]);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [accountsData, transactionsData, categoriesData, reimbursementLinks] = await Promise.all([
        window.api.accounts.getAll(),
        window.api.transactions.getAll(),
        window.api.categories.getAll(),
        window.api.reimbursements.getAll().catch(() => []),
      ]);

      const visibleAccounts = filterByOwnership(accountsData);
      setCategories(categoriesData);

      // Count uncategorized transactions for review banner
      // Same definition as the review queue: no category or the import default "Uncategorized"
      const uncategorizedId = categoriesData.find((c: Category) => c.name === 'Uncategorized')?.id;
      const needsReview = transactionsData.filter(
        (txn: Transaction) => !txn.isHidden && !txn.isInternalTransfer && (!txn.categoryId || txn.categoryId === uncategorizedId)
      );
      setUncategorizedCount(needsReview.length);
      setUncategorizedTotal(needsReview.filter((t: Transaction) => t.amount < 0).reduce((s: number, t: Transaction) => s - t.amount, 0));
      setAllTransactions(transactionsData);
      setAllAccounts(accountsData);

      const expenseReimbursements = new Map<string, number>();
      const reimbursementIncomeIds = new Set<string>();
      for (const link of reimbursementLinks) {
        expenseReimbursements.set(link.expenseTransactionId, (expenseReimbursements.get(link.expenseTransactionId) || 0) + link.amount);
        reimbursementIncomeIds.add(link.reimbursementTransactionId);
      }

      const totalBalance = visibleAccounts.reduce((sum: number, acc: Account) => sum + acc.balance, 0);

      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

      const visibleAccountIds = new Set(visibleAccounts.map((acc: Account) => acc.id));
      const monthlyTransactions = transactionsData.filter((txn: Transaction) => {
        const txnDate = new Date(txn.date);
        // Half-open range so last-day transactions with a time of day are included
        return txnDate >= firstDayOfMonth && txnDate < startOfNextMonth && visibleAccountIds.has(txn.accountId);
      });

      const analyticsTransactions = monthlyTransactions.filter(
        (txn: Transaction) => !txn.isInternalTransfer && !txn.isHidden
      );

      const monthlySpending = analyticsTransactions
        .filter((txn: Transaction) => txn.amount < 0)
        .reduce((sum: number, txn: Transaction) => {
          const reimbursed = expenseReimbursements.get(txn.id) || 0;
          return sum + Math.abs(txn.amount) - reimbursed;
        }, 0);

      const monthlyIncome = analyticsTransactions
        .filter((txn: Transaction) => txn.amount > 0 && !reimbursementIncomeIds.has(txn.id))
        .reduce((sum: number, txn: Transaction) => sum + txn.amount, 0);

      const recentTransactions = transactionsData
        .filter((txn: Transaction) => visibleAccountIds.has(txn.accountId))
        .sort((a: Transaction, b: Transaction) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10);

      const computeTopCategories = async (periodTransactions: Transaction[]) => {
        const expenseTransactions = periodTransactions.filter((txn: Transaction) => txn.amount < 0 && txn.categoryId);
        const expenseIds = expenseTransactions.map((txn: Transaction) => txn.id);
        const splitsByParent = new Map<string, TransactionSplit[]>();
        if (expenseIds.length > 0) {
          try {
            const allSplits = await window.api.splits.getByTransactionIds(expenseIds);
            for (const split of allSplits) {
              const existing = splitsByParent.get(split.parentTransactionId) || [];
              existing.push(split);
              splitsByParent.set(split.parentTransactionId, existing);
            }
          } catch { /* splits not available */ }
        }

        const categorySpending = new Map<string, number>();
        expenseTransactions.forEach((txn: Transaction) => {
          const reimbursed = expenseReimbursements.get(txn.id) || 0;
          const netAmount = Math.abs(txn.amount) - reimbursed;
          if (netAmount <= 0) return;

          const txSplits = splitsByParent.get(txn.id);
          if (txSplits && txSplits.length > 0) {
            for (const split of txSplits) {
              const splitCategoryId = split.categoryId || txn.categoryId!;
              const splitAmount = Math.abs(split.amount);
              const current = categorySpending.get(splitCategoryId) || 0;
              categorySpending.set(splitCategoryId, current + splitAmount);
            }
          } else {
            const categoryId = txn.categoryId!;
            const current = categorySpending.get(categoryId) || 0;
            categorySpending.set(categoryId, current + netAmount);
          }
        });

        const top = Array.from(categorySpending.entries())
          .map(([categoryId, amount]) => ({
            category: categoriesData.find((c: Category) => c.id === categoryId)!,
            amount,
          }))
          .filter((item) => item.category)
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 5);
        return { top, categorySpending };
      };

      const monthLabel = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const thisMonth = await computeTopCategories(analyticsTransactions);
      const categorySpending = thisMonth.categorySpending; // budget progress uses this month only
      let topCategories = thisMonth.top;
      let topCategoriesPeriod = monthLabel(firstDayOfMonth);
      let topCategoriesIsFallback = false;

      // Early in the month there may be nothing yet; show last month instead of an empty widget
      if (topCategories.length === 0) {
        const firstDayOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastMonthTransactions = transactionsData.filter((txn: Transaction) => {
          const txnDate = new Date(txn.date);
          return txnDate >= firstDayOfLastMonth && txnDate < firstDayOfMonth
            && visibleAccountIds.has(txn.accountId) && !txn.isInternalTransfer && !txn.isHidden;
        });
        const lastMonthTop = (await computeTopCategories(lastMonthTransactions)).top;
        if (lastMonthTop.length > 0) {
          topCategories = lastMonthTop;
          topCategoriesPeriod = monthLabel(firstDayOfLastMonth);
          topCategoriesIsFallback = true;
        }
      }

      setStats({
        totalBalance,
        monthlySpending,
        monthlyIncome,
        recentTransactions,
        accounts: visibleAccounts,
        topCategories,
        topCategoriesPeriod,
        topCategoriesIsFallback,
      });

      // Fetch forecast warnings
      try {
        // Same forecast method as the Cash Flow Forecast page, so variable
        // spending (not just recurring bills) is reflected in the warnings
        const forecastOptions = {
          forecastDays: 30,
          spendingModel: readStoredSpendingModel(),
          lookbackDays: readStoredLookbackDays(),
        };

        const forecastResults = await Promise.all(
          visibleAccounts.map((account: Account) =>
            window.api.cashflow.forecastEnhanced(account.id, forecastOptions)
              .then((result) => ({ account, result }))
              .catch(() => null)
          )
        );

        const warnings: BalanceWarning[] = [];
        for (const entry of forecastResults) {
          if (!entry) continue;
          const w = mostSevereWarning(entry.result.warnings);
          if (!w || (w.type !== 'negative_balance' && w.type !== 'low_balance')) continue;
          warnings.push({
            accountName: entry.account.name,
            type: w.type,
            date: new Date(w.date),
            balance: w.balance,
            message: w.message,
          });
        }

        warnings.sort((a, b) => {
          if (a.type !== b.type) return a.type === 'negative_balance' ? -1 : 1;
          return a.date.getTime() - b.date.getTime();
        });

        setBalanceWarnings(warnings);
      } catch {
        // Non-critical
      }

      // Fetch savings goal alerts
      try {
        const alerts = await window.api.savingsGoals.getAlerts();
        setSavingsAlerts(alerts);
      } catch {
        // Non-critical
      }

      // Fetch net worth data
      try {
        const nwResult = await window.api.netWorthCalc.calculate();
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
        let change = 0;
        try {
          const summary = await window.api.netWorthCalc.getChangeSummary(thirtyDaysAgo, Date.now());
          if (summary) {
            change = summary.change || 0;
          }
        } catch { /* no change data */ }
        setNetWorthData({ current: nwResult.netWorth, change });
      } catch {
        // Non-critical
      }

      // Fetch budget progress
      try {
        const goals = await window.api.budgetGoals.getAll();
        if (goals.length > 0) {
          let onTrack = 0;
          for (const goal of goals) {
            const spending = categorySpending.get(goal.categoryId) || 0;
            if (spending <= goal.amount) onTrack++;
          }
          setBudgetProgressData({ onTrack, total: goals.length });
        }
      } catch {
        // Non-critical
      }

      // Fetch upcoming bills (next dates are kept current by recurring upkeep)
      try {
        const recurring: RecurringItem[] = await window.api.recurring.getActive();
        const upcoming = recurring
          .filter((r) => r.itemType === 'bill' || r.itemType === 'subscription')
          .sort((a, b) => {
            const dateA = a.nextOccurrence ? new Date(a.nextOccurrence).getTime() : Infinity;
            const dateB = b.nextOccurrence ? new Date(b.nextOccurrence).getTime() : Infinity;
            return dateA - dateB;
          })
          .slice(0, 5);
        const names = await window.api.recurring.displayNames(upcoming.map(r => r.description)).catch(() => upcoming.map(r => r.description));
        setUpcomingBills(upcoming.map((r, i) => ({
          name: names[i] || r.description,
          amount: r.amount,
          dueDate: r.nextOccurrence ? new Date(r.nextOccurrence) : '' as const,
          accountId: r.accountId || undefined,
        })));
      } catch {
        // Non-critical
      }

      await loadSpendingPlan();

      // Fetch age of money
      try {
        const aom = await window.api.ageOfMoney.calculate();
        setAgeOfMoneyData(aom);
      } catch {
        // Non-critical
      }
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadSpendingPlan = async () => {
    try {
      const [plan, fresh, dupes, detected] = await Promise.all([
        window.api.spendingPlan.get({ lookbackDays: readStoredLookbackDays() }),
        window.api.accounts.getFreshness().catch(() => [] as AccountFreshness[]),
        window.api.transactions.findDuplicates().catch(() => null),
        window.api.recurringDetection.analyze().catch(() => [] as RecurringSuggestion[]),
      ]);
      setSpendingPlan(plan);
      setFreshness(fresh);
      setDuplicates(dupes);
      // Confident bills found in the history but not in the forecast, and still being
      // charged (a subscription that stopped months ago shouldn't be added)
      setUntrackedBills((detected ?? []).filter(s =>
        s.type === 'expense' && s.confidence >= 70 && (s.confidenceFactors?.missedPayments ?? 0) === 0));
    } catch {
      // Non-critical
    }
  };

  const formatCurrency = (amountInCents: number): string => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amountInCents / 100);
  };

  const formatDate = (date: Date | string): string => {
    let d: Date;
    if (date instanceof Date) {
      d = date;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m, day] = date.split('-').map(Number);
      d = new Date(y, m - 1, day);
    } else {
      d = new Date(date);
    }
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const getCategoryName = (categoryId: string | null | undefined): string => {
    if (!categoryId) return 'Unknown';
    const category = categories.find((c) => c.id === categoryId);
    return category?.name || 'Unknown';
  };

  const getAccountName = (accountId: string): string => {
    const account = stats.accounts.find((a) => a.id === accountId);
    return account?.name || 'Unknown';
  };

  const handleAccountClick = (accountId: string) => {
    onNavigate('transactions', accountId);
  };

  // Widget renderers
  const renderBalanceSummary = () => (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="card-title">Total Balance</div>
      <div data-testid="total-balance" className="card-value" style={{ color: stats.totalBalance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
        {formatCurrency(stats.totalBalance)}
      </div>
      <div data-testid="account-list" style={{ marginTop: 'var(--space-3)', fontSize: '13px' }}>
        {stats.accounts.slice(0, 4).map((account) => (
          <div
            key={account.id}
            onClick={() => handleAccountClick(account.id)}
            style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', cursor: 'pointer' }}
          >
            <span style={{ color: 'var(--color-text-muted)' }}>{account.name}</span>
            <span style={{ fontWeight: 600, color: account.balance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
              {formatCurrency(account.balance)}
            </span>
          </div>
        ))}
        {stats.accounts.length > 4 && (
          <div style={{ color: 'var(--color-text-muted)', fontSize: '12px', marginTop: '4px' }}>
            +{stats.accounts.length - 4} more accounts
          </div>
        )}
      </div>
    </div>
  );

  const renderSpending = () => (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="card-title">Monthly Spending</div>
      <div data-testid="monthly-spending" className="card-value" style={{ color: 'var(--color-danger)' }}>
        {formatCurrency(stats.monthlySpending)}
      </div>
    </div>
  );

  const renderIncome = () => (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="card-title">Monthly Income</div>
      <div data-testid="monthly-income" className="card-value" style={{ color: 'var(--color-success)' }}>
        {formatCurrency(stats.monthlyIncome)}
      </div>
    </div>
  );

  const renderTopCategories = () => (
    <div data-testid="top-categories" style={{ overflow: 'auto', height: '100%' }}>
      {stats.topCategories.length === 0 ? (
        stats.recentTransactions.length > 0 ? (
          <EmptyState
            icon="📊"
            title="No categorized spending yet"
            description="Nothing categorized has been spent this month or last month."
            action={{ label: 'Review transactions', onClick: () => onNavigate('review-queue') }}
          />
        ) : (
          <EmptyState
            icon="📊"
            title="No spending data yet"
            description="Import transactions to see your spending breakdown by category."
            action={{ label: 'Go to Import', onClick: () => onNavigate('import') }}
          />
        )
      ) : (
        <>
        <div
          data-testid="top-categories-period"
          style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: 'var(--space-2)' }}
        >
          {stats.topCategoriesIsFallback
            ? `${stats.topCategoriesPeriod} · nothing spent yet this month`
            : stats.topCategoriesPeriod}
        </div>
        {stats.topCategories.map((item, index) => (
          <div
            key={item.category.id}
            style={{
              padding: 'var(--space-3)',
              marginBottom: 'var(--space-2)',
              backgroundColor: 'var(--color-bg)',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '20px' }}>{item.category.icon}</span>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.category.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>#{index + 1}</div>
              </div>
            </div>
            <div style={{ fontWeight: 700, color: 'var(--color-danger)' }}>
              {formatCurrency(item.amount)}
            </div>
          </div>
        ))}
        </>
      )}
    </div>
  );

  const renderRecentTransactions = () => (
    <div data-testid="recent-transactions" style={{ overflow: 'auto', height: '100%' }}>
      {stats.recentTransactions.length === 0 ? (
        <EmptyState
          icon="📝"
          title="No transactions yet"
          description="Import from your bank to see recent activity here."
          action={{ label: 'Go to Import', onClick: () => onNavigate('import') }}
        />
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Account</th>
              <th>Category</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {stats.recentTransactions.map((txn) => (
              <tr key={txn.id}>
                <td>{formatDate(txn.date)}</td>
                <td>{txn.description}</td>
                <td>{getAccountName(txn.accountId)}</td>
                <td>{getCategoryName(txn.categoryId)}</td>
                <td
                  style={{
                    textAlign: 'right',
                    color: txn.amount >= 0 ? 'var(--color-success)' : 'var(--color-danger)',
                    fontWeight: 700,
                  }}
                >
                  {formatCurrency(txn.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  const renderSavingsGoals = () => (
    <div style={{ overflow: 'auto', height: '100%' }}>
      {savingsAlerts.length === 0 ? (
        <EmptyState
          icon="🎯"
          title="No savings goals"
          description="Create savings goals to track your progress."
          action={{ label: 'Go to Savings', onClick: () => onNavigate('savings') }}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {savingsAlerts.map((alert, idx) => {
            const bgColor = alert.severity === 'success' ? 'var(--color-success-bg, rgba(34,197,94,0.1))'
              : alert.severity === 'warning' ? 'var(--color-warning-bg)'
              : 'var(--color-surface-alt, var(--color-bg))';
            const borderColor = alert.severity === 'success' ? 'var(--color-success)'
              : alert.severity === 'warning' ? 'var(--color-warning)'
              : alert.color || 'var(--color-primary)';
            return (
              <div
                key={idx}
                onClick={() => onNavigate('savings')}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: bgColor,
                  border: `1px solid ${borderColor}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  cursor: 'pointer',
                }}
              >
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: `conic-gradient(${alert.color || borderColor} ${alert.progress * 3.6}deg, var(--color-surface-alt, var(--color-bg)) 0deg)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <div style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: bgColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '9px',
                    fontWeight: 700,
                  }}>
                    {Math.round(alert.progress)}%
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '13px', color: alert.color || 'var(--color-text)' }}>
                    {alert.goalName}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                    {alert.message}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderNetWorth = () => (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="card-title">Net Worth</div>
      {netWorthData ? (
        <>
          <div className="card-value" style={{ color: netWorthData.current >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
            {formatCurrency(netWorthData.current)}
          </div>
          <div style={{ fontSize: '13px', marginTop: 'var(--space-2)', color: netWorthData.change >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
            {netWorthData.change >= 0 ? '+' : ''}{formatCurrency(netWorthData.change)} (30d)
          </div>
        </>
      ) : (
        <div style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>
          No net worth data available
        </div>
      )}
    </div>
  );

  const renderBudgetProgress = () => (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="card-title">Budget Progress</div>
      {budgetProgressData ? (
        <>
          <div className="card-value" style={{ color: 'var(--color-text)' }}>
            {Math.round((budgetProgressData.onTrack / budgetProgressData.total) * 100)}%
          </div>
          <div style={{ fontSize: '13px', marginTop: 'var(--space-2)', color: 'var(--color-text-muted)' }}>
            {budgetProgressData.onTrack} of {budgetProgressData.total} categories on track
          </div>
          <div style={{
            marginTop: 'var(--space-3)',
            height: '8px',
            backgroundColor: 'var(--color-bg)',
            borderRadius: '4px',
            overflow: 'hidden',
          }}>
            <div style={{
              width: `${(budgetProgressData.onTrack / budgetProgressData.total) * 100}%`,
              height: '100%',
              backgroundColor: budgetProgressData.onTrack / budgetProgressData.total >= 0.7 ? 'var(--color-success)' : 'var(--color-warning)',
              borderRadius: '4px',
              transition: 'width 0.3s ease',
            }} />
          </div>
        </>
      ) : (
        <EmptyState
          icon="📋"
          title="No budgets set"
          description="Set budget goals to track your progress."
          action={{ label: 'Set Budgets', onClick: () => onNavigate('budgets') }}
        />
      )}
    </div>
  );

  const renderUpcomingBills = () => (
    <div style={{ overflow: 'auto', height: '100%' }}>
      {upcomingBills.length === 0 ? (
        <EmptyState
          icon="📅"
          title="No upcoming bills"
          description="Add recurring items to see upcoming bills here."
          action={{ label: 'Go to Recurring', onClick: () => onNavigate('recurring') }}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {upcomingBills.map((bill, idx) => (
            <div
              key={idx}
              style={{
                padding: '8px 12px',
                backgroundColor: 'var(--color-bg)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--color-text)' }}>{bill.name}</div>
                {bill.dueDate && (
                  <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                    Due {formatDate(bill.dueDate)}
                  </div>
                )}
              </div>
              <div style={{ fontWeight: 700, color: 'var(--color-danger)', fontSize: '13px' }}>
                {formatCurrency(bill.amount)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const safeCurrency = (cents: number): string => {
    if (cents == null || isNaN(cents)) return '—';
    return '$' + (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const renderSafeToSpend = () => {
    const plan = spendingPlan?.plan;
    if (!plan) return <div className="widget-loading">Loading...</div>;
    const statusColor = plan.status === 'healthy' ? 'var(--color-success)' : plan.status === 'tight' ? 'var(--color-warning)' : 'var(--color-danger)';
    const b = plan.breakdown;
    return (
      <div style={{ padding: '16px' }}>
        <div style={{ fontSize: '32px', fontWeight: 700, color: statusColor, marginBottom: '8px' }}>
          {safeCurrency(plan.safeToSpend)}
        </div>
        <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginBottom: '12px' }}>
          {plan.headline}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: 'var(--color-text-muted)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Spendable balance</span>
            <span>{safeCurrency(b.startingBalance)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Bills before {formatDate(b.lowPointDate)}</span>
            <span>{safeCurrency(b.bills.reduce((s, f) => s + f.amount, 0) + b.overdue.reduce((s, f) => s + f.amount, 0))}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Income before then</span>
            <span>+{safeCurrency(b.income.reduce((s, f) => s + f.amount, 0))}</span>
          </div>
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={() => setShowPlan(true)}>Show the math</button>
        </div>
      </div>
    );
  };

  const renderAgeOfMoney = () => {
    if (!ageOfMoneyData) return <div className="widget-loading">Loading...</div>;

    const trendArrow = ageOfMoneyData.trend === 'up' ? '↑' : ageOfMoneyData.trend === 'down' ? '↓' : '→';
    const trendColor = ageOfMoneyData.trend === 'up' ? '#4ade80' : ageOfMoneyData.trend === 'down' ? '#f87171' : 'var(--text-secondary)';

    return (
      <div style={{ padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
          <span style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)' }}>
            {isNaN(ageOfMoneyData.currentAge) ? 0 : Math.round(ageOfMoneyData.currentAge)}
          </span>
          <span style={{ fontSize: '16px', color: 'var(--text-secondary)' }}>days</span>
          <span style={{ fontSize: '20px', color: trendColor, marginLeft: 'auto' }}>
            {trendArrow}
          </span>
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
          {ageOfMoneyData.explanation}
        </div>
        {ageOfMoneyData.previousMonthAge !== null && (
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Last month: {isNaN(ageOfMoneyData.previousMonthAge) ? 0 : Math.round(ageOfMoneyData.previousMonthAge)} days
          </div>
        )}
      </div>
    );
  };

  const widgetRenderers: Record<WidgetId, () => JSX.Element> = useMemo(() => ({
    'balance-summary': renderBalanceSummary,
    'spending': renderSpending,
    'income': renderIncome,
    'top-categories': renderTopCategories,
    'recent-transactions': renderRecentTransactions,
    'savings-goals': renderSavingsGoals,
    'net-worth': renderNetWorth,
    'budget-progress': renderBudgetProgress,
    'upcoming-bills': renderUpcomingBills,
    'safe-to-spend': renderSafeToSpend,
    'age-of-money': renderAgeOfMoney,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [stats, categories, savingsAlerts, netWorthData, budgetProgressData, upcomingBills, spendingPlan, ageOfMoneyData]);

  if (loading) {
    return <div style={{ padding: '20px' }}>Loading dashboard...</div>;
  }

  const visibleWidgetArray = Array.from(visibleWidgets);

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
        <h1>Dashboard</h1>
        <button
          className="btn btn-secondary dashboard-customize-btn"
          onClick={() => setShowCustomize(!showCustomize)}
        >
          Customize
        </button>
      </div>

      {/* Customize Modal */}
      {showCustomize && (
        <div className="modal-overlay" onClick={() => setShowCustomize(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Customize Dashboard</h3>
              <button className="modal-close" onClick={() => setShowCustomize(false)}>&times;</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {ALL_WIDGETS.map((widget) => (
                <label
                  key={widget.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={visibleWidgets.has(widget.id)}
                    onChange={() => toggleWidget(widget.id)}
                  />
                  <span style={{ color: 'var(--color-text)' }}>{widget.title}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {duplicates && duplicates.rowsToRemove > 0 && (
        <div
          role="alert"
          data-testid="duplicates-banner"
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)',
            padding: '10px 14px', marginBottom: 'var(--space-3)', borderRadius: 'var(--radius-md)',
            background: 'var(--color-danger-bg)', border: '1px solid var(--color-danger)',
          }}
        >
          <span>
            <strong>{duplicates.rowsToRemove.toLocaleString()} transactions were imported twice.</strong>{' '}
            {formatCurrency(duplicates.extraSpending)} of spending and {formatCurrency(duplicates.extraIncome)} of income are counted
            twice in reports for those months.
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => setShowDuplicates(true)}>Review &amp; fix</button>
        </div>
      )}

      {untrackedBills.length > 0 && (
        <div
          role="status"
          data-testid="untracked-bills-banner"
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)',
            padding: '10px 14px', marginBottom: 'var(--space-3)', borderRadius: 'var(--radius-md)',
            background: 'var(--color-primary-light)', border: '1px solid var(--color-primary)',
          }}
        >
          <span>
            <strong>Found {untrackedBills.length} recurring bill{untrackedBills.length === 1 ? '' : 's'} you aren&apos;t tracking:</strong>{' '}
            {untrackedBills.slice(0, 4).map(s => s.displayName || s.description).join(', ')}
            {untrackedBills.length > 4 ? ` and ${untrackedBills.length - 4} more` : ''}.
            {' '}Add them so forecasts and safe-to-spend include them.
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('recurring')}>Review</button>
        </div>
      )}

      {showDuplicates && duplicates && (
        <DuplicateReviewModal
          report={duplicates}
          onClose={() => setShowDuplicates(false)}
          onRemoved={() => { loadDashboardData(); }}
        />
      )}

      <MoneyOverview
        accounts={stats.accounts}
        transactions={allTransactions}
        spendingPlan={spendingPlan}
        freshness={freshness}
        onOpenPlan={() => setShowPlan(true)}
        onNavigate={onNavigate}
      />

      <OpportunitiesPanel onNavigate={onNavigate} />

      {showPlan && spendingPlan && (
        <SpendingPlanModal
          result={spendingPlan}
          accounts={allAccounts}
          onClose={() => setShowPlan(false)}
          onChanged={loadSpendingPlan}
        />
      )}

      {/* Uncategorized Transactions Banner */}
      {uncategorizedCount > 0 && (
        <div className="review-queue-banner">
          <span>
            {uncategorizedCount} transaction{uncategorizedCount !== 1 ? 's' : ''} need{uncategorizedCount === 1 ? 's' : ''} a category
            {uncategorizedTotal > 0 && ` · ${formatCurrency(-uncategorizedTotal).replace('-', '')} of spending isn't counted in any category yet`}
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('review-queue')}>
            Review Now
          </button>
        </div>
      )}

      {/* Balance Alerts — always shown outside grid */}
      {balanceWarnings.length > 0 && (
        <div style={{ marginBottom: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {balanceWarnings.map((warning, idx) => {
            const isNegative = warning.type === 'negative_balance';
            return (
              <div
                key={idx}
                style={{
                  padding: '12px 16px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: isNegative ? 'var(--color-danger-bg)' : 'var(--color-warning-bg)',
                  border: `1px solid ${isNegative ? 'var(--color-danger)' : 'var(--color-warning)'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, color: isNegative ? 'var(--color-danger)' : 'var(--color-warning)' }}>
                    {warning.accountName}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                    {warning.message}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: isNegative ? 'var(--color-danger)' : 'var(--color-warning)' }}>
                    {formatCurrency(warning.balance)}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                    {formatDate(warning.date)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Actions — always shown outside grid */}
      <div style={{ marginBottom: 'var(--space-4)', display: 'flex', gap: '10px' }}>
        <button
          onClick={() => onNavigate('import')}
          className="btn btn-primary"
        >
          Import Transactions
        </button>
      </div>

      {/* Widget Grid */}
      {layoutLoaded && (
        <ResponsiveGridLayout
          className="dashboard-grid"
          layouts={layouts}
          breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
          cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
          rowHeight={60}
          draggableHandle=".dashboard-widget-header"
          onLayoutChange={handleLayoutChange}
          compactType="vertical"
          isResizable={true}
          isDraggable={true}
        >
          {visibleWidgetArray.map((widgetId) => {
            const def = ALL_WIDGETS.find((w) => w.id === widgetId);
            if (!def) return null;
            const renderer = widgetRenderers[widgetId];
            if (!renderer) return null;
            return (
              <div key={widgetId} className="dashboard-widget">
                <div className="dashboard-widget-header">
                  <span>{def.title}</span>
                  <button
                    className="dashboard-widget-remove"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWidget(widgetId);
                    }}
                    title="Remove widget"
                  >
                    &times;
                  </button>
                </div>
                <div className="dashboard-widget-body">
                  {renderer()}
                </div>
              </div>
            );
          })}
        </ResponsiveGridLayout>
      )}
    </div>
  );
}
