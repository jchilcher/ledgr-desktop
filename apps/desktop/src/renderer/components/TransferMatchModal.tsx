import { useEffect, useMemo, useState } from 'react';
import type { Account } from '../../shared/types';
import type { TransferPairSummary } from '../../shared/window.d';

interface TransferMatchModalProps {
  accounts: Account[];
  onClose: () => void;
  /** Called after transactions were flagged, with the number of pairs marked. */
  onMarked: (pairCount: number) => void;
}

const pairKey = (p: TransferPairSummary) => `${p.outflow.id}|${p.inflow.id}`;

const formatMoney = (cents: number) =>
  (Math.abs(cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

const formatDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Review and flag likely transfers between the user's own accounts
 * (credit card payments, savings sweeps). Unflagged, each one is counted as
 * spending in one account and income in the other.
 */
export default function TransferMatchModal({ accounts, onClose, onMarked }: TransferMatchModalProps) {
  const [pairs, setPairs] = useState<TransferPairSummary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountName = useMemo(() => {
    const map = new Map(accounts.map(a => [a.id, a.name]));
    return (id: string) => map.get(id) ?? 'Unknown account';
  }, [accounts]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const found = await window.api.transactions.findTransferPairs();
        if (cancelled) return;
        setPairs(found);
        // Pre-select only pairs whose descriptions look like transfers
        setSelected(new Set(found.filter(p => p.confidence === 'high').map(pairKey)));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not search for transfers');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const toggle = (key: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const allSelected = pairs.length > 0 && selected.size === pairs.length;
  const highCount = pairs.filter(p => p.confidence === 'high').length;
  const selectedTotal = pairs
    .filter(p => selected.has(pairKey(p)))
    .reduce((sum, p) => sum + Math.abs(p.outflow.amount), 0);

  const handleMark = async () => {
    const chosen = pairs.filter(p => selected.has(pairKey(p)));
    if (chosen.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const ids = chosen.flatMap(p => [p.outflow, p.inflow].filter(s => !s.isInternalTransfer).map(s => s.id));
      await window.api.transactions.markAsTransfers(ids);
      onMarked(chosen.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark transfers');
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
      onClick={() => { if (!saving) onClose(); }}
      data-testid="transfer-match-overlay"
    >
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-match-title"
        style={{ maxWidth: '980px', width: '95%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
        onClick={e => e.stopPropagation()}
        data-testid="transfer-match-modal"
      >
        <h3 id="transfer-match-title" style={{ marginTop: 0 }}>Find transfers between your accounts</h3>
        <p style={{ marginTop: 0, color: 'var(--color-text-muted)' }}>
          Card payments and moves between your own accounts show up twice: as spending in one account and
          income in the other. Marking them as transfers keeps them out of spending, income, budgets and the
          all-accounts forecast. Account balances don&apos;t change.
        </p>

        {loading && <p>Searching your transactions…</p>}
        {error && <p style={{ color: 'var(--color-danger)' }} role="alert">{error}</p>}

        {!loading && !error && pairs.length === 0 && (
          <p data-testid="transfer-match-empty">No unflagged transfers found. Everything that looks like a transfer is already marked.</p>
        )}

        {!loading && pairs.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-2)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(pairs.map(pairKey)))}
                  aria-label="Select all pairs"
                />
                Select all
              </label>
              <span style={{ color: 'var(--color-text-muted)' }}>
                {pairs.length} possible pair{pairs.length !== 1 ? 's' : ''}
                {highCount < pairs.length && ` · ${pairs.length - highCount} need a closer look (not pre-selected)`}
              </span>
            </div>
            <div style={{ overflow: 'auto', flex: 1, border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)' }}>
              <table className="data-table" style={{ width: '100%' }} data-testid="transfer-match-table">
                <thead>
                  <tr>
                    <th style={{ width: 32 }}></th>
                    <th>Date</th>
                    <th>From</th>
                    <th>To</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th>Why</th>
                  </tr>
                </thead>
                <tbody>
                  {pairs.map(p => {
                    const key = pairKey(p);
                    const gap = p.daysApart === 0 ? 'same day' : `${Math.abs(p.daysApart)}d ${p.daysApart > 0 ? 'later' : 'earlier'}`;
                    return (
                      <tr key={key} onClick={() => toggle(key)} style={{ cursor: 'pointer' }}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.has(key)}
                            onChange={() => toggle(key)}
                            onClick={e => e.stopPropagation()}
                            aria-label={`Mark ${p.outflow.description} as transfer`}
                          />
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDate(p.outflow.date)}</td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{accountName(p.outflow.accountId)}</div>
                          <div style={{ fontSize: '0.85em', color: 'var(--color-text-muted)' }}>{p.outflow.description}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{accountName(p.inflow.accountId)}</div>
                          <div style={{ fontSize: '0.85em', color: 'var(--color-text-muted)' }}>
                            {p.inflow.description} · {gap}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{formatMoney(p.outflow.amount)}</td>
                        <td style={{ fontSize: '0.85em' }}>
                          {p.reason}
                          {p.confidence === 'medium' && (
                            <div style={{ color: 'var(--color-warning)' }}>Check: may be a coincidence</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
          {selected.size > 0 && (
            <span style={{ marginRight: 'auto', color: 'var(--color-text-muted)' }}>
              {selected.size} selected · {formatMoney(selectedTotal)} moved
            </span>
          )}
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>
            {pairs.length === 0 ? 'Close' : 'Cancel'}
          </button>
          {pairs.length > 0 && (
            <button
              className="btn btn-primary"
              onClick={handleMark}
              disabled={saving || selected.size === 0}
              data-testid="transfer-match-confirm"
            >
              {saving ? 'Marking…' : `Mark ${selected.size} as transfer${selected.size !== 1 ? 's' : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
