// Imports ../content/**/*.json into the database. By default only items the database has never had
// (the server does this on every start). With --overwrite, the files replace what's in the
// database — use it to restore a backup.
//   npm run import-content [-- --overwrite]
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { REPO_DIR } from '../lib/config.mjs';
import { db } from '../lib/db.mjs';
import { store } from '../lib/store.mjs';

await db.init();
if (!process.argv.includes('--overwrite')) {
  console.log(`Imported ${await store.seed()} new items.`);
} else {
  let count = 0;
  const walk = async dir => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.name.endsWith('.json')) continue;
      const file = 'content/' + path.relative(path.join(REPO_DIR, 'content'), full).split(path.sep).join('/');
      const data = JSON.parse(await readFile(full, 'utf8'));
      const current = await db.content.get(file);
      await store.write(file, data, { sha: current ? current.sha : undefined, author: { email: 'import' } });
      count++;
    }
  };
  await walk(path.join(REPO_DIR, 'content'));
  console.log(`Restored ${count} items from content/.`);
}
await db.close();
