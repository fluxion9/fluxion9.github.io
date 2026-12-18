// Installable app: registers the service worker and exposes the browser's install prompt.
import { useEffect, useState } from 'react';

let deferredPrompt = null;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredPrompt = event; notify(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; notify(); });
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Service worker:', error.message)));
}

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function useInstall() {
  const [, rerender] = useState(0);
  useEffect(() => { const fn = () => rerender(n => n + 1); listeners.add(fn); return () => listeners.delete(fn); }, []);
  return {
    installed: standalone(),
    canPrompt: Boolean(deferredPrompt),
    iosHint: isIos() && !standalone(),
    async install() {
      if (!deferredPrompt) return false;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null; notify();
      return outcome === 'accepted';
    }
  };
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}
