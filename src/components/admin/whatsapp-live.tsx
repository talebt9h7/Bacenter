'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { Live } from '@/lib/whatsapp/data';
import './whatsapp-live.css';

export const LIVE_EVENT = 'ur-wa-live', OPEN_EVENT = 'ur-wa-open';
const ALERTS = 'ur-wa-alerts', RUNG = 'ur-wa-rung';
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };
export const alertsOn = () => stored(ALERTS) !== 'off';
export const setAlerts = (on: boolean) => store(ALERTS, on ? 'on' : 'off');

let audio: AudioContext | null = null;
/** Browsers let a page make sound only after the person has pressed something on it. */
const wake = () => { try { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); } catch { /* no sound on this device */ } };
export function chime() {
  wake();
  if (!audio || audio.state === 'closed') return;
  const t = audio.currentTime + 0.02;
  for (const [i, f] of [784, 1175].entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), at = t + i * 0.13;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.22, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + 0.34);
  }
}
/** On every admin page: watches for new WhatsApp messages, rings, and tells the open chat to refresh. Fast in the chats, slow elsewhere. */
export function WhatsAppLive() {
  const path = usePathname(), router = useRouter(), { language } = useLanguage(), ar = language === 'ar';
  const [toast, setToast] = useState<Live['latest']>(null);
  const inChats = path === '/admin/whatsapp', place = useRef(inChats);
  useEffect(() => { place.current = inChats; }, [inChats]);
  const open = useRef<(id: number) => void>(() => {});
  useEffect(() => { open.current = id => { setToast(null); if (place.current) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id })); else router.push(`/admin/whatsapp?chat=${id}`); }; });
  useEffect(() => {
    let stopped = false, timer = 0, stamp = '', last = -1, active = Date.now();
    const touch = () => { active = Date.now(); wake(); };
    const wait = () => document.hidden ? 20000 : !place.current ? 30000 : Date.now() - active < 120000 ? 3000 : 10000;
    const ring = (m: NonNullable<Live['latest']>) => {
      const reading = place.current && !document.hidden && document.hasFocus() && new URLSearchParams(location.search).get('chat') === String(m.contactId);
      if (reading || !m.unread || !alertsOn()) return;
      if (Number(stored(RUNG) ?? 0) < m.id) { // several open tabs ring once
        store(RUNG, String(m.id)); chime();
        if ((document.hidden || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted') {
          try { const n = new Notification(m.name || 'WhatsApp', { body: m.text, tag: `ur-wa-${m.contactId}`, icon: '/images/UR-logo.svg' }); n.onclick = () => { window.focus(); n.close(); open.current(m.contactId); }; } catch { /* phones allow this only from an installed app; Telegram covers them */ }
        }
      }
      setToast(m);
    };
    async function check() {
      window.clearTimeout(timer);
      try {
        const r = await fetch('/api/admin/whatsapp/live', { cache: 'no-store' });
        if (r.status === 401 || r.status === 403) return;
        const d = await r.json() as Live;
        if (stopped) return;
        if (r.ok) {
          if (last >= 0 && d.latest && d.latest.id > last) { active = Date.now(); ring(d.latest); }
          last = Math.max(last, d.latest?.id ?? 0);
          if (d.stamp !== stamp) { stamp = d.stamp; window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: d })); }
        }
      } catch { /* offline: the next turn tries again */ }
      if (!stopped) timer = window.setTimeout(check, wait());
    }
    const back = () => { if (!document.hidden) { active = Date.now(); void check(); } };
    void check();
    document.addEventListener('visibilitychange', back); window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 9000); return () => clearTimeout(t); }, [toast]);
  if (!toast) return null;
  return <div className="wa-toast" role="status"><button type="button" onClick={() => open.current(toast.contactId)}><MessageCircle size={20} aria-hidden="true" /><span><b>{toast.name || (ar ? 'زبون' : 'Customer')}</b><span dir="auto" data-raw>{toast.text}</span></span></button><button type="button" className="wa-toast-x" aria-label={ar ? 'إغلاق' : 'Close'} onClick={() => setToast(null)}><X size={16} /></button></div>;
}
