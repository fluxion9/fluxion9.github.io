import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { get, post } from '../lib/api';
import { ago } from '../lib/format';
import { useInstall, useOnline } from '../lib/pwa';
import { useTheme } from '../lib/theme';
import Icon, { Mark } from './Icon';
import { Avatar, Spinner } from './ui';

// Pages call this after saving, so the publish status and badges refresh.
export const announceChange = () => window.dispatchEvent(new Event('admin:changed'));

function useSections(counts) {
  const { nav, isOwner } = useAuth();
  return useMemo(() => {
    const groups = [{ group: 'Overview', items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
      { to: '/messages', label: 'Messages', icon: 'inbox', badge: counts.unread },
      ...(isOwner ? [{ to: '/analytics', label: 'Analytics', icon: 'chart' }] : []),
      { to: '/media', label: 'Media library', icon: 'image' }
    ] }];
    for (const item of nav) {
      let group = groups.find(g => g.group === item.group);
      if (!group) { group = { group: item.group, items: [] }; groups.push(group); }
      group.items.push(item);
    }
    groups.push({ group: 'Admin', items: [
      ...(isOwner ? [{ to: '/team', label: 'Team', icon: 'users' }, { to: '/activity', label: 'Activity log', icon: 'activity' }] : []),
      { to: '/account', label: 'My account', icon: 'user' }
    ] });
    return groups;
  }, [nav, isOwner, counts.unread]);
}

function InstallCard() {
  const { installed, canPrompt, iosHint, install } = useInstall();
  const [hint, setHint] = useState(false);
  if (installed || (!canPrompt && !iosHint)) return null;
  return (
    <div className="mx-3 mb-3 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-teal/15 to-transparent p-3.5">
      <p className="flex items-center gap-2 text-[0.82rem] font-semibold text-white"><Icon name="smartphone" size={16} className="text-teal" />Install the admin</p>
      <p className="mt-1 text-[0.74rem] leading-snug text-white/55">Opens in its own window, starts instantly, works on your phone.</p>
      <button onClick={() => (canPrompt ? install() : setHint(h => !h))} className="mt-2.5 w-full rounded-lg bg-teal px-3 py-1.5 text-[0.8rem] font-bold text-night transition hover:bg-[#5eead4]">Install app</button>
      {hint && <p className="mt-2 text-[0.74rem] leading-snug text-white/60">In Safari, tap Share, then “Add to Home Screen”.</p>}
    </div>
  );
}

