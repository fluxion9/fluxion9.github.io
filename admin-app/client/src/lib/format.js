export const num = value => Math.round(value || 0).toLocaleString();
export const pct = value => `${Math.round((value || 0) * 100)}%`;
export const dur = seconds => {
  const s = Math.round(seconds || 0);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
};
export function ago(date) {
  if (!date) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(date)) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60) || 1} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(date).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
export const dateTime = date => new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const flag = code => (/^[A-Z]{2}$/.test(code || '') ? String.fromCodePoint(...[...code].map(c => 0x1f1a5 + c.charCodeAt(0))) + ' ' : '');
export const bytes = n => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1e3))} KB`);
export const initials = text => String(text || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
// "{{name}} — {{issuer}}" with an item's values.
export const fill = (template, data) => String(template || '').replace(/\{\{\s*(?:fields\.)?([\w.]+)\s*\}\}/g, (_, key) =>
  key.split('.').reduce((v, k) => (v == null ? undefined : v[k]), data) ?? '').replace(/^[\s—–-]+|[\s—–-]+$/g, '').replace(/\s+—\s*$/, '');
// Text with *accent* words, shown plainly.
export const plain = text => String(text || '').replace(/\*/g, '');
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
