// engine.js — equation model, legal moves, and step-by-step simplification.
//
// An equation is { L: Side, R: Side }. A side is an array of items:
//   term  { k:'t', c, v }          v: 0 = the number c, 1 = c·x, 2 = c·y
//   group { k:'g', m, items, post } m(items); post = made by a "× both sides" move,
//                                   pend = made by combining or substituting equations
//   frac  { k:'f', d, items }       (items) / d
// Every item carries an id so the UI can select and animate it.
// Most functions take tv, the variable being solved for (1 = x, 2 = y).

'use strict';

const VARS = ['', 'x', 'y'];

let _uid = 1;
function T(c, v) { return { k: 't', c, v: v || 0, id: _uid++ }; }
function G(m, items, post) { return { k: 'g', m, items, post: !!post, id: _uid++ }; }
function F(d, items) { return { k: 'f', d, items, id: _uid++ }; }
function P(m, items) { const g = G(m, items, false); g.pend = true; return g; }

function cloneItem(it) {
  const o = Object.assign({}, it);
  if (it.items) o.items = it.items.map(cloneItem);
  return o;
}
function cloneSide(s) { return s.map(cloneItem); }
function cloneEq(eq) { return { L: cloneSide(eq.L), R: cloneSide(eq.R) }; }

// A copy with brand-new ids, for reusing one equation's items inside another.
function reId(items) {
  return items.map(it => {
    const o = Object.assign({}, it, { id: _uid++ });
    delete o.fresh;
    if (it.items) o.items = reId(it.items);
    return o;
  });
}

function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
function lcm(a, b) { return Math.abs(a * b) / gcd(a, b); }

function hasVar(items, v) {
  return items.some(it => it.k === 't' ? (it.v === v && it.c !== 0) : hasVar(it.items, v));
}
function hasX(items) { return hasVar(items, 1); }
function eqVars(eq) { return [1, 2].filter(v => hasVar(eq.L, v) || hasVar(eq.R, v)); }

function varCoef(items, v) {
  return items.reduce((sum, it) =>
    sum + (it.k === 't' ? (it.v === v ? it.c : 0) : it.k === 'g' ? it.m * varCoef(it.items, v) : 0), 0);
}
// Coefficient of v once everything is moved to the left side.
function netCoef(eq, v) { return varCoef(eq.L, v) - varCoef(eq.R, v); }

function fracDivisible(f) {
  return f.items.every(it =>
    it.k === 't' ? it.c % f.d === 0 :
    it.k === 'g' ? it.m % f.d === 0 : false);
}

// Something the child must still work out: a bracket from a move, from combining or substituting,
// or a fraction that divides evenly.
function isPendingWrap(it) {
  return (it.k === 'g' && (it.post || it.pend)) || (it.k === 'f' && fracDivisible(it));
}

function likePair(items) {
  const seen = {};
  for (const it of items) {
    if (it.k !== 't') continue;
    if (seen[it.v]) return [seen[it.v], it];
    seen[it.v] = it;
  }
  return null;
}

function sideTidy(items) { return !items.some(isPendingWrap) && !likePair(items); }
function tidy(eq) { return sideTidy(eq.L) && sideTidy(eq.R); }

// Solved for tv: one side is exactly tv, the other is tidy plain terms without tv.
// strict: the other side must also be a single number (no other letter).
function solvedSideOf(eq, tv, strict) {
  tv = tv || 1;
  const isV = s => s.length === 1 && s[0].k === 't' && s[0].v === tv && s[0].c === 1;
  const isRest = s => !hasVar(s, tv) && s.every(it => it.k === 't') && !likePair(s) &&
    (!strict || s.every(it => it.v === 0));
  if (isV(eq.L) && isRest(eq.R)) return eq.R;
  if (isV(eq.R) && isRest(eq.L)) return eq.L;
  return null;
}
function isSolved(eq, tv, strict) {
  if (tv === undefined || tv === 1) strict = strict !== false;   // plain x problems end in a number
  return !!solvedSideOf(eq, tv, strict);
}
function solvedValue(eq, tv) {
  const s = solvedSideOf(eq, tv || 1, false);
  return s && s.length ? s[0].c : 0;
}

