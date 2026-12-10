import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MoneyOverview from '../../components/MoneyOverview';
import SpendingPlanModal from '../../components/SpendingPlanModal';
import MerchantReview from '../../components/MerchantReview';
import DuplicateReviewModal from '../../components/DuplicateReviewModal';
import EquityIncomeCard from '../../components/EquityIncomeCard';
import OpportunitiesPanel from '../../components/OpportunitiesPanel';
import GrowPage from '../../components/GrowPage';
import RecurringItems from '../../components/RecurringItems';
import { renderWithProviders } from '../helpers/render-helpers';
import { setupWindowApi, cleanupWindowApi } from '../helpers/render-helpers';
import type { Account, Category, Transaction } from '../../../shared/types';
import type { SpendingPlanResult, ReviewGroup } from '../../../shared/money-types';

const accounts = [
  { id: 'chk', name: 'Checking', type: 'checking', balance: 154200 },
  { id: 'sav', name: 'Savings', type: 'savings', balance: 1000000 },
] as Account[];

function planResult(overrides: Partial<SpendingPlanResult['plan']> = {}, risk: SpendingPlanResult['risk'] = null): SpendingPlanResult {
  const today = new Date(2026, 11, 1);
  return {
    plan: {
      safeToSpend: 120000,
      perDay: 12000,
      status: 'healthy',
      headline: '$1,200 to spend until Fri, Dec 11, after bills.',
      today,
      nextPayday: { date: new Date(2026, 11, 11), amount: 250000, description: 'Acme Corp Payroll', recurringItemId: 'pay' },
      daysUntilPayday: 10,
      horizonEnd: new Date(2026, 11, 31),
      usualSpendingUntilPayday: 55000,
      breakdown: {
        accounts: [{ id: 'chk', name: 'Checking', balance: 154200 }],
        startingBalance: 154200,
        income: [],
        bills: [{ date: new Date(2026, 11, 2), description: 'Guard Ins', amount: -10300, recurringItemId: 'ins', priority: 'essential' }],
        overdue: [],
        reservedEverydaySpending: 0,
        cushion: 10000,
        lowPointDate: new Date(2026, 11, 2),
        lowPointBalance: 130000,
      },
      flows: [],
      ...overrides,
    },
    risk,
    settings: { accountIds: [], cushion: 10000 },
    setAside: 1000000,
    owedOnCards: -400000,
    everydaySpendingPerDay: 5500,
    expectedEquity: [],
    savingsBackup: null,
    bills: [
      { recurringItemId: 'ins', name: 'Guard Ins', amount: 10300, priority: 'essential', priorityLabel: 'Must pay', isDefault: true },
      { recurringItemId: 'nfx', name: 'Netflix', amount: 1999, priority: 'optional', priorityLabel: 'Can cut', isDefault: true },
    ],
  };
}

