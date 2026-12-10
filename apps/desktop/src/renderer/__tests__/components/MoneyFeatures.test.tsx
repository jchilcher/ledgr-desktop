import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MoneyOverview from '../../components/MoneyOverview';
import SpendingPlanModal from '../../components/SpendingPlanModal';
import MerchantReview from '../../components/MerchantReview';
import DuplicateReviewModal from '../../components/DuplicateReviewModal';
import EquityIncomeCard from '../../components/EquityIncomeCard';
import OpportunitiesPanel from '../../components/OpportunitiesPanel';
import RecurringItems from '../../components/RecurringItems';
import { renderWithProviders } from '../helpers/render-helpers';
import { setupWindowApi, cleanupWindowApi } from '../helpers/render-helpers';
import type { Account, Category, Transaction } from '../../../shared/types';
import type { SpendingPlanResult, ReviewGroup } from '../../../shared/money-types';

const accounts = [
  { id: 'chk', name: 'Checking', type: 'checking', balance: 154200 },
  { id: 'sav', name: 'Savings', type: 'savings', balance: 905700 },
] as Account[];

function planResult(overrides: Partial<SpendingPlanResult['plan']> = {}, risk: SpendingPlanResult['risk'] = null): SpendingPlanResult {
  const today = new Date(2026, 11, 1);
  return {
    plan: {
      safeToSpend: 107800,
      perDay: 10800,
      status: 'healthy',
      headline: '$1,200 to spend until Fri, Dec 11, after bills.',
      today,
      nextPayday: { date: new Date(2026, 11, 11), amount: 225600, description: 'ACME CORP Payroll', recurringItemId: 'pay' },
      daysUntilPayday: 10,
      horizonEnd: new Date(2026, 11, 31),
      usualSpendingUntilPayday: 49400,
      breakdown: {
        accounts: [{ id: 'chk', name: 'Checking', balance: 154200 }],
        startingBalance: 154200,
        income: [],
        bills: [{ date: new Date(2026, 11, 2), description: 'Guard Ins', amount: -10300, recurringItemId: 'ins', priority: 'essential' }],
        overdue: [],
        reservedEverydaySpending: 0,
        cushion: 10000,
        lowPointDate: new Date(2026, 11, 2),
        lowPointBalance: 116800,
      },
      flows: [],
      ...overrides,
    },
    risk,
    settings: { accountIds: [], cushion: 10000 },
    setAside: 905700,
    owedOnCards: -400600,
    everydaySpendingPerDay: 4900,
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
      savingsBackup: { available: 905700, needed: 105000, moveBy: new Date(2026, 11, 16), covers: true, accountNames: ['Savings'] },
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
        accounts={[...accounts, { id: 'card', name: 'Amazon Card', type: 'credit', balance: -400600 } as Account]}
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
    examples: [{ accountName: 'Checking', date: new Date(2025, 0, 21), amount: -15600, description: 'APX     SUREPAY-S1 250121', copies: 2 }],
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
      id: 'srp', description: 'APX SUREPAY', amount: -16800, frequency: 'monthly', startDate: new Date(2024, 6, 20),
      nextOccurrence: new Date(2026, 11, 20), itemType: 'bill', enableReminders: true, autopay: true, isActive: true, createdAt: new Date(),
    }]);
    api.recurring.displayNames.mockResolvedValue(['Apx Surepay']);
    api.recurring.getEstimates.mockResolvedValue({
      srp: { kind: 'seasonal', nextAmount: 16800, nextDate: new Date(2026, 11, 20), low: 13900, high: 36200, explanation: 'Follows the seasons', backtestError: 0.069, historySize: 29 },
    });
    renderWithProviders(<RecurringItems />);
    const info = await screen.findByTestId('variable-bill-info');
    expect(info).toHaveTextContent('Varies with the season: next one about $186.21, usually $153.95–$402.47');
    expect(info.getAttribute('title')).toContain('within about 7%');
  });
});

describe('EquityIncomeCard', () => {
  let api: ReturnType<typeof setupWindowApi>;
  beforeEach(() => { api = setupWindowApi(); });
  afterEach(() => { cleanupWindowApi(); jest.clearAllMocks(); });

  const view = {
    source: 'Mspbna Ach Trnsfr', accountName: 'Checking', last12: 4021600, prior12: 4222100, growth: 0.95, spread: 0.19,
    upcoming: [{ date: new Date(2027, 2, 6), expected: 361900, low: 326000, high: 478200, lastYear: 379900 }],
    expectedNext12: 3432400, lowNext12: 2782600, highNext12: 4082200, backtestTotalError: 0.085,
    byQuarter: [{ quarter: '2026 Q1', amount: 379900 }, { quarter: '2026 Q2', amount: 1456600 }],
    recentDeposits: [],
    standInItems: [{ id: 'b1', name: 'Bonus Q1', amount: 377500, frequency: 'yearly' }],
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
    monthlyIncome: 828400, monthlySpending: 819900,
    comparison: [{ key: 'foodAway', label: 'Eating out', yours: 174900, typical: 39167, categories: [{ categoryId: 'd', name: 'Dining Out', monthly: 174900 }] }],
    opportunities: [
      { id: 'category-foodAway', title: 'Eating out: $1,500 a month vs about $392 for 3-person households', detail: 'A budget of $1,150 a month...', annualImpact: 719300, action: { type: 'budget', categoryId: 'd', categoryName: 'Dining Out', monthly: 115000 } },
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
