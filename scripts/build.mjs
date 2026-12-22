import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { optimize } from 'svgo';

const dest = new URL('../dist/', import.meta.url);
await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
for (const entry of ['index.html', 'sw.js', 'realtime-config.js', 'FONT-LICENSES.txt', 'data', 'css', 'js', 'assets']) {
  await cp(new URL(`../${entry}`, import.meta.url), new URL(entry, dest), { recursive: true });
}
for (const asset of await readdir(new URL('assets/', dest))) {
  if (!asset.endsWith('.svg')) continue;
  const file = new URL(join('assets', asset), dest);
  const source = await readFile(file, 'utf8');
  const result = optimize(source, { multipass: true });
  await writeFile(file, result.data);
}