// ---------- moves ----------
// { op:'add', n, v }  add n·(1, x or y) to both sides; subtraction is a negative n
// { op:'mul', n }     multiply both sides by n
// { op:'div', n }     divide both sides by n

function moveKey(m) { return m.op + ':' + m.n + ':' + (m.v || 0); }

// Moves that make real progress toward tv = (no tv) from a tidy equation.
function productiveMoves(eq, tv) {
  tv = tv || 1;
  const out = [];
  const push = m => { if (!out.some(o => moveKey(o) === moveKey(m))) out.push(m); };
  const sides = [eq.L, eq.R];
  const xs = sides.map(s => hasVar(s, tv));
  const loose = it => it.k === 't' && it.v !== tv && it.c !== 0;

  // Cancel a loose term (a number, or the other letter) on a side with tv. With tv on both sides,
  // only when the other side has a loose term too, so they gather instead of hopping back and forth.
  sides.forEach((s, i) => {
    if (!xs[i]) return;
    if (xs[0] && xs[1] && !sides[1 - i].some(loose)) return;
    s.forEach(it => { if (loose(it)) push({ op: 'add', n: -it.c, v: it.v }); });
  });

  // tv on both sides: cancel one of the loose tv-terms.
  if (xs[0] && xs[1]) {
    sides.forEach(s => s.forEach(it => { if (it.k === 't' && it.v === tv) push({ op: 'add', n: -it.c, v: tv }); }));
  }

  const fracs = [];
  sides.forEach(s => s.forEach(it => { if (it.k === 'f') fracs.push(it); }));
  if (fracs.length) {
    const l = fracs.reduce((a, f) => lcm(a, f.d), 1);
    push({ op: 'mul', n: l });
    push({ op: 'mul', n: -l });
  } else if (xs[0] !== xs[1]) {
    const coefs = [];
    sides.forEach(s => s.forEach(it => coefs.push(it.k === 't' ? it.c : it.m)));
    const g = coefs.reduce((a, c) => gcd(a, c), 0);
    // Divide with the same sign as tv's coefficient, so signs never flip back and forth.
    const sign = varCoef(xs[0] ? eq.L : eq.R, tv) < 0 ? -1 : 1;
    for (let d = 2; d <= g; d++) {
      if (g % d === 0) push({ op: 'div', n: sign * d });
    }
    if (sign < 0) {
      push({ op: 'div', n: -1 });
      push({ op: 'mul', n: -1 });
    }
  }
  return out;
}

// Tidy and has a productive move. A tidy equation with no productive move
// still has a bracket that must be multiplied out first.
function ready(eq, tv) { return tidy(eq) && (isSolved(eq, tv, false) || productiveMoves(eq, tv).length > 0); }
function needsDistribute(eq, tv) { return tidy(eq) && !isSolved(eq, tv, false) && productiveMoves(eq, tv).length === 0; }

function applyMove(eq, mv) {
  const f = side => {
    if (mv.op === 'add') { const t = T(mv.n, mv.v); t.fresh = true; return [...side, t]; }
    if (side.length === 0) return [];
    if (mv.op === 'mul') return [G(mv.n, side, true)];
    return [F(mv.n, side)];
  };
  return { L: f(eq.L), R: f(eq.R) };
}

