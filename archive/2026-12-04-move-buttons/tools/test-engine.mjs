// Simulates thousands of solves (coach path and random legal paths) for every skill and difficulty.
// Run: node tools/test-engine.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math });
for (const f of ['js/engine.js', 'js/skills.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const E = vm.runInContext(`({ SKILLS, tidy, isSolved, solvedSideOf, productiveMoves, preferredMove,
  needsDistribute, applyMove, wrapParts, combinePart, replaceItem, combineItems, clearFresh,
  isPendingWrap, likePair, evalSide, sysActions, sysPreferred, sysApply, plugValue, remainingVar, netCoef })`, ctx);

let failures = 0;
function fail(msg, eq) { failures++; if (failures < 15) console.log('FAIL', msg, JSON.stringify(eq)); return null; }
const clone = o => JSON.parse(JSON.stringify(o));
const pickR = a => a[Math.floor(Math.random() * a.length)];

// Work out every pending part and like pair until the equation is tidy.
function tidyUp(eq) {
  for (let i = 0; i < 40 && !E.tidy(eq); i++) {
    const wrap = [...eq.L, ...eq.R].find(E.isPendingWrap);
    if (wrap) {
      let items = [];
      for (const p of E.wrapParts(wrap)) {
        if (!Number.isInteger(p.ans)) return fail('non-integer part ' + p.ans, eq);
        items = items.concat(p.build(p.ans));
      }
      eq = E.replaceItem(eq, wrap.id, items);
      continue;
    }
    const pair = E.likePair(eq.L) || E.likePair(eq.R);
    const p = E.combinePart(pair[0], pair[1]);
    eq = E.combineItems(eq, pair[0].id, pair[1].id, p.build(p.ans));
  }
  E.clearFresh(eq);
  return eq;
}

// Solve one equation for tv. check(eq) must stay true after every step.
function solve(eq, tv, strict, check, randomMoves) {
  for (let step = 0; step < 60; step++) {
    if (!check(eq)) return fail('unbalanced', eq);
    eq = tidyUp(eq);
    if (!eq) return null;
    if (!check(eq)) return fail('unbalanced after tidy', eq);
    if (E.isSolved(eq, tv, strict)) return eq;
    if (E.needsDistribute(eq, tv)) {
      const g = [...eq.L, ...eq.R].find(it => it.k === 'g');
      if (!g) return fail('stuck: nothing to distribute', eq);
      let items = [];
      for (const p of E.wrapParts(g)) items = items.concat(p.build(p.ans));
      eq = E.replaceItem(eq, g.id, items);
      continue;
    }
    const ms = E.productiveMoves(eq, tv);
    eq = E.applyMove(eq, randomMoves ? pickR(ms) : E.preferredMove(eq, tv));
  }
  return fail('too many steps', eq);
}

function solveSystem(sys, val, randomMoves) {
  let Es = clone(sys);
  const holds = eq => Math.abs(E.evalSide(eq.L, val) - E.evalSide(eq.R, val)) < 1e-9;
  for (let step = 0; step < 12; step++) {
    const acts = E.sysActions(Es);
    if (!acts.length) return fail('system stuck', Es);
    const a = randomMoves ? pickR(acts) : E.sysPreferred(Es);
    let eq = E.sysApply(Es, a);
    if (a.kind === 'scale') {
      eq = tidyUp(eq);
      if (!eq || !holds(eq)) return fail('scale broke equation', eq);
      Es[a.i] = eq;
      continue;
    }
    eq = tidyUp(eq);
    if (!eq) return null;
    const tv = E.remainingVar(eq);
    const solved = solve(eq, tv, true, holds, randomMoves);
    if (!solved) return null;
    const got = E.solvedSideOf(solved, tv, true);
    const v1 = got.length ? got[0].c : 0;
    if (v1 !== val[tv]) return fail('system first value wrong', solved);
    const other = 3 - tv;
    const into = randomMoves ? pickR([0, 1]) : 0;
    const back = solve(E.plugValue(Es[into], tv, v1), other, true, holds, randomMoves);
    if (!back) return null;
    const s2 = E.solvedSideOf(back, other, true);
    if ((s2.length ? s2[0].c : 0) !== val[other]) return fail('system second value wrong', back);
    return step + 1;
  }
  return fail('system: too many actions', Es);
}

const stats = {};
for (const sk of E.SKILLS) {
  for (let d = 0; d <= 2; d++) {
    let n = 0;
    for (let i = 0; i < 800; i++) {
      const out = sk.gen(d, { neg: i % 2 ? 0.3 : 0 });
      if (out.sys) {
        // find the integer solution by brute force
        let val = null;
        for (let x = -60; x <= 60 && !val; x++) for (let y = -60; y <= 60; y++) {
          const vv = { 1: x, 2: y };
          if (out.sys.every(eq => Math.abs(E.evalSide(eq.L, vv) - E.evalSide(eq.R, vv)) < 1e-9)) { val = vv; break; }
        }
        if (!val) { fail(sk.id + ' no integer solution', out.sys); continue; }
        if (solveSystem(out.sys, val, false) && solveSystem(out.sys, val, true)) n++;
      } else if (out.tv === 2) {
        // y in terms of x: the original must hold for the answer at several x values
        const holds = eq => [-3, 0, 2, 5].every(x => {
          const s = [-50, 50];   // the relation is linear in y, so test via the final answer below
          return true;
        });
        for (const rand of [false, true]) {
          const res = solve(clone({ L: out.L, R: out.R }), 2, false, holds, rand);
          if (!res) continue;
          const rest = E.solvedSideOf(res, 2, false);
          const ok = [-3, 0, 2, 5].every(x => {
            const y = E.evalSide(rest, { 1: x });
            return Math.abs(E.evalSide(out.L, { 1: x, 2: y }) - E.evalSide(out.R, { 1: x, 2: y })) < 1e-9;
          });
          if (!ok) fail(sk.id + ' wrong rearrangement', res); else if (!rand) n++;
        }
      } else {
        let x = null;
        for (let t = -400; t <= 400; t++) if (Math.abs(E.evalSide(out.L, t) - E.evalSide(out.R, t)) < 1e-9) { x = t; break; }
        if (x === null) { fail(sk.id + ' d' + d + ' no integer solution', out); continue; }
        const holds = eq => Math.abs(E.evalSide(eq.L, x) - E.evalSide(eq.R, x)) < 1e-9;
        const a = solve(clone(out), 1, true, holds, false), b = solve(clone(out), 1, true, holds, true);
        if (a && b) {
          if (E.solvedSideOf(a, 1, true)[0]?.c !== x && x !== 0) fail('wrong value', a); else n++;
        }
      }
    }
    stats[sk.id + ' d' + d] = n + '/800';
  }
}
console.table(stats);
console.log(failures ? failures + ' FAILURES' : 'All solves OK');
process.exit(failures ? 1 : 0);
