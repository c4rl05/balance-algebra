// ui.js — screens, the equation workspace, and every tap.

'use strict';

const App = { p: null, screen: 'home', sess: null, prob: null, modal: null };
const $ = (s, el) => (el || document).querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = () => document.getElementById('app');

const ICON = {
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  logo: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="3" y="11" width="34" height="4" rx="2" fill="var(--ink)"/><path d="M20 15l7 14H13z" fill="var(--move)"/><circle cx="10" cy="8" r="4" fill="var(--x)"/><rect x="26" y="4" width="8" height="8" rx="1.5" fill="var(--ink)"/></svg>',
};

// ---------- math as HTML ----------
const nH = s => `<span class="n">${s}</span>`;
const vH = v => `<i class="${VARS[v]}">${VARS[v]}</i>`;
const xH = vH(1);
const oH = s => `<span class="o">${s}</span>`;
const pH = s => `<span class="p">${s}</span>`;
const TAGS = ['1', '2'];
const tagH = i => `<span class="tag">${TAGS[i]}</span>`;

function sgn(it) { return it.k === 't' ? Math.sign(it.c) : (it.k === 'g' && !it.post) ? Math.sign(it.m) : 1; }

// o.sub: { 1: value of x, 2: value of y } shows numbers in place of letters (for the final check)
function termBody(c, v, o) {
  if (!v) return nH(c);
  if (o && o.sub && o.sub[v] !== undefined) {
    const s = o.sub[v];
    const val = `<span class="xv ${VARS[v]}" style="font-style:normal">${s < 0 ? '(' + fmtNum(s) + ')' : s}</span>`;
    return c === 1 ? val : nH(c) + oH('·') + val;
  }
  return (c === 1 ? '' : nH(c)) + vH(v);
}

function itemBody(it, o) {
  if (it.k === 't') return termBody(Math.abs(it.c), it.v, o);
  if (it.k === 'g') {
    const inner = sideH(it.items, o && o.sub ? { sub: o.sub } : null);
    if (it.post) {
      const paren = it.items.length > 1 || sgn(it.items[0]) < 0;
      return (paren ? pH('(') + inner + pH(')') : inner) + oH('·') + nH(it.m < 0 ? '(' + fmtNum(it.m) + ')' : it.m);
    }
    const m = Math.abs(it.m);
    return (m === 1 ? '' : nH(m)) + pH('(') + inner + pH(')');
  }
  const inner = sideH(it.items, o && o.sub ? { sub: o.sub } : null);
  return `<span class="frac"><span class="fn">${inner}</span><span class="fd">${nH(fmtNum(it.d))}</span></span>`;
}

function itemSigned(it, lead, o) {
  const neg = sgn(it) < 0;
  const pre = lead ? (neg ? MINUS : '') : oH(neg ? MINUS : '+');
  return pre + itemBody(it, o);
}

// o.live: tappable tokens; o.sel / o.hint / o.born / o.busy style them
function sideH(items, o) {
  if (!items.length) return o && o.live ? `<span class="tok zero">${nH(0)}</span>` : nH(0);
  return items.map((it, i) => {
    const body = itemSigned(it, i === 0, o);
    if (!o || !o.live) return `<span class="it">${body}</span>`;
    const cls = ['tok'];
    if (it.fresh) cls.push('fresh');
    if (isPendingWrap(it)) cls.push('pending');
    if (o.sel && o.sel.includes(it.id)) cls.push('sel');
    if (o.hint && o.hint.includes(it.id)) cls.push('hinted');
    if (o.born && o.born.has(it.id)) cls.push('born');
    return `<button type="button" class="${cls.join(' ')}" data-id="${it.id}">${body}</button>`;
  }).join('');
}

function eqH(eq) { return `<span class="m">${sideH(eq.L)}${oH('=')}${sideH(eq.R)}</span>`; }
function problemH(p) {
  return p.sys ? p.sys.map(eqH).join('<span class="note" style="margin:0 12px">and</span>') : eqH(p);
}

function moveH(mv) {
  if (mv.op === 'add') return (mv.n < 0 ? MINUS : '+') + termBody(Math.abs(mv.n), mv.v);
  return (mv.op === 'mul' ? '×' : '÷') + nH(mv.n < 0 ? '(' + fmtNum(mv.n) + ')' : mv.n);
}

function sampleH(s) {
  return '<span class="m">' + esc(s).replace(/(?<![A-Za-z])[xy](?![A-Za-z])/g, c => vH(VARS.indexOf(c))).replace(/ ([=+−]) /g, (m, op) => oH(op)) + '</span>';
}

