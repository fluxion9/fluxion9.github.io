// The inbox: messages sent through the website's contact form.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { announceChange } from '../components/Layout';
import Icon from '../components/Icon';
import { AutoTextArea, Avatar, Confirm, Empty, ErrorBox, PageHeader, Spinner, Tabs } from '../components/ui';
import { useToast } from '../context/toast';
import { del, get, patch } from '../lib/api';
import { ago, dateTime } from '../lib/format';

const STATUS = { new: 'New', read: 'Read', replied: 'Replied', archived: 'Archived', spam: 'Spam' };

function Detail({ id, onChanged }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    setMessage(null); setError(null);
    get(`/api/messages/${id}`).then(async m => {
      setMessage(m); setNote(m.note || '');
      if (m.status === 'new') { const updated = await patch(`/api/messages/${id}`, { status: 'read' }); setMessage(updated); onChanged(); announceChange(); }
    }).catch(setError);
  }, [id, onChanged]);
  const update = async fields => {
    try { const updated = await patch(`/api/messages/${id}`, fields); setMessage(updated); onChanged(); announceChange(); return updated; }
    catch (e) { toast(e.message, 'error'); }
  };
  if (error) return <div className="p-6"><ErrorBox error={error} /></div>;
  if (!message) return <div className="grid h-64 place-items-center text-ink-3"><Spinner /></div>;
  const subject = encodeURIComponent(`Re: ${message.reason || 'your message'}`);
  const body = encodeURIComponent(`\n\n— On ${dateTime(message.at)}, ${message.name} wrote:\n> ${message.message.replace(/\n/g, '\n> ')}`);
  return (
    <article className="animate-rise flex h-full flex-col">
      <header className="flex flex-wrap items-start gap-4 border-b border-line p-5 sm:p-6">
        <Link to="/messages" className="btn btn-quiet btn-icon lg:hidden" aria-label="Back"><Icon name="arrowLeft" size={18} /></Link>
        <Avatar name={message.name} size={46} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[1.25rem] font-extrabold tracking-[-0.02em]">{message.name}</h2>
          <a href={`mailto:${message.email}`} className="text-[0.88rem] text-accent hover:underline">{message.email}</a>
          <p className="mt-1 text-[0.78rem] text-ink-3">{dateTime(message.at)} · {STATUS[message.status]}{message.emailed ? ' · emailed to you' : ''}</p>
        </div>
        <div className="flex gap-1">
          <button className={`btn btn-quiet btn-icon ${message.starred ? '!text-warn' : ''}`} onClick={() => update({ starred: !message.starred })} title={message.starred ? 'Unstar' : 'Star'} aria-label="Star"><Icon name="star" size={18} fill={message.starred ? 'currentColor' : 'none'} /></button>
          <button className="btn btn-quiet btn-icon" onClick={() => update({ status: message.status === 'archived' ? 'read' : 'archived' })} title={message.status === 'archived' ? 'Move to inbox' : 'Archive'} aria-label="Archive"><Icon name="archive" size={18} /></button>
          <button className="btn btn-quiet btn-icon" onClick={() => update({ status: message.status === 'spam' ? 'read' : 'spam' })} title={message.status === 'spam' ? 'Not spam' : 'Mark as spam'} aria-label="Spam"><Icon name="alert" size={18} /></button>
          <button className="btn btn-quiet btn-icon hover:!text-bad" onClick={() => setConfirm(true)} title="Delete" aria-label="Delete"><Icon name="trash" size={18} /></button>
        </div>
      </header>
      <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
        {message.reason && <span className="chip !border-accent/30 !bg-accent-soft !text-accent">{message.reason}</span>}
        <p className="whitespace-pre-wrap text-[0.98rem] leading-relaxed">{message.message}</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-primary" href={`mailto:${message.email}?subject=${subject}&body=${body}`} onClick={() => update({ status: 'replied' })}><Icon name="reply" size={16} />Reply by email</a>
          <button className="btn btn-ghost" onClick={async () => { await navigator.clipboard.writeText(message.email); toast('Email address copied.'); }}><Icon name="copy" size={15} />Copy address</button>
        </div>
        <div className="rounded-2xl border border-line bg-surface-2 p-4">
          <label className="label flex items-center gap-2" htmlFor="note"><Icon name="lock" size={14} className="text-ink-3" />Private note</label>
          <AutoTextArea id="note" value={note} onChange={setNote} rows={2} placeholder="Only the team sees this." onBlur={() => note !== (message.note || '') && update({ note }).then(() => toast('Note saved.'))} />
        </div>
      </div>
      <Confirm open={confirm} title="Delete this message?" message="It will be gone for good." onCancel={() => setConfirm(false)}
        onConfirm={async () => { await del(`/api/messages/${id}`); setConfirm(false); onChanged(); announceChange(); navigate('/messages'); }} />
    </article>
  );
}

