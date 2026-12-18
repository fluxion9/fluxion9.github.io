// Website analytics (owners): anonymous visits sent by the website to /e.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bars, Columns, Delta, TrendChart } from '../components/charts';
import Icon from '../components/Icon';
import { Card, ErrorBox, Loading, Notice, PageHeader, Spinner, Tabs } from '../components/ui';
import { useAuth } from '../context/auth';
import { useToast } from '../context/toast';
import { get, post, put } from '../lib/api';
import { ago, dur, flag, num, pct } from '../lib/format';

const RANGES = [{ value: 'today', label: 'Today' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }, { value: '90d', label: '90 days' }, { value: '12m', label: '12 months' }];
const PAGE_LABELS = { home: 'Portfolio (home)', project: 'Project pages', resume: 'Online résumé', cv: 'Online CV', other: 'Other', '404': 'Not found' };
const ACTIONS = [
  ['download', 'Résumé & CV downloads', 'download'], ['enquiry', 'Messages sent', 'send'], ['email', 'Email taps', 'mail'], ['call', 'Phone & WhatsApp', 'smartphone'],
  ['social', 'Social profiles opened', 'users'], ['project_click', 'Project link clicks', 'external'], ['media_open', 'Galleries opened', 'image'], ['timeline_select', 'Journey years opened', 'timeline']
];
const shortTitle = title => String(title || '').split(/ — | \| /)[0].trim();

