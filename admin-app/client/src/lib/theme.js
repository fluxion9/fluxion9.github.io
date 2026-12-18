import { useEffect, useState } from 'react';

// Light / dark / system, per browser.
const KEY = 'admin-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
export const themePref = () => { try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; } };
const resolve = pref => (pref === 'dark' || (pref === 'system' && media.matches) ? 'dark' : 'light');

export function setTheme(pref) {
  try { pref === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, pref); } catch { /* private mode */ }
  const root = document.documentElement;
  root.classList.add('theme-transition');
  root.dataset.theme = resolve(pref);
  setTimeout(() => root.classList.remove('theme-transition'), 350);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0b0d10');
  listeners.forEach(fn => fn());
}
media.addEventListener?.('change', () => { if (themePref() === 'system') setTheme('system'); });

export function useTheme() {
  const [, rerender] = useState(0);
  useEffect(() => { const fn = () => rerender(n => n + 1); listeners.add(fn); return () => listeners.delete(fn); }, []);
  const pref = themePref();
  const resolved = resolve(pref);
  return { pref, resolved, set: setTheme, toggle: () => setTheme(resolved === 'dark' ? 'light' : 'dark') };
}
