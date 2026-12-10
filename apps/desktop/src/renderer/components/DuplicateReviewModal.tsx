import { useEffect, useState } from 'react';
import type { DuplicateReport } from '../../shared/money-types';

interface DuplicateReviewModalProps {
  report: DuplicateReport;
  onClose: () => void;
  /** Called after duplicates were removed */
  onRemoved: (removed: number) => void;
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const day = (d: Date | string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const monthName = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

/**
 * Explain and remove transactions that were imported more than once.
 * Nothing is removed until the user confirms; the app backs up first.
 */
export default function DuplicateReviewModal({ report, onClose, onRemoved }: DuplicateReviewModalProps) {
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<{ removed: number; backupPath: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !working) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, working]);

  const remove = async () => {
    setWorking(true);
    setError(null);
    try {
      const r = await window.api.transactions.removeDuplicates();
      setResult(r);
      onRemoved(r.removed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove duplicates');
    } finally {
      setWorking(false);
    }
  };

  const months = Object.entries(report.byMonth).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="modal-overlay" onClick={() => { if (!working) onClose(); }}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dup-title"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: 760, width: '95%', maxHeight: '90vh', overflow: 'auto' }}
        data-testid="duplicate-review-modal"
      >
        <div className="modal-header">
          <h3 id="dup-title">Transactions imported twice</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close" disabled={working}>&times;</button>
        </div>

        {result ? (
          <div role="status" data-testid="duplicate-result">
            <p><strong>Removed {result.removed.toLocaleString()} duplicate transactions.</strong> Reports, budgets and forecasts for those months now count each transaction once.</p>
            <p className="muted" style={{ fontSize: 13 }}>A backup was saved first: <code>{result.backupPath}</code></p>
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>{report.rowsToRemove.toLocaleString()} transactions</strong> from{' '}
              {report.firstDate ? day(report.firstDate) : '?'} to {report.lastDate ? day(report.lastDate) : '?'} were imported
              more than once, usually because the same statement was imported again in a different format (the bank
              pads descriptions with extra spaces in one export and not the other).
            </p>
            <p>
              Right now <strong>{money(report.extraSpending)} of spending</strong> and{' '}
              <strong>{money(report.extraIncome)} of income</strong> are counted twice in reports, trends, budgets
              and forecasts that cover those months.
            </p>

            <section className="plan-section">
              <h4>What happens</h4>
              <ul style={{ marginTop: 0 }}>
                <li>One copy of each is kept; the extra copies are removed.</li>
                <li>Anything you did to either copy is kept: categories you picked, transfer and hidden flags, notes,
                  and links to bills, splits, tags or receipts.</li>
                <li>Identical purchases on the same day that arrived in one import (two coffees) are not touched.</li>
                <li>Your database is backed up automatically before anything changes.</li>
              </ul>
            </section>

            <section className="plan-section">
              <h4>By month</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: 13 }}>
                {months.map(([m, n]) => <span key={m}>{monthName(m)}: <strong>{n}</strong></span>)}
              </div>
            </section>

            <section className="plan-section">
              <h4>Examples</h4>
              <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
                <thead><tr><th>Date</th><th>Account</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th><th>Copies</th></tr></thead>
                <tbody>
                  {report.examples.map((e, i) => (
                    <tr key={i}>
                      <td style={{ whiteSpace: 'nowrap' }}>{day(e.date)}</td>
                      <td>{e.accountName}</td>
                      <td style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.description}>
                        {e.description.replace(/\s+/g, ' ')}
                      </td>
                      <td style={{ textAlign: 'right' }}>{(e.amount / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</td>
                      <td>{e.copies}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {error && <p role="alert" style={{ color: 'var(--color-danger)' }}>{error}</p>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
              <button className="btn btn-secondary" onClick={onClose} disabled={working}>Not now</button>
              <button className="btn btn-primary" onClick={remove} disabled={working} data-testid="remove-duplicates-btn">
                {working ? 'Backing up and removing…' : `Remove ${report.rowsToRemove.toLocaleString()} duplicates`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