describe('MoneyOverview', () => {
  it('answers have / spent / safe to spend, and opens the math', () => {
    const onOpenPlan = jest.fn();
    render(
      <MoneyOverview
        accounts={accounts}
        transactions={[] as Transaction[]}
        spendingPlan={planResult()}
        freshness={[]}
        onOpenPlan={onOpenPlan}
        onNavigate={jest.fn()}
      />
    );
    expect(screen.getByTestId('money-have')).toHaveTextContent('$1,542');
    expect(screen.getByTestId('money-have')).toHaveTextContent('$10,000 set aside in savings');
    expect(screen.getByTestId('money-have')).toHaveTextContent('$4,000 owed on cards');
    expect(screen.getByTestId('safe-to-spend-amount')).toHaveTextContent('$1,200');
    expect(screen.getByTestId('money-safe')).toHaveTextContent('About $120 a day for 10 days');
    fireEvent.click(screen.getByTestId('money-safe'));
    expect(onOpenPlan).toHaveBeenCalled();
  });

  it('shows risk mode with steps when bills do not fit', () => {
    render(
      <MoneyOverview
        accounts={accounts}
        transactions={[]}
        spendingPlan={planResult(
          { safeToSpend: -50000, status: 'shortfall', headline: "You're $500 short of covering your bills before Dec 16." },
          { shortfall: 50000, items: [], freed: 1999, remainingShortfall: 48001, everydayLimitPerDay: 0, steps: ['Pause Netflix ($20)'] }
        )}
        freshness={[]}
        onOpenPlan={jest.fn()}
        onNavigate={jest.fn()}
      />
    );
    expect(screen.getByTestId('risk-panel')).toHaveTextContent('Pause Netflix');
    expect(screen.getByTestId('safe-to-spend-amount')).toHaveTextContent('-$500');
  });

  it('does not raise the alarm when savings covers a short stretch', () => {
    const result = {
      ...planResult(
        { safeToSpend: -50000, status: 'shortfall', headline: "You're $500 short of covering your bills before Dec 16." },
        { shortfall: 50000, items: [], freed: 0, remainingShortfall: 50000, everydayLimitPerDay: 0, steps: ['Call ahead about Mortgage'] }
      ),
      savingsBackup: { available: 1000000, needed: 105000, moveBy: new Date(2026, 11, 16), covers: true, accountNames: ['Savings'] },
    };
    render(<MoneyOverview accounts={accounts} transactions={[]} spendingPlan={result} freshness={[]} onOpenPlan={jest.fn()} onNavigate={jest.fn()} />);
    expect(screen.getByTestId('savings-backup-panel')).toHaveTextContent('Savings ($10,000) covers it');
    expect(screen.getByTestId('savings-backup-panel')).toHaveTextContent('Move about $1,050 to checking before Dec 16');
    expect(screen.queryByTestId('risk-panel')).not.toBeInTheDocument();
  });

  it('warns about accounts that have not been updated', () => {
    const onNavigate = jest.fn();
    render(
      <MoneyOverview
        accounts={[...accounts, { id: 'card', name: 'Amazon Card', type: 'credit', balance: -400000 } as Account]}
        transactions={[]}
        spendingPlan={null}
        freshness={[{ accountId: 'card', name: 'Amazon Card', type: 'credit', lastTransactionDate: new Date(2026, 2, 12), daysSinceLastTransaction: 264, stale: true }]}
        onOpenPlan={jest.fn()}
        onNavigate={onNavigate}
      />
    );
    expect(screen.getByTestId('stale-accounts-banner')).toHaveTextContent('Amazon Card (last transaction Mar 12)');
    fireEvent.click(screen.getByText('Import'));
    expect(onNavigate).toHaveBeenCalledWith('import');
  });
});