function Sidebar({ onNavigate, counts }) {
  const { user, logout } = useAuth();
  const sections = useSections(counts);
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-night text-white">
      <div className="grid-paper pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top_left,#000,transparent_70%)]" aria-hidden="true" />
      <div className="relative flex items-center gap-3 px-5 pb-4 pt-5">
        <Mark size={38} />
        <div className="min-w-0">
          <p className="truncate font-display text-[0.98rem] font-extrabold tracking-[-0.01em]">Portfolio</p>
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.18em] text-white/40">Admin · content API</p>
        </div>
      </div>
      <nav className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4" aria-label="Admin">
        {sections.map(section => (
          <div key={section.group} className="mt-4 first:mt-1">
            <p className="px-3 pb-1.5 font-mono text-[0.6rem] uppercase tracking-[0.18em] text-white/35">{section.group}</p>
            <ul className="space-y-0.5">
              {section.items.map(item => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} onClick={onNavigate}
                    className={({ isActive }) => `group relative flex items-center gap-3 rounded-lg px-3 py-[0.45rem] text-[0.86rem] font-medium transition-colors ${isActive ? 'bg-white/[0.09] text-white' : 'text-white/60 hover:bg-white/[0.05] hover:text-white'}`}>
                    {({ isActive }) => (<>
                      {isActive && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-teal" aria-hidden="true" />}
                      <Icon name={item.icon} size={17} className={isActive ? 'text-teal' : 'text-white/45 group-hover:text-white/80'} />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge > 0 && <span className="rounded-full bg-teal px-1.5 text-[0.68rem] font-bold tabular-nums text-night">{item.badge}</span>}
                    </>)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <InstallCard />
      <div className="relative flex-none border-t border-white/10 p-3">
        <div className="flex items-center gap-2">
          <NavLink to="/account" onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 hover:bg-white/[0.05]" title="My account">
            <Avatar name={user?.name || user?.email} size={34} />
            <span className="min-w-0">
              <span className="block truncate text-[0.84rem] font-semibold">{user?.name || user?.email}</span>
              <span className="block truncate text-[0.7rem] text-white/45">{user?.role === 'owner' ? 'Owner' : 'Editor'}</span>
            </span>
          </NavLink>
          <button onClick={logout} className="grid size-9 flex-none place-items-center rounded-lg text-white/55 transition-colors hover:bg-white/10 hover:text-teal" aria-label="Sign out" title="Sign out">
            <Icon name="logout" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}

// The website's state: up to date, or waiting for the next build.
function PublishStatus({ status, reload }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  if (!status) return null;
  const pending = !status.upToDate;
  const publish = async () => {
    setBusy(true);
    try { const r = await post('/api/publish'); toast(r.status, r.partial ? 'error' : 'ok', r.partial ? 8000 : 4200); reload(); }
    catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[0.78rem] font-semibold transition-colors ${pending ? 'border-warn/30 bg-warn/10 text-warn' : 'border-ok/25 bg-ok/10 text-ok'}`} aria-expanded={open}>
        <span className={`size-2 rounded-full ${pending ? 'animate-pulse bg-warn' : 'animate-ping-soft bg-ok'}`} />
        <span className="hidden sm:inline">{pending ? 'Website updating' : 'Website up to date'}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="animate-pop absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-4 text-[0.85rem] shadow-[var(--shadow-pop)]">
          <p className="font-display text-[0.98rem] font-bold">{pending ? 'Your latest changes are on their way' : 'The website shows your latest changes'}</p>
          <p className="mt-1.5 leading-relaxed text-ink-2">
            {pending
              ? status.canPublish ? `It updates by itself within about ${status.checkMinutes} minutes, or publish now to rebuild it straight away.` : `The website checks for changes every ${status.checkMinutes} minutes and rebuilds itself — no need to do anything.`
              : 'Everything you saved is live.'}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-3 text-[0.78rem]">
            <div><dt className="text-ink-3">Last saved</dt><dd className="font-semibold">{status.updatedAt ? ago(status.updatedAt) : '—'}</dd></div>
            <div><dt className="text-ink-3">Website built</dt><dd className="font-semibold">{status.live?.builtAt ? ago(status.live.builtAt) : 'unknown'}</dd></div>
            <div><dt className="text-ink-3">Content version</dt><dd className="font-mono font-semibold">#{status.revision}</dd></div>
            <div><dt className="text-ink-3">Live version</dt><dd className="font-mono font-semibold">{status.live && status.live.revision >= 0 ? `#${status.live.revision}` : '—'}</dd></div>
          </dl>
          {status.lastPublish?.problem && (
            <p className="mt-3 flex gap-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-[0.78rem] leading-snug"><Icon name="alert" size={15} className="mt-0.5 text-warn" /><span>Last publish: {status.lastPublish.problem}.</span></p>
          )}
          {status.canPublish && (
            <p className="mt-3 text-[0.74rem] text-ink-3">Publish now rebuilds {[status.githubDispatch && 'GitHub Pages', status.deployHook && 'the Render copy'].filter(Boolean).join(' and ')}.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {status.canPublish
              ? <button className="btn btn-primary btn-sm" onClick={publish} disabled={busy}>{busy ? <Spinner /> : <Icon name="rocket" size={15} />}Publish now</button>
              : pending && <a className="btn btn-primary btn-sm" href={status.workflowUrl} target="_blank" rel="noreferrer"><Icon name="rocket" size={15} />Rebuild now on GitHub</a>}
            <button className="btn btn-ghost btn-sm" onClick={() => reload(true)}><Icon name="refresh" size={14} />Check again</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ⌘K / Ctrl+K: jump anywhere.
function CommandPalette({ open, onClose }) {
  const { nav, user, isOwner } = useAuth();
  const { toggle } = useTheme();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const commands = useMemo(() => [
    { label: 'Dashboard', icon: 'dashboard', to: '/', group: 'Go to' },
    { label: 'Messages', icon: 'inbox', to: '/messages', group: 'Go to' },
    ...(isOwner ? [{ label: 'Analytics', icon: 'chart', to: '/analytics', group: 'Go to' }] : []),
    { label: 'Media library', icon: 'image', to: '/media', group: 'Go to' },
    ...nav.map(item => ({ label: item.label, icon: item.icon, to: item.to, group: item.group, hint: item.description })),
    { label: 'New project', icon: 'plus', to: '/c/projects/new', group: 'Create' },
    { label: 'New journey chapter', icon: 'plus', to: '/c/journey/new', group: 'Create' },
    { label: 'New job', icon: 'plus', to: '/c/experience/new', group: 'Create' },
    { label: 'Switch light / dark theme', icon: 'moon', run: toggle, group: 'Actions' },
    { label: 'Open the website', icon: 'external', href: user?.siteUrl, group: 'Actions' },
    { label: 'My account', icon: 'user', to: '/account', group: 'Actions' }
  ], [nav, isOwner, toggle, user]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter(c => `${c.label} ${c.group} ${c.hint || ''}`.toLowerCase().includes(q)) : commands;
  }, [commands, query]);
  useEffect(() => { if (open) { setQuery(''); setIndex(0); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);
  useEffect(() => setIndex(0), [query]);
  if (!open) return null;
  const run = command => {
    onClose();
    if (command.run) command.run();
    else if (command.href) window.open(command.href, '_blank', 'noopener');
    else navigate(command.to);
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-night/55 px-3 pt-[12vh] backdrop-blur-[3px]" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="animate-pop w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-pop)]" role="dialog" aria-label="Command palette">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" size={18} className="text-ink-3" />
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Jump to a page or action…"
            className="h-14 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-ink-3"
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(results.length - 1, i + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
              if (e.key === 'Enter' && results[index]) run(results[index]);
              if (e.key === 'Escape') onClose();
            }} />
          <kbd className="rounded-md border border-line-2 px-1.5 font-mono text-[0.68rem] text-ink-3">esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-3">Nothing matches “{query}”.</li>}
          {results.map((command, i) => (
            <li key={`${command.group}-${command.label}`}>
              <button onMouseEnter={() => setIndex(i)} onClick={() => run(command)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${i === index ? 'bg-accent-soft' : ''}`}>
                <span className={`grid size-8 flex-none place-items-center rounded-lg ${i === index ? 'bg-accent text-accent-ink' : 'bg-surface-3 text-ink-2'}`}><Icon name={command.icon} size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9rem] font-semibold">{command.label}</span>
                  {command.hint && <span className="block truncate text-[0.75rem] text-ink-3">{command.hint}</span>}
                </span>
                <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-3">{command.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ThemeToggle({ className = '' }) {
  const { resolved, toggle } = useTheme();
  const label = resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  return <button type="button" onClick={toggle} className={`btn btn-quiet btn-icon ${className}`} aria-label={label} title={label}><Icon name={resolved === 'dark' ? 'sun' : 'moon'} size={18} /></button>;
}

export default function Layout() {
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [status, setStatus] = useState(null);
  const [counts, setCounts] = useState({ unread: 0 });
  const location = useLocation();
  const online = useOnline();
  const reload = useCallback((fresh = false) => {
    get(`/api/publish${fresh === true ? '?fresh=1' : ''}`).then(setStatus).catch(() => {});
    get('/api/messages?status=new&limit=1').then(d => setCounts({ unread: d.counts?.new || 0 })).catch(() => {});
  }, []);
  useEffect(() => { setMenu(false); }, [location.pathname]);
  useEffect(() => { reload(); }, [location.pathname, reload]);
  useEffect(() => {
    const timer = setInterval(reload, 60_000);
    window.addEventListener('admin:changed', reload);
    const keys = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette(p => !p); }
    };
    window.addEventListener('keydown', keys);
    return () => { clearInterval(timer); window.removeEventListener('admin:changed', reload); window.removeEventListener('keydown', keys); };
  }, [reload]);
  const mac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh lg:block"><Sidebar counts={counts} /></aside>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-night/60 backdrop-blur-[2px]" onClick={() => setMenu(false)} aria-label="Close menu" />
          <div className="animate-slide-in relative h-dvh w-72 max-w-[85vw]"><Sidebar counts={counts} onNavigate={() => setMenu(false)} /></div>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-line bg-bg/80 px-3 backdrop-blur-xl sm:gap-3 sm:px-6 lg:px-10">
          <button className="btn btn-quiet btn-icon lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu"><Icon name="menu" size={20} /></button>
          <button onClick={() => setPalette(true)} className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 text-left text-[0.86rem] text-ink-3 transition-colors hover:border-line-2 sm:max-w-sm">
            <Icon name="search" size={16} /><span className="flex-1 truncate">Search or jump to…</span>
            <kbd className="hidden rounded-md border border-line-2 bg-surface-2 px-1.5 font-mono text-[0.66rem] sm:inline">{mac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <PublishStatus status={status} reload={reload} />
            <ThemeToggle />
            <a href={user?.siteUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm hidden md:inline-flex"><Icon name="external" size={14} />View site</a>
          </div>
        </header>
        {!online && <div className="bg-warn px-4 py-2 text-center text-sm font-semibold text-night" role="status">You’re offline. Changes can’t be saved until the connection is back.</div>}
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-10"><Outlet /></main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
