'use client';
import { useLayoutEffect, useEffect } from 'react';
import { useLanguage } from '@/components/language-provider';
import { ADMIN_AR, ADMIN_AR_PATTERNS } from '@/lib/admin-ar';

const SKIP = 'input, textarea, select, option, code, pre, script, style, [contenteditable], [data-raw], .admin-nav-brand';
const MONTHS: Record<string, string> = {
  Jan: 'كانون الثاني', Feb: 'شباط', Mar: 'آذار', Apr: 'نيسان', May: 'أيار', Jun: 'حزيران', Jul: 'تموز', Aug: 'آب', Sep: 'أيلول', Sept: 'أيلول', Oct: 'تشرين الأول', Nov: 'تشرين الثاني', Dec: 'كانون الأول',
  January: 'كانون الثاني', February: 'شباط', March: 'آذار', April: 'نيسان', June: 'حزيران', July: 'تموز', August: 'آب', September: 'أيلول', October: 'تشرين الأول', November: 'تشرين الثاني', December: 'كانون الأول',
};
const MONTH_RE = /(\d{1,2})\s(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b|\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\s(?=\d)/g;
/** Money and dates: "IQD 1,250" / "1,250 IQD" → "1,250 د.ع", "1 Nov 2026" → "1 تشرين الثاني 2026". */
function localize(text: string) {
  return text
    .replace(/-?IQD[\s\u00a0]*(-?[\d,]+(?:\.\d+)?)/g, (m, n) => `${m.startsWith('-') ? '-' : ''}${n}\u00a0د.ع`)
    .replace(/(-?[\d,]+(?:\.\d+)?)[\s\u00a0]*IQD\b/g, '$1\u00a0د.ع')
    .replace(MONTH_RE, (_m, d, a, b) => d ? `${d} ${MONTHS[a]}` : `${MONTHS[b]} `)
    .replace(/\b(\d{1,2}:\d{2})\s?(am|AM)\b/g, '$1 ص').replace(/\b(\d{1,2}:\d{2})\s?(pm|PM)\b/g, '$1 م');
}
function translate(text: string) {
  const key = text.trim();
  if (!key || !/[A-Za-z]/.test(key)) return null;
  const hit = ADMIN_AR[key];
  if (hit) return text.replace(key, hit);
  for (const [re, out] of ADMIN_AR_PATTERNS) {
    const found = re.exec(key);
    // A stored value inside the sentence (a status, a category) is translated too.
    if (found) return localize(text.replace(key, out.replace(/\$(\d)/g, (_m, i) => { const part = found[Number(i)] ?? ''; return ADMIN_AR[part] ?? part; })));
  }
  const local = localize(text);
  return local !== text ? local : null;
}
type Fiber = { flags: number; alternate: Fiber | null; return: Fiber | null };
/**
 * React has finished taking this element over from the server's HTML. Changing text before that
 * makes React throw the page away and draw it again. (4098 = being placed | being hydrated.)
 */
function claimed(el: Element) {
  const key = Object.keys(el).find(name => name.startsWith('__reactFiber'));
  let fiber = key ? (el as unknown as Record<string, Fiber | null>)[key] : null;
  if (!fiber) return false;
  if (fiber.alternate) return true;
  for (; fiber; fiber = fiber.return) if (fiber.flags & 4098) return false;
  return true;
}
/** Returns false when part of the page is still waiting for React. */
function run(root: Node, force = false) {
  let complete = true;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node: Node | null = root;
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (parent && (parent instanceof HTMLOptionElement ? parent.hasAttribute('value') : !parent.closest(SKIP))) {
        const next = translate(node.nodeValue ?? '');
        if (next !== null && next !== node.nodeValue) { if (force || claimed(parent)) node.nodeValue = next; else complete = false; }
      }
    } else if (node instanceof HTMLElement && (force || claimed(node))) {
      if (node.matches('input[placeholder], textarea[placeholder]')) { const next = translate(node.getAttribute('placeholder') ?? ''); if (next) node.setAttribute('placeholder', next); }
      for (const attr of ['title', 'aria-label']) { const v = node.getAttribute(attr); if (v) { const next = translate(v); if (next) node.setAttribute(attr, next); } }
    }
    node = walker.nextNode();
  }
  return complete;
}

/**
 * Arabic admin: translates interface words that are still English in the markup (and English
 * status values stored in the database) after React renders, and keeps doing it as pages update.
 */
const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
export function AdminArabic() {
  const { language } = useLanguage();
  useIso(() => {
    if (language !== 'ar') return;
    const main = document.querySelector('.admin-main');
    if (!main) return;
    let tries = 0, timer = 0;
    // The first load arrives in pieces; whatever React has not taken over yet is read again shortly.
    const again = () => {
      timer = 0;
      observer.disconnect();
      const complete = run(main, tries >= 60);
      observer.observe(main, watch);
      if (!complete) { tries += 1; timer = window.setTimeout(again, 50); }
    };
    // Only what changed is read again (before it is painted), never the whole page.
    const watch = { childList: true, subtree: true, characterData: true };
    const observer = new MutationObserver(changes => {
      observer.disconnect();
      const seen = new Set<Node>();
      for (const change of changes) for (const node of change.type === 'characterData' ? [change.target] : change.addedNodes) if (!seen.has(node) && node.isConnected) { seen.add(node); if (!run(node) && !timer) { tries = 0; timer = window.setTimeout(again, 50); } }
      observer.observe(main, watch);
    });
    observer.observe(main, watch);
    again();
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [language]);
  return null;
}
