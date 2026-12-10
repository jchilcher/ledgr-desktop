import { useState } from 'react';
import type { EatOutView, HealthPlanSettings, HealthView, W4View } from '../../shared/money-types';

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Dollars typed in a box -> cents (null when blank or not a number) */
const cents = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));
const dollars = (c: number | null | undefined) => (c == null ? '' : String(Math.round(c) / 100));

// ---------------------------------------------------------------------------
// W-4 tune-up
// ---------------------------------------------------------------------------

export function W4TuneUp({ w4, onSaved }: { w4: W4View; onSaved: () => void }) {
  const [refund, setRefund] = useState(dollars(w4.settings.expectedRefund));
  const [cushion, setCushion] = useState(dollars(w4.settings.cushion));
  const [step3, setStep3] = useState(dollars(w4.settings.currentStep3 || null));
  const [step4c, setStep4c] = useState(dollars(w4.settings.currentStep4c || null));
  const [busy, setBusy] = useState(false);
  const p = w4.plan;

  const save = async () => {
    setBusy(true);
    try {
      await window.api.growth.setTools({
        w4: { expectedRefund: cents(refund), cushion: cents(cushion) ?? 30000, currentStep3: cents(step3) ?? 0, currentStep4c: cents(step4c) ?? 0 },
      });
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="w4-tuneup" style={{ marginTop: 12 }}>
      <h4 style={{ margin: '0 0 6px' }}>W-4 tune-up</h4>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        A refund is your own pay, held by the government without interest. If you get one every year, a new W-4 can put
        it in your paychecks instead. {w4.fromHistory != null && w4.settings.expectedRefund == null && <>Using {money(w4.fromHistory)} from your past refunds (the smaller of the last two years); change it if you know better.</>}
      </p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', fontSize: 14 }}>
        <label>Expected refund ($)<br />
          <input type="number" step="50" value={refund} onChange={e => setRefund(e.target.value)} placeholder={w4.fromHistory != null ? String(Math.round(w4.fromHistory / 100)) : 'last return'} aria-label="Expected refund" style={{ width: 120 }} />
        </label>
        <label>Refund to keep as a buffer ($)<br />
          <input type="number" min="0" step="50" value={cushion} onChange={e => setCushion(e.target.value)} aria-label="Refund buffer" style={{ width: 120 }} />
        </label>
        <label>Step 3 on your W-4 now ($/yr)<br />
          <input type="number" min="0" step="100" value={step3} onChange={e => setStep3(e.target.value)} placeholder="0" aria-label="Current Step 3" style={{ width: 120 }} />
        </label>
        <label>Step 4(c) now ($/paycheck)<br />
          <input type="number" min="0" step="5" value={step4c} onChange={e => setStep4c(e.target.value)} placeholder="0" aria-label="Current Step 4c" style={{ width: 120 }} />
        </label>
        <button className="btn btn-secondary btn-sm" onClick={save} disabled={busy} data-testid="w4-save">{busy ? 'Working…' : 'Work it out'}</button>
      </div>
      {!p && <p style={{ fontSize: 14 }}>Enter the refund (or amount owed, as a negative number) from your last return to see what to change.</p>}
      {p?.action === 'reduce' && (
        <p style={{ fontSize: 14 }} data-testid="w4-plan">
          On a new W-4, enter <strong>{money(p.step3)}</strong> in <strong>Step 3</strong>
          {p.step4c !== w4.settings.currentStep4c && <> and change <strong>Step 4(c)</strong> to <strong>{money(p.step4c)}</strong></>}.
          Each paycheck grows by about <strong>{money(p.perPaycheck)}</strong> ({w4.paychecksPerYear} paychecks), so{' '}
          {money(p.perYear)} a year arrives in your pay instead of as a refund, with about {money(w4.settings.cushion)} still coming back.
        </p>
      )}
      {p?.action === 'increase' && (
        <p style={{ fontSize: 14 }} data-testid="w4-plan">
          You&apos;re on track to owe. Setting <strong>Step 4(c)</strong> to <strong>{money(p.step4c)}</strong> a paycheck withholds{' '}
          {money(-p.perYear)} more over the year, enough to cover it with about {money(w4.settings.cushion)} to spare.
        </p>
      )}
      {p?.action === 'none' && <p style={{ fontSize: 14 }} data-testid="w4-plan">Your withholding is close to right; no change is needed.</p>}
      <p className="muted" style={{ fontSize: 12 }}>
        How it works: each dollar in Step 3 lowers the year&apos;s federal withholding by a dollar, spread across your paychecks
        (IRS Publication 15-T); Step 3 usually holds dependent credits, so keep any amount already there in the total.
        Submit the W-4 through payroll; it applies from the next paycheck, so a change late in the year mostly affects next
        year. Stock vests are withheld at a flat 22% federal rate, which may be lower than your bracket: after a big vest
        year, a new job or a new child, check again with the IRS Tax Withholding Estimator (irs.gov/w4app). Not tax advice.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Eat-out swaps
// ---------------------------------------------------------------------------

const TYPE_LABELS: Record<string, string> = {
  coffee: 'Coffee', mexican: 'Mexican', pizza: 'Pizza', burgers: 'Burgers', subs: 'Sandwiches',
  breakfast: 'Breakfast', chicken: 'Chicken', asian: 'Asian', delivery: 'Delivery', other: '',
};

export function EatOutSwapsCard({ eatOut, onSaved }: { eatOut: EatOutView; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [showIdeas, setShowIdeas] = useState(false);
  const setShare = async (k: 'swapShare' | 'homeCostShare', v: number) => {
    setBusy(true);
    try {
      await window.api.growth.setTools({ eatOut: { [k]: v } });
      onSaved();
    } finally {
      setBusy(false);
    }
  };
  if (eatOut.places.length === 0) return null;
  const t = eatOut.thisMonth;
  const ahead = t.spent - t.usualByToday;
  return (
    <section className="card" style={{ marginBottom: 16 }} data-testid="eat-out-swaps">
      <h3 style={{ marginTop: 0 }}>Eat-out swaps</h3>
      <p style={{ marginTop: 0, fontSize: 14 }}>
        Over the last {eatOut.months} months eating out averaged <strong>{money(eatOut.monthlyTotal)} a month</strong> across about{' '}
        {Math.round(eatOut.visitsPerMonth)} visits. Making {pct(eatOut.swapShare)} of those visits at home saves about{' '}
        <strong>{money(eatOut.savingsPerMonth)} a month ({money(eatOut.savingsPerMonth * 12)} a year)</strong>, counting the
        groceries a home version costs.
      </p>
      <div style={{ fontSize: 14, marginBottom: 8 }} data-testid="eat-out-month">
        This month so far: {money(t.spent)} vs about {money(t.usualByToday)} usual by day {t.dayOfMonth}{' '}
        {Math.abs(ahead) < 1000 ? '(on your usual pace).' : ahead < 0 ? <span style={{ color: 'var(--color-success)' }}>({money(-ahead)} less than usual)</span> : <span style={{ color: 'var(--color-warning)' }}>({money(ahead)} more than usual)</span>}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
          <thead>
            <tr><th>Place</th><th style={{ textAlign: 'right' }}>Visits / month</th><th style={{ textAlign: 'right' }}>Per visit</th><th style={{ textAlign: 'right' }}>Per month</th><th style={{ textAlign: 'right' }}>This month</th><th style={{ textAlign: 'right' }}>Swap saves</th><th>Type</th>{showIdeas && <th>Home cooking</th>}</tr>
          </thead>
          <tbody>
            {eatOut.places.map(p => (
              <tr key={p.name} data-testid="eat-out-place">
                <td>{p.name}</td>
                <td style={{ textAlign: 'right' }}>{p.visitsPerMonth}</td>
                <td style={{ textAlign: 'right' }}>{money(p.perVisit)}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{money(p.monthly)}</td>
                <td style={{ textAlign: 'right' }}>{money(p.thisMonth)}</td>
                <td style={{ textAlign: 'right' }}>{money(p.savingsPerMonth)}/mo</td>
                <td className="muted">{TYPE_LABELS[p.type] ?? ''}</td>
                {showIdeas && <td className="muted" style={{ fontSize: 12, minWidth: 200 }}>{p.idea ?? ''}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, marginTop: 8 }}>
        <label>Visits to swap{' '}
          <select value={String(eatOut.swapShare)} onChange={e => setShare('swapShare', Number(e.target.value))} disabled={busy} aria-label="Share of visits to swap">
            {[0.25, 0.5, 0.75, 1].map(v => <option key={v} value={v}>{pct(v)}</option>)}
          </select>
        </label>
        <label>Home version costs{' '}
          <select value={String(eatOut.homeCostShare)} onChange={e => setShare('homeCostShare', Number(e.target.value))} disabled={busy} aria-label="Home cost share">
            {[0.2, 0.3, 0.4, 0.5].map(v => <option key={v} value={v}>{pct(v)}</option>)}
          </select>{' '}of the restaurant price
        </label>
        <label><input type="checkbox" checked={showIdeas} onChange={e => setShowIdeas(e.target.checked)} aria-label="Show home cooking ideas" /> Show home cooking ideas</label>
      </div>
      <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
        From transactions in your dining categories. Visits count separate days at each place; locations of the same chain
        are combined.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// FSA vs HSA
// ---------------------------------------------------------------------------

const DEFAULT_PLANS: HealthPlanSettings[] = [
  { name: 'High-deductible + HSA', kind: 'hdhp', premiumPerYear: 0, deductible: 0, coinsurance: 0.2, outOfPocketMax: 0, employerHsa: 0 },
  { name: 'Traditional + FSA', kind: 'traditional', premiumPerYear: 0, deductible: 0, coinsurance: 0.2, outOfPocketMax: 0, employerHsa: 0 },
];

interface PlanFields { name: string; kind: 'hdhp' | 'traditional'; premiumMonthly: string; deductible: string; coinsurance: string; oopMax: string; employerHsa: string }

const toFields = (p: HealthPlanSettings): PlanFields => ({
  name: p.name,
  kind: p.kind,
  premiumMonthly: p.premiumPerYear ? String(Math.round(p.premiumPerYear / 12) / 100) : '',
  deductible: p.deductible ? dollars(p.deductible) : '',
  coinsurance: String(Math.round(p.coinsurance * 100)),
  oopMax: p.outOfPocketMax ? dollars(p.outOfPocketMax) : '',
  employerHsa: p.employerHsa ? dollars(p.employerHsa) : '',
});

const fromFields = (f: PlanFields): HealthPlanSettings => ({
  name: f.name.trim() || (f.kind === 'hdhp' ? 'High-deductible + HSA' : 'Traditional + FSA'),
  kind: f.kind,
  premiumPerYear: (cents(f.premiumMonthly) ?? 0) * 12,
  deductible: cents(f.deductible) ?? 0,
  coinsurance: Math.min(1, Math.max(0, (Number(f.coinsurance) || 0) / 100)),
  outOfPocketMax: cents(f.oopMax) ?? 0,
  employerHsa: f.kind === 'hdhp' ? cents(f.employerHsa) ?? 0 : 0,
});

const BRACKETS = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

export function HealthPlanner({ health, hsaEligible, onSaved }: { health: HealthView; hsaEligible: boolean | null; onSaved: () => void }) {
  const st = health.settings;
  const [plans, setPlans] = useState<PlanFields[]>((st.plans.length >= 2 ? st.plans : DEFAULT_PLANS).map(toFields));
  const [coverage, setCoverage] = useState(st.coverage);
  const [federal, setFederal] = useState(String(st.federalRate));
  const [stateRate, setStateRate] = useState(st.stateRate ? String(Math.round(st.stateRate * 1000) / 10) : '');
  const [stateTaxesHsa, setStateTaxesHsa] = useState(st.stateTaxesHsa);
  const [payroll, setPayroll] = useState(st.payrollDeduction);
  const [costs, setCosts] = useState(dollars(st.expectedCosts));
  const [excluded, setExcluded] = useState<Set<string>>(new Set(st.excludedMerchants));
  const [busy, setBusy] = useState(false);
  const c = health.comparison;

  const setPlan = (i: number, k: keyof PlanFields, v: string) => setPlans(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const save = async (extra: { excludedMerchants?: string[] } = {}) => {
    setBusy(true);
    try {
      await window.api.growth.setTools({
        health: {
          plans: plans.map(fromFields),
          coverage,
          federalRate: Number(federal),
          stateRate: (Number(stateRate) || 0) / 100,
          stateTaxesHsa,
          payrollDeduction: payroll,
          expectedCosts: cents(costs),
          excludedMerchants: [...excluded],
          ...extra,
        },
      });
      onSaved();
    } finally {
      setBusy(false);
    }
  };
  const toggleMerchant = (key: string) => {
    const next = new Set(excluded);
    if (next.has(key)) next.delete(key); else next.add(key);
    setExcluded(next);
    save({ excludedMerchants: [...next] });
  };

  const row = (label: string, pick: (y: { premiums: number; outOfPocket: number; taxSavings: number; employerHsa: number; net: number }) => number, sign = 1, bold = false) => (
    <tr>
      <td style={bold ? { fontWeight: 600 } : undefined}>{label}</td>
      {c!.results.flatMap(r => [r.expected, r.bad].map((y, k) => (
        <td key={`${r.plan.name}-${k}`} style={{ textAlign: 'right', fontWeight: bold ? 600 : undefined }}>
          {pick(y) === 0 ? '—' : `${sign < 0 ? '−' : ''}${money(pick(y))}`}
        </td>
      )))}
    </tr>
  );

  return (
    <section className="card" style={{ marginBottom: 16 }} data-testid="health-planner">
      <h3 style={{ marginTop: 0 }}>FSA or HSA: compare your health plans</h3>
      <p style={{ marginTop: 0, fontSize: 14 }}>
        The choice is really between plans: a high-deductible plan with an HSA (money you keep for life and can invest), or a
        traditional plan with an FSA (spent each year, mostly use-it-or-lose-it). Enter both plans from your benefits
        enrollment page to see the full yearly cost of each in a typical year and a bad year.
        {hsaEligible === false && ' You said your plan isn’t HSA-eligible; compare anyway if a high-deductible option is offered at enrollment.'}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, fontSize: 13 }}>
        {plans.map((p, i) => (
          <fieldset key={i} style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: 10 }}>
            <legend>
              <select value={p.kind} onChange={e => setPlan(i, 'kind', e.target.value)} aria-label={`Plan ${i + 1} type`}>
                <option value="hdhp">High-deductible + HSA</option><option value="traditional">Traditional + FSA</option>
              </select>
            </legend>
            <label style={{ display: 'block' }}>Name <input value={p.name} onChange={e => setPlan(i, 'name', e.target.value)} aria-label={`Plan ${i + 1} name`} style={{ width: '100%' }} /></label>
            <label style={{ display: 'block' }}>Your premium per month ($) <input type="number" min="0" value={p.premiumMonthly} onChange={e => setPlan(i, 'premiumMonthly', e.target.value)} aria-label={`Plan ${i + 1} premium`} style={{ width: '100%' }} /></label>
            <label style={{ display: 'block' }}>Deductible ($) <input type="number" min="0" value={p.deductible} onChange={e => setPlan(i, 'deductible', e.target.value)} aria-label={`Plan ${i + 1} deductible`} style={{ width: '100%' }} /></label>
            <label style={{ display: 'block' }}>You pay after the deductible (%) <input type="number" min="0" max="100" value={p.coinsurance} onChange={e => setPlan(i, 'coinsurance', e.target.value)} aria-label={`Plan ${i + 1} coinsurance`} style={{ width: '100%' }} /></label>
            <label style={{ display: 'block' }}>Out-of-pocket maximum ($) <input type="number" min="0" value={p.oopMax} onChange={e => setPlan(i, 'oopMax', e.target.value)} aria-label={`Plan ${i + 1} out-of-pocket max`} style={{ width: '100%' }} /></label>
            {p.kind === 'hdhp' && (
              <label style={{ display: 'block' }}>Employer HSA deposit per year ($) <input type="number" min="0" value={p.employerHsa} onChange={e => setPlan(i, 'employerHsa', e.target.value)} aria-label={`Plan ${i + 1} employer HSA`} style={{ width: '100%' }} /></label>
            )}
          </fieldset>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', fontSize: 13, marginTop: 10 }}>
        <label>Coverage<br />
          <select value={coverage} onChange={e => setCoverage(e.target.value as 'self' | 'family')} aria-label="Coverage">
            <option value="self">Just me</option><option value="family">Family</option>
          </select>
        </label>
        <label>Federal tax bracket<br />
          <select value={federal} onChange={e => setFederal(e.target.value)} aria-label="Federal bracket">
            {BRACKETS.map(b => <option key={b} value={String(b)}>{pct(b)}</option>)}
          </select>
        </label>
        <label>State income tax (%)<br />
          <input type="number" min="0" max="15" step="0.1" value={stateRate} onChange={e => setStateRate(e.target.value)} placeholder="0" aria-label="State tax rate" style={{ width: 80 }} />
        </label>
        <label><input type="checkbox" checked={stateTaxesHsa} onChange={e => setStateTaxesHsa(e.target.checked)} /> My state taxes HSA money (e.g. California, New Jersey)</label>
        <label><input type="checkbox" checked={payroll} onChange={e => setPayroll(e.target.checked)} /> Through payroll (also skips 7.65% payroll tax)</label>
      </div>

      <div style={{ fontSize: 13, marginTop: 10 }}>
        <strong>Expected medical costs next year: {money(health.expectedCosts)}</strong>{' '}
        <span className="muted">
          {st.expectedCosts == null ? `from your healthcare spending in the last 12 months (${money(health.fromSpending)})` : 'as you entered'}
        </span>
        <label style={{ marginLeft: 12 }}>Use instead ($) <input type="number" min="0" step="100" value={costs} onChange={e => setCosts(e.target.value)} placeholder="from spending" aria-label="Expected medical costs" style={{ width: 120 }} /></label>
        {health.merchants.length > 0 && (
          <details style={{ marginTop: 4 }}>
            <summary style={{ cursor: 'pointer' }}>Healthcare spending by place: untick anything HSA/FSA money can&apos;t pay for</summary>
            <div style={{ columns: 2, marginTop: 4 }}>
              {health.merchants.map(m => (
                <label key={m.key} style={{ display: 'block' }}>
                  <input type="checkbox" checked={!m.excluded} onChange={() => toggleMerchant(m.key)} disabled={busy} aria-label={`Count ${m.name}`} /> {m.name}: {money(m.amount)}
                </label>
              ))}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Not eligible: gym memberships, cosmetic care, cannabis, general wellness products and insurance premiums.
              Doctor and dental visits, prescriptions, glasses and contacts, therapy and most over-the-counter medicine are.
            </div>
          </details>
        )}
      </div>

      <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => save()} disabled={busy} data-testid="health-save">{busy ? 'Comparing…' : 'Compare'}</button>

      {c && (
        <div style={{ marginTop: 12 }} data-testid="health-results">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr><th />{c.results.map(r => <th key={r.plan.name} colSpan={2} style={{ textAlign: 'center' }}>{r.plan.name}</th>)}</tr>
                <tr><th />{c.results.flatMap(r => [<th key={`${r.plan.name}-e`} style={{ textAlign: 'right' }}>Expected year</th>, <th key={`${r.plan.name}-b`} style={{ textAlign: 'right' }}>Bad year</th>])}</tr>
              </thead>
              <tbody>
                {row('Premiums', y => y.premiums)}
                {row('Medical bills you pay', y => y.outOfPocket)}
                {row('Employer HSA deposit', y => y.employerHsa, -1)}
                {row('Tax saved on HSA/FSA money', y => y.taxSavings, -1)}
                {row('Your cost for the year', y => y.net, 1, true)}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 14 }} data-testid="health-verdict">
            In an expected year, <strong>{c.bestExpected}</strong> costs less
            {c.results.length === 2 && ` by ${money(Math.abs(c.results[0].expected.net - c.results[1].expected.net))}`}.
            In a bad year (you reach the out-of-pocket maximum), <strong>{c.bestBad}</strong> costs less
            {c.results.length === 2 && ` by ${money(Math.abs(c.results[0].bad.net - c.results[1].bad.net))}`}.
            {c.breakEvenCosts != null && ` The two cost the same at about ${money(c.breakEvenCosts)} of medical bills a year.`}
          </p>
          <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
            Each HSA dollar saves about {pct(c.hsaRate)} in tax and each FSA dollar about {pct(c.fsaRate)}. The HSA assumes you
            put in what you&apos;d spend (limit {money(health.limits.hsa)} for {health.limits.year}, including the employer&apos;s
            deposit); anything left over stays yours, can be invested, and is tax-free for medical costs at any age. The FSA
            assumes you elect what you expect to spend (limit {money(health.limits.fsa)}); unused money is lost unless your
            employer offers a carryover (up to {money(health.limits.fsaCarryover)}) or grace period. With an HSA you can
            still add a limited-purpose FSA for dental and vision, and a Dependent Care FSA (childcare, day camp) works with
            either. Copays and network differences aren&apos;t included. Limits come from the IRS and employers may set lower
            ones. Not tax advice.
          </p>
        </div>
      )}
      {!c && <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Enter each plan&apos;s out-of-pocket maximum (and the rest) to compare.</p>}
    </section>
  );
}
