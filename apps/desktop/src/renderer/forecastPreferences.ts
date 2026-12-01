/**
 * Persisted cash-flow forecast preferences, shared by the Cash Flow Forecast
 * page (where the user picks them) and the Dashboard (whose balance warnings
 * use the same model so the two never disagree).
 */
import type { SpendingModel } from '../shared/window.d';

export const LOOKBACK_OPTIONS = [
  { value: 30, label: 'Last month' },
  { value: 90, label: 'Last 3 months' },
  { value: 180, label: 'Last 6 months' },
  { value: 365, label: 'Last 12 months' },
];

const STORAGE_KEY_MODEL = 'cashflowForecast.spendingModel';
const STORAGE_KEY_LOOKBACK = 'cashflowForecast.lookbackDays';

export const DEFAULT_SPENDING_MODEL: SpendingModel = 'historical';
export const DEFAULT_LOOKBACK_DAYS = 90;

export function readStoredSpendingModel(): SpendingModel {
  try {
    const v = localStorage.getItem(STORAGE_KEY_MODEL);
    if (v === 'historical' || v === 'trends' || v === 'recurring') return v;
  } catch { /* storage unavailable */ }
  return DEFAULT_SPENDING_MODEL;
}

export function readStoredLookbackDays(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY_LOOKBACK));
    if (LOOKBACK_OPTIONS.some(o => o.value === v)) return v;
  } catch { /* storage unavailable */ }
  return DEFAULT_LOOKBACK_DAYS;
}

export function storeForecastPreferences(model: SpendingModel, lookbackDays: number): void {
  try {
    localStorage.setItem(STORAGE_KEY_MODEL, model);
    localStorage.setItem(STORAGE_KEY_LOOKBACK, String(lookbackDays));
  } catch { /* storage unavailable */ }
}
