import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { L } from '../ds';
import { signIn } from '../store/db';
import { CURRENT_USER, DEMO_PASSWORD } from '../store/constants';
import { EMAIL } from '../engine/form';

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ca-auth">
      <aside className="ca-auth__brand">
        <i className="lt-glow lt-glow--a" aria-hidden="true" />
        <i className="lt-glow lt-glow--b" aria-hidden="true" />
        <L.Logo variant="full" />
        <div className="ca-auth__brand-text">
          <L.WorkspaceTag role="clearance-agent" name="Clearance Agent" />
          <h2>Ocean Gate</h2>
          <p>Orders, bookings, shipment documents and billing for your shippers — in one workspace.</p>
        </div>
        <p className="ca-auth__foot">© 2026 Levotrade</p>
      </aside>
      <main className="ca-auth__main">{children}</main>
    </div>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const errs: typeof errors = {};
    if (!email.trim()) errs.email = 'Enter your email address';
    else if (!EMAIL.test(email.trim())) errs.email = 'Enter a valid email address, for example name@company.com';
    if (!password) errs.password = 'Enter your password';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      if (email.trim().toLowerCase() !== CURRENT_USER.email || password !== DEMO_PASSWORD) {
        setErrors({ password: 'Email or password is incorrect' });
        return;
      }
      signIn(remember);
      nav(sp.get('next') || '/', { replace: true });
    }, 600);
  };

  return (
    <AuthLayout>
      <form className="ca-auth__card" onSubmit={submit} noValidate>
        <div>
          <h1 className="type-page-title ca-auth__title">Sign in</h1>
          <p className="ca-auth__sub">Use your Ocean Gate work email.</p>
        </div>
        <L.Field label="Email Address" required error={errors.email}>
          <L.TextInput type="email" value={email} onChange={setEmail} placeholder="name@oceangate.pk" autoComplete="username" icon="mail" />
        </L.Field>
        <L.Field label="Password" required error={errors.password}>
          <L.PasswordInput value={password} onChange={setPassword} placeholder="Enter your password" autoComplete="current-password" />
        </L.Field>
        <div className="ca-auth__row">
          <L.CheckboxField label="Keep me signed in" checked={remember} onChange={setRemember} />
          <button type="button" className="ca-link" onClick={() => setErrors({ password: 'Ask your Client Admin to resend your password setup link' })}>Forgot password?</button>
        </div>
        <L.Button type="submit" variant="primary" label="Sign in" icon="login" loading={busy} className="ca-auth__submit" />
        <div className="ca-auth__demo">
          <div className="ca-auth__demo-text">
            <span className="ca-auth__demo-label">Demo account</span>
            <span><code>{CURRENT_USER.email}</code> · <code>{DEMO_PASSWORD}</code></span>
          </div>
          <L.Button size="sm" variant="secondary-outline" label="Fill in" onClick={() => { setEmail(CURRENT_USER.email); setPassword(DEMO_PASSWORD); setErrors({}); }} />
        </div>
      </form>
    </AuthLayout>
  );
}