export default function Messages() {
  const { id } = useParams();
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQ(query), 300); return () => clearTimeout(t); }, [query]);
  const load = useCallback(() => {
    get(`/api/messages?status=${status}&q=${encodeURIComponent(q)}&limit=100`).then(d => { setData(d); setError(null); }).catch(setError);
  }, [status, q]);
  useEffect(() => { load(); }, [load]);
  const counts = data?.counts || {};

  return (
    <div>
      <PageHeader icon="inbox" eyebrow="Overview" title="Messages" description="Everything sent through your website’s contact form. New messages are also emailed to you; reply to that email to answer."
        actions={<a className="btn btn-ghost btn-sm" href="/api/messages/export" download><Icon name="download" size={14} />Export CSV</a>} />
      <ErrorBox error={error} onRetry={load} />
      <div className="card overflow-hidden lg:grid lg:h-[calc(100dvh-15rem)] lg:min-h-[32rem] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className={`flex min-h-0 flex-col border-line lg:border-r ${id ? 'hidden lg:flex' : ''}`}>
          <div className="space-y-3 border-b border-line p-3">
            <div className="relative">
              <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input className="input !mt-0 !py-2 pl-9" placeholder="Search messages" value={query} onChange={e => setQuery(e.target.value)} />
            </div>
            <Tabs className="w-full flex-wrap" value={status} onChange={setStatus} options={[
              { value: 'all', label: 'All' }, { value: 'new', label: 'New', count: counts.new || 0 }, { value: 'starred', label: 'Starred' },
              { value: 'archived', label: 'Archived' }, { value: 'spam', label: 'Spam', count: counts.spam || undefined }
            ]} />
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {!data && <li className="grid h-40 place-items-center text-ink-3"><Spinner /></li>}
            {data && !data.messages.length && <li className="px-5 py-14 text-center text-[0.86rem] text-ink-3">{q ? 'No messages match.' : 'No messages here.'}</li>}
            {data?.messages.map(m => (
              <li key={m.id}>
                <Link to={`/messages/${m.id}`} className={`flex gap-3 px-4 py-3.5 transition-colors ${m.id === id ? 'bg-accent-soft' : 'hover:bg-surface-2'}`}>
                  <Avatar name={m.name} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-[0.88rem] ${m.status === 'new' ? 'font-bold' : 'font-medium'}`}>{m.name}</span>
                      {m.starred && <Icon name="star" size={12} fill="currentColor" className="text-warn" />}
                      <span className="ml-auto flex-none text-[0.7rem] text-ink-3">{ago(m.at)}</span>
                    </span>
                    {m.reason && <span className="block truncate text-[0.74rem] font-semibold text-accent">{m.reason}</span>}
                    <span className={`line-clamp-2 text-[0.8rem] ${m.status === 'new' ? 'text-ink-2' : 'text-ink-3'}`}>{m.message}</span>
                  </span>
                  {m.status === 'new' && <span className="mt-1.5 size-2 flex-none rounded-full bg-accent" />}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className={`min-h-0 ${id ? '' : 'hidden lg:block'}`}>
          {id ? <Detail id={id} onChanged={load} /> : (
            <div className="grid h-full place-items-center p-8">
              <Empty icon="mail" title={data?.total ? 'Select a message' : 'Your inbox is empty'}>{data?.total ? 'Choose a message on the left to read it.' : 'When someone writes to you from the website, it lands here and in your email.'}</Empty>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