describe('SpendingPlanModal', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  it('shows the math and lets you re-rank a bill', async () => {
    const onChanged = jest.fn();
    render(<SpendingPlanModal result={planResult()} accounts={accounts} onClose={jest.fn()} onChanged={onChanged} />);
    expect(screen.getByText('Lowest your balance gets (Wed, Dec 2)')).toBeInTheDocument();
    expect(screen.getByTestId('bill-priorities')).toHaveTextContent('Guard Ins');
    fireEvent.change(screen.getByLabelText('Priority for Netflix'), { target: { value: 'flexible' } });
    await waitFor(() => expect(api.recurring.setPriority).toHaveBeenCalledWith('nfx', 'flexible'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('saves which accounts count as spendable', async () => {
    render(<SpendingPlanModal result={planResult()} accounts={accounts} onClose={jest.fn()} onChanged={jest.fn()} />);
    fireEvent.click(screen.getByLabelText(/Savings/));
    fireEvent.click(screen.getByText('Save settings'));
    await waitFor(() => expect(api.spendingPlan.setSettings).toHaveBeenCalledWith({ accountIds: ['chk', 'sav'], cushion: 10000 }));
  });
});

describe('MerchantReview', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const categories = [
    { id: 'dining', name: 'Dining Out', type: 'expense', isDefault: true },
    { id: 'uncat', name: 'Uncategorized', type: 'expense', isDefault: true },
  ] as Category[];

  const group = (merchant: string, ids: string[], confidence: number): ReviewGroup => ({
    merchant, sample: merchant.toUpperCase(), transactionIds: ids, count: ids.length, total: -1500 * ids.length,
    latestDate: new Date(2026, 10, 20),
    suggestion: { categoryId: 'dining', confidence, source: 'merchant', reason: `You filed all 3 ${merchant} transactions under Dining Out` },
  });

  it('files a whole merchant at once with the suggested category', async () => {
    api.categorize.reviewGroups.mockResolvedValue([group('Paris Baguette', ['a', 'b'], 0.8)]);
    render(<MerchantReview categories={categories} />);
    const fileBtn = await screen.findByText('File 2');
    expect(screen.getByText(/80% sure/)).toBeInTheDocument();
    fireEvent.click(fileBtn);
    await waitFor(() => expect(api.transactions.bulkUpdateCategoryByIds).toHaveBeenCalledWith(['a', 'b'], 'dining'));
    expect(await screen.findByRole('status')).toHaveTextContent('Filed 2 Paris Baguette transactions under Dining Out');
  });

  it('offers to auto-file only the confident groups', async () => {
    api.categorize.reviewGroups.mockResolvedValueOnce([group('Lennys Burger', ['a', 'b', 'c'], 0.97), group('Odd Shop', ['d'], 0.6)]);
    api.categorize.autoApply.mockResolvedValue({ updated: 3 });
    render(<MerchantReview categories={categories} />);
    // Only the 97% group counts towards auto-filing
    expect(await screen.findByTestId('auto-file-btn')).toHaveTextContent("Auto-file 3 I'm sure about");
    fireEvent.click(screen.getByTestId('auto-file-btn'));
    await waitFor(() => expect(api.categorize.autoApply).toHaveBeenCalled());
    expect(await screen.findByRole('status')).toHaveTextContent('Filed 3 transactions using your past choices');
  });
});

describe('DuplicateReviewModal', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const report = {
    rowsToRemove: 2927, extraSpending: 18359408, extraIncome: 19021687,
    firstDate: new Date(2024, 7, 15), lastDate: new Date(2026, 2, 13),
    byMonth: { '2024-08': 48, '2024-09': 162 },
    examples: [{ accountName: 'Checking', date: new Date(2025, 0, 21), amount: -15000, description: 'APX     SUREPAY-S1 250121', copies: 2 }],
  };

  it('explains the impact and only removes after the user confirms', async () => {
    const onRemoved = jest.fn();
    api.transactions.removeDuplicates.mockResolvedValue({ removed: 2927, backupPath: 'C:/backups/ledgr-pre-duplicate-cleanup.db' });
    render(<DuplicateReviewModal report={report} onClose={jest.fn()} onRemoved={onRemoved} />);
    expect(screen.getByTestId('duplicate-review-modal')).toHaveTextContent('$183,594 of spending');
    expect(screen.getByText('APX SUREPAY-S1 250121')).toBeInTheDocument();
    expect(api.transactions.removeDuplicates).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('remove-duplicates-btn'));
    expect(await screen.findByTestId('duplicate-result')).toHaveTextContent('Removed 2,927 duplicate transactions');
    expect(onRemoved).toHaveBeenCalledWith(2927);
  });
});

describe('RecurringItems variable bills', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  it('shows that a usage-based bill varies and what the next one will be', async () => {
    api.recurring.getAll.mockResolvedValue([{
      id: 'srp', description: 'APX SUREPAY', amount: -16000, frequency: 'monthly', startDate: new Date(2024, 6, 20),
      nextOccurrence: new Date(2026, 11, 20), itemType: 'bill', enableReminders: true, autopay: true, isActive: true, createdAt: new Date(),
    }]);
    api.recurring.displayNames.mockResolvedValue(['Apx Surepay']);
    api.recurring.getEstimates.mockResolvedValue({
      srp: { kind: 'seasonal', nextAmount: 16000, nextDate: new Date(2026, 11, 20), low: 12000, high: 35000, explanation: 'Follows the seasons', backtestError: 0.069, historySize: 29 },
    });
    renderWithProviders(<RecurringItems />);
    const info = await screen.findByTestId('variable-bill-info');
    expect(info).toHaveTextContent('Varies with the season: next one about $160.00, usually $120.00–$350.00');
    expect(info.getAttribute('title')).toContain('within about 7%');
  });
});

