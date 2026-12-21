/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import DuplicateSearchModal from '../../components/DuplicateSearchModal';

const match = (removeId: string, confidence: 'likely' | 'possible') => ({
  removeId, confidence, accountName: 'Checking', amount: -1234,
  keep: { date: new Date(2026, 2, 4), description: `Sample shop ${removeId}` },
  remove: { date: new Date(2026, 2, 4), description: 'Sample' },
});

describe('DuplicateSearchModal', () => {
  it('ticks only the likely matches and removes just what is ticked', async () => {
    const searchDuplicates = jest.fn().mockResolvedValue([match('a', 'likely'), match('b', 'possible')]);
    const removeSelectedDuplicates = jest.fn().mockResolvedValue({ removed: 1, backupPath: 'backup.db' });
    (window as unknown as { api: unknown }).api = { transactions: { searchDuplicates, removeSelectedDuplicates } };
    const onRemoved = jest.fn();
    render(<DuplicateSearchModal onClose={jest.fn()} onRemoved={onRemoved} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove 1 selected' }));

    expect(await screen.findByText('Removed 1 duplicate transactions.')).toBeInTheDocument();
    expect(removeSelectedDuplicates).toHaveBeenCalledWith(['a']);
    expect(onRemoved).toHaveBeenCalled();
  });
});
