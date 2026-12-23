'use client';

/**
 * Admin light/dark theme. The choice (light, dark or auto = follow the device) is kept in this browser;
 * the resolved theme sits on <html data-admin-theme>, which admin-system.css keys off. THEME_BOOT runs
 * inline before the admin paints so a dark choice never flashes white first.
 */
import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

type Choice = 'light' | 'dark' | 'auto';
const KEY = 'ur-admin-theme';

export const THEME_BOOT = `(function(){try{var c=localStorage.getItem('${KEY}')||'auto';var d=c==='dark'||(c==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-admin-theme',d?'dark':'light');}catch(e){}})();`;

function read(): Choice { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } }
function apply(choice: Choice) {
  const dark = choice === 'dark' || (choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-admin-theme', dark ? 'dark' : 'light');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0f11' : '#f6f1ea');
}

export function useAdminTheme() {
  const [choice, setChoice] = useState<Choice>('auto');
  useEffect(() => {
    const c = read(); requestAnimationFrame(() => setChoice(c)); apply(c);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (read() === 'auto') apply('auto'); };
    mq.addEventListener('change', onChange);
    return () => { mq.removeEventListener('change', onChange); document.documentElement.removeAttribute('data-admin-theme'); };
  }, []);
  const set = (c: Choice) => { setChoice(c); try { localStorage.setItem(KEY, c); } catch { /* storage unavailable */ } apply(c); };
  return { choice, set };
}

const OPTIONS: { key: Choice; icon: typeof Sun; ar: string; en: string }[] = [
  { key: 'light', icon: Sun, ar: 'فاتح', en: 'Light' },
  { key: 'dark', icon: Moon, ar: 'داكن', en: 'Dark' },
  { key: 'auto', icon: Monitor, ar: 'تلقائي', en: 'Auto' },
];

/** Three-way switch for the sidebar. */
export function ThemeSwitch({ ar, theme }: { ar: boolean; theme: ReturnType<typeof useAdminTheme> }) {
  return <div className="admin-theme-switch" role="group" aria-label={ar ? 'المظهر' : 'Appearance'}>
    {OPTIONS.map(o => { const Icon = o.icon; return <button key={o.key} type="button" className={theme.choice === o.key ? 'active' : ''} aria-pressed={theme.choice === o.key} onClick={() => theme.set(o.key)}><Icon size={14} />{ar ? o.ar : o.en}</button>; })}
  </div>;
}

/** One icon button for the phone top bar: flips between light and dark. */
export function ThemeButton({ ar, theme }: { ar: boolean; theme: ReturnType<typeof useAdminTheme> }) {
  return <button type="button" className="admin-icon-btn admin-theme-btn" aria-label={ar ? 'تبديل المظهر' : 'Toggle theme'} onClick={() => theme.set(document.documentElement.getAttribute('data-admin-theme') === 'dark' ? 'light' : 'dark')}><Moon size={19} className="when-light" /><Sun size={19} className="when-dark" /></button>;
}
