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

function sideH(items, o) {
  if (!items.length) return nH(0);
  return items.map((it, i) => `<span class="it">${itemSigned(it, i === 0, o)}</span>`).join('');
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
  App.screen = 'home'; App.prob = null; App.stale = false;
  const p = App.p = Store.profile;               // drops a try-out made while watching
  root().className = '';
  const f = frontierIndex(p);
  const st = streak(p);
  const today = p.days[dayKey(Date.now())] || 0;
  const reviewN = SKILLS.filter((s, i) => ['review', 'rusty'].includes(skillState(p, i))).length;
  const focus = f >= 0 ? SKILLS[f] : null;

  const greeting = p.name ? `Hi, ${esc(p.name)}.` : 'Ready to balance?';
  const meta = [st ? `${st}-day streak` : 'Start a streak today', `${today} solved today`].join(' · ');

  const todayCard = !p.onboarded && !Sync.watching ? onboardH() : `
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
    ${Sync.watching ? '<div class="banner warn"><b>Watching</b><span>Problems you open here are try-outs. They don’t change the shared progress.</span></div>' : ''}<section class="hello"><h1>${greeting}</h1><p>${meta}</p></section>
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
      <div><span class="m">${sideH([T(1, 1), T(4, 0)])}${oH('=')}${nH(9)}</span><b>Watch one</b><p>Each new skill starts with a solved example. See which question comes first.</p></div>
      <div><span class="m">${xH}${oH('=')}<span class="slot">?</span></span><b>Write every line</b><p>You get a blank page, like on paper. Decide where to start and write each step.</p></div>
      <div><span class="m">${xH}${oH('=')}${nH(5)}</span><b>Hand it in once</b><p>Check it yourself first. You get one try, then a new problem.</p></div>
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
  if (Sync.watching) App.p = plain(Store.profile);
  Sound.init();
  App.sess = { mode, skillId, len: App.p.settings.sessionLen, results: [] };
  newProblem();
}

// Stages: lesson (a worked solution, one step at a time) → write → solved, or wrong → lesson.
// One try per problem: a wrong page ends it, and the next one has new numbers.
function newProblem() {
  const pr = makeProblem(App.p, pickSkill(App.p, App.sess));
  const teach = !App.p.seenHow[pr.skill.id] && pr.skill.id !== 'mix';
  App.prob = {
    skill: pr.skill, d: pr.d, review: pr.review, stepBack: pr.stepBack, problem: pr.eq,
    vars: pr.eq.sys ? [1, 2] : eqVars(pr.eq), tv: pr.eq.tv || 1,
    stage: 'write', lines: [], cur: '', wrong: -1, sign: false, lesson: null,
    hints: 0, penalty: 0, started: Date.now(), msg: null,
  };
  if (teach) startLesson(pr.skill.gen(0, {}), true);
  else if (pr.stepBack) App.prob.msg = { text: 'Let’s warm up with one from the skill before.', tone: 'info' };
  renderPlay();
}

function startLesson(problem, first) {
  App.prob.stage = 'lesson';
  App.prob.lesson = { problem, first, steps: workedSteps(problem), shown: 0 };
}

const vName = v => VARS[v] || 'x';
function say(text, tone) { App.prob.msg = { text, tone: tone || 'info' }; renderStatus(); }

// ---------- play screen ----------
function renderPlay() {
  App.screen = 'play';
  const pr = App.prob, sess = App.sess;
  root().className = 'playing';
  const at = sess.results.length - (['solved', 'wrong'].includes(pr.stage) || (pr.lesson && !pr.lesson.first) ? 1 : 0);
  const dots = Array.from({ length: sess.len }, (_, i) => {
    const r = sess.results[i];
    const cls = r ? (r.failed ? 'rough' : 'done') : (i === sess.results.length ? 'now' : '');
    return `<i class="${cls}"></i>`;
  }).join('');
  root().innerHTML = `<section class="play">
    <header class="bar">
      <button class="icon-btn" data-act="exit" aria-label="Leave this round">${ICON.close}</button>
      <div class="track" role="img" aria-label="Problem ${at + 1} of ${sess.len}">${dots}</div>
      <span class="pill ${pr.review ? '' : 'move'}">${esc(pr.skill.name)}${pr.review ? ' · review' : ''}</span>
      <button class="icon-btn hint-btn" data-act="hint" aria-label="Get a hint">${ICON.bulb}<span>Hint</span></button>
    </header>
    <div class="stage"><div class="work" id="work"></div><p class="status" id="status" aria-live="polite"></p></div>
    <div class="tray" id="tray"></div>
  </section>${modalH()}`;
  renderStage();
  renderTray();
}

// What he is typing, shown as he types it.
function typedH(t) {
  const sym = { '+': '+', '-': MINUS, '*': '×', '/': '÷' };
  return [...t].map((ch, i) => {
    if (ch === 'x' || ch === 'y') return vH(VARS.indexOf(ch));
    if (ch === '(' || ch === ')') return pH(ch);
    if (!sym[ch]) return nH(ch);
    return ch === '-' && (!i || '+-*/('.includes(t[i - 1])) ? nH(MINUS) : oH(sym[ch]);
  }).join('');
}

function rowH(cls, l, r, extra) {
  return `<div class="${cls} l"><span class="sc m">${l}</span></div><div class="${cls} e">${extra === undefined ? '=' : extra}</div><div class="${cls} r"><span class="sc m">${r}</span></div>`;
}
const eqRow = (cls, eq) => rowH(cls, sideH(eq.L), sideH(eq.R));

function renderStage() {
  const pr = App.prob;
  const work = $('#work');
  if (!work) return;
  const given = `<div class="given">${problemH(pr.problem)}</div>`;
  let top = given, rows = '';
  if (pr.stage === 'lesson') {
    const S = pr.lesson, all = (S.problem.sys || [S.problem]).map(eq => ({ eq })).concat(S.steps.slice(0, S.shown));
    top = '';
    all.forEach((s, i) => {
      if (s.mv) { const t = moveH(s.mv); rows += `<div class="mv l m">${t}</div><div class="mv e"></div><div class="mv r m">${t}</div>`; }
      rows += eqRow(i === all.length - 1 && i ? 'c' : S.shown ? 'h' : 'b', s.eq);
    });
  } else if (pr.stage === 'write') {
    rows = pr.lines.map(l => eqRow('h', l.eq)).join('');
    const [l, r] = pr.cur.split('='), caret = '<span class="caret"></span>';
    rows += r === undefined ? rowH('c', typedH(l) + caret, '', '') : rowH('c', typedH(l), typedH(r) + caret);
  } else {
    pr.lines.forEach((l, i) => {
      const last = pr.stage === 'solved' && i === pr.lines.length - 1;
      rows += eqRow(last ? 'c' : i === pr.wrong ? 'h wrong' : 'h', l.eq);
    });
    if (pr.stage === 'solved') rows += '<div class="beam won" id="beam"><span class="bar-line"></span><span class="pivot"></span></div>';
  }
  work.innerHTML = `${top}<div class="eqgrid" id="eqgrid">${rows}</div>`;
  fitEquation();
  renderStatus();
}

// Keep the line that matters in view, whatever the height of the text and tray below it.
function keepInView() {
  const work = $('#work'), bad = $('#work .wrong');
  if (bad) bad.scrollIntoView({ block: 'center' }); else if (work) work.scrollTop = work.scrollHeight;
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
  let text = '', tone = '';
  if (pr.msg) { text = pr.msg.text; tone = pr.msg.tone; }
  else if (pr.stage === 'solved') { text = 'Every line is true.'; tone = 'good'; }
  else if (pr.stage === 'wrong') { text = wrongText(pr); tone = 'bad'; }
  else if (pr.stage === 'write') {
    const eq = parseLine(pr.cur);
    text = eq && [1, 2].some(v => isSolved(eq, v, v === 1 || !!pr.problem.sys))
      ? 'Before you hand it in: put your answer back into the problem. Does it work?'
      : pr.lines.length ? 'What comes next?' : 'Where do you start?';
  }
  el.className = 'status ' + tone;
  el.innerHTML = text;
  keepInView();
}

function wrongText(pr) {
  const i = pr.wrong;
  const t = pr.problem.sys ? `Line ${i + 1} doesn’t fit the two equations.`
    : i ? `Line ${i + 1} doesn’t follow from line ${i}.` : 'Line 1 doesn’t follow from the problem.';
  return t + (pr.sign ? ' Look at the plus and minus signs.' : '');
}

// ---------- tray ----------
function renderTray() {
  const tray = $('#tray');
  if (!tray) return;
  const st = App.prob.stage;
  tray.innerHTML = st === 'lesson' ? lessonH() : st === 'solved' ? solvedH() : st === 'wrong' ? wrongH() : writeH();
  keepInView();
}

function writeH() {
  const pr = App.prob;
  const k = (v, label, cls, aria) => `<button type="button" class="key ${cls || ''}" data-act="key" data-k="${v}" aria-label="${aria || v}">${label}</button>`;
  const two = pr.vars.length > 1;
  const keys = k('7', 7) + k('8', 8) + k('9', 9) + k('+', '+', 'op2', 'plus') + k('-', MINUS, 'op2', 'minus')
    + k('4', 4) + k('5', 5) + k('6', 6) + k('*', '×', 'op2', 'times') + k('/', '÷', 'op2', 'divided by')
    + k('1', 1) + k('2', 2) + k('3', 3) + k('(', '(', 'op2', 'open bracket') + k(')', ')', 'op2', 'close bracket')
    + pr.vars.map(v => k(VARS[v], VARS[v], VARS[v] + 'k' + (two ? '' : ' wide'))).join('')
    + k('0', 0) + k('=', '=', 'op2', 'equals') + k('back', '⌫', 'fn', 'delete');
  return `<div class="panel">
    <div class="panel-main">
      <div class="panel-head"><span class="eyebrow">Line ${pr.lines.length + 1} · one try</span><span class="lead">Write it like on paper</span></div>
      <button type="button" class="btn ghost big go" data-act="line">Next line</button>
      <button type="button" class="btn primary big go" data-act="submit">Hand it in</button>
      <p class="note" style="margin:0">Nothing is checked until you hand it in.</p>
    </div>
    <div class="keypad write">${keys}</div>
  </div>`;
}

function lessonH() {
  const pr = App.prob, S = pr.lesson, step = S.steps[S.shown - 1], more = S.shown < S.steps.length;
  const eyebrow = S.first ? 'Watch one first' : 'One way to do it';
  return `<div class="intro-panel">
    <div><span class="eyebrow">${eyebrow}</span><h2>${step ? step.ask : esc(pr.skill.name)}</h2><p>${step ? step.why : esc(pr.skill.tip)}</p></div>
    <button type="button" class="btn primary big" data-act="lesson-next">${more ? (step ? 'Next step' : 'First step') : S.first ? 'My turn' : nextLabel('Try a new one')}</button>
  </div>`;
}

function wrongH() {
  return `<div class="intro-panel">
    <div><span class="eyebrow">Not this time</span><h2>Find what went wrong</h2><p>Compare the marked line with the one above it. What did you do to each side?</p></div>
    <button type="button" class="btn primary big" data-act="show-way">Show me one way</button>
  </div>`;
}

const nextLabel = t => App.sess.results.length >= App.sess.len ? 'See how it went' : t;

// The final answer: x = 5, y = 10 − 2x, or x = 7 and y = 3.
function answerH(pr) {
  if (pr.problem.sys) return [1, 2].map(v => `${vH(v)}${oH('=')}${nH(fmtNum(pr.found[v]))}`).join('<span class="note" style="margin:0 14px">and</span>');
  return `${vH(pr.tv)}${oH('=')}${sideH(solvedSideOf(pr.eq, pr.tv, pr.tv === 1))}`;
}

// Plug the answer back into the original to show it balances.
function checkH(pr) {
  const row = (label, eq, vals) => {
    const vL = evalSide(eq.L, vals), vR = evalSide(eq.R, vals);
    return `<span class="lbl">${label}</span><span>${sideH(eq.L, { sub: vals })}${oH('=')}${sideH(eq.R, { sub: vals })}
      <span class="note" style="margin-left:10px">${fmtNum(vL)} and ${fmtNum(vR)} ${vL === vR ? '✓' : ''}</span></span>`;
  };
  if (pr.problem.sys) return pr.problem.sys.map((E, i) => row('Check ' + TAGS[i], E, pr.found)).join('');
  if (pr.tv === 1) return row('Check', pr.problem, { 1: solvedValue(pr.eq, 1) });
  // Solve for y: try a sample x in the answer, then in the original.
  const rest = solvedSideOf(pr.eq, pr.tv, false);
  const xs = 2, ys = evalSide(rest, { 1: xs });
  return `<span class="lbl">Try</span><span>${vH(1)} = ${nH(xs)}: ${vH(2)} = ${sideH(rest, { sub: { 1: xs } })} = ${nH(fmtNum(ys))}</span>`
    + row('Check', pr.problem, { 1: xs, 2: ys });
}

function solvedH() {
  const pr = App.prob, n = pr.lines.length;
  const r = App.sess.results[App.sess.results.length - 1];
  return `<div class="solved-panel">
    <div class="panel-main">
      <h2>${pr.hints ? 'Solved!' : 'All your own work!'}</h2>
      <div class="answer m">${answerH(pr)}</div>
      <div class="checkline m">${checkH(pr)}</div>
      <div class="chips">
        <span class="pill good">${n} line${n === 1 ? '' : 's'}, all true</span>
        ${pr.hints ? `<span class="pill">${pr.hints} hint${pr.hints > 1 ? 's' : ''}</span>` : ''}
        ${r && r.newlyMastered ? `<span class="pill good">Skill mastered: ${esc(pr.skill.name)}</span>` : ''}
      </div>
    </div>
    <button type="button" class="btn primary big" data-act="next">${nextLabel('Next problem')}</button>
  </div>`;
}

// ---------- writing ----------
function onKey(k) {
  const pr = App.prob;
  if (pr.stage !== 'write') return;
  if (k === 'back') {
    if (pr.cur) pr.cur = pr.cur.slice(0, -1);
    else if (pr.lines.length) { pr.cur = pr.lines.pop().txt; renderTray(); }      // back up to the line above
  } else if (pr.cur.length < 40 && !(k === '=' && pr.cur.includes('='))) pr.cur += k;
  pr.msg = null;
  renderStage();
}

// Puts the line he is typing on the page. Only readability is checked, never whether it is right.
function pushLine() {
  const pr = App.prob;
  if (pr.stage !== 'write') return false;
  const eq = parseLine(pr.cur);
  if (!eq) {
    say(pr.cur.includes('=') || !pr.cur ? 'I can’t read that line yet. Write something on both sides of the =.' : 'A line needs an = with something on both sides.');
    return false;
  }
  pr.lines.push({ txt: pr.cur, eq });
  pr.cur = ''; pr.msg = null;
  renderStage(); renderTray();
  return true;
}

function handIn() {
  const pr = App.prob;
  if (pr.stage !== 'write' || (pr.cur && !pushLine())) return;
  const lines = pr.lines.map(l => l.eq);
  const missing = pageMissing(pr.problem, lines);
  if (missing) { say(missing); return; }
  const i = firstWrong(pr.problem, lines);
  if (i >= 0) { wrongPage(i); return; }
  pr.stage = 'solved'; pr.msg = null;
  pr.eq = lines[lines.length - 1];
  pr.found = answersIn(lines);
  finish(Math.max(0, 1 - pr.penalty), {});
  Sound.win();
  renderPlay();
  confetti();
}

// The one try is used up. i: the first line that isn't true, or −1 if he asked to be shown.
function wrongPage(i) {
  const pr = App.prob, e = {};
  if (i >= 0) {
    e[stuckOn(pr, i)] = 1;
    pr.sign = isSignSlip(pr.problem, pr.lines[i].eq);
    if (pr.sign) e.neg = 1;
  }
  pr.wrong = i; pr.msg = null; pr.stage = 'wrong';
  finish(0, e, true);
  Sound.bad();
  if (i < 0) startLesson(pr.problem, false);
  renderPlay();
}

// Which question he was on: tidy, both, add, mul or sys.
function nextQuestion(pr, n) {
  const from = n ? pr.lines[n - 1].eq : pr.problem;
  if (pr.problem.sys && (!n || eqVars(from).length !== 1)) return solveSystemSteps(pr.problem.sys)[0];
  const tv = pr.problem.sys ? eqVars(from)[0] : pr.tv;
  return solveSteps({ L: from.L, R: from.R }, tv, tv === 1 || !!pr.problem.sys)[0];
}
function stuckOn(pr, n) { const s = nextQuestion(pr, n); return s ? s.kind : 'tidy'; }

function finish(score, e, failed) {
  const pr = App.prob;
  const res = recordResult(App.p, pr.skill.id, score, { e, h: pr.hints, t: Date.now() - pr.started, w: 1, f: failed ? 1 : 0 });
  App.sess.results.push({
    skill: pr.skill.id, score, failed: !!failed, review: pr.review, stepBack: pr.stepBack,
    newlyMastered: res.newlyMastered, eq: pr.problem, e, hints: pr.hints,
  });
  Store.save();
}

// Hints ask questions. They never say what to write.
function hint() {
  const pr = App.prob;
  if (pr.stage !== 'write') return;
  if (pr.hints >= 2) {
    openModal({ title: 'See how it’s done?', text: 'That ends this problem. Then you get a new one to do yourself.',
      actions: [{ label: 'Keep trying', act: 'modal-close', cls: 'ghost' }, { label: 'Show me', act: 'give-up', cls: 'ink' }] });
    return;
  }
  pr.hints++;
  pr.penalty += pr.hints === 1 ? 0.1 : 0.2;
  const N = vName(pr.tv);
  if (pr.hints === 1) {
    say(pr.problem.sys ? 'First make one letter disappear. Does an equation already say what x or y equals? Do the numbers in front of a letter match?'
      : `Ask in this order and stop at the first yes: Anything to tidy up? Is ${N} on both sides? Anything added to ${N} or taken away? Anything multiplying or dividing ${N}?`);
  } else {
    const s = nextQuestion(pr, pr.lines.length);
    say(s ? `Look at your last line. ${s.ask}` : 'Read your last line again. Is there a letter you still need?');
  }
}

function lessonNext() {
  const pr = App.prob, S = pr.lesson;
  if (S.shown < S.steps.length) { S.shown++; Sound.move(); renderStage(); renderTray(); return; }
  if (!S.first) return next();
  App.p.seenHow[pr.skill.id] = true;
  Store.save();
  pr.stage = 'write'; pr.lesson = null; pr.started = Date.now();
  renderPlay();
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
  const right = r.filter(x => !x.failed).length;
  const mastered = r.filter(x => x.newlyMastered).map(x => skillById(x.skill).name);
  const negSlips = r.filter(x => x.e.neg).length;
  const banners = [];
  mastered.forEach(n => banners.push(`<div class="banner good"><b>Skill mastered</b><span>${esc(n)}. The next skill is open.</span></div>`));
  if (negSlips >= 2) banners.push(`<div class="banner warn"><b>Negative numbers</b><span>Plus and minus signs went wrong ${negSlips} times. You’ll see more of them until they feel easy.</span></div>`);
  const list = r.map(x => {
    const cls = x.failed ? 'rough' : x.hints ? 'ok' : 'clean';
    const label = x.failed ? 'Not yet' : x.hints ? 'With a hint' : 'Right first time';
    return `<li class="card"><span class="dot ${cls}"></span><span class="eqs">${problemH(x.eq)}</span><span class="pill">${label}</span></li>`;
  }).join('');
  root().innerHTML = `<main class="wrap summary">
    <header class="top"><div class="brand">${ICON.logo}<span>Balance</span></div></header>
    <h1>Round complete</h1>
    <p class="lede">${right} of ${r.length} right${right === r.length ? '. Every single one!' : ''}${Sync.watching ? '. This was a try-out, so nothing was saved.' : ''}</p>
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
  tidy: ['Tidying up', 'Multiplying out brackets and combining like terms.'],
  both: ['Letter on both sides', 'Getting all the x-terms onto one side.'],
  add: ['Undoing + and −', 'Ask: what is added to x, and what cancels it?'],
  mul: ['Undoing × and ÷', 'Ask: what is multiplying x, and what undoes it?'],
  sys: ['Two equations', 'Choosing how to make one letter disappear.'],
  neg: ['Plus and minus signs', 'The app mixes in extra negatives until these settle.'],
};