describe('EquityIncomeCard', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const view = {
    source: 'Mspbna Ach Trnsfr', accountName: 'Checking', last12: 4000000, prior12: 4200000, growth: 0.95, spread: 0.19,
    upcoming: [{ date: new Date(2027, 2, 6), expected: 400000, low: 320000, high: 480000, lastYear: 420000 }],
    expectedNext12: 3600000, lowNext12: 2900000, highNext12: 4300000, backtestTotalError: 0.085,
    byQuarter: [{ quarter: '2026 Q1', amount: 420000 }, { quarter: '2026 Q2', amount: 1600000 }],
    recentDeposits: [],
    standInItems: [{ id: 'b1', name: 'Bonus Q1', amount: 420000, frequency: 'yearly' }],
    rsu: null,
  };

  it('shows stock income, the expected range, and why it is not spendable yet', async () => {
    api.equity.get.mockResolvedValue(view);
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-last12')).toHaveTextContent('$40,000');
    expect(screen.getByTestId('equity-next12')).toHaveTextContent('$36,000');
    expect(screen.getByTestId('equity-income-card')).toHaveTextContent('5% less than the year before');
    expect(screen.getByTestId('equity-income-card')).toHaveTextContent('9% off for the last 12 months');
    expect(screen.getByTestId('equity-upcoming')).toHaveTextContent('$4,000');
    expect(screen.getByTestId('equity-income-card')).toHaveTextContent("Safe to spend doesn't count it until it arrives");
  });

  it('offers to turn off the fixed items it replaces', async () => {
    api.equity.get.mockResolvedValueOnce(view).mockResolvedValueOnce({ ...view, standInItems: [] });
    api.equity.retireStandIns.mockResolvedValue({ retired: 1 });
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-standins')).toHaveTextContent('Bonus Q1');
    fireEvent.click(screen.getByTestId('equity-retire-btn'));
    expect(await screen.findByText(/Turned off 1 fixed item/)).toBeInTheDocument();
    expect(screen.queryByTestId('equity-standins')).not.toBeInTheDocument();
  });
});

describe('EquityIncomeCard with a vesting schedule', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const base = {
    source: 'Brokerage', accountName: 'Checking', last12: 1000000, prior12: 900000, growth: 1.11, spread: 0.2,
    expectedNext12: 600000, lowNext12: 450000, highNext12: 750000, backtestTotalError: null,
    byQuarter: [], recentDeposits: [], standInItems: [],
  };

  it('explains where to find the export and imports it', async () => {
    api.equity.get.mockResolvedValueOnce({ ...base, upcoming: [], rsu: null });
    api.equity.get.mockResolvedValueOnce({ ...base, upcoming: [], rsu: null });
    api.equity.importSchedule.mockResolvedValue({ imported: true, grants: 2, futureVests: 9 });
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-import-prompt')).toHaveTextContent('Stock Plan → Holdings');
    fireEvent.click(screen.getByTestId('equity-import-btn'));
    expect(await screen.findByText('Imported 2 active grants with 9 upcoming vests.')).toBeInTheDocument();
  });

  it('shows exact RSU vests, the share cliff, and a possible grant that is not counted', async () => {
    api.equity.get.mockResolvedValue({
      ...base,
      upcoming: [{ date: new Date(2027, 2, 8), expected: 190000, low: 160000, high: 220000, lastYear: 0, kind: 'rsu', shares: 30, netShares: 19 }],
      rsu: {
        symbol: 'XYZ', importedAt: new Date(2026, 11, 9), price: 100, priceSource: 'export', priceAsOf: new Date(2026, 11, 9),
        withheldShare: 0.36, grants: [{ grantDate: new Date(2026, 2, 3), granted: 240, unvested: 180, endsOn: new Date(2029, 2, 1) }],
        sharesByYear: [{ year: 2027, shares: 80 }, { year: 2028, shares: 20 }],
        backtest: [{ vestDate: new Date(2026, 11, 1), error: -0.02 }],
        possibleGrant: { expectedGrantDate: new Date(2027, 2, 3), shares: 240, firstVest: new Date(2027, 5, 1), valueNext12: 300000 },
      },
    });
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-rsu')).toHaveTextContent('2027: 80 · 2028: 20');
    expect(screen.getByTestId('equity-upcoming')).toHaveTextContent('RSU vest: 30 shares, 19 after taxes');
    expect(screen.getByTestId('equity-possible-grant')).toHaveTextContent("isn't counted");
    expect(screen.getByTestId('equity-rsu')).toHaveTextContent('within 2% of what arrived');
  });
});

