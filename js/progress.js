// progress.js — saved profile, mastery per skill, spaced review, and choosing the next problem.

'use strict';

const STORE_KEY = 'balance-algebra.v1';
const DAY = 86400000;
const REVIEW_DAYS = [0, 1, 2, 4, 7, 14, 30];   // Leitner boxes: days until a mastered skill comes back

function freshProfile() {
  const skills = {};
  SKILLS.forEach(s => { skills[s.id] = { recent: [], n: 0, open: false, mastered: false, box: 0, due: 0, last: 0, boxAt: 0 }; });
  return {
    v: 2, name: '', created: Date.now(), updated: 0,   // 0 = never saved, so any saved copy wins
    epoch: 0,                                          // when everything was last replaced (reset or restore)
    settings: { sessionLen: 8, sound: true },
    skills, log: [], days: {}, missed: {}, spent: {}, sessions: [], seenHow: {}, onboarded: false, notice: false,
  };
}

// Fill in anything a newer version added, so old saves keep working.
function normalizeProfile(p) {
  const base = freshProfile();
  if (!p || typeof p !== 'object') return base;
  const out = Object.assign(base, p);
  out.settings = Object.assign(freshProfile().settings, p.settings || {});
  SKILLS.forEach(s => { out.skills[s.id] = Object.assign(freshProfile().skills[s.id], (p.skills || {})[s.id] || {}); });
  if (!p.v || p.v < 2) proveAgain(out);
  return out;
}

// Before version 2 a skill could be mastered by pressing move buttons until one worked. Those skills stay
// open, but each has to be earned again in writing. The old record is kept in `before`.
function proveAgain(p) {
  SKILLS.forEach(s => {
    const st = p.skills[s.id];
    if (!st.n && !st.mastered) return;
    st.before = { recent: st.recent, mastered: st.mastered, box: st.box, due: st.due };
    Object.assign(st, { open: true, recent: [], mastered: false, box: 0, due: 0, boxAt: 0 });
    p.notice = true;
  });
  p.v = 2;
}

// ---------- storage: this device always; the artifact's private store when it is available ----------
const Store = {
  profile: null,
  remote: null,         // { ref } once the artifact db is reachable
  writing: false, dirty: false, timer: null,
  onRemoteLoad: null,
  readOnly: false,      // watching someone else's progress (sync.js): nothing here may change it
  onSave: null,

  load() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { p = null; }
    this.profile = normalizeProfile(p);
    this.connectRemote();
    return this.profile;
  },

  save() {
    if (this.readOnly) return;
    this.profile.updated = Date.now();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.profile)); } catch (e) { /* storage full or blocked */ }
    if (this.remote) { this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 1500); }
    if (this.onSave) this.onSave();
  },

  async flush() {
    if (!this.remote || this.writing || !this.dirty) return;
    this.writing = true; this.dirty = false;
    try { await this.remote.ref.set({ json: JSON.stringify(this.profile), updated: this.profile.updated }); }
    catch (e) { if (e && e.code === 'invalid_argument') this.remote = null; }
    this.writing = false;
    if (this.dirty) this.flush();
  },

  async connectRemote() {
    if (!window.claude || typeof window.claude.use !== 'function') return;
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      const ref = db.doc('data/users/' + id + '/progress');
      const snap = await ref.get();
      this.remote = { ref };
      const data = snap.exists ? snap.data() : null;
      const remoteUpdated = data ? data.updated || 0 : 0;
      if (data && remoteUpdated > this.profile.updated) {
        this.profile = normalizeProfile(JSON.parse(data.json));
        try { localStorage.setItem(STORE_KEY, JSON.stringify(this.profile)); } catch (e) { /* ignore */ }
        if (this.onRemoteLoad) this.onRemoteLoad(this.profile);
      } else if (!data || remoteUpdated < this.profile.updated) {
        this.dirty = true; this.flush();
      }
    } catch (e) { this.remote = null; }
  },

  exportCode() { return btoa(unescape(encodeURIComponent(JSON.stringify(this.profile)))); },
  importCode(code) {
    const p = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    if (!p || !p.skills) throw new Error('Not a progress code');
    this.profile = normalizeProfile(p);
    this.profile.epoch = Date.now();
    this.save();
    return this.profile;
  },
  reset() { const keep = this.profile.name; this.profile = freshProfile(); this.profile.name = keep; this.profile.epoch = Date.now(); this.save(); },
};

