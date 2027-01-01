// skills.js — the curriculum. Each skill builds a fresh equation with a whole-number answer.
// Difficulty d: 0 = small positive numbers, 1 = negatives and flipped sides, 2 = bigger and trickier.
// opts.neg (0..1) adds extra negative numbers when the child needs practice with them.

'use strict';

function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function chance(p) { return Math.random() < p; }
function nz(a, b) { let n = 0; while (n === 0) n = rnd(a, b); return n; }

// Answer for x: positive at d0, allows negatives later (more often when practicing negatives).
function solution(d, opts, max) {
  max = max || 10;
  if (d === 0) return rnd(1, max);
  const negP = Math.min(0.75, (d === 1 ? 0.25 : 0.4) + (opts.neg || 0));
  return chance(negP) ? -rnd(1, max) : rnd(1, max + 2);
}

function eqOf(L, R, d) {
  // From level 1 up, sometimes put x on the right so he learns that's fine too.
  if (d >= 1 && chance(0.25)) return { L: R, R: L };
  return { L, R };
}

const SKILLS = [
  {
    id: 'add1', name: 'One step: add & subtract', sample: 'x + 4 = 9',
    tip: 'Undo what is added or subtracted. Whatever you do to one side, do to the other.',
    gen(d, o) {
      const s = solution(d, o, d === 2 ? 20 : 12);
      const a = d === 0 ? rnd(1, 9) : nz(-12, 15);
      const L = chance(0.3) ? [T(a, 0), T(1, 1)] : [T(1, 1), T(a, 0)];
      if (d === 0 && s + a < 0) return this.gen(d, o);
      return eqOf(L, [T(s + a, 0)], d);
    }
  },
  {
    id: 'mul1', name: 'One step: multiply', sample: '3x = 12',
    tip: 'x is being multiplied. Divide both sides by that number.',
    gen(d, o) {
      const s = solution(d, o);
      let a = rnd(2, d === 0 ? 6 : 9);
      if (d === 2 && chance(0.4 + (o.neg || 0))) a = -a;
      return eqOf([T(a, 1)], [T(a * s, 0)], d);
    }
  },
  {
    id: 'div1', name: 'One step: divide', sample: 'x/3 = 4',
    tip: 'x is being divided. Multiply both sides by that number.',
    gen(d, o) {
      const s = solution(d, o, 9);
      const a = rnd(2, d === 0 ? 5 : 8);
      return eqOf([F(a, [T(1, 1)])], [T(s, 0)], d);
    }
  },
  {
    id: 'two1', name: 'Two steps', sample: '3x + 5 = 20',
    tip: 'Undo the + or − first, then undo the multiplication.',
    gen(d, o) {
      const s = solution(d, o);
      let a = rnd(2, d === 0 ? 5 : 9);
      if (d === 2 && chance(0.3 + (o.neg || 0))) a = -a;
      const b = d === 0 ? nz(-9, 12) : nz(-15, 15);
      if (d === 0 && a * s + b < 0) return this.gen(d, o);
      const L = chance(0.25) ? [T(b, 0), T(a, 1)] : [T(a, 1), T(b, 0)];
      return eqOf(L, [T(a * s + b, 0)], d);
    }
  },
  {
    id: 'two2', name: 'Two steps with fractions', sample: 'x/2 + 3 = 7',
    tip: 'Clear the + or − first, then multiply to undo the division.',
    gen(d, o) {
      const q = solution(d, o, 8);
      const a = rnd(2, d === 0 ? 4 : 6);
      const b = nz(-9, 9);
      if (d >= 1 && chance(0.4)) {
        // (x + b) / a = q  →  x = a·q − b
        return eqOf([F(a, [T(1, 1), T(b, 0)])], [T(q, 0)], d);
      }
      if (d === 0 && q + b < 0) return this.gen(d, o);
      return eqOf([F(a, [T(1, 1)]), T(b, 0)], [T(q + b, 0)], d);
    }
  },
  {
    id: 'neg', name: 'Negative x', sample: '−x + 3 = 8',
    tip: '−x means −1 times x. Dividing by a negative flips the sign.',
    gen(d, o) {
      const s = solution(Math.max(1, d), o);
      const form = rnd(0, d === 0 ? 1 : 3);
      if (form === 0) return eqOf([T(-1, 1)], [T(-s, 0)], d);
      if (form === 1) { const b = nz(-9, 12); return eqOf([T(-1, 1), T(b, 0)], [T(-s + b, 0)], d); }
      if (form === 2) { const b = nz(-9, 12); return eqOf([T(b, 0), T(-1, 1)], [T(b - s, 0)], d); }
      const a = -rnd(2, 6), b = nz(-12, 12);
      return eqOf([T(a, 1), T(b, 0)], [T(a * s + b, 0)], d);
    }
  },
  {
    id: 'like', name: 'Combine like terms', sample: '2x + 3x + 1 = 16',
    tip: 'Tidy each side first: x-terms combine with x-terms, numbers with numbers.',
    gen(d, o) {
      const s = solution(d, o, 8);
      let a = rnd(2, 6), b = rnd(1, 5);
      if (d >= 1 && chance(0.4) && a !== b) b = -b;       // ax − bx
      if (a + b === 0) b = b + 1;
      const c = nz(-9, 12);
      let L;
      if (d === 0) L = [T(a, 1), T(b, 1), T(c, 0)];
      else if (d === 1) L = pick([[T(a, 1), T(c, 0), T(b, 1)], [T(c, 0), T(a, 1), T(b, 1)]]);
      else {
        const e = nz(-8, 8);
        L = [T(a, 1), T(c, 0), T(b, 1), T(e, 0)];
        return eqOf(L, [T((a + b) * s + c + e, 0)], d);
      }
      if (d === 0 && (a + b) * s + c < 0) return this.gen(d, o);
      return eqOf(L, [T((a + b) * s + c, 0)], d);
    }
  },
  {
    id: 'both', name: 'x on both sides', sample: '5x + 2 = 2x + 14',
    tip: 'Get all the x-terms onto one side first. Subtract the smaller one.',
    gen(d, o) {
      const s = solution(d, o, 9);
      let c = rnd(1, 5), a = c + rnd(1, 5);
      if (d >= 1 && chance(0.4)) [a, c] = [c, a];
      if (d === 2 && chance(0.3)) c = -c;
      const b = nz(-12, 12);
      const dd = a * s + b - c * s;
      const L = [T(a, 1), T(b, 0)];
      const R = dd === 0 ? [T(c, 1)] : (chance(0.5) ? [T(c, 1), T(dd, 0)] : [T(dd, 0), T(c, 1)]);
      return eqOf(L, R, d);
    }
  },
  {
    id: 'dist', name: 'Brackets', sample: '3(x + 2) = 21',
    tip: 'Multiply the number into every term in the bracket, or divide both sides by it.',
    gen(d, o) {
      const s = solution(d, o, 9);
      let a = rnd(2, d === 0 ? 5 : 7);
      const b = nz(-8, 9);
      if (d === 2 && chance(0.35 + (o.neg || 0))) a = -a;
      if (d >= 1 && chance(0.45)) {
        const e = nz(-10, 10);
        return eqOf([G(a, [T(1, 1), T(b, 0)]), T(e, 0)], [T(a * (s + b) + e, 0)], d);
      }
      if (d === 0 && s + b < 0) return this.gen(d, o);
      return eqOf([G(a, [T(1, 1), T(b, 0)])], [T(a * (s + b), 0)], d);
    }
  },
  {
    id: 'dist2', name: 'Brackets & x on both sides', sample: '2(x + 3) = x + 10',
    tip: 'Multiply out the bracket first. Then gather the x-terms on one side.',
    gen(d, o) {
      const s = solution(d, o, 8);
      const a = rnd(2, 5), b = nz(-6, 8);
      let c = rnd(1, 4);
      if (c === a) c = a + 1;
      if (d >= 1 && chance(0.4)) {
        const e = nz(-6, 6);
        // a(x + b) = c(x + e) + k  →  k = a(s+b) − c(s+e)
        const k = a * (s + b) - c * (s + e);
        const R = k === 0 ? [G(c, [T(1, 1), T(e, 0)])] : [G(c, [T(1, 1), T(e, 0)]), T(k, 0)];
        return eqOf([G(a, [T(1, 1), T(b, 0)])], R, d);
      }
      const k = a * (s + b) - c * s;
      const R = k === 0 ? [T(c, 1)] : [T(c, 1), T(k, 0)];
      return eqOf([G(a, [T(1, 1), T(b, 0)])], R, d);
    }
  },
  {
    id: 'lit1', name: 'Solve for y', sample: '2x + y = 10',
    tip: 'Now the answer has x in it. Treat x-terms like numbers: move them away until y is alone.',
    gen(d, o) {
      const a = d === 0 ? rnd(1, 6) : nz(-7, 7);
      const b = nz(-12, 12), c = nz(-12, 15);
      let L, R;
      const form = rnd(0, d === 0 ? 2 : 4);
      if (form === 0) { L = [T(a, 1), T(1, 2)]; R = [T(c, 0)]; }                 // ax + y = c
      else if (form === 1) { L = [T(1, 2), T(-a, 1)]; R = [T(c, 0)]; }           // y − ax = c
      else if (form === 2) { L = [T(1, 2), T(b, 0)]; R = [T(a, 1)]; }            // y + b = ax
      else if (form === 3) { L = [T(1, 2), T(b, 0)]; R = [T(a, 1), T(c, 0)]; }   // y + b = ax + c
      else { L = [T(a, 1), T(1, 2), T(b, 0)]; R = [T(c, 0)]; }                   // ax + y + b = c
      return Object.assign(eqOf(L, R, d), { tv: 2 });
    }
  },
  {
    id: 'lit2', name: 'Solve for y: divide too', sample: '4x + 2y = 10',
    tip: 'Move the x-term and numbers first. Then divide every term by the number in front of y.',
    gen(d, o) {
      let k = rnd(2, d === 0 ? 4 : 5);
      if (d >= 1 && chance(0.35 + (o.neg || 0))) k = -k;
      const a = k * nz(-4, 4), c = k * nz(-6, 6);
      let L, R;
      if (d === 0 || chance(0.5)) { L = [T(a, 1), T(k, 2)]; R = [T(c, 0)]; }    // ax + ky = c
      else { L = [T(k, 2), T(c, 0)]; R = [T(a, 1)]; }                             // ky + c = ax
      return Object.assign(eqOf(L, R, d), { tv: 2 });
    }
  },
  {
    id: 'sys1', name: 'Two equations: substitute', sample: 'y = 2x + 1',
    tip: 'One equation tells you what y equals. Put that into the other equation, then solve it. Then use your answer to find the other letter.',
    gen(d, o) {
      const x = solution(d, o, 6), y = solution(d, o, 8);
      const v = d >= 1 && chance(0.3) ? 1 : 2;              // which letter is given: y = … or x = …
      const w = 3 - v;
      const val = { 1: x, 2: y };
      const m = d === 0 ? rnd(1, 3) : nz(-3, 4);
      const b = val[v] - m * val[w];
      const E1 = { L: [T(1, v)], R: b === 0 ? [T(m, w)] : [T(m, w), T(b, 0)] };
      let p, q;
      do { p = d === 0 ? rnd(1, 4) : nz(-4, 5); q = d === 0 ? rnd(1, 3) : nz(-3, 4); }
      while (p + q * m === 0);                                 // keep the substituted letter from cancelling
      const terms = v === 2 ? [T(p, 1), T(q, 2)] : [T(q, 1), T(p, 2)];
      const E2 = { L: terms, R: [T(evalSide(terms, val), 0)] };
      return { sys: chance(0.5) ? [E1, E2] : [E2, E1] };
    }
  },
  {
    id: 'sys2', name: 'Two equations: add or subtract', sample: 'x + y = 10',
    tip: 'Look for a letter with matching numbers. Opposites (3y and −3y)? Add the equations. The same (3y and 3y)? Subtract them.',
    gen(d, o) {
      const x = solution(d, o, 7), y = solution(d, o, 7);
      const v = chance(0.5) ? 2 : 1, w = 3 - v;               // v is the letter that will cancel
      const k = d === 0 ? 1 : rnd(1, 4);
      const same = chance(0.5);
      let a1, a2;
      do { a1 = d === 0 ? 1 : nz(-4, 5); a2 = d === 0 ? (same ? 2 : 1) : nz(-4, 5); }
      while ((same && a1 === a2) || (!same && a1 === -a2));     // the other letter must survive
      const val = { 1: x, 2: y };
      const mk = (aw, av) => { const L = v === 2 ? [T(aw, w), T(av, v)] : [T(av, v), T(aw, w)]; return { L, R: [T(evalSide(L, val), 0)] }; };
      return { sys: [mk(a1, k), mk(a2, same ? k : -k)] };
    }
  },
  {
    id: 'sys3', name: 'Two equations: multiply first', sample: 'x + 2y = 8',
    tip: 'No letters match yet. Multiply one equation (or both) so the x’s or the y’s match, then add or subtract.',
    gen(d, o) {
      const x = solution(d, o, 6), y = solution(d, o, 6);
      const val = { 1: x, 2: y };
      let a1, b1, a2, b2;
      for (let tries = 0; tries < 50; tries++) {
        a1 = d === 0 ? rnd(1, 3) : nz(-4, 5); b1 = d === 0 ? rnd(1, 3) : nz(-4, 5);
        if (d === 0) { const f = rnd(2, 3); a2 = a1 * f; b2 = rnd(1, 4); }   // one scaling is enough
        else { a2 = nz(-5, 6); b2 = nz(-5, 6); }
        const det = a1 * b2 - a2 * b1;
        if (det !== 0 && Math.abs(a1) !== Math.abs(a2) && Math.abs(b1) !== Math.abs(b2)) break;
      }
      const mk = (a, b) => { const L = [T(a, 1), T(b, 2)]; return { L, R: [T(evalSide(L, val), 0)] }; };
      return { sys: chance(0.5) ? [mk(a1, b1), mk(a2, b2)] : [mk(a2, b2), mk(a1, b1)] };
    }
  },
  {
    id: 'mix', name: 'Challenge mix', sample: 'Anything goes',
    tip: 'Every skill so far, at full strength. Plan your first move before you write.',
    gen(d, o) {
      const pool = SKILLS.filter(sk => ['two1', 'two2', 'neg', 'like', 'both', 'dist', 'dist2', 'lit2', 'sys1', 'sys2', 'sys3'].includes(sk.id));
      return pick(pool).gen(2, o);
    }
  },
];

function skillById(id) { return SKILLS.find(s => s.id === id); }
function skillIndex(id) { return SKILLS.findIndex(s => s.id === id); }
