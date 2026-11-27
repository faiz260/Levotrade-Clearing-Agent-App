import { CURRENT_USER } from '../store/constants';
import { mutate } from '../store/db';
import type { Activity, DB } from '../store/types';
import { uid } from '../lib/format';

const now = () => new Date().toISOString();

type Rec = { id: string; status: string } & Record<string, unknown>;

/** Toggle Active / Inactive on any record and log it against the top-level record. */
export function toggleStatus(coll: keyof DB, id: string, module: string, recordId: string, name: string) {
  let to = 'active';
  mutate((d) => {
    const list = d[coll] as unknown as Rec[];
    (d as Record<string, unknown>)[coll as string] = list.map((r) => {
      if (r.id !== id) return r;
      to = r.status === 'active' ? 'inactive' : 'active';
      return { ...r, status: to, updatedAt: now(), updatedBy: CURRENT_USER.name };
    });
    const entry: Activity = {
      id: uid('a'), module, recordId, user: CURRENT_USER.name, at: now(),
      action: to === 'active' ? 'enabled' : 'disabled',
      text: (to === 'active' ? 'activated ' : 'deactivated ') + name,
      changes: [{ field: 'Status', from: to === 'active' ? 'Inactive' : 'Active', to: to === 'active' ? 'Active' : 'Inactive' }],
    };
    d.activity = [entry, ...d.activity];
  });
  return to;
}

export function saveRecord<T extends { id: string }>(coll: keyof DB, rec: T, isNew: boolean) {
  mutate((d) => {
    const list = (d[coll] as unknown as T[]) || [];
    (d as Record<string, unknown>)[coll as string] = isNew ? [rec, ...list] : list.map((r) => (r.id === rec.id ? rec : r));
  });
}

export function addActivity(a: Omit<Activity, 'id' | 'user' | 'at'>) {
  mutate((d) => {
    d.activity = [{ id: uid('a'), user: CURRENT_USER.name, at: now(), ...a }, ...d.activity];
  });
}

export const meta = {
  create: () => ({ id: uid(), createdAt: now(), createdBy: CURRENT_USER.name, updatedAt: now(), updatedBy: CURRENT_USER.name }),
  touch: () => ({ updatedAt: now(), updatedBy: CURRENT_USER.name }),
};

export const statusLabel = (s: string) => (s === 'active' ? 'Active' : s === 'pending' ? 'Pending setup' : 'Inactive');
