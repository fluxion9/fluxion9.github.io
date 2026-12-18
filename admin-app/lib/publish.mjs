// Publishing: the website is static and is rebuilt from this admin's API.
//
// Without any setup, the website's "Build and deploy site" GitHub workflow checks
// /api/public/version every few minutes and rebuilds when the revision is newer than the one the
// live site was built from (it publishes that number at <site>/build.json). No token is needed.
// With SITE_DEPLOY_HOOK_URL set (a build hook from Render, Netlify, Vercel or Cloudflare Pages),
// "Publish now" starts a build straight away.
import { config, features } from './config.mjs';
import { db } from './db.mjs';
import { store } from './store.mjs';

let liveCache = { at: 0, value: null };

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
    checkMinutes: config.checkMinutes,
    workflowUrl: `https://github.com/${config.repo}/actions/workflows/build-site.yml`,
    siteUrl: config.siteUrl,
    lastPublish: last ? { at: last.at, by: last.by, status: last.status } : null
  };
}

export async function publishNow(user) {
  if (!features.deployHook) {
    throw Object.assign(new Error(`The website picks up changes by itself within about ${config.checkMinutes} minutes. To rebuild it right now, run the workflow on GitHub.`), { status: 400 });
  }
  let status;
  try {
    const response = await fetch(config.deployHookUrl, { method: 'POST', signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`the host answered ${response.status}`);
    status = 'Build started — the website updates in a minute or two.';
  } catch (error) {
    status = `Could not start the build: ${error.message}.`;
    await db.meta.setKey('publish', { at: new Date(), by: user.email, status });
    throw Object.assign(new Error(status), { status: 502 });
  }
  await db.meta.setKey('publish', { at: new Date(), by: user.email, status });
  liveCache.at = 0;
  return { ok: true, status };
}