describe('EquityIncomeCard ESPP', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  it('labels ESPP purchases by their basis and saves the contribution per paycheck', async () => {
    api.equity.get.mockResolvedValue({
      source: 'Brokerage', accountName: 'Checking', last12: 1000000, prior12: null, growth: 1, spread: 0.2,
      upcoming: [{ date: new Date(2027, 4, 22), expected: 1079000, low: 1025000, high: 1402700, lastYear: 0, kind: 'espp' }],
      expectedNext12: 1079000, lowNext12: 1025000, highNext12: 1402700, backtestTotalError: null,
      byQuarter: [], recentDeposits: [], standInItems: [], rsu: null,
      espp: {
        purchaseMonths: [4, 10], basis: 'recent', contributionPerPaycheck: null, paychecksPerPeriod: 13,
        contributionPerPeriod: 917100, taxShare: 0,
        recentPurchases: [{ date: new Date(2026, 10, 20), amount: 1079000 }, { date: new Date(2026, 4, 22), amount: 1205000 }],
      },
    });
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-espp')).toHaveTextContent('purchases in May and November');
    expect(screen.getByTestId('equity-upcoming')).toHaveTextContent('ESPP purchase: from your latest purchases');
    expect(screen.getByTestId('equity-upcoming')).not.toHaveTextContent('last year');
    fireEvent.change(screen.getByLabelText('ESPP contribution per paycheck'), { target: { value: '705' } });
    fireEvent.click(screen.getByTestId('espp-save'));
    await waitFor(() => expect(api.equity.setEsppContribution).toHaveBeenCalledWith(70500));
  });
});

