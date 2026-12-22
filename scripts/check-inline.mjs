import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!match) throw new Error('Missing game module');
const result = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: match[1], stdio: ['pipe', 'inherit', 'inherit'] });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
JSON.parse(html.match(/<script id="station-content-fallback" type="application\/json">([\s\S]*?)<\/script>/)[1]);
