// Writes one color scheme from design/schemes.json into css/app.css (light, dark, and the explicit dark toggle).
// Run: node tools/apply-scheme.mjs "Navy & Marigold"      (no name: list the schemes)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const schemes = JSON.parse(fs.readFileSync(path.join(root, 'design/schemes.json'), 'utf8'));
const name = process.argv[2];
if (!name || !schemes[name]) {
  console.log('Schemes:\n  ' + Object.keys(schemes).join('\n  '));
  process.exit(name ? 1 : 0);
}
const block = (vars, indent) => Object.entries(vars).map(([k, v]) => `${indent}--${k}: ${v};`).join('\n');
const { light, dark } = schemes[name];
const out = `/* colors:start (written by tools/apply-scheme.mjs) — scheme: ${name} */
:root {
${block(light, '  ')}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
${block(dark, '    ')}
    color-scheme: dark;
  }
}
:root[data-theme="dark"] {
${block(dark, '  ')}
  color-scheme: dark;
}
/* colors:end */`;

const file = path.join(root, 'css/app.css');
const css = fs.readFileSync(file, 'utf8');
const next = css.replace(/\/\* colors:start[\s\S]*?\/\* colors:end \*\//, out);
fs.writeFileSync(file, next);
console.log('Applied scheme:', name);
