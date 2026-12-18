import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon';
import { Avatar, Card, Confirm, ErrorBox, Loading, Modal, PageHeader, Spinner } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { del, get, post } from '../lib/api';
import { ago } from '../lib/format';

export default function Team() {
  const { user } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ email: '', name: '', role: 'editor' });
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [passwordFor, setPasswordFor] = useState(null);
  const [password, setPassword] = useState('');
  const load = useCallback(() => get('/api/team').then(d => setUsers(d.users)).catch(setError), []);
  useEffect(() => { load(); }, [load]);
  const add = async event => {
    event.preventDefault();
    setBusy(true);
    try { await post('/api/team', form); toast(`${form.email} can now sign in.`); setForm({ email: '', name: '', role: 'editor' }); load(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const setRole = async (person, role) => {
    try { await post('/api/team', { email: person.email, name: person.name, role }); toast('Role updated.'); load(); } catch (e) { toast(e.message, 'error'); }
  };
  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!users) return <Loading />;
  return (
    <div className="space-y-6">
      <PageHeader icon="users" eyebrow="Admin" title="Team" description="People who can sign in. Editors manage content and messages; owners also see analytics and manage the team and settings." />
      <Card title="Add someone" icon="plus">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-[2fr_1.5fr_1fr_auto] sm:items-end">
          <div><label className="label">Email</label><input className="input" type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
          <div><label className="label">Name <span className="font-normal text-ink-3">optional</span></label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Role</label><select className="input" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option value="editor">Editor</option><option value="owner">Owner</option></select></div>
          <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : <Icon name="plus" size={16} />}Add</button>
        </form>
        <p className="hint">They sign in with Google or an emailed link using this address, or with a password you set for them below.</p>
      </Card>
      <div className="card divide-y divide-line overflow-hidden">
        {users.map(person => (
          <div key={person.email} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <Avatar name={person.name || person.email} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{person.name || person.email}{person.email === user.email && <span className="ml-2 text-[0.75rem] font-normal text-ink-3">(you)</span>}</p>
              <p className="truncate text-[0.8rem] text-ink-3">{person.email}{person.hasPassword ? ' · has a password' : ''}{person.addedAt ? ` · added ${ago(person.addedAt)}` : ''}</p>
            </div>
            {person.builtInOwner ? <span className="badge bg-accent-soft text-accent" title="Set in OWNER_EMAILS on the server"><Icon name="lock" size={11} />Owner</span> : (
              <select className="input !mt-0 !w-auto !py-1.5 text-[0.82rem]" value={person.role} onChange={e => setRole(person, e.target.value)} disabled={person.email === user.email}>
                <option value="editor">Editor</option><option value="owner">Owner</option>
              </select>
            )}
            <button className="btn btn-quiet btn-sm" onClick={() => { setPasswordFor(person); setPassword(''); }}><Icon name="key" size={14} />Password</button>
            {!person.builtInOwner && person.email !== user.email && <button className="btn btn-quiet btn-icon hover:!text-bad" onClick={() => setRemoving(person)} aria-label={`Remove ${person.email}`}><Icon name="trash" size={16} /></button>}
          </div>
        ))}
      </div>
      <Confirm open={Boolean(removing)} title={`Remove ${removing?.email}?`} message="They’ll be signed out and can’t sign in again unless you add them back." confirmLabel="Remove" onCancel={() => setRemoving(null)}
        onConfirm={async () => { try { await del(`/api/team/${encodeURIComponent(removing.email)}`); toast('Removed.'); load(); } catch (e) { toast(e.message, 'error'); } setRemoving(null); }} />
      <Modal open={Boolean(passwordFor)} onClose={() => setPasswordFor(null)} title={`Set a password for ${passwordFor?.email}`}
        footer={<><button className="btn btn-ghost" onClick={() => setPasswordFor(null)}>Cancel</button><button className="btn btn-primary" disabled={password.length < 10} onClick={async () => { try { await post(`/api/team/${encodeURIComponent(passwordFor.email)}/password`, { password }); toast('Password set. Share it with them securely.'); setPasswordFor(null); load(); } catch (e) { toast(e.message, 'error'); } }}>Set password</button></>}>
        <label className="label" htmlFor="pw">New password</label>
        <input id="pw" className="input" type="text" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} />
        <p className="hint">At least 10 characters. They can change it under My account.</p>
      </Modal>
    </div>
  );
}
