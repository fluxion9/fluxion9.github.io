// Writes every content item from the database to ../content/ (a backup you can commit), including
// hidden items. Uses the same environment as the server (admin-app/.env).
//   npm run export-content
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { REPO_DIR } from '../lib/config.mjs';
import { db } from '../lib/db.mjs';
import { store, toJson } from '../lib/store.mjs';

await db.init();
const entries = await store.all();
for (const [file, data] of Object.entries(entries)) {
  const target = path.join(REPO_DIR, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, toJson(data));
}
console.log(`Exported ${Object.keys(entries).length} items to ${path.join(REPO_DIR, 'content')}.`);
await db.close();