describe('OpportunitiesPanel', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const view = {
    household: { size: 3, pets: 4 }, months: 6, windowStart: new Date(2026, 5, 1), windowEnd: new Date(2026, 11, 1),
    monthlyIncome: 800000, monthlySpending: 790000,
    comparison: [{ key: 'foodAway', label: 'Eating out', yours: 174900, typical: 39167, categories: [{ categoryId: 'd', name: 'Dining Out', monthly: 174900 }] }],
    opportunities: [
      { id: 'category-foodAway', title: 'Eating out: $1,500 a month vs about $392 for 3-person households', detail: 'A budget of $1,000 a month...', annualImpact: 719300, action: { type: 'budget', categoryId: 'd', categoryName: 'Dining Out', monthly: 115000 } },
      { id: 'uncategorized', title: "$690 a month isn't categorized", detail: 'Review it', annualImpact: null, action: { type: 'review' } },
    ],
    highYieldRate: 0.04,
    benchmark: { year: 2025, source: 'BLS CE 2025', url: 'https://www.bls.gov', typicalIncome: 13904400 },
  };

  it('ranks suggestions with their yearly value and acts on them', async () => {
    api.opportunities.get.mockResolvedValue(view);
    const onNavigate = jest.fn();
    render(<OpportunitiesPanel onNavigate={onNavigate} />);
    const items = await screen.findAllByTestId('opportunity');
    expect(items[0]).toHaveTextContent('+$7,193/yr');
    expect(screen.getByTestId('opportunities-panel')).toHaveTextContent('worth up to about $7,193 a year');
    fireEvent.click(screen.getByText('Set a budget'));
    expect(onNavigate).toHaveBeenCalledWith('budgets');
    fireEvent.click(screen.getByLabelText("Hide: $690 a month isn't categorized"));
    await waitFor(() => expect(api.opportunities.dismiss).toHaveBeenCalledWith('uncategorized'));
    expect(screen.getAllByTestId('opportunity')).toHaveLength(1);
  });

  it('shows how you compare with similar households, noting the pets', async () => {
    api.opportunities.get.mockResolvedValue(view);
    render(<OpportunitiesPanel onNavigate={jest.fn()} />);
    fireEvent.click(await screen.findByTestId('compare-toggle'));
    const table = screen.getByTestId('household-comparison');
    expect(table).toHaveTextContent('Eating out');
    expect(table).toHaveTextContent('+$1,357');
    expect(table).toHaveTextContent('You have 4 pets');
    expect(table).toHaveTextContent('$139,044');
  });

  it('asks for the household size when it is not set', async () => {
    api.opportunities.get.mockResolvedValueOnce({ ...view, household: { size: null, pets: null }, comparison: [] })
      .mockResolvedValueOnce(view);
    render(<OpportunitiesPanel onNavigate={jest.fn()} />);
    fireEvent.change(await screen.findByLabelText('People in household'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Pets'), { target: { value: '4' } });
    fireEvent.click(screen.getByTestId('household-save'));
    await waitFor(() => expect(api.opportunities.setHousehold).toHaveBeenCalledWith({ size: 3, pets: 4 }));
  });
});

describe('GrowPage', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const growth = {
    profile: { employerMatchPct: null, contributionPct: null, hsaEligible: null, investedBalance: null, realReturn: 0.05, filingStatus: null, mortgagePrincipalAndInterest: null, refiRate: null, refiTermMonths: null, refiCosts: null },
    unknowns: ['401(k) match and contribution', 'HSA eligibility', 'retirement and investment balances', 'mortgage principal & interest payment'],
    cashFlow: { months: 6, monthlyIncome: 800000, monthlySpending: 790000, monthlyTransfers: 70000, monthlySurplus: -60000, essentialsMonthly: 500000, emergencyFund: 700000 },
    duplicatesPending: 0,
    idleCash: 0,
    nextDollar: [
      { id: 'starter-fund', title: 'Starter emergency fund', status: 'done', detail: 'You have $7,000 saved.' },
      { id: 'employer-match', title: '401(k) up to the employer match', status: 'unknown', detail: 'Tell Ledgr your employer match.' },
    ],
    freedom: { fiNumber: 258000000, savingsRate: -0.077, investedBalance: null, progress: null, yearsToFreedom: null, levers: [] },
    payYears: [{ year: 2025, regular: 5000000, bonus: 500000, rsu: 0, espp: 1000000, otherStock: 1500000, total: 8000000, paychecks: 25, typicalPaycheck: 200000, partial: false }],
    tax: { years: [{ year: 2025, refunds: 300000, payments: 0 }], typicalNetRefund: 300000, perMonth: 25000, message: 'You got $3,000 back in 2025...' },
    sideIncome: null,
    mortgage: { name: 'Mortgage', balance: 25000000, rate: 0.055, statedPayment: 200000, principalAndInterest: null, base: null, extraOptions: [], refinance: null },
  };

  it('shows the plan, flags unknowns, and asks for the mortgage P&I', async () => {
    api.growth.get.mockResolvedValue(growth);
    render(<GrowPage onNavigate={jest.fn()} />);
    expect(await screen.findByTestId('next-dollar')).toHaveTextContent('about $600 a month more went out than came in');
    expect(screen.getByTestId('step-employer-match')).toHaveTextContent('Tell us');
    expect(screen.getByTestId('about-you')).toHaveTextContent('Still needed for exact answers');
    expect(screen.getByTestId('freedom')).toHaveTextContent('$2,580,000');
    expect(screen.getByTestId('freedom')).toHaveTextContent('Enter your balances above');
    expect(screen.getByTestId('pay-taxes')).toHaveTextContent('$80,000');
    expect(screen.getByTestId('mortgage')).toHaveTextContent('probably includes escrow');
  });

  it('saves what the user tells it', async () => {
    api.growth.get.mockResolvedValue(growth);
    render(<GrowPage onNavigate={jest.fn()} />);
    fireEvent.change(await screen.findByLabelText('Employer match percent'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Contribution percent'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Invested balance'), { target: { value: '25000' } });
    fireEvent.click(screen.getByTestId('save-profile'));
    await waitFor(() => expect(api.growth.setProfile).toHaveBeenCalledWith(expect.objectContaining({ employerMatchPct: 4, contributionPct: 6, investedBalance: 2500000 })));
  });
});

