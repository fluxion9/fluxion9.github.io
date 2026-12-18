import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import Icon, { Mark } from '../components/Icon';
import { ThemeToggle } from '../components/Layout';
import { Notice, Spinner, Tabs } from '../components/ui';
import { useAuth } from '../context/auth';
import { get, post } from '../lib/api';

const Google = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
);

export default function Login() {
  const { user, loading, reload } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [options, setOptions] = useState(null);
  const [tab, setTab] = useState('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get('error') || '');
  const [ok, setOk] = useState('');
  useEffect(() => { get('/auth/options').then(o => { setOptions(o); setTab(o.emailLink ? 'link' : 'password'); }).catch(() => setOptions({ password: true })); }, []);
  if (!loading && user) return <Navigate to={params.get('next') || '/'} replace />;

  const submit = async event => {
    event.preventDefault();
    setBusy(true); setError(''); setOk('');
    try {
      if (tab === 'password') {
        const result = await post('/auth/password', { email, password });
        await reload();
        navigate(result.mustSetPassword ? '/account?welcome=1' : params.get('next') || '/', { replace: true });
      } else {
        const result = await post('/auth/link', { email, purpose: tab === 'reset' ? 'reset' : 'sign-in' });
        setOk(result.message);
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-night text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="grid-paper pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_30%_40%,#000_20%,transparent_75%)]" />
        <div className="pointer-events-none absolute -right-32 -top-32 size-[28rem] rounded-full bg-teal/20 blur-3xl" />
        <div className="relative flex items-center gap-3"><Mark size={42} /><div><p className="font-display text-lg font-extrabold">Portfolio admin</p><p className="font-mono text-[0.65rem] uppercase tracking-[0.18em] text-white/45">Content · messages · analytics</p></div></div>
        <div className="relative max-w-md">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.16em] text-teal">— Your website, one place</p>
          <h1 className="mt-4 font-display text-[2.6rem] font-extrabold leading-[1.05] tracking-[-0.04em]">Edit your story. <span className="text-teal">Ship it</span> to the world.</h1>
          <ul className="mt-8 space-y-3 text-[0.92rem] text-white/70">
            {[['layers', 'Projects, journey, story and résumé — all in one place'], ['inbox', 'Messages from your contact form, straight to your inbox'], ['chart', 'Who visits, what they read, and what they download']].map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-lg bg-white/[0.07] text-teal"><Icon name={icon} size={16} /></span>{text}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-[0.78rem] text-white/35">Install it as an app from your browser’s menu once you’re signed in.</p>
      </aside>

      <main className="relative flex items-center justify-center bg-bg px-5 py-12">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="animate-rise w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Mark size={40} /><p className="font-display text-lg font-extrabold">Portfolio admin</p></div>
          <h2 className="font-display text-[1.75rem] font-extrabold tracking-[-0.03em]">{tab === 'reset' ? 'Reset your password' : 'Welcome back'}</h2>
          <p className="mt-1 text-ink-3">{tab === 'reset' ? 'We’ll email you a link to set a new one.' : 'Sign in to manage your website.'}</p>

          {error && <Notice tone="bad" className="mt-5">{error}</Notice>}
          {ok && <Notice tone="ok" className="mt-5">{ok}</Notice>}

          {!options ? <p className="mt-8 flex items-center gap-2 text-ink-3"><Spinner />Loading…</p> : (
            <>
              {options.google && tab !== 'reset' && (
                <>
                  <a href="/auth/google" className="btn btn-ghost mt-6 w-full !py-3"><Google />Continue with Google</a>
                  <div className="my-5 flex items-center gap-3 text-[0.74rem] text-ink-3"><span className="h-px flex-1 bg-line" />or with your email<span className="h-px flex-1 bg-line" /></div>
                </>
              )}
              {options.emailLink && tab !== 'reset' && (
                <Tabs className={`w-full ${options.google ? '' : 'mt-6'}`} value={tab} onChange={t => { setTab(t); setError(''); setOk(''); }}
                  options={[{ value: 'link', label: 'Email me a link', icon: 'mail' }, { value: 'password', label: 'Password', icon: 'key' }]} />
              )}
              <form onSubmit={submit} className="mt-5 space-y-4">
                <div>
                  <label className="label" htmlFor="email">Email</label>
                  <input id="email" className="input" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} autoFocus />
                </div>
                {tab === 'password' && (
                  <div>
                    <div className="flex items-baseline justify-between">
                      <label className="label" htmlFor="password">Password</label>
                      {options.emailLink && <button type="button" className="text-[0.78rem] font-semibold text-accent hover:underline" onClick={() => { setTab('reset'); setError(''); }}>Forgot it?</button>}
                    </div>
                    <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
                  </div>
                )}
                <button className="btn btn-primary w-full !py-3" disabled={busy}>{busy && <Spinner />}{tab === 'password' ? 'Sign in' : tab === 'reset' ? 'Email me a reset link' : 'Email me a sign-in link'}</button>
                {tab === 'reset' && <button type="button" className="btn btn-quiet w-full" onClick={() => setTab('password')}><Icon name="arrowLeft" size={15} />Back to sign in</button>}
              </form>
            </>
          )}
          <p className="mt-10 text-center text-[0.75rem] text-ink-3">Only people on the team can sign in.</p>
        </div>
      </main>
    </div>
  );
}