// ---------- following along from another device ----------
const spaced = c => c.replace(/(.{4})(?=.)/g, '$1 ');
const syncNote = () => Sync.note ? `<p class="note sync-note" role="alert">${Sync.note}</p>` : '';

function syncH() {
  if (!Sync.on) return '';
  if (Sync.link) {
    return `<section class="card panelbox" id="sync">
      <h3>${Sync.watching ? 'Watching from this device' : 'Syncing is on'}</h3>
      <p>${Sync.watching ? 'This page follows the shared progress. Problems you open here are only try-outs, so nothing you do changes it.' : 'To follow along on another device, open this page there and enter this code:'}</p>
      ${Sync.watching ? '' : `<p class="sync-code">${esc(spaced(Sync.link.code))}</p>`}
      <p class="note" id="sync-status" role="status">${Sync.statusText()}</p>
      <div class="row-actions"><button class="btn ghost" data-act="sync-now">Update now</button><button class="btn ghost" data-act="sync-leave">Disconnect this device</button></div>
    </section>`;
  }
  if (!Sync.claimed) {
    return `<section class="card panelbox" id="sync">
      <h3>Follow along on another device</h3>
      <p>Turn this on where the learner plays. You’ll get a code to enter on your phone.</p>
      ${syncNote()}
      <div class="row-actions"><button class="btn primary" data-act="sync-claim">Turn on syncing</button></div>
    </section>`;
  }
  return `<section class="card panelbox" id="sync">
    <h3>Connect to shared progress</h3>
    <p>Enter the code shown on the Grown-ups page where the learner plays.</p>
    <div class="field"><label for="f-code">Code</label><input id="f-code" class="sync-in" type="text" placeholder="ABCD EFGH JKMN" maxlength="16" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></div>
    ${syncNote()}
    <div class="row-actions"><button class="btn primary" data-act="sync-watch">Only watch</button><button class="btn ghost" data-act="sync-join">Play here too</button></div>
    <p class="note" style="margin:14px 0 0">“Play here too” adds anything already done on this device to the shared progress.</p>
  </section>`;
}

