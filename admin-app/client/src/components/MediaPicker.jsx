// Choose a photo, video or file: upload one, pick from the library, or paste a link.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/auth';
import { get } from '../lib/api';
import { bytes } from '../lib/format';
import { acceptAttr, isDocument, isVideo, preview, upload } from '../lib/media';
import Icon from './Icon';
import { ErrorBox, Modal, Notice, Spinner, Tabs } from './ui';

export function useUploader() {
  const { user } = useAuth();
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const run = useCallback(async file => {
    setError(null);
    setProgress(0);
    try {
      return await upload(file, user.cloudinary, setProgress);
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setProgress(null);
    }
  }, [user]);
  return { upload: run, progress, error, enabled: Boolean(user?.features?.uploads) };
}

export function DropZone({ accept = 'images', onFile, busy, progress, compact = false, multiple = false }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const files = list => { const all = [...list]; if (all.length) (multiple ? all : all.slice(0, 1)).forEach(onFile); };
  return (
    <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); files(e.dataTransfer.files); }}
      className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-colors ${compact ? 'px-4 py-6' : 'px-6 py-14'} ${over ? 'border-accent bg-accent-soft' : 'border-line-2 bg-surface-2 hover:border-ink-3'}`}>
      {busy ? (
        <div className="w-full max-w-xs">
          <p className="flex items-center justify-center gap-2 text-sm font-semibold"><Spinner />Uploading… {Math.round((progress || 0) * 100)}%</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(progress || 0) * 100}%` }} /></div>
        </div>
      ) : (
        <>
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent"><Icon name="upload" size={22} /></span>
          <p className="mt-3 text-[0.92rem] font-semibold">Drop {accept === 'any' ? 'a file' : accept === 'media' ? 'a photo or video' : 'a photo'} here</p>
          <p className="mt-0.5 text-[0.8rem] text-ink-3">or <button type="button" className="font-semibold text-accent underline-offset-2 hover:underline" onClick={() => input.current?.click()}>browse your device</button>{accept === 'media' ? ' · videos up to 100 MB' : ''}</p>
          <input ref={input} type="file" hidden accept={acceptAttr(accept)} multiple={multiple} onChange={e => { files(e.target.files); e.target.value = ''; }} />
        </>
      )}
    </div>
  );
}

