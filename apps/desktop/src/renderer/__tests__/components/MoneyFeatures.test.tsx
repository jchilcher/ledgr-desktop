import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MoneyOverview from '../../components/MoneyOverview';
import SpendingPlanModal from '../../components/SpendingPlanModal';
import MerchantReview from '../../components/MerchantReview';
import { setupWindowApi, cleanupWindowApi } from '../helpers/render-helpers';
import type { Account, Category, Transaction } from '../../../shared/types';
import type { SpendingPlanResult, ReviewGroup } from '../../../shared/money-types';

const accounts = [
  { id: 'chk', name: 'Checking', type: 'checking', balance: 171373 },
  { id: 'sav', name: 'Savings', type: 'savings', balance: 1006332 },
] as Account[];

function planResult(overrides: Partial<SpendingPlanResult['plan']> = {}, risk: SpendingPlanResult['risk'] = null): SpendingPlanResult {
  const today = new Date(2026, 11, 1);
  return {
    plan: {
      safeToSpend: 119763,
      perDay: 11976,
      status: 'healthy',
      headline: '$1,198 to spend until Fri, Dec 11, after bills.',
      today,
      nextPayday: { date: new Date(2026, 11, 11), amount: 250638, description: 'Godaddy Payroll', recurringItemId: 'pay' },
      daysUntilPayday: 10,
      horizonEnd: new Date(2026, 11, 31),
      usualSpendingUntilPayday: 54890,
      breakdown: {
        accounts: [{ id: 'chk', name: 'Checking', balance: 171373 }],
        startingBalance: 171373,
        income: [],
        bills: [{ date: new Date(2026, 11, 2), description: 'Mercury Ins', amount: -11450, recurringItemId: 'ins', priority: 'essential' }],
        overdue: [],
        reservedEverydaySpending: 0,
        cushion: 10000,
        lowPointDate: new Date(2026, 11, 2),
        lowPointBalance: 129763,
      },
      flows: [],
      ...overrides,
    },
    risk,
    settings: { accountIds: [], cushion: 10000 },
    setAside: 1006332,
    owedOnCards: -445084,
    everydaySpendingPerDay: 5489,
    bills: [
      { recurringItemId: 'ins', name: 'Mercury Ins', amount: 11450, priority: 'essential', priorityLabel: 'Must pay', isDefault: true },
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
    expect(screen.getByTestId('money-have')).toHaveTextContent('$1,714');
    expect(screen.getByTestId('money-have')).toHaveTextContent('$10,063 set aside in savings');
    expect(screen.getByTestId('money-have')).toHaveTextContent('$4,451 owed on cards');
    expect(screen.getByTestId('safe-to-spend-amount')).toHaveTextContent('$1,198');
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

  it('warns about accounts that have not been updated', () => {
    const onNavigate = jest.fn();
    render(
      <MoneyOverview
        accounts={[...accounts, { id: 'card', name: 'Amazon Card', type: 'credit', balance: -445084 } as Account]}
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
    expect(screen.getByTestId('bill-priorities')).toHaveTextContent('Mercury Ins');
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
