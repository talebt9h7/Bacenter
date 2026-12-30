import { cookies } from 'next/headers';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { adminUsers, couriers, orderEvents, orders } from '@/db/schema';
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/admin-auth';
import { diffOrder, type ActorType, type OrderChange } from '@/lib/order-changes';

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
type Actor = { actorType: ActorType; actorName: string | null };

const actors = new WeakMap<object, Promise<Actor>>();

async function readActor(tx: Executor): Promise<Actor> {
  let identity: ReturnType<typeof verifySessionToken> = null;
  // Outside a request (a script or a scheduled job) there is no cookie to read.
  try { identity = verifySessionToken((await cookies()).get(ADMIN_COOKIE)?.value); } catch { /* no request */ }
  if (!identity) return { actorType: 'system', actorName: null };
  if (identity.type === 'owner') return { actorType: 'owner', actorName: null };
  const [user] = await tx.select({ name: adminUsers.name, username: adminUsers.username }).from(adminUsers).where(eq(adminUsers.id, identity.id));
  return { actorType: 'user', actorName: user ? user.name || user.username : `#${identity.id}` };
}

/** The signed-in admin. Read on the caller's own connection, and once per transaction. */
function currentActor(tx: Executor) {
  if (tx === db) return readActor(tx);
  let actor = actors.get(tx);
  if (!actor) { actor = readActor(tx); actors.set(tx, actor); }
  return actor;
}

async function nameCouriers(tx: Executor, changes: OrderChange[]) {
  const change = changes.find(c => c.field === 'courier');
  if (!change) return;
  const ids = [change.from, change.to].filter((v): v is number => typeof v === 'number');
  const rows = await tx.select({ id: couriers.id, name: couriers.name }).from(couriers).where(inArray(couriers.id, ids));
  const name = (id: OrderChange['from']) => id === null ? null : rows.find(r => r.id === id)?.name ?? `#${id}`;
  change.from = name(change.from); change.to = name(change.to);
}

type Event = { orderId: number; type: string; message: string };
type Options = {
  /** The order as it was before the update. Call after updating: the saved order is compared with it. */
  before?: typeof orders.$inferSelect;
  /** Set for shopper and payment-gateway actions, which must not be credited to a signed-in admin. */
  by?: 'customer' | 'system';
  /** Records nothing when the save changed nothing. */
  onlyIfChanged?: boolean;
};

/** Adds a line to the order's timeline: who did it and, given `before`, every field that changed. */
export async function logOrderEvent(tx: Executor, event: Event, { before, by, onlyIfChanged }: Options = {}) {
  let changes: OrderChange[] | null = null;
  if (before) {
    const [after] = await tx.select().from(orders).where(eq(orders.id, event.orderId));
    changes = after ? diffOrder(before, after) : [];
    if (onlyIfChanged && !changes.length) return;
    await nameCouriers(tx, changes);
  }
  const actor: Actor = by ? { actorType: by, actorName: null } : await currentActor(tx);
  await tx.insert(orderEvents).values({ ...event, ...actor, changes });
}
