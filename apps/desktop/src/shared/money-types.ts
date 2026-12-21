// Renderer-facing shapes for the money features (safe to spend, risk plan,
// smart categorisation, recurring upkeep, data freshness).
import type { BillPriority } from './types';

export type PlanStatus = 'healthy' | 'tight' | 'shortfall';

export interface PlanFlow {
  date: Date;
  description: string;
  amount: number;
  recurringItemId?: string;
  priority?: BillPriority;
  /** Amount is an estimate (usage-based bill) */
  estimated?: boolean;
}

export interface SpendingPlanView {
  safeToSpend: number;
  perDay: number | null;
  status: PlanStatus;
  headline: string;
  today: Date;
  nextPayday: { date: Date; amount: number; description: string; recurringItemId: string } | null;
  daysUntilPayday: number;
  horizonEnd: Date;
  usualSpendingUntilPayday: number;
  breakdown: {
    accounts: Array<{ id: string; name: string; balance: number }>;
    startingBalance: number;
    income: PlanFlow[];
    bills: PlanFlow[];
    overdue: PlanFlow[];
    reservedEverydaySpending: number;
    cushion: number;
    lowPointDate: Date;
    lowPointBalance: number;
    firstShortDate?: Date | null;
  };
  flows: PlanFlow[];
}

export type RiskAction = 'pay' | 'delay' | 'cut' | 'at-risk';

export interface RiskPlanItem {
  recurringItemId?: string;
  description: string;
  amount: number;
  dueDate: Date;
  priority: BillPriority;
  action: RiskAction;
  advice: string;
}

export interface RiskPlanView {
  shortfall: number;
  items: RiskPlanItem[];
  freed: number;
  remainingShortfall: number;
  everydayLimitPerDay: number | null;
  steps: string[];
}

export interface SpendingPlanSettings {
  accountIds: string[];
  cushion: number;
}

export interface BillPriorityRow {
  recurringItemId: string;
  name: string;
  amount: number;
  priority: BillPriority;
  priorityLabel: string;
  isDefault: boolean;
}

export interface SpendingPlanResult {
  plan: SpendingPlanView;
  risk: RiskPlanView | null;
  settings: SpendingPlanSettings;
  setAside: number;
  owedOnCards: number;
  everydaySpendingPerDay: number;
  bills: BillPriorityRow[];
  /** Expected stock deposits in the plan window; shown but not counted until they arrive */
  expectedEquity: Array<{ date: Date; expected: number; low: number; high: number }>;
  /** When spending money runs short, whether savings can cover it */
  savingsBackup: {
    /** Savings is already part of safe-to-spend; this is just the move to make */
    alreadyCounted?: boolean;
    available: number;
    /** Amount to move into checking (positive cents) */
    needed: number;
    moveBy: Date | null;
    covers: boolean;
    accountNames: string[];
  } | null;
}

export interface EquitySettings {
  /** Words added to find deposits (e.g. "FIDELITY") */
  extraSources: string[];
  /** Sources marked as not stock income */
  excludedSources: Array<{ key: string; label: string }>;
  /** ESPP discount, 0..0.5 (most plans: 0.15) */
  esppDiscount: number;
  /** ESPP price is the lower of the offering-start and purchase-date prices */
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
  /** Where the deposits come from, e.g. "Mspbna Ach Trnsfr" */
  source: string;
  /** Every source counted */
  sources: Array<{ key: string; label: string }>;
  settings: EquitySettings;
  accountName: string;
  /** Positive cents received in the last 12 months / the 12 before */
  last12: number;
  prior12: number | null;
  /** last12 / prior12 (clamped) */
  growth: number;
  /** Typical year-over-year change of a month's deposit (0..1) */
  spread: number;
  upcoming: Array<{ date: Date; expected: number; low: number; high: number; lastYear: number; kind?: 'rsu' | 'espp' | 'learned'; shares?: number; netShares?: number }>;
  expectedNext12: number;
  lowNext12: number;
  highNext12: number;
  /** Error of the yearly total when this method predicted the last 12 months */
  backtestTotalError: number | null;
  byQuarter: Array<{ quarter: string; amount: number }>;
  recentDeposits: Array<{ date: Date; amount: number }>;
  /** Fixed items (e.g. "Bonus Q1") the learned estimate replaces */
  standInItems: Array<{ id: string; name: string; amount: number; frequency: string }>;
  /** From an imported vesting schedule, if any */
  rsu: {
    origin: 'etrade' | 'manual';
    manualGrants: ManualGrantSettings[];
    withholdingRate: number | null;
    symbol: string;
    importedAt: Date;
    price: number;
    priceSource: 'export' | 'market';
    priceAsOf: Date;
    withheldShare: number;
    grants: Array<{ grantDate: Date; granted: number; unvested: number; endsOn: Date | null }>;
    sharesByYear: Array<{ year: number; shares: number }>;
    backtest: Array<{ vestDate: Date; error: number }>;
    possibleGrant: { expectedGrantDate: Date; shares: number; firstVest: Date; valueNext12: number } | null;
  } | null;
  /** ESPP purchases, if found in the deposits */
  espp: {
    purchaseMonths: number[];
    basis: 'contribution' | 'recent';
    contributionPerPaycheck: number | null;
    paychecksPerPeriod: number;
    contributionPerPeriod: number;
    taxShare: number;
    recentPurchases: Array<{ date: Date; amount: number }>;
  } | null;
}

