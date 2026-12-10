import { access, cp, mkdir } from 'node:fs/promises';

const pages = [
  'index', 'services', 'solutions', 'work', 'about', 'insights',
  'contact', 'privacy-policy', 'refund-policy',
];

await Promise.all(pages.map(page => access(new URL(`../site/${page}.html`, import.meta.url))));
const output = new URL('../dist/', import.meta.url);
await mkdir(output, { recursive: true });
await cp(new URL('../site/', import.meta.url), output, { recursive: true });

console.log(`Built ${pages.length} static pages in dist.`);
