/* Levotrade Design System — React reference implementation (window.Levotrade).
   The bundle in /public/ds is loaded at start-up (see main.tsx) and shares this app's React instance.
   `L.Button`, `L.DataTableCard` … resolve at render time. Prop types live in /design-system/index.d.ts. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComp = any;

export const L: Record<string, AnyComp> = new Proxy({} as Record<string, AnyComp>, {
  get(_t, key: string) {
    const ns = (window as unknown as { Levotrade?: Record<string, AnyComp> }).Levotrade;
    if (!ns) throw new Error('Levotrade design system not loaded');
    const v = ns[key];
    if (v === undefined) console.warn('[ds] missing component', key);
    return v;
  },
});

export const toast = {
  success: (title: string, description?: string) => L.toast.success({ title, description }),
  danger: (title: string, description?: string) => L.toast.danger({ title, description }),
  info: (title: string, description?: string) => L.toast.info({ title, description }),
};
