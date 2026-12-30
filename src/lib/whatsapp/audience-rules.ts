// Pure rules, no database: also used in the browser and in tests.
/** Who a campaign is for. Every condition left empty means "anyone". */
export type Audience = { orders: 'any' | 'one' | 'repeat'; bought: string[]; notBought: string[]; governorates: string[]; minSpent: number; olderThan: number; newerThan: number };
export const everyone: Audience = { orders: 'any', bought: [], notBought: [], governorates: [], minSpent: 0, olderThan: 0, newerThan: 0 };
const list = (v: unknown, max = 30) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,60}$/.test(x)))].slice(0, max) : []);
const num = (v: unknown, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
export function cleanAudience(v: unknown): Audience {
  const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { orders: a.orders === 'one' || a.orders === 'repeat' ? a.orders : 'any', bought: list(a.bought), notBought: list(a.notBought), governorates: list(a.governorates), minSpent: num(a.minSpent, 1e8), olderThan: num(a.olderThan, 3650), newerThan: num(a.newerThan, 3650) };
}

export type Person = { waId: string; contactId: number | null; name: string; consent: boolean; optedOut: boolean; refused: boolean; recent: boolean; open: boolean; orders: number; spent: number; last: Date | null; governorate: string; cats: Set<string> };
export function matches(p: Person, a: Audience, now = Date.now()) {
  const age = p.last ? (now - p.last.getTime()) / 86400e3 : null;
  if (a.orders === 'one' && p.orders !== 1) return false;
  if (a.orders === 'repeat' && p.orders < 2) return false;
  if (a.bought.length && !a.bought.some(c => p.cats.has(c))) return false;
  if (a.notBought.length && a.notBought.some(c => p.cats.has(c))) return false;
  // "Has not bought X" is about customers, not about people who never bought anything.
  if (a.notBought.length && !p.orders) return false;
  if (a.governorates.length && !a.governorates.includes(p.governorate)) return false;
  if (a.minSpent && p.spent < a.minSpent) return false;
  if (a.olderThan && (age === null || age < a.olderThan)) return false;
  if (a.newerThan && (age === null || age > a.newerThan)) return false;
  return true;
}
export type Reach = { matched: number; agreed: number; ready: number; recent: number; open: number };
/** From "fits the description" down to "will really receive it". */
export function reachOf(people: Person[], a: Audience): Reach & { list: Person[] } {
  const fit = people.filter(p => matches(p, a)), agreed = fit.filter(p => p.consent && !p.optedOut), notRecent = agreed.filter(p => !p.recent), list = notRecent.filter(p => !p.open);
  return { matched: fit.length, agreed: agreed.length, ready: list.length, recent: agreed.length - notRecent.length, open: notRecent.length - list.length, list };
}
