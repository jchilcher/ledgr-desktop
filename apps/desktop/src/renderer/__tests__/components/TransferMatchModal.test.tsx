import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TransferMatchModal from '../../components/TransferMatchModal';
import { setupWindowApi, cleanupWindowApi } from '../helpers/render-helpers';
import type { Account } from '../../../shared/types';
import type { TransferPairSummary } from '../../../shared/window.d';

const accounts = [
  { id: 'chk', name: 'Checking', type: 'checking' },
  { id: 'card', name: 'Amazon Card', type: 'credit' },
] as Account[];

const side = (id: string, accountId: string, amount: number, description: string) => ({
  id, accountId, amount, description, date: new Date(2026, 0, 13), isInternalTransfer: false,
});

const pairs: TransferPairSummary[] = [
  {
    outflow: side('o1', 'chk', -40000, 'CHASE CREDIT CRD EPAY'),
    inflow: side('i1', 'card', 40000, 'Payment Thank You-Mobile'),
    daysApart: -1, confidence: 'high', reason: 'Credit card payment',
  },
  {
    outflow: side('o2', 'chk', -1619, 'NETFLIX.COM'),
    inflow: side('i2', 'card', 1619, 'AMAZON REFUND'),
    daysApart: 1, confidence: 'medium', reason: 'Matching amounts in two accounts',
  },
];

describe('TransferMatchModal', () => {
  let api: ReturnType<typeof setupWindowApi>;

  beforeEach(() => {
    api = setupWindowApi();
  });

  afterEach(() => {
    cleanupWindowApi();
    jest.clearAllMocks();
  });

  it('pre-selects only high-confidence pairs and marks both sides', async () => {
    api.transactions.findTransferPairs.mockResolvedValue(pairs);
    api.transactions.markAsTransfers.mockResolvedValue(2);
    const onMarked = jest.fn();
    render(<TransferMatchModal accounts={accounts} onClose={jest.fn()} onMarked={onMarked} />);

    const confirm = await screen.findByTestId('transfer-match-confirm');
    expect(confirm).toHaveTextContent('Mark 1 as transfer');
    expect(screen.getByText('Check: may be a coincidence')).toBeInTheDocument();

    fireEvent.click(confirm);
    await waitFor(() => expect(onMarked).toHaveBeenCalledWith(1));
    expect(api.transactions.markAsTransfers).toHaveBeenCalledWith(['o1', 'i1']);
  });

  it('can select every pair', async () => {
    api.transactions.findTransferPairs.mockResolvedValue(pairs);
    const onMarked = jest.fn();
    render(<TransferMatchModal accounts={accounts} onClose={jest.fn()} onMarked={onMarked} />);

    fireEvent.click(await screen.findByLabelText('Select all pairs'));
    const confirm = screen.getByTestId('transfer-match-confirm');
    expect(confirm).toHaveTextContent('Mark 2 as transfers');
    fireEvent.click(confirm);
    await waitFor(() => expect(onMarked).toHaveBeenCalledWith(2));
    expect(api.transactions.markAsTransfers).toHaveBeenCalledWith(['o1', 'i1', 'o2', 'i2']);
  });

  it('shows an empty state when nothing is found', async () => {
    render(<TransferMatchModal accounts={accounts} onClose={jest.fn()} onMarked={jest.fn()} />);
    expect(await screen.findByTestId('transfer-match-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('transfer-match-confirm')).not.toBeInTheDocument();
  });
});
