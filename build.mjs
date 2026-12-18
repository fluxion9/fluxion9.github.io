// Builds the portfolio into _site/ from two inputs:
//   content — everything you edit in the admin: profile, story, journey, jobs, projects, pages…
//             Read from the admin's content API (GET <api>/api/public/site) when PORTFOLIO_API_URL
//             is set (the "Build and deploy site" workflow sets it), otherwise from the content/
//             folder in this repository (a backup copy, refreshed by the workflow).
//   src/    — the design: index.html (the portfolio), project.html (a page per project),
//             resume.html (the résumé and the CV) and 404.html, with {{ placeholders }} for content
//             (see scripts/lib/template.mjs) and {{> partials }} from src/partials/.
// It writes the pages, sitemap.xml, robots.txt and build.json (the content revision the site was
// built from), copies css/, js/, images/ and the icons, then prints the résumé and CV to
// resume.pdf and cv.pdf with headless Chrome (skipped, with a warning, when Chrome isn't installed —
// set CHROME_PATH to point at it).
//
//   node build.mjs                      build from content/
//   PORTFOLIO_API_URL=https://… node build.mjs              build from the admin's API
//   PORTFOLIO_API_URL=https://… node build.mjs --snapshot   …and save that content into content/
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { cloudinary, compile, helpers, isVideo, videoFrame } from './scripts/lib/template.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
process.chdir(ROOT);
const OUT = path.join(ROOT, '_site');

// ---------------------------------------------------------------- content source

const API_URL = String(process.env.PORTFOLIO_API_URL || '').replace(/\/+$/, '');
const SNAPSHOT = process.argv.includes('--snapshot');

async function fromApi() {
  // The admin may be asleep (Render's free plan): keep trying for about three minutes.
  let lastError;
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const response = await fetch(`${API_URL}/api/public/site`, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload?.content?.['content/profile.json']) throw new Error('the response has no profile');
      return payload;
    } catch (error) {
      lastError = error;
      console.warn(`Content API attempt ${attempt} failed (${error.message}); retrying…`);
      await new Promise(resolve => setTimeout(resolve, Math.min(30_000, attempt * 5000)));
    }
  }
  // Failing on purpose keeps the previous version of the site online.
  throw new Error(`Could not load content from ${API_URL}/api/public/site: ${lastError?.message}`);
}

async function fromFiles() {
  const content = {};
  const walk = async dir => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.json')) content[full] = JSON.parse(await readFile(full, 'utf8'));
    }
  };
  await walk('content');
  return { revision: null, content };
}

const source = API_URL ? await fromApi() : await fromFiles();
const CONTENT = source.content;
console.log(API_URL ? `Content: ${API_URL} (revision ${source.revision}).` : 'Content: the content/ folder.');

if (SNAPSHOT && API_URL) {
  // Backup copy in the repository (only published content is served, so drafts aren't included).
  for (const [file, data] of Object.entries(CONTENT)) {
    if (!/^content\/[\w/-]+\.json$/.test(file)) continue;
    const text = JSON.stringify(data, null, 2) + '\n';
    const current = existsSync(file) ? await readFile(file, 'utf8') : null;
    if (current === text) continue;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  console.log('Saved the content into content/.');
}

const readJSON = file => structuredClone(CONTENT[file] || {});
function readCollection(dir) {
  return Object.entries(CONTENT)
    .filter(([file]) => file.startsWith(dir + '/') && !file.slice(dir.length + 1).includes('/'))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([file, data]) => ({ ...structuredClone(data), _file: file.slice(dir.length + 1).replace(/\.json$/, '') }))
    .filter(item => item.published !== false);
}

// ---------------------------------------------------------------- helpers

