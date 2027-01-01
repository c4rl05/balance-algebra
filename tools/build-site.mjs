// Collects the static site into dist/site for hosting (Cloudflare Pages).
// Run: node tools/build-site.mjs, then: npx wrangler pages deploy dist/site --project-name balance-algebra --branch main
// (balance-algebra.pages.dev)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist/site');
fs.rmSync(out, { recursive: true, force: true });
for (const f of ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'css', 'js']) {
  fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
}
// Always check for a newer version, so the iPad picks up updates right away.
fs.writeFileSync(path.join(out, '_headers'), '/*\n  Cache-Control: no-cache\n');
console.log('Wrote dist/site');
