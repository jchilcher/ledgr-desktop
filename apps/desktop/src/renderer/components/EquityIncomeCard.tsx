import { useCallback, useEffect, useState } from 'react';
import type { EquitySettings, EquityView } from '../../shared/money-types';
import { ManualVestForm, StockSourcesEditor } from './StockIncomeSettings';

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const day = (d: Date | string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const pct = (v: number) => `${Math.round(v * 100)}%`;

interface EquityIncomeCardProps {
  /** Called after the fixed stand-in items were turned off */
  onChanged?: () => void;
}

/**
 * Stock-plan income (RSU vests, ESPP sales) learned from the transfers it
 * arrives as. Shows what came in, what's likely next with a range, and why
 * it isn't counted as spendable until it lands.
 */
export default function EquityIncomeCard({ onChanged }: EquityIncomeCardProps) {
  const [view, setView] = useState<EquityView | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [contribution, setContribution] = useState('');
  const [discount, setDiscount] = useState('15');
  const [lookback, setLookback] = useState(true);
  const [settings, setSettings] = useState<EquitySettings | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const v = await window.api.equity.get();
      setView(v);
      if (v?.espp?.contributionPerPaycheck) setContribution((v.espp.contributionPerPaycheck / 100).toFixed(2));
      const st = v?.settings ?? await window.api.equity.getSettings?.() ?? null;
      setSettings(st);
      if (st) {
        setDiscount(String(Math.round(st.esppDiscount * 1000) / 10));
        setLookback(st.esppLookback);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const changed = async (message?: string) => {
    if (message) setNotice(message);
    setManualOpen(false);
    await load();
    onChanged?.();
  };

  if (loading) return null;

  if (!view) {
    // Nothing found yet: a compact way in for anyone paid partly in stock
    if (!settings) return null;
    return (
      <details className="card" data-testid="equity-setup" style={{ marginBottom: 'var(--space-4)' }}>
        <summary style={{ cursor: 'pointer' }}><strong>Paid partly in company stock?</strong> <span className="muted">Set up stock income (RSUs, ESPP)</span></summary>
        <p style={{ fontSize: 13 }}>
          Ledgr finds stock income from the transfers it arrives as. If yours come from a broker it doesn&apos;t know,
          add a word from those transfers. For exact vests, import an E*TRADE schedule or enter your grants.
        </p>
        <StockSourcesEditor settings={settings} sources={[]} onChanged={() => changed('Saved. Looking for stock deposits again.')} />
        <h4 style={{ marginBottom: 6 }}>Vesting schedule</h4>
        <ManualVestForm initial={[]} withholdingRate={null} onSaved={m => changed(m)} />
        {notice && <div role="status" style={{ marginTop: 8, color: 'var(--color-success)' }}>{notice}</div>}
      </details>
    );
  }

  const retire = async () => {
    setWorking(true);
    try {
      const { retired } = await window.api.equity.retireStandIns();
      setNotice(`Turned off ${retired} fixed item${retired === 1 ? '' : 's'}. You can turn them back on any time.`);
      await load();
      onChanged?.();
    } finally {
      setWorking(false);
    }
  };

  const importSchedule = async () => {
    setWorking(true);
    setNotice(null);
    try {
      const r = await window.api.equity.importSchedule();
      if (r.imported) setNotice(`Imported ${r.grants} active grant${r.grants === 1 ? '' : 's'} with ${r.futureVests} upcoming vests.`);
      else if (r.error) setNotice(r.error);
      await load();
      onChanged?.();
    } finally {
      setWorking(false);
    }
  };

  const refreshPrice = async () => {
    setWorking(true);
    try {
      const r = await window.api.equity.refreshPrice();
      setNotice(r.updated ? `Updated the share price to $${r.price!.toFixed(2)}.` : 'Couldn’t fetch the share price right now; still using the last one.');
      await load();
      onChanged?.();
    } finally {
      setWorking(false);
    }
  };

  const rsu = view.rsu;
  const espp = view.espp;
  const monthNames = (ms: number[]) => ms.map(m => new Date(2000, m, 1).toLocaleDateString('en-US', { month: 'long' })).join(' and ');

  const esppDiscount = view.settings?.esppDiscount ?? 0.15;
  const multiple = 1 / (1 - esppDiscount);
  const saveTerms = async () => {
    const d = parseFloat(discount);
    setWorking(true);
    try {
      await window.api.equity.setSettings({ esppDiscount: Number.isFinite(d) && d >= 0 && d <= 50 ? d / 100 : null, esppLookback: lookback });
      setNotice('Saved your ESPP plan terms.');
      await load();
      onChanged?.();
    } finally {
      setWorking(false);
    }
  };

  const saveContribution = async () => {
    const dollars = parseFloat(contribution);
    setWorking(true);
    try {
      await window.api.equity.setEsppContribution(Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : null);
      setNotice(Number.isFinite(dollars) && dollars > 0 ? 'Saved your ESPP contribution.' : 'Cleared your ESPP contribution.');
      await load();
      onChanged?.();
    } finally {
      setWorking(false);
    }
  };
  const change = view.prior12 ? view.last12 / view.prior12 - 1 : null;
  const maxQuarter = Math.max(...view.byQuarter.map(q => q.amount), 1);

  return (
    <section className="card" data-testid="equity-income-card" style={{ marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Stock income</h3>
        <span className="muted" style={{ fontSize: 13 }}>
          Transfers from your stock plan ({view.source}) into {view.accountName}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--space-3)', margin: 'var(--space-3) 0' }}>
        <div>
          <div className="card-title">Last 12 months</div>
          <div className="card-value" data-testid="equity-last12">{money(view.last12)}</div>
          {change !== null && (
            <div className="muted" style={{ fontSize: 13 }}>
              {Math.abs(change) < 0.02 ? 'about the same as' : change > 0 ? `${pct(change)} more than` : `${pct(-change)} less than`} the year before ({money(view.prior12!)})
            </div>
          )}
        </div>
        <div>
          <div className="card-title">Expected next 12 months</div>
          <div className="card-value" data-testid="equity-next12">{money(view.expectedNext12)}</div>
          <div className="muted" style={{ fontSize: 13 }}>
            likely {money(view.lowNext12)}–{money(view.highNext12)}
            {view.backtestTotalError != null && ` · this method was ${pct(view.backtestTotalError)} off for the last 12 months`}
          </div>
        </div>
      </div>

      {/* Columns stack when the window is narrow, so nothing is cut off */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--space-4)' }}>
        <div>
          <div className="plan-subhead">By quarter</div>
          {view.byQuarter.map(q => (
            <div key={q.quarter} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 70px', alignItems: 'center', gap: 8, fontSize: 13, margin: '3px 0' }}>
              <span className="muted">{q.quarter}</span>
              <span style={{ height: 8, borderRadius: 4, background: 'var(--color-success)', width: `${Math.max(4, (q.amount / maxQuarter) * 100)}%` }} />
              <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(q.amount)}</span>
            </div>
          ))}
        </div>
        <div>
          <div className="plan-subhead">Likely next deposits</div>
          {view.upcoming.length === 0 && <div className="muted" style={{ fontSize: 13 }}>Not enough history to predict yet.</div>}
          {view.upcoming.map(u => (
            <div className="plan-row" key={`${u.kind ?? 'learned'}-${new Date(u.date).toISOString()}`} data-testid="equity-upcoming" style={{ alignItems: 'flex-start' }}>
              <span style={{ minWidth: 0 }}>
                around {day(u.date)}
                <div className="muted" style={{ fontSize: 12 }}>
                  {u.kind === 'rsu'
                    ? `RSU vest: ${u.shares} shares, ${u.netShares} after taxes`
                    : u.kind === 'espp'
                      ? `ESPP purchase: ${espp?.basis === 'contribution' ? 'from your contributions' : 'from your latest purchases'}`
                      : `other transfer: last year ${money(u.lastYear)}`}
                </div>
              </span>
              <span style={{ textAlign: 'right' }}>
                {money(u.expected)}
                <div className="muted" style={{ fontSize: 12 }}>{money(u.low)}–{money(u.high)}</div>
              </span>
            </div>
          ))}
        </div>
      </div>

      {espp && (
        <div className="plan-section" data-testid="equity-espp">
          <h4 style={{ margin: 0 }}>ESPP purchases</h4>
          <p style={{ fontSize: 13, margin: '6px 0' }}>
            Your deposits show purchases in {monthNames(espp.purchaseMonths)}. You buy at {pct(1 - esppDiscount)} of{' '}
            {view.settings?.esppLookback === false ? 'the purchase-day price' : 'the lower of two prices'}, so each purchase sold right
            away returns about your contributions ÷ {(1 - esppDiscount).toFixed(2)} ({multiple.toFixed(2)}×) before taxes
            {view.settings?.esppLookback === false ? '.' : ', and more if the stock rose.'}
            Contributions follow your current pay, so the estimate isn&apos;t based on last year.{' '}
            {espp.basis === 'contribution'
              ? <>Using {money(espp.contributionPerPaycheck!)} a paycheck × {espp.paychecksPerPeriod} paychecks = {money(espp.contributionPerPeriod)} per purchase{espp.taxShare > 0 ? `, less about ${pct(espp.taxShare)} sold for taxes (learned from your purchases)` : ''}.</>
              : <>Until you enter your contribution, it&apos;s based on your latest purchases ({espp.recentPurchases.slice(0, 2).map(p => `${money(p.amount)} on ${day(p.date)}`).join(', ')}).</>}
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, flexWrap: 'wrap' }}>
            ESPP contribution per paycheck: $
            <input
              type="number"
              min="0"
              step="10"
              value={contribution}
              onChange={e => setContribution(e.target.value)}
              placeholder="from your pay stub"
              style={{ width: 130 }}
              aria-label="ESPP contribution per paycheck"
            />
            <button className="btn btn-secondary btn-sm" onClick={saveContribution} disabled={working} data-testid="espp-save">Save</button>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, flexWrap: 'wrap', marginTop: 6 }}>
            <label>Plan discount: <input type="number" min="0" max="50" step="0.5" value={discount} onChange={e => setDiscount(e.target.value)} aria-label="ESPP discount percent" style={{ width: 70 }} />%</label>
            <label><input type="checkbox" checked={lookback} onChange={e => setLookback(e.target.checked)} aria-label="ESPP lookback" /> Lower of the offering-start and purchase prices (lookback)</label>
            <button className="btn btn-secondary btn-sm" onClick={saveTerms} disabled={working} data-testid="espp-terms-save">Save terms</button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Your plan document lists both. Purchases are recognised as your largest stock deposits that repeat in the same
            months each year; if RSU vests are larger, import or enter your vesting schedule so they&apos;re told apart.
          </div>
        </div>
      )}

      {rsu ? (
        <div className="plan-section" data-testid="equity-rsu">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <h4 style={{ margin: 0 }}>From your vesting schedule</h4>
            <span className="muted" style={{ fontSize: 12 }}>
              {rsu.origin === 'manual' ? 'entered' : 'imported'} {day(rsu.importedAt)} · {rsu.symbol} at ${rsu.price.toFixed(2)} ({rsu.priceSource === 'market' ? 'market price' : 'from your export'}, {day(rsu.priceAsOf)})
            </span>
          </div>
          <p style={{ fontSize: 13, margin: '6px 0' }}>
            Share counts and dates come straight from your vesting schedule. About {pct(rsu.withheldShare)} of each vest is
            sold for taxes, {rsu.withholdingRate != null ? 'as you entered' : 'based on your recent vests'}. The dollar range reflects the share price, which is the uncertain part.
            {rsu.backtest.length > 0 && ` Checked against your last ${rsu.backtest.length} vests: within ${rsu.backtest.map(b => pct(Math.abs(b.error))).join(', ')} of what arrived.`}
          </p>
          <div style={{ fontSize: 13 }}>
            <strong>Shares still to vest:</strong>{' '}
            {rsu.sharesByYear.map(y => `${y.year}: ${y.shares}`).join(' · ')}
            <span className="muted"> (from your current grants; new grants add to this)</span>
          </div>
          <div style={{ fontSize: 13, marginTop: 4 }}>
            <strong>Active grants:</strong>{' '}
            {rsu.grants.map(g => `${day(g.grantDate)}: ${g.unvested} of ${g.granted} shares left${g.endsOn ? `, last vest ${day(g.endsOn)}` : ''}`).join(' · ')}
          </div>
          {rsu.possibleGrant && (
            <div className="muted" style={{ fontSize: 13, marginTop: 6 }} data-testid="equity-possible-grant">
              Your grants have arrived every year around {new Date(rsu.possibleGrant.expectedGrantDate).toLocaleDateString('en-US', { month: 'long' })}.
              If the next one is like recent ones (about {rsu.possibleGrant.shares} shares), it would add roughly{' '}
              {money(rsu.possibleGrant.valueNext12)} over the next 12 months. <strong>That isn&apos;t counted</strong>, since grant
              size depends on performance; update your schedule once it appears at your broker.
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            {rsu.origin === 'manual'
              ? <button className="btn btn-secondary btn-sm" onClick={() => setManualOpen(o => !o)} disabled={working}>Edit grants</button>
              : <button className="btn btn-secondary btn-sm" onClick={importSchedule} disabled={working}>Re-import schedule</button>}
            <button className="btn btn-secondary btn-sm" onClick={refreshPrice} disabled={working} title="Sends only the ticker symbol to the price service">
              Update share price
            </button>
          </div>
          {manualOpen && <div style={{ marginTop: 8 }}><ManualVestForm initial={rsu.manualGrants} withholdingRate={rsu.withholdingRate} onSaved={m => changed(m)} /></div>}
        </div>
      ) : (
        <div className="plan-section" data-testid="equity-import-prompt">
          <h4>Make it exact with your vesting schedule</h4>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>
            In E*TRADE go to <strong>Stock Plan → Holdings</strong>, choose <strong>View by: Benefit Type</strong>, then
            <strong> Download → Download Expanded</strong>. Import that .xlsx file here. It stays on this computer.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" onClick={importSchedule} disabled={working} data-testid="equity-import-btn">
              {working ? 'Importing…' : 'Import E*TRADE schedule'}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setManualOpen(o => !o)} data-testid="equity-manual-btn">
              Other broker: enter grants
            </button>
          </div>
          {manualOpen && <div style={{ marginTop: 8 }}><ManualVestForm initial={[]} withholdingRate={null} onSaved={m => changed(m)} /></div>}
        </div>
      )}

      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
        Each deposit depends on the share price, the ESPP discount, and how many grants vest at once. When new grants
        arrive regularly and each pays out over several years, amounts climb while grants overlap and step down when an
        old one ends. The estimate uses the same month last year, scaled by how your last 12 months compare with the 12
        before ({view.growth >= 1 ? '+' : ''}{pct(view.growth - 1)}), with a range from how much months usually move
        (about {pct(view.spread)}).{rsu || espp ? ' This applies only to transfers that aren’t RSU vests or ESPP purchases, which are calculated as described above.' : ''} Forecasts show it as expected income. <strong>Safe to spend doesn&apos;t count it until
        it arrives</strong>, because the amount and timing are up to the market and you.
      </p>

      {view.standInItems.length > 0 && (
        <div
          role="status"
          data-testid="equity-standins"
          style={{ marginTop: 'var(--space-3)', padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-primary-light)', border: '1px solid var(--color-primary)' }}
        >
          <div style={{ marginBottom: 6 }}>
            These fixed items repeat last year&apos;s amounts and dates:{' '}
            <strong>{view.standInItems.map(i => i.name).join(', ')}</strong>. The estimate above replaces them in forecasts
            and safe-to-spend, so they aren&apos;t counted twice.
          </div>
          <button className="btn btn-secondary btn-sm" onClick={retire} disabled={working} data-testid="equity-retire-btn">
            {working ? 'Turning off…' : `Turn off these ${view.standInItems.length} items`}
          </button>
        </div>
      )}
      {view.settings && (
        <details style={{ marginTop: 'var(--space-3)' }}>
          <summary style={{ cursor: 'pointer', fontSize: 13 }}>Where stock deposits come from</summary>
          <div style={{ marginTop: 6 }}>
            <StockSourcesEditor settings={view.settings} sources={view.sources ?? []} onChanged={() => changed('Saved. Stock income was recalculated.')} />
          </div>
        </details>
      )}
      {notice && <div role="status" style={{ marginTop: 8, color: 'var(--color-success)' }}>{notice}</div>}
    </section>
  );
}
