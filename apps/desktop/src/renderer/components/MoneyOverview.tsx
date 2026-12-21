import { useMemo } from 'react';
import type { Account, Transaction } from '../../shared/types';
import type { SpendingPlanResult, AccountFreshness } from '../../shared/money-types';
import { PRIORITY_LABELS } from '../../shared/money-types';

interface MoneyOverviewProps {
  accounts: Account[];
  transactions: Transaction[];
  spendingPlan: SpendingPlanResult | null;
  freshness: AccountFreshness[];
  onOpenPlan: () => void;
  onNavigate: (view: string, accountId?: string) => void;
}

const money = (cents: number, decimals = 0) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const shortDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const STATUS_COLOR: Record<string, string> = {
  healthy: 'var(--color-success)',
  tight: 'var(--color-warning)',
  shortfall: 'var(--color-danger)',
};

/** Spending (not transfers, not hidden) between two dates, in positive cents */
function spentBetween(transactions: Transaction[], ids: Set<string>, start: Date, end: Date): number {
  let total = 0;
  for (const t of transactions) {
    if (t.amount >= 0 || t.isInternalTransfer || t.isHidden || !ids.has(t.accountId)) continue;
    const d = new Date(t.date);
    if (d >= start && d < end) total += -t.amount;
  }
  return total;
}

/**
 * The three questions, answered at the top of the Dashboard:
 * how much do I have, how much have I spent, how much can I safely spend.
 */
