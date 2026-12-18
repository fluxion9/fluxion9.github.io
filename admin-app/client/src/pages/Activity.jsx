import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon';
import { Avatar, ErrorBox, Loading, PageHeader, Tabs } from '../components/ui';
import { get } from '../lib/api';
import { dateTime } from '../lib/format';

const ICONS = { 'sign-in': 'key', update: 'edit', create: 'plus', delete: 'trash', team: 'users', account: 'user', publish: 'rocket' };

export default function Activity() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('changes');
  useEffect(() => { get('/api/activity').then(d => setItems(d.activity)).catch(setError); }, []);
  const shown = useMemo(() => (items || []).filter(a => filter === 'all' || (filter === 'changes' ? a.action !== 'sign-in' : a.action === 'sign-in')), [items, filter]);
  const days = useMemo(() => {
    const groups = new Map();
    for (const a of shown) { const day = new Date(a.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); groups.set(day, [...(groups.get(day) || []), a]); }
    return [...groups];
  }, [shown]);
  if (error) return <ErrorBox error={error} />;
  if (!items) return <Loading />;
  return (
    <div>
      <PageHeader icon="activity" eyebrow="Admin" title="Activity log" description="Who changed what, and recent sign-ins. Kept for a year." actions={<Tabs value={filter} onChange={setFilter} options={[{ value: 'changes', label: 'Changes' }, { value: 'sign-in', label: 'Sign-ins' }, { value: 'all', label: 'All' }]} />} />
      {!days.length && <p className="py-12 text-center text-ink-3">Nothing yet.</p>}
      <div className="space-y-8">
        {days.map(([day, list]) => (
          <section key={day}>
            <h2 className="mb-3 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-ink-3">{day}</h2>
            <ol className="relative space-y-1 border-l border-line pl-6">
              {list.map(a => (
                <li key={a.id} className="relative rounded-xl px-3 py-2.5 hover:bg-surface">
                  <span className="absolute -left-[2.15rem] top-3 grid size-7 place-items-center rounded-full border border-line bg-surface text-accent"><Icon name={ICONS[a.action] || 'dot'} size={13} /></span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.88rem]">
                    <Avatar name={a.name || a.email} size={22} />
                    <b className="font-semibold">{a.name || a.email}</b>
                    <span className="text-ink-2">{a.summary.toLowerCase()}</span>
                    {a.label && <span className="font-semibold">“{a.label}”</span>}
                    {a.collection && <span className="chip !py-0.5">{a.collection}</span>}
                    <span className="ml-auto text-[0.74rem] text-ink-3">{dateTime(a.at).split(', ').pop()}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
