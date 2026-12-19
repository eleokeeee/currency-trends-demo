import { readFile, writeFile, mkdir } from 'node:fs/promises';

// The canvas application is the editable source. Cloudflare serves its export.
const source = new URL('../.github/extensions/currency-trends-wireframe/app.html', import.meta.url);
const output = new URL('../public/index.html', import.meta.url);
const html = await readFile(source, 'utf8');
if (!html.includes('Demo data only.') || !html.includes('function chartLimit(')) {
  throw new Error('The source does not appear to be the corrected demo application.');
}
await mkdir(new URL('../public/', import.meta.url), { recursive: true });
await writeFile(output, html);
console.log('Exported the currency demo to public/index.html');
