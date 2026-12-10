import { useCallback, useEffect, useState } from 'react';
import type { GrowthView, GrowthProfileSettings } from '../../shared/money-types';
import OpportunitiesPanel from './OpportunitiesPanel';
import { EatOutSwapsCard, HealthPlanner, W4TuneUp } from './GrowTools';

interface GrowPageProps {
  onNavigate: (view: string) => void;
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const monthYear = (d: Date | string) => new Date(d).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

const STATUS: Record<string, { label: string; color: string }> = {
  done: { label: 'Done', color: 'var(--color-success)' },
  todo: { label: 'Next', color: 'var(--color-primary)' },
  unknown: { label: 'Tell us', color: 'var(--color-warning)' },
  'not-applicable': { label: 'n/a', color: 'var(--color-text-muted)' },
};

/** Number input that keeps a string while typing; converts on save */
function useField(initial: number | null, scale = 1) {
  const [v, setV] = useState(initial == null ? '' : String(initial / scale));
  return {
    value: v,
    set: setV,
    reset: (n: number | null) => setV(n == null ? '' : String(n / scale)),
    parsed: () => (v.trim() === '' ? null : Number.isFinite(Number(v)) ? Number(v) * scale : null),
  };
}

/**
 * Grow: where the next dollar goes, the path to financial independence,
 * pay & taxes, the mortgage, and every suggestion. Options and math, not
 * financial advice.
 */
export default function GrowPage({ onNavigate }: GrowPageProps) {
  const [view, setView] = useState<GrowthView | null>(null);
  const [saving, setSaving] = useState(false);
  const match = useField(null);
  const contrib = useField(null);
  const invested = useField(null, 100);
  const realReturn = useField(null, 0.01);
  const pi = useField(null, 100);
  const refiRate = useField(null, 0.01);
  const refiTerm = useField(null);
  const refiCosts = useField(null, 100);
  const [hsa, setHsa] = useState<'' | 'yes' | 'no'>('');

  const load = useCallback(async () => {
    const v = await window.api.growth.get();
    setView(v);
    if (!v) return;
    const p = v.profile;
    match.reset(p.employerMatchPct);
    contrib.reset(p.contributionPct);
    invested.reset(p.investedBalance);
    realReturn.reset(p.realReturn);
    pi.reset(p.mortgagePrincipalAndInterest);
    refiRate.reset(p.refiRate);
    refiTerm.reset(p.refiTermMonths);
    refiCosts.reset(p.refiCosts);
    setHsa(p.hsaEligible == null ? '' : p.hsaEligible ? 'yes' : 'no');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!view) return <div style={{ padding: 20 }}>Working out your plan…</div>;

  const save = async (extra: Partial<GrowthProfileSettings> = {}) => {
    setSaving(true);
    try {
      await window.api.growth.setProfile({
        employerMatchPct: match.parsed(),
        contributionPct: contrib.parsed(),
        hsaEligible: hsa === '' ? null : hsa === 'yes',
        investedBalance: invested.parsed() == null ? null : Math.round(invested.parsed()!),
        realReturn: realReturn.parsed() ?? 0.05,
        mortgagePrincipalAndInterest: pi.parsed() == null ? null : Math.round(pi.parsed()!),
        refiRate: refiRate.parsed(),
        refiTermMonths: refiTerm.parsed(),
        refiCosts: refiCosts.parsed() == null ? null : Math.round(refiCosts.parsed()!),
        ...extra,
      });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const cf = view.cashFlow;
  const f = view.freedom;
  const m = view.mortgage;

  return (
    <div style={{ padding: 20 }} data-testid="grow-page">
      <h2 style={{ marginBottom: 4 }}>Grow</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Where your next dollar should go, how far you are from financial freedom, and what you could change.
        Options and math from your own numbers, not financial or tax advice.
      </p>

      {view.duplicatesPending > 0 && (
        <div role="status" style={{ padding: '8px 12px', marginBottom: 12, borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning)', fontSize: 13 }}>
          {view.duplicatesPending.toLocaleString()} transactions imported twice are left out of these numbers. Remove them
          from the Dashboard (&quot;Review &amp; fix&quot;) so yearly totals are complete.
        </div>
      )}

      {/* ---- Next dollar ---- */}
      <section className="card" style={{ marginBottom: 16 }} data-testid="next-dollar">
        <h3 style={{ marginTop: 0 }}>Where your next dollar goes</h3>
        <p style={{ marginTop: 0, fontSize: 14 }}>
          Over the last {cf.months} months about {money(cf.monthlyIncome)} a month came in, {money(cf.monthlySpending)} went to
          spending and {money(cf.monthlyTransfers)} to transfers (payments to people, moves between accounts):{' '}
          {cf.monthlySurplus >= 0
            ? <strong>about {money(cf.monthlySurplus)} a month left over.</strong>
            : <strong>about {money(-cf.monthlySurplus)} a month more went out than came in.</strong>}
          {cf.monthlySurplus < 20000 && ' The suggestions below show where more could come from.'}
        </p>
        {view.idleCash > 0 && (
          <p data-testid="idle-cash" style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', fontSize: 14 }}>
            <strong>{money(view.idleCash)} in checking isn&apos;t needed before payday</strong> (after bills, your usual spending and
            a $500 buffer). Moving it to savings starts it earning.
          </p>
        )}
        <ol style={{ paddingLeft: 20, margin: 0 }}>
          {view.nextDollar.map(s => (
            <li key={s.id} style={{ marginBottom: 8 }} data-testid={`step-${s.id}`}>
              <span style={{ fontWeight: 600 }}>{s.title}</span>{' '}
              <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 'var(--radius-full)', border: `1px solid ${STATUS[s.status].color}`, color: STATUS[s.status].color }}>
                {STATUS[s.status].label}
              </span>
              <div className="muted" style={{ fontSize: 13 }}>{s.detail}</div>
            </li>
          ))}
        </ol>
      </section>

      {/* ---- About you ---- */}
      <section className="card" style={{ marginBottom: 16 }} data-testid="about-you">
        <h3 style={{ marginTop: 0 }}>About you</h3>
        {view.unknowns.length > 0 && (
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Still needed for exact answers: {view.unknowns.join(', ')}.</p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, fontSize: 14 }}>
          <label>Employer 401(k) match (% of pay)
            <input type="number" min="0" step="0.5" value={match.value} onChange={e => match.set(e.target.value)} aria-label="Employer match percent" style={{ width: '100%' }} placeholder="e.g. 4 (0 if none)" />
          </label>
          <label>Your 401(k) contribution (% of pay)
            <input type="number" min="0" step="0.5" value={contrib.value} onChange={e => contrib.set(e.target.value)} aria-label="Contribution percent" style={{ width: '100%' }} />
          </label>
          <label>HSA-eligible health plan?
            <select value={hsa} onChange={e => setHsa(e.target.value as '' | 'yes' | 'no')} aria-label="HSA eligible" style={{ width: '100%' }}>
              <option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option>
            </select>
          </label>
          <label>Retirement + investment balances ($)
            <input type="number" min="0" step="100" value={invested.value} onChange={e => invested.set(e.target.value)} aria-label="Invested balance" style={{ width: '100%' }} placeholder="401(k), IRA, brokerage" />
          </label>
          <label>Assumed return after inflation (%)
            <input type="number" min="0" max="10" step="0.5" value={realReturn.value} onChange={e => realReturn.set(e.target.value)} aria-label="Real return percent" style={{ width: '100%' }} />
          </label>
        </div>
        <button className="btn btn-primary btn-sm" style={{ marginTop: 12 }} onClick={() => save()} disabled={saving} data-testid="save-profile">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </section>

      {/* ---- Freedom ---- */}
      <section className="card" style={{ marginBottom: 16 }} data-testid="freedom">
        <h3 style={{ marginTop: 0 }}>Path to financial freedom</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div><div className="card-title">Freedom number</div><div className="card-value">{money(f.fiNumber)}</div>
            <div className="muted" style={{ fontSize: 13 }}>25× what you spend in a year (the 4% rule)</div></div>
          <div><div className="card-title">Saving rate</div><div className="card-value">{pct(Math.max(0, f.savingsRate))}</div>
            <div className="muted" style={{ fontSize: 13 }}>of income, counting transfers to people</div></div>
          <div><div className="card-title">Invested so far</div>
            <div className="card-value">{f.investedBalance == null ? '—' : money(f.investedBalance)}</div>
            <div className="muted" style={{ fontSize: 13 }}>{f.progress == null ? 'Enter your balances above' : `${pct(f.progress)} of the way`}</div></div>
          <div><div className="card-title">Years to freedom</div>
            <div className="card-value">{f.yearsToFreedom == null ? '—' : f.yearsToFreedom}</div>
            <div className="muted" style={{ fontSize: 13 }}>
              {f.investedBalance == null ? 'Needs your balances' : f.yearsToFreedom == null ? 'Not at the current saving rate' : `at ${realReturn.value || 5}% after inflation`}
            </div></div>
        </div>
        {f.investedBalance != null && (
          <p style={{ fontSize: 14, marginBottom: 0 }} data-testid="freedom-levers">
            Saving more each month: {f.levers.map(l => `+${money(l.extraPerMonth)} → ${l.yearsToFreedom == null ? 'n/a' : `${l.yearsToFreedom} years`}`).join(' · ')}.
            Spending less helps twice: you save more and need less.
          </p>
        )}
      </section>

      {/* ---- Pay & taxes ---- */}
      <section className="card" style={{ marginBottom: 16 }} data-testid="pay-taxes">
        <h3 style={{ marginTop: 0 }}>Pay and taxes</h3>
        {view.payYears.length > 0 && (
          <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Year</th><th style={{ textAlign: 'right' }}>Paychecks</th><th style={{ textAlign: 'right' }}>Cash bonuses</th><th style={{ textAlign: 'right' }}>RSUs</th><th style={{ textAlign: 'right' }}>ESPP</th><th style={{ textAlign: 'right' }}>Other stock</th><th style={{ textAlign: 'right' }}>Total take-home</th><th style={{ textAlign: 'right' }}>Typical paycheck</th></tr></thead>
            <tbody>
              {view.payYears.map(y => (
                <tr key={y.year}>
                  <td>{y.year}{y.partial ? ' (part)' : ''}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.regular)}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.bonus)}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.rsu)}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.espp)}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.otherStock)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{money(y.total)}</td>
                  <td style={{ textAlign: 'right' }}>{money(y.typicalPaycheck)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted" style={{ fontSize: 12 }}>
          Take-home amounts: deductions (401(k), ESPP, benefits) change what lands in your account, so a smaller paycheck isn&apos;t
          always a pay cut. Compare your gross pay on pay stubs to see your real raise against inflation.
        </p>
        {view.tax && <p style={{ fontSize: 14 }} data-testid="tax-checkup">{view.tax.message}</p>}
        {view.w4 && <W4TuneUp w4={view.w4} onSaved={load} />}
        {view.sideIncome && (
          <p style={{ fontSize: 14 }} data-testid="side-income">
            Side income: {money(view.sideIncome.income)} in the last 12 months. Setting aside {money(view.sideIncome.low)}–{money(view.sideIncome.high)} (25–30%)
            covers the tax it usually owes, since nothing is withheld.
          </p>
        )}
      </section>

      {/* ---- Mortgage ---- */}
      {m && (
        <section className="card" style={{ marginBottom: 16 }} data-testid="mortgage">
          <h3 style={{ marginTop: 0 }}>{m.name}</h3>
          <p style={{ marginTop: 0, fontSize: 14 }}>
            {money(m.balance)} at {(m.rate * 100).toFixed(2)}%.{' '}
            {m.principalAndInterest
              ? m.base && <>Paid off around <strong>{monthYear(m.base.payoffDate)}</strong>, with {money(m.base.totalInterest)} of interest still to pay.</>
              : <>Your payment ({money(m.statedPayment)}) probably includes escrow for taxes and insurance. Enter just the principal and interest part (it&apos;s on your mortgage statement) for an accurate payoff date.</>}
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', fontSize: 14 }}>
            <label>Principal + interest per month ($)<br />
              <input type="number" min="0" value={pi.value} onChange={e => pi.set(e.target.value)} aria-label="Principal and interest" style={{ width: 150 }} />
            </label>
            <button className="btn btn-secondary btn-sm" onClick={() => save()} disabled={saving}>Save</button>
          </div>
          {m.extraOptions.length > 0 && (
            <p style={{ fontSize: 14 }} data-testid="extra-principal">
              Paying extra each month: {m.extraOptions.map(o => `+${money(o.extraPerMonth)} → ${Math.floor(o.monthsSooner / 12)}y ${o.monthsSooner % 12}m sooner, ${money(o.interestSaved)} less interest`).join(' · ')}.
              {m.rate < 0.06 && ' At this rate it is a solid guaranteed return, though investing has historically returned more over long periods.'}
            </p>
          )}
          {m.principalAndInterest != null && (
            <details style={{ fontSize: 14 }}>
              <summary>Compare a refinance quote</summary>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 8 }}>
                <label>New rate (%)<br /><input type="number" step="0.125" value={refiRate.value} onChange={e => refiRate.set(e.target.value)} aria-label="Refinance rate" style={{ width: 90 }} /></label>
                <label>Term (months)<br /><input type="number" step="12" value={refiTerm.value} onChange={e => refiTerm.set(e.target.value)} aria-label="Refinance term" style={{ width: 90 }} /></label>
                <label>Closing costs ($)<br /><input type="number" step="100" value={refiCosts.value} onChange={e => refiCosts.set(e.target.value)} aria-label="Closing costs" style={{ width: 110 }} /></label>
                <button className="btn btn-secondary btn-sm" onClick={() => save()} disabled={saving}>Compare</button>
              </div>
              {m.refinance && (
                <p data-testid="refinance">
                  New payment {money(m.refinance.newPayment)} ({m.refinance.monthlySavings >= 0 ? `${money(m.refinance.monthlySavings)} less` : `${money(-m.refinance.monthlySavings)} more`} a month).{' '}
                  {m.refinance.breakEvenMonths != null ? `Closing costs are paid back after ${m.refinance.breakEvenMonths} months.` : "The closing costs aren't paid back."}{' '}
                  Total interest plus costs: {money(m.refinance.newInterest)} vs {money(m.refinance.currentInterest)} on your current loan.
                </p>
              )}
            </details>
          )}
        </section>
      )}

      {/* ---- Eating out ---- */}
      {view.eatOut && <EatOutSwapsCard eatOut={view.eatOut} onSaved={load} />}

      {/* ---- Health plan: FSA or HSA ---- */}
      {view.health && <HealthPlanner health={view.health} hsaEligible={view.profile.hsaEligible} onSaved={load} />}

      {/* ---- Everything else ---- */}
      <OpportunitiesPanel onNavigate={onNavigate} showAll />

      <p className="muted" style={{ fontSize: 12 }}>
        Not covered yet: pay benchmarks for your job, goal projections (college, retirement dates) and a monthly money review.
        Limits and tax rules change yearly; check irs.gov before acting on tax-related suggestions.
      </p>
    </div>
  );
}