// The move the coach suggests, in the order a teacher would do it.
function preferredMove(eq, tv) {
  tv = tv || 1;
  const ms = productiveMoves(eq, tv);
  if (!ms.length) return null;
  if (hasVar(eq.L, tv) && hasVar(eq.R, tv)) {
    // Remove the smaller tv-term so the remaining coefficient stays positive.
    const vMoves = ms.filter(m => m.op === 'add' && m.v === tv);
    if (vMoves.length) {
      vMoves.sort((a, b) => Math.abs(a.n) - Math.abs(b.n) || a.n - b.n);
      return vMoves.find(m => m.n < 0) || vMoves[0];
    }
  }
  const looseMoves = ms.filter(m => m.op === 'add' && m.v !== tv);
  if (looseMoves.length) return looseMoves[0];
  const mul = ms.find(m => m.op === 'mul' && m.n > 0);
  if (mul) return mul;
  // Divide by the whole coefficient in one go.
  const divs = ms.filter(m => m.op === 'div');
  divs.sort((a, b) => Math.abs(b.n) - Math.abs(a.n));
  return divs[0] || ms[0];
}

// ---------- working out (each part is one calculation the child does) ----------
// part: { kind:'add'|'mul'|'div', a, b, ans, unit:''|'x'|'y'|'group', groupItems, build(c) -> items[] }

function unwrapGroup(c, items) {
  if (c === 0) return [];
  if (c === 1) return cloneSide(items);
  return [G(c, cloneSide(items), false)];
}

function mulPart(m, inner) {
  if (inner.k === 't') {
    return { kind: 'mul', a: m, b: inner, ans: m * inner.c, unit: VARS[inner.v],
      build: c => c === 0 ? [] : [T(c, inner.v)] };
  }
  if (inner.k === 'f') {
    if (inner.items.length === 1 && inner.items[0].k === 't') {
      const t = inner.items[0];
      return { kind: 'mul', a: m, b: inner, ans: m * t.c / inner.d, unit: VARS[t.v],
        build: c => c === 0 ? [] : [T(c, t.v)] };
    }
    return { kind: 'mul', a: m, b: inner, ans: m / inner.d, unit: 'group', groupItems: inner.items,
      build: c => unwrapGroup(c, inner.items) };
  }
  return { kind: 'mul', a: m, b: inner, ans: m * inner.m, unit: 'group', groupItems: inner.items,
    build: c => unwrapGroup(c, inner.items) };
}

function divPart(d, inner) {
  if (inner.k === 't') {
    return { kind: 'div', a: inner, b: d, ans: inner.c / d, unit: VARS[inner.v],
      build: c => c === 0 ? [] : [T(c, inner.v)] };
  }
  return { kind: 'div', a: inner, b: d, ans: inner.m / d, unit: 'group', groupItems: inner.items,
    build: c => unwrapGroup(c, inner.items) };
}

function wrapParts(it) {
  if (it.k === 'g') return it.items.map(inner => mulPart(it.m, inner));
  if (it.k === 'f') return it.items.map(inner => divPart(it.d, inner));
  return [];
}

function combinePart(a, b) {
  return { kind: 'add', a, b, ans: a.c + b.c, unit: VARS[a.v],
    build: c => c === 0 ? [] : [T(c, a.v)] };
}

function findItem(eq, id) {
  for (const side of ['L', 'R']) {
    const i = eq[side].findIndex(it => it.id === id);
    if (i >= 0) return { side, index: i, item: eq[side][i] };
  }
  return null;
}

// Replace one top-level item with the results of its parts (in order).
function replaceItem(eq, id, newItems) {
  const loc = findItem(eq, id);
  const out = cloneEq(eq);
  out[loc.side].splice(loc.index, 1, ...newItems);
  return out;
}

// Replace a like pair with their combined term at the earlier position.
function combineItems(eq, idA, idB, newItems) {
  const a = findItem(eq, idA), b = findItem(eq, idB);
  const first = a.index < b.index ? a : b, second = a.index < b.index ? b : a;
  const out = cloneEq(eq);
  const s = out[first.side];
  s.splice(second.index, 1);
  s.splice(first.index, 1, ...newItems);
  return out;
}

function clearFresh(eq) {
  const strip = s => s.forEach(it => { delete it.fresh; });
  strip(eq.L); strip(eq.R);
}