export default function MoneyOverview({ accounts, transactions, spendingPlan, freshness, onOpenPlan, onNavigate }: MoneyOverviewProps) {
  const ids = useMemo(() => new Set(accounts.map(a => a.id)), [accounts]);

  const pace = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const spent = spentBetween(transactions, ids, monthStart, tomorrow);
    // Usual spending by this day of the month, averaged over the last 3 months
    const samples: number[] = [];
    for (let k = 1; k <= 3; k++) {
      const start = new Date(now.getFullYear(), now.getMonth() - k, 1);
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() - k + 1, 0).getDate();
      const end = new Date(now.getFullYear(), now.getMonth() - k, Math.min(now.getDate(), daysInMonth) + 1);
      const hasData = transactions.some(t => ids.has(t.accountId) && new Date(t.date) >= start && new Date(t.date) < new Date(now.getFullYear(), now.getMonth() - k + 1, 1));
      if (hasData) samples.push(spentBetween(transactions, ids, start, end));
    }
    const usual = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : null;
    const lastMonth = spentBetween(transactions, ids, new Date(now.getFullYear(), now.getMonth() - 1, 1), monthStart);
    return { spent, usual, lastMonth, monthName: now.toLocaleDateString('en-US', { month: 'long' }) };
  }, [transactions, ids]);

  const stale = freshness.filter(f => f.stale && ids.has(f.accountId));
  const plan = spendingPlan?.plan;
  const risk = spendingPlan?.risk;
  // Checking may run short, but savings can cover it: not an emergency
  const backup = spendingPlan?.savingsBackup ?? null;
  const coveredBySavings = !!plan && plan.status !== 'healthy' && !!backup?.covers && !backup.alreadyCounted;
  // Savings is already in the numbers, but the money has to reach checking
  const transfer = backup?.alreadyCounted ? backup : null;
  const statusColor = plan ? (coveredBySavings ? STATUS_COLOR.tight : STATUS_COLOR[plan.status]) : undefined;
  const spendable = plan ? plan.breakdown.startingBalance : accounts.reduce((s, a) => s + a.balance, 0);

  let paceText = '';
  if (pace.usual !== null) {
    const diff = pace.spent - pace.usual;
    if (Math.abs(diff) < Math.max(2500, pace.usual * 0.1)) paceText = `About what you usually spend by now (${money(pace.usual)})`;
    else if (diff > 0) paceText = `${money(diff)} more than usual by now (usually ${money(pace.usual)})`;
    else paceText = `${money(-diff)} less than usual by now (usually ${money(pace.usual)})`;
  }

  return (
    <div style={{ marginBottom: 'var(--space-4)' }} data-testid="money-overview">
      {stale.length > 0 && (
        <div
          role="status"
          data-testid="stale-accounts-banner"
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)',
            padding: '10px 14px', marginBottom: 'var(--space-3)', borderRadius: 'var(--radius-md)',
            background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning)',
          }}
        >
          <span>
            <strong>Out of date:</strong>{' '}
            {stale.map(s => `${s.name} (last transaction ${s.lastTransactionDate ? shortDate(s.lastTransactionDate) : 'never'})`).join(', ')}.
            {' '}Its balance and spending may be wrong until you import newer transactions.
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('import')}>Import</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--space-3)' }}>
        {/* You have */}
        <button
          type="button"
          className="card money-card"
          onClick={() => onNavigate('networth')}
          data-testid="money-have"
          style={{ textAlign: 'left', cursor: 'pointer', margin: 0 }}
        >
          <div className="card-title">You have</div>
          <div className="card-value">{money(spendable)}</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
            to spend from {plan ? plan.breakdown.accounts.map(a => a.name).join(' + ') : 'all accounts'}
          </div>
          {spendingPlan && (spendingPlan.setAside > 0 || spendingPlan.owedOnCards < 0) && (
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 6 }}>
              {spendingPlan.setAside > 0 && <div>+ {money(spendingPlan.setAside)} set aside in savings</div>}
              {spendingPlan.owedOnCards < 0 && <div>{money(-spendingPlan.owedOnCards)} owed on cards</div>}
            </div>
          )}
        </button>

        {/* You've spent */}
        <button
          type="button"
          className="card money-card"
          onClick={() => onNavigate('analytics')}
          data-testid="money-spent"
          style={{ textAlign: 'left', cursor: 'pointer', margin: 0 }}
        >
          <div className="card-title">Spent in {pace.monthName}</div>
          <div className="card-value">{money(pace.spent)}</div>
          {paceText && <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{paceText}</div>}
          <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 6 }}>
            Last month: {money(pace.lastMonth)}
          </div>
        </button>

        {/* Safe to spend */}
        <button
          type="button"
          className="card money-card"
          onClick={onOpenPlan}
          data-testid="money-safe"
          disabled={!plan}
          style={{ textAlign: 'left', cursor: plan ? 'pointer' : 'default', margin: 0, borderColor: statusColor }}
        >
          <div className="card-title">
            Safe to spend{plan?.nextPayday ? ` until ${new Date(plan.nextPayday.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
          </div>
          {plan ? (
            <>
              <div className="card-value" style={{ color: statusColor }} data-testid="safe-to-spend-amount">
                {plan.safeToSpend < 0 ? `-${money(-plan.safeToSpend)}` : money(plan.safeToSpend)}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
                {plan.perDay !== null && plan.safeToSpend > 0
                  ? `About ${money(plan.perDay)} a day for ${plan.daysUntilPayday} day${plan.daysUntilPayday === 1 ? '' : 's'}, after bills`
                  : plan.headline}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-primary)', marginTop: 6 }}>See how this is worked out →</div>
            </>
          ) : (
            <div style={{ color: 'var(--color-text-muted)' }}>Working it out…</div>
          )}
        </button>
      </div>

      {coveredBySavings && backup && plan && (
        <div
          data-testid="savings-backup-panel"
          style={{
            marginTop: 'var(--space-3)', padding: '10px 14px', borderRadius: 'var(--radius-md)',
            background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)',
          }}
        >
          <span>
            {plan.status === 'shortfall' ? 'Checking runs short' : 'Checking is tight'}
            {backup.moveBy ? ` by ${shortDate(backup.moveBy)}` : ' before payday'}, but your{' '}
            {backup.accountNames.join(' + ')} ({money(backup.available)}) covers it.{' '}
            <strong>Move about {money(backup.needed)} to checking{backup.moveBy ? ` before ${shortDate(backup.moveBy)}` : ''}</strong>{' '}
            to pay your bills and keep your usual spending.
          </span>
          <button className="btn btn-secondary btn-sm" onClick={onOpenPlan}>See the plan</button>
        </div>
      )}

      {transfer && (
        <div
          data-testid="checking-transfer-panel"
          role="status"
          style={{
            marginTop: 'var(--space-3)', padding: '10px 14px', borderRadius: 'var(--radius-md)',
            background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning)',
          }}
        >
          <strong>
            Move about {money(transfer.needed)} from {transfer.accountNames.join(' + ')} to checking
            {transfer.moveBy ? ` by ${shortDate(transfer.moveBy)}` : ''}
          </strong>{' '}
          to cover your bills and usual spending.
          {!transfer.covers && ` ${transfer.accountNames.join(' + ')} only has ${money(transfer.available)}.`}
        </div>
      )}

      {!coveredBySavings && plan && plan.status === 'shortfall' && risk && (
        <div
          data-testid="risk-panel"
          style={{
            marginTop: 'var(--space-3)', padding: 'var(--space-3) var(--space-4)', borderRadius: 'var(--radius-md)',
            background: 'var(--color-danger-bg)', border: '1px solid var(--color-danger)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)' }}>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--color-danger)' }}>Money is tight: here&apos;s a plan</div>
              <div style={{ fontSize: 14 }}>{plan.headline}</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={onOpenPlan}>Rank bills &amp; see plan</button>
          </div>
          {risk.steps.length > 0 && (
            <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
              {risk.steps.map(s => <li key={s}>{s}</li>)}
            </ol>
          )}
          {risk.items.filter(i => i.action !== 'pay').length > 0 && (
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 6 }}>
              Based on your bill priorities: {Object.entries(PRIORITY_LABELS).map(([, l]) => l).join(' → ')}.
            </div>
          )}
        </div>
      )}

      {!coveredBySavings && plan && plan.status === 'tight' && (
        <div
          data-testid="tight-panel"
          style={{
            marginTop: 'var(--space-3)', padding: '10px 14px', borderRadius: 'var(--radius-md)',
            background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning)',
          }}
        >
          {plan.headline}
        </div>
      )}
    </div>
  );
}
