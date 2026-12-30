import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { db } from '@/db';
import { settings } from '@/db/schema';
import { invalidateSettings, SETTINGS_TAG } from '@/lib/cache-tags';
import { EVENT_DEFS, EVENTS, seal, unseal, type Quiet, type WaEvent } from './rules';

/** off: nothing is sent. test: only the numbers in testPhones get messages. live: customers get messages. */
export type Mode = 'off' | 'test' | 'live';
export type WaConfig = {
  mode: Mode; phoneNumberId: string; wabaId: string; displayPhone: string; verifiedName: string; connectedAt: string;
  /** Encrypted (rules.seal); read them through secretsOf(). */
  tokenSealed: string; appSecretSealed: string;
  /** What Meta repeats when the webhook is added, and what the every-minute job sends. Generated here. */
  verifyToken: string; workerSecret: string;
  testPhones: string[]; events: Record<WaEvent, boolean>; includeManual: boolean; delaySeconds: number; quiet: Quiet; dailyCap: number;
  autoConfirm: boolean; ackButtons: boolean; notifyInbound: boolean; /** Collect permission for offers (chat question and checkout box). */ askMarketing: boolean; rates: { utility: number; marketing: number };
};
export const defaultConfig: WaConfig = {
  mode: 'off', phoneNumberId: '', wabaId: '', displayPhone: '', verifiedName: '', connectedAt: '', tokenSealed: '', appSecretSealed: '', verifyToken: '', workerSecret: '',
  testPhones: [], events: Object.fromEntries(EVENTS.map(e => [e, EVENT_DEFS[e].defaultOn])) as Record<WaEvent, boolean>, includeManual: true, delaySeconds: 60, quiet: { enabled: true, from: 23, to: 9 }, dailyCap: 300,
  autoConfirm: false, ackButtons: true, notifyInbound: true, askMarketing: true, rates: { utility: 0.0079, marketing: 0.0341 },
};
const KEY = 'whatsappApi', HEALTH_KEY = 'whatsappHealth';
const cryptoSecret = () => process.env.WHATSAPP_KEY || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || '';

function merge(value: unknown): WaConfig {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<WaConfig>;
  return { ...defaultConfig, ...v, events: { ...defaultConfig.events, ...(v.events ?? {}) }, quiet: { ...defaultConfig.quiet, ...(v.quiet ?? {}) }, rates: { ...defaultConfig.rates, ...(v.rates ?? {}) } };
}
/** Straight from the database: for sending, the webhook and the settings page. */
export async function loadConfig() {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  return merge(row?.value);
}
const cached = unstable_cache(loadConfig, ['whatsapp-api-v1'], { revalidate: 300, tags: [SETTINGS_TAG] });
/** For pages and checkout, where a few minutes' delay is fine. */
export async function getConfig() { try { return await cached(); } catch (error) { console.error('Loading WhatsApp settings failed', error); return defaultConfig; } }
export async function saveConfig(next: WaConfig) {
  const value = { ...next, verifyToken: next.verifyToken || randomBytes(18).toString('base64url'), workerSecret: next.workerSecret || randomBytes(24).toString('base64url') };
  await db.insert(settings).values({ key: KEY, value, updatedAt: new Date() }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  invalidateSettings();
  return value;
}
/** The verify token and worker secret exist from the first visit to the settings page. */
export async function ensureConfig() { const c = await loadConfig(); return c.verifyToken && c.workerSecret ? c : saveConfig(c); }
export const canEncrypt = () => cryptoSecret().length >= 8;
export const sealSecret = (plain: string) => seal(plain, cryptoSecret());
export const secretsOf = (c: WaConfig) => ({ token: unseal(c.tokenSealed, cryptoSecret()), appSecret: unseal(c.appSecretSealed, cryptoSecret()) });
export const isConnected = (c: WaConfig) => !!(c.phoneNumberId && c.wabaId && c.tokenSealed && c.appSecretSealed && c.connectedAt);

/** A problem with the whole account (expired key, unpaid bill…): sending waits instead of failing message after message. */
export type Health = { code: number; message: string; at: string; until: string } | null;
export async function getHealth(): Promise<Health> {
  const [row] = await db.select().from(settings).where(eq(settings.key, HEALTH_KEY));
  const v = row?.value as Health; return v && v.until ? v : null;
}
export async function setHealth(health: Health) {
  if (!health) { await db.delete(settings).where(eq(settings.key, HEALTH_KEY)); return; }
  await db.insert(settings).values({ key: HEALTH_KEY, value: health, updatedAt: new Date() }).onConflictDoUpdate({ target: settings.key, set: { value: health, updatedAt: new Date() } });
}
