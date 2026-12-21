import { useCallback, useEffect, useState } from 'react';
import type { DuplicateMatch } from '../../shared/money-types';

interface DuplicateSearchModalProps {
  onClose: () => void;
  /** Called after duplicates were removed */
  onRemoved: () => void;
}

const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const day = (d: Date | string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const LABELS: Record<DuplicateMatch['confidence'], string> = {
  exact: 'Same text',
  likely: 'Likely',
  possible: 'Check this one',
};

/**
 * Search for transactions imported more than once and remove the ones the user
 * ticks. Matches with dates further apart start unticked.
 */
export default function DuplicateSearchModal({ onClose, onRemoved }: DuplicateSearchModalProps) {
  const [matches, setMatches] = useState<DuplicateMatch[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState(false);
  const [removed, setRemoved] = useState<{ removed: number; backupPath: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(async () => {
    setRemoved(null);
    setError(null);
    setMatches(null);
    try {
      const found = await window.api.transactions.searchDuplicates();
      setMatches(found);
      setSelected(new Set(found.filter(m => m.confidence !== 'possible').map(m => m.removeId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search for duplicates');
    }
  }, []);

  useEffect(() => { search(); }, [search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !working) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, working]);

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const remove = async () => {
    setWorking(true);
    setError(null);
    try {
      setRemoved(await window.api.transactions.removeSelectedDuplicates([...selected]));
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove duplicates');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => { if (!working) onClose(); }}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dup-search-title"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: 900, width: '95%', maxHeight: '90vh', overflow: 'auto' }}
        data-testid="duplicate-search-modal"
      >
        <div className="modal-header">
          <h3 id="dup-search-title">Search for duplicates</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close" disabled={working}>&times;</button>
        </div>

        {error && <p role="alert" style={{ color: 'var(--color-danger)' }}>{error}</p>}

        {removed ? (
          <div role="status">
            <p><strong>Removed {removed.removed.toLocaleString()} duplicate transactions.</strong></p>
            <p className="muted" style={{ fontSize: 13 }}>A backup was saved first: <code>{removed.backupPath}</code></p>
            <button className="btn btn-secondary" onClick={search}>Search again</button>{' '}
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        ) : !matches ? (
          !error && <p role="status">Searching…</p>
        ) : matches.length === 0 ? (
          <p role="status">No duplicates found.</p>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              Each row is two transactions on the same account for the same amount. Tick the ones that are really one
              transaction; the second copy is removed, and your categories and notes are kept.
            </p>
            <div style={{ display: 'flex', gap: 'var(--space-2)', marginBottom: 'var(--space-2)' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelected(new Set(matches.map(m => m.removeId)))}>Select all</button>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelected(new Set())}>Select none</button>
            </div>
            <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr><th>Remove</th><th>Keep / remove</th><th>Account</th><th style={{ textAlign: 'right' }}>Amount</th><th>Match</th></tr>
              </thead>
              <tbody>
                {matches.map(m => (
                  <tr key={m.removeId}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.has(m.removeId)}
                        onChange={() => toggle(m.removeId)}
                        aria-label={`Remove duplicate of ${m.keep.description}`}
                      />
                    </td>
                    <td style={{ wordBreak: 'break-word' }}>
                      <div>Keep: {day(m.keep.date)}, {m.keep.description.replace(/\s+/g, ' ')}</div>
                      <div className="muted">Remove: {day(m.remove.date)}, {m.remove.description.replace(/\s+/g, ' ')}</div>
                    </td>
                    <td>{m.accountName}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(m.amount)}</td>
                    <td>{LABELS[m.confidence]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
              <button className="btn btn-secondary" onClick={onClose} disabled={working}>Cancel</button>
              <button className="btn btn-primary" onClick={remove} disabled={working || selected.size === 0}>
                {working ? 'Backing up and removing…' : `Remove ${selected.size.toLocaleString()} selected`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