const slugify = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const plain = text => String(text || '').replace(/\*/g, '').replace(/\s*\n\s*/g, ' ').trim();
const clean = value => typeof value === 'string' ? value.trim() : value;
const filled = list => (Array.isArray(list) ? list : []).map(clean).filter(item => item && (typeof item !== 'string' || item.trim()));
const paragraphs = text => String(text || '').split(/\n\s*\n/).map(block => block.trim()).filter(Boolean);
const pad = n => String(n).padStart(2, '0');

const settings = readJSON('content/settings.json');
const profile = readJSON('content/profile.json');
const skills = readJSON('content/skills.json');
const credentials = readJSON('content/credentials.json');
const home = readJSON('content/pages/home.json');
const resumePage = readJSON('content/pages/resume.json');
const story = readJSON('content/pages/story.json');
const impact = readJSON('content/pages/impact.json');
const principlesPage = readJSON('content/pages/principles.json');
const affiliationsPage = readJSON('content/pages/affiliations.json');
const SITE_URL = String(settings.site_url || 'https://fluxion9.github.io').replace(/\/+$/, '');
// Where the website sends messages and visit statistics: this build's API, else the settings.
const API_BASE = String(source.api?.baseUrl || settings.api_url || '').replace(/\/+$/, '');
const ANALYTICS_URL = String(settings.analytics_url || API_BASE).replace(/\/+$/, '');

// Dates are "YYYY" or "YYYY-MM".
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatDate = value => {
  const [year, month] = String(value || '').split('-');
  return !year ? '' : month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
};
const dateRange = (start, end, current) => {
  const from = formatDate(start);
  const to = current ? 'Present' : formatDate(end);
  return from && to && from !== to ? `${from} – ${to}` : from || to;
};
const newestFirst = (a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)) || String(b.start || '').localeCompare(String(a.start || ''));
const firstYear = value => Number(String(value || '').match(/\d{4}/)?.[0]) || 0;

// Images: a path in this repository (images/…) or a full URL (e.g. Cloudinary).
const isUrl = value => /^https?:\/\//i.test(String(value || ''));
const assetPath = (value, transform = 'c_limit,w_1200') => !value ? '' : isUrl(value) ? cloudinary(value, transform) : '/' + String(value).replace(/^\/+/, '');
const absolute = value => !value ? '' : isUrl(value) ? value : `${SITE_URL}${assetPath(value)}`;

