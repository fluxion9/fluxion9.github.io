// Publishing: the website is static and is rebuilt from this admin's API.
//
// Without any setup, the website's "Build and deploy site" GitHub workflow checks
// /api/public/version every few minutes and rebuilds when the revision is newer than the one the
// live site was built from (it publishes that number at <site>/build.json).
// "Publish now" rebuilds straight away, on whichever of these are configured:
//   SITE_DEPLOY_HOOK_URL   — a build hook from a static host (e.g. the Render copy of the site)
//   GITHUB_DISPATCH_TOKEN  — a token that can only start workflows: runs the GitHub Pages build
import { config, features } from './config.mjs';
import { db } from './db.mjs';
import { store } from './store.mjs';

let liveCache = { at: 0, value: null };
const WORKFLOW = 'build-site.yml';

// What the live website was built from: <site>/build.json (cached briefly).
export async function liveBuild({ fresh = false } = {}) {
  if (!fresh && Date.now() - liveCache.at < 30_000) return liveCache.value;
  let value = null;
  try {
    const response = await fetch(`${config.siteUrl}/build.json?t=${Date.now()}`, { signal: AbortSignal.timeout(6000), headers: { 'Cache-Control': 'no-cache' } });
    if (response.ok) value = await response.json();
  } catch { /* the site may be on an older version without build.json */ }
  liveCache = { at: Date.now(), value };
  return value;
}

export async function publishStatus({ fresh = false } = {}) {
  const [meta, live, last] = await Promise.all([store.revision(), liveBuild({ fresh }), db.meta.getKey('publish')]);
  const revision = meta.revision || 0;
  const liveRevision = Number(live?.revision ?? -1);
  return {
    revision,
    updatedAt: meta.updatedAt || null,
    updatedBy: meta.updatedBy || '',
    live: live ? { revision: liveRevision, builtAt: live.builtAt || null, source: live.source || '' } : null,
    upToDate: liveRevision >= revision,
    deployHook: features.deployHook,
    githubDispatch: features.githubDispatch,
    canPublish: features.deployHook || features.githubDispatch,
    checkMinutes: config.checkMinutes,
    workflowUrl: `https://github.com/${config.repo}/actions/workflows/${WORKFLOW}`,
    siteUrl: config.siteUrl,
    lastPublish: last ? { at: last.at, by: last.by, status: last.status, problem: last.problem || '' } : null
  };
}

async function startGithubBuild() {
  const response = await fetch(`https://api.github.com/repos/${config.repo}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.githubDispatchToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'portfolio-admin',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ref: config.githubBranch }),
    signal: AbortSignal.timeout(20_000)
  });
  if (response.status === 204) return;
  if (response.status === 401) throw new Error('the GitHub token has expired or was revoked — create a new one and update GITHUB_DISPATCH_TOKEN');
  if (response.status === 403 || response.status === 404) throw new Error('the GitHub token can’t start workflows on this repository — give it “Actions: Read and write” on it');
  throw new Error(`GitHub answered ${response.status}`);
}
async function callDeployHook() {
  const response = await fetch(config.deployHookUrl, { method: 'POST', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`the host answered ${response.status}`);
}

export async function publishNow(user) {
  if (!features.deployHook && !features.githubDispatch) {
    throw Object.assign(new Error(`The website picks up changes by itself within about ${config.checkMinutes} minutes. To rebuild it right now, run the workflow on GitHub.`), { status: 400 });
  }
  const jobs = [
    features.githubDispatch && ['GitHub Pages', startGithubBuild()],
    features.deployHook && ['the Render copy', callDeployHook()]
  ].filter(Boolean);
  const results = await Promise.allSettled(jobs.map(([, job]) => job));
  const started = jobs.filter((_, i) => results[i].status === 'fulfilled').map(([name]) => name);
  const failed = jobs.map(([name], i) => (results[i].status === 'rejected' ? `${name}: ${results[i].reason.message}` : null)).filter(Boolean);
  const status = [
    started.length && `Building ${started.join(' and ')} — live in a minute or two.`,
    failed.length && `Couldn’t start ${failed.join('; ')}.`
  ].filter(Boolean).join(' ');
  await db.meta.setKey('publish', { at: new Date(), by: user.email, status, problem: failed.join('; ') });
  liveCache.at = 0;
  if (!started.length) throw Object.assign(new Error(status), { status: 502 });
  return { ok: true, status, partial: failed.length > 0 };
}
