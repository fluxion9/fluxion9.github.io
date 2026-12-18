# Portfolio admin & content API

The admin for <https://fluxion9.github.io>, and the source of its content. A small Node.js server
(no framework) with an installable React app, hosted on Render. Everything lives in **MongoDB**.

```
You edit in the admin ──► MongoDB ──► GET /api/public/site
                                       ▲
Website's GitHub workflow (every 10 min): is the content revision newer than the live site's?
   └─ yes ─► node build.mjs (pages + résumé/CV PDFs) ─► GitHub Pages ─► content/ backed up in git

Visitor ──► contact form ──► POST /api/public/contact ──► Messages (+ an email to you)
        ──► anonymous stats ──► POST /e ──► Analytics
```

**No GitHub token is needed.** The website checks this API for changes by itself. Saved changes
go live within about 10 minutes, or immediately with **Publish now** when a deploy hook and/or a
workflow-only GitHub token is set (see below).

## What it does

| Area | What you get |
| --- | --- |
| **Dashboard** | Greeting, 30-day visitors/page views/downloads with sparklines, traffic chart, content counts, quick actions, latest messages, team activity |
| **Website content** | Profile, skills, credentials, **My story**, **Journey** (year-by-year timeline), **Impact numbers**, **How I build**, **Organisations**, experience, **projects** (each gets its own page), education, **press & talks**, home page text, résumé & CV, site settings — all defined in [`schema.yml`](schema.yml) |
| **Editing** | Forms built from the schema: tag inputs, reorderable lists (drag or arrows), collapsible groups, photo/video/file fields with drag-and-drop upload and a library picker, validation, ⌘/Ctrl+S, unsaved-change protection, and no silent overwrites (a save is refused if someone else saved first) |
| **Lists** | Search, Live/Hidden filters, one-click show/hide, and drag-to-reorder for projects |
| **Messages** | Inbox for the contact form: new/starred/archived/spam, search, private notes, reply by email, CSV export. New messages are also emailed to you (via Brevo), with Reply-To set to the sender |
| **Media library** | Your Cloudinary folder: upload (several files at once, with progress), browse photos/videos/documents, see where each one is used, delete safely |
| **Analytics** | Visitors, sources, pages, project and project-page interest, sections read, downloads, contact actions, countries, devices, live visitors, campaign links, CSV export — anonymous, no cookies |
| **Publishing** | The status pill in the top bar shows whether the website has your latest changes, with a **Publish now** button (deploy hook) or a link to run the build on GitHub |
| **App** | Installable (PWA) on phone and desktop, works offline for reading the shell, light/dark/system theme, ⌘/Ctrl+K command palette |
| **Team** | Owners and editors, sign-in with Google, emailed links or password; year-long activity log |

## The public API (used by the website)

| Endpoint | What |
| --- | --- |
| `GET /api/public/site` | All published content: `{ revision, updatedAt, api, content: { "content/profile.json": {…}, "content/projects/x.json": {…} } }`. Items with **Published** off are never included. |
| `GET /api/public/version` | `{ revision, updatedAt }` — the revision goes up with every save. |
| `POST /api/public/contact` | `{ name, email, reason, message }` from the website (CORS limited to the allowed websites; rate-limited; spam traps). |
| `POST /e` | Anonymous visit statistics. |

## Deploy on Render

Already deployed? **Nothing to change in Render's settings**: `npm install` now also builds the app
(`client/` → `client/dist`). On first start the server imports the repository's `content/` folder
into MongoDB, then MongoDB is the source of truth. You can delete `GITHUB_TOKEN` and revoke it.

New service:

1. **New → Web Service**, connect the `fluxion9/fluxion9.github.io` repository.
2. Root Directory `admin-app`, Runtime Node, Build Command `npm install`, Start Command `node server.js`, Health Check `/health`.
3. Add the environment variables below and deploy. Set `PUBLIC_URL` to the service's address.
4. **Settings → Build Filters**: include only `admin-app/**`, so content backups committed by the website's workflow don't redeploy the admin.

The free plan sleeps after ~15 minutes without visits. The website's workflow pings the admin
every 10 minutes, which keeps it awake (about 740 hours a month — within Render's 750 free hours,
but shared with your other free services). The website itself never depends on the admin being
awake: it's static.

### Environment variables

| Variable | Required | What it is |
| --- | --- | --- |
| `JWT_SECRET` | yes | ≥ 32 random characters (`openssl rand -hex 32`). Signs sign-ins. |
| `MONGODB_URI` | yes | MongoDB Atlas connection string. |
| `PUBLIC_URL` | yes | This admin's address, e.g. `https://portfolio-admin-z3ch.onrender.com`. |
| `OWNER_EMAILS` | yes | Comma-separated emails that are always owners. |
| `OWNER_INITIAL_PASSWORD` | optional | First sign-in password for an owner; remove it afterwards. |
| `SITE_URL` | optional | Default `https://fluxion9.github.io`. |
| `SITE_DEPLOY_HOOK_URL` | optional | A build hook from your website's host (e.g. the Render copy). Enables **Publish now**. |
| `GITHUB_DISPATCH_TOKEN` | optional | Makes **Publish now** also start the GitHub Pages build. A fine-grained token limited to this repository with only **Actions: Read and write** — it can start workflows but can't touch code or content. If it expires, the admin says so and the site still updates within ~10 minutes. |
| `CONTACT_NOTIFY_EMAIL` | optional | Where new messages are emailed. Default: the first `OWNER_EMAILS`. |
| `GITHUB_REPO` | optional | Default `fluxion9/fluxion9.github.io` (for the "Rebuild now on GitHub" link). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Redirect URI `<PUBLIC_URL>/auth/google/callback`. |
| `BREVO_API_KEY`, `MAIL_FROM` | emails | Sign-in links, password resets and message notifications. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | uploads | Media library and uploads. `CLOUDINARY_FOLDER` defaults to `portfolio`. |
| `ANALYTICS_TIMEZONE`, `ANALYTICS_RETENTION_DAYS`, `ANALYTICS_ORIGINS`, `ANALYTICS_INCLUDE_LOCAL` | optional | See `.env.example`. |
| `MONGODB_DB`, `SESSION_DAYS`, `PORT` | optional | Defaults `portfolio_admin`, 14, 3000. |

## Backups

- Every website build saves the published content into the repository's `content/` folder (a commit by the workflow), so git keeps the history.
- `npm run export-content` writes everything (hidden items too) from the database to `content/`.
- `npm run import-content -- --overwrite` restores `content/` into the database.

## Install the admin as an app

Open the admin in Chrome, Edge or Safari and use **Install app** in the sidebar (or the browser's
install button; on iPhone: Share → Add to Home Screen). It opens in its own window and has
shortcuts to Messages, Projects and Analytics.

## Local development

```bash
cd admin-app
npm install                      # also builds the app into client/dist
NODE_ENV=development node server.js     # without MONGODB_URI: in-memory data, emails printed
npm run dev:client               # optional: hot-reloading app on http://localhost:5173
```

Then build the website from your local admin: `PORTFOLIO_API_URL=http://localhost:3000 node build.mjs`
in the repository root.
