// sync.js — optional sharing between devices, through /api (functions/api). Off until someone turns it on.
// A device either plays (reads and writes) or watches (reads only; problems opened there are try-outs).

'use strict';

const LINK_KEY = 'balance-algebra.link';     // { code, watch, fresh }
const WATCH_KEY = 'balance-algebra.watch';   // the learner's progress as last seen by a watching device
const SYNC_EVERY = 20000;
const RETRY_FIRST = 3000, RETRY_MAX = 60000;   // looking for the server when no code is saved here
const UNREACHABLE = 'Can’t reach the shared copy right now. It will catch up by itself.';

const plain = o => JSON.parse(JSON.stringify(o));
const canon = o => Array.isArray(o) ? o.map(canon)
  : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, canon(o[k])])) : o;
const sameData = (a, b) => JSON.stringify(canon(plain(a))) === JSON.stringify(canon(plain(b)));

// Combine two copies of the progress. `b` is the shared one and wins ties.
function mergeProfiles(a, b) {
  // A reset or a restored backup replaces everything that came before it.
  if ((a.epoch || 0) !== (b.epoch || 0)) return plain((a.epoch || 0) > (b.epoch || 0) ? a : b);
  const m = plain(a.updated > b.updated ? a : b);
  const join = (x, y, max) => {
    const all = new Map();
    for (const r of [...x, ...y]) all.set(r.at + '|' + (r.s || ''), r);
    return [...all.values()].sort((p, q) => p.at - q.at).slice(-max);
  };
  SKILLS.forEach(({ id }) => {
    const x = a.skills[id], y = b.skills[id];
    // The copy where he worked on this skill last. Marking a skill as known only counts if nothing was written since.
    const d = (x.last || 0) - (y.last || 0) || (x.boxAt || 0) - (y.boxAt || 0) || (a.updated > b.updated ? 1 : -1);
    m.skills[id] = plain(d > 0 ? x : y);
    m.skills[id].n = Math.max(x.n, y.n);
    m.skills[id].open = !!(x.open || y.open);
  });
  m.log = plain(join(a.log, b.log, 200));
  m.sessions = plain(join(a.sessions, b.sessions, 60));
  for (const t of ['days', 'missed', 'spent']) {
    m[t] = Object.assign({}, a[t]);
    for (const k in b[t]) m[t][k] = Math.max(m[t][k] || 0, b[t][k]);
  }
  m.seenHow = Object.assign({}, a.seenHow, b.seenHow);
  m.onboarded = !!(a.onboarded || b.onboarded);
  m.notice = !!(a.notice && b.notice);
  m.created = Math.min(a.created, b.created);
  m.updated = Math.max(a.updated, b.updated);
  return m;
}

