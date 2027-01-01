// Checks written-work marking for every skill: worked solutions pass, wrong lines never do.
// Run: node tools/test-paper.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math });
for (const f of ['js/engine.js', 'js/skills.js', 'js/paper.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const P = vm.runInContext('({ SKILLS, parseLine, eqText, workedSteps, linesNeeded, pageMissing, firstWrong, lineHolds, answersIn })', ctx);

let failures = 0;
const fail = (id, msg, x) => { if (failures++ < 15) console.log('FAIL', id, msg, x); };
const stats = {};

for (const sk of P.SKILLS) for (let d = 0; d <= 2; d++) {
  let steps = 0, need = 0;
  for (let i = 0; i < 500; i++) {
    const pr = sk.gen(d, { neg: i % 2 ? 0.3 : 0 });
    const text = (pr.sys || [pr]).map(P.eqText).join(' & ');
    const worked = P.workedSteps(pr);
    const lines = worked.map(s => P.parseLine(P.eqText(s.eq)));
    if (lines.some(l => !l)) { fail(sk.id, 'unreadable line', text); continue; }
    const w = P.firstWrong(pr, lines);
    if (w >= 0) fail(sk.id, 'true line marked wrong', text + ' :: ' + P.eqText(lines[w]));
    const miss = P.pageMissing(pr, lines);
    if (miss) fail(sk.id, 'full solution refused: ' + miss, text + ' :: ' + lines.map(P.eqText).join(' ; '));
    // Copying the problem down first, as on paper, is fine.
    if (P.firstWrong(pr, (pr.sys || [pr]).map(e => P.parseLine(P.eqText(e))).concat(lines)) >= 0) fail(sk.id, 'copied problem marked wrong', text);
    // Any wrong number must be caught.
    const last = lines[lines.length - 1];
    for (const off of [-3, -1, 1, 2]) {
      const bad = P.parseLine(P.eqText(last) + (off < 0 ? off : '+' + off));
      if (P.lineHolds(pr, bad)) fail(sk.id, 'wrong line accepted', text + ' :: ' + P.eqText(bad));
    }
    // Jumping straight to the answer is refused when the problem takes more than one step.
    if (worked.length > 1 && !P.pageMissing(pr, [last])) fail(sk.id, 'answer alone accepted', text);
    steps += worked.length; need += P.linesNeeded(pr);
  }
  stats[sk.id + ' d' + d] = { 'worked lines': steps / 500, 'lines needed': need / 500 };
}

const reads = { 'x=5': 1, '2(x+3)=x+10': 1, 'x/3=4': 1, '(x+2)/3=-4': 1, '-x+3=8': 1, '3x+5-5=20-5': 1, 'x--2=5': 1, '-2(x-1)/2=4': 1,
  'x/3*3=4*3': 1, '3*x=12': 1, '2*(x+1)=8': 1, 'x*x=4': 0, 'x=': 0, '=5': 0, 'x5=2': 0, 'x=5=5': 0, '2(x=4': 0, 'x/0=1': 0, '3+=x': 0, 'x': 0, '': 0 };
for (const [t, ok] of Object.entries(reads)) if (!!P.parseLine(t) !== !!ok) fail('parse', ok ? 'should read' : 'should not read', t);

console.table(stats);
console.log(failures ? failures + ' FAILURES' : 'All written work OK');
process.exit(failures ? 1 : 0);
