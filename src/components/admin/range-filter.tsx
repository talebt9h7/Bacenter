'use client';

/**
 * The one date filter used across the admin: today, yesterday, this month, last month, this year
 * (optionally "all"), plus a calendar to pick any day or range. It writes ?from=&to= (Baghdad days)
 * onto the page's URL and keeps any other query parameters passed in `keep`.
 */
import { useCallback, useState } from 'react';
import { PeriodSwitch } from './dash-glass';

const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function rangePresets(today: string) {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  const pm = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
  const pmEnd = shift(`${today.slice(0, 7)}-01`, -1);
  return {
    today: [today, today], yesterday: [shift(today, -1), shift(today, -1)], '7d': [shift(today, -6), today],
    month: [`${today.slice(0, 7)}-01`, today], prevMonth: [`${pm}-01`, pmEnd], year: [`${year}-01-01`, today],
  } as Record<string, [string, string]>;
}

const LABELS: Record<string, string> = { all: 'الكل', today: 'اليوم', yesterday: 'أمس', '7d': '7 أيام', month: 'الشهر', prevMonth: 'الشهر السابق', year: 'السنة' };

/** Which preset (if any) a from/to pair is; '' with no dates means "all". */
export function activeRange(today: string, fromDay: string, toDay: string) {
  if (!fromDay && !toDay) return 'all';
  const hit = Object.entries(rangePresets(today)).find(([, [f, t]]) => f === fromDay && t === toDay);
  return hit ? hit[0] : 'custom';
}

export function RangeFilter({ base, today, fromDay, toDay, keep = '', withAll = false, presets = ['today', 'yesterday', 'month', 'prevMonth', 'year'], onPending, className = '' }: { base: string; today: string; fromDay: string; toDay: string; keep?: string; withAll?: boolean; presets?: string[]; onPending?: (pending: boolean) => void; className?: string }) {
  const [, setPending] = useState(false);
  const pending = useCallback((v: boolean) => { setPending(v); onPending?.(v); }, [onPending]);
  const map = rangePresets(today);
  const tail = keep ? `&${keep.replace(/^&/, '')}` : '';
  const items = [...(withAll ? [{ key: 'all', label: LABELS.all, href: `${base}${keep ? `?${keep.replace(/^&/, '')}` : ''}` }] : []), ...presets.map(k => ({ key: k, label: LABELS[k] ?? k, href: `${base}?from=${map[k][0]}&to=${map[k][1]}${tail}` }))];
  const active = activeRange(today, fromDay, toDay);
  return <div className={`range-filter ${className}`}><PeriodSwitch lang="ar" base={base} extra={tail} onPending={pending} today={today} fromDay={fromDay} toDay={toDay} active={active} custom={active === 'custom'} items={items} /></div>;
}
