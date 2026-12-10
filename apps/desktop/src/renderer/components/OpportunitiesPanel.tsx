import { useCallback, useEffect, useState } from 'react';
import type { OpportunitiesView, OpportunityAction } from '../../shared/money-types';

interface OpportunitiesPanelProps {
  onNavigate: (view: string) => void;
  /** Grow page: list everything; Dashboard: top few with a link to Grow */
  showAll?: boolean;
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

const ACTION_LABEL: Record<OpportunityAction['type'], string | null> = {
  budget: 'Set a budget',
  review: 'Review by merchant',
  subscriptions: 'Review subscriptions',
  plan: 'Try a what-if',
  none: null,
};

const SHOW_FIRST = 3;

/**
 * Ranked, quantified suggestions from the user's own numbers, plus how their
 * spending compares with similar households (public BLS survey data bundled
 * in the app; nothing leaves the computer).
 */
export default function OpportunitiesPanel({ onNavigate, showAll: showAllProp = false }: OpportunitiesPanelProps) {
  const [view, setView] = useState<OpportunitiesView | null>(null);
  const showAll = showAllProp;
  const [showCompare, setShowCompare] = useState(false);
  const [size, setSize] = useState('');
  const [pets, setPets] = useState('');

  const load = useCallback(async () => {
    try {
      const v = await window.api.opportunities.get();
      setView(v);
      if (v?.household.size) setSize(String(v.household.size));
      if (v?.household.pets != null) setPets(String(v.household.pets));
    } catch {
      setView(null);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!view) return null;

  const saveHousehold = async () => {
    const n = parseInt(size, 10);
    const p = parseInt(pets, 10);
    await window.api.opportunities.setHousehold({ size: Number.isFinite(n) && n > 0 ? n : null, pets: Number.isFinite(p) && p >= 0 ? p : null });
    await load();
  };

  const act = (a: OpportunityAction) => {
    if (a.type === 'budget') onNavigate('budgets');
    else if (a.type === 'review') onNavigate('review-queue');
    else if (a.type === 'subscriptions' || a.type === 'plan') onNavigate('analytics');
  };

  const dismiss = async (id: string) => {
    await window.api.opportunities.dismiss(id);
    setView(v => (v ? { ...v, opportunities: v.opportunities.filter(o => o.id !== id) } : v));
  };

  const items = showAll ? view.opportunities : view.opportunities.slice(0, SHOW_FIRST);
  const totalYearly = view.opportunities.reduce((s, o) => s + (o.annualImpact ?? 0), 0);

  return (
    <section className="card" data-testid="opportunities-panel" style={{ marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Ways to get ahead</h3>
        <span className="muted" style={{ fontSize: 13 }}>
          From your last {view.months} months
          {view.household.size ? ` · compared with ${view.household.size}-person households (BLS ${view.benchmark.year})` : ''}
        </span>
      </div>
      {totalYearly > 0 && (
        <p style={{ margin: '6px 0 0', fontSize: 14 }}>
          Together these are worth up to about <strong>{money(totalYearly)} a year</strong>. Pick one to start.
        </p>
      )}

      {!view.household.size && (
        <div className="plan-section" data-testid="household-prompt">
          <div style={{ fontSize: 14, marginBottom: 6 }}>
            To compare your spending with similar households, how many people live in your household?
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label>People <input type="number" min="1" max="12" value={size} onChange={e => setSize(e.target.value)} style={{ width: 70 }} aria-label="People in household" /></label>
            <label>Pets <input type="number" min="0" max="20" value={pets} onChange={e => setPets(e.target.value)} style={{ width: 70 }} aria-label="Pets" /></label>
            <button className="btn btn-primary btn-sm" onClick={saveHousehold} disabled={!size} data-testid="household-save">Save</button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {items.length === 0 && <div className="muted">Nothing stands out right now. Nice work.</div>}
        {items.map(o => {
          const label = ACTION_LABEL[o.action.type];
          return (
            <div
              key={o.id}
              data-testid="opportunity"
              style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-3)', alignItems: 'baseline' }}>
                <strong style={{ fontSize: 14 }}>{o.title}</strong>
                {o.annualImpact != null && o.annualImpact > 0 && (
                  <span style={{ color: 'var(--color-success)', fontWeight: 700, whiteSpace: 'nowrap' }}>+{money(o.annualImpact)}/yr</span>
                )}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: '4px 0 6px' }}>{o.detail}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {label && <button className="btn btn-secondary btn-sm" onClick={() => act(o.action)}>{label}</button>}
                <button className="btn btn-link btn-sm" onClick={() => dismiss(o.id)} aria-label={`Hide: ${o.title}`}>Not now</button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 'var(--space-3)', flexWrap: 'wrap' }}>
        {!showAllProp && (
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('grow')} data-testid="open-grow">
            {view.opportunities.length > SHOW_FIRST ? `See all ${view.opportunities.length} in Grow` : 'Open Grow'}
          </button>
        )}
        {view.comparison.length > 0 && (
          <button className="btn btn-secondary btn-sm" onClick={() => setShowCompare(s => !s)} data-testid="compare-toggle">
            {showCompare ? 'Hide comparison' : 'How you compare'}
          </button>
        )}
      </div>

      {showCompare && view.comparison.length > 0 && (
        <div className="plan-section" data-testid="household-comparison">
          <table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <thead>
              <tr>
                <th>Category</th>
                <th style={{ textAlign: 'right' }}>You, per month</th>
                <th style={{ textAlign: 'right' }}>Typical {view.household.size}-person household</th>
                <th style={{ textAlign: 'right' }}>Difference</th>
              </tr>
            </thead>
            <tbody>
              {view.comparison.map(r => {
                const diff = r.yours - r.typical;
                return (
                  <tr key={r.key}>
                    <td title={`Your categories: ${r.categories.map(c => c.name).join(', ')}`}>{r.label}</td>
                    <td style={{ textAlign: 'right' }}>{money(r.yours)}</td>
                    <td style={{ textAlign: 'right' }}>{money(r.typical)}</td>
                    <td style={{ textAlign: 'right', color: diff > 0 ? 'var(--color-danger)' : 'var(--color-success)' }}>
                      {diff > 0 ? '+' : '−'}{money(Math.abs(diff))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
            Typical figures are averages from the {view.benchmark.source}, for {view.household.size}-person households
            {view.benchmark.typicalIncome ? ` (average pre-tax income about ${money(view.benchmark.typicalIncome)})` : ''}. Housing figures include
            renters and owners without a mortgage, so they run lower than a mortgage payment.
            {view.household.pets ? ` You have ${view.household.pets} pet${view.household.pets === 1 ? '' : 's'}; typical households have fewer.` : ''}
            {' '}This comparison runs on your computer; nothing is sent anywhere.
          </p>
          <button className="btn btn-link btn-sm" onClick={() => { setSize(String(view.household.size ?? '')); setView({ ...view, household: { ...view.household, size: null } }); }}>
            Change household size
          </button>
        </div>
      )}
    </section>
  );
}
