import { useSyncExternalStore } from 'react';
import { buildSeed } from './seed';
import { CURRENT_USER } from './constants';
import type { Activity, ActivityAction, Billing, DB, Notification } from './types';
import { uid } from '../lib/format';

/* Seeded in-memory store, persisted to localStorage (one copy per browser). */
const KEY = 'levotrade-ca-demo';
const SESSION_KEY = 'levotrade-ca-session';
const VERSION = 5;

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === VERSION) return parsed;
      if (parsed.version === 4) return migrate4to5(parsed);
      if (parsed.version === 3) return migrate4to5(migrate3to4(parsed));
      if (parsed.version === 2) return migrate4to5(migrate3to4(migrate2to3(parsed)));
      if (parsed.version === 1) return migrate4to5(migrate3to4(migrate2to3(migrate1to2(parsed))));
    }
  } catch {
    /* fall through to seed */
  }
  return buildSeed();
}

/** v1 (master data only) → v2: keep the user's master-data edits, add the seeded orders. */
function migrate1to2(old: DB): DB {
  const fresh = buildSeed();
  return {
    ...old,
    version: 2,
    orders: fresh.orders,
    lcProfiles: fresh.lcProfiles,
    activity: [...fresh.activity.filter((a) => a.module === 'orders'), ...old.activity],
    notifications: [...fresh.notifications.filter((n) => n.moduleLabel === 'Orders'), ...old.notifications],
    counters: { ...old.counters, orderSeq: fresh.counters.orderSeq },
  };
}

/** v2 (orders) → v3: keep the user's edits, add seeded billing, ledger and payments. Orders the user
 *  moved on keep their data; seeded billings are attached only to orders that still exist. */
function migrate2to3(old: DB): DB {
  const fresh = buildSeed();
  const ids = new Set(old.orders.map((o) => o.id));
  const billings = fresh.billings.filter((b) => ids.has(b.orderId));
  const billed = new Set(billings.filter((b) => b.status === 'submitted').map((b) => b.orderId));
  return {
    ...old,
    version: 3,
    orders: old.orders.map((o) => (billed.has(o.id) ? { ...o, billed: true } : o)),
    billings,
    ledger: fresh.ledger.filter((e) => !e.orderId || ids.has(e.orderId)),
    payments: fresh.payments.filter((p) => p.allocations.every((a) => ids.has(a.orderId))),
    activity: [...fresh.activity.filter((a) => a.module === 'billing'), ...old.activity],
    notifications: [...fresh.notifications.filter((n) => n.moduleLabel === 'Shipper Ledger'), ...old.notifications],
    counters: { ...old.counters, receiptSeq: fresh.counters.receiptSeq },
  };
}

/** v3 → v4: trucking companies get the Owned flag (seeded companies keep the demo values). */
function migrate3to4(old: DB): DB {
  const fresh = buildSeed();
  const hs = (v: string) => { const d = (v || '').replace(/\D/g, ''); return d.length > 4 ? `${d.slice(0, 4)}.${d.slice(4, 8)}` : v; };
  return { ...old, version: 4, commodities: old.commodities.map((c) => ({ ...c, hsCode: hs(c.hsCode) })), companies: old.companies.map((c) => (c.owned === undefined ? { ...c, owned: !!fresh.companies.find((f) => f.id === c.id)?.owned } : c)) };
}

/** v4 → v5: the Services Charges row is gone; its amount moves into the section's Service Amount. */
function migrate4to5(old: DB): DB {
  type Snap = Pick<Billing, 'lines' | 'tax'>;
  const strip = <T extends Snap>(b: T): T => {
    const sc = b.lines.filter((l) => l.head === 'Services Charges');
    if (!sc.length) return b;
    const tax = { ...b.tax };
    sc.forEach((l) => {
      const amt = (l.same ? l.actualPaid : l.billToShipper) || 0;
      const k = l.service;
      if (!(tax[k].serviceAmount || 0) && amt) tax[k] = { ...tax[k], serviceAmount: amt };
    });
    return { ...b, tax, lines: b.lines.filter((l) => l.head !== 'Services Charges') };
  };
  return {
    ...old,
    version: 5,
    billings: (old.billings || []).map((b) => ({ ...strip(b), invoices: b.invoices.map((i) => ({ ...i, snapshot: strip(i.snapshot) })) })),
  };
}

let state: DB = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full (large uploads) — keep working in memory */
  }
}
persist();
function emit() {
  persist();
  listeners.forEach((l) => l());
}

export function getDb(): DB {
  return state;
}
export function useDb(): DB {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/** Replace the whole state through a producer (immutable update). */
export function mutate(fn: (draft: DB) => DB | void) {
  const copy: DB = { ...state };
  const out = fn(copy);
  state = out || copy;
  emit();
}

export function resetDemoData() {
  state = buildSeed();
  emit();
}

const now = () => new Date().toISOString();
export const stamp = () => ({ updatedAt: now(), updatedBy: CURRENT_USER.name });
export const created = () => ({ id: uid(), createdAt: now(), createdBy: CURRENT_USER.name, updatedAt: now(), updatedBy: CURRENT_USER.name });

type Coll = { id: string } & Record<string, unknown>;

export function insert<T extends Coll>(coll: keyof DB, rec: T) {
  mutate((d) => {
    (d as Record<string, unknown>)[coll as string] = [rec, ...((d[coll] as unknown as T[]) || [])];
  });
  return rec;
}

export function update<T extends Coll>(coll: keyof DB, id: string, patch: Partial<T>) {
  mutate((d) => {
    const list = (d[coll] as unknown as T[]) || [];
    (d as Record<string, unknown>)[coll as string] = list.map((r) => (r.id === id ? { ...r, ...patch, ...stamp() } : r));
  });
}

export function remove(coll: keyof DB, id: string) {
  mutate((d) => {
    const list = (d[coll] as unknown as Coll[]) || [];
    (d as Record<string, unknown>)[coll as string] = list.filter((r) => r.id !== id);
  });
}

export function logActivity(a: { module: string; recordId: string; action: ActivityAction; text: string; changes?: Activity['changes'] }) {
  mutate((d) => {
    d.activity = [{ id: uid('a'), user: CURRENT_USER.name, at: now(), ...a }, ...d.activity];
  });
}

export function notify(n: Omit<Notification, 'id' | 'at' | 'unread'>) {
  mutate((d) => {
    d.notifications = [{ id: uid('n'), at: now(), unread: true, ...n }, ...d.notifications];
  });
}

/** Field-level diff for the activity log. */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  labels: Record<string, string>,
  format: (key: string, v: unknown) => string = (_k, v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v)),
) {
  const out: { field: string; from?: string; to?: string }[] = [];
  for (const k of Object.keys(labels)) {
    const a = format(k, before[k]);
    const b = format(k, after[k]);
    if (a !== b) out.push({ field: labels[k], from: a || undefined, to: b || '—' });
  }
  return out;
}

/* ---------- Session (fake login) ---------- */
export function isSignedIn(): boolean {
  return sessionStorage.getItem(SESSION_KEY) === '1' || localStorage.getItem(SESSION_KEY) === '1';
}
export function signIn(remember: boolean) {
  (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, '1');
}
export function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