// ---------- sound ----------
const Sound = {
  ctx: null,
  init() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  play(notes) {
    if (!App.p || !App.p.settings.sound) return;
    this.init();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.01;
    notes.forEach(([f, at, dur, type, g]) => {
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = type || 'triangle'; osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(g || 0.11, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0 + at); osc.stop(t0 + at + dur + 0.05);
    });
  },
  good() { this.play([[660, 0, 0.12], [990, 0.08, 0.2]]); },
  bad() { this.play([[220, 0, 0.18, 'sine', 0.1], [185, 0.1, 0.24, 'sine', 0.08]]); },
  move() { this.play([[392, 0, 0.12], [523, 0.07, 0.18]]); },
  win() { this.play([[523, 0, 0.14], [659, 0.1, 0.14], [784, 0.2, 0.14], [1047, 0.3, 0.35]]); },
};

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.id = 'confetti';
  document.body.appendChild(c);
  const dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const cs = getComputedStyle(document.documentElement);
  const cols = ['--x', '--move', '--good', '--ink'].map(v => cs.getPropertyValue(v).trim());
  const beam = $('#beam');
  const r = beam ? beam.getBoundingClientRect() : { left: 0, width: innerWidth, top: innerHeight / 2 };
  const ps = Array.from({ length: 90 }, () => ({
    x: r.left + r.width / 2 + (Math.random() - 0.5) * r.width * 0.6, y: r.top,
    vx: (Math.random() - 0.5) * 10, vy: -Math.random() * 11 - 4,
    w: Math.random() * 7 + 4, h: Math.random() * 4 + 3, c: cols[Math.floor(Math.random() * cols.length)],
    a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
  }));
  const t0 = performance.now();
  (function frame(t) {
    g.clearRect(0, 0, innerWidth, innerHeight);
    ps.forEach(p => {
      p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
    });
    if (t - t0 < 1700) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

// ---------- screens: home ----------
function ring(level, n) {
  const C = 2 * Math.PI * 22;
  return `<svg viewBox="0 0 52 52" aria-hidden="true"><circle class="ring-track" cx="26" cy="26" r="22" fill="none" stroke-width="5"/>
    <circle class="ring-fill" cx="26" cy="26" r="22" fill="none" stroke-width="5" stroke-linecap="round"
      stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - (n ? level : 0))).toFixed(1)}"/></svg>`;
}

const STATE_PILL = {
  locked: ['', 'Locked'], new: ['move', 'New'], learning: ['move', 'Learning'],
  mastered: ['good', 'Mastered'], review: ['x', 'Review due'], rusty: ['bad', 'Needs practice'],
};

function renderHome() {
  App.screen = 'home'; App.prob = null;
  const p = App.p;
  root().className = '';
  const f = frontierIndex(p);
  const st = streak(p);
  const today = p.days[dayKey(Date.now())] || 0;
  const reviewN = SKILLS.filter((s, i) => ['review', 'rusty'].includes(skillState(p, i))).length;
  const focus = f >= 0 ? SKILLS[f] : null;

  const greeting = p.name ? `Hi, ${esc(p.name)}.` : 'Ready to balance?';
  const meta = [st ? `${st}-day streak` : 'Start a streak today', `${today} solved today`].join(' · ');

  const todayCard = !p.onboarded ? onboardH() : `
    <section class="card today">
      <div>
        <span class="eyebrow">Today's round</span>
        <h2>${p.settings.sessionLen} problems</h2>
        <p>${focus ? `Focus: <b>${esc(focus.name)}</b>` : 'Every skill mastered: mixed review and challenges'}${reviewN ? ` · ${reviewN} skill${reviewN > 1 ? 's' : ''} to review` : ''}</p>
      </div>
      <div class="actions"><button class="btn primary big" data-act="start">Start</button></div>
      <div class="show">${sampleH(focus ? focus.sample : '2(x + 3) = x + 10')}</div>
    </section>`;

  const skills = SKILLS.map((s, i) => {
    const state = skillState(p, i);
    const stt = p.skills[s.id];
    const [cls, label] = STATE_PILL[state];
    const pct = stt.recent.length ? Math.round(skillLevel(stt) * 100) : 0;
    return `<li><button class="card skill s-${state} ${state === 'locked' ? 'locked' : ''}" data-act="skill" data-id="${s.id}" ${state === 'locked' ? 'aria-disabled="true"' : ''}>
      <span class="ring">${ring(skillLevel(stt), stt.recent.length)}<span class="num">${i + 1}</span></span>
      <span class="name">${esc(s.name)}</span>
      <span class="sample">${sampleH(s.sample)}</span>
      <span><span class="pill ${cls}">${label}${state === 'learning' ? ' · ' + pct + '%' : ''}</span></span>
    </button></li>`;
  }).join('');

  root().innerHTML = `<main class="wrap">
    <header class="top">
      <div class="brand">${ICON.logo}<span>Balance</span></div>
      <button class="btn ghost" data-act="parent">Grown-ups</button>
    </header>
    <section class="hello"><h1>${greeting}</h1><p>${meta}</p></section>
    ${todayCard}
    <section>
      <div class="section-head"><h3>Skills</h3><span class="note">Tap any open skill to practice just that one</span></div>
      <ol class="skills">${skills}</ol>
    </section>
  </main>${modalH()}`;
}

function onboardH() {
  return `<section class="card onboard">
    <span class="eyebrow">Welcome</span>
    <h2>How Balance works</h2>
    <div class="how">
      <div><span class="m">${sideH([T(1, 1), T(4, 0)])}${oH('=')}${nH(9)}</span><b>Choose a move</b><p>Pick what to do, like ${MINUS} 4. It happens to both sides, so the equation stays balanced.</p></div>
      <div><span class="m">${nH(9)}${oH(MINUS)}${nH(4)}${oH('=')}<span class="slot">?</span></span><b>Work it out</b><p>Tap two like terms to combine them, or tap a highlighted part to finish it. You type every answer.</p></div>
      <div><span class="m">${xH}${oH('=')}${nH(5)}</span><b>Get x alone</b><p>When x is by itself, you've solved it. Your steps stay on screen like written work.</p></div>
    </div>
    <span class="eyebrow">Where should we start?</span>
    <div class="place">
      <button class="btn primary" data-act="place" data-i="0">From the beginning</button>
      <button class="btn ghost" data-act="place" data-i="3">One-step equations are easy</button>
      <button class="btn ghost" data-act="place" data-i="6">Two-step equations are easy</button>
    </div>
  </section>`;
}

// ---------- session flow ----------
function startSession(mode, skillId) {
  Sound.init();
  App.sess = { mode, skillId, len: mode === 'skill' ? 5 : App.p.settings.sessionLen, results: [] };
  newProblem();
}

function newProblem() {
  const info = pickSkill(App.p, App.sess);
  const pr = makeProblem(App.p, info);
  const sysEqs = pr.eq.sys || null;
  App.prob = {
    skill: pr.skill, d: pr.d, review: pr.review, stepBack: pr.stepBack,
    original: sysEqs ? { sys: sysEqs.map(cloneEq) } : cloneEq(pr.eq),
    eq: sysEqs ? null : { L: pr.eq.L, R: pr.eq.R }, work: [],
    tv: sysEqs ? null : (pr.eq.tv || 1),
    strict: !!sysEqs || !pr.eq.tv || pr.eq.tv === 1,         // false: the answer may contain x (solve for y)
    vars: sysEqs ? [1, 2] : eqVars(pr.eq),
    sys: sysEqs ? { E: sysEqs.map(cloneEq), stage: 'plan', work: null, found: {}, notes: ['', ''], act: { kind: null, i: null, digits: '', neg: false } } : null,
    sel: null, task: null, hintLevel: 0, hintIds: [], hintActs: [], entry: '',
    mv: { op: null, digits: '', neg: false, v: 0 },
    slips: { move: 0, add: 0, mul: 0, like: 0, neg: 0, reveal: 0 }, hints: 0, penalty: 0,
    started: Date.now(), solved: false, msg: null, born: new Set(), wobble: false,
    intro: !App.p.seenTips[pr.skill.id],
  };
  if (pr.stepBack) App.prob.msg = { text: 'Let’s warm up with one from the skill before.', tone: 'info' };
  renderPlay();
}

function phase(pr) {
  if (pr.intro) return 'intro';
  if (pr.solved) return 'solved';
  if (pr.task) return 'calc';
  if (pr.sys && !pr.eq) return pr.sys.stage === 'back' ? 'sys-back' : 'sys-plan';
  if (!tidy(pr.eq)) return 'tidy';
  if (needsDistribute(pr.eq, pr.tv)) return 'distribute';
  return 'move';
}

const vName = v => VARS[v] || 'x';

function say(text, tone) { App.prob.msg = { text, tone: tone || 'info' }; renderStatus(); }

function slip(cat, neg) {
  const s = App.prob.slips;
  s[cat]++;
  if (neg) s.neg++;
}

function scoreOf(pr) {
  const s = pr.slips;
  const sc = 1 - 0.15 * s.move - 0.12 * (s.add + s.mul) - 0.08 * s.like - 0.25 * s.reveal - pr.penalty;
  return Math.max(0, Math.min(1, sc));
}

// ---------- play screen ----------
function renderPlay() {
  App.screen = 'play';
  const pr = App.prob, sess = App.sess;
  root().className = 'playing';
  const dots = Array.from({ length: sess.len }, (_, i) => {
    const r = sess.results[i];
    const cls = r ? (r.score >= 0.6 ? 'done' : 'rough') : (i === sess.results.length ? 'now' : '');
    return `<i class="${cls}"></i>`;
  }).join('');
  root().innerHTML = `<section class="play">
    <header class="bar">
      <button class="icon-btn" data-act="exit" aria-label="Leave this round">${ICON.close}</button>
      <div class="track" role="img" aria-label="Problem ${sess.results.length + 1} of ${sess.len}">${dots}</div>
      <span class="pill ${pr.review ? '' : 'move'}">${esc(pr.skill.name)}${pr.review ? ' · review' : ''}</span>
      <button class="icon-btn hint-btn" data-act="hint" aria-label="Get a hint">${ICON.bulb}<span>Hint</span></button>
    </header>
    <div class="stage"><div class="work" id="work"></div><p class="status" id="status" aria-live="polite"></p></div>
    <div class="tray" id="tray"></div>
  </section>${modalH()}`;
  renderStage();
  renderTray();
}

function renderStage() {
  const pr = App.prob;
  const work = $('#work');
  if (!work) return;
  let rows = '';
  if (pr.sys) {
    const cls = pr.eq ? 'h' : 'b';
    pr.sys.E.forEach((E, i) => {
      const note = pr.sys.notes[i] ? `<span class="snote">${pr.sys.notes[i]}</span>` : '';
      rows += `<div class="${cls} l"><span class="sc m">${tagH(i)}${sideH(E.L)}</span></div><div class="${cls} e">=</div><div class="${cls} r"><span class="sc m">${sideH(E.R)}${note}</span></div>`;
    });
    const f = Object.keys(pr.sys.found);
    if (f.length) rows += `<div class="found">${f.map(v => `<span class="pill good"><span class="m">${vH(+v)} = ${fmtNum(pr.sys.found[v])}</span></span>`).join('')}</div>`;
    if (pr.eq) rows += '<div class="rule"></div>';
  }
  pr.work.forEach(w => {
    rows += `<div class="h l"><span class="sc m">${sideH(w.eq.L)}</span></div><div class="h e">=</div><div class="h r"><span class="sc m">${sideH(w.eq.R)}</span></div>`;
    if (w.move) {
      const t = moveH(w.move);
      rows += `<div class="mv l m">${t}</div><div class="mv e"></div><div class="mv r m">${t}</div>`;
    }
  });
  const busy = pr.task ? (pr.task.type === 'wrap' ? [pr.task.id] : pr.task.ids) : (pr.sel ? [pr.sel] : []);
  const o = { live: !pr.solved, sel: busy, hint: pr.hintIds, born: pr.born };
  if (pr.eq) rows += `<div class="c l"><span class="sc m">${sideH(pr.eq.L, o)}</span></div><div class="c e">=</div><div class="c r"><span class="sc m">${sideH(pr.eq.R, o)}</span></div>`;
  rows += `<div class="beam ${pr.solved ? 'won' : ''} ${pr.wobble ? 'wobble' : ''}" id="beam"><span class="bar-line"></span><span class="pivot"></span></div>`;
  work.innerHTML = `<div class="eqgrid" id="eqgrid">${rows}</div>`;
  pr.born = new Set();
  pr.wobble = false;
  fitEquation();
  work.scrollTop = work.scrollHeight;
  renderStatus();
}

// Shrink the type until the widest side fits on its half of the beam.
function fitEquation() {
  const grid = $('#eqgrid');
  if (!grid) return;
  const W = grid.clientWidth;
  const base = Math.max(34, Math.min(92, innerWidth * 0.085, innerHeight * 0.095));
  const hBase = Math.max(18, base * 0.42);
  grid.style.setProperty('--cs', base + 'px');
  grid.style.setProperty('--hs', hBase + 'px');
  grid.style.setProperty('--bs', base * 0.72 + 'px');
  const fit = (sel, eqSel, prop, size) => {
    const els = [...grid.querySelectorAll(sel)];
    if (!els.length) return;
    const widest = Math.max(...els.map(e => e.offsetWidth));
    const eqEl = grid.querySelector(eqSel);
    const need = 2 * widest + (eqEl ? eqEl.offsetWidth : 0) + 8;
    if (need > W) grid.style.setProperty(prop, Math.max(14, size * W / need) + 'px');
  };
  fit('.c .sc', '.c.e', '--cs', base);
  fit('.h .sc, .mv', '.h.e', '--hs', hBase);
  fit('.b .sc', '.b.e', '--bs', base * 0.72);
}

function renderStatus() {
  const el = $('#status');
  if (!el) return;
  const pr = App.prob;
  const ph = phase(pr);
  let text, tone = '';
  const coached = !(pr.review && App.p.skills[pr.skill.id].mastered);
  if (pr.msg) { text = pr.msg.text; tone = pr.msg.tone; }
  else if (ph === 'intro') text = pr.sys ? 'Here are your two equations. Both are true at the same time.' : 'Here’s your equation.';
  else if (ph === 'solved') { text = `Solved! ${answerH(pr)}`; tone = 'good'; }
  else if (ph === 'calc') text = 'Work it out below.';
  else if (ph === 'sys-plan') text = coached ? 'Make x or y disappear, so only one letter is left.' : 'Your plan?';
  else if (ph === 'sys-back') {
    const v = +Object.keys(pr.sys.found)[0];
    text = `You found ${eqH({ L: [T(1, v)], R: [T(pr.sys.found[v], 0)] })}. Now find ${vName(3 - v)}.`;
  }
  else if (ph === 'move' && pr.sys && pr.tv) text = coached ? `Your move: solve for ${vName(pr.tv)}.` : 'Your move.';
  else if (ph === 'move' && !pr.strict) text = coached ? `Your move: get ${vName(pr.tv)} by itself. x-terms count as loose terms here.` : 'Your move.';
  else if (ph === 'tidy') {
    const wrapLeft = [...pr.eq.L, ...pr.eq.R].some(isPendingWrap);
    text = !coached ? 'Simplify.' : wrapLeft ? 'Finish your move: tap each highlighted part to work it out.'
      : 'Tidy up: tap two like terms on the same side to combine them.';
  }
  else if (ph === 'distribute') text = coached ? 'Something can still be simplified before your next move.' : 'Simplify.';
  else text = coached ? 'Your move: what will you do to both sides?' : 'Your move.';
  el.className = 'status ' + tone;
  el.innerHTML = text;
}

// ---------- tray ----------
function renderTray() {
  const tray = $('#tray');
  if (!tray) return;
  const pr = App.prob;
  const ph = phase(pr);
  if (ph === 'intro') tray.innerHTML = introH();
  else if (ph === 'solved') tray.innerHTML = solvedH();
  else if (ph === 'calc') tray.innerHTML = calcH();
  else if (ph === 'sys-plan') tray.innerHTML = sysPlanH();
  else if (ph === 'sys-back') tray.innerHTML = sysBackH();
  else tray.innerHTML = moveH_panel();
}

// vars: letters to offer as keys ([] for none, [1] for x, [1, 2] for x and y); on: the one switched on
function keypadH(vars, on) {
  const k = (v, label, cls, aria) => `<button type="button" class="key ${cls || ''}" data-act="key" data-k="${v}" aria-label="${aria || v}">${label}</button>`;
  vars = vars || [];
  let h = '';
  const span = vars.length === 1 ? 4 : 2;
  vars.forEach((v, i) => {
    h += `<button type="button" class="key ${VARS[v]}k ${on === v ? 'on' : ''}" data-act="key" data-k="${VARS[v]}" aria-label="${VARS[v]}" style="grid-column:4;grid-row:${1 + i * span} / span ${span};height:auto">${VARS[v]}</button>`;
  });
  ['7', '8', '9', '4', '5', '6', '1', '2', '3'].forEach(d => { h += k(d, d); });
  h += k('neg', '(' + MINUS + ')', 'fn', 'make negative') + k('0', '0') + k('back', '⌫', 'fn', 'delete');
  return `<div class="keypad ${vars.length ? 'withx' : ''}">${h}</div>`;
}

function moveH_panel() {
  const pr = App.prob;
  const locked = !ready(pr.eq, pr.tv);
  const mv = pr.mv;
  const sym = { add: '+', sub: MINUS, mul: '×', div: '÷' };
  const opBtn = (op, label) => `<button type="button" class="op ${mv.op === op ? 'on' : ''}" data-act="op" data-op="${op}" aria-label="${label}">${sym[op]}</button>`;
  let preview;
  if (!mv.op && !mv.digits && !mv.v) preview = '<span class="ghost">Pick + − × ÷, then a number</span>';
  else {
    let val = (mv.digits ? nH(mv.digits) : (mv.v ? '' : '<span class="ghost">…</span>')) + (mv.v ? vH(mv.v) : '');
    if (mv.neg) val = (mv.op === 'mul' || mv.op === 'div') ? pH('(') + MINUS + val + pH(')') : MINUS + val;
    preview = `<span class="m" id="mvPreview">${mv.op ? sym[mv.op] + ' ' : ''}${val}</span><span class="both">to both<br>sides</span>`;
  }
  const canApply = !locked && mv.op && (mv.digits || mv.v);
  return `<div class="panel ${locked ? 'locked' : ''}">
    <div class="panel-main">
      <div class="panel-head"><span class="eyebrow">${locked ? 'Not yet' : 'Your move'}</span>
        <span class="lead">${locked ? 'Simplify the equation first' : 'Do the same to both sides'}</span></div>
      <div class="ops">${opBtn('add', 'add')}${opBtn('sub', 'subtract')}${opBtn('mul', 'multiply')}${opBtn('div', 'divide')}</div>
      <div class="preview" id="preview">${preview}</div>
      <button type="button" class="btn primary big go" data-act="apply" ${canApply ? '' : 'disabled'}>Do it to both sides</button>
    </div>
    ${keypadH(pr.vars, mv.v)}
  </div>`;
}

// ---------- two equations: the plan and the second half ----------
function sysPlanH() {
  const pr = App.prob, a = pr.sys.act;
  const hinted = key => pr.hintActs.includes(key) ? 'hinted' : '';
  const btn = (key, label, aria) => `<button type="button" class="sysbtn ${hinted(key)} ${a.kind === key ? 'on' : ''}" data-act="sys" data-kind="${key}" aria-label="${aria}">${label}</button>`;
  const canSub = [0, 1].some(i => solvedFor(pr.sys.E[i]));
  const k = pr.sys.act.digits;
  const scaleReady = a.kind === 'scale' && a.i !== null && k;
  const scalePreview = a.kind === 'scale'
    ? `<span class="m">${a.i !== null ? tagH(a.i) : '?'} ${oH('×')} ${k ? nH((a.neg ? MINUS : '') + k) : '<span class="ghost">…</span>'}</span>` : '';
  return `<div class="panel">
    <div class="panel-main">
      <div class="panel-head"><span class="eyebrow">Your plan</span><span class="lead">Make x or y disappear</span></div>
      <div class="sysrow"><span class="eyebrow">Add or subtract the equations</span>
        ${btn('add', `${tagH(0)} + ${tagH(1)}`, 'add equation 1 and equation 2')}
        ${btn('sub', `${tagH(0)} − ${tagH(1)}`, 'equation 1 minus equation 2')}
        ${btn('rsub', `${tagH(1)} − ${tagH(0)}`, 'equation 2 minus equation 1')}</div>
      <div class="sysrow"><span class="eyebrow">Multiply one equation</span>
        <button type="button" class="sysbtn ${hinted('scale0')} ${a.kind === 'scale' && a.i === 0 ? 'on' : ''}" data-act="sys-scale" data-i="0" aria-label="multiply equation 1">${tagH(0)} ×</button>
        <button type="button" class="sysbtn ${hinted('scale1')} ${a.kind === 'scale' && a.i === 1 ? 'on' : ''}" data-act="sys-scale" data-i="1" aria-label="multiply equation 2">${tagH(1)} ×</button>
        ${a.kind === 'scale' ? `<span class="preview" id="preview" style="min-height:52px">${scalePreview}</span>
        <button type="button" class="btn primary" data-act="sys-scale-go" ${scaleReady ? '' : 'disabled'}>Multiply</button>` : ''}</div>
      ${canSub ? `<div class="sysrow"><span class="eyebrow">Substitute</span>
        ${btn('subst0', `Put ${tagH(0)} into ${tagH(1)}`, 'put equation 1 into equation 2')}
        ${btn('subst1', `Put ${tagH(1)} into ${tagH(0)}`, 'put equation 2 into equation 1')}</div>` : ''}
    </div>
    ${a.kind === 'scale' ? keypadH([]) : ''}
  </div>`;
}

function sysBackH() {
  const pr = App.prob;
  const v = +Object.keys(pr.sys.found)[0], val = pr.sys.found[v];
  const b = i => `<button type="button" class="sysbtn ${pr.hintActs.includes('back' + i) ? 'hinted' : ''}" data-act="sys-back" data-i="${i}">Put <span class="m">${vH(v)} = ${fmtNum(val)}</span> into ${tagH(i)}</button>`;
  return `<div class="panel" style="grid-template-columns:1fr">
    <div class="panel-main">
      <div class="panel-head"><span class="eyebrow">Halfway there</span><span class="lead">Use ${vName(v)} = ${fmtNum(val)} to find ${vName(3 - v)}</span></div>
      <div class="sysrow">${b(0)}${b(1)}</div>
      <p class="note" style="margin:0">Either equation works. Pick the one that looks easier.</p>
    </div>
  </div>`;
}

function partExprH(part) {
  if (part.kind === 'add') return sideH([part.a, part.b]);
  if (part.kind === 'mul') {
    const b = itemSigned(part.b, true);
    return nH(fmtNum(part.a)) + oH('·') + (sgn(part.b) < 0 ? pH('(') + b + pH(')') : b);
  }
  return itemSigned(part.a, true) + oH('÷') + nH(part.b < 0 ? '(' + fmtNum(part.b) + ')' : part.b);
}

function unitH(part) {
  if (part.unit === 'x' || part.unit === 'y') return vH(VARS.indexOf(part.unit));
  if (part.unit === 'group') return pH('(') + sideH(part.groupItems) + pH(')');
  return '';
}

function calcH() {
  const pr = App.prob, t = pr.task, part = t.parts[t.i];
  const verb = part.kind === 'add' ? 'Combine' : part.kind === 'mul' ? 'Multiply' : 'Divide';
  const dots = t.parts.length > 1
    ? `<span class="part-dots" aria-label="Part ${t.i + 1} of ${t.parts.length}">${t.parts.map((_, i) => `<i class="${i < t.i ? 'done' : i === t.i ? 'now' : ''}"></i>`).join('')}</span>` : '';
  const entry = pr.entry ? pr.entry.replace('-', MINUS) : '?';
  const unitNote = part.unit === 'x' || part.unit === 'y' ? `<div class="note">${part.unit} on its own means 1${part.unit}.</div>` : '';
  const help = t.help ? `<div class="help ${t.help.bad ? 'bad' : ''}">${t.help.text}${t.help.svg || ''}</div>` : unitNote;
  return `<div class="panel">
    <div class="panel-main">
      <div class="panel-head"><span class="eyebrow">Work it out ${dots}</span><span class="lead">${verb}</span></div>
      <div class="calc-expr m">${partExprH(part)}${oH('=')}<span class="slot ${pr.entry ? '' : 'empty'}" id="slot">${entry}</span>${unitH(part)}</div>
      ${help}
      <button type="button" class="btn primary big go" data-act="check" ${pr.entry && pr.entry !== '-' || (pr.entry === '-' && part.unit) ? '' : 'disabled'}>Check</button>
    </div>
    ${keypadH(false)}
  </div>`;
}

function introH() {
  const sk = App.prob.skill;
  return `<div class="intro-panel">
    <div><span class="eyebrow">New skill</span><h2>${esc(sk.name)}</h2><p>${esc(sk.tip)}</p></div>
    <button type="button" class="btn primary big" data-act="intro-ok">Let’s go</button>
  </div>`;
}

// The final answer: x = 5, y = 10 − 2x, or x = 7 and y = 3.
function answerH(pr) {
  if (pr.sys) return [1, 2].map(v => `${vH(v)}${oH('=')}${nH(fmtNum(pr.sys.found[v]))}`).join('<span class="note" style="margin:0 14px">and</span>');
  const rest = solvedSideOf(pr.eq, pr.tv, pr.strict) || [];
  return `${vH(pr.tv)}${oH('=')}${sideH(rest)}`;
}

// Plug the answer back into the original to show it balances.
function checkH(pr) {
  const row = (label, eq, vals) => {
    const vL = evalSide(eq.L, vals), vR = evalSide(eq.R, vals);
    return `<span class="lbl">${label}</span><span>${sideH(eq.L, { sub: vals })}${oH('=')}${sideH(eq.R, { sub: vals })}
      <span class="note" style="margin-left:10px">${fmtNum(vL)} and ${fmtNum(vR)} ${vL === vR ? '✓' : ''}</span></span>`;
  };
  if (pr.sys) {
    const vals = pr.sys.found;
    return pr.original.sys.map((E, i) => row('Check ' + TAGS[i], E, vals)).join('');
  }
  const o = pr.original;
  if (pr.strict) return row('Check', o, { [pr.tv]: solvedValue(pr.eq, pr.tv) });
  // Solve for y: try a sample x in the answer, then in the original.
  const rest = solvedSideOf(pr.eq, pr.tv, false) || [];
  const xs = 2, ys = evalSide(rest, { 1: xs });
  return `<span class="lbl">Try</span><span>${vH(1)} = ${nH(xs)}: ${vH(2)} = ${sideH(rest, { sub: { 1: xs } })} = ${nH(fmtNum(ys))}</span>`
    + row('Check', o, { 1: xs, 2: ys });
}

function solvedH() {
  const pr = App.prob;
  const check = checkH(pr);
  const s = pr.slips;
  const slips = s.move + s.add + s.mul + s.like;
  const moves = pr.work.filter(w => w.move).length;
  const last = App.sess.results.length >= App.sess.len;
  const r = App.sess.results[App.sess.results.length - 1];
  return `<div class="solved-panel">
    <div class="panel-main">
      <h2>${slips === 0 && pr.hints === 0 ? 'Perfectly balanced!' : 'Solved!'}</h2>
      <div class="answer m">${answerH(pr)}</div>
      <div class="checkline m">${check}</div>
      <div class="chips">
        <span class="pill">${moves} move${moves === 1 ? '' : 's'}</span>
        <span class="pill ${slips ? 'x' : 'good'}">${slips ? slips + ' slip' + (slips > 1 ? 's' : '') : 'No slips'}</span>
        ${pr.hints ? `<span class="pill">${pr.hints} hint${pr.hints > 1 ? 's' : ''}</span>` : ''}
        ${r && r.newlyMastered ? `<span class="pill good">Skill mastered: ${esc(pr.skill.name)}</span>` : ''}
      </div>
    </div>
    <button type="button" class="btn primary big" data-act="next">${last ? 'See how it went' : 'Next problem'}</button>
  </div>`;
}

// ---------- interactions: equation ----------
function snapshot() {
  const pr = App.prob;
  const scaling = pr.sys && pr.sys.work && pr.sys.work.kind === 'scale';
  if (tidy(pr.eq) || (!pr.work.length && !scaling)) {
    const last = pr.work[pr.work.length - 1];
    if (!last || last.eq !== pr.eq) pr.work.push({ eq: cloneEq(pr.eq), move: null });
  }
}

function onToken(id) {
  const pr = App.prob;
  const ph = phase(pr);
  if (['intro', 'solved', 'calc'].includes(ph) || !pr.eq) return;
  const loc = findItem(pr.eq, id);
  if (!loc) return;
  const it = loc.item;
  pr.hintIds = [];

  if (it.k === 'g' && it.m === 1) {
    // A plain bracket from substituting: nothing to multiply, the brackets just come off.
    snapshot();
    const before = pr.eq;
    pr.eq = replaceItem(pr.eq, it.id, reId(it.items));
    markBorn(before, pr.eq);
    pr.sel = null; pr.msg = null;
    afterChange();
    return;
  }
  if (isPendingWrap(it) || it.k === 'g') {
    pr.sel = null;
    snapshot();
    pr.task = { type: 'wrap', id: it.id, parts: wrapParts(it), i: 0, results: [], wrong: 0, help: null };
    pr.entry = ''; pr.msg = null;
    renderStage(); renderTray();
    return;
  }
  if (it.k === 'f') {
    say(`This fraction doesn’t divide evenly yet. To undo ÷ ${it.d}, what could you do to both sides?`);
    return;
  }

  const side = pr.eq[loc.side];
  if (pr.sel === null) {
    const partner = side.some(o => o.k === 't' && o.id !== id && o.v === it.v);
    if (!partner) {
      say(ph === 'move' ? 'Nothing to combine here. Choose a move below.'
        : `Nothing on this side combines with ${fmtTermText(it.c, it.v)}.`);
      return;
    }
    pr.sel = id;
    pr.msg = { text: 'Now tap a like term on the same side.', tone: 'info' };
    renderStage();
    return;
  }
  if (pr.sel === id) { pr.sel = null; pr.msg = null; renderStage(); return; }
  const a = findItem(pr.eq, pr.sel);
  if (a.side !== loc.side) {
    slip('like'); Sound.bad();
    pr.sel = null;
    pr.msg = { text: 'Only combine terms on the same side of the =.', tone: 'bad' };
    renderStage();
    return;
  }
  if (a.item.v !== it.v) {
    slip('like'); Sound.bad();
    pr.sel = null;
    pr.msg = { text: `${fmtTermText(a.item.c, a.item.v)} and ${fmtTermText(it.c, it.v)} aren’t like terms. Numbers go with numbers, x-terms with x-terms.`, tone: 'bad' };
    renderStage();
    return;
  }
  snapshot();
  pr.task = { type: 'combine', ids: [a.item.id, it.id], parts: [combinePart(a.item, it)], i: 0, results: [], wrong: 0, help: null };
  pr.sel = null; pr.entry = ''; pr.msg = null;
  renderStage(); renderTray();
}

// ---------- interactions: calculation ----------
function partNeg(part) {
  const vals = [part.ans];
  const pull = v => { if (typeof v === 'number') vals.push(v); else if (v) vals.push(v.k === 't' ? v.c : v.k === 'g' ? v.m : v.d || 1); };
  pull(part.a); pull(part.b);
  return vals.some(v => v < 0);
}

function signRule(a, b) {
  return (a < 0) === (b < 0) ? 'Same signs give a positive answer.' : 'Different signs give a negative answer.';
}

function numberLine(a, b) {
  const end = a + b;
  const lo = Math.min(0, a, end) - 1, hi = Math.max(0, a, end) + 1;
  if (hi - lo > 26) return '';
  const W = 520, H = 92, pad = 20, y = 64;
  const X = v => pad + (v - lo) * (W - 2 * pad) / (hi - lo);
  const every = hi - lo > 16 ? 2 : 1;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Number line: start at ${a}, move ${Math.abs(b)} ${b < 0 ? 'left' : 'right'}">`;
  s += `<line class="nl-axis" x1="${pad - 10}" y1="${y}" x2="${W - pad + 10}" y2="${y}" stroke-width="2"/>`;
  for (let v = lo; v <= hi; v++) {
    s += `<line class="nl-tick" x1="${X(v)}" y1="${y - 6}" x2="${X(v)}" y2="${y + 6}" stroke-width="${v === 0 ? 2.5 : 1.2}"/>`;
    if (v % every === 0 || v === a) s += `<text class="nl-label ${v === 0 ? 'nl-zero' : ''}" x="${X(v)}" y="${y + 22}" text-anchor="middle">${fmtNum(v)}</text>`;
  }
  const x1 = X(a), x2 = X(end), top = y - 14 - Math.min(34, Math.abs(x2 - x1) * 0.35);
  s += `<path class="nl-arc" d="M${x1} ${y - 8} Q${(x1 + x2) / 2} ${top} ${x2} ${y - 8}" stroke-width="2.5"/>`;
  s += `<path class="nl-head" d="M${x2} ${y - 4} l-5 -9 l10 0 z"/>`;
  s += `<circle class="nl-start" cx="${x1}" cy="${y}" r="5"/>`;
  s += `<text class="nl-step" x="${(x1 + x2) / 2}" y="${top - 4}" text-anchor="middle">${b < 0 ? MINUS : '+'}${Math.abs(b)}</text>`;
  return s + '</svg>';
}

function partHelp(part) {
  if (part.kind === 'add') {
    const a = part.a.c, b = part.b.c;
    if (part.unit === 'x' || part.unit === 'y') {
      const u = part.unit, v = VARS.indexOf(u);
      return { text: `Count the ${u}’s: ${fmtTermText(a, v)} is ${fmtNum(a)} ${u}’s and ${fmtTermText(b, v)} is ${fmtNum(b)} ${u}’s. Put them together.` };
    }
    return { text: `Start at ${fmtNum(a)} and move ${Math.abs(b)} to the ${b < 0 ? 'left' : 'right'}.`, svg: numberLine(a, b) };
  }
  if (part.kind === 'mul') {
    const m = part.a, b = part.b;
    if (b.k === 't') {
      const what = b.v ? `the number in front of ${VARS[b.v]} (${fmtNum(b.c)})` : fmtNum(b.c);
      return { text: `Multiply ${fmtNum(m)} by ${what}. ${signRule(m, b.c)}` };
    }
    if (b.k === 'f') return { text: `Multiplying by ${fmtNum(m)} and dividing by ${b.d}: work out ${fmtNum(m)} ÷ ${b.d} first. If they match, they cancel to 1.` };
    return { text: `Multiply the numbers in front: ${fmtNum(m)} · ${fmtNum(b.m)}. The bracket stays the same.` };
  }
  const a = part.a, d = part.b;
  if (a.k === 't') {
    const num = a.c;
    return { text: `What times ${fmtNum(d)} makes ${fmtNum(num)}?${a.v ? ` Only the number in front of ${VARS[a.v]} gets divided.` : ''} ${signRule(num, d)}` };
  }
  return { text: `Divide the number in front: ${fmtNum(a.m)} ÷ ${fmtNum(d)}. The bracket stays the same.` };
}

function checkAnswer() {
  const pr = App.prob, t = pr.task;
  if (!t) return;
  const part = t.parts[t.i];
  if (!pr.entry) return;
  const val = pr.entry === '-' ? -1 : Number(pr.entry);
  if (pr.entry === '-' && !part.unit) return;
  if (val === part.ans) {
    Sound.good();
    t.results.push(...part.build(val));
    t.i++; t.wrong = 0; t.help = null; pr.entry = '';
    if (t.i >= t.parts.length) return finishTask();
    renderTray();
    return;
  }
  t.wrong++;
  slip(part.kind === 'add' ? 'add' : 'mul', partNeg(part));
  Sound.bad();
  if (t.wrong === 1) t.help = { text: 'Not quite. Try again.', bad: true };
  else if (t.wrong === 2) t.help = partHelp(part);
  else {
    if (t.wrong === 3) pr.slips.reveal++;
    const shown = fmtNum(part.ans) + (part.unit === 'x' || part.unit === 'y' ? part.unit : '');
    t.help = { text: `It’s <b>${shown}</b>. Tap it in to keep going.`, bad: true };
  }
  pr.entry = '';
  renderTray();
  const slot = $('#slot');
  if (slot) slot.classList.add('shake');
}

function finishTask() {
  const pr = App.prob, t = pr.task;
  const before = pr.eq;
  pr.eq = t.type === 'wrap' ? replaceItem(pr.eq, t.id, t.results) : combineItems(pr.eq, t.ids[0], t.ids[1], t.results);
  markBorn(before, pr.eq);
  pr.task = null; pr.hintLevel = 0; pr.hintIds = []; pr.msg = null;
  afterChange();
}

function markBorn(before, after) {
  const old = new Set([...before.L, ...before.R].map(i => i.id));
  App.prob.born = new Set([...after.L, ...after.R].filter(i => !old.has(i.id)).map(i => i.id));
}

function afterChange() {
  const pr = App.prob;
  if (tidy(pr.eq)) {
    clearFresh(pr.eq);
    if (pr.sys) {
      const S = pr.sys, w = S.work;
      if (w.kind === 'scale') {
        // The multiplied equation goes back on the board.
        S.E[w.i] = pr.eq;
        S.notes[w.i] = (S.notes[w.i] ? S.notes[w.i] + ' ' : '') + '×' + (w.k < 0 ? '(' + fmtNum(w.k) + ')' : w.k);
        pr.eq = null; pr.work = []; S.work = null;
        renderStage(); renderTray();
        return;
      }
      if (!pr.tv) pr.tv = remainingVar(pr.eq);
      if (isSolved(pr.eq, pr.tv, true)) {
        S.found[pr.tv] = solvedValue(pr.eq, pr.tv);
        if (Object.keys(S.found).length === 2) return solved();
        Sound.good();
        S.stage = 'back'; S.work = null;
        pr.eq = null; pr.work = []; pr.tv = null; pr.hintLevel = 0; pr.hintActs = [];
        renderStage(); renderTray();
        return;
      }
    } else if (isSolved(pr.eq, pr.tv, pr.strict)) return solved();
  }
  renderStage(); renderTray();
}

// ---------- two equations: actions ----------
const SYS_WHY = {
  nocancel: 'That keeps both x and y. Look for a letter whose numbers match: the same number means subtract, opposites mean add.',
  zero: 'Multiplying by 0 wipes out the equation.',
  one: 'Multiplying by 1 changes nothing. Which number would make the x’s or the y’s match?',
  already: 'A letter already matches. Add or subtract the equations now.',
  nomatch: 'That doesn’t make the x’s or the y’s match. Look at the numbers in front of one letter in both equations.',
  notsolved: 'That equation doesn’t say what x or y equals yet. Substitution needs one like y = 2x + 1.',
  novar: 'The other equation doesn’t have that letter.',
};

function sysDo(a) {
  const pr = App.prob, S = pr.sys;
  const chk = sysCheck(S.E, a);
  if (!chk.ok) {
    slip('move'); Sound.bad();
    let why = SYS_WHY[chk.why] || 'That doesn’t help yet.';
    // Picked add but subtract would work (or the other way round): say so.
    if (chk.why === 'nocancel') {
      const other = ['add', 'sub', 'rsub'].find(k => k !== a.kind && sysCheck(S.E, { kind: k }).ok);
      if (other) why = other === 'add' ? 'Close! The numbers are opposites, so subtracting doubles them. Add instead.'
        : 'Close! The numbers are the same, so adding doubles them. Subtract instead.';
    }
    pr.msg = { text: why, tone: 'bad' };
    renderStatus();
    return;
  }
  Sound.move();
  pr.hintLevel = 0; pr.hintActs = []; pr.msg = null;
  S.act = { kind: null, i: null, digits: '', neg: false };
  S.work = a;
  pr.work = [];
  pr.tv = null;
  const before = { L: [], R: [] };
  pr.eq = sysApply(S.E, a);
  markBorn(before, pr.eq);
  pr.wobble = true;
  afterChange();
}

function sysBack(i) {
  const pr = App.prob, S = pr.sys;
  const v = +Object.keys(S.found)[0];
  Sound.move();
  S.work = { kind: 'back', i };
  pr.hintLevel = 0; pr.hintActs = []; pr.msg = null;
  pr.tv = 3 - v;
  pr.eq = plugValue(S.E[i], v, S.found[v]);
  pr.work = [];
  markBorn({ L: [], R: [] }, pr.eq);
  afterChange();
}

// ---------- interactions: moves ----------
function currentMove() {
  const mv = App.prob.mv;
  if (!mv.op || (!mv.digits && !mv.v)) return null;
  let n = mv.digits ? parseInt(mv.digits, 10) : 1;
  if (mv.neg) n = -n;
  const v = mv.v || 0;
  if (mv.op === 'add') return { op: 'add', n, v };
  if (mv.op === 'sub') return { op: 'add', n: -n, v };
  return { op: mv.op, n, v };
}

function moveFeedback(eq, mv, tv) {
  tv = tv || 1;
  const N = vName(tv);
  const xs = [hasVar(eq.L, tv), hasVar(eq.R, tv)];
  const terms = [...eq.L, ...eq.R];
  if (mv.op !== 'add' && mv.v) return `Multiplying or dividing by a letter makes things messier. Aim to get ${N} by itself.`;
  if (mv.op === 'div' && mv.n === 0) return 'Dividing by 0 is never allowed.';
  if (mv.op === 'mul' && mv.n === 0) return `Multiplying by 0 turns both sides into 0, and ${N} disappears.`;
  if (mv.op === 'add' && mv.n === 0) return `Adding 0 changes nothing. What is attached to ${N}?`;
  if ((mv.op === 'mul' || mv.op === 'div') && Math.abs(mv.n) === 1 && mv.n > 0) return `${mv.op === 'mul' ? 'Multiplying' : 'Dividing'} by 1 changes nothing.`;
  if (mv.op === 'add') {
    const sideTerms = [];
    [eq.L, eq.R].forEach((s, i) => { if (xs[i]) s.forEach(it => { if (it.k === 't') sideTerms.push(it); }); });
    const what = mv.v ? fmtTermText(1, mv.v).replace(/^1/, '') + '-term' : 'number';
    if (mv.v === tv) {
      if (!(xs[0] && xs[1])) return `That keeps the balance, but ${N} is only on one side. Adding ${N}-terms would put ${N} on both sides.`;
      if (terms.some(it => it.k === 't' && it.v === tv && it.c === mv.n)) return `Careful with the sign: that makes the ${N}-term bigger instead of cancelling it. What cancels ${fmtSignedText(mv.n, tv)}?`;
      return `That keeps the balance, but no ${N}-term cancels. Pick a ${N}-term to remove. What cancels it?`;
    }
    if (sideTerms.some(it => it.v === mv.v && it.c === mv.n)) return `Careful with the sign: that doubles the ${what} instead of cancelling it. What cancels ${fmtSignedText(mv.n, mv.v)}?`;
    if (terms.some(it => it.k === 't' && it.v === mv.v && it.c === -mv.n)) {
      if (xs[0] && xs[1]) return `Gather the ${N}-terms on one side first. The rest can wait.`;
      return `That cancels the ${what} on the side without ${N}. We want it to end up there. Cancel the one on the ${N} side instead.`;
    }
    return `That keeps the balance, but nothing cancels. Look at what sits next to ${N}. What would cancel it?`;
  }
  const hasFrac = terms.some(it => it.k === 'f');
  if (mv.op === 'mul') {
    if (hasFrac) {
      const d = terms.find(it => it.k === 'f').d;
      return `Multiplying by ${fmtNum(mv.n)} doesn’t clear the ÷ ${d}. What undoes dividing by ${d}?`;
    }
    return `Multiplying makes the numbers bigger. What is being done to ${N} that you can undo?`;
  }
  // divide
  if (hasFrac) return 'There’s a fraction, and dividing makes it worse. What undoes dividing?';
  if (xs[0] && xs[1]) return `${N} is on both sides. Gather the ${N}-terms on one side first.`;
  const coefs = terms.map(it => it.k === 't' ? it.c : it.m);
  const divides = coefs.every(c => c % mv.n === 0);
  if (divides) return `That works, but it makes ${N}’s number negative. Try dividing by ${Math.abs(mv.n)} instead.`;
  const xside = xs[0] ? eq.L : eq.R;
  if (xside.some(it => it.k === 't' && it.v !== tv)) return `Not everything divides evenly by ${fmtNum(mv.n)}. Undo the + or ${MINUS} first, then divide.`;
  return `${fmtNum(mv.n)} doesn’t divide everything evenly. What number is multiplying ${N}?`;
}

function applyMoveTap() {
  const pr = App.prob;
  if (!pr.eq || !ready(pr.eq, pr.tv)) return;
  const mv = currentMove();
  if (!mv) return;
  const ok = productiveMoves(pr.eq, pr.tv).some(m => moveKey(m) === moveKey(mv));
  if (!ok) {
    slip('move'); Sound.bad();
    pr.msg = { text: moveFeedback(pr.eq, mv, pr.tv), tone: 'bad' };
    renderStatus();
    const p = $('#preview');
    if (p) { p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); }
    return;
  }
  Sound.move();
  pr.work.push({ eq: cloneEq(pr.eq), move: mv });
  const before = pr.eq;
  pr.eq = applyMove(pr.eq, mv);
  markBorn(before, pr.eq);
  pr.mv = { op: null, digits: '', neg: false, v: 0 };
  pr.hintLevel = 0; pr.hintIds = []; pr.msg = null; pr.wobble = true;
  afterChange();
}

function onKey(k) {
  const pr = App.prob;
  const ph = phase(pr);
  if (ph === 'calc') {
    if (k === 'back') pr.entry = pr.entry.slice(0, -1);
    else if (k === 'neg') pr.entry = pr.entry.startsWith('-') ? pr.entry.slice(1) : '-' + pr.entry;
    else if (/^\d$/.test(k) && pr.entry.replace('-', '').length < 4) pr.entry = (pr.entry === '0' ? '' : pr.entry === '-0' ? '-' : pr.entry) + k;
    renderTray();
  } else if (ph === 'sys-plan') {
    const a = pr.sys.act;
    if (a.kind !== 'scale') return;
    if (k === 'back') { if (a.digits) a.digits = a.digits.slice(0, -1); else a.neg = false; }
    else if (k === 'neg') a.neg = !a.neg;
    else if (/^\d$/.test(k) && a.digits.length < 2) a.digits = (a.digits === '0' ? '' : a.digits) + k;
    renderTray();
  } else if (ph === 'move' || ph === 'tidy' || ph === 'distribute') {
    if (!pr.eq || !ready(pr.eq, pr.tv)) return;
    const mv = pr.mv;
    if (k === 'back') { if (mv.v) mv.v = 0; else if (mv.digits) mv.digits = mv.digits.slice(0, -1); else mv.neg = false; }
    else if (k === 'neg') mv.neg = !mv.neg;
    else if (k === 'x' || k === 'y') { const v = VARS.indexOf(k); if (pr.vars.includes(v)) mv.v = mv.v === v ? 0 : v; }
    else if (/^\d$/.test(k) && mv.digits.length < 3) mv.digits = (mv.digits === '0' ? '' : mv.digits) + k;
    if (pr.msg && pr.msg.tone === 'bad') { pr.msg = null; renderStatus(); }
    renderTray();
  }
}

// ---------- hints ----------
function moveQuestion(eq, mv, tv) {
  const N = vName(tv);
  if (mv.op === 'add' && mv.v !== tv) return `Look at the ${fmtSignedText(-mv.n, mv.v)} on the side with ${N}. What would cancel it?`;
  if (mv.op === 'add') return `${N} is on both sides. To clear the ${fmtTermText(-mv.n, tv)}, what could you do to both sides?`;
  if (mv.op === 'mul') return `${N} is being divided by ${Math.abs(mv.n)}. What undoes dividing?`;
  if (Math.abs(mv.n) === 1) return `${MINUS}${N} means ${MINUS}1 times ${N}. What undoes multiplying by ${MINUS}1?`;
  const vside = hasVar(eq.L, tv) ? eq.L : eq.R;
  if (vside.length === 1 && vside[0].k === 'g') return `The whole bracket is multiplied by ${fmtNum(vside[0].m)}. Undo that, or tap the bracket to multiply it out.`;
  if (vside.length > 1 || eq.L.length + eq.R.length > 2) return `Every number in front divides by ${Math.abs(mv.n)}. What could you do to both sides?`;
  return `${N} is being multiplied by ${fmtNum(mv.n)}. What undoes multiplying?`;
}

function sysHint() {
  const pr = App.prob, S = pr.sys;
  const a = sysPreferred(S.E);
  const key = a.kind === 'scale' ? 'scale' + a.i : a.kind === 'subst' ? 'subst' + a.from : a.kind;
  if (pr.hintLevel === 0) {
    pr.msg = { text: 'Goal: one equation with only one letter. Can a letter cancel out, or does one equation already say what x or y equals?', tone: 'info' };
  } else if (pr.hintLevel === 1) {
    let t;
    if (a.kind === 'subst') { const s = solvedFor(S.E[a.from]); t = `Equation ${TAGS[a.from]} tells you what ${vName(s.v)} equals. Use that in the other equation.`; }
    else if (a.kind === 'scale') t = 'No letter matches yet. Multiply one equation so the x’s or the y’s have the same number in front.';
    else t = a.kind === 'add' ? 'One letter has opposite numbers in the two equations. What happens when you add opposites?'
      : 'One letter has the same number in both equations. What happens when you subtract them?';
    pr.msg = { text: t, tone: 'info' };
  } else {
    let t;
    if (a.kind === 'subst') t = `Put equation ${TAGS[a.from]} into the other one.`;
    else if (a.kind === 'scale') { t = `Multiply equation ${TAGS[a.i]} by ${fmtNum(a.k)}.`; S.act = { kind: 'scale', i: a.i, digits: String(Math.abs(a.k)), neg: a.k < 0 }; }
    else t = a.kind === 'add' ? 'Add the two equations.' : a.kind === 'sub' ? 'Subtract equation 2 from equation 1.' : 'Subtract equation 1 from equation 2.';
    pr.msg = { text: t, tone: 'info' };
    pr.hintActs = [key];
  }
}

function hint() {
  const pr = App.prob;
  const ph = phase(pr);
  if (ph === 'intro' || ph === 'solved') return;
  pr.hints++;
  pr.penalty += [0.06, 0.1, 0.18][Math.min(pr.hintLevel, 2)];

  if (ph === 'sys-plan') { sysHint(); pr.hintLevel++; renderStatus(); renderTray(); return; }
  if (ph === 'sys-back') {
    pr.msg = { text: 'Put the number you found into either equation, then solve it like before.', tone: 'info' };
    if (pr.hintLevel > 0) pr.hintActs = ['back0'];
    pr.hintLevel++; renderStatus(); renderTray();
    return;
  }
  if (ph === 'calc') {
    const t = pr.task;
    t.help = partHelp(t.parts[t.i]);
    renderTray();
    return;
  }
  if (ph === 'tidy' || ph === 'distribute') {
    let ids = [];
    const all = [...pr.eq.L, ...pr.eq.R];
    const wrap = all.find(isPendingWrap);
    if (ph === 'distribute') ids = all.filter(it => it.k === 'g').slice(0, 1).map(it => it.id);
    else if (wrap) ids = [wrap.id];
    else { const pair = likePair(pr.eq.L) || likePair(pr.eq.R); ids = pair.map(it => it.id); }
    if (pr.hintLevel === 0) {
      pr.msg = { text: ph === 'distribute' ? 'A letter is stuck inside a bracket. Multiply the bracket out first.'
        : wrap ? 'Your move isn’t finished. Each highlighted part still needs working out.'
        : 'Look for two like terms on the same side: two numbers, two x-terms, or two y-terms.', tone: 'info' };
    } else {
      pr.hintIds = ids;
      pr.msg = { text: 'Tap the glowing part' + (ids.length > 1 ? 's.' : '.'), tone: 'info' };
    }
    pr.hintLevel++;
    renderStage();
    return;
  }
  const mv = preferredMove(pr.eq, pr.tv);
  const N = vName(pr.tv);
  if (pr.hintLevel === 0) pr.msg = { text: `Goal: get ${N} all by itself. What is attached to ${N}, and what undoes it?`, tone: 'info' };
  else if (pr.hintLevel === 1) pr.msg = { text: moveQuestion(pr.eq, mv, pr.tv), tone: 'info' };
  else {
    pr.msg = { text: fmtMoveWords(mv) + '.', tone: 'info' };
    const op = mv.op === 'add' ? (mv.n < 0 ? 'sub' : 'add') : mv.op;
    const n = Math.abs(mv.n);
    pr.mv = { op, digits: mv.v && n === 1 ? '' : String(n), neg: mv.op !== 'add' && mv.n < 0, v: mv.v || 0 };
  }
  pr.hintLevel++;
  renderStatus(); renderTray();
}

// ---------- finishing ----------
function solved() {
  const pr = App.prob;
  pr.solved = true; pr.sel = null; pr.msg = null;
  const score = scoreOf(pr);
  const ms = Date.now() - pr.started;
  const s = pr.slips;
  const e = {};
  Object.keys(s).forEach(k => { if (s[k]) e[k] = s[k]; });
  const res = recordResult(App.p, pr.skill.id, score, { e, h: pr.hints, t: ms });
  App.sess.results.push({
    skill: pr.skill.id, score, review: pr.review, stepBack: pr.stepBack,
    newlyMastered: res.newlyMastered, eq: pr.original, slips: s, hints: pr.hints,
  });
  Store.save();
  Sound.win();
  renderPlay();
  confetti();
}

function next() {
  if (App.sess.results.length >= App.sess.len) return renderSummary();
  newProblem();
}

function endSession() {
  const r = App.sess.results;
  if (r.length) {
    App.p.sessions.push({ at: Date.now(), n: r.length, avg: Math.round(avg(r.map(x => x.score)) * 100) / 100 });
    if (App.p.sessions.length > 60) App.p.sessions.shift();
    Store.save();
  }
}

function renderSummary() {
  endSession();
  App.screen = 'summary';
  root().className = '';
  const r = App.sess.results;
  const clean = r.filter(x => x.score >= 0.85).length;
  const mastered = r.filter(x => x.newlyMastered).map(x => skillById(x.skill).name);
  const negSlips = r.reduce((a, x) => a + (x.slips.neg || 0), 0);
  const moveSlips = r.reduce((a, x) => a + (x.slips.move || 0), 0);
  const banners = [];
  mastered.forEach(n => banners.push(`<div class="banner good"><b>Skill mastered</b><span>${esc(n)}. The next skill is open.</span></div>`));
  if (negSlips >= 2) banners.push(`<div class="banner warn"><b>Negative numbers</b><span>They caused ${negSlips} slips. You’ll see more of them until they feel easy.</span></div>`);
  if (moveSlips >= 3) banners.push(`<div class="banner warn"><b>Choosing moves</b><span>Before each move, ask: what is being done to x, and what undoes it?</span></div>`);
  const list = r.map(x => {
    const cls = x.score >= 0.85 ? 'clean' : x.score >= 0.5 ? 'ok' : 'rough';
    const label = x.score >= 0.85 ? 'Clean' : x.score >= 0.5 ? 'A few slips' : 'Tricky';
    return `<li class="card"><span class="dot ${cls}"></span><span class="eqs">${problemH(x.eq)}</span><span class="pill">${label}</span></li>`;
  }).join('');
  root().innerHTML = `<main class="wrap summary">
    <header class="top"><div class="brand">${ICON.logo}<span>Balance</span></div></header>
    <h1>Round complete</h1>
    <p class="lede">${r.length} solved · ${clean} clean${clean === r.length ? '. Every single one!' : ''}</p>
    ${banners.join('')}
    <ul class="results">${list}</ul>
    <div class="row-actions">
      <button class="btn primary big" data-act="start">Another round</button>
      <button class="btn ghost big" data-act="home">Home</button>
    </div>
  </main>`;
}

// ---------- grown-ups ----------
const SLIP_INFO = {
  move: ['Choosing the move', 'Ask: what is being done to x, and what undoes it?'],
  add: ['Adding & subtracting', 'A number line helps, especially with negatives.'],
  mul: ['Multiplying & dividing', 'Times tables and the sign rules are worth a quick review.'],
  like: ['Like terms', 'Numbers combine with numbers, x-terms with x-terms.'],
  neg: ['Negative numbers', 'The app is mixing in extra negatives until these settle.'],
};

function renderParent() {
  App.screen = 'parent';
  root().className = '';
  const p = App.p;
  const total = SKILLS.reduce((a, s) => a + p.skills[s.id].n, 0);
  const recent = p.log.slice(-25);
  const cleanPct = recent.length ? Math.round(100 * recent.filter(r => r.sc >= 0.85).length / recent.length) : 0;
  const minutes = Math.round(p.log.reduce((a, r) => a + (r.t || 0), 0) / 60000);
  const rates = Object.keys(SLIP_INFO).map(k => ({ k, v: recent.length ? recent.filter(r => r.e && r.e[k]).length / recent.length : 0 }));
  const hintRate = recent.length ? recent.filter(r => r.h).length / recent.length : 0;
  const top = rates.slice().sort((a, b) => b.v - a.v)[0];
  const bars = rates.concat([{ k: 'hint', v: hintRate }]).map(r => {
    const label = r.k === 'hint' ? 'Used a hint' : SLIP_INFO[r.k][0];
    return `<div class="barrow"><span>${label}</span><span class="track2"><span class="fill" style="width:${Math.round(r.v * 100)}%;display:block"></span></span><span class="num">${Math.round(r.v * 100)}%</span></div>`;
  }).join('');
  const insight = !recent.length ? 'Nothing yet. This fills in after a few problems.'
    : top.v === 0 ? 'No slips in the last problems. Nice.'
    : `Most slips: <b>${SLIP_INFO[top.k][0].toLowerCase()}</b>. ${SLIP_INFO[top.k][1]}`;
  const rows = SKILLS.map((s, i) => {
    const st = p.skills[s.id];
    const state = skillState(p, i);
    const pct = st.recent.length ? Math.round(skillLevel(st) * 100) : 0;
    const due = st.mastered && st.due ? new Date(st.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—';
    return `<tr><td>${i + 1}. ${esc(s.name)}</td><td><span class="pill ${STATE_PILL[state][0]}">${STATE_PILL[state][1]}</span></td>
      <td><span class="mini"><i style="width:${pct}%"></i></span>${st.recent.length ? pct + '%' : '—'}</td><td>${st.n}</td><td>${due}</td></tr>`;
  }).join('');
  const seg = (act, vals, cur, fmt) => `<span class="seg">${vals.map(v => `<button type="button" class="${v === cur ? 'on' : ''}" data-act="${act}" data-v="${v}">${fmt ? fmt(v) : v}</button>`).join('')}</span>`;
  const placeOpts = SKILLS.map((s, i) => `<option value="${i}">${i + 1}. ${esc(s.name)}</option>`).join('');

  root().innerHTML = `<main class="wrap parent">
    <header class="top">
      <button class="btn ghost" data-act="home">${'<span style="width:18px;height:18px;display:inline-flex">' + ICON.back + '</span>'}Back</button>
      <div class="brand">${ICON.logo}<span>Balance</span></div>
    </header>
    <h1>For grown-ups</h1>
    <p class="lede">How practice is going, and the settings.</p>
    <div class="tiles">
      <div class="card tile"><div class="v">${total}</div><div class="k">Problems solved</div></div>
      <div class="card tile"><div class="v">${recent.length ? cleanPct + '%' : '—'}</div><div class="k">Clean solves (last 25)</div></div>
      <div class="card tile"><div class="v">${streak(p)}</div><div class="k">Day streak</div></div>
      <div class="card tile"><div class="v">${minutes}</div><div class="k">Minutes practiced</div></div>
    </div>
    <section class="card panelbox">
      <h3>Where the slips happen</h3>
      <p>${insight}</p>
      <div class="bars">${bars}</div>
      <p class="note" style="margin-top:12px">Share of the last ${recent.length || 25} problems with at least one slip of each kind.</p>
    </section>
    <section class="card panelbox">
      <h3>Skills</h3>
      <p>A skill counts as mastered after 3 to 4 clean solves in a row. Mastered skills come back for review after 1, 2, 4, 7, 14 and then 30 days. A slip shortens the gap.</p>
      <div class="tablewrap"><table class="sk"><thead><tr><th>Skill</th><th>Status</th><th>Level</th><th>Solved</th><th>Next review</th></tr></thead><tbody>${rows}</tbody></table></div>
    </section>
    <section class="card panelbox">
      <h3>Settings</h3>
      <div class="field"><label for="f-name">Name shown on the home screen</label><input id="f-name" type="text" maxlength="24" value="${esc(p.name)}" autocomplete="off"></div>
      <div class="field"><label>Problems per round</label>${seg('set-len', [6, 8, 10, 12], p.settings.sessionLen)}</div>
      <div class="field"><label>Sounds</label>${seg('set-sound', ['on', 'off'], p.settings.sound ? 'on' : 'off', v => v === 'on' ? 'On' : 'Off')}</div>
      <div class="field"><label for="f-place">Skip ahead: mark every skill before this one as known</label>
        <div style="display:flex;gap:10px;flex-wrap:wrap"><select id="f-place">${placeOpts}</select><button class="btn ghost" data-act="place-apply">Apply</button></div></div>
    </section>
    <section class="card panelbox">
      <h3>Backup</h3>
      <p>Progress is saved on this device${Store.remote ? ' and in your Claude account' : ''}. To move it to another device, copy this code and restore it there.</p>
      <div class="field"><label for="f-export">Progress code</label><textarea id="f-export" readonly>${Store.exportCode()}</textarea></div>
      <div class="row-actions" style="margin-bottom:18px"><button class="btn ghost" data-act="copy">Copy code</button></div>
      <div class="field"><label for="f-import">Restore from a code</label><textarea id="f-import" placeholder="Paste a progress code here"></textarea></div>
      <div class="row-actions"><button class="btn ghost" data-act="import">Restore</button><button class="btn ghost" data-act="reset" style="color:var(--bad)">Reset all progress</button></div>
      <p class="note" id="backup-note" aria-live="polite"></p>
    </section>
  </main>${modalH()}`;
}

// ---------- modal ----------
function modalH() {
  const m = App.modal;
  if (!m) return '';
  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="card">
    <h3 id="modal-title">${m.title}</h3><p>${m.text}</p>
    <div class="row">${m.actions.map(a => `<button class="btn ${a.cls || 'ghost'}" data-act="${a.act}">${a.label}</button>`).join('')}</div>
  </div></div>`;
}
function openModal(m) { App.modal = m; rerender(); }
function closeModal() { App.modal = null; rerender(); }
function rerender() {
  if (App.screen === 'play') {
    const old = $('.modal');
    if (old) old.remove();
    if (App.modal) root().insertAdjacentHTML('beforeend', modalH());
  } else if (App.screen === 'parent') renderParent();
  else if (App.screen === 'home') renderHome();
}

// ---------- events ----------
function onClick(e) {
  const tok = e.target.closest('.c .tok[data-id]');
  if (tok) { onToken(Number(tok.dataset.id)); return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
  const act = b.dataset.act;
  const p = App.p;
  switch (act) {
    case 'start': startSession('daily'); break;
    case 'skill': startSession('skill', b.dataset.id); break;
    case 'home': renderHome(); break;
    case 'parent': renderParent(); break;
    case 'place':
      placeAt(p, Number(b.dataset.i)); p.onboarded = true; Store.save(); renderHome(); break;
    case 'place-apply':
      placeAt(p, Number($('#f-place').value)); p.onboarded = true; Store.save(); renderParent(); break;
    case 'exit':
      openModal({ title: 'Leave this round?', text: 'Problems you already solved are saved.',
        actions: [{ label: 'Keep going', act: 'modal-close', cls: 'ghost' }, { label: 'Leave', act: 'leave', cls: 'ink' }] });
      break;
    case 'leave': App.modal = null; endSession(); renderHome(); break;
    case 'modal-close': closeModal(); break;
    case 'hint': hint(); break;
    case 'intro-ok': App.p.seenTips[App.prob.skill.id] = true; Store.save(); App.prob.intro = false; renderStage(); renderTray(); break;
    case 'op': if (App.prob.eq && ready(App.prob.eq, App.prob.tv)) { App.prob.mv.op = b.dataset.op; if (App.prob.msg && App.prob.msg.tone === 'bad') { App.prob.msg = null; renderStatus(); } renderTray(); } break;
    case 'key': onKey(b.dataset.k); break;
    case 'apply': applyMoveTap(); break;
    case 'check': checkAnswer(); break;
    case 'next': next(); break;
    case 'sys': {
      const kind = b.dataset.kind;
      sysDo(kind.startsWith('subst') ? { kind: 'subst', from: Number(kind.slice(-1)) } : { kind });
      break;
    }
    case 'sys-scale': {
      const S = App.prob.sys, i = Number(b.dataset.i);
      S.act = { kind: 'scale', i, digits: S.act.kind === 'scale' ? S.act.digits : '', neg: S.act.kind === 'scale' ? S.act.neg : false };
      renderTray();
      break;
    }
    case 'sys-scale-go': {
      const a = App.prob.sys.act;
      sysDo({ kind: 'scale', i: a.i, k: parseInt(a.digits, 10) * (a.neg ? -1 : 1) });
      break;
    }
    case 'sys-back': sysBack(Number(b.dataset.i)); break;
    case 'set-len': p.settings.sessionLen = Number(b.dataset.v); Store.save(); renderParent(); break;
    case 'set-sound': p.settings.sound = b.dataset.v === 'on'; Store.save(); renderParent(); break;
    case 'copy': {
      const ta = $('#f-export');
      const done = () => { $('#backup-note').textContent = 'Code copied.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); $('#backup-note').textContent = 'Code selected. Copy it with your device’s copy command.'; });
      else { ta.select(); }
      break;
    }
    case 'import': {
      try { App.p = Store.importCode($('#f-import').value); renderParent(); $('#backup-note').textContent = 'Progress restored.'; }
      catch (err) { $('#backup-note').textContent = 'That code didn’t work. Copy the whole code and try again.'; }
      break;
    }
    case 'reset':
      openModal({ title: 'Reset all progress?', text: 'Every skill goes back to the start. This can’t be undone. Copy the backup code first if you might want it later.',
        actions: [{ label: 'Cancel', act: 'modal-close', cls: 'ghost' }, { label: 'Reset', act: 'reset-confirm', cls: 'ink' }] });
      break;
    case 'reset-confirm': App.modal = null; Store.reset(); App.p = Store.profile; renderParent(); break;
  }
}

function onKeyDown(e) {
  if (App.screen !== 'play' || App.modal) return;
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  const ph = phase(App.prob);
  const k = e.key;
  if (k === 'Enter') { e.preventDefault(); if (ph === 'calc') checkAnswer(); else if (ph === 'move') applyMoveTap(); else if (ph === 'solved') next(); else if (ph === 'intro') onClick({ target: $('[data-act="intro-ok"]') }); else if (ph === 'sys-plan') { const go = $('[data-act="sys-scale-go"]'); if (go) onClick({ target: go }); } return; }
  if (/^\d$/.test(k)) return onKey(k);
  if (k === 'Backspace') { e.preventDefault(); return onKey('back'); }
  if ((ph === 'calc' || ph === 'sys-plan') && k === '-') return onKey('neg');
  if (ph === 'move') {
    const ops = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };
    if (ops[k]) { App.prob.mv.op = ops[k]; renderTray(); }
    else if (k === 'x' || k === 'X') onKey('x');
    else if (k === 'y' || k === 'Y') onKey('y');
    else if (k === 'n') onKey('neg');
  }
}

// iPad Safari ignores user-scalable=no, so pinches have to be cancelled here.
function blockPinchZoom() {
  const stop = e => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false }); // trackpad pinch
}

function boot() {
  App.p = Store.load();
  Store.onRemoteLoad = p => { App.p = p; if (App.screen === 'home') renderHome(); else if (App.screen === 'parent') renderParent(); };
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerdown', () => Sound.init(), { once: true });
  blockPinchZoom();
  document.addEventListener('change', e => {
    if (e.target.id === 'f-name') { App.p.name = e.target.value.trim(); Store.save(); }
  });
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (App.screen === 'play') fitEquation(); }, 120); });
  renderHome();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
