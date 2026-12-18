# fluxion9.github.io

Isaac J. Newton's website — <https://fluxion9.github.io>. A fast, static, dependency-free site with
the full story (My story, an interactive Journey, experience, impact numbers, projects with their own
pages, how I build, skills, education, organisations) plus a downloadable **résumé** (one page) and
**CV** (everything) as PDFs.

Content is edited in the **admin** ([`admin-app/`](admin-app/), on Render), which is also the
site's **content API**:

```
Admin (MongoDB) ──► GET /api/public/site ──► "Build and deploy site" workflow ──► GitHub Pages
                                              (checks every 10 min; no token needed)
Website ──► contact form & anonymous stats ──► the admin (Messages, Analytics)
```

## Pages

| Address | What |
| --- | --- |
| `/` | Hero, my story, journey, experience, impact, projects, how I build, skills, awards & press (when added), education, organisations, contact |
| `/projects/<name>/` | A page for every project: overview, key points, gallery, tech, links, files |
| `/resume/`, `/resume.pdf` | One-page résumé (items marked **Include on résumé**) |
| `/cv/`, `/cv.pdf` | Full CV |
| `/build.json` | The content revision the live site was built from |

## Editing content

Use the admin — see [admin-app/README.md](admin-app/README.md). Changes go live within about
10 minutes (or straight away with a deploy hook). `content/` in this repository is a **backup**
that the workflow refreshes after each build; editing it doesn't change the site (except on a
first-time import into an empty database — see the admin's README).

In headings, wrap words in `*asterisks*` to show them in the accent colour.

## One-time setup

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. **Settings → Actions → General → Workflow permissions → Read and write permissions** (for the content backup commit).
3. Optional: **Settings → Secrets and variables → Actions → Variables** → `PORTFOLIO_API_URL` if the admin moves.

## How it's built

- `src/index.html`, `src/project.html`, `src/resume.html`, `src/404.html` and `src/partials/` — the design, with `{{ placeholders }}` (engine: `scripts/lib/template.mjs`).
- `css/site.css`, `css/resume.css`, `js/site.js` — styles and the dependency-free script: theme, menu, journey timeline, counters, gallery viewer, project filters, contact form, anonymous analytics.
- `build.mjs` — loads the content (API or `content/`), writes everything into `_site/`, and prints `resume.pdf` and `cv.pdf` with headless Chrome.

```bash
node build.mjs                                   # from content/ (needs Chrome for the PDFs, or CHROME_PATH)
npm run build:api                                # from the live admin's API
npm run serve                                    # preview at http://localhost:8000
```
