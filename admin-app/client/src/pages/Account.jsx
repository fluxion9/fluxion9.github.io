import { useState } from 'react';
import { useSearchParams } from 'react-router';
import Icon from '../components/Icon';
import { Avatar, Card, Notice, PageHeader, Spinner } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { post } from '../lib/api';
import { useInstall } from '../lib/pwa';
import { useTheme } from '../lib/theme';

export default function Account() {
  const { user, reload } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const { pref, set } = useTheme();
  const install = useInstall();
  const [name, setName] = useState(user.name || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState('');
  const mustSet = params.has('reset') || params.has('welcome') || !user.hasPassword;

  const saveName = async e => {
    e.preventDefault(); setBusy('name');
    try { await post('/api/account/name', { name }); await reload(); toast('Name saved.'); } catch (err) { toast(err.message, 'error'); } finally { setBusy(''); }
  };
  const savePassword = async e => {
    e.preventDefault();
    if (password !== confirm) return toast('The two passwords don’t match.', 'error');
    setBusy('pw');
    try { await post('/api/account/password', { password }); await reload(); setPassword(''); setConfirm(''); toast('Password saved.'); } catch (err) { toast(err.message, 'error'); } finally { setBusy(''); }
  };
  return (
    <div className="space-y-6">
      <PageHeader icon="user" eyebrow="Admin" title="My account" />
      <div className="card flex items-center gap-4 p-5">
        <Avatar name={user.name || user.email} size={56} />
        <div><p className="font-display text-lg font-bold">{user.name || user.email}</p><p className="text-[0.86rem] text-ink-3">{user.email} · {user.role === 'owner' ? 'Owner' : 'Editor'}</p></div>
      </div>
      {mustSet && <Notice tone="warn">{params.has('reset') ? 'Set a new password below.' : 'Welcome! Set your own password below — then remove OWNER_INITIAL_PASSWORD from the server if you used it.'}</Notice>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Your name" icon="user">
          <form onSubmit={saveName} className="flex gap-2">
            <input className="input !mt-0" value={name} onChange={e => setName(e.target.value)} placeholder="Shown in the activity log" />
            <button className="btn btn-primary" disabled={busy === 'name'}>{busy === 'name' && <Spinner />}Save</button>
          </form>
        </Card>
        <Card title={user.hasPassword ? 'Change password' : 'Set a password'} icon="key">
          <form onSubmit={savePassword} className="space-y-3">
            <input className="input !mt-0" type="password" autoComplete="new-password" placeholder="New password (10+ characters)" value={password} onChange={e => setPassword(e.target.value)} />
            <input className="input" type="password" autoComplete="new-password" placeholder="Type it again" value={confirm} onChange={e => setConfirm(e.target.value)} />
            <button className="btn btn-primary" disabled={busy === 'pw' || password.length < 10}>{busy === 'pw' && <Spinner />}Save password</button>
          </form>
        </Card>
        <Card title="Appearance" icon="sun" description="For this browser only.">
          <div className="grid grid-cols-3 gap-2">
            {[['system', 'System', 'monitor'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([value, label, icon]) => (
              <button key={value} onClick={() => set(value)} className={`flex flex-col items-center gap-2 rounded-xl border p-4 text-[0.84rem] font-semibold transition-colors ${pref === value ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:border-line-2'}`}>
                <Icon name={icon} size={20} />{label}
              </button>
            ))}
          </div>
        </Card>
        <Card title="Install the app" icon="smartphone" description="Use the admin like an app on your phone or computer.">
          {install.installed ? <p className="flex items-center gap-2 text-ok"><Icon name="checkCircle" size={17} />You’re using the installed app.</p>
            : install.canPrompt ? <button className="btn btn-primary" onClick={install.install}><Icon name="download" size={16} />Install</button>
              : install.iosHint ? <p className="text-ink-2">In Safari, tap the Share button, then “Add to Home Screen”.</p>
                : <p className="text-ink-2">Open your browser’s menu and choose “Install app” (Chrome, Edge) or “Add to Dock” (Safari on Mac).</p>}
        </Card>
      </div>
    </div>
  );
}
