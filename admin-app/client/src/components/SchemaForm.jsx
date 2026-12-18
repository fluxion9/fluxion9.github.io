// Renders the fields defined in schema.yml as a form. The value is a plain object; every change
// calls onChange with a new object. Errors are keyed by path ("gallery.2.media").
import { useRef, useState } from 'react';
import { useAuth } from '../context/auth';
import { fill } from '../lib/format';
import { fileName, isDocument, isVideo, preview } from '../lib/media';
import Icon from './Icon';
import MediaPicker, { useUploader } from './MediaPicker';
import { AutoTextArea, Field, Spinner, Toggle } from './ui';

// ---------------------------------------------------------------- defaults & validation

export const isRequired = field => field.required !== false && !['boolean', 'object'].includes(field.widget);
export function defaultFor(field) {
  if ('default' in field) return structuredClone(field.default);
  if (field.widget === 'boolean') return false;
  if (field.widget === 'list') return [];
  if (field.widget === 'object') return defaultsFor(field.fields || []);
  if (field.widget === 'select' && field.multiple) return [];
  return '';
}
export const defaultsFor = fields => Object.fromEntries(fields.map(field => [field.name, defaultFor(field)]));
const empty = value => value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);

export function validate(fields, data, path = '') {
  const errors = {};
  for (const field of fields || []) {
    const value = data?.[field.name];
    const at = path ? `${path}.${field.name}` : field.name;
    if (isRequired(field) && empty(value)) { errors[at] = 'Fill this in.'; continue; }
    if (field.pattern && typeof value === 'string' && value.trim()) {
      const [rx, message] = Array.isArray(field.pattern) ? field.pattern : [field.pattern, 'This doesn’t look right.'];
      try { if (!new RegExp(rx).test(value.trim())) errors[at] = message; } catch { /* bad pattern in schema */ }
    }
    if (field.widget === 'list' && field.max && Array.isArray(value) && value.length > field.max) errors[at] = `At most ${field.max}.`;
    if (field.widget === 'object') Object.assign(errors, validate(field.fields, value, at));
    if (field.widget === 'list' && field.fields && Array.isArray(value)) value.forEach((item, i) => Object.assign(errors, validate(field.fields, item, `${at}.${i}`)));
  }
  return errors;
}
const errorsUnder = (errors, path) => Object.keys(errors || {}).filter(key => key === path || key.startsWith(path + '.')).length;

// ---------------------------------------------------------------- the form

export default function SchemaForm({ fields, value, onChange, errors = {}, path = '' }) {
  const set = (name, next) => onChange({ ...value, [name]: next });
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2">
      {fields.map(field => (
        <div key={field.name} className={field.half && !['list', 'object'].includes(field.widget) ? '' : 'sm:col-span-2'}>
          <FieldControl field={field} value={value?.[field.name]} onChange={next => set(field.name, next)} errors={errors} path={path ? `${path}.${field.name}` : field.name} />
        </div>
      ))}
    </div>
  );
}

function FieldControl({ field, value, onChange, errors, path }) {
  const error = errors[path];
  const common = { label: field.label, hint: field.hint, error, required: isRequired(field) ? undefined : false };
  switch (field.widget) {
    case 'boolean':
      return <Toggle label={field.label} hint={field.hint} checked={Boolean(value)} onChange={onChange} />;
    case 'text':
      return <Field {...common}>{({ id, invalid }) => <AutoTextArea id={id} aria-invalid={invalid} value={value} onChange={onChange} rows={field.name === 'description' || field.name === 'body' ? 6 : 3} />}</Field>;
    case 'number':
      return (
        <Field {...common}>{({ id, invalid }) => (
          <input id={id} type="number" className="input tnum" aria-invalid={invalid} value={value ?? ''}
            onChange={e => onChange(e.target.value === '' ? '' : field.value_type === 'int' ? parseInt(e.target.value, 10) : Number(e.target.value))} />
        )}</Field>
      );
    case 'select':
      return field.multiple ? <MultiSelect field={field} value={value} onChange={onChange} common={common} /> : (
        <Field {...common}>{({ id, invalid }) => (
          <select id={id} className="input" aria-invalid={invalid} value={value ?? ''} onChange={e => onChange(e.target.value)}>
            {!isRequired(field) && !('default' in field) && <option value="">—</option>}
            {(field.options || []).map(o => (typeof o === 'object' ? <option key={o.value} value={o.value}>{o.label}</option> : <option key={o} value={o}>{o}</option>))}
          </select>
        )}</Field>
      );
    case 'image':
    case 'file':
      return <Field {...common}>{() => <MediaField value={value} onChange={onChange} accept={field.widget === 'image' ? 'images' : field.accept || 'any'} />}</Field>;
    case 'object':
      return <ObjectField field={field} value={value || {}} onChange={onChange} errors={errors} path={path} />;
    case 'list':
      if (field.fields) return <ObjectList field={field} value={Array.isArray(value) ? value : []} onChange={onChange} errors={errors} path={path} common={common} />;
      if (field.field?.widget === 'text') return <TextList field={field} value={Array.isArray(value) ? value : []} onChange={onChange} common={common} />;
      return <TagInput field={field} value={Array.isArray(value) ? value : []} onChange={onChange} common={common} />;
    default:
      return <Field {...common}>{({ id, invalid }) => <input id={id} className="input" aria-invalid={invalid} value={value ?? ''} onChange={e => onChange(e.target.value)} />}</Field>;
  }
}

