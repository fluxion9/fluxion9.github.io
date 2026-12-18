// Settings come from environment variables (on Render: the Environment tab). For local use, an
// admin-app/.env file is loaded automatically if present — like dotenv.config(), but built into
// Node. Variables already set in the environment always win over the file.
// See .env.example for what each one does.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const REPO_DIR = path.dirname(APP_DIR);

const ENV_FILE = path.join(APP_DIR, '.env');
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const env = process.env;
const list = value => String(value || '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean);

// Development mode: works without MongoDB (in-memory data) and prints emails instead of sending
// them. CONTENT_BACKEND=local is the older name for the same thing.
const localMode = env.CONTENT_BACKEND === 'local' || env.NODE_ENV === 'development';
// JWT_SECRET signs every JWT (logins and emailed links).
// SESSION_SECRET is accepted as the older name for the same setting.
const jwtSecret = env.JWT_SECRET || env.SESSION_SECRET || '';
if (!localMode && !jwtSecret) {
  throw new Error('JWT_SECRET is required (a long random string, e.g. `openssl rand -hex 32`). See admin-app/README.md.');
}
if (!localMode && jwtSecret.length < 32) {
  // A new JWT_SECRET must be strong; an existing short SESSION_SECRET only warns.
  if (env.JWT_SECRET) throw new Error('JWT_SECRET is too short — use at least 32 random characters (e.g. `openssl rand -hex 32`).');
  console.warn('Warning: SESSION_SECRET is shorter than 32 characters. Set a longer JWT_SECRET (changing it just signs everyone out).');
}

export const config = {
  port: Number(env.PORT || 3000),
  publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, ''),
  siteUrl: (env.SITE_URL || 'https://fluxion9.github.io').replace(/\/+$/, ''),
  // Signs the JWTs. Keep it secret; changing it signs everyone out.
  jwtSecret: jwtSecret || randomBytes(32).toString('hex'),
  sessionDays: Number(env.SESSION_DAYS || 14),
  ownerEmails: list(env.OWNER_EMAILS),
  ownerInitialPassword: env.OWNER_INITIAL_PASSWORD || '',

  devMode: localMode,
  // Everything lives in MongoDB: the website's content (served at /api/public/site), messages,
  // the team, sign-in links, rate limits, activity and analytics. See lib/db.mjs.
  mongodb: {
    uri: env.MONGODB_URI || '',
    dbName: env.MONGODB_DB || 'portfolio_admin'
  },
  // The website's repository: its "Build and deploy site" workflow rebuilds the site from this
  // admin's API (no token needed here — the workflow checks for changes on a schedule).
  repo: env.GITHUB_REPO || 'fluxion9/fluxion9.github.io',
  // Optional: a URL that starts a website build when POSTed to (Render, Netlify, Vercel and
  // Cloudflare Pages all offer one). With it, "Publish now" rebuilds the site straight away.
  deployHookUrl: env.SITE_DEPLOY_HOOK_URL || '',
  // Optional: a fine-grained GitHub token that can only start workflows on the website's
  // repository (Actions: Read and write — no access to code or content). With it, "Publish now"
  // also starts the GitHub Pages build straight away instead of waiting for the next check.
  githubDispatchToken: env.GITHUB_DISPATCH_TOKEN || '',
  githubBranch: env.GITHUB_BRANCH || 'main',
  // How often the website's workflow checks for changes (keep in step with build-site.yml).
  checkMinutes: Number(env.SITE_CHECK_MINUTES || 10),
  // Where new contact-form messages are emailed. Empty = the first OWNER_EMAILS address.
  contactNotify: env.CONTACT_NOTIFY_EMAIL || '',

  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    clientSecret: env.GOOGLE_CLIENT_SECRET || ''
  },
  mail: {
    brevoApiKey: env.BREVO_API_KEY || '',
    from: env.MAIL_FROM || 'Portfolio Admin <admin@example.com>'
  },
  cloudinary: {
    cloudName: env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: env.CLOUDINARY_API_KEY || '',
    apiSecret: env.CLOUDINARY_API_SECRET || '',
    folder: env.CLOUDINARY_FOLDER || 'portfolio'
  },

  // Website analytics (see lib/analytics.mjs). Days and hours are counted in this time zone.
  analytics: {
    timezone: env.ANALYTICS_TIMEZONE || 'Africa/Lagos',
    retentionDays: Math.max(30, Number(env.ANALYTICS_RETENTION_DAYS) || 730),
    // Which websites may send visits is chosen on the Analytics page. Until an owner saves that,
    // this is the starting point: empty = any website; a comma-separated list (e.g.
    // example.com, *.github.io) = only those. SITE_URL is always allowed.
    allowOrigins: String(env.ANALYTICS_ORIGINS || '').split(',').map(item => item.trim().toLowerCase().replace(/\/+$/, '')).filter(Boolean),
    // Visits from localhost / your own network (testing) are ignored unless this is "true".
    includeLocal: /^(1|true|yes)$/i.test(env.ANALYTICS_INCLUDE_LOCAL || '')
  },

  // The content sections and fields editors see.
  schemaFile: path.join(APP_DIR, 'schema.yml')
};

export const features = {
  google: Boolean(config.google.clientId && config.google.clientSecret),
  // In local mode, emails are printed to the terminal instead of sent.
  emailLink: Boolean(config.mail.brevoApiKey) || localMode,
  password: true,
  uploads: Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret),
  deployHook: Boolean(config.deployHookUrl),
  githubDispatch: Boolean(config.githubDispatchToken)
};

if (!localMode && !config.mongodb.uri) {
  throw new Error('MONGODB_URI is required (your MongoDB Atlas connection string). See admin-app/README.md.');
}
if (env.GITHUB_TOKEN) {
  console.log('Note: GITHUB_TOKEN is no longer used — content is stored in MongoDB. You can delete it (and revoke the token). For instant GitHub Pages builds, see GITHUB_DISPATCH_TOKEN.');
}