describe('Stock income for any broker', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const settings = { extraSources: [], excludedSources: [], esppDiscount: 0.15, esppLookback: true };

  it('offers setup when no stock deposits are found: source words and grants by hand', async () => {
    api.equity.get.mockResolvedValue(null);
    render(<EquityIncomeCard />);
    expect(await screen.findByTestId('equity-setup')).toHaveTextContent('Paid partly in company stock?');
    fireEvent.change(screen.getByLabelText('Stock deposit words'), { target: { value: 'FIDELITY, ACME PLAN' } });
    fireEvent.click(screen.getByTestId('stock-sources-save'));
    await waitFor(() => expect(api.equity.setSettings).toHaveBeenCalledWith({ extraSources: ['FIDELITY', 'ACME PLAN'] }));

    fireEvent.change(screen.getByLabelText('Grant 1 symbol'), { target: { value: 'acme' } });
    fireEvent.change(screen.getByLabelText('Grant 1 shares'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Grant 1 first vest'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Withholding percent'), { target: { value: '33' } });
    fireEvent.click(screen.getByTestId('manual-vests-save'));
    await waitFor(() => expect(api.equity.saveManualSchedule).toHaveBeenCalled());
    const arg = api.equity.saveManualSchedule.mock.calls[0][0];
    expect(arg.grants[0]).toMatchObject({ symbol: 'ACME', totalShares: 120, everyMonths: 3, vestCount: 12 });
    expect(arg.grants[0].firstVest).toEqual(new Date(2027, 2, 1));
    expect(arg.withholdingRate).toBeCloseTo(0.33);
  });

  it('uses the plan discount in the ESPP explanation and saves plan terms', async () => {
    api.equity.get.mockResolvedValue({
      source: 'Acme Stock Plan', sources: [{ key: 'acme stock plan', label: 'Acme Stock Plan' }], settings: { ...settings, esppDiscount: 0.1, esppLookback: false },
      accountName: 'Checking', last12: 2000000, prior12: null, growth: 1, spread: 0.2,
      upcoming: [], expectedNext12: 0, lowNext12: 0, highNext12: 0, backtestTotalError: null, byQuarter: [], recentDeposits: [], standInItems: [], rsu: null,
      espp: { purchaseMonths: [5], basis: 'recent', contributionPerPaycheck: null, paychecksPerPeriod: 26, contributionPerPeriod: 900000, taxShare: 0, recentPurchases: [] },
    });
    render(<EquityIncomeCard />);
    const espp = await screen.findByTestId('equity-espp');
    expect(espp).toHaveTextContent('You buy at 90% of the purchase-day price');
    expect(espp).toHaveTextContent('1.11×');
    fireEvent.change(screen.getByLabelText('ESPP discount percent'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('espp-terms-save'));
    await waitFor(() => expect(api.equity.setSettings).toHaveBeenCalledWith({ esppDiscount: 0.05, esppLookback: false }));
    // Sources can be left out
    expect(screen.getByTestId('stock-sources')).toHaveTextContent('Acme Stock Plan');
    fireEvent.click(screen.getByText('not stock income'));
    await waitFor(() => expect(api.equity.setSettings).toHaveBeenCalledWith({ excludeSource: { key: 'acme stock plan', label: 'Acme Stock Plan' } }));
  });
});

