// A list of items (projects, jobs, journey chapters…): search, show/hide, drag to reorder.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { announceChange } from '../components/Layout';
import Icon from '../components/Icon';
import { Empty, ErrorBox, Loading, PageHeader, Spinner, StatusPill, Tabs, Toggle } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { get, post, put } from '../lib/api';
import { ago } from '../lib/format';
import { preview } from '../lib/media';
import { liveUrl } from './Editor';

const imageOf = data => data?.image || data?.gallery?.find(g => g.media && !/\/video\//.test(g.media))?.media || data?.photos?.[0]?.media || '';

export default function CollectionList() {
  const { collection: name } = useParams();
  const { collection: find, user } = useAuth();
  const collection = find(name);
  const toast = useToast();
  const [state, setState] = useState({ loading: true, entries: [], error: null });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [reordering, setReordering] = useState(null);
  const [drag, setDrag] = useState(null);
  const [busy, setBusy] = useState('');

  const sortKey = collection?.sortableFields?.[0];
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      const { entries } = await get(`/api/collections/${name}`);
      setState({ loading: false, entries, error: null });
    } catch (error) { setState({ loading: false, entries: [], error }); }
  }, [name]);
  useEffect(() => { load(); setReordering(null); setQuery(''); setFilter('all'); }, [load]);

  const sorted = useMemo(() => {
    const list = [...state.entries];
    const order = collection?.orderField;
    if (order) return list.sort((a, b) => (a.data[order] ?? 999) - (b.data[order] ?? 999) || a.label.localeCompare(b.label));
    if (sortKey === 'year' || sortKey === 'date') return list.sort((a, b) => String(a.data[sortKey] || '').localeCompare(String(b.data[sortKey] || '')));
    if (sortKey === 'start') return list.sort((a, b) => Number(Boolean(b.data.current)) - Number(Boolean(a.data.current)) || String(b.data.start || '').localeCompare(String(a.data.start || '')));
    return list.sort((a, b) => a.label.localeCompare(b.label));
  }, [state.entries, collection, sortKey]);
  const visible = useMemo(() => sorted.filter(entry => {
    if (filter === 'live' && entry.data.published === false) return false;
    if (filter === 'hidden' && entry.data.published !== false) return false;
    const q = query.trim().toLowerCase();
    return !q || JSON.stringify(entry.data).toLowerCase().includes(q);
  }), [sorted, filter, query]);

  if (!collection) return <ErrorBox error={new Error('This section doesn’t exist.')} />;
  const hasPublished = collection.fields.some(f => f.name === 'published');
  const grid = name === 'projects';
  const hidden = state.entries.filter(e => e.data.published === false).length;

  const togglePublished = async entry => {
    setBusy(entry.id);
    try {
      const data = { ...entry.data, published: entry.data.published === false };
      const result = await put(`/api/collections/${name}/entries/${entry.id}`, { data, sha: entry.sha });
      setState(s => ({ ...s, entries: s.entries.map(e => (e.id === entry.id ? { ...e, data, sha: result.sha } : e)) }));
      toast(data.published ? `“${entry.label}” is visible again.` : `“${entry.label}” is hidden.`);
      announceChange();
    } catch (error) { toast(error.message, 'error'); load(); }
    finally { setBusy(''); }
  };

  const saveOrder = async () => {
    setBusy('order');
    try {
      await post(`/api/collections/${name}/reorder`, { items: reordering.map(e => ({ id: e.id, sha: e.sha })) });
      setReordering(null);
      toast('New order saved.');
      announceChange();
      load();
    } catch (error) { toast(error.message, 'error'); }
    finally { setBusy(''); }
  };
  const list = reordering || visible;

  return (
    <div>
      <PageHeader icon={collection.icon} eyebrow={collection.group} title={collection.label} description={collection.description}
        actions={reordering ? (
          <>
            <button className="btn btn-ghost" onClick={() => setReordering(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveOrder} disabled={busy === 'order'}>{busy === 'order' ? <Spinner /> : <Icon name="check" size={16} />}Save order</button>
          </>
        ) : (
          <>
            {collection.orderField && sorted.length > 1 && <button className="btn btn-ghost" onClick={() => { setReordering(sorted); setQuery(''); setFilter('all'); }}><Icon name="grip" size={16} />Reorder</button>}
            {collection.create && <Link className="btn btn-primary" to={`/c/${name}/new`}><Icon name="plus" size={16} />New {collection.labelSingular.toLowerCase()}</Link>}
          </>
        )} />

      {!reordering && state.entries.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="input !mt-0 pl-9" placeholder={`Search ${collection.label.toLowerCase()}`} value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          {hasPublished && <Tabs value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All', count: state.entries.length }, { value: 'live', label: 'Live', count: state.entries.length - hidden }, { value: 'hidden', label: 'Hidden', count: hidden }]} />}
        </div>
      )}
      {reordering && <p className="mb-4 flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-3 text-[0.86rem]"><Icon name="info" size={16} className="text-accent" />Drag items (or use the arrows) into the order they should appear on the website, then save.</p>}

      {state.loading ? <Loading /> : state.error ? <ErrorBox error={state.error} onRetry={load} /> : !state.entries.length ? (
        <Empty icon={collection.icon} title={`No ${collection.label.toLowerCase()} yet`} action={collection.create && <Link className="btn btn-primary" to={`/c/${name}/new`}><Icon name="plus" size={16} />Add the first one</Link>}>
          {collection.description}
        </Empty>
      ) : !list.length ? <p className="py-12 text-center text-ink-3">Nothing matches.</p> : grid && !reordering ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((entry, i) => {
            const image = imageOf(entry.data);
            const off = entry.data.published === false;
            return (
              <article key={entry.id} className={`card group relative flex flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)] ${off ? 'opacity-70' : ''}`} style={{ animation: `rise .35s ${i * 25}ms both` }}>
                <Link to={`/c/${name}/${entry.id}`} className="relative block aspect-[16/9] overflow-hidden bg-surface-3">
                  {image ? <img src={preview(image, user?.siteUrl, 640)} alt="" loading="lazy" className={`h-full w-full transition-transform duration-700 group-hover:scale-105 ${entry.data.image_style === 'logo' ? 'bg-white object-contain p-8' : 'object-cover'}`} />
                    : <span className="grid h-full place-items-center text-ink-3"><Icon name="layers" size={28} /></span>}
                  <span className="absolute left-3 top-3 flex gap-1.5">
                    <StatusPill published={!off} />
                    {entry.data.featured && <span className="badge bg-night/80 text-white"><Icon name="star" size={11} fill="currentColor" />Featured</span>}
                  </span>
                </Link>
                <div className="flex flex-1 flex-col p-4">
                  <p className="font-mono text-[0.66rem] uppercase tracking-[0.12em] text-accent">{[...(entry.data.categories || [])].join(' · ') || '—'}{entry.data.year ? ` · ${entry.data.year}` : ''}</p>
                  <Link to={`/c/${name}/${entry.id}`} className="mt-1 font-display text-[1.05rem] font-bold leading-snug hover:text-accent">{entry.label}</Link>
                  <p className="mt-1 line-clamp-2 text-[0.82rem] text-ink-3">{entry.data.summary}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <Toggle compact checked={!off} onChange={() => togglePublished(entry)} label={busy === entry.id ? 'Saving…' : off ? 'Hidden' : 'Visible'} />
                    <a className="btn btn-quiet btn-icon !size-8" href={liveUrl(user?.siteUrl, name, entry.id, entry.data)} target="_blank" rel="noreferrer" title="View on site" aria-label="View on site"><Icon name="external" size={15} /></a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <ol className="card divide-y divide-line overflow-hidden">
          {list.map((entry, i) => {
            const image = imageOf(entry.data);
            const off = entry.data.published === false;
            const move = delta => setReordering(r => { const next = [...r]; const [item] = next.splice(i, 1); next.splice(i + delta, 0, item); return next; });
            return (
              <li key={entry.id} draggable={Boolean(reordering)} onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
                onDragOver={e => { if (!reordering || drag === null || drag === i) return; e.preventDefault(); setReordering(r => { const next = [...r]; const [item] = next.splice(drag, 1); next.splice(i, 0, item); return next; }); setDrag(i); }}
                className={`flex items-center gap-3 px-4 py-3 transition-colors ${reordering ? 'cursor-grab bg-surface active:cursor-grabbing' : 'hover:bg-surface-2'} ${drag === i ? 'opacity-50' : ''}`}>
                {reordering && <span className="w-6 text-center font-mono text-[0.74rem] text-ink-3">{i + 1}</span>}
                {reordering && <Icon name="grip" size={16} className="text-ink-3" />}
                {image ? <img src={preview(image, user?.siteUrl, 120)} alt="" className="size-11 flex-none rounded-xl object-cover" />
                  : <span className="grid size-11 flex-none place-items-center rounded-xl bg-accent-soft text-accent"><Icon name={collection.icon} size={18} /></span>}
                <Link to={reordering ? '#' : `/c/${name}/${entry.id}`} onClick={e => reordering && e.preventDefault()} className="min-w-0 flex-1">
                  <span className={`block truncate text-[0.92rem] font-semibold ${off ? 'text-ink-3' : ''}`}>{entry.label}</span>
                  <span className="block truncate text-[0.76rem] text-ink-3">{entry.updatedAt ? `Saved ${ago(entry.updatedAt)}${entry.updatedBy && entry.updatedBy !== 'import' ? ` by ${entry.updatedBy}` : ''}` : entry.id}</span>
                </Link>
                {reordering ? (
                  <div className="flex">
                    <button className="btn btn-quiet btn-icon !size-8" disabled={i === 0} onClick={() => move(-1)} aria-label="Move up"><Icon name="arrowUp" size={15} /></button>
                    <button className="btn btn-quiet btn-icon !size-8" disabled={i === list.length - 1} onClick={() => move(1)} aria-label="Move down"><Icon name="arrowDown" size={15} /></button>
                  </div>
                ) : (
                  <>
                    {hasPublished && <span className="hidden sm:block"><Toggle compact checked={!off} onChange={() => togglePublished(entry)} label={busy === entry.id ? 'Saving…' : ''} /></span>}
                    {hasPublished && <span className="sm:hidden"><StatusPill published={!off} /></span>}
                    <Link to={`/c/${name}/${entry.id}`} className="btn btn-quiet btn-icon" aria-label={`Edit ${entry.label}`}><Icon name="chevronRight" size={17} /></Link>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
