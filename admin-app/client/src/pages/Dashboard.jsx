import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Delta, Sparkline, TrendChart } from '../components/charts';
import Icon from '../components/Icon';
import { Avatar, Card, ErrorBox, Loading } from '../components/ui';
import { useAuth } from '../context/auth';
import { get } from '../lib/api';
import { ago, greeting, num, pct } from '../lib/format';
import { preview } from '../lib/media';

function Kpi({ label, value, current, previous, icon, spark, to, lowerIsBetter, points }) {
  const body = (
    <div className="card group h-full p-5 transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)]">
      <div className="flex items-center justify-between">
        <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent"><Icon name={icon} size={17} /></span>
        {current !== undefined && <Delta current={current} previous={previous} lowerIsBetter={lowerIsBetter} points={points} />}
      </div>
      <p className="mt-4 font-display text-[2rem] font-extrabold leading-none tracking-[-0.04em] tnum">{value}</p>
      <p className="mt-1.5 text-[0.82rem] text-ink-3">{label}</p>
      {spark && <Sparkline values={spark} className="mt-3" />}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

export default function Dashboard() {
  const { user, isOwner } = useAuth();
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    get('/api/overview').then(setOverview).catch(setError);
    if (isOwner) get('/api/analytics?range=30d').then(setAnalytics).catch(() => {});
  }, [isOwner]);
  if (error) return <ErrorBox error={error} />;
  if (!overview) return <Loading />;

  const first = (user?.name || overview.profile.name || '').split(' ')[0];
  const S = analytics?.summary; const P = analytics?.previous;
  const counts = overview.messages.counts;
  const quick = [
    { to: '/c/projects/new', icon: 'plus', label: 'Add a project' },
    { to: '/c/journey/new', icon: 'timeline', label: 'Add a journey chapter' },
    { to: '/edit/about/story', icon: 'book', label: 'Edit my story' },
    { to: '/edit/profile/profile', icon: 'user', label: 'Update profile' }
  ];

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <section className="animate-rise relative overflow-hidden rounded-3xl bg-night p-6 text-white sm:p-8">
        <div className="grid-paper pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_80%_20%,#000,transparent_70%)]" />
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-teal/25 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            {overview.profile.photo ? <img src={preview(overview.profile.photo, user?.siteUrl, 160)} alt="" className="size-16 rounded-2xl object-cover ring-2 ring-white/15 grayscale" /> : <Avatar name={overview.profile.name} size={64} />}
            <div>
              <p className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-teal">{greeting()}</p>
              <h1 className="mt-1 font-display text-[1.8rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[2.1rem]">Hi {first || 'there'} 👋</h1>
              <p className="mt-1 text-[0.9rem] text-white/60">{counts.new ? `You have ${counts.new} new message${counts.new === 1 ? '' : 's'}.` : 'Your website is in good shape.'}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {counts.new > 0 && <Link to="/messages" className="btn bg-teal text-night hover:bg-[#5eead4]"><Icon name="inbox" size={16} />Read messages</Link>}
            <a href={user?.siteUrl} target="_blank" rel="noreferrer" className="btn border border-white/15 text-white hover:border-white/40"><Icon name="external" size={15} />Open website</a>
          </div>
        </div>
      </section>

      {/* Numbers */}
      {isOwner && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi to="/analytics" icon="users" label="Visitors · 30 days" value={S ? num(S.visitors) : '—'} current={S?.visitors} previous={P?.visitors} spark={analytics?.series.map(s => s.visitors)} />
          <Kpi to="/analytics" icon="eye" label="Page views" value={S ? num(S.pageviews) : '—'} current={S?.pageviews} previous={P?.pageviews} spark={analytics?.series.map(s => s.pageviews)} />
          <Kpi to="/analytics" icon="download" label="Résumé & CV downloads" value={S ? num(S.downloads) : '—'} current={S?.downloads} previous={P?.downloads} />
          <Kpi to="/messages" icon="mail" label="Visits that got in touch" value={S ? pct(S.conversionRate) : '—'} current={S?.conversionRate} previous={P?.conversionRate} points />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {isOwner && analytics && (
            <Card title="Traffic" description="Last 30 days" icon="chart" actions={<Link to="/analytics" className="btn btn-quiet btn-sm">Full analytics<Icon name="arrowRight" size={14} /></Link>}>
              {analytics.live?.visitors > 0 && <p className="mb-3 flex items-center gap-2 text-[0.84rem] font-semibold text-ok"><span className="size-2 animate-ping-soft rounded-full bg-ok" />{analytics.live.visitors} on the site right now</p>}
              <TrendChart series={analytics.series} unit={analytics.unit} height={220} />
            </Card>
          )}
          <Card title="Your content" description="Everything on the website" icon="layers">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {overview.collections.map(c => (
                <Link key={c.name} to={`/c/${c.name}`} className="group rounded-xl border border-line bg-surface-2 p-4 transition-colors hover:border-accent">
                  <div className="flex items-center justify-between">
                    <Icon name={c.icon} size={18} className="text-accent" />
                    <Icon name="arrowRight" size={14} className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="mt-3 font-display text-[1.6rem] font-extrabold leading-none tnum">{c.published}</p>
                  <p className="mt-1 text-[0.8rem] text-ink-2">{c.label}</p>
                  {c.total > c.published && <p className="text-[0.72rem] text-ink-3">+{c.total - c.published} hidden</p>}
                </Link>
              ))}
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Quick actions" icon="sparkle">
            <div className="grid gap-2">
              {quick.map(q => (
                <Link key={q.to} to={q.to} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-[0.88rem] font-semibold transition-colors hover:border-accent hover:bg-accent-soft">
                  <span className="grid size-8 place-items-center rounded-lg bg-surface-3 text-ink-2"><Icon name={q.icon} size={15} /></span>{q.label}
                  <Icon name="chevronRight" size={15} className="ml-auto text-ink-3" />
                </Link>
              ))}
            </div>
          </Card>
          <Card title="Latest messages" icon="inbox" padded={false} actions={<Link to="/messages" className="btn btn-quiet btn-sm">Inbox</Link>}>
            {overview.messages.recent.length ? (
              <ul className="divide-y divide-line">
                {overview.messages.recent.map(m => (
                  <li key={m.id}>
                    <Link to={`/messages/${m.id}`} className="flex items-start gap-3 px-5 py-3 hover:bg-surface-2">
                      <Avatar name={m.name} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className={`truncate text-[0.86rem] ${m.status === 'new' ? 'font-bold' : 'font-medium'}`}>{m.name}</span>
                          {m.status === 'new' && <span className="size-2 flex-none rounded-full bg-accent" />}
                          <span className="ml-auto flex-none text-[0.72rem] text-ink-3">{ago(m.at)}</span>
                        </span>
                        <span className="block truncate text-[0.78rem] text-ink-3">{m.reason ? `${m.reason} · ` : ''}{m.message}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-8 text-center text-[0.86rem] text-ink-3">No messages yet. They’ll appear here when someone uses your contact form.</p>}
          </Card>
          {isOwner && overview.activity.length > 0 && (
            <Card title="Recent activity" icon="activity" padded={false} actions={<Link to="/activity" className="btn btn-quiet btn-sm">All</Link>}>
              <ul className="divide-y divide-line">
                {overview.activity.map(a => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-[0.82rem]">
                    <Avatar name={a.name || a.email} size={26} />
                    <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{a.name || a.email.split('@')[0]}</b> <span className="text-ink-2">{a.summary.toLowerCase()}{a.label ? ` “${a.label}”` : ''}</span></span>
                    <span className="flex-none text-[0.72rem] text-ink-3">{ago(a.at)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
