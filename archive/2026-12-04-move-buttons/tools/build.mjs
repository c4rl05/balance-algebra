// Bundles the app into one self-contained page: dist/balance.html (page content for a claude.ai artifact).
// Run: node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const css = read('css/app.css');
const js = ['js/engine.js', 'js/skills.js', 'js/progress.js', 'js/ui.js'].map(read).join('\n');
const fonts = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600..800&family=Lexend:wght@400;500;600&family=STIX+Two+Text:ital,wght@0,400;0,600;1,400&display=swap';

const page = `<title>Balance Algebra</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="darkreader-lock">
<link rel="stylesheet" href="${fonts}">
<style>
${css}
</style>
<div id="app"></div>
<script>
${js}
</script>
`;

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/balance.html'), page);
console.log('Wrote dist/balance.html', (page.length / 1024).toFixed(1) + ' KB');
