import { useEffect, useState } from 'react';
import Icon from '../components/Icon';
import { DropZone, MediaThumb, useLibrary, useUploader } from '../components/MediaPicker';
import { Confirm, Empty, ErrorBox, Modal, PageHeader, Spinner, Tabs } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { del } from '../lib/api';
import { bytes, dateTime } from '../lib/format';
import { isVideo } from '../lib/media';

export default function Media() {
  const { user, isOwner } = useAuth();
  const toast = useToast();
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [queue, setQueue] = useState(0);
  useEffect(() => { const t = setTimeout(() => setQ(query), 350); return () => clearTimeout(t); }, [query]);
  const uploader = useUploader();
  const library = useLibrary(type, q);

  if (!user?.features?.uploads) {
    return (<div><PageHeader icon="image" title="Media library" /><Empty icon="cloud" title="Uploads aren’t set up">Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to the server’s environment to upload and manage photos, videos and files here.</Empty></div>);
  }
  const onFile = async file => {
    setQueue(n => n + 1);
    const url = await uploader.upload(file);
    setQueue(n => n - 1);
    if (url) { toast(`${file.name} uploaded.`); library.reload(); }
  };
  const remove = async force => {
    try {
      await del(`/api/media?id=${encodeURIComponent(selected.id)}&type=${selected.type}${force ? '&force=1' : ''}`);
      toast('Deleted from the library.');
      setSelected(null); setConfirm(false); library.reload();
    } catch (e) { toast(e.message, 'error'); setConfirm(false); }
  };

  return (
    <div>
      <PageHeader icon="image" eyebrow="Library" title="Media library" description={`Photos, videos and documents in your Cloudinary folder “${user.cloudinary.folder}”. Pick them anywhere you see a photo field.`} />
      <DropZone accept="any" multiple compact busy={queue > 0} progress={uploader.progress} onFile={onFile} />
      {uploader.error && <div className="mt-3"><ErrorBox error={uploader.error} /></div>}

      <div className="my-6 flex flex-wrap items-center gap-3">
        <Tabs value={type} onChange={setType} options={[{ value: 'all', label: 'All' }, { value: 'image', label: 'Photos', icon: 'image' }, { value: 'video', label: 'Videos', icon: 'video' }, { value: 'raw', label: 'Documents', icon: 'file' }]} />
        <div className="relative ml-auto w-full sm:w-64">
          <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className="input !mt-0 pl-9" placeholder="Search by name" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
      </div>
      <ErrorBox error={library.error} onRetry={library.reload} />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {library.items.map(item => <MediaThumb key={item.id} item={item} onClick={() => setSelected(item)} />)}
      </div>
      {library.loading && <p className="flex items-center justify-center gap-2 py-10 text-ink-3"><Spinner />Loading…</p>}
      {!library.loading && !library.items.length && !library.error && <p className="py-14 text-center text-ink-3">Nothing here yet — drop files above to upload.</p>}
      {library.next && !library.loading && <div className="mt-6 text-center"><button className="btn btn-ghost" onClick={library.more}>Load more</button></div>}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} wide title={selected ? `${selected.name}${selected.format ? `.${selected.format}` : ''}` : ''}>
        {selected && (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="grid min-h-60 place-items-center overflow-hidden rounded-2xl bg-surface-3">
              {selected.type === 'raw' ? <Icon name="file" size={48} className="text-ink-3" />
                : selected.type === 'video' || isVideo(selected.url) ? <video src={selected.url} controls className="max-h-[60vh] w-full" />
                  : <img src={selected.url.replace('/upload/', '/upload/c_limit,w_1400,f_auto,q_auto/')} alt="" className="max-h-[60vh] w-full object-contain" />}
            </div>
            <div className="space-y-4 text-[0.86rem]">
              <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-2 p-4">
                <div><dt className="text-ink-3">Type</dt><dd className="font-semibold capitalize">{selected.type === 'raw' ? 'Document' : selected.type}</dd></div>
                <div><dt className="text-ink-3">Size</dt><dd className="font-semibold">{bytes(selected.bytes)}</dd></div>
                {selected.width && <div><dt className="text-ink-3">Dimensions</dt><dd className="font-semibold">{selected.width} × {selected.height}</dd></div>}
                <div><dt className="text-ink-3">Uploaded</dt><dd className="font-semibold">{dateTime(selected.createdAt)}</dd></div>
              </dl>
              <div>
                <p className="label">Used in</p>
                {selected.usedIn?.length ? <ul className="mt-2 flex flex-wrap gap-1.5">{selected.usedIn.map(u => <li key={u} className="chip">{u}</li>)}</ul> : <p className="mt-1 text-ink-3">Not used on the website.</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-ghost btn-sm" onClick={async () => { await navigator.clipboard.writeText(selected.url); toast('Link copied.'); }}><Icon name="copy" size={14} />Copy link</button>
                <a className="btn btn-ghost btn-sm" href={selected.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} />Open</a>
                {isOwner && <button className="btn btn-danger btn-sm" onClick={() => setConfirm(true)}><Icon name="trash" size={14} />Delete</button>}
              </div>
            </div>
          </div>
        )}
      </Modal>
      <Confirm open={confirm} title="Delete from Cloudinary?"
        message={selected?.usedIn?.length ? `It’s still used in ${selected.usedIn.join(', ')} — those places will show a broken image. Delete anyway?` : 'It will be removed from your Cloudinary folder for good.'}
        onCancel={() => setConfirm(false)} onConfirm={() => remove(Boolean(selected?.usedIn?.length))} />
    </div>
  );
}