// ---------------------------------------------------------------- widgets

function MultiSelect({ field, value, onChange, common }) {
  const selected = Array.isArray(value) ? value : [];
  const toggle = v => onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);
  return (
    <Field {...common}>
      <div className="mt-2 flex flex-wrap gap-2">
        {(field.options || []).map(o => {
          const opt = typeof o === 'object' ? o : { label: o, value: o };
          const on = selected.includes(opt.value);
          return (
            <button key={opt.value} type="button" onClick={() => toggle(opt.value)} aria-pressed={on}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.82rem] font-semibold transition-colors ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line-2 bg-surface text-ink-2 hover:border-ink-3'}`}>
              {on && <Icon name="check" size={13} />}{opt.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

// Short values as chips: type and press Enter (or paste a comma-separated list).
function TagInput({ value, onChange, common }) {
  const [draft, setDraft] = useState('');
  const [drag, setDrag] = useState(null);
  const add = text => {
    const items = String(text).split(/[,\n]/).map(s => s.trim()).filter(Boolean).filter(s => !value.includes(s));
    if (items.length) onChange([...value, ...items]);
    setDraft('');
  };
  return (
    <Field {...common}>{({ id }) => (
      <div className="input flex min-h-[2.9rem] flex-wrap items-center gap-1.5 !py-2 focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]">
        {value.map((item, i) => (
          <span key={`${item}-${i}`} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
            onDragOver={e => { e.preventDefault(); if (drag === null || drag === i) return; const next = [...value]; const [moved] = next.splice(drag, 1); next.splice(i, 0, moved); setDrag(i); onChange(next); }}
            className={`inline-flex cursor-grab items-center gap-1 rounded-lg bg-surface-3 py-1 pl-2.5 pr-1 text-[0.82rem] font-medium ${drag === i ? 'opacity-50' : ''}`}>
            {item}
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="grid size-5 place-items-center rounded-md text-ink-3 hover:bg-bad/15 hover:text-bad" aria-label={`Remove ${item}`}><Icon name="close" size={12} /></button>
          </span>
        ))}
        <input id={id} value={draft} onChange={e => setDraft(e.target.value)} placeholder={value.length ? 'Add…' : 'Type and press Enter'}
          className="min-w-[8rem] flex-1 bg-transparent py-1 text-[0.9rem] outline-none placeholder:text-ink-3/70"
          onKeyDown={e => {
            if ((e.key === 'Enter' || e.key === ',') && draft.trim()) { e.preventDefault(); add(draft); }
            if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
          onPaste={e => { const text = e.clipboardData.getData('text'); if (/[,\n]/.test(text)) { e.preventDefault(); add(text); } }} />
      </div>
    )}</Field>
  );
}

function MoveButtons({ index, count, move, remove, label }) {
  return (
    <div className="flex items-center">
      <button type="button" className="btn btn-quiet btn-icon !size-8" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up"><Icon name="arrowUp" size={15} /></button>
      <button type="button" className="btn btn-quiet btn-icon !size-8" disabled={index === count - 1} onClick={() => move(index, 1)} aria-label="Move down"><Icon name="arrowDown" size={15} /></button>
      <button type="button" className="btn btn-quiet btn-icon !size-8 hover:!bg-bad/10 hover:!text-bad" onClick={() => remove(index)} aria-label={`Remove ${label}`}><Icon name="trash" size={15} /></button>
    </div>
  );
}
const moveIn = (list, index, delta) => { const next = [...list]; const [item] = next.splice(index, 1); next.splice(index + delta, 0, item); return next; };

// Paragraphs and longer bullet points: one text box each.
function TextList({ field, value, onChange, common }) {
  const noun = (field.field?.label || 'item').toLowerCase();
  return (
    <Field {...common}>
      <div className="mt-2 space-y-2.5">
        {value.map((item, i) => (
          <div key={i} className="group flex items-start gap-2">
            <span className="mt-3 w-6 flex-none text-right font-mono text-[0.7rem] text-ink-3">{String(i + 1).padStart(2, '0')}</span>
            <div className="min-w-0 flex-1"><AutoTextArea className="!mt-0" rows={2} value={item} onChange={text => onChange(value.map((v, j) => (j === i ? text : v)))} /></div>
            <div className="opacity-60 transition-opacity group-hover:opacity-100"><MoveButtons index={i} count={value.length} move={(a, d) => onChange(moveIn(value, a, d))} remove={a => onChange(value.filter((_, j) => j !== a))} label={noun} /></div>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm ml-8" onClick={() => onChange([...value, ''])}><Icon name="plus" size={14} />Add {noun}</button>
      </div>
    </Field>
  );
}

// A list of small records (links, photos, facts…): collapsible cards, drag to reorder.
function ObjectList({ field, value, onChange, errors, path, common }) {
  const [open, setOpen] = useState(() => new Set(value.length ? [] : [0]));
  const [drag, setDrag] = useState(null);
  const noun = field.label_singular || (field.label || 'item').replace(/s$/i, '').toLowerCase();
  const toggle = i => setOpen(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const summary = (item, i) => fill(field.summary, item) || Object.values(item || {}).find(v => typeof v === 'string' && v.trim() && !/^https?:|^images\//.test(v)) || `${noun[0].toUpperCase()}${noun.slice(1)} ${i + 1}`;
  const media = item => (field.fields.find(f => ['image', 'file'].includes(f.widget)) ? item?.[field.fields.find(f => ['image', 'file'].includes(f.widget)).name] : '');
  const { user } = useAuth();
  const full = field.max && value.length >= field.max;
  return (
    <fieldset className="min-w-0">
      <legend className="label flex w-full items-baseline justify-between">
        <span>{field.label}{!isRequired(field) && <span className="ml-1.5 font-normal text-ink-3">optional</span>}</span>
        <span className="font-mono text-[0.7rem] font-normal text-ink-3">{value.length}{field.max ? ` / ${field.max}` : ''}</span>
      </legend>
      {field.hint && <p className="hint !mt-0.5">{field.hint}</p>}
      {common.error && <p className="mt-1 text-[0.78rem] font-medium text-bad">{common.error}</p>}
      <ol className="mt-3 space-y-2">
        {value.map((item, i) => {
          const isOpen = open.has(i);
          const bad = errorsUnder(errors, `${path}.${i}`);
          const thumb = media(item);
          return (
            <li key={i} onDragOver={e => { e.preventDefault(); if (drag === null || drag === i) return; onChange(moveIn(value, drag, i - drag)); setDrag(i); }}
              className={`overflow-hidden rounded-xl border bg-surface transition-shadow ${bad ? 'border-bad/50' : 'border-line'} ${drag === i ? 'opacity-60 shadow-lg' : ''}`}>
              <div className="flex items-center gap-1.5 py-1.5 pl-1.5 pr-1.5">
                <span draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)} className="grid size-8 flex-none cursor-grab place-items-center rounded-md text-ink-3 hover:bg-surface-3 active:cursor-grabbing" title="Drag to reorder"><Icon name="grip" size={16} /></span>
                <button type="button" onClick={() => toggle(i)} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left" aria-expanded={isOpen}>
                  {thumb && (isDocument(thumb) ? <span className="grid size-9 flex-none place-items-center rounded-lg bg-surface-3 text-ink-3"><Icon name="file" size={16} /></span>
                    : <img src={preview(thumb, user?.siteUrl, 120)} alt="" className="size-9 flex-none rounded-lg object-cover" />)}
                  <span className="min-w-0 flex-1 truncate text-[0.88rem] font-semibold">{summary(item, i)}</span>
                  {bad > 0 && <span className="badge bg-bad/12 text-bad">{bad} to fix</span>}
                  <Icon name="chevronDown" size={16} className={`text-ink-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                <MoveButtons index={i} count={value.length} move={(a, d) => { onChange(moveIn(value, a, d)); setOpen(new Set([a + d])); }} remove={a => { onChange(value.filter((_, j) => j !== a)); setOpen(new Set()); }} label={noun} />
              </div>
              {isOpen && (
                <div className="animate-rise border-t border-line bg-surface-2/60 p-4">
                  <SchemaForm fields={field.fields} value={item || {}} onChange={next => onChange(value.map((v, j) => (j === i ? next : v)))} errors={errors} path={`${path}.${i}`} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" disabled={full} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 py-2.5 text-[0.84rem] font-semibold text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent disabled:opacity-40"
        onClick={() => { onChange([...value, defaultsFor(field.fields)]); setOpen(new Set([value.length])); }}>
        <Icon name="plus" size={15} />Add {noun}
      </button>
    </fieldset>
  );
}

function ObjectField({ field, value, onChange, errors, path }) {
  const [open, setOpen] = useState(!field.collapsed || errorsUnder(errors, path) > 0);
  const bad = errorsUnder(errors, path);
  return (
    <div className={`overflow-hidden rounded-2xl border ${bad ? 'border-bad/50' : 'border-line'} bg-surface`}>
      <button type="button" onClick={() => setOpen(o => !o)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-surface-2" aria-expanded={open}>
        <span className="flex-1">
          <span className="block text-[0.92rem] font-bold">{field.label}</span>
          {field.hint && <span className="block text-[0.78rem] text-ink-3">{field.hint}</span>}
        </span>
        {bad > 0 && <span className="badge bg-bad/12 text-bad">{bad} to fix</span>}
        <Icon name="chevronDown" size={17} className={`text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="animate-rise border-t border-line p-4 sm:p-5"><SchemaForm fields={field.fields || []} value={value} onChange={onChange} errors={errors} path={path} /></div>}
    </div>
  );
}

// A photo, video or file: preview, drop to upload, choose from the library, or remove.
export function MediaField({ value, onChange, accept = 'images' }) {
  const { user } = useAuth();
  const [picking, setPicking] = useState(false);
  const [over, setOver] = useState(false);
  const uploader = useUploader();
  const input = useRef(null);
  const busy = uploader.progress !== null;
  const drop = async file => { if (!file || !uploader.enabled) return; const url = await uploader.upload(file); if (url) onChange(url); };
  const doc = value && isDocument(value);
  return (
    <div className="mt-2">
      <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); drop(e.dataTransfer.files[0]); }}
        className={`flex items-center gap-4 rounded-2xl border p-3 transition-colors ${over ? 'border-accent bg-accent-soft' : 'border-line-2 bg-surface'}`}>
        <div className="relative grid size-20 flex-none place-items-center overflow-hidden rounded-xl bg-surface-3 text-ink-3 sm:h-20 sm:w-28">
          {busy ? <Spinner /> : value ? (doc ? <Icon name="file" size={26} /> : <img src={preview(value, user?.siteUrl, 240)} alt="" className="h-full w-full object-cover" />) : <Icon name={accept === 'any' ? 'file' : 'image'} size={24} />}
          {value && !doc && isVideo(value) && <span className="absolute grid size-7 place-items-center rounded-full bg-night/75 text-white"><Icon name="play" size={12} /></span>}
          {busy && <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-night/20"><span className="block h-full bg-accent" style={{ width: `${uploader.progress * 100}%` }} /></span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.86rem] font-semibold">{busy ? `Uploading… ${Math.round(uploader.progress * 100)}%` : value ? fileName(value) : 'Nothing chosen yet'}</p>
          <p className="truncate text-[0.74rem] text-ink-3">{value ? (/^https?:/.test(value) ? value.replace(/^https?:\/\/([^/]+).*/, '$1') : 'In the website’s repository') : uploader.enabled ? 'Drop a file here, or choose one' : 'Paste a link or a path'}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(true)} disabled={busy}><Icon name="image" size={14} />{value ? 'Replace' : 'Choose'}</button>
            {uploader.enabled && <button type="button" className="btn btn-quiet btn-sm" onClick={() => input.current?.click()} disabled={busy}><Icon name="upload" size={14} />Upload</button>}
            {value && <a className="btn btn-quiet btn-sm" href={/^https?:/.test(value) ? value : preview(value, user?.siteUrl)} target="_blank" rel="noreferrer"><Icon name="external" size={14} />Open</a>}
            {value && <button type="button" className="btn btn-quiet btn-sm hover:!text-bad" onClick={() => onChange('')}><Icon name="close" size={14} />Remove</button>}
          </div>
        </div>
        <input ref={input} type="file" hidden accept={accept === 'any' ? undefined : accept === 'media' ? 'image/*,video/*' : 'image/*'} onChange={e => { drop(e.target.files[0]); e.target.value = ''; }} />
      </div>
      {uploader.error && <p className="mt-1.5 text-[0.78rem] font-medium text-bad">{uploader.error.message}</p>}
      <MediaPicker open={picking} onClose={() => setPicking(false)} onPick={onChange} accept={accept} />
    </div>
  );
}