// ---------- mastery ----------
const CLEAN = 0.85;                            // right, with at most one small hint
function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }

function skillLevel(st) { return avg(st.recent.slice(-5)); }

function isUnlocked(p, i) {
  if (i === 0) return true;
  const st = p.skills[SKILLS[i].id];
  return st.open || st.n > 0 || p.skills[SKILLS[i - 1].id].mastered;
}

function difficultyFor(st) {
  if (st.recent.length < 2) return 0;
  const l = skillLevel(st);
  if (st.mastered && l >= 0.9 && st.recent.length >= 6) return 2;
  return l >= 0.8 ? 1 : 0;
}

function skillState(p, i) {
  const st = p.skills[SKILLS[i].id];
  if (!isUnlocked(p, i)) return 'locked';
  if (!st.mastered) return st.recent.length ? 'learning' : 'new';
  if (skillLevel(st) < 0.6) return 'rusty';
  if (st.due && st.due <= Date.now()) return 'review';
  return 'mastered';
}

// Share of recent problems with a slip involving negative numbers.
function negTrouble(p) {
  const recent = p.log.slice(-25);
  if (recent.length < 4) return 0;
  return recent.filter(r => r.e && r.e.neg).length / recent.length;
}

function genOptions(p) { return { neg: negTrouble(p) >= 0.2 ? 0.3 : 0 }; }

function dayKey(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

// Milliseconds on one problem. Capped, so putting the iPad down halfway doesn't count as practice.
const MAX_TIME = 10 * 60000;
function timeOn(r) { return Math.min(MAX_TIME, Math.max(0, r.t || 0)); }

// Problems done and time spent on each of the last `n` days, oldest first.
function perDay(p, n) {
  const logged = {}, timed = {};              // from the log, for days before `missed` and `spent` were kept
  p.log.forEach(r => {
    const k = dayKey(r.at);
    if (r.f) logged[k] = (logged[k] || 0) + 1;
    timed[k] = (timed[k] || 0) + timeOn(r);
  });
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1 - i));
    const k = dayKey(d.getTime()), right = p.days[k] || 0;
    return { k, at: d.getTime(), right, total: right + Math.max(p.missed[k] || 0, logged[k] || 0), ms: Math.max(p.spent[k] || 0, timed[k] || 0) };
  });
}

function streak(p) {
  let n = 0, t = Date.now();
  if (!p.days[dayKey(t)]) t -= DAY;          // today not started yet: count from yesterday
  while (p.days[dayKey(t)]) { n++; t -= DAY; }
  return n;
}

// Record a finished problem. Returns what changed so the UI can celebrate.
function recordResult(p, skillId, score, detail) {
  const st = p.skills[skillId];
  const wasMastered = st.mastered;
  if (!detail.f) st.n++;
  st.last = Date.now();
  st.recent.push(Math.round(score * 100) / 100);
  if (st.recent.length > 8) st.recent.shift();

  // Three clean pages in a row. One wrong page starts the count again.
  const last3 = st.recent.slice(-3);
  if (!st.mastered && last3.length === 3 && last3.every(s => s >= CLEAN)) {
    st.mastered = true; st.box = 1; st.boxAt = Date.now(); st.due = Date.now() + DAY;
  } else if (st.mastered) {
    if (score >= 0.85 && Date.now() - st.boxAt > 20 * 3600000) {
      st.box = Math.min(REVIEW_DAYS.length - 1, st.box + 1); st.boxAt = Date.now();
    } else if (score < 0.6) {
      st.box = Math.max(1, st.box - 1);
    }
    st.due = Date.now() + REVIEW_DAYS[st.box] * DAY;
  }

  p.log.push(Object.assign({ s: skillId, sc: st.recent[st.recent.length - 1], at: Date.now() }, detail));
  if (p.log.length > 200) p.log.shift();
  const k = dayKey(Date.now());
  const tally = detail.f ? p.missed : p.days;   // days: right, missed: wrong
  tally[k] = (tally[k] || 0) + 1;
  p.spent[k] = (p.spent[k] || 0) + timeOn(detail);
  return { newlyMastered: !wasMastered && st.mastered };
}

