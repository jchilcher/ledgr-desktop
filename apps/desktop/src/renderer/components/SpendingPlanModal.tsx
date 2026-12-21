import { useEffect, useState } from 'react';
import type { Account, BillPriority } from '../../shared/types';
import type { SpendingPlanResult, PlanFlow, RiskAction } from '../../shared/money-types';
import { PRIORITY_LABELS, PRIORITY_HELP } from '../../shared/money-types';

interface SpendingPlanModalProps {
  result: SpendingPlanResult;
  accounts: Account[];
  onClose: () => void;
  /** Settings or priorities changed: reload the plan */
  onChanged: () => void;
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const signed = (cents: number) => (cents < 0 ? `− ${money(-cents)}` : `+ ${money(cents)}`);
const day = (d: Date | string) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

const PRIORITIES: BillPriority[] = ['essential', 'important', 'flexible', 'optional'];

const ACTION_STYLE: Record<RiskAction, { label: string; color: string }> = {
  pay: { label: 'Pay', color: 'var(--color-success)' },
  delay: { label: 'Delay', color: 'var(--color-warning)' },
  cut: { label: 'Pause', color: 'var(--color-warning)' },
  'at-risk': { label: 'Not covered', color: 'var(--color-danger)' },
};

function FlowRows({ flows, empty }: { flows: PlanFlow[]; empty: string }) {
  if (flows.length === 0) return <div className="plan-row muted">{empty}</div>;
  return (
    <>
      {flows.map((f, i) => (
        <div className="plan-row" key={`${f.description}-${i}`}>
          <span>
            {f.description}
            <span className="muted"> · {day(f.date)}</span>
            {f.priority && <span className={`priority-chip priority-${f.priority}`}>{PRIORITY_LABELS[f.priority]}</span>}
          </span>
          <span title={f.estimated ? 'Estimated from your past bills; this bill varies' : undefined}>
            {f.estimated && <span className="muted" style={{ fontSize: 12 }}>est. </span>}
            {signed(f.amount)}
          </span>
        </div>
      ))}
    </>
  );
}

/**
 * "Show the math" for safe-to-spend, the risk plan, bill priorities and
 * which accounts count as spendable.
 */
export default function SpendingPlanModal({ result, accounts, onClose, onChanged }: SpendingPlanModalProps) {
  const { plan, risk, settings, bills } = result;
  const b = plan.breakdown;
  const spendableIds = new Set(b.accounts.map(a => a.id));
  const [selectedAccounts, setSelectedAccounts] = useState<Set<string>>(spendableIds);
  const [cushion, setCushion] = useState((settings.cushion / 100).toString());
  const [saving, setSaving] = useState(false);
  const [priorities, setPriorities] = useState<Record<string, BillPriority>>(
    Object.fromEntries(bills.map(x => [x.recurringItemId, x.priority]))
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const overdueTotal = b.overdue.reduce((s, f) => s + f.amount, 0);
  const incomeTotal = b.income.reduce((s, f) => s + f.amount, 0);
  const billsTotal = b.bills.reduce((s, f) => s + f.amount, 0);

  const toggleAccount = (id: string) => setSelectedAccounts(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const saveSettings = async () => {
    setSaving(true);
    try {
      const cents = Math.max(0, Math.round(parseFloat(cushion || '0') * 100));
      await window.api.spendingPlan.setSettings({ accountIds: [...selectedAccounts], cushion: Number.isFinite(cents) ? cents : 0 });
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const setPriority = async (id: string, priority: BillPriority) => {
    setPriorities(prev => ({ ...prev, [id]: priority }));
    await window.api.recurring.setPriority(id, priority);
    onChanged();
  };

  const settingsDirty =
    selectedAccounts.size !== spendableIds.size ||
    [...selectedAccounts].some(id => !spendableIds.has(id)) ||
    Math.round(parseFloat(cushion || '0') * 100) !== settings.cushion;

  const sortedBills = [...bills].sort(
    (x, y) => PRIORITIES.indexOf(priorities[x.recurringItemId]) - PRIORITIES.indexOf(priorities[y.recurringItemId]) || y.amount - x.amount
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal spending-plan-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="spending-plan-title"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: 760, width: '95%', maxHeight: '90vh', overflow: 'auto' }}
        data-testid="spending-plan-modal"
      >
        <div className="modal-header">
          <h3 id="spending-plan-title">Safe to spend: {plan.safeToSpend < 0 ? `−${money(-plan.safeToSpend)}` : money(plan.safeToSpend)}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        <p style={{ marginTop: 0 }}>{plan.headline}</p>
        {result.savingsBackup?.alreadyCounted && (
          <p data-testid="plan-checking-transfer" style={{ marginTop: 0, padding: '8px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)' }}>
            Savings is counted here, but bills and spending leave checking. Move about {money(result.savingsBackup.needed)} from{' '}
            {result.savingsBackup.accountNames.join(' + ')}
            {result.savingsBackup.moveBy ? ` by ${day(result.savingsBackup.moveBy)}` : ''}.
          </p>
        )}
        {result.savingsBackup && result.savingsBackup.covers && !result.savingsBackup.alreadyCounted && (
          <p data-testid="plan-savings-backup" style={{ marginTop: 0, padding: '8px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)' }}>
            Your {result.savingsBackup.accountNames.join(' + ')} ({money(result.savingsBackup.available)}) covers this.
            Move about {money(result.savingsBackup.needed)} to checking
            {result.savingsBackup.moveBy ? ` before ${day(result.savingsBackup.moveBy)}` : ''}, or count savings as
            spendable in Settings below.
          </p>
        )}
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          This is money for everything that isn&apos;t a scheduled bill (groceries, gas, eating out, fun)
          {plan.nextPayday ? ` from now until your ${day(plan.nextPayday.date)} paycheck` : ' over the next 30 days'}.
          Spending it won&apos;t leave any bill through {day(plan.horizonEnd)} short.
        </p>

        {risk && (
          <section className="plan-section" data-testid="risk-plan">
            <h4 style={{ color: 'var(--color-danger)' }}>Plan for a tight stretch</h4>
            <ol style={{ marginTop: 0 }}>
              {risk.steps.map(s => <li key={s}>{s}</li>)}
            </ol>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr><th>Bill</th><th>Due</th><th style={{ textAlign: 'right' }}>Amount</th><th>Priority</th><th>What to do</th></tr>
              </thead>
              <tbody>
                {risk.items.map((item, i) => (
                  <tr key={`${item.description}-${i}`}>
                    <td>{item.description}</td>
                    <td>{day(item.dueDate)}</td>
                    <td style={{ textAlign: 'right' }}>{money(item.amount)}</td>
                    <td>{PRIORITY_LABELS[item.priority]}</td>
                    <td>
                      <strong style={{ color: ACTION_STYLE[item.action].color }}>{ACTION_STYLE[item.action].label}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{item.advice}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="plan-section">
          <h4>How it&apos;s worked out</h4>
          <div className="plan-math">
            {b.accounts.map(a => (
              <div className="plan-row" key={a.id}><span>{a.name} balance</span><span>{money(a.balance)}</span></div>
            ))}
            {b.overdue.length > 0 && (
              <>
                <div className="plan-subhead">Already due, not yet paid ({signed(overdueTotal)})</div>
                <FlowRows flows={b.overdue} empty="" />
              </>
            )}
            <div className="plan-subhead">Money coming in before {day(b.lowPointDate)} ({signed(incomeTotal)})</div>
            <FlowRows flows={b.income} empty="No paychecks before then" />
            <div className="plan-subhead">Bills due by {day(b.lowPointDate)} ({signed(billsTotal)})</div>
            <FlowRows flows={b.bills} empty="No bills before then" />
            {b.reservedEverydaySpending > 0 && (
              <div className="plan-row">
                <span>Kept for your usual spending after payday</span>
                <span>{signed(-b.reservedEverydaySpending)}</span>
              </div>
            )}
            <div className="plan-row plan-total">
              <span>Lowest your balance gets ({day(b.lowPointDate)})</span><span>{money(b.lowPointBalance)}</span>
            </div>
            <div className="plan-row"><span>Cushion you always keep</span><span>{signed(-b.cushion)}</span></div>
            {(result.expectedEquity?.length ?? 0) > 0 && (
              <div data-testid="plan-equity">
                <div className="plan-subhead">Expected stock deposits (not counted until they arrive)</div>
                {result.expectedEquity.map(e => (
                  <div className="plan-row muted" key={new Date(e.date).toISOString()}>
                    <span>around {day(e.date)}</span>
                    <span>about {money(e.expected)} ({money(e.low)}–{money(e.high)})</span>
                  </div>
                ))}
              </div>
            )}
            <div className="plan-row plan-total">
              <span>Safe to spend</span><span>{plan.safeToSpend < 0 ? `− ${money(-plan.safeToSpend)}` : money(plan.safeToSpend)}</span>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            For comparison, you usually spend about {money(result.everydaySpendingPerDay)} a day on non-bill things
            ({money(plan.usualSpendingUntilPayday)} until payday). The lowest point is used so that spending today
            never leaves a later bill short, even after your next paycheck.
          </p>
        </section>

        <section className="plan-section" data-testid="bill-priorities">
          <h4>Bill priorities</h4>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
            When money is short, bills are paid in this order. Ledgr guessed from each bill&apos;s name and category; change any that are wrong.
          </p>
          {sortedBills.length === 0 && <div className="muted">No bills on your spending accounts yet.</div>}
          {sortedBills.map(bill => (
            <div className="plan-row" key={bill.recurringItemId}>
              <span>
                {bill.name} <span className="muted">· {money(bill.amount)}</span>
                {bill.isDefault && priorities[bill.recurringItemId] === bill.priority && <span className="muted" style={{ fontSize: 12 }}> (guessed)</span>}
              </span>
              <select
                value={priorities[bill.recurringItemId]}
                onChange={e => setPriority(bill.recurringItemId, e.target.value as BillPriority)}
                aria-label={`Priority for ${bill.name}`}
                title={PRIORITY_HELP[priorities[bill.recurringItemId]]}
              >
                {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
              </select>
            </div>
          ))}
        </section>

        <section className="plan-section">
          <h4>Settings</h4>
          <div style={{ fontSize: 13, marginBottom: 6 }}>Count money in these accounts as spendable:</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
            {accounts.map(a => (
              <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={selectedAccounts.has(a.id)} onChange={() => toggleAccount(a.id)} />
                {a.name} <span className="muted">({a.type})</span>
              </label>
            ))}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            Always keep a cushion of $
            <input
              type="number"
              min="0"
              step="50"
              value={cushion}
              onChange={e => setCushion(e.target.value)}
              style={{ width: 100 }}
              aria-label="Cushion amount"
            />
          </label>
          <div style={{ marginTop: 'var(--space-3)' }}>
            <button className="btn btn-primary btn-sm" disabled={!settingsDirty || saving || selectedAccounts.size === 0} onClick={saveSettings}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