const Sync = {
  on: false,            // a code is saved here, or the server has answered (never in the claude.ai artifact)
  claimed: false,       // someone has already turned syncing on
  link: null,
  note: '', at: 0,
  busy: false, again: false, timer: null,
  queue: Promise.resolve(),                    // one request at a time
  checking: false, retry: RETRY_FIRST, retryTimer: null,
  onUpdate: () => {},   // (changed) after every sync

  get watching() { return !!(this.link && this.link.watch); },

  read(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } },
  write(key, v) {
    try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ }
  },
  setLink(link) { this.link = link; this.write(LINK_KEY, link); },

  // Right after Store.load(), before the first screen.
  init() {
    const link = this.read(LINK_KEY);
    if (link && link.code && !window.claude) { this.link = link; this.on = this.claimed = true; }   // without waiting for the server
    if (this.watching) this.openWatch();
    Store.onSave = () => { if (this.link) { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 900); } };
  },

  // This device's own progress stays saved underneath and comes back when it stops watching.
  openWatch() { Store.readOnly = true; Store.profile = normalizeProfile(this.read(WATCH_KEY)); },

  adopt(p) {
    Store.profile = p;
    this.write(this.watching ? WATCH_KEY : STORE_KEY, p);
  },

  // Resolves to { status, ok, data }. Only a JSON reply counts: a Wi-Fi sign-in page also says "200 OK".
  api(path, o) {
    const headers = { 'content-type': 'application/json' };
    if (this.link) headers['x-family-code'] = this.link.code;
    const send = async () => {
      const q = await fetch('/api/' + path, Object.assign({
        cache: 'no-store', headers, signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      }, o));
      if (!/json/.test(q.headers.get('content-type') || '')) throw new Error('not json');
      return { status: q.status, ok: q.ok, data: await q.json() };
    };
    const reply = this.queue.then(send);
    this.queue = reply.catch(() => {});
    return reply;
  },

  // With no code here: is syncing available, and has someone turned it on? Keeps asking until the server answers.
  async check() {
    if (this.link || this.checking) return;
    this.checking = true;
    clearTimeout(this.retryTimer);
    let claimed = null;
    try {
      const q = await this.api('status');
      if (q.ok && q.data && typeof q.data.claimed === 'boolean') claimed = q.data.claimed;
    } catch (e) { /* try again below */ }
    this.checking = false;
    if (this.link) return;                                   // connected in the meantime
    if (claimed === null) {
      this.retryTimer = setTimeout(() => { if (!document.hidden) this.check(); }, this.retry);   // hidden: asks on return
      this.retry = Math.min(RETRY_MAX, this.retry * 2);
      return;
    }
    this.retry = RETRY_FIRST;
    const news = !this.on || claimed !== this.claimed;
    this.on = true; this.claimed = claimed;
    if (news) this.onUpdate(true);
  },

  start() {
    if (window.claude) return;
    const now = () => { if (this.link) this.sync(); else if (!document.hidden) this.check(); };
    now();
    setInterval(() => { if (!document.hidden) this.sync(); }, SYNC_EVERY);
    document.addEventListener('visibilitychange', now);      // leaving: last upload; coming back: catch up
    window.addEventListener('online', now);
  },

  async sync() {
    if (!this.on || !this.link) return false;
    if (this.busy) { this.again = true; return false; }
    this.busy = true;
    const link = this.link;
    let ok = false, changed = false;
    try {
      for (let n = 0; n < 5 && !ok; n++) {
        const q = await this.api('progress');
        if (this.link !== link) break;                       // disconnected in the meantime
        if (q.status === 401) { this.note = 'The code on this device no longer works. Disconnect it, then enter the current one.'; break; }
        if (!q.ok) throw new Error('server');
        const { rev, data } = q.data || {};
        if (!Number.isInteger(rev)) throw new Error('server');
        if (this.link !== link) break;
        const theirs = data ? normalizeProfile(data) : null;

        if (link.watch) {
          if (theirs && !sameData(theirs, Store.profile)) { this.adopt(theirs); changed = true; }
          ok = true; break;
        }
        const mine = Store.profile;
        if (link.fresh && theirs) {
          // Just connected: add this device's work to the shared copy, whatever was reset or renamed here before.
          mine.epoch = theirs.epoch || 0;
          mine.updated = Math.min(mine.updated, theirs.updated);
        }
        const next = theirs ? mergeProfiles(mine, theirs) : mine;
        if (!sameData(next, mine)) { this.adopt(next); changed = true; }
        if (theirs && sameData(next, theirs)) ok = true;
        else {
          const w = await this.api('progress', { method: 'PUT', body: JSON.stringify({ rev, data: next }) });
          if (w.ok) ok = true;
          else if (w.status !== 409) throw new Error('server');   // 409: another device saved first, so merge again
        }
        if (ok && link.fresh && this.link === link) { link.fresh = false; this.setLink(link); }
      }
      if (ok && this.link === link) { this.at = Date.now(); this.note = ''; }
    } catch (e) {
      if (this.link === link) this.note = UNREACHABLE;
    }
    this.busy = false;
    this.onUpdate(changed);
    if (this.again) { this.again = false; this.sync(); }
    return ok;
  },

  // Where he plays: get a code, and upload everything done so far.
  async claim() {
    try {
      const q = await this.api('claim', { method: 'POST' });
      if (q.ok && q.data.code) {
        this.setLink({ code: q.data.code, watch: false, fresh: true });
        this.claimed = true; this.note = '';
        await this.sync();
      } else if (q.status === 409) {
        this.claimed = true; this.note = 'Syncing is already on for another device. Enter its code here.';
      } else this.note = 'That didn’t work. Try again in a minute.';
    } catch (e) { this.note = 'No connection. Try again when you’re online.'; }
  },

  async join(typed, watch) {
    const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 12) { this.note = 'The code has 12 letters and numbers.'; return false; }
    let q = null;
    try { q = await this.api('progress', { headers: { 'x-family-code': code } }); } catch (e) { /* offline */ }
    if (!q || !q.ok) {
      this.note = q && q.status === 401 ? 'That code doesn’t match. Check it on the other device.' : 'No connection. Try again when you’re online.';
      return false;
    }
    this.note = ''; this.at = 0;
    this.setLink({ code, watch, fresh: !watch });
    if (watch) this.openWatch();
    await this.sync();
    return true;
  },

  leave() {
    const was = this.watching;
    clearTimeout(this.timer);
    this.setLink(null);
    this.note = ''; this.at = 0;
    if (was) {
      this.write(WATCH_KEY, null);
      Store.readOnly = false;
      Store.profile = normalizeProfile(this.read(STORE_KEY));
    }
    this.check();                                            // the code may have been freed for a new one
  },

  statusText() {
    return this.note || (this.at ? `Up to date at ${new Date(this.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.` : 'Connecting…');
  },
};
