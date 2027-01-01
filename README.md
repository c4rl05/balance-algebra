# Balance Algebra

An equation trainer for an iPad that can't be solved by trial and error. The child writes every line of the
solution on a blank page with an on-screen keypad, as on paper.

1. **Watch one.** Each new skill opens with a worked example. Every step answers one of the same few questions, in the
   same order: anything to tidy up? Is x on both sides? Anything added or taken away? Anything multiplying or dividing?
2. **Write every line.** There are no move buttons. Nothing is checked while he writes, and any route is accepted as long
   as each line is true. A bare answer is refused: he has to show how he got there.
3. **Hand it in once.** One wrong line ends the problem. The app marks the first wrong line, shows a worked solution,
   and gives a new problem of the same kind with new numbers.

**Design rule: never give feedback he can use to guess again on the same problem.** Hints only ask questions. Seeing the
solution ends the problem.

## Adaptivity

- 16 skills in order: one-variable equations from `x + 4 = 9` up to `2(x + 3) = x + 10`, then **solving for y**
  (`4x + 2y = 10 → y = 5 − 2x`), then **systems of two equations**, and a challenge mix.
- A skill is **mastered** after 3 problems in a row that are right on the only try, which unlocks the next skill.
- Mastered skills come back for **spaced review** (1, 2, 4, 7, 14, then 30 days). A wrong page shortens the interval.
- Each round starts with a warm-up he already knows, mostly practises the current skill, and mixes in reviews that are due.
  Two wrong pages in a row step back to the skill before.
- Difficulty within a skill rises with his level. If sign mistakes keep happening, more negatives are mixed in.
- Profiles from before version 2 (the move-button version) keep their skills open, but each one has to be earned again.

## Following along from another device

Off until someone turns it on. On the device he plays on: **Grown-ups → Turn on syncing** (at the bottom) uploads what is
there and shows a 12-character code. On a phone: **Grown-ups**, enter the code, **Only watch**. The phone then opens on
his progress and updates every 20 seconds. It also has a graph of problems and minutes per day (last two weeks; tap a day
for the numbers). A single problem counts for at most 10 minutes, so breaks don't distort it. Problems opened there are try-outs and are never saved.
**Play here too** makes it a second playing device, and the two records are merged.

- Safari and the Home Screen icon keep separate progress. Turn syncing on in the one he uses.
- If the server can't be reached, the code stays on screen, progress is saved on the device, and it reconnects by itself.
- There is one shared record per site, in the D1 database `balance-algebra`. Only a hash of the code is stored.
- **Lost the code** (no connected playing device left)? This frees it and keeps the progress. Then tap
  **Turn on syncing** again on his device straight away, and enter the new code on the phone:

```
npx wrangler d1 execute balance-algebra --remote --command "UPDATE progress SET code_hash = NULL"
```

## Running it

It is a static site with no build step and no dependencies (syncing stays hidden when served this way):

```
python -m http.server 8765        # then open http://localhost:8765
```

It is live on Cloudflare Pages at https://balance-algebra.pages.dev. To publish an update:

```
node tools/build-site.mjs && npx wrangler pages deploy dist/site --project-name balance-algebra --branch main
```

Run it from the project folder, so `functions/` (the `/api`) and `wrangler.toml` (the database) go along.
Deploy `dist/site` only, never the project folder. Recent Wrangler versions route Pages commands to Workers
unless the Pages project already exists. It does now, so no extra flags are needed.

To use it on the iPad, host the folder anywhere static (GitHub Pages, Netlify, and so on), open it in Safari,
and choose **Share → Add to Home Screen**. It then opens full screen like an app.

Progress is saved in the browser (`localStorage`). Safari can clear website data for sites that go unused for weeks,
so the Grown-ups page has a **backup code** for copying progress out and restoring it.
When the app runs as a claude.ai artifact, progress is also saved to the account.

## Files

| Path | What it is |
| --- | --- |
| `js/engine.js` | Equation model, and the steps a teacher would take |
| `js/skills.js` | The curriculum: one problem generator per skill |
| `js/progress.js` | Saving, mastery, spaced review, choosing the next problem |
| `js/sync.js` | Sharing progress between devices, and merging two copies |
| `functions/api/` | The server side of syncing (Cloudflare Pages Function) |
| `js/paper.js` | Reads the lines he writes, checks a finished page, and builds the worked solutions |
| `js/ui.js` | Screens and interactions |
| `css/app.css` | Styles. Colors come from one scheme in `design/schemes.json` |
| `design/color-playground.html` | Compare the color schemes on real app screens |
| `tools/apply-scheme.mjs` | Switch scheme: `node tools/apply-scheme.mjs "Plum & Coral"` (no name lists them) |
| `tools/test-engine.mjs` | Solves tens of thousands of generated problems (including systems) by every legal path: `node tools/test-engine.mjs` |
| `tools/test-paper.mjs` | Checks the marking on thousands of problems: true lines pass, wrong lines and bare answers don't |
| `tools/test-sync.mjs` | Checks the merging and the server: `node tools/test-sync.mjs` |
| `tools/schema.sql` | The database table |
| `archive/` | The move-button version, replaced on 2026-12-04 (not deployed) |
| `tools/build.mjs` | Bundles everything into `dist/balance.html` (single file) |
| `tools/make-icon.mjs` | Regenerates `icon-180.png` |
