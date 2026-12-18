// The website's content, stored in MongoDB (lib/db.mjs → `content`). Each page or item is one
// document keyed by its path — content/profile.json, content/projects/boqbox.json — so the
// routes, the schema and the website's build all speak the same language, and a backup is just
// those paths written to disk (scripts/export-content.mjs).
//
// Every read returns a `sha` (a hash of the data). Saves must send the sha they read; if the item
// has changed since (another editor saved it), the save is refused with a conflict instead of
// overwriting their work. Every save, creation and deletion bumps the content revision, which the
// website compares with the revision it was built from to know when to rebuild.
//
// On start, anything in the repository's content/ folder that the database has never had is
// imported (the first deploy imports everything; later, new pages added to the repository appear).
// Deleted items are kept as tombstones, so they are never imported again.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { REPO_DIR } from './config.mjs';
import { db } from './db.mjs';

export class ConflictError extends Error {
  constructor(message = 'This item was changed by someone else since you opened it. Reload to see their version.') { super(message); this.status = 409; }
}
export class NotFoundError extends Error {
  constructor(message = 'Not found.') { super(message); this.status = 404; }
}

// Only content/…json paths exist.
const ALLOWED = /^content\/[a-z0-9_-]+(\/[a-z0-9_-]+)*\.json$/i;
export function assertAllowedPath(file) {
  if (typeof file !== 'string' || file.includes('..') || !ALLOWED.test(file)) {
    throw Object.assign(new Error(`“${file}” is not a content address.`), { status: 400 });
  }
}

export const toJson = data => JSON.stringify(data, null, 2) + '\n';
const shaOf = data => createHash('sha1').update(toJson(data)).digest('hex');
const dirOf = file => file.slice(0, file.lastIndexOf('/'));
const parse = content => {
  if (typeof content !== 'string') return content;
  try { return JSON.parse(content); }
  catch { throw Object.assign(new Error('That isn’t valid content.'), { status: 400 }); }
};

export const store = {
  backend: 'mongodb',

  async read(file) {
    assertAllowedPath(file);
    const doc = await db.content.get(file);
    if (!doc) throw new NotFoundError(`${file} does not exist.`);
    return { content: toJson(doc.data), data: doc.data, sha: doc.sha, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy };
  },
  // Items in a folder, with their data (one query).
  async list(dir) {
    if (!/^content\/[a-z0-9_/-]+$/i.test(dir)) throw Object.assign(new Error('Invalid folder.'), { status: 400 });
    return (await db.content.list(dir)).map(doc => ({
      name: doc.path.slice(dir.length + 1), path: doc.path, sha: doc.sha, data: doc.data, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy
    }));
  },
  // `sha` undefined = create (fails if it exists); otherwise update only if unchanged since read.
  async write(file, content, { sha, author } = {}) {
    assertAllowedPath(file);
    const data = parse(content);
    const fields = { dir: dirOf(file), data, sha: shaOf(data), updatedAt: new Date(), updatedBy: author?.email || '' };
    const ok = sha === undefined ? await db.content.create(file, fields) : await db.content.update(file, sha, fields);
    if (!ok) throw new ConflictError(sha === undefined ? `${file} already exists.` : undefined);
    await db.meta.bump(fields.updatedBy);
    return { sha: fields.sha };
  },
  async remove(file, { sha, author } = {}) {
    assertAllowedPath(file);
    if (!(await db.content.remove(file, sha, author?.email || ''))) {
      if (!(await db.content.get(file))) throw new NotFoundError();
      throw new ConflictError();
    }
    await db.meta.bump(author?.email || '');
  },
  // Every live document: { 'content/profile.json': data, … }.
  async all() {
    return Object.fromEntries((await db.content.all()).map(doc => [doc.path, doc.data]));
  },
  revision: () => db.meta.get(),

  // Imports content/**/*.json from the repository that the database has never had.
  async seed({ from = path.join(REPO_DIR, 'content') } = {}) {
    if (!existsSync(from)) return 0;
    const known = new Set(await db.content.paths());
    const files = [];
    const walk = async dir => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.endsWith('.json')) files.push(full);
      }
    };
    await walk(from);
    let added = 0;
    for (const full of files.sort()) {
      const file = 'content/' + path.relative(from, full).split(path.sep).join('/');
      if (!ALLOWED.test(file) || known.has(file)) continue;
      let data;
      try { data = JSON.parse(await readFile(full, 'utf8')); }
      catch (error) { console.warn(`Skipped ${file}: ${error.message}`); continue; }
      if (await db.content.create(file, { dir: dirOf(file), data, sha: shaOf(data), updatedAt: new Date(), updatedBy: 'import' })) added++;
    }
    if (added) await db.meta.bump('import');
    return added;
  }
};
