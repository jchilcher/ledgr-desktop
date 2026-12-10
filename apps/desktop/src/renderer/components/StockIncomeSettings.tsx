import { useState } from 'react';
import type { EquitySettings, ManualGrantSettings } from '../../shared/money-types';

const isoDay = (d: Date | string) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
/** yyyy-mm-dd from a date input, as a local date */
const parseDay = (v: string) => {
  const [y, m, d] = v.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

interface SourcesProps {
  settings: EquitySettings;
  /** Sources counted now (key + readable name) */
  sources: Array<{ key: string; label: string }>;
  onChanged: () => void;
}

/**
 * Where stock deposits come from. Ledgr knows the common stock-plan brokers;
 * anything else (e.g. a plain "FIDELITY" transfer) is added here, and a
 * source that isn't stock income can be left out.
 */
export function StockSourcesEditor({ settings, sources, onChanged }: SourcesProps) {
  const [words, setWords] = useState(settings.extraSources.join(', '));
  const [busy, setBusy] = useState(false);
  const run = async (p: Parameters<typeof window.api.equity.setSettings>[0]) => {
    setBusy(true);
    try {
      await window.api.equity.setSettings(p);
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-testid="stock-sources" style={{ fontSize: 13 }}>
      {sources.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          Counting deposits from:{' '}
          {sources.map(s => (
            <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 10 }}>
              <strong>{s.label}</strong>
              <button
                className="btn btn-link btn-sm"
                disabled={busy}
                onClick={() => run({ excludeSource: s })}
                title="These deposits are something else (e.g. moving your own savings)"
              >
                not stock income
              </button>
            </span>
          ))}
        </div>
      )}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        Also look for deposits containing
        <input
          value={words}
          onChange={e => setWords(e.target.value)}
          placeholder="e.g. FIDELITY, SHAREWORKS"
          aria-label="Stock deposit words"
          style={{ minWidth: 220 }}
        />
        <button
          className="btn btn-secondary btn-sm"
          disabled={busy}
          data-testid="stock-sources-save"
          onClick={() => run({ extraSources: words.split(',').map(w => w.trim()).filter(Boolean) })}
        >
          Save
        </button>
      </label>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Words from the bank description of your stock-plan transfers, separated by commas. Known stock-plan brokers
        (E*TRADE / Morgan Stanley, Schwab, Shareworks, Computershare, Carta, NetBenefits) are found automatically.
      </div>
      {settings.excludedSources.length > 0 && (
        <div style={{ marginTop: 6 }}>
          Left out:{' '}
          {settings.excludedSources.map(e => (
            <span key={e.key} style={{ marginRight: 10 }}>
              {e.label}{' '}
              <button className="btn btn-link btn-sm" disabled={busy} onClick={() => run({ includeSource: e.key })}>count again</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

interface GrantRow {
  symbol: string;
  grantDate: string;
  totalShares: string;
  firstVest: string;
  everyMonths: string;
  vestCount: string;
}

const emptyRow = (symbol = ''): GrantRow => ({ symbol, grantDate: '', totalShares: '', firstVest: '', everyMonths: '3', vestCount: '12' });

interface ManualProps {
  initial: ManualGrantSettings[];
  withholdingRate: number | null;
  onSaved: (message: string) => void;
}

/**
 * Vesting schedule by hand, for any broker: each grant's shares, first vest
 * and how often it vests. Shares split evenly across the vests.
 */
export function ManualVestForm({ initial, withholdingRate, onSaved }: ManualProps) {
  const [rows, setRows] = useState<GrantRow[]>(
    initial.length
      ? initial.map(g => ({
        symbol: g.symbol,
        grantDate: isoDay(g.grantDate),
        totalShares: String(g.totalShares),
        firstVest: isoDay(g.firstVest),
        everyMonths: String(g.everyMonths),
        vestCount: String(g.vestCount),
      }))
      : [emptyRow()]
  );
  const [withholding, setWithholding] = useState(withholdingRate != null ? String(Math.round(withholdingRate * 100)) : '');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (i: number, k: keyof GrantRow, v: string) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const save = async () => {
    setError(null);
    const grants: ManualGrantSettings[] = [];
    for (const r of rows) {
      if (!r.symbol && !r.totalShares) continue;
      const firstVest = parseDay(r.firstVest);
      const grantDate = parseDay(r.grantDate) ?? firstVest;
      const shares = Number(r.totalShares);
      if (!r.symbol || !firstVest || !grantDate || !(shares > 0)) {
        setError('Each grant needs a symbol, a share count and a first vest date.');
        return;
      }
      grants.push({ symbol: r.symbol.trim().toUpperCase(), grantDate, totalShares: shares, firstVest, everyMonths: Number(r.everyMonths) || 3, vestCount: Math.max(1, Number(r.vestCount) || 1) });
    }
    if (!grants.length) { setError('Add at least one grant.'); return; }
    const w = withholding.trim() === '' ? null : Number(withholding) / 100;
    setBusy(true);
    try {
      const r = await window.api.equity.saveManualSchedule({ grants, withholdingRate: w != null && w >= 0 && w < 1 ? w : null, price: Number(price) > 0 ? Number(price) : null });
      if (r.saved) onSaved(`Saved ${grants.length} grant${grants.length === 1 ? '' : 's'} with ${r.futureVests} upcoming vests.`);
      else setError(r.error ?? 'Couldn’t save the schedule.');
    } finally {
      setBusy(false);
    }
  };

  const cell = { width: '100%' } as const;
  return (
    <div data-testid="manual-vests" style={{ fontSize: 13 }}>
      <div style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
          <thead>
            <tr><th>Symbol</th><th>Grant date</th><th>Total shares</th><th>First vest</th><th>Vests every</th><th>Number of vests</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input aria-label={`Grant ${i + 1} symbol`} value={r.symbol} onChange={e => set(i, 'symbol', e.target.value)} style={{ ...cell, minWidth: 60 }} placeholder="TICKER" /></td>
                <td><input aria-label={`Grant ${i + 1} grant date`} type="date" value={r.grantDate} onChange={e => set(i, 'grantDate', e.target.value)} style={cell} /></td>
                <td><input aria-label={`Grant ${i + 1} shares`} type="number" min="0" value={r.totalShares} onChange={e => set(i, 'totalShares', e.target.value)} style={{ ...cell, minWidth: 70 }} /></td>
                <td><input aria-label={`Grant ${i + 1} first vest`} type="date" value={r.firstVest} onChange={e => set(i, 'firstVest', e.target.value)} style={cell} /></td>
                <td>
                  <select aria-label={`Grant ${i + 1} vest frequency`} value={r.everyMonths} onChange={e => set(i, 'everyMonths', e.target.value)} style={cell}>
                    <option value="1">month</option><option value="3">3 months</option><option value="6">6 months</option><option value="12">year</option>
                  </select>
                </td>
                <td><input aria-label={`Grant ${i + 1} vest count`} type="number" min="1" value={r.vestCount} onChange={e => set(i, 'vestCount', e.target.value)} style={{ ...cell, minWidth: 50 }} /></td>
                <td>{rows.length > 1 && <button className="btn btn-link btn-sm" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}>remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-link btn-sm" onClick={() => setRows(rs => [...rs, emptyRow(rs[0]?.symbol ?? '')])}>+ Add a grant</button>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 6 }}>
        <label>Sold for taxes at each vest (%)<br />
          <input type="number" min="0" max="60" value={withholding} onChange={e => setWithholding(e.target.value)} placeholder="e.g. 35" aria-label="Withholding percent" style={{ width: 110 }} />
        </label>
        <label>Share price ($, optional)<br />
          <input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="fetched if blank" aria-label="Share price" style={{ width: 130 }} />
        </label>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={busy} data-testid="manual-vests-save">{busy ? 'Saving…' : 'Save schedule'}</button>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        From your broker&apos;s grant or vesting page. Shares are split evenly across the vests; vests before today count as
        already paid. The tax share is on your vest confirmations (shares withheld ÷ shares vested); 22% federal plus
        state and payroll taxes is often 30–40%.
      </div>
      {error && <div role="alert" style={{ color: 'var(--color-danger)', marginTop: 6 }}>{error}</div>}
    </div>
  );
}
