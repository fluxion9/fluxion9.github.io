// Runs after `npm install`: builds the admin app (client/ → client/dist) so hosts whose build step
// is only `npm install` (e.g. an existing Render service) serve the latest app without any change.
// Skip with SKIP_CLIENT_BUILD=1.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const client = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'client');
if (process.env.SKIP_CLIENT_BUILD || !existsSync(path.join(client, 'package.json'))) process.exit(0);
const run = command => execSync(command, { cwd: client, stdio: 'inherit' });
run('npm install --include=dev --no-audit --no-fund');
run('npm run build');
