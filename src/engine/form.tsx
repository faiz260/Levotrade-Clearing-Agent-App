import { cloneElement, isValidElement, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { L } from '../ds';

export type Errors<T> = Partial<Record<keyof T & string, string>>;

/** Small form state helper: values, field-level validation on blur and on submit, dirty tracking. */
export function useForm<T extends Record<string, unknown>>(initial: T, rules: (v: T) => Errors<T>) {
  const start = useRef(initial);
  const [values, setValues] = useState<T>(initial);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [extra, setExtra] = useState<Errors<T>>({});

  const allErrors = useMemo(() => ({ ...rules(values), ...extra }), [values, extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors: Errors<T> = {};
  (Object.keys(allErrors) as (keyof T & string)[]).forEach((k) => {
    if (allErrors[k] && (submitted || touched[k] || extra[k])) errors[k] = allErrors[k];
  });

  return {
    values,
    errors,
    dirty: JSON.stringify(values) !== JSON.stringify(start.current),
    set: <K extends keyof T & string>(k: K) => (v: T[K]) => {
      setValues((s) => ({ ...s, [k]: v }));
      if (extra[k]) setExtra((e) => ({ ...e, [k]: undefined }));
    },
    setMany: (patch: Partial<T>) => setValues((s) => ({ ...s, ...patch })),
    touch: (k: string) => setTouched((t) => (t[k] ? t : { ...t, [k]: true })),
    /** Server-style errors (duplicate code, email in use…). */
    fail: (k: keyof T & string, msg: string) => { setExtra((e) => ({ ...e, [k]: msg })); focusField(k); },
    /** Marks every field and returns true when valid; focuses the first invalid field. */
    validate: () => {
      setSubmitted(true);
      const errs = { ...rules(values), ...extra };
      const first = (Object.keys(errs) as string[]).find((k) => errs[k as keyof T & string]);
      if (first) { focusField(first); return false; }
      return true;
    },
    reset: (v: T) => { start.current = v; setValues(v); setTouched({}); setSubmitted(false); setExtra({}); },
  };
}
export type Form<T extends Record<string, unknown>> = ReturnType<typeof useForm<T>>;

export function focusField(name: string) {
  setTimeout(() => {
    const el = document.getElementById('f-' + name) as HTMLElement | null;
    const target = el && (el.matches('input,select,textarea,button') ? el : (el.querySelector('input,select,textarea,button') as HTMLElement | null));
    (target || el)?.focus();
  }, 30);
}

/** Field bound to a form value. The single child control gets id / value / onChange. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function F<T extends Record<string, unknown>>({ form, name, label, required, hint, span, children, qualifier }: {
  form: Form<T>;
  name: keyof T & string;
  label: string;
  required?: boolean;
  hint?: string;
  span?: number;
  qualifier?: string;
  children: ReactElement;
}) {
  const ctl = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: 'f-' + name,
        value: form.values[name],
        onChange: (v: unknown) => form.set(name)(v as T[typeof name]),
      })
    : children;
  return (
    <div className="ca-field" onBlur={() => form.touch(name)} style={span ? { gridColumn: 'span ' + span } : undefined}>
      <L.Field label={label} required={required} hint={hint} error={form.errors[name]} qualifier={qualifier}>
        {ctl}
      </L.Field>
    </div>
  );
}

/** Status radio bound to a form value (every record add / edit form). */
export function StatusF<T extends Record<string, unknown>>({ form, name = 'status' as keyof T & string, label, disabled, activeLabel, inactiveLabel }: {
  form: Form<T>; name?: keyof T & string; label?: string; disabled?: boolean; activeLabel?: string; inactiveLabel?: string;
}) {
  return (
    <div className="ca-field">
      <L.StatusField label={label} value={form.values[name]} onChange={(v: string) => form.set(name)(v as T[typeof name])} disabled={disabled} activeLabel={activeLabel} inactiveLabel={inactiveLabel} />
    </div>
  );
}

/** Read-only value shown like a field (IDs on edit, locked codes). */
export function ReadOnlyF({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="ca-field">
      <L.Field label={label} hint={hint} prefilled>
        <L.TextInput value={value} readOnly />
      </L.Field>
    </div>
  );
}

/** Three equal columns; pads the row with FormSpacers. */
export function Grid({ children, popup }: { children: ReactNode; popup?: boolean }) {
  return <L.FormGrid columns={popup ? 2 : 3} popup={popup}>{children}</L.FormGrid>;
}
export function Spacer() {
  return <L.FormSpacer />;
}

/* ---------- Validators ---------- */
export const req = (v: unknown, msg: string) => (v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) ? msg : undefined);
export const PK_PHONE = /^\+92\d{10}$/;
export const normPhone = (s: string) => (s || '').replace(/[\s-]/g, '');
export const phoneErr = (v: string, label = 'contact number') => (v && !PK_PHONE.test(normPhone(v)) ? `Enter the ${label} as +92 followed by 10 digits, for example +92 300 1234567` : undefined);
export const CNIC = /^\d{5}-\d{7}-\d$/;
export const cnicErr = (v: string) => (v && !CNIC.test(v.trim()) ? 'Enter the CNIC as 12345-1234567-1' : undefined);
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailErr = (v: string) => (v && !EMAIL.test(v.trim()) ? 'Enter a valid email address, for example name@company.com' : undefined);
export const fmtPhone = (s: string) => {
  const n = normPhone(s);
  return /^\+92\d{10}$/.test(n) ? `+92 ${n.slice(3, 6)} ${n.slice(6)}` : s || '';
};
/** Auto-format CNIC while typing: 12345-1234567-1 */
export function maskCnic(v: string) {
  const d = (v || '').replace(/\D/g, '').slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return d.slice(0, 5) + '-' + d.slice(5);
  return d.slice(0, 5) + '-' + d.slice(5, 12) + '-' + d.slice(12);
}
