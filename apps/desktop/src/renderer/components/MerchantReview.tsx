import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Category } from '../../shared/types';
import type { ReviewGroup } from '../../shared/money-types';

interface MerchantReviewProps {
  categories: Category[];
  /** Called after transactions were categorised */
  onChanged?: () => void;
}

const AUTO = 0.9;

const money = (cents: number) =>
  (Math.abs(cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/**
 * Review uncategorised transactions one merchant at a time: categorise
 * "Paris Baguette (14)" once and every one of them is filed, and future
 * imports from that merchant are filed automatically.
 */
export default function MerchantReview({ categories, onChanged }: MerchantReviewProps) {
  const [groups, setGroups] = useState<ReviewGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const uncategorizedId = useMemo(() => categories.find(c => c.name === 'Uncategorized')?.id, [categories]);
  const pickable = useMemo(() => categories.filter(c => c.id !== uncategorizedId), [categories, uncategorizedId]);
  const categoryName = useCallback((id: string) => categories.find(c => c.id === id)?.name ?? 'Unknown', [categories]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setGroups(await window.api.categorize.reviewGroups());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const keyOf = (g: ReviewGroup) => g.transactionIds[0];
  const confident = groups.filter(g => g.suggestion && g.suggestion.confidence >= AUTO);
  const confidentCount = confident.reduce((s, g) => s + g.count, 0);

  const apply = async (g: ReviewGroup, categoryId: string) => {
    setBusy(keyOf(g));
    try {
      await window.api.transactions.bulkUpdateCategoryByIds(g.transactionIds, categoryId);
      setGroups(prev => prev.filter(x => keyOf(x) !== keyOf(g)));
      setNotice(`Filed ${g.count} ${g.merchant} transaction${g.count === 1 ? '' : 's'} under ${categoryName(categoryId)}. Future ones will be filed automatically.`);
      onChanged?.();
    } finally {
      setBusy(null);
    }
  };

  const autoApply = async () => {
    setBusy('auto');
    try {
      const { updated } = await window.api.categorize.autoApply();
      setNotice(`Filed ${updated} transaction${updated === 1 ? '' : 's'} using your past choices.`);
      await load();
      onChanged?.();
    } finally {
      setBusy(null);
    }
  };

  const visible = filter
    ? groups.filter(g => g.merchant.toLowerCase().includes(filter.toLowerCase()) || g.sample.toLowerCase().includes(filter.toLowerCase()))
    : groups;

  if (loading) return <div style={{ padding: 20 }}>Grouping transactions by merchant…</div>;

  if (groups.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--color-text-muted)' }} data-testid="merchant-review-empty">
        {notice && <div role="status" style={{ marginBottom: 16, color: 'var(--color-success)' }}>{notice}</div>}
        <div style={{ fontSize: '3rem', marginBottom: 16 }}>&#x2705;</div>
        <div style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 8, color: 'var(--color-text)' }}>All caught up!</div>
        <p>Every transaction has a category.</p>
      </div>
    );
  }

  return (
    <div data-testid="merchant-review">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
        <span>
          <strong>{groups.reduce((s, g) => s + g.count, 0)}</strong> transactions from <strong>{groups.length}</strong> merchants need a category.
          Pick one per merchant.
        </span>
        {confidentCount > 0 && (
          <button className="btn btn-primary btn-sm" onClick={autoApply} disabled={busy !== null} data-testid="auto-file-btn">
            {busy === 'auto' ? 'Filing…' : `Auto-file ${confidentCount} I'm sure about`}
          </button>
        )}
        <input
          type="search"
          placeholder="Find a merchant"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          style={{ marginLeft: 'auto', minWidth: 200 }}
          aria-label="Find a merchant"
        />
      </div>

      {notice && (
        <div role="status" style={{ padding: '8px 12px', marginBottom: 'var(--space-3)', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', border: '1px solid var(--color-success)' }}>
          {notice}
        </div>
      )}

      <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
        {visible.map(g => {
          const k = keyOf(g);
          const suggestion = g.suggestion && g.suggestion.categoryId !== uncategorizedId ? g.suggestion : null;
          const chosen = choices[k] ?? suggestion?.categoryId ?? '';
          return (
            <div className="review-group" key={k} data-testid="review-group">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{g.merchant}</div>
                <div className="reason" title={g.sample} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {g.count} transaction{g.count === 1 ? '' : 's'} · latest {new Date(g.latestDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </div>
              </div>
              <div style={{ textAlign: 'right', fontWeight: 600, color: g.total >= 0 ? 'var(--color-success)' : 'var(--color-text)' }}>
                {g.total >= 0 ? '+' : ''}{money(g.total)}
              </div>
              <div>
                <select
                  value={chosen}
                  onChange={e => setChoices(prev => ({ ...prev, [k]: e.target.value }))}
                  aria-label={`Category for ${g.merchant}`}
                  style={{ width: '100%' }}
                >
                  <option value="">Choose a category…</option>
                  {pickable.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
                </select>
                {suggestion && (
                  <div className="reason">
                    {suggestion.reason}
                    <span className="confidence-pill">{Math.round(suggestion.confidence * 100)}% sure</span>
                  </div>
                )}
              </div>
              <button
                className="btn btn-primary btn-sm"
                disabled={!chosen || busy !== null}
                onClick={() => apply(g, chosen)}
              >
                {busy === k ? 'Filing…' : `File ${g.count}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