export interface CategorySuggestion {
  categoryId: string;
  confidence: number;
  source: 'merchant' | 'keywords' | 'rule';
  reason: string;
}

export interface ReviewGroup {
  merchant: string;
  sample: string;
  transactionIds: string[];
  count: number;
  total: number;
  latestDate: Date;
  suggestion: CategorySuggestion | null;
}

export interface RuleHealth {
  ruleId: string;
  pattern: string;
  matches: number;
  disagreements: number;
}

export interface MaintenanceSummary {
  datesRolledForward: number;
  paymentsMatched: number;
  paymentsRetired: number;
  /** estimated = usage-based bill set to the estimate for its next due date */
  amountsUpdated: Array<{ itemId: string; name: string; previous: number; amount: number; estimated?: boolean }>;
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

export interface AccountFreshness {
  accountId: string;
  name: string;
  type: string;
  lastTransactionDate: Date | null;
  daysSinceLastTransaction: number | null;
  stale: boolean;
}

export type OpportunityAction =
  | { type: 'budget'; categoryId: string; categoryName: string; monthly: number }
  | { type: 'review' }
  | { type: 'subscriptions' }
  | { type: 'plan' }
  | { type: 'none' };

export interface OpportunitiesView {
  household: { size: number | null; pets: number | null };
  months: number;
  windowStart: Date;
  windowEnd: Date;
  /** Averages per month, positive cents */
  monthlyIncome: number;
  monthlySpending: number;
  comparison: Array<{
    key: string;
    label: string;
    yours: number;
    typical: number;
    categories: Array<{ categoryId: string; name: string; monthly: number }>;
  }>;
  opportunities: Array<{ id: string; title: string; detail: string; annualImpact: number | null; action: OpportunityAction }>;
  highYieldRate: number;
  /** typicalIncome: average pre-tax income for households this size (cents) */
  benchmark: { year: number; source: string; url: string; typicalIncome: number | null };
}

export interface GrowthProfileSettings {
  /** Employer 401(k) match, % of pay; 0 = no match; null = unknown */
  employerMatchPct: number | null;
  contributionPct: number | null;
  hsaEligible: boolean | null;
  /** Retirement + investment balances (cents) */
  investedBalance: number | null;
  /** Assumed yearly return after inflation */
  realReturn: number;
  filingStatus: string | null;
  mortgagePrincipalAndInterest: number | null;
  refiRate: number | null;
  refiTermMonths: number | null;
  refiCosts: number | null;
}

export interface GrowthView {
  profile: GrowthProfileSettings;
  unknowns: string[];
  cashFlow: {
    months: number;
    monthlyIncome: number;
    monthlySpending: number;
    monthlyTransfers: number;
    monthlySurplus: number;
    essentialsMonthly: number;
    emergencyFund: number;
  };
  duplicatesPending: number;
  idleCash: number;
  nextDollar: Array<{ id: string; title: string; status: 'done' | 'todo' | 'unknown' | 'not-applicable'; detail: string }>;
  freedom: {
    fiNumber: number;
    savingsRate: number;
    investedBalance: number | null;
    progress: number | null;
    yearsToFreedom: number | null;
    levers: Array<{ extraPerMonth: number; yearsToFreedom: number | null }>;
  };
  payYears: Array<{ year: number; regular: number; bonus: number; rsu: number; espp: number; otherStock: number; total: number; paychecks: number; typicalPaycheck: number; partial: boolean }>;
  tax: { years: Array<{ year: number; refunds: number; payments: number }>; typicalNetRefund: number; perMonth: number; message: string } | null;
  w4: W4View;
  sideIncome: { income: number; low: number; high: number } | null;
  eatOut: EatOutView;
  health: HealthView;
  mortgage: {
    name: string;
    balance: number;
    rate: number;
    statedPayment: number;
    principalAndInterest: number | null;
    base: { months: number; totalInterest: number; payoffDate: Date } | null;
    extraOptions: Array<{ extraPerMonth: number; monthsSooner: number; interestSaved: number; payoffDate: Date }>;
    refinance: { newPayment: number; monthlySavings: number; breakEvenMonths: number | null; currentInterest: number; newInterest: number } | null;
  } | null;
}

export interface EatOutSettings {
  /** Share of visits swapped for a home version (0..1) */
  swapShare: number;
  /** Home version's cost as a share of the restaurant price (0..1) */
  homeCostShare: number;
}

export interface EatOutView {
  months: number;
  monthlyTotal: number;
  visitsPerMonth: number;
  places: Array<{ name: string; type: string; idea: string | null; monthly: number; visitsPerMonth: number; perVisit: number; thisMonth: number; savingsPerMonth: number }>;
  savingsPerMonth: number;
  swapShare: number;
  homeCostShare: number;
  thisMonth: { spent: number; usualByToday: number; dayOfMonth: number; daysInMonth: number };
  settings: EatOutSettings;
}

export interface W4Settings {
  /** Refund expected with today's withholding (cents; negative = owe); null = from history */
  expectedRefund: number | null;
  cushion: number;
  /** W-4 Step 3 now (cents per year) */
  currentStep3: number;
  /** W-4 Step 4(c) now (cents per paycheck) */
  currentStep4c: number;
}

export interface W4View {
  settings: W4Settings;
  fromHistory: number | null;
  expectedRefund: number | null;
  paychecksPerYear: number;
  plan: { action: 'reduce' | 'increase' | 'none'; step3: number; step4c: number; perPaycheck: number; perYear: number } | null;
}

export interface HealthPlanSettings {
  name: string;
  kind: 'hdhp' | 'traditional';
  /** Your share of premiums per year (cents) */
  premiumPerYear: number;
  deductible: number;
  /** 0..1 */
  coinsurance: number;
  outOfPocketMax: number;
  /** Employer HSA deposit per year (cents) */
  employerHsa: number;
}

export interface HealthSettings {
  plans: HealthPlanSettings[];
  coverage: 'self' | 'family';
  federalRate: number;
  stateRate: number;
  stateTaxesHsa: boolean;
  payrollDeduction: boolean;
  expectedCosts: number | null;
  excludedMerchants: string[];
}

export interface HealthYearView {
  premiums: number;
  outOfPocket: number;
  contribution: number;
  taxSavings: number;
  employerHsa: number;
  net: number;
}

export interface HealthView {
  settings: HealthSettings;
  limits: { year: number; hsa: number; fsa: number; fsaCarryover: number };
  merchants: Array<{ key: string; name: string; amount: number; excluded: boolean }>;
  fromSpending: number;
  expectedCosts: number;
  comparison: {
    results: Array<{ plan: HealthPlanSettings; account: 'HSA' | 'FSA'; expected: HealthYearView; bad: HealthYearView }>;
    bestExpected: string | null;
    bestBad: string | null;
    breakEvenCosts: number | null;
    hsaRate: number;
    fsaRate: number;
  } | null;
}

export interface DuplicateMatch {
  /** The copy that would be removed */
  removeId: string;
  confidence: 'exact' | 'likely' | 'possible';
  accountName: string;
  amount: number;
  keep: { date: Date; description: string };
  remove: { date: Date; description: string };
}

export interface DuplicateReport {
  rowsToRemove: number;
  /** Positive cents of spending currently counted twice */
  extraSpending: number;
  /** Positive cents of income currently counted twice */
  extraIncome: number;
  firstDate: Date | null;
  lastDate: Date | null;
  byMonth: Record<string, number>;
  examples: Array<{ accountName: string; date: Date; amount: number; description: string; copies: number }>;
}

export const PRIORITY_LABELS: Record<BillPriority, string> = {
  essential: 'Must pay',
  important: 'Important',
  flexible: 'Can wait',
  optional: 'Can cut',
};

export const PRIORITY_HELP: Record<BillPriority, string> = {
  essential: 'Housing, utilities, insurance, loans: pay these first',
  important: 'Pay on time if at all possible',
  flexible: 'Can be paid a little late without real harm',
  optional: 'Can be paused or cancelled if money is short',
};
