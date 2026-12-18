// Edits one page (/edit/:collection/:file) or one item of a list (/c/:collection/:id, or /new).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { announceChange } from '../components/Layout';
import Icon from '../components/Icon';
import SchemaForm, { defaultsFor, validate } from '../components/SchemaForm';
import { Confirm, ErrorBox, Loading, Modal, Notice, Spinner, StatusPill } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { del, get, post, put } from '../lib/api';
import { ago, fill } from '../lib/format';

const slugify = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Where something appears on the live website.
export function liveUrl(siteUrl, collection, id, data = {}) {
  const site = String(siteUrl || '').replace(/\/+$/, '');
  const anchors = { experience: '#experience', education: '#education', press: '#press', story: '#about', impact: '#about', principles: '#principles', affiliations: '#organisations', skills: '#skills', credentials: '#education', resume: 'resume/' };
  if (collection === 'projects') return `${site}/projects/${slugify(data.name || id)}/`;
  if (collection === 'journey') return `${site}/#journey-${data.year || ''}`;
  return `${site}/${anchors[collection] || anchors[id] || ''}`;
}

export default function Editor() {
  const params = useParams();
  const { collection: name, file, id } = params;
  const isNew = id === 'new';
  const { collection: findCollection, user } = useAuth();
  const collection = findCollection(name);
  const fileDef = collection?.type === 'files' ? collection.files.find(f => f.name === file) : null;
  const fields = useMemo(() => (fileDef ? fileDef.fields : collection?.fields) || [], [fileDef, collection]);
  const entryId = fileDef ? file : id;
  const toast = useToast();
  const navigate = useNavigate();

  const [state, setState] = useState({ loading: true, error: null });
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = data !== null && JSON.stringify(data) !== JSON.stringify(saved);

  const load = useCallback(async () => {
    if (!collection) return;
    setState({ loading: true, error: null });
    setErrors({});
    setConflict(false);
    if (isNew) {
      const fresh = defaultsFor(fields);
      setData(fresh); setSaved(fresh); setState({ loading: false, sha: null });
      return;
    }
    try {
      const entry = await get(`/api/collections/${name}/entries/${entryId}`);
      // Fields added to the schema later get their defaults.
      const merged = { ...defaultsFor(fields), ...entry.data };
      setData(merged); setSaved(merged);
      setState({ loading: false, sha: entry.sha, updatedAt: entry.updatedAt, updatedBy: entry.updatedBy });
    } catch (error) {
      setState({ loading: false, error });
    }
  }, [collection, name, entryId, isNew, fields]);
  useEffect(() => { load(); }, [load]);

  // Leaving with unsaved changes: ask first (in the app and when closing the tab).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const warn = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useCallback(async () => {
    const problems = validate(fields, data);
    setErrors(problems);
    if (Object.keys(problems).length) {
      toast(`Please fix ${Object.keys(problems).length === 1 ? 'one field' : `${Object.keys(problems).length} fields`} first.`, 'error');
      setTimeout(() => document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const result = await post(`/api/collections/${name}/entries`, { data });
        setSaved(data);
        toast(`${collection.labelSingular} created. It goes live with the next website update.`);
        announceChange();
        navigate(`/c/${name}/${result.id}`, { replace: true });
      } else {
        const result = await put(`/api/collections/${name}/entries/${entryId}`, { data, sha: state.sha });
        setSaved(data);
        setState(s => ({ ...s, sha: result.sha, updatedAt: new Date().toISOString(), updatedBy: user.email }));
        toast(result.unchanged ? 'Nothing had changed.' : 'Saved. The website updates automatically.');
        announceChange();
      }
    } catch (error) {
      if (error.status === 409 && !isNew) setConflict(true);
      else toast(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }, [fields, data, isNew, name, entryId, state.sha, collection, toast, navigate, user]);

  // ⌘S / Ctrl+S saves.
  useEffect(() => {
    const keys = event => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (dirty) save(); } };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [dirty, save]);

  const remove = async () => {
    try {
      await del(`/api/collections/${name}/entries/${entryId}?sha=${encodeURIComponent(state.sha)}`);
      setSaved(data);
      toast('Deleted.');
      announceChange();
      navigate(`/c/${name}`);
    } catch (error) {
      toast(error.message, 'error');
      setConfirmDelete(false);
    }
  };

  if (!collection || (collection.type === 'files' && !fileDef)) return <ErrorBox error={new Error('This section doesn’t exist.')} />;
  if (state.loading) return <Loading />;
  if (state.error) return <ErrorBox error={state.error} onRetry={load} />;

  const title = fileDef ? fileDef.label : isNew ? `New ${collection.labelSingular.toLowerCase()}` : fill(collection.summary, data) || data?.[collection.identifierField] || entryId;
  const published = data?.published !== false && data?.visible !== false;
  const hasPublished = fields.some(f => f.name === 'published' || f.name === 'visible');

  return (
    <div className="pb-28">
      <nav className="animate-rise mb-5 flex items-center gap-2 text-[0.8rem] text-ink-3" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-ink">Dashboard</Link><Icon name="chevronRight" size={13} />
        {fileDef ? <span>{fileDef.group}</span> : <Link to={`/c/${name}`} className="hover:text-ink">{collection.label}</Link>}
        <Icon name="chevronRight" size={13} /><span className="truncate text-ink-2">{fileDef ? fileDef.label : isNew ? 'New' : title}</span>
      </nav>

      <header className="animate-rise mb-7 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span className="hidden size-12 flex-none place-items-center rounded-2xl bg-accent-soft text-accent sm:grid"><Icon name={fileDef?.icon || collection.icon} size={22} /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate text-[1.7rem] font-extrabold tracking-[-0.03em] sm:text-[1.95rem]">{title}</h1>
              {hasPublished && !isNew && <StatusPill published={published} />}
            </div>
            <p className="mt-1.5 max-w-2xl text-[0.9rem] leading-relaxed text-ink-2">{fileDef?.description || collection.description}</p>
            {state.updatedAt && <p className="mt-2 flex items-center gap-1.5 text-[0.76rem] text-ink-3"><Icon name="clock" size={13} />Last saved {ago(state.updatedAt)}{state.updatedBy && state.updatedBy !== 'import' ? ` by ${state.updatedBy}` : ''}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isNew && <a className="btn btn-ghost btn-sm" href={liveUrl(user?.siteUrl, fileDef ? file : name, entryId, data)} target="_blank" rel="noreferrer"><Icon name="external" size={14} />View on site</a>}
          {!fileDef && !isNew && collection.remove && <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={14} />Delete</button>}
        </div>
      </header>

      {conflict && (
        <Notice tone="warn" className="mb-6" action={<button className="btn btn-sm btn-ghost" onClick={load}>Reload</button>}>
          Someone else saved this while you were editing. Reload to see their version (copy anything you want to keep first).
        </Notice>
      )}

      <div className="card animate-rise p-5 sm:p-7">
        <SchemaForm fields={fields} value={data} onChange={setData} errors={errors} />
      </div>

      {/* Save bar: always reachable, highlighted when there are unsaved changes. */}
      <div className={`fixed inset-x-0 bottom-0 z-30 transition-transform duration-300 lg:left-[16.5rem] ${dirty || isNew ? 'translate-y-0' : 'translate-y-full'}`}>
        <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-[var(--shadow-pop)] backdrop-blur">
            <span className="size-2 flex-none animate-pulse rounded-full bg-warn" />
            <p className="min-w-0 flex-1 truncate text-[0.86rem] font-medium">{isNew ? 'Not created yet' : 'Unsaved changes'}<span className="ml-2 hidden text-ink-3 sm:inline">· ⌘/Ctrl + S</span></p>
            {!isNew && <button className="btn btn-quiet btn-sm" onClick={() => { setData(saved); setErrors({}); }}><Icon name="undo" size={14} />Discard</button>}
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner /> : <Icon name={isNew ? 'plus' : 'save'} size={16} />}{isNew ? `Create ${collection.labelSingular.toLowerCase()}` : 'Save changes'}</button>
          </div>
        </div>
      </div>

      <Confirm open={confirmDelete} title={`Delete “${title}”?`} onCancel={() => setConfirmDelete(false)} onConfirm={remove}
        message={hasPublished ? 'It disappears from the website at the next update. To hide it but keep it, turn off Published instead.' : 'It disappears from the website at the next update.'} />
      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title="Leave without saving?"
        footer={<><button className="btn btn-ghost" onClick={() => blocker.reset?.()}>Keep editing</button><button className="btn bg-bad text-white" onClick={() => blocker.proceed?.()}>Leave and discard</button></>}>
        <p className="text-ink-2">You have changes that haven’t been saved.</p>
      </Modal>
    </div>
  );
}