function whenH(t) {
  const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  const day = days === 0 ? 'today' : days === 1 ? 'yesterday' : 'on ' + d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return `${day} at ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

// The last two weeks: bars for problems, a line for minutes, both on one scale. Tap a day (or point at it) for its numbers.
const CHART_DAYS = 14;
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function timeText(ms) {
  const m = Math.round(ms / 60000);
  return (m < 1 ? 'under 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`).replace(/ /g, '\u00a0');   // never split over two lines
}
function dayText(d) {
  const today = d.k === dayKey(Date.now());
  const date = new Date(d.at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${today ? 'Today' : date}: ${d.total ? `${many(d.total, 'problem')}, ${d.right} right${d.ms ? `, ${timeText(d.ms)}` : ''}` : 'no problems'}`;
}

function daysH(p) {
  const days = perDay(p, CHART_DAYS);
  const total = days.reduce((a, d) => a + d.total, 0), active = days.filter(d => d.total).length;
  const ms = days.reduce((a, d) => a + d.ms, 0);
  const most = Math.max(4, ...days.map(d => Math.max(d.total, d.ms / 60000)));
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find(s => most / s <= 4) || Math.ceil(most / 4);
  const top = Math.ceil(most / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const picked = days.find(d => d.k === App.day) || days[days.length - 1];
  const cols = days.map(d => {
    const t = new Date(d.at);
    return `<button type="button" class="day${d === picked ? ' on' : ''}" data-act="day" data-k="${d.k}" aria-label="${dayText(d)}">
      <span class="plot"><i style="height:${100 * d.total / top}%"></i></span>
      <span class="tick">${t.toLocaleDateString(undefined, { weekday: 'narrow' })}<br>${t.getDate()}</span></button>`;
  }).join('');
  // A day with problems but no recorded time leaves a gap in the line instead of a false zero.
  const x = i => 100 * (i + 0.5) / CHART_DAYS, y = d => 100 * d.ms / 60000 / top;
  const runs = [[]];
  days.forEach((d, i) => { if (d.total && !d.ms) runs.push([]); else runs[runs.length - 1].push(`${x(i).toFixed(2)},${(100 - y(d)).toFixed(2)}`); });
  const line = !ms ? '' : `<div class="time" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">${runs.filter(r => r.length > 1).map(r => `<polyline points="${r.join(' ')}"/>`).join('')}</svg>
        ${days.map((d, i) => d.ms ? `<b style="left:${x(i)}%;bottom:${y(d)}%"></b>` : '').join('')}
      </div>`;
  return `<section class="card panelbox">
    <h3>Problems and time per day</h3>
    <p>${total ? `${many(total, 'problem')}${ms ? ` and ${timeText(ms)}` : ''} on ${many(active, 'day')} in the last two weeks.` : 'None in the last two weeks.'}</p>
    <div class="legend"><span><i></i>Problems</span>${ms ? '<span><i class="t"></i>Minutes</span>' : ''}</div>
    <div class="daychart">
      <div class="grid" aria-hidden="true">${ticks.map(v => `<span style="bottom:${100 * v / top}%">${v}</span>`).join('')}</div>
      <div class="cols">${cols}</div>
      ${line}
    </div>
    <p class="day-note" id="day-note" role="status">${dayText(picked)}</p>
  </section>`;
}

function pickDay(b) {
  if (b.classList.contains('on')) return;
  App.day = b.dataset.k;
  document.querySelectorAll('.day.on').forEach(e => e.classList.remove('on'));
  b.classList.add('on');
  $('#day-note').textContent = b.getAttribute('aria-label');
}

// Only on a watching device: the short answer first, then the latest problems.
function glanceH(p) {
  const last = p.log[p.log.length - 1];
  const names = list => list.map(s => esc(s.name)).join(', ');
  const solid = SKILLS.filter((s, i) => ['mastered', 'review'].includes(skillState(p, i)));
  const shaky = SKILLS.filter((s, i) => {
    const state = skillState(p, i);
    return state === 'rusty' || (state === 'learning' && skillLevel(p.skills[s.id]) < 0.6);
  });
  const f = frontierIndex(p);
  const latest = p.log.slice(-10).reverse().map(r => {
    const [cls, label] = r.f ? ['rough', 'Not yet'] : r.h ? ['ok', 'With a hint'] : ['clean', 'Right first time'];
    const s = SKILLS.find(k => k.id === r.s);
    return `<li><span class="dot ${cls}"></span><span>${s ? esc(s.name) : 'Challenge mix'}<br><span class="note">${new Date(r.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span><span class="pill">${label}</span></li>`;
  }).join('');
  return `<section class="card panelbox">
      <h3>${last ? 'Last played ' + whenH(last.at) : 'Nothing played yet'}</h3>
      <dl class="glance">
        <dt>Solid</dt><dd>${names(solid) || 'No skill yet'}</dd>
        <dt>Needs practice</dt><dd>${names(shaky) || 'Nothing right now'}</dd>
        <dt>Working on</dt><dd>${f >= 0 ? esc(SKILLS[f].name) : 'Reviews and challenges'}</dd>
      </dl>
    </section>${last ? daysH(p) : ''}${latest ? `<section class="card panelbox"><h3>Latest problems</h3><ul class="latest">${latest}</ul></section>` : ''}`;
}

// After every sync. `changed`: there is something new to show.
function synced(changed) {
  if (!(Sync.watching && App.screen === 'play')) App.p = Store.profile;
  if (changed) App.stale = true;
  const typing = (document.activeElement && document.activeElement.closest('input, select, textarea'))
    || ['#f-code', '#f-import'].some(id => $(id) && $(id).value);   // or a code is still in the box
  if (App.stale && !App.modal && !typing && (App.screen === 'home' || App.screen === 'parent')) {
    const y = window.scrollY;
    rerender();
    window.scrollTo(0, y);
  } else if ($('#sync-status')) $('#sync-status').textContent = Sync.statusText();
}

function toSync() { renderParent(); const el = $('#sync'); if (el) el.scrollIntoView({ block: 'center' }); }

async function joinWith(watch) {
  const typed = $('#f-code').value;
  if (document.activeElement) document.activeElement.blur();
  const ok = await Sync.join(typed, watch);
  if (App.screen !== 'parent') return;
  renderParent();
  if (ok) window.scrollTo(0, 0); else if ($('#f-code')) $('#f-code').value = typed;
}

function renderParent() {
  App.screen = 'parent'; App.stale = false;
  root().className = '';
  const p = App.p = Store.profile;
  const watching = Sync.watching;
  const syncFirst = watching || (Sync.on && Sync.claimed && !Sync.link);   // a phone that still has to connect, or is watching
  const total = SKILLS.reduce((a, s) => a + p.skills[s.id].n, 0);
  const recent = p.log.filter(r => r.w).slice(-25);      // written pages only
  const cleanPct = recent.length ? Math.round(100 * recent.filter(r => !r.f).length / recent.length) : 0;
  const minutes = Math.round(p.log.reduce((a, r) => a + (watching ? timeOn(r) : r.t || 0), 0) / 60000);   // same rule as the graph beside it
  const rates = Object.keys(SLIP_INFO).map(k => ({ k, v: recent.length ? recent.filter(r => r.e && r.e[k]).length / recent.length : 0 }));
  const hintRate = recent.length ? recent.filter(r => r.h).length / recent.length : 0;
  const top = rates.slice().sort((a, b) => b.v - a.v)[0];
  const bars = rates.concat([{ k: 'hint', v: hintRate }]).map(r => {
    const label = r.k === 'hint' ? 'Used a hint' : SLIP_INFO[r.k][0];
    return `<div class="barrow"><span>${label}</span><span class="track2"><span class="fill" style="width:${Math.round(r.v * 100)}%;display:block"></span></span><span class="num">${Math.round(r.v * 100)}%</span></div>`;
  }).join('');
  const insight = !recent.length ? 'Nothing yet. This fills in after a few problems.'
    : top.v === 0 ? 'No mistakes in the last problems. Nice.'
    : `Most often: <b>${SLIP_INFO[top.k][0].toLowerCase()}</b>. ${SLIP_INFO[top.k][1]}`;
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
    <p class="lede">${watching ? 'How practice is going.' : 'How practice is going, and the settings.'}</p>
    ${watching ? glanceH(p) : syncFirst ? syncH() : ''}
    <div class="tiles">
      <div class="card tile"><div class="v">${total}</div><div class="k">Problems solved</div></div>
      <div class="card tile"><div class="v">${recent.length ? cleanPct + '%' : '—'}</div><div class="k">Right first time (last 25)</div></div>
      <div class="card tile"><div class="v">${streak(p)}</div><div class="k">Day streak</div></div>
      <div class="card tile"><div class="v">${minutes}</div><div class="k">Minutes practiced</div></div>
    </div>
    <section class="card panelbox">
      <h3>Where pages go wrong</h3>
      <p>${insight}</p>
      <div class="bars">${bars}</div>
      <p class="note" style="margin-top:12px">Share of the last ${recent.length || 25} problems where the first wrong line was this kind.</p>
    </section>
    <section class="card panelbox">
      <h3>Skills</h3>
      <p>A skill counts as mastered after 3 problems in a row solved line by line, each on the first and only try. Mastered skills come back for review after 1, 2, 4, 7, 14 and then 30 days. A wrong answer shortens the gap.</p>
      <div class="tablewrap"><table class="sk"><thead><tr><th>Skill</th><th>Status</th><th>Level</th><th>Solved</th><th>Next review</th></tr></thead><tbody>${rows}</tbody></table></div>
    </section>
    ${watching ? syncH() : `<section class="card panelbox">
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
    </section>${syncFirst ? '' : syncH()}`}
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
    case 'key': onKey(b.dataset.k); break;
    case 'line': pushLine(); break;
    case 'submit': handIn(); break;
    case 'lesson-next': lessonNext(); break;
    case 'show-way': startLesson(App.prob.problem, false); renderPlay(); break;
    case 'give-up': App.modal = null; wrongPage(-1); break;
    case 'next': next(); break;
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
      openModal({ title: 'Reset all progress?', text: (Sync.link ? 'This resets every connected device. ' : '') + 'Every skill goes back to the start. This can’t be undone. Copy the backup code first if you might want it later.',
        actions: [{ label: 'Cancel', act: 'modal-close', cls: 'ghost' }, { label: 'Reset', act: 'reset-confirm', cls: 'ink' }] });
      break;
    case 'reset-confirm': App.modal = null; Store.reset(); App.p = Store.profile; renderParent(); break;
    case 'day': pickDay(b); break;
    case 'sync-claim': b.disabled = true; Sync.claim().then(() => { if (App.screen === 'parent') toSync(); }); break;
    case 'sync-watch': b.disabled = true; joinWith(true); break;
    case 'sync-join': b.disabled = true; joinWith(false); break;
    case 'sync-now': b.disabled = true; Sync.sync().then(() => { b.disabled = false; }); break;
    case 'sync-leave':
      if (Sync.watching) { Sync.leave(); renderParent(); window.scrollTo(0, 0); break; }
      openModal({ title: 'Disconnect this device?', text: `Progress stays on this device, but it stops being shared. To connect again you’ll need this code, so write it down first: <b>${esc(spaced(Sync.link.code))}</b>`,
        actions: [{ label: 'Stay connected', act: 'modal-close', cls: 'ghost' }, { label: 'Disconnect', act: 'sync-leave-confirm', cls: 'ink' }] });
      break;
    case 'sync-leave-confirm': App.modal = null; Sync.leave(); renderParent(); break;
  }
}

function onKeyDown(e) {
  if (App.screen !== 'play' || App.modal) return;
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  const k = e.key, st = App.prob.stage;
  if (k === 'Enter') { e.preventDefault(); if (st === 'write') pushLine(); else if (st === 'solved') next(); else if (st === 'lesson') lessonNext(); return; }
  if (k === 'Backspace') { e.preventDefault(); onKey('back'); return; }
  const c = k.toLowerCase();
  if (/^[\d+\-*/()=]$/.test(c) || App.prob.vars.some(v => VARS[v] === c)) onKey(c);
}

// iPad Safari ignores user-scalable=no, so pinches have to be cancelled here.
function blockPinchZoom() {
  const stop = e => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false }); // trackpad pinch
}

// Shown once, when skills from before have to be earned again.
function notice() {
  if (!App.p.notice) return;
  App.p.notice = false; Store.save();
  App.modal = { title: 'Now you write it', text: 'No more move buttons. You write every line yourself, like on paper, and you get one try at each problem. Your skills start again so you can show what you know.',
    actions: [{ label: 'Got it', act: 'modal-close', cls: 'primary' }] };
}

function boot() {
  Store.load();
  Sync.init();
  App.p = Store.profile;
  if (!Sync.watching) notice();
  Store.onRemoteLoad = p => { App.p = p; notice(); if (App.screen === 'home') renderHome(); else if (App.screen === 'parent') renderParent(); };
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerover', e => { const b = e.pointerType === 'mouse' && e.target.closest('.day'); if (b) pickDay(b); });
  document.addEventListener('pointerdown', () => Sound.init(), { once: true });
  blockPinchZoom();
  document.addEventListener('change', e => {
    if (e.target.id === 'f-name') { App.p.name = e.target.value.trim(); Store.save(); }
  });
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (App.screen === 'play') fitEquation(); }, 120); });
  if (Sync.watching) renderParent(); else renderHome();
  Sync.onUpdate = synced;
  Sync.start();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