// ---------- systems of two equations ----------
// Actions: { kind:'add' } ① + ②, { kind:'sub' } ① − ②, { kind:'rsub' } ② − ①,
//          { kind:'scale', i, k } multiply equation i by k, { kind:'subst', from } put equation `from` into the other.

function sysKey(a) { return a.kind + ':' + (a.i ?? '') + ':' + (a.k ?? '') + ':' + (a.from ?? ''); }

// Which letter an equation tells you directly (y = 2x + 1), if any.
function solvedFor(eq) {
  for (const v of [1, 2]) {
    for (const side of ['L', 'R']) {
      const s = eq[side], o = eq[side === 'L' ? 'R' : 'L'];
      if (s.length === 1 && s[0].k === 't' && s[0].v === v && s[0].c === 1 && !hasVar(o, v) && o.every(it => it.k === 't')) {
        return { v, rest: o };
      }
    }
  }
  return null;
}

function combineNet(E, kind) {
  const net = v => {
    const a = netCoef(E[0], v), b = netCoef(E[1], v);
    return kind === 'add' ? a + b : kind === 'sub' ? a - b : b - a;
  };
  return { 1: net(1), 2: net(2) };
}

// Is this action real progress? Returns { ok, why } where why names the problem for feedback.
function sysCheck(E, a) {
  const co = v => [netCoef(E[0], v), netCoef(E[1], v)];
  const matchNow = [1, 2].some(v => { const [p, q] = co(v); return p !== 0 && Math.abs(p) === Math.abs(q); });
  if (a.kind === 'add' || a.kind === 'sub' || a.kind === 'rsub') {
    const n = combineNet(E, a.kind);
    if ((n[1] === 0) !== (n[2] === 0)) return { ok: true };
    return { ok: false, why: 'nocancel' };
  }
  if (a.kind === 'scale') {
    const k = a.k, j = 1 - a.i;
    if (!Number.isInteger(k) || k === 0) return { ok: false, why: 'zero' };
    if (Math.abs(k) === 1) return { ok: false, why: 'one' };
    if (matchNow) return { ok: false, why: 'already' };
    // Either a letter matches right away, or this is the first half of meeting at a small
    // lowest common multiple (2x and 3x → 6x and 6x).
    const good = [1, 2].some(v => {
      const c = co(v), ci = c[a.i], cj = c[j];
      if (ci === 0 || cj === 0) return false;
      if (Math.abs(ci * k) === Math.abs(cj)) return true;
      const l = lcm(ci, cj);
      return l <= 36 && Math.abs(ci * k) === l;
    });
    return good ? { ok: true } : { ok: false, why: 'nomatch' };
  }
  if (a.kind === 'subst') {
    const s = solvedFor(E[a.from]);
    if (!s) return { ok: false, why: 'notsolved' };
    const into = E[1 - a.from];
    if (!hasVar(into.L, s.v) && !hasVar(into.R, s.v)) return { ok: false, why: 'novar' };
    return { ok: true };
  }
  return { ok: false, why: 'unknown' };
}

function sysApply(E, a) {
  if (a.kind === 'scale') return applyMove(E[a.i], { op: 'mul', n: a.k });
  if (a.kind === 'subst') {
    const s = solvedFor(E[a.from]);
    const swap = items => items.map(it => {
      if (it.k === 't' && it.v === s.v) return P(it.c, reId(s.rest));
      const c = reId([it])[0];
      return c;
    });
    const into = E[1 - a.from];
    return { L: swap(into.L), R: swap(into.R) };
  }
  const [A, B] = a.kind === 'rsub' ? [E[1], E[0]] : [E[0], E[1]];
  const join = (x, y) => {
    const left = reId(x);
    if (!y.length) return left;
    if (a.kind === 'add') return left.concat(reId(y).map(it => Object.assign(it, { fresh: true })));
    return left.concat([P(-1, reId(y))]);
  };
  return { L: join(A.L, B.L), R: join(A.R, B.R) };
}