// ---------- choosing the next problem ----------
// session: { mode:'daily'|'skill', skillId, results:[{skill, score}] }
function frontierIndex(p) {
  for (let i = 0; i < SKILLS.length; i++) if (isUnlocked(p, i) && !p.skills[SKILLS[i].id].mastered) return i;
  return -1;
}

function pickSkill(p, session) {
  if (session.mode === 'skill') return { id: session.skillId };
  const idx = session.results.length;
  const now = Date.now();
  const unlocked = SKILLS.map((s, i) => i).filter(i => isUnlocked(p, i));
  const mastered = unlocked.filter(i => p.skills[SKILLS[i].id].mastered);
  const due = mastered.filter(i => p.skills[SKILLS[i].id].due <= now)
    .sort((a, b) => p.skills[SKILLS[a].id].due - p.skills[SKILLS[b].id].due);
  const rusty = mastered.filter(i => skillLevel(p.skills[SKILLS[i].id]) < 0.6);
  const f = frontierIndex(p);
  const reviewsDone = session.results.filter(r => r.review).length;

  // Warm up with something he already knows.
  if (idx === 0 && mastered.length) {
    const pool = due.length ? due : mastered;
    return { id: SKILLS[pool[0]].id, review: true };
  }
  // Two rough ones in a row on new material: step back to the skill before it.
  const lastTwo = session.results.slice(-2);
  if (f > 0 && lastTwo.length === 2 && lastTwo.every(r => r.skill === SKILLS[f].id && r.score < 0.5)
      && !session.results.slice(-3).some(r => r.stepBack)) {
    return { id: SKILLS[f - 1].id, stepBack: true };
  }
  // After a wrong page: the same kind of problem again, with new numbers.
  const prev = session.results[idx - 1];
  if (prev && prev.failed) return { id: prev.skill, review: prev.review };
  // Rusty skills and due reviews get a few slots each session.
  if (rusty.length && (idx === 2 || idx === 5)) {
    return { id: SKILLS[rusty[Math.floor(Math.random() * rusty.length)]].id, review: true };
  }
  if (due.length && reviewsDone < 3 && (idx % 3 === 0 || f < 0)) {
    return { id: SKILLS[due[0]].id, review: true };
  }
  if (f >= 0) return { id: SKILLS[f].id };
  // Everything mastered: weakest first, then the challenge mix.
  const weakest = mastered.slice().sort((a, b) => skillLevel(p.skills[SKILLS[a].id]) - skillLevel(p.skills[SKILLS[b].id]))[0];
  return { id: Math.random() < 0.5 ? 'mix' : SKILLS[weakest].id, review: true };
}

function makeProblem(p, pickInfo) {
  const sk = skillById(pickInfo.id);
  const st = p.skills[sk.id];
  const d = pickInfo.stepBack ? 0 : difficultyFor(st);
  return { skill: sk, d, eq: sk.gen(d, genOptions(p)), review: !!pickInfo.review, stepBack: !!pickInfo.stepBack };
}

// Mark skills before the chosen one as already known (for a child who has done some algebra already).
function placeAt(p, index) {
  SKILLS.forEach((s, i) => {
    const st = p.skills[s.id];
    if (i < index && !st.mastered) {
      st.mastered = true; st.recent = [0.9, 0.9, 0.9]; st.box = 2; st.boxAt = Date.now();
      st.due = Date.now() + (1 + i % 3) * DAY;   // spread the first reviews out
    }
  });
}