describe('Grow tools', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const base = {
    profile: { employerMatchPct: 4, contributionPct: 6, hsaEligible: null, investedBalance: null, realReturn: 0.05, filingStatus: null, mortgagePrincipalAndInterest: null, refiRate: null, refiTermMonths: null, refiCosts: null },
    unknowns: [],
    cashFlow: { months: 6, monthlyIncome: 900000, monthlySpending: 700000, monthlyTransfers: 0, monthlySurplus: 200000, essentialsMonthly: 400000, emergencyFund: 0 },
    duplicatesPending: 0, idleCash: 0, nextDollar: [],
    freedom: { fiNumber: 0, savingsRate: 0.2, investedBalance: null, progress: null, yearsToFreedom: null, levers: [] },
    payYears: [], tax: null, sideIncome: null, mortgage: null,
    w4: {
      settings: { expectedRefund: null, cushion: 30000, currentStep3: 0, currentStep4c: 0 },
      fromHistory: 300000, expectedRefund: 300000, paychecksPerYear: 26,
      plan: { action: 'reduce', step3: 270000, step4c: 0, perPaycheck: 10385, perYear: 270000 },
    },
    eatOut: {
      months: 6, monthlyTotal: 40000, visitsPerMonth: 12, savingsPerMonth: 14000, swapShare: 0.5, homeCostShare: 0.3,
      thisMonth: { spent: 5000, usualByToday: 12000, dayOfMonth: 9, daysInMonth: 31 },
      places: [{ name: 'Taco Spot', type: 'mexican', idea: 'Burrito bowls batch-cook well', monthly: 20000, visitsPerMonth: 5, perVisit: 4000, thisMonth: 4000, savingsPerMonth: 7000 }],
      settings: { swapShare: 0.5, homeCostShare: 0.3 },
    },
    health: {
      settings: { plans: [], coverage: 'family', federalRate: 0.22, stateRate: 0, stateTaxesHsa: false, payrollDeduction: true, expectedCosts: null, excludedMerchants: [] },
      limits: { year: 2027, hsa: 900000, fsa: 350000, fsaCarryover: 70000 },
      merchants: [{ key: 'walgreens', name: 'Walgreens', amount: 150000, excluded: false }],
      fromSpending: 150000, expectedCosts: 150000, comparison: null,
    },
  };

  it('tells you what to put on the W-4', async () => {
    api.growth.get.mockResolvedValue(base);
    render(<GrowPage onNavigate={jest.fn()} />);
    const plan = await screen.findByTestId('w4-plan');
    expect(plan).toHaveTextContent('enter $2,700 in Step 3');
    expect(plan).toHaveTextContent('Each paycheck grows by about $104');
    fireEvent.change(screen.getByLabelText('Expected refund'), { target: { value: '5000' } });
    fireEvent.click(screen.getByTestId('w4-save'));
    await waitFor(() => expect(api.growth.setTools).toHaveBeenCalledWith({ w4: { expectedRefund: 500000, cushion: 30000, currentStep3: 0, currentStep4c: 0 } }));
  });

  it('shows eat-out swaps with home ideas and this month\'s pace', async () => {
    api.growth.get.mockResolvedValue(base);
    render(<GrowPage onNavigate={jest.fn()} />);
    const card = await screen.findByTestId('eat-out-swaps');
    expect(card).toHaveTextContent('$400 a month');
    expect(card).toHaveTextContent('saves about $140 a month ($1,680 a year)');
    // Ideas are opt-in; the row shows only numbers and the type
    expect(screen.getByTestId('eat-out-place')).toHaveTextContent('Mexican');
    expect(screen.getByTestId('eat-out-place')).not.toHaveTextContent('batch-cook');
    fireEvent.click(screen.getByLabelText('Show home cooking ideas'));
    expect(screen.getByTestId('eat-out-place')).toHaveTextContent('Burrito bowls batch-cook well');
    expect(screen.getByTestId('eat-out-month')).toHaveTextContent('$70 less than usual');
    fireEvent.change(screen.getByLabelText('Share of visits to swap'), { target: { value: '0.75' } });
    await waitFor(() => expect(api.growth.setTools).toHaveBeenCalledWith({ eatOut: { swapShare: 0.75 } }));
  });

  it('compares health plans once both are entered', async () => {
    const hdhp = { name: 'HDHP', kind: 'hdhp', premiumPerYear: 120000, deductible: 330000, coinsurance: 0.2, outOfPocketMax: 700000, employerHsa: 100000 };
    const ppo = { name: 'PPO', kind: 'traditional', premiumPerYear: 180000, deductible: 100000, coinsurance: 0.2, outOfPocketMax: 400000, employerHsa: 0 };
    const y = (premiums: number, outOfPocket: number, taxSavings: number, employerHsa: number) => ({ premiums, outOfPocket, contribution: 0, taxSavings, employerHsa, net: premiums + outOfPocket - taxSavings - employerHsa });
    api.growth.get.mockResolvedValue({
      ...base,
      health: {
        ...base.health,
        settings: { ...base.health.settings, plans: [hdhp, ppo] },
        comparison: {
          results: [
            { plan: hdhp, account: 'HSA', expected: y(120000, 150000, 16000, 100000), bad: y(120000, 700000, 193000, 100000) },
            { plan: ppo, account: 'FSA', expected: y(180000, 110000, 35000, 0), bad: y(180000, 400000, 35000, 0) },
          ],
          bestExpected: 'HDHP', bestBad: 'PPO', breakEvenCosts: 450000, hsaRate: 0.2965, fsaRate: 0.2965,
        },
      },
    });
    render(<GrowPage onNavigate={jest.fn()} />);
    const verdict = await screen.findByTestId('health-verdict');
    expect(verdict).toHaveTextContent('In an expected year, HDHP costs less by $1,010');
    expect(verdict).toHaveTextContent('PPO costs less by $180');
    expect(verdict).toHaveTextContent('about $4,500 of medical bills');
    fireEvent.click(screen.getByLabelText('Count Walgreens'));
    await waitFor(() => expect(api.growth.setTools).toHaveBeenCalledWith({ health: expect.objectContaining({ excludedMerchants: ['walgreens'], coverage: 'family' }) }));
  });
});