// Put a value found for v into an equation: 3x + y = 10 with x = 2 becomes 3(2) + y = 10.
function plugValue(eq, v, val) {
  const f = items => items.map(it => {
    if (it.k === 't' && it.v === v) {
      if (it.c === 1) { const t = T(val, 0); t.fresh = true; return t; }
      return P(it.c, [T(val, 0)]);
    }
    return reId([it])[0];
  });
  return { L: f(eq.L), R: f(eq.R) };
}

// The only letter left once the other one has cancelled.
function remainingVar(eq) {
  const vs = [1, 2].filter(v => netCoef(eq, v) !== 0);
  return vs.length === 1 ? vs[0] : (eqVars(eq)[0] || 1);
}

// Every useful action (for hints and tests).
function sysActions(E) {
  const out = [];
  ['add', 'sub', 'rsub'].forEach(kind => { if (sysCheck(E, { kind }).ok) out.push({ kind }); });
  [0, 1].forEach(from => { if (sysCheck(E, { kind: 'subst', from }).ok) out.push({ kind: 'subst', from }); });
  [0, 1].forEach(i => {
    for (let k = -12; k <= 12; k++) if (sysCheck(E, { kind: 'scale', i, k }).ok) out.push({ kind: 'scale', i, k });
  });
  return out;
}

// What a teacher would do next.
function sysPreferred(E) {
  for (const from of [0, 1]) if (sysCheck(E, { kind: 'subst', from }).ok) return { kind: 'subst', from };
  for (const v of [2, 1]) {
    const p = netCoef(E[0], v), q = netCoef(E[1], v);
    if (p === 0 || q === 0 || Math.abs(p) !== Math.abs(q)) continue;
    if (p === -q) return { kind: 'add' };
    const other = v === 1 ? 2 : 1;
    return netCoef(E[0], other) - netCoef(E[1], other) > 0 ? { kind: 'sub' } : { kind: 'rsub' };
  }
  // Scale one equation; prefer the smallest multiplier, positive.
  const opts = sysActions(E).filter(a => a.kind === 'scale' && a.k > 0);
  opts.sort((a, b) => a.k - b.k);
  return opts[0] || sysActions(E)[0] || null;
}

// ---------- evaluation (for the final check) ----------
// vals: a number (the value of x) or { 1: x, 2: y }
function evalSide(items, vals) {
  if (typeof vals === 'number') vals = { 1: vals };
  return items.reduce((sum, it) => {
    if (it.k === 't') return sum + it.c * (it.v ? vals[it.v] : 1);
    if (it.k === 'g') return sum + it.m * evalSide(it.items, vals);
    return sum + evalSide(it.items, vals) / it.d;
  }, 0);
}

// ---------- plain-text formatting (used in hints and messages) ----------
const MINUS = '−';
function fmtNum(n) { return n < 0 ? MINUS + Math.abs(n) : String(n); }
function fmtTermText(c, v) {
  if (!v) return fmtNum(c);
  if (c === 1) return VARS[v];
  if (c === -1) return MINUS + VARS[v];
  return fmtNum(c) + VARS[v];
}
function fmtSignedText(c, v) {
  return (c < 0 ? MINUS + ' ' : '+ ') + fmtTermText(Math.abs(c), v);
}
function fmtMoveText(mv) {
  if (mv.op === 'add') return (mv.n < 0 ? MINUS : '+') + ' ' + fmtTermText(Math.abs(mv.n), mv.v);
  const sym = mv.op === 'mul' ? '×' : '÷';
  return sym + ' ' + (mv.n < 0 ? '(' + fmtNum(mv.n) + ')' : mv.n);
}
function fmtMoveWords(mv) {
  if (mv.op === 'add') {
    const t = fmtTermText(Math.abs(mv.n), mv.v);
    return mv.n < 0 ? 'Subtract ' + t + ' from both sides' : 'Add ' + t + ' to both sides';
  }
  return (mv.op === 'mul' ? 'Multiply' : 'Divide') + ' both sides by ' + fmtNum(mv.n);
}
