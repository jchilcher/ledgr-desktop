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