function Table({ columns, rows, empty = 'No data yet.' }) {
  if (!rows?.length) return <p className="py-3 text-[0.84rem] text-ink-3">{empty}</p>;
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[32rem] text-[0.84rem]">
        <thead><tr className="border-b border-line text-left text-[0.72rem] uppercase tracking-[0.08em] text-ink-3">{columns.map(c => <th key={c.label} className={`px-5 py-2 font-semibold ${c.num ? 'text-right' : ''}`}>{c.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((row, i) => <tr key={i} className="hover:bg-surface-2">{columns.map(c => <td key={c.label} className={`px-5 py-2.5 align-top ${c.num ? 'text-right tnum' : ''}`}>{c.render(row)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
const H3 = ({ children }) => <h3 className="mb-2 mt-5 text-[0.74rem] font-semibold uppercase tracking-[0.1em] text-ink-3 first:mt-0">{children}</h3>;
const Note = ({ children }) => <p className="mt-4 text-[0.76rem] leading-relaxed text-ink-3">{children}</p>;

function hostOf(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return null;
  const wildcard = text.startsWith('*.');
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${wildcard ? text.slice(2) : text}`).hostname.replace(/^www\./, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? (wildcard ? `*.${host}` : host) : null;
  } catch { return null; }
}

function AccessPanel({ data, onSaved }) {
  const toast = useToast();
  const saved = data.access;
  const [mode, setMode] = useState(saved.mode);
  const [hosts, setHosts] = useState(saved.hosts);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const same = mode === saved.mode && [...hosts].sort().join() === [...saved.hosts].sort().join();
  const add = value => {
    const host = hostOf(value);
    if (!host) { toast(`“${value}” doesn’t look like a website address.`, 'error'); return; }
    if (host !== saved.mainSite && !hosts.includes(host)) setHosts([...hosts, host]);
    setDraft('');
  };
  const seen = [...new Set(data.sites.map(row => hostOf(row.key)).filter(Boolean))].filter(h => h !== saved.mainSite && !hosts.includes(h) && !/^[\d.]+$/.test(h));
  const save = async () => {
    setBusy(true);
    try { await put('/api/analytics/access', { mode, hosts }); toast('Saved. It applies to new visits straight away.'); onSaved(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card title="Which websites may send visits" icon="lock">
      <div className="grid gap-2 sm:grid-cols-2">
        {[['any', 'Any website', 'Every copy of the site is counted — your domain, GitHub Pages, new hosts — each under its own name.'], ['list', 'Only the websites listed', 'Visits from anywhere else are turned away and shown under “Recently refused”.']].map(([value, label, hint]) => (
          <label key={value} className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${mode === value ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-2'}`}>
            <input type="radio" name="access" checked={mode === value} onChange={() => setMode(value)} className="mt-1 accent-[var(--accent)]" />
            <span><b className="block text-[0.88rem]">{label}</b><span className="text-[0.78rem] text-ink-3">{hint}</span></span>
          </label>
        ))}
      </div>
      {mode === 'list' && (
        <>
          <H3>Allowed websites</H3>
          <div className="flex flex-wrap gap-1.5">
            <span className="chip" title="SITE_URL on the server — always allowed">{saved.mainSite}<small className="text-ink-3">always</small></span>
            {hosts.map(host => <span key={host} className="chip">{host}<button onClick={() => setHosts(hosts.filter(h => h !== host))} aria-label={`Remove ${host}`} className="hover:text-bad"><Icon name="close" size={12} /></button></span>)}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); add(draft); }}>
            <input className="input !mt-0" placeholder="e.g. isaacnewton.dev or *.github.io" value={draft} onChange={e => setDraft(e.target.value)} />
            <button className="btn btn-ghost">Add</button>
          </form>
          {seen.length > 0 && <><H3>Seen in this period</H3><div className="flex flex-wrap gap-1.5">{seen.map(h => <button key={h} className="chip hover:border-accent" onClick={() => add(h)}>+ {h}</button>)}</div></>}
        </>
      )}
      {saved.refused?.length > 0 && (
        <><H3>Recently refused</H3><Bars rows={saved.refused.map(r => ({ label: r.host, value: r.count, sub: ago(r.lastAt) }))} /></>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary btn-sm" disabled={same || busy} onClick={save}>{busy && <Spinner />}Save</button>
        <span className="text-[0.76rem] text-ink-3">{saved.saved ? `Last changed ${ago(saved.updatedAt)}${saved.updatedBy ? ` by ${saved.updatedBy}` : ''}.` : saved.fromEnv ? 'Currently set by ANALYTICS_ORIGINS on the server; saving here takes over.' : ''}</span>
      </div>
    </Card>
  );
}

function CampaignBuilder({ site }) {
  const toast = useToast();
  const [path, setPath] = useState('/');
  const [source, setSource] = useState('');
  const [campaign, setCampaign] = useState('');
  const link = useMemo(() => {
    if (!source.trim()) return '';
    try {
      const url = new URL(path.trim() || '/', site);
      url.searchParams.set('utm_source', source.trim().toLowerCase());
      if (campaign.trim()) url.searchParams.set('utm_campaign', campaign.trim().toLowerCase());
      return url.href;
    } catch { return ''; }
  }, [path, source, campaign, site]);
  return (
    <Card title="Track a campaign link" icon="link" description="Sending your portfolio with a job application? Make a link per application and see which ones led to a visit.">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Page</label><input className="input" value={path} onChange={e => setPath(e.target.value)} placeholder="/" /></div>
        <div><label className="label">Where you’ll share it</label><input className="input" value={source} onChange={e => setSource(e.target.value)} placeholder="e.g. linkedin" /></div>
        <div><label className="label">Campaign <span className="font-normal text-ink-3">optional</span></label><input className="input" value={campaign} onChange={e => setCampaign(e.target.value)} placeholder="e.g. acme-backend-role" /></div>
      </div>
      <div className="mt-3 flex gap-2">
        <input className="input !mt-0 font-mono text-[0.8rem]" readOnly value={link} placeholder="Your tracked link appears here" />
        <button className="btn btn-ghost" disabled={!link} onClick={async () => { await navigator.clipboard.writeText(link); toast('Link copied.'); }}><Icon name="copy" size={15} />Copy</button>
      </div>
    </Card>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const range = RANGES.some(r => r.value === params.get('range')) ? params.get('range') : '30d';
  const only = params.get('site') || '';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const query = `range=${range}${only ? `&site=${encodeURIComponent(only)}` : ''}`;
  const load = useCallback(() => { setError(null); get(`/api/analytics?${query}`).then(setData).catch(setError); }, [query]);
  useEffect(() => { setData(null); load(); }, [load]);
  // Keep "on the site now" fresh.
  useEffect(() => {
    const timer = setInterval(() => get(`/api/analytics?range=today${only ? `&site=${encodeURIComponent(only)}` : ''}`).then(fresh => setData(d => (d ? { ...d, live: fresh.live } : d))).catch(() => {}), 60_000);
    return () => clearInterval(timer);
  }, [only]);
  const go = (next = {}) => setParams(Object.fromEntries(Object.entries({ range, site: only, ...next }).filter(([, v]) => v)));

  if (error) return <div><PageHeader icon="chart" title="Analytics" /><ErrorBox error={error} onRetry={load} /></div>;
  if (!data) return <Loading />;
  const site = only ? `${/^(localhost|127\.)/.test(only) ? 'http' : 'https'}://${only}` : user.siteUrl;
  const S = data.summary; const P = data.previous; const A = data.actions; const AU = data.audience;
  const manySites = data.sites.length > 1;
  const count = (counts, key) => (key === 'call' ? (counts.call || 0) + (counts.whatsapp || 0) : counts[key] || 0);
  const connect = async () => {
    setConnecting(true);
    try { await post('/api/analytics/connect'); toast('Connected. Visits start appearing after the website’s next update.'); load(); }
    catch (e) { toast(e.message, 'error'); } finally { setConnecting(false); }
  };
  const kpis = [
    ['Visitors', num(S.visitors), S.visitors, P.visitors], ['Visits', num(S.visits), S.visits, P.visits], ['Page views', num(S.pageviews), S.pageviews, P.pageviews],
    ['Pages per visit', (S.viewsPerVisit || 0).toFixed(1), S.viewsPerVisit, P.viewsPerVisit], ['Avg. visit length', dur(S.visitDuration), S.visitDuration, P.visitDuration],
    ['Bounce rate', pct(S.bounceRate), S.bounceRate, P.bounceRate, true, true], ['Downloads', num(S.downloads), S.downloads, P.downloads],
    ['Contact actions', num(S.leads), S.leads, P.leads], ['Visits that got in touch', pct(S.conversionRate), S.conversionRate, P.conversionRate, false, true]
  ];

  return (
    <div className="space-y-6">
      <PageHeader icon="chart" eyebrow="Overview" title="Analytics"
        description={`Visits to ${only || (manySites ? 'every copy of the website' : site.replace(/^https?:\/\//, ''))} · times in ${data.timezone.replace('_', ' ')}`}
        actions={<>
          {(manySites || only) && (
            <select className="input !mt-0 !w-auto !py-2" value={only} onChange={e => go({ site: e.target.value })} aria-label="Website">
              <option value="">All websites</option>
              {[...new Set([...data.sites.map(r => r.key), only].filter(Boolean))].map(k => <option key={k} value={k}>{k === data.mainSite ? `${k} (main)` : k}</option>)}
            </select>
          )}
          <a className="btn btn-ghost btn-sm" href={`/api/analytics/export?${query}`} download><Icon name="download" size={14} />CSV</a>
          <button className="btn btn-ghost btn-sm" onClick={load}><Icon name="refresh" size={14} />Refresh</button>
        </>} />

      {!data.tracking.connected && (
        <Notice tone="warn" action={<button className="btn btn-primary btn-sm" onClick={connect} disabled={connecting}>{connecting && <Spinner />}Connect the website</button>}>
          {data.tracking.url ? `The website sends visits to ${data.tracking.url}, but this admin is at ${data.tracking.expected}. Connect it to see its visits here.` : 'The website isn’t sending visits here yet. Connecting saves this admin’s address in the site settings; the site picks it up at its next update.'}
        </Notice>
      )}
      {data.tracking.connected && !data.total && <Notice>Tracking is connected. Waiting for the first visit — open the website in another tab to test it.</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={range} onChange={value => go({ range: value })} options={RANGES} />
        <p className="flex items-center gap-2 text-[0.86rem]">
          <span className={`size-2.5 rounded-full ${data.live.visitors ? 'animate-ping-soft bg-ok' : 'bg-ink-3/40'}`} />
          <b>{num(data.live.visitors)} {data.live.visitors === 1 ? 'person' : 'people'} on the site now</b>
          {data.live.pages.length > 0 && <span className="hidden text-ink-3 sm:inline">· {data.live.pages.map(r => r.label).slice(0, 3).join(', ')}</span>}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map(([label, value, c, p, lower, points], i) => (
          <div key={label} className={`card p-4 ${i === 0 ? 'xl:col-span-1' : ''}`}>
            <p className="text-[0.76rem] text-ink-3">{label}</p>
            <p className="mt-1.5 font-display text-[1.6rem] font-extrabold leading-none tracking-[-0.03em] tnum">{value}</p>
            <div className="mt-2"><Delta current={c} previous={p} lowerIsBetter={lower} points={points} /></div>
          </div>
        ))}
      </div>

      <Card title="Visitors over time" icon="chart"><TrendChart series={data.series} unit={data.unit} /></Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Downloads & contact" icon="download">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ACTIONS.map(([key, label, icon]) => (
              <div key={key} className="rounded-xl bg-surface-2 p-3">
                <Icon name={icon} size={15} className="text-accent" />
                <p className="mt-2 font-display text-[1.3rem] font-extrabold leading-none tnum">{num(count(A.current, key))}</p>
                <p className="mt-1 text-[0.7rem] leading-tight text-ink-3">{label}</p>
              </div>
            ))}
          </div>
          <H3>Résumé & CV downloads</H3><Bars rows={A.downloads.map(r => ({ label: r.label, value: r.count, sub: `${num(r.people)} people` }))} empty="No downloads yet." />
          <H3>What messages are about</H3><Bars rows={A.enquiryTopics.map(r => ({ label: r.label, value: r.count }))} empty="No messages yet." />
          <H3>Social profiles opened</H3><Bars rows={A.socials.map(r => ({ label: r.label, value: r.count }))} empty="None yet." />
        </Card>
        <Card title="How people find the site" icon="globe">
          <Bars rows={data.sources.channels.map(r => ({ label: r.label, value: r.visits, sub: `${num(r.visitors)} people` }))} />
          <H3>Websites & apps that sent visitors</H3><Bars rows={data.sources.referrers.map(r => ({ label: r.label, value: r.visits }))} empty="No referring websites yet." />
          <H3>Campaign links</H3><Bars rows={data.sources.campaigns.map(r => ({ label: r.label, value: r.visits }))} empty="No tracked links used yet — make one below." />
          <Note>Counts are visits. Search = Google, Bing…; Social = LinkedIn, X, WhatsApp…; AI assistants = ChatGPT, Perplexity, Gemini…</Note>
        </Card>
      </div>

      {(manySites || only) && (
        <Card title="Websites" icon="globe">
          <Bars rows={data.sites.map(r => ({ label: r.key === data.mainSite ? `${r.key} (main)` : r.key, value: r.visitors, sub: `${num(r.views)} page views`, href: `/analytics?range=${range}&site=${encodeURIComponent(r.key)}` }))} />
        </Card>
      )}

      <Card title="Pages" icon="file">
        <Table rows={data.pages} columns={[
          { label: 'Page', render: r => <span><a href={site + r.path} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">{shortTitle(r.title) || r.path}</a><span className="block text-[0.74rem] text-ink-3">{r.path}</span></span> },
          { label: 'Views', num: true, render: r => num(r.views) }, { label: 'Visitors', num: true, render: r => num(r.visitors) },
          { label: 'Avg. time', num: true, render: r => dur(r.time) }, { label: 'Read', num: true, render: r => (r.scroll ? `${Math.round(r.scroll)}%` : '—') }
        ]} />
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Parts of the site" icon="layers"><Bars rows={data.sections.map(r => ({ label: PAGE_LABELS[r.page] || r.page, value: r.views, sub: `${num(r.visitors)} people · ${dur(r.time)}` }))} /></Card>
        <Card title="Sections read on the home page" icon="eye">
          <Bars rows={data.sectionsRead.map(r => ({ label: r.label, value: r.seen, sub: `${num(r.people)} people` }))} empty="No section views yet." />
          <Note>How often each section (My story, Journey, Projects…) was on screen for at least a second.</Note>
        </Card>
      </div>

      <Card title="Projects" icon="layers">
        <Table rows={data.projects} empty="No project views yet." columns={[
          { label: 'Project', render: r => <b className="font-semibold">{r.label}</b> }, { label: 'Seen', num: true, render: r => num(r.seen) }, { label: 'People', num: true, render: r => num(r.people) },
          { label: 'Clicks', num: true, render: r => num(r.clicks) }, { label: 'Gallery', num: true, render: r => num(r.galleryOpens) }, { label: 'Videos', num: true, render: r => num(r.videoPlays) }, { label: 'Files', num: true, render: r => num(r.fileOpens) }
        ]} />
        {A.filters.length > 0 && <><H3>Project filters used</H3><Bars rows={A.filters.map(r => ({ label: r.label, value: r.count }))} /></>}
        <Note>Seen = on screen for at least a second (cards on the home page and each project’s own page). Clicks = its links were used.</Note>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Where visits start and end" icon="arrowRight">
          <H3>First page</H3><Bars rows={data.entryPages.map(r => ({ label: r.label, value: r.views }))} />
          <H3>Last page</H3><Bars rows={data.exitPages.map(r => ({ label: r.label, value: r.views }))} />
        </Card>
        <Card title="When people visit" icon="clock">
          <H3>Time of day</H3><Columns values={data.hours} labels={Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}h`)} every={3} />
          <H3>Day of the week</H3><Columns values={Object.values(data.weekdays)} labels={Object.keys(data.weekdays)} height={80} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Countries" icon="globe"><Bars rows={AU.countries.map(r => ({ prefix: flag(r.key), label: r.label, value: r.visitors }))} /></Card>
        <Card title="Devices" icon="smartphone">
          <Bars rows={AU.devices.map(r => ({ label: r.label, value: r.visitors }))} />
          <H3>New or returning</H3><Bars rows={AU.newVsReturning.map(r => ({ label: r.label, value: r.visitors }))} empty="Not known yet." />
        </Card>
        <Card title="Browsers & systems" icon="monitor">
          <Bars rows={AU.browsers.map(r => ({ label: r.label, value: r.visitors }))} limit={5} />
          <H3>Operating systems</H3><Bars rows={AU.os.map(r => ({ label: r.label, value: r.visitors }))} limit={5} />
          <H3>Languages</H3><Bars rows={AU.languages.map(r => ({ label: r.label, value: r.visitors }))} limit={5} />
        </Card>
      </div>

      <Card title="Recent visits" icon="activity">
        <Table rows={data.recent} empty="No visits yet." columns={[
          { label: 'When', render: r => <span className="whitespace-nowrap text-ink-3">{ago(r.at)}</span> },
          { label: 'Page', render: r => <span>{r.path}{manySites && !only && <span className="block text-[0.74rem] text-ink-3">{r.site}</span>}</span> },
          { label: 'From', render: r => <span>{flag(r.country)}{r.countryName}{r.source && <span className="block text-[0.74rem] text-ink-3">via {r.source}</span>}</span> },
          { label: 'Device', render: r => <span className="text-ink-2">{r.device} · {r.browser}</span> }
        ]} />
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Links to other websites" icon="external"><Bars rows={A.outbound.map(r => ({ label: r.label, value: r.count }))} empty="No outgoing clicks yet." /></Card>
        <Card title="Broken links (page not found)" icon="alert">
          <Bars rows={data.notFound.map(r => ({ label: r.path, value: r.views, sub: r.from ? `from ${r.from}` : '' }))} empty="No broken links visited. 🎉" />
        </Card>
      </div>

      <AccessPanel data={data} onSaved={load} />
      <CampaignBuilder site={site} />

      <p className="text-[0.78rem] leading-relaxed text-ink-3">
        Visits are anonymous: no cookies and no IP addresses are stored. To stop counting your own visits, open <a className="text-accent hover:underline" href={`${site}/?analytics=off`} target="_blank" rel="noreferrer">the website with ?analytics=off</a> once in each browser you use.
      </p>
    </div>
  );
}
