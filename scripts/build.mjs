import { cp, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await mkdir(dist, { recursive: true });
// Explicit public entries keep the functions, tests and dependency tree outside the website.
for (const name of ['index.html', 'css', 'js', 'data', 'assets']) {
    await cp(new URL(name, root), new URL(name, dist), { recursive: true });
}
