// paper.js — reading the lines he writes, checking a finished page, and the worked solutions.

'use strict';

// ---------- reading a written side: 2(x+3)-x/2 ----------
// Only these characters reach here: digits, x y + - * / ( ) and =.
function parseSide(s) {
  let i = 0;
  const bad = () => { throw new Error('unreadable'); };
  const digits = () => { let d = ''; while (/\d/.test(s[i] || '')) d += s[i++]; return d; };

  function side() {
    const items = [];
    while (i < s.length && s[i] !== ')') {
      let sign = 1;
      if (s[i] === '+' || s[i] === '-') {
        if (s[i++] === '-') sign = -1;
        if (s[i] === '-') { sign = -sign; i++; }          // x + −5, x − −5
      } else if (items.length) bad();
      items.push(term(sign));
    }
    return items.length ? items : bad();
  }

  function term(sign) {
    const d = digits(), c = sign * (d ? Number(d) : 1);
    let it;
    if (s[i] === 'x' || s[i] === 'y') it = T(c, VARS.indexOf(s[i++]));
    else if (s[i] === '(') {
      i++;
      const inner = side();
      if (s[i++] !== ')') bad();
      it = G(c, inner);
    } else if (d) it = T(c, 0);
    else bad();
    while (s[i] === '/' || s[i] === '*') {
      const op = s[i++], inner = it.k === 'g' && it.m === 1 ? it.items : [it];
      if (op === '/') it = F(number(), inner);
      else if (it.k === 't' && !it.v && !/^(d+|(-?d+))(?![dxy(])/.test(s.slice(i))) it = G(it.c, [term(1)], true);   // 3 × x
      else it = G(number(), inner, true);
    }
    return it;
  }

  function number() {
    const paren = s[i] === '(';
    if (paren) i++;
    const neg = paren && s[i] === '-';
    if (neg) i++;
    const n = Number(digits());
    if (paren && s[i++] !== ')') bad();
    return n ? (neg ? -n : n) : bad();
  }

  const items = side();
  return i === s.length ? items : bad();
}

// A whole line as an equation, or null when it can't be read.
function parseLine(txt) {
  const p = txt.split('=');
  if (p.length !== 2) return null;
  try { return { L: parseSide(p[0]), R: parseSide(p[1]) }; } catch (e) { return null; }
}

function sideText(items) {
  if (!items.length) return '0';
  return items.map((it, i) => {
    let t;
    if (it.k === 't') t = it.v ? (it.c === 1 ? '' : it.c === -1 ? '-' : it.c) + VARS[it.v] : String(it.c);
    else if (it.k === 'g') t = (it.m === 1 ? '' : it.m === -1 ? '-' : it.m) + '(' + sideText(it.items) + ')';
    else t = '(' + sideText(it.items) + ')/' + (it.d < 0 ? '(' + it.d + ')' : it.d);
    return i && t[0] !== '-' ? '+' + t : t;
  }).join('');
}
function eqText(eq) { return sideText(eq.L) + '=' + sideText(eq.R); }

// ---------- is a line true? ----------
// [a, b, c] for ax + by + c = 0
function linear(eq) {
  const f = (x, y) => evalSide(eq.L, { 1: x, 2: y }) - evalSide(eq.R, { 1: x, 2: y });
  const c = f(0, 0);
  return [f(1, 0) - c, f(0, 1) - c, c];
}
const isZero = n => Math.abs(n) < 1e-7;

// Does this line follow from the problem? Any route is fine as long as the line is true.
function lineHolds(problem, eq) {
  const [a, b, c] = linear(eq);
  if (isZero(a) && isZero(b)) return false;                          // 0 = 0 says nothing
  if (problem.sys) {
    const [p, q] = problem.sys.map(linear);
    const det = p[0] * q[1] - q[0] * p[1];
    const x = (p[1] * q[2] - q[1] * p[2]) / det, y = (p[2] * q[0] - q[2] * p[0]) / det;
    return isZero(a * x + b * y + c);
  }
  const [A, B, C] = linear(problem);
  return isZero(a * B - b * A) && isZero(a * C - c * A) && isZero(b * C - c * B);
}

// Wrong only because one + or − is flipped?
function isSignSlip(problem, eq) {
  return ['L', 'R'].some(s => eq[s].some((it, i) => {
    const e = cloneEq(eq), t = e[s][i];
    if (t.k === 't') t.c = -t.c; else if (t.k === 'g') t.m = -t.m; else t.d = -t.d;
    return lineHolds(problem, e);
  }));
}

// ---------- worked solutions ----------
// Every step answers one of the same few questions, in the same order. That order is the thing to learn.
const ASK = {
  tidy: 'Is there anything to tidy up?',
  both: v => `Is ${VARS[v]} on both sides?`,
  add: v => `Is anything added to ${VARS[v]}, or taken away?`,
  mul: v => `Is anything multiplying or dividing ${VARS[v]}?`,
  sys: 'How can one letter disappear?',
  back: 'Which letter is still missing?',
};

function tidyUp(eq) {
  for (let n = 0; n < 60 && !tidy(eq); n++) {
    const wrap = [...eq.L, ...eq.R].find(isPendingWrap);
    if (wrap) eq = expand(eq, wrap);
    else {
      const [a, b] = likePair(eq.L) || likePair(eq.R), p = combinePart(a, b);
      eq = combineItems(eq, a.id, b.id, p.build(p.ans));
    }
  }
  clearFresh(eq);
  return eq;
}
function expand(eq, it) { return replaceItem(eq, it.id, wrapParts(it).flatMap(p => p.build(p.ans))); }

// Steps from eq to the answer: { eq, kind, ask, why, mv }
function solveSteps(eq, tv, strict) {
  const out = [];
  const add = (kind, ask, why, mv) => out.push({ eq, kind, ask, why, mv });
  for (let n = 0; n < 30; n++) {
    if (!tidy(eq)) { eq = tidyUp(eq); add('tidy', ASK.tidy, 'Yes. Combine the like terms.'); }
    if (isSolved(eq, tv, strict)) break;
    const both = hasVar(eq.L, tv) && hasVar(eq.R, tv);
    const bracket = [...eq.L, ...eq.R].find(it => it.k === 'g');
    if (bracket && (both || needsDistribute(eq, tv))) {
      for (let g = bracket; g; g = [...eq.L, ...eq.R].find(it => it.k === 'g')) eq = expand(eq, g);
      eq = tidyUp(eq);
      add('tidy', ASK.tidy, 'Yes. Multiply out the bracket.');
      continue;
    }
    const mv = preferredMove(eq, tv);
    if (!mv) break;
    eq = tidyUp(applyMove(eq, mv));
    const kind = mv.op !== 'add' ? 'mul' : mv.v === tv ? 'both' : 'add';
    add(kind, ASK[kind](tv), `Yes. ${fmtMoveWords(mv)}.`, mv);
  }
  return out;
}

// The next multiplication that brings one letter to a match: the letter that needs the fewest, smallest ones.
function nextScale(E) {
  const plans = [1, 2].map(v => {
    const c = E.map(eq => netCoef(eq, v));
    if (!c[0] || !c[1]) return null;
    const l = lcm(c[0], c[1]), k = c.map(n => l / Math.abs(n));
    return { l, k, n: k.filter(x => x > 1).length };
  }).filter(Boolean).sort((a, b) => a.n - b.n || a.l - b.l);
  const i = plans[0].k.findIndex(x => x > 1);
  return { kind: 'scale', i, k: plans[0].k[i] };
}

function solveSystemSteps(sys) {
  const E = sys.map(cloneEq), out = [];
  for (let n = 0; n < 6; n++) {
    let a = sysPreferred(E);
    if (a.kind === 'scale') a = nextScale(E);
    const eq = tidyUp(sysApply(E, a));
    const why = a.kind === 'scale' ? `Nothing matches yet. Multiply equation ${a.i + 1} by ${fmtNum(a.k)}.`
      : a.kind === 'subst' ? `Equation ${a.from + 1} says what ${VARS[solvedFor(E[a.from]).v]} equals. Put that into the other one.`
      : a.kind === 'add' ? 'Opposite numbers: add the equations.'
      : `Same numbers: take equation ${a.kind === 'sub' ? '2 away from equation 1' : '1 away from equation 2'}.`;
    out.push({ eq, kind: 'sys', ask: ASK.sys, why });
    if (a.kind === 'scale') { E[a.i] = eq; continue; }
    const v = remainingVar(eq), first = solveSteps(eq, v, true);
    const val = solvedValue(first.length ? first[first.length - 1].eq : eq, v);
    const i = [0, 1].find(j => netCoef(E[j], 3 - v) !== 0);          // an equation that still has the other letter
    const back = tidyUp(plugValue(E[i], v, val));
    return out.concat(first,
      { eq: back, kind: 'sys', ask: ASK.back, why: `${VARS[3 - v]}. Put ${VARS[v]} = ${fmtNum(val)} into equation ${i + 1}.` },
      solveSteps(back, 3 - v, true));
  }
  return out;
}

function workedSteps(problem) {
  if (problem.sys) return solveSystemSteps(problem.sys);
  const tv = problem.tv || 1, eq = { L: problem.L, R: problem.R };
  const steps = solveSteps(eq, tv, tv === 1);
  if (steps.length === 1 && steps[0].mv) {
    // One-step problems: write the move on both sides first, then work it out.
    const s = steps[0];
    return [Object.assign({}, s, { eq: applyMove(eq, s.mv), mv: null }),
      { eq: s.eq, kind: 'tidy', ask: ASK.tidy, why: 'Yes. Work out each side.' }];
  }
  return steps;
}

// ---------- a finished page ----------
// Lines he must show, the answer included. One can be skipped in longer problems, two in systems.
function linesNeeded(problem) {
  const n = workedSteps(problem).length;
  return problem.sys ? Math.min(n, Math.max(3, n - 2)) : n > 2 ? n - 1 : Math.max(1, n);
}

// Letters the page has an answer for: { 1: 5 } or { 1: 2, 2: 7 }
function answersIn(lines) {
  const found = {};
  lines.forEach(eq => [1, 2].forEach(v => { if (isSolved(eq, v, true)) found[v] = solvedValue(eq, v); }));
  return found;
}

// What is missing before the page can be handed in. This never looks at whether a line is right.
function pageMissing(problem, lines) {
  const tv = problem.tv || 1;
  const done = eq => problem.sys ? isSolved(eq, 1, true) || isSolved(eq, 2, true) : isSolved(eq, tv, tv === 1);
  if (problem.sys) {
    const f = answersIn(lines);
    const v = [1, 2].find(w => f[w] === undefined);
    if (v) return `You still need a line that says ${VARS[v]} = a number.`;
  } else if (!lines.length || !done(lines[lines.length - 1])) {
    return `Not finished yet. Your last line should have ${VARS[tv]} all by itself.`;
  }
  // The problem copied down, a line flipped around, and bare answers don't count as steps.
  const key = eq => [sideText(eq.L), sideText(eq.R)].sort().join('=');
  const seen = new Set((problem.sys || [problem]).map(key));
  let n = problem.sys ? 2 : 1;
  lines.forEach(eq => { const t = key(eq); if (!seen.has(t) && !done(eq)) n++; seen.add(t); });
  const need = linesNeeded(problem);
  if (n >= need) return '';
  return need === 2 ? 'Show how you got there. First write what you do to both sides.' : `Show how you got there. This one needs at least ${need} lines.`;
}

// Index of the first line that isn't true, or -1.
function firstWrong(problem, lines) { return lines.findIndex(eq => !lineHolds(problem, eq)); }
