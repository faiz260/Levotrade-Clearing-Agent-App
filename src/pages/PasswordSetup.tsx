import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L } from '../ds';
import { AuthLayout } from './Login';
import { mutate, useDb } from '../store/db';
import { uid } from '../lib/format';

const RULES = [
  { id: 'len', label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { id: 'case', label: 'Upper and lower case letters', test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
  { id: 'num', label: 'At least one number', test: (v: string) => /\d/.test(v) },
  { id: 'sym', label: 'At least one symbol', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

/** User side of UA-05: the password setup link from the email. */
export function PasswordSetupPage() {
  const { token } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const user = db.users.find((u) => u.setupToken && u.setupToken === token);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [errors, setErrors] = useState<{ pw?: string; pw2?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  if (done) {
    return (
      <AuthLayout>
        <div className="ca-auth__card ca-auth__card--center">
          <span className="ca-auth__ok" aria-hidden="true"><L.Icon name="check_circle" size={40} /></span>
          <h1 className="type-page-title ca-auth__title">Password set</h1>
          <p className="ca-auth__sub">Your account is active. Sign in with <b>{done}</b> and your new password.</p>
          <L.Button variant="primary" icon="login" label="Go to sign in" className="ca-auth__submit" onClick={() => nav('/login')} />
        </div>
      </AuthLayout>
    );
  }

  if (!user) {
    return (
      <AuthLayout>
        <div className="ca-auth__card ca-auth__card--center">
          <L.EmptyState icon="lock" title="This link has expired" description="Password setup links work once. Ask your Client Admin to send you a new link." />
          <L.Button label="Go to sign in" icon="login" onClick={() => nav('/login')} />
        </div>
      </AuthLayout>
    );
  }

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const errs: typeof errors = {};
    if (!pw) errs.pw = 'Enter a new password';
    else if (!RULES.every((r) => r.test(pw))) errs.pw = 'Your password doesn’t meet every rule below';
    if (!pw2) errs.pw2 = 'Enter the password again';
    else if (pw && pw2 !== pw) errs.pw2 = 'The passwords don’t match';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setTimeout(() => {
      mutate((d) => {
        d.users = d.users.map((u) => (u.id === user.id ? { ...u, status: 'active', password: pw, setupToken: undefined, updatedAt: new Date().toISOString(), updatedBy: u.fullName } : u));
        d.activity = [{ id: uid('a'), module: 'users', recordId: user.id, action: 'enabled', text: 'set a password and activated the account', user: user.fullName, at: new Date().toISOString(), changes: [{ field: 'Account Status', from: 'Pending setup', to: 'Active' }] }, ...d.activity];
      });
      setBusy(false);
      setDone(user.email);
    }, 700);
  };

  return (
    <AuthLayout>
      <form className="ca-auth__card" onSubmit={submit} noValidate>
        <div>
          <h1 className="type-page-title ca-auth__title">Set your password</h1>
          <p className="ca-auth__sub">Welcome to Ocean Gate, {user.fullName.split(' ')[0]}. Choose a password for <b>{user.email}</b>.</p>
        </div>
        <L.Field label="New Password" required error={errors.pw}>
          <L.PasswordInput value={pw} onChange={setPw} strength rules={RULES} placeholder="Enter a new password" autoComplete="new-password" />
        </L.Field>
        <L.Field label="Confirm Password" required error={errors.pw2}>
          <L.PasswordInput value={pw2} onChange={setPw2} placeholder="Enter the password again" autoComplete="new-password" />
        </L.Field>
        <L.Button type="submit" variant="primary" label="Set password" icon="lock" loading={busy} className="ca-auth__submit" />
      </form>
    </AuthLayout>
  );
}