export function MediaThumb({ item, selected, onClick }) {
  const { user } = useAuth();
  const doc = item.type === 'raw' || isDocument(item.url);
  return (
    <button type="button" onClick={onClick} className={`group relative overflow-hidden rounded-xl border text-left transition-all ${selected ? 'border-accent ring-2 ring-accent' : 'border-line hover:border-line-2'}`}>
      <div className="relative aspect-[4/3] bg-surface-3">
        {doc ? <span className="grid h-full place-items-center text-ink-3"><Icon name="file" size={28} /></span>
          : <img src={preview(item.url, user?.siteUrl, 360)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
        {(item.type === 'video' || isVideo(item.url)) && <span className="absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-night/75 text-white"><Icon name="play" size={12} /></span>}
        {item.usedIn?.length > 0 && <span className="absolute right-2 top-2 rounded-full bg-night/75 px-2 py-0.5 text-[0.65rem] font-semibold text-white">In use</span>}
        {selected && <span className="absolute inset-0 grid place-items-center bg-accent/25"><span className="grid size-9 place-items-center rounded-full bg-accent text-accent-ink"><Icon name="check" size={18} /></span></span>}
      </div>
      <div className="px-2.5 py-2">
        <p className="truncate text-[0.76rem] font-semibold">{item.name}{item.format ? `.${item.format}` : ''}</p>
        <p className="text-[0.68rem] text-ink-3">{[item.width && `${item.width}×${item.height}`, item.bytes && bytes(item.bytes)].filter(Boolean).join(' · ')}</p>
      </div>
    </button>
  );
}

export function useLibrary(type, q = '') {
  const [state, setState] = useState({ items: [], next: '', loading: true, error: null });
  const load = useCallback(async (cursor = '') => {
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      const data = await get(`/api/media?type=${type}&q=${encodeURIComponent(q)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      setState(s => ({ items: cursor ? [...s.items, ...data.items] : data.items, next: data.next, total: data.total, loading: false, error: null }));
    } catch (error) {
      setState(s => ({ ...s, loading: false, error }));
    }
  }, [type, q]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: () => load(), more: () => load(state.next) };
}

function Library({ accept, onPick }) {
  const [type, setType] = useState(accept === 'images' ? 'image' : 'all');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQ(query), 350); return () => clearTimeout(t); }, [query]);
  const library = useLibrary(type, q);
  const types = [
    ...(accept !== 'images' ? [{ value: 'all', label: 'All' }] : []),
    { value: 'image', label: 'Photos' },
    ...(accept !== 'images' ? [{ value: 'video', label: 'Videos' }] : []),
    ...(accept === 'any' ? [{ value: 'raw', label: 'Documents' }] : [])
  ];
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {types.length > 1 && <Tabs value={type} onChange={setType} options={types} />}
        <div className="relative ml-auto w-full sm:w-56">
          <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className="input !mt-0 !py-2 pl-9" placeholder="Search by name" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
      </div>
      <ErrorBox error={library.error} onRetry={library.reload} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {library.items.map(item => <MediaThumb key={item.id} item={item} selected={selected?.id === item.id} onClick={() => setSelected(item)} />)}
      </div>
      {library.loading && <p className="flex items-center justify-center gap-2 py-8 text-sm text-ink-3"><Spinner />Loading the library…</p>}
      {!library.loading && !library.items.length && !library.error && <p className="py-10 text-center text-sm text-ink-3">Nothing here yet.</p>}
      {library.next && !library.loading && <div className="mt-4 text-center"><button className="btn btn-ghost btn-sm" onClick={library.more}>Load more</button></div>}
      <div className="sticky bottom-0 -mx-5 -mb-5 mt-5 flex items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3">
        <p className="truncate text-[0.8rem] text-ink-3">{selected ? `${selected.name} selected` : 'Select an item'}</p>
        <button className="btn btn-primary btn-sm" disabled={!selected} onClick={() => onPick(selected.url)}>Use this</button>
      </div>
    </div>
  );
}

export default function MediaPicker({ open, onClose, onPick, accept = 'images', title }) {
  const uploader = useUploader();
  const [tab, setTab] = useState(uploader.enabled ? 'upload' : 'link');
  const [link, setLink] = useState('');
  useEffect(() => { if (open) { setLink(''); setTab(uploader.enabled ? 'upload' : 'link'); } }, [open, uploader.enabled]);
  const pick = url => { if (url) { onPick(url); onClose(); } };
  return (
    <Modal open={open} onClose={onClose} wide title={title || (accept === 'any' ? 'Choose a file' : accept === 'media' ? 'Choose a photo or video' : 'Choose a photo')}>
      <Tabs className="mb-5" value={tab} onChange={setTab} options={[
        ...(uploader.enabled ? [{ value: 'upload', label: 'Upload', icon: 'upload' }, { value: 'library', label: 'Media library', icon: 'image' }] : []),
        { value: 'link', label: 'Link or path', icon: 'link' }
      ]} />
      {tab === 'upload' && (
        <div>
          <DropZone accept={accept} busy={uploader.progress !== null} progress={uploader.progress} onFile={async file => pick(await uploader.upload(file))} />
          {uploader.error && <div className="mt-3"><ErrorBox error={uploader.error} /></div>}
          <p className="mt-3 text-[0.78rem] text-ink-3">Files go to your Cloudinary folder and are resized and optimised automatically on the website.</p>
        </div>
      )}
      {tab === 'library' && <Library accept={accept} onPick={pick} />}
      {tab === 'link' && (
        <form onSubmit={e => { e.preventDefault(); pick(link.trim()); }}>
          {!uploader.enabled && <Notice tone="warn" className="mb-4">Uploads are off on this server (Cloudinary keys are missing), but links and paths work.</Notice>}
          <label className="label" htmlFor="media-link">Link, or a path in the website’s repository</label>
          <input id="media-link" className="input" value={link} onChange={e => setLink(e.target.value)} placeholder="https://… or images/photo.jpg" autoFocus />
          <div className="mt-4 flex justify-end"><button className="btn btn-primary" disabled={!link.trim()}>Use this</button></div>
        </form>
      )}
    </Modal>
  );
}