// Photos and videos for the viewer, as JSON read by js/site.js; "<" is escaped so it can't end the script.
const galleryOf = (list, fallbackAlt) => filled(list).filter(item => item.media).map(item => {
  const video = isVideo(item.media);
  const local = !isUrl(item.media);
  return {
    type: video ? 'video' : 'image',
    video,
    src: local ? assetPath(item.media) : video ? cloudinary(item.media, 'c_limit,h_1080') : cloudinary(item.media, 'c_limit,w_1800,h_1800'),
    poster: video && !local ? videoFrame(item.media, 'so_1,c_limit,h_1080') : '',
    thumb: video ? (local ? '' : videoFrame(item.media, 'so_1,c_fill,ar_16:10,w_960')) : assetPath(item.media, 'c_fill,g_auto,ar_16:10,w_960'),
    square: video ? (local ? '' : videoFrame(item.media, 'so_1,c_fill,ar_1:1,w_600')) : assetPath(item.media, 'c_fill,g_auto,ar_1:1,w_600'),
    caption: item.caption || '',
    alt: item.alt || item.caption || fallbackAlt
  };
});
const galleryJson = gallery => JSON.stringify(gallery.map(({ thumb, square, ...item }) => item)).replace(/</g, '\\u003c');
const galleryLabel = gallery => `${gallery.length} ${gallery.some(item => item.type === 'video') ? (gallery.length === 1 ? 'video' : 'photos & videos') : (gallery.length === 1 ? 'photo' : 'photos')}`;
// Project files: "…/schematic.pdf" → { url, label, kind: 'PDF' }.
const filesOf = project => filled(project.files).filter(item => item.file).map(item => {
  const url = isUrl(item.file) ? item.file : assetPath(item.file);
  const ext = (String(item.file).split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i)?.[1] || '').toUpperCase();
  return { url, label: item.label || decodeURIComponent(String(item.file).split(/[?#]/)[0].split('/').pop()), kind: ext };
});

const CATEGORIES = { hardware: 'Hardware & PCB', embedded: 'Embedded & IoT', web: 'Web', backend: 'Backend & APIs', mobile: 'Mobile & PWA', ml: 'AI / ML' };
const SOCIAL_LABELS = { github: 'GitHub', linkedin: 'LinkedIn', x: 'X', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', blog: 'Blog', web: 'Website' };
// Short form for the résumé's contact line: "github.com/fluxion9".
const shortUrl = url => String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');

// ---------------------------------------------------------------- content → page data

const experience = readCollection('content/experience').sort(newestFirst).map(job => ({
  ...job,
  dates: dateRange(job.start, job.end, job.current),
  highlights: filled(job.highlights),
  skills: filled(job.skills),
  meta: [job.employment_type, job.location].filter(Boolean).join(' · ')
}));

const education = readCollection('content/education').sort(newestFirst).map(school => ({
  ...school,
  dates: dateRange(school.start, school.end, false),
  highlights: filled(school.highlights)
}));

const projects = readCollection('content/projects')
  .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || String(a.name).localeCompare(String(b.name)))
  .map(project => {
    const categories = filled(project.categories).filter(key => CATEGORIES[key]);
    const links = filled(project.links).filter(link => link.url);
    const isLogo = project.image_style === 'logo';
    const gallery = galleryOf(project.gallery, project.name);
    const slug = slugify(project.name || project._file);
    // Card image: the chosen image, else the first photo or video frame in the gallery.
    const cardImage = project.image
      ? assetPath(project.image, isLogo ? 'c_limit,w_900' : 'c_fill,g_auto,ar_16:10,w_960')
      : gallery.find(item => item.thumb)?.thumb || '';
    const coverImage = project.image
      ? assetPath(project.image, isLogo ? 'c_limit,w_900' : 'c_limit,w_1800')
      : gallery.find(item => item.type === 'image')?.src || '';
    const description = project.description || project.summary;
    return {
      ...project,
      slug,
      href: `/projects/${slug}/`,
      categories,
      categoryKeys: categories.join(' '),
      categoryLabel: categories.map(key => CATEGORIES[key]).join(' · '),
      categoryList: categories.map(key => CATEGORIES[key]),
      isLogo: isLogo && Boolean(project.image),
      imageSrc: cardImage,
      coverSrc: coverImage,
      imageAlt: project.image_alt || gallery[0]?.alt || project.name,
      gallery,
      galleryCount: gallery.length,
      galleryLabel: galleryLabel(gallery),
      galleryJson: galleryJson(gallery),
      files: filesOf(project),
      tags: filled(project.tags),
      highlights: filled(project.highlights),
      description,
      descriptionParas: paragraphs(description),
      links,
      mainLink: links[0] || null,
      linkShort: links[0] ? shortUrl(links[0].url) : '',
      startYear: firstYear(project.year)
    };
  });
projects.forEach((project, index) => {
  project.prev = projects[(index - 1 + projects.length) % projects.length];
  project.next = projects[(index + 1) % projects.length];
  project.more = [1, 2, 3].map(step => projects[(index + step) % projects.length]).filter(other => other !== project);
});
const projectByName = new Map(projects.map(project => [project.name.trim().toLowerCase(), project]));

const socials = filled(profile.socials).filter(item => item.url).map(item => ({
  ...item,
  network: SOCIAL_LABELS[item.network] ? item.network : 'web',
  label: item.label || SOCIAL_LABELS[item.network] || 'Website',
  short: shortUrl(item.url)
}));

const skillGroups = filled(skills.groups).map(group => ({ ...group, skills: filled(group.skills) })).filter(group => group.skills.length);
const certifications = filled(credentials.certifications);
const awards = filled(credentials.awards).map(award => ({
  ...award,
  imageSrc: award.image ? assetPath(award.image, 'c_fill,g_auto,ar_4:3,w_480') : '',
  galleryJson: award.image ? galleryJson(galleryOf([{ media: award.image, caption: award.title }], award.title)) : '',
  highlight: /winner|best|1st|first|gold|fellow/i.test(award.distinction || '')
})).sort((a, b) => firstYear(b.year) - firstYear(a.year));
const languages = filled(credentials.languages);
const interests = filled(credentials.interests);

const KIND = { article: 'Article', interview: 'Interview', talk: 'Talk', podcast: 'Podcast', research: 'Research', video: 'Video' };
const press = readCollection('content/press').filter(item => item.url && item.title)
  .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  .map((item, index) => ({
    ...item, featured: index === 0, kindLabel: KIND[item.kind] || 'Feature', dateLabel: formatDate(item.date),
    source: item.publication || shortUrl(item.url).split('/')[0], imageSrc: item.image ? assetPath(item.image, 'c_fill,g_auto,ar_4:3,w_800') : ''
  }));

// Numbers worked out from the content: hero stats and the impact band.
const firstJob = Math.min(...experience.map(job => firstYear(job.start)).filter(Boolean));
const years = Number.isFinite(firstJob) ? new Date().getFullYear() - firstJob : 0;
const companies = new Set(experience.map(job => job.company.trim().toLowerCase())).size;
const technologies = new Set(projects.flatMap(project => project.tags.map(tag => tag.toLowerCase()))).size;
const COUNTED = { years, projects: projects.length, companies, technologies };
const stats = [
  years > 0 && { value: `${years}+`, label: years === 1 ? 'year of experience' : 'years of experience' },
  projects.length && { value: String(projects.length), label: projects.length === 1 ? 'project shipped' : 'projects shipped' },
  companies && { value: String(companies), label: companies === 1 ? 'company' : 'companies' }
].filter(Boolean);
const impactStats = filled(impact.stats).map(stat => {
  const counted = stat.source && stat.source !== 'custom' ? COUNTED[stat.source] : null;
  const raw = counted ?? String(stat.value ?? '').trim();
  const number = Number(String(raw).replace(/,/g, ''));
  return { ...stat, display: Number.isFinite(number) && raw !== '' ? number.toLocaleString('en-US') : raw, count: Number.isFinite(number) && raw !== '' ? number : '' };
}).filter(stat => stat.display !== '' && stat.label);

// Journey: chapters in year order; projects that started that year are linked automatically.
const journey = readCollection('content/journey')
  .filter(item => item.year && item.title)
  .sort((a, b) => String(a.year).localeCompare(String(b.year)) || String(a._file).localeCompare(String(b._file)))
  .map((item, index, list) => {
    const photos = galleryOf(item.photos, `${item.year}: ${item.title}`);
    return {
      ...item,
      id: `journey-${slugify(item.year)}${list.filter(other => other.year === item.year).length > 1 ? `-${index}` : ''}`,
      chapter: pad(index + 1),
      labels: filled(item.labels),
      bodyParas: paragraphs(item.body),
      photos,
      photoCount: photos.length,
      photoLabel: galleryLabel(photos),
      photosJson: galleryJson(photos),
      projects: projects.filter(project => project.startYear === Number(item.year)).map(project => ({ name: project.name, href: project.href }))
    };
  });

const storyPhotos = galleryOf(story.photos, profile.name);
const principles = filled(principlesPage.principles).filter(item => item.title).map(item => {
  const project = item.project ? projectByName.get(item.project.trim().toLowerCase()) : null;
  return { ...item, projectHref: project?.href || '', projectName: project?.name || item.project || '' };
});
// The organisations strip repeats its list so it can scroll seamlessly; repeats are hidden from
// screen readers.
const affiliations = filled(affiliationsPage.items).filter(item => item.name).map(item => ({
  ...item, logoSrc: item.logo ? assetPath(item.logo, 'c_limit,h_160,w_480') : ''
}));
const copies = Math.max(1, Math.ceil(10 / Math.max(1, affiliations.length)));
const affiliationHalf = Array.from({ length: copies }, () => affiliations).flat();
const affiliationTrack = [...affiliationHalf, ...affiliationHalf].map((item, index) => ({ ...item, copy: index >= affiliations.length }));

const visible = page => page && page.visible !== false;
const show = {
  story: visible(story) && (story.lead || filled(story.paragraphs).length > 0),
  journey: journey.length > 0,
  experience: experience.length > 0,
  impact: visible(impact) && impactStats.length > 0,
  projects: projects.length > 0,
  principles: visible(principlesPage) && Boolean(principlesPage.quote || principles.length),
  skills: skillGroups.length > 0,
  awards: awards.length > 0,
  press: press.length > 0,
  education: education.length > 0 || certifications.length > 0 || languages.length > 0,
  affiliations: visible(affiliationsPage) && affiliations.length > 0
};
// Education alternates its background with whatever comes before it.
show.educationAlt = !(show.awards && !show.press);
// Section numbers follow what's shown: "01 / About", "02 / Journey"…
const ORDER = ['about', 'journey', 'experience', 'projects', 'principles', 'skills', 'awards', 'press', 'education', 'affiliations', 'contact'];
const shownOrder = ORDER.filter(key => key === 'about' || key === 'contact' || show[key]);
const num = Object.fromEntries(shownOrder.map((key, index) => [key, pad(index + 1)]));

const fileName = String(resumePage.file_name || slugify(profile.name) || 'resume').replace(/[^A-Za-z0-9-]/g, '');
const downloads = {
  resume: { href: '/resume.pdf', file: `${fileName}-Resume.pdf`, page: '/resume/' },
  cv: { href: '/cv.pdf', file: `${fileName}-CV.pdf`, page: '/cv/' }
};

const currentJob = experience.find(job => job.current);
const person = {
  '@type': 'Person', name: profile.name, jobTitle: profile.headline, url: SITE_URL,
  ...(profile.photo ? { image: absolute(profile.photo) } : {}),
  ...(profile.location ? { address: profile.location } : {}),
  ...(currentJob ? { worksFor: { '@type': 'Organization', name: currentJob.company } } : {}),
  alumniOf: education.map(school => ({ '@type': 'EducationalOrganization', name: school.school })),
  sameAs: socials.map(item => item.url)
};
// Structured data for search engines; "<" escaped so it can't end the script.
const ldJson = data => JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
const contactReasons = filled(home.contact?.reasons);
const globals = {
  site: { ...settings, url: SITE_URL, api_url: API_BASE, analytics_url: ANALYTICS_URL, contact_endpoint: API_BASE ? `${API_BASE}/api/public/contact` : '' },
  profile: {
    ...profile,
    roles: filled(profile.roles),
    firstName: String(profile.name || '').split(' ')[0],
    initials: String(profile.name || '').split(/\s+/).filter(Boolean).map(word => word[0]).filter(letter => /[A-Z]/i.test(letter)).slice(0, 3).join('').toUpperCase(),
    photoSrc: assetPath(profile.photo, 'c_fill,g_face,w_640,h_640'),
    phoneLink: profile.phone ? `tel:${String(profile.phone).replace(/[^\d+]/g, '')}` : '',
    whatsappLink: profile.whatsapp ? `https://wa.me/${String(profile.whatsapp).replace(/\D/g, '')}` : '',
    currentRole: currentJob ? `${currentJob.role} at ${currentJob.company}` : ''
  },
  socials,
  home,
  stats: home.hero?.show_stats === false ? [] : stats,
  experience,
  education,
  projects,
  projectFilters: Object.entries(CATEGORIES).filter(([key]) => projects.some(project => project.categories.includes(key))).map(([key, label]) => ({ key, label })),
  skillGroups,
  certifications,
  awards,
  languages,
  interests,
  press,
  contactReasons,
  downloads,
  aboutParagraphs: filled(home.about?.paragraphs),
  focus: filled(home.about?.focus),
  story: {
    ...story, paragraphs: filled(story.paragraphs), facts: filled(story.facts).filter(fact => fact.value || fact.label),
    photos: storyPhotos, photoCount: storyPhotos.length, firstPhoto: storyPhotos[0] || null, morePhotos: storyPhotos.slice(1),
    photosJson: galleryJson(storyPhotos)
  },
  journey,
  journeyRange: journey.length > 1 ? `${journey[0].year} — ${journey[journey.length - 1].year}` : '',
  impact: { ...impact, stats: impactStats },
  principles: { ...principlesPage, items: principles },
  affiliations: { ...affiliationsPage, items: affiliations, track: affiliationTrack, duration: Math.max(24, affiliationHalf.length * 3.4) },
  show,
  num
};

// ---------------------------------------------------------------- template helpers

helpers.asset = ([value, transform]) => assetPath(value, transform);
// Root-relative URL of a cache-busted file: {{ v "css/site.css" }} → /css/site.css?v=1a2b3c4d
const versions = {};
for (const file of ['css/site.css', 'css/resume.css', 'js/site.js']) {
  versions[file] = existsSync(file) ? createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 8) : '0';
}
helpers.v = ([file]) => `/${file}?v=${versions[file] ?? '0'}`;

// ---------------------------------------------------------------- pages

// Editor notes in <!-- --> comments stay in the source but are left out of published pages.
const stripComments = html => html.replace(/[ \t]*<!--[\s\S]*?-->[ \t]*\n?/g, '');
// {{> name }} includes src/partials/name.html (shared header, footer, icons…).
const withPartials = html => html.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, name) => withPartials(stripComments(readFileSync(`src/partials/${name}.html`, 'utf8'))));
// Root paths as paths relative to each page ("/css/" → "../css/" from /resume/), so pages work on
// any host, in a sub-folder, and straight from the disk (which is how the PDFs are printed). The
// 404 page is served at any address, so it keeps root paths.
const relativise = (html, file) => {
  if (file === '404.html') return html;
  const depth = file.split('/').length - 1;
  const up = depth ? '../'.repeat(depth) : './';
  return html
    .replace(/(\s(?:href|src|action|poster)=")\/(?!\/)/g, `$1${up}`)
    .replace(/("(?:src|poster)":")\/(?!\/)/g, `$1${up}`); // gallery JSON for the viewer
};
// Cloudinary: automatic format and quality, unless a URL already sets them.
const TRANSFORM = '(?:a|ac|af|ar|b|bo|br|c|co|cs|d|dl|dn|dpr|du|e|eo|f|fl|fn|fps|g|h|if|ki|l|o|p|pg|q|r|so|sp|t|u|vc|vs|w|x|y|z)_[^,/\\s"\'<>]+';
const CLOUDINARY = new RegExp(`(https://res\\.cloudinary\\.com/[^/\\s"'<>]+/(?:image|video)/upload/)((?:${TRANSFORM}(?:,${TRANSFORM})*/)*)`, 'g');
const optimiseCloudinary = html => html.replace(CLOUDINARY, (_, base, transforms) =>
  /(?:^|[,/])[fq]_/.test(transforms) ? base + transforms : `${base}${transforms}f_auto,q_auto/`);

const socialImage = absolute(home.seo?.image || profile.photo);
const seoTitle = plain(home.seo?.title) || `${profile.name} — ${profile.headline}`;
const description = plain(home.seo?.description) || plain(profile.tagline);
const resumeVariant = variant => {
  const isCv = variant === 'cv';
  const limits = resumePage.resume || {};
  const maxHighlights = Number(limits.max_highlights) || 99;
  const take = list => (isCv ? list : list.filter(item => item.on_resume !== false));
  return {
    variant,
    isCv,
    siteShort: shortUrl(SITE_URL),
    // A résumé lists professional profiles only; the CV lists them all.
    socials: isCv ? socials : socials.filter(item => ['linkedin', 'github', 'web', 'blog'].includes(item.network)),
    title: isCv ? 'Curriculum Vitae' : 'Résumé',
    showPhoto: Boolean(profile.photo && (isCv ? resumePage.cv?.show_photo !== false : resumePage.resume?.show_photo)),
    summary: resumePage.summary || '',
    jobs: take(experience).map(job => ({ ...job, highlights: isCv ? job.highlights : job.highlights.slice(0, maxHighlights) })),
    projects: isCv ? projects : take(projects).slice(0, Number(limits.max_projects) || 4),
    schools: take(education),
    certifications: take(certifications),
    awards: take(awards),
    languages,
    interests: isCv ? interests : [],
    download: downloads[variant],
    other: downloads[isCv ? 'resume' : 'cv'],
    otherTitle: isCv ? 'Résumé' : 'CV'
  };
};

const pages = [
  { source: 'src/index.html', file: 'index.html', path: '/', data: { seo: { title: seoTitle, description }, navBase: '', ld: ldJson(person) } },
  ...projects.map(project => ({
    source: 'src/project.html', file: `projects/${project.slug}/index.html`, path: `/projects/${project.slug}/`,
    data: {
      project, navBase: '/', pageImage: absolute(project.image || project.gallery.find(item => item.type === 'image')?.src?.replace(/^\//, '') || ''),
      seo: { title: `${project.name} — ${profile.name}`, description: plain(project.summary) || description },
      ld: ldJson({ '@type': 'CreativeWork', name: project.name, description: plain(project.summary), url: `${SITE_URL}/projects/${project.slug}/`, author: person, keywords: project.tags.join(', '), ...(project.year ? { dateCreated: String(project.startYear || project.year) } : {}) })
    }
  })),
  { source: 'src/resume.html', file: 'resume/index.html', path: '/resume/', data: { doc: resumeVariant('resume'), seo: { title: `${profile.name} — Résumé`, description } } },
  { source: 'src/resume.html', file: 'cv/index.html', path: '/cv/', data: { doc: resumeVariant('cv'), seo: { title: `${profile.name} — Curriculum Vitae`, description } } },
  { source: 'src/404.html', file: '404.html', path: null, data: { navBase: '/', seo: { title: `Page not found — ${profile.name}`, description: 'The page you requested could not be found.' } } }
];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const templates = {};
for (const page of pages) {
  templates[page.source] ||= compile(withPartials(stripComments(await readFile(page.source, "utf8"))));
  let html = templates[page.source]({
    ...globals,
    ...page.data,
    route: { path: page.path || '' },
    canonical: page.path ? `${SITE_URL}${page.path}` : '',
    socialImage: page.data.pageImage || socialImage
  });
  html = relativise(optimiseCloudinary(html), page.file);
  await mkdir(path.dirname(path.join(OUT, page.file)), { recursive: true });
  await writeFile(path.join(OUT, page.file), html);
}

// Static files.
for (const item of ['css', 'js', 'images', 'favicon.svg', 'favicon.ico', '.nojekyll']) {
  if (existsSync(item)) await cp(item, path.join(OUT, item), { recursive: true });
}
await writeFile(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter(page => page.path).map(page => `  <url><loc>${SITE_URL}${page.path}</loc></url>`).join('\n')}
</urlset>
`);
await writeFile(path.join(OUT, 'robots.txt'), `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`);
// Which content the live site was built from: the admin compares it with the latest revision, and
// the workflow uses it to decide whether a rebuild is needed.
await writeFile(path.join(OUT, 'build.json'), JSON.stringify({ revision: source.revision, builtAt: new Date().toISOString(), source: API_URL ? 'api' : 'files' }) + '\n');
console.log(`Built ${pages.length} pages into _site/ (${experience.length} jobs, ${projects.length} projects, ${journey.length} journey chapters, ${education.length} schools).`);

// ---------------------------------------------------------------- PDFs

const run = promisify(execFile);
async function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']) {
    try { return (await run('which', [name])).stdout.trim(); } catch { /* try the next one */ }
  }
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return existsSync(mac) ? mac : '';
}

// Chrome stamps the time into each PDF; a fixed stamp keeps unchanged PDFs byte-identical.
const steadyPdf = buffer => {
  const text = buffer.toString('latin1').replace(/\/(CreationDate|ModDate) ?\(D:[^)]*\)/g, (match) => {
    const value = match.slice(match.indexOf('(') + 1, -1);
    return match.replace(value, 'D:20000101000000Z'.padEnd(value.length, ' ').slice(0, value.length));
  });
  return Buffer.from(text, 'latin1');
};

// Hosts without Chrome (e.g. a Render static site) copy the PDFs from the main site instead,
// which GitHub Actions prints on every build.
async function copyPdfsFromMainSite() {
  const from = String(process.env.PDF_SOURCE_URL || SITE_URL).replace(/\/+$/, '');
  let copied = 0;
  for (const name of ['resume.pdf', 'cv.pdf']) {
    try {
      const response = await fetch(`${from}/${name}`, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await writeFile(path.join(OUT, name), Buffer.from(await response.arrayBuffer()));
      copied++;
    } catch (error) {
      console.warn(`Could not copy ${name} from ${from}: ${error.message}`);
    }
  }
  return copied;
}

const chrome = await findChrome();
if (!chrome && process.env.GITHUB_ACTIONS) {
  throw new Error('Chrome is needed to print resume.pdf and cv.pdf. Install it or set CHROME_PATH.');
} else if (!chrome) {
  const copied = await copyPdfsFromMainSite();
  console.warn(copied === 2
    ? `Chrome not found: copied resume.pdf and cv.pdf from ${process.env.PDF_SOURCE_URL || SITE_URL}.`
    : 'Chrome not found, so resume.pdf and cv.pdf were not printed. Install Google Chrome or set CHROME_PATH.');
} else {
  const print = async (variant, out, fit) => {
    await run(chrome, [
      '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--no-first-run',
      '--no-pdf-header-footer', '--print-to-pdf-no-header', '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=15000', `--print-to-pdf=${out}`,
      pathToFileURL(path.join(OUT, variant, 'index.html')).href + `?pdf=1${fit ? `&fit=${fit}` : ''}`
    ], { timeout: 120_000 });
    return readFile(out);
  };
  const pageCount = pdf => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  for (const variant of ['resume', 'cv']) {
    const out = path.join(OUT, `${variant}.pdf`);
    const tmp = `${out}.tmp`;
    let pdf = await print(variant, tmp, 0);
    // The résumé should be one page: if it runs over, print again with tighter spacing.
    for (let fit = 1; variant === 'resume' && fit <= 3 && pageCount(pdf) > 1; fit++) pdf = await print(variant, tmp, fit);
    if (variant === 'resume' && pageCount(pdf) > 1) console.warn(`The résumé is ${pageCount(pdf)} pages. To fit one page, lower the bullets per job or the number of projects (Admin → Résumé & CV).`);
    await writeFile(out, steadyPdf(pdf));
    await rm(tmp, { force: true });
  }
  const resumePages = pageCount(await readFile(path.join(OUT, 'resume.pdf')));
  console.log(`Printed resume.pdf and cv.pdf (résumé: ${resumePages} page${resumePages === 1 ? '' : 's'}).`);
}
