# Forked Learn — gamified CS, Python & JavaScript learning

React 19 + TypeScript + Vite + React Router + Framer Motion, with **Supabase** (auth + Postgres) for accounts and
cloud-saved progress. Deployed as a static SPA on **Vercel**.

```bash
npm install
cp .env.example .env     # fill in the two Supabase values
npm run dev              # http://localhost:5173
npm run typecheck && npm run lint && npm run build
```

## Environment variables (Vercel → Project → Settings → Environment Variables, and local `.env`)

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → **Project URL** |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API → **Publishable** (or legacy **anon**) key |

Both are public by design. **Never** put the `service_role` / secret key in a `VITE_*` variable. Vite reads variables at
build time, so redeploy after changing them. Without them the app shows a "not configured" screen instead of crashing.

## One-time Supabase setup

1. **Database** — SQL Editor → run [`supabase/schema.sql`](supabase/schema.sql). It is idempotent and non-destructive: creates
   `profiles` / `game_states` if missing, enables Row Level Security (each user can only read/write their own rows), and adds a
   trigger that creates the profile (keeping the name typed at signup) when an account is created.
2. **Redirect URLs** — Authentication → URL Configuration:
   - **Site URL**: your production URL, e.g. `https://your-app.vercel.app`
   - **Redirect URLs** (add all): `https://your-app.vercel.app/**`, `http://localhost:5173/**`, and, if you use preview
     deployments, `https://*-your-team.vercel.app/**`
3. **Email** — Authentication → Providers → Email: keep *Confirm email* on if you want confirmation. (Supabase's built-in
   mailer is rate-limited; configure custom SMTP for real traffic.)
4. **GitHub** — create an OAuth App at github.com/settings/developers; *Authorization callback URL* =
   `https://<project-ref>.supabase.co/auth/v1/callback`. Paste Client ID/Secret into Authentication → Providers → GitHub and enable it.
5. **Google** — Google Cloud Console → APIs & Services → Credentials → *OAuth client ID* (Web application); *Authorized
   redirect URI* = `https://<project-ref>.supabase.co/auth/v1/callback`. Paste Client ID/Secret into Authentication → Providers →
   Google and enable it (configure the OAuth consent screen first).

## How it works

- `src/store/auth.tsx` — the single source of truth for auth: `loading | authenticated | unauthenticated`, derived only from
  `supabase.auth.onAuthStateChange`. Routes never redirect while `loading` (this is what fixes OAuth-return and refresh bounces).
- `src/layouts/AuthLayout.tsx` — `GuestOnly` / `RequireAuth` guards; post-login destinations are validated as same-site paths.
- `/auth/callback` handles OAuth and email-confirmation returns; `/reset-password` handles recovery links (PKCE flow).
- `src/store/game.tsx` + `src/services/progress.ts` — progress is keyed **per user**; loads from the cloud, keeps a per-user local
  backup, saves debounced with retry/backoff, merges before saving so a stale device can't overwrite newer progress, and wipes the
  local copy on logout once the cloud has the data.
- `src/store/engine.ts` — the XP / level / quest economy as pure functions (XP is derived, never stored).
- `vercel.json` — SPA fallback so `/app/...` deep links and refreshes work, plus security headers and a CSP.

## Not built yet (shown honestly as "Coming soon" in the UI)
Code Playground, Challenge Arena, Project Workshop, Leaderboard, Global search, Flashcards, Analytics, Code comparison.
Settings for sound, language, and reminder/summary notifications save a preference only; the features arrive later.

## AI Bot (dashboard assistant)

Chat + image generation inside the dashboard (`/app`, and full screen at `/app/assistant`). Code lives in `src/components/bot/`, `src/store/useBot.ts` and `src/services/{botApi,imageGen,intent}.ts`.

### Environment variables (URLs only)
| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Chat backend base URL. The bot calls `POST {base}/chat` and `POST {base}/chat/clear`. |
| `VITE_IMAGE_WORKER_URL` | Cloudflare Worker URL for image generation. If empty, the bot works as chat only (Image mode is disabled). |

These are bundled into the browser, so they must never contain tokens. `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_IMAGE_MODEL` (default `@cf/black-forest-labs/flux-2-klein-4b`) belong **only** to the Worker (`wrangler secret put CLOUDFLARE_API_TOKEN`). The Worker/backend must allow this app's origin in CORS.
`vercel.json` CSP allows `*.vercel.app` and `*.workers.dev` in `connect-src`; add your own domain there if you use a custom one.

### Contracts
- **Chat:** `POST {base}/chat` with JSON `{ message, sessionId }` (or `multipart/form-data` with `files`) → `{ success, data: { response } }` (markdown). Every request carries `Authorization: Bearer <Supabase access token>`.
- **Image Worker:** `POST {worker}` with JSON `{ prompt, width, height, references?: dataURL[], sessionId }` and the same Bearer token → either `image/*` bytes, or `{ success: true, data: { imageUrl } }` / `{ success: true, data: { imageBase64, mimeType? } }`. The Worker must verify the token, rate-limit per user, re-validate size (256–1920 px) and references (≤ 4), and map the request to the Workers AI model call.

---

## v0.3: AI Bot page, streaming, Code Lab, file reading, Arabic

### Where things live
| Page | Route | Notes |
|---|---|---|
| AI Bot | `/app/assistant` | The only place the bot exists (the dashboard home only links to it). |
| Code Lab | `/app/code` | Python + JavaScript editor and runner. Lazy-loaded. |

### Live streaming (backend contract)
The client calls the same `POST {VITE_API_BASE_URL}/chat` with the header `Accept: text/event-stream`. Backward compatible:
- **Backend streams** (`text/event-stream`, `application/x-ndjson` or chunked `text/plain`) → tokens appear live.
- **Older backend** (`application/json` → `{ success, data: { response } }`) → the answer is revealed progressively on the client.

SSE payloads may be raw text or JSON: `{ delta | token | text | content | response }`, OpenAI `choices[0].delta.content`,
Anthropic `content_block_delta`. End with `data: [DONE]` (or `event: done`); report failures with `event: error` + `data: {"message": "..."}`.
Minimal Express sketch:
```js
app.post('/api/chat', async (req, res) => {
  if (!String(req.headers.accept).includes('text/event-stream')) return res.json({ success: true, data: { response: await answer(req.body.message) } })
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  for await (const token of streamAnswer(req.body.message)) res.write(`data: ${JSON.stringify({ delta: token })}\n\n`)
  res.write('data: [DONE]\n\n'); res.end()
})
```
Make sure your proxy/CDN does not buffer the response (Nginx: `proxy_buffering off`).

### File reading in the bot
Code, text, config, data files and Jupyter notebooks are read **in the browser** and inlined into the message as fenced code blocks, so any backend receives
them (limits in `src/services/fileReader.ts`: 8 files, 80k chars/file, 200k chars total). Images are validated, downscaled to 2048 px when large and sent as multipart `files`.
Drag & drop and pasting screenshots work too. Binary files are rejected with a clear message.

### Code Lab
CodeMirror 6 editor. JavaScript runs in a throw-away Web Worker (no DOM/cookies, killed on Stop; 15 s for the code itself). Python runs with **Pyodide 314.0.8** (CPython in WebAssembly) in a Web Worker,
loaded from jsDelivr on first use, then cached. `input()` reads the **Input** tab. Nothing is sent to a server.

**Packages are never bundled** (`src/lab/packages.ts` is only the catalogue shown in the Packages panel):
- Python: packages built for Pyodide load from the imports (`loadPackagesFromImports`); pure-Python PyPI packages in the catalogue (seaborn, flask, construct…) install with `micropip`; any other pure-Python package via a `# pip: name` line. Matplotlib figures and `show(image)` appear in Output.
- JavaScript: `import … from 'pkg'` / `require('pkg')` / `await use('pkg')` load any browser-ready npm package from jsDelivr (`/npm/<pkg>/+esm`). `createCanvas()` + `await show(canvas)` display pictures.
- Download time is not counted against the 15 s run limit (3 min allowance for installs).
- Not possible in the browser: PyTorch, TensorFlow, Transformers (use scikit-learn/XGBoost, or TensorFlow.js).
`vercel.json` CSP allows `cdn.jsdelivr.net`, `pypi.org` and `files.pythonhosted.org`, `'wasm-unsafe-eval'` and `worker-src blob:`. To self-host Pyodide change `INDEX` in `src/lab/python.worker.ts`; if a Pyodide upgrade ever misbehaves, set `PYODIDE_VERSION` back to `0.29.4`.

### Arabic
Language switch: Settings, the topbar button (ع / EN) and the landing/auth headers. It sets `lang`/`dir` on `<html>` and persists in `localStorage` (`quest.lang`).
Strings are translated through `t('English text')`; the dictionary is `src/i18n/ar.ts` (missing entries fall back to English). RTL fixes are in `src/styles/rtl.css`.
**Fonts:** Arabic = Lifta Swash + Palestine, Latin (English mode and English words inside Arabic) = Array + Nippo, code = JetBrains Mono. See `public/fonts/README.txt` and `src/styles/fonts.css`.
Lesson body text (the long explanations, quiz questions) is still English; titles, UI and curriculum metadata are Arabic.

### After pulling these changes
```bash
npm install   # adds CodeMirror packages and refreshes package-lock.json
npm run build
```

## Masar Neonz

> **V16:** Courses are merged into Masar Neonz. Each path (JavaScript, Python, Computer Science) now holds the video lessons, the quest chapters, the roadmap and a certificate. Old `/app/courses` and `/app/course/:id` links redirect here. Every quiz has 10 questions (8 correct clears a lesson). Cleared lessons earn XP (+40, +15 for 10/10, +150 per finished path) through the same engine as quests, so ranks, streaks, the daily quest and achievements all count them. Masar lessons are stored in `completedLessons` as `masar:<track>:<order>`.

A learning section inside the app (`/app/masar`): 3 paths (JavaScript, Python, Computer Science) × 10 lessons, each with a video and a quiz.

- **Content**: `src/data/masar/content/<track>.<lang>.json` (lazy-loaded) and `src/data/masar/videos/<track>.<lang>.json`. Text and video follow the interface language (the same language button as the rest of the app).
- **Progress**: table `masar_progress` + functions `masar_save_result` / `masar_reset` in `supabase/schema.sql` — **run the updated schema.sql once** in the Supabase SQL editor. Local backup + retry when offline (`src/store/masar.tsx`).
- **Videos**: YouTube privacy-enhanced embeds; `vercel.json` CSP allows `frame-src https://www.youtube-nocookie.com`.
- **Sidebar**: the button at the start of the top bar hides/shows the sidebar on desktop (remembered per device).

## Masar certificates

- Finish all 10 lessons of a course → a "Claim certificate" button appears on the course page (`/app/masar/:track`) and a fireworks + confetti celebration plays (`src/components/Celebration.tsx`).
- The certificate (`/app/masar/:track/certificate`) is built from the account: name from the profile (letters only, first + last name), completion date = when the last lesson was cleared, number `FL-CS-2026-0042`.
- **Issued once.** `public.masar_issue_certificate()` (supabase/schema.sql) is the only way to create one; asking again returns the same certificate, and the table has no insert/update/delete rights for users. Changing the profile name later does not change an issued certificate.
- Download as image (PNG) or Print / Save as PDF. Arabic and English versions of the same certificate.
- **Run the updated `supabase/schema.sql` once** in the Supabase SQL editor (adds `masar_certificates`, the issue function, `masar_verify_certificate(cert_no)` for public verification).
- Names (signup, profile, certificate) accept letters only: `src/utils/name.ts` + `src/components/NameInput.tsx` (also enforced in the database).
- Artwork source and fonts: the design lives in `src/components/masar/Certificate.tsx` + `src/styles/certificate.css`; signature image in `public/cert/signature.png`.

## AI Bot: saved chat history, files and code cards (v1.5)

**What changed**
- **Every conversation is stored in Supabase** (`chat_conversations`, `chat_messages`, `chat_files`) and shown in a sidebar like the AI assistants
  (New chat · Today / Yesterday / Previous 7 days / Older · delete). The sidebar is a drawer on phones. The pixel look is unchanged.
- **Every file is stored too**, whether it was uploaded (images, code/text files) or created by the AI (generated images and each code block the AI writes).
  Bytes live in the **private** Storage bucket `chat-files` at `<user id>/<conversation id>/<file id>`; metadata is in `chat_files`.
  The 📁 **Files** button in the chat header lists everything in the current conversation with a download button, so nothing has to be found by scrolling.
- **Code the AI writes is a file card**: file name + language + line count, with **Download / Copy / Run** on the header. While it is being written it is a small
  live window (the chat does not grow); when it is finished a long block folds to a few lines (**Show all N lines**). The file name comes from the fence
  (```` ```py title="app.py" ````), from a first-line comment (`# app.py`) or defaults to `code-N.<ext>`.
- **Certificates are untouched**: `masar_certificates` and its functions are exactly as before. The new SQL only adds things.
- The old browser-only history (`localStorage`) is copied into the database once, automatically, on the first load after the update.

**One-time setup:** run the updated `supabase/schema.sql` in the Supabase SQL editor (safe to re-run; it never drops anything). It creates the three tables,
their Row Level Security policies, the private `chat-files` bucket (25 MB per file) and its per-user Storage policies.

**Notes**
- A conversation's id is also the `sessionId` sent to the chat backend, so the AI keeps its own memory per conversation. The database history is what the user sees;
  how long the backend remembers an old conversation is up to the backend.
- Switching conversations is blocked while an answer or image is being produced (press Stop first), so a result can never land in the wrong chat.
- Deleting a conversation removes its rows **and** its stored files.

## v7 — Universal files, large uploads, projects and viewers

**What you can attach now.** Everything from v6 plus data sets (CSV/TSV/JSONL, Parquet/Feather/HDF5/SQLite), security artefacts (HAR, SARIF, Nmap, Nessus, PCAP, EVTX,
certificates), audio, video, ZIP archives and big text files. The backend profiles or summarises them; secrets are hidden. Videos are described in the browser
(size, duration, 4 still frames for vision models); the video itself is never uploaded to the model.

**Large files.** Files that do not fit in a serverless request body (> `VITE_MAX_DOC_MB`, default 4 MB, or > 4 MB together) are uploaded to the user's own folder of the
private `chat-files` bucket first; only a reference is sent to the backend (`fileRefs`). Limit: `VITE_MAX_STORED_MB` (default 50 = Supabase free-plan ceiling). Needs
a signed-in user. Without Supabase / when signed out, files stay limited to the request-body size.
Run `supabase/migrations/20261117_chat_files_50mb.sql` once (raises the bucket limit; no table or policy changes) and keep the backend's `MAX_STORED_FILE_BYTES` in step.

**Projects.** When asked for a project/app/toolkit, the AI answers with a `<forked-project>` block. The chat shows a workspace: file tree, viewer/editor, per-file download
and **Download ZIP** (built in the browser, no server cost). Asking for changes with the same project name updates only the changed files. Your edits are kept in this browser
and are dropped automatically if the AI later rewrites that file. `.xlsx` (JSON sheets), `.docx` (Markdown) and `.pptx` (Markdown slides) are written as real Office files on download.
PDF and other binary files cannot be generated.

**Viewers** (`src/components/viewers`, one registry in `src/utils/fileTypes.ts`): code with line numbers and highlighting for 30+ languages, Jupyter notebooks (cells, outputs,
tables, images, errors; shown, never executed; "Open in Code Lab" is an explicit click), CSV/TSV tables (search, sort, stats, paging), JSON/JSONL tree, Excel sheets, PowerPoint slides,
Word text, PDF, images (zoom), audio, video, sandboxed HTML preview (scripts off), SARIF / HAR / Nmap / Nessus / PCAP metadata / logs. Open any conversation file from **Files → eye icon**.

Security: model-written paths are normalised and can never leave the project folder; HTML/SVG are shown only in a script-less sandboxed frame or `<img>`; notebooks and projects are never executed;
CSP gained `media-src blob:` and `frame-src blob:` for the PDF/audio/video viewers.

Checks: `npm run test:utils` (pure helpers: project contract, paths, ZIP, Office round trips, notebooks, tables, security parsers) plus the usual `npm run typecheck && npm run lint && npm run build`.

## Play Area (v12)

Four playable mini-games under **/app/play** (sidebar: *Play Area*, mobile tab bar: *Play*). Code lives in `src/features/play/`, styles in `src/styles/play.css`.

| Game | Skill | How it is played / checked |
|---|---|---|
| **Logic Quest** | logical thinking | block builder (move, turn, Repeat, If/else, While), grid engine, stars, lava, block limits |
| **Code Breaker** | real Python | editor + Run; "Check mission" runs hidden test cases (stdin → stdout, one function-level mission) |
| **Bug Hunter** | debugging | 4 Python + 4 JavaScript broken programs; the red line marks the reported error; progressive hints |
| **Robot Run** | strategy | like Logic Quest plus energy, explicit Collect, batteries, star rating by program length |

Each game has 8 levels that unlock in order (32 total). Today's **Daily Challenge** comes from a fixed 32-slot table (`slot = days since 2026‑01‑01 × 13 mod 32`, UTC) and is always playable.

### Architecture

```
src/features/play/
  config.ts            XP, level curve, daily table constants, achievement definitions (client display; mirrored in SQL, a test fails on drift)
  engine/              PURE TypeScript, unit-tested in Node:  grid.ts (shared grid engine + editing helpers), validate.ts (judge/harness),
                       progress.ts (unlocks/streaks/achievement progress), daily.ts
  runtime/             sandbox: pySource.ts, jsSource.ts, limits.ts, check.ts (judging), python.worker.ts (Pyodide), runner.ts (main-thread side)
  games/               registry.ts + <game>/levels.ts (public data) + <game>/solutions.ts (TEST-ONLY reference answers, never imported by the app)
                       GridGame.tsx (Logic Quest + Robot Run), CodeGame.tsx (Code Breaker + Bug Hunter)
  services/            playApi.ts (Supabase RPC + offline retry queue), drafts.ts (code/program kept per account on this device)
  store/, hooks/       PlayProvider (one summary per account), useLevelSession (attempt, mistakes, hints, submit)
  components/, pages/  UI (original pixel-art sprites drawn as SVG, no image files)
```

Only the dashboard chunk is loaded on `/app/play`; each game screen is its own lazy chunk, and the ~10 MB Python runtime is requested only when a **Python level opens** (same Pyodide build and CDN as the Code Lab, so it is cached once).

### Database (run once)

Run `supabase/migrations/20261121_play_area.sql` in the Supabase SQL editor (it is also appended to `supabase/schema.sql`, so a fresh project gets it from that file). It is idempotent and never touches existing tables. Until it is run, `/app/play` shows a clear "not set up yet" message instead of breaking.

* Tables: `play_config` (XP numbers), `play_daily_challenges`, `play_attempts`, `play_game_progress`, `play_xp_ledger`, `play_achievements`. There is no `play_profiles`: XP is the sum of the ledger and the identity is the existing `auth.users` account.
* **Students can only read their own rows.** No INSERT/UPDATE/DELETE is granted on any play table. All writes go through `play_start()` / `play_submit()` (SECURITY DEFINER, `search_path` pinned, bound to `auth.uid()`).
* **XP is decided by the server.** The client never sends an amount; `play_submit` pays from `play_config` (level 50, no mistakes +20, first try +15, full game +150, daily +75, efficient Robot Run program +10). `play_xp_ledger` has primary key `(user_id, key)`, so a reward can be paid only once however often a result is submitted. To change the economy, edit the `play_config` rows **and** `XP` in `config.ts` (the UI text uses the latter; a test checks both agree).
* The server also enforces: an opened attempt, a minimum play time (3 s), value ranges, 200 attempts/hour, and idempotent repeats.

### Security considerations (please read)

* **Student code never runs in the app's context.** Python runs in Pyodide inside a dedicated Web Worker; JavaScript runs in a throw-away Blob Worker per run (delivered as the worker's own script, so the strict page CSP is unchanged: no `eval`/`new Function`). Workers have no DOM, cookies, localStorage or Supabase session, so there is no token to steal.
* Before student code runs, `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, `caches`, nested workers etc. are removed from the worker (own properties and prototype chain). Hard limits: 4 s per run (the worker is terminated), 20 000 characters of output (the worker is terminated), fresh interpreter after any failed/timed-out run.
* **This is defence in depth, not a complete sandbox.** A browser cannot enforce a memory limit on a worker, and a determined attacker could look for escape routes in Pyodide/engine bugs. The page CSP additionally restricts where any request could go, and the worker has nothing worth stealing, so the realistic worst case is a student freezing/killing their own tab. If you ever need to run code for *grading with real stakes*, move execution to a server-side sandbox.
* **Known limitation: "the level was solved" is reported by the browser.** Postgres cannot re-run a student's Python/JavaScript. A technically skilled student can therefore call `play_submit` themselves and claim a clear (without playing it). What they cannot do: choose an XP amount, claim a reward twice, submit without an attempt/minimum time, or touch anyone else's data. `play_attempts.proof` stores the submitted program/code so results can be audited or re-verified later (e.g. with a Supabase Edge Function that re-runs the grid engine, which is pure TypeScript).
* Hidden-test marker: function-style missions print a **random per-run token** before the hidden checks, so code cannot fake a pass by printing the answer and exiting early. Python introspection could still read it; again, this raises the bar, it is not a boundary.

### Tests

`npm run test:play` (Node 22+, no extra dependencies, 28 tests): grid engine rules; **all 16 grid levels solvable at exactly par and not by trivial programs**; **all 16 code levels: reference solutions pass every case under real Python 3 / Node, starters fail, error lines map to the student's code, shortcuts and fake outputs are rejected**; sandbox sources; XP/daily/achievement/level config equals the SQL; migration security shape (read-only grants, security definer, idempotent ledger); progress/unlock/streak logic; Arabic coverage of every UI string.
The tests do **not** exercise React rendering, Pyodide in a real browser, or a live Postgres: see "Not verified here" below.

### Not verified in the authoring environment (do these before shipping)

The Play Area was written without network access, so `npm install`, `npm run build`, `npm run lint` and a real browser were unavailable. Verified instead: strict TypeScript over the whole feature (with stubs for third-party packages), esbuild syntax on every file, the pure-logic tests above. **Please run:** `npm ci && npm run lint && npm run build && npm run test:play && npm run test:utils`, apply the migration to a staging Supabase project, then play one level of each game (a Python one included) on desktop and on a phone.

### Design notes

* The visual language follows the existing Forked Learn system (hard 3 px borders, offset pixel shadows, `--primary`, light/dark themes, RTL via logical properties); boards and the code editor stay dark in both themes like the Code Lab editor. The "premium glow/gradient" direction in the brief conflicts with the real design system, so the existing system won.
* Level text (briefs, hints, explanations, missions) is English; every UI label, title, error and reward line is translated to Arabic.
* "Unified Forked XP": the Play Area shows *Learning XP + Play XP = total* side by side. The sidebar rank is unchanged. To fold play XP into the rank, add `play XP` to `totalXp` in `src/store/engine.ts`.

---

## Forked Arcade · the Codeverse (upgrade of the Play Area)

`/app/play` is now an explorable world map: four islands (the four games) in a 2.5D scene with a pan/zoom camera, optional landmarks, collectible shards and a player passport. Every existing level, route, reward and table is unchanged; see "What was NOT changed".

### Routes
`/app/play` world map · `/app/play/dashboard` the previous dashboard · `/app/play/field` and `/app/play/field/:id` Station Ops · everything else as before. A level screen links back to the map (`/app/play?region=…`), which restores the camera and selection.

### Modules (all under `src/features/play/`)
| Folder | Responsibility |
|---|---|
| `world/` | `regions.ts` (regions, 5-state derivation, landmarks, shards, beacons: pure), `camera.ts` (pure camera maths), `WorldScene` / `IslandArt` / `iso` (SVG art), `WorldMap` (pointer, touch, wheel, keyboard, fly-to, parallax), `RegionPanel`, `RegionList` (accessible list alternative), `Passport` |
| `mission/` | `types.ts` (`MissionConfig`), `validate.ts` (runtime validator), `catalog.ts` (derives one config per mission from the existing level data: 32 levels + 5 field missions), `skills.ts` |
| `progression/` | `mastery.ts`: skill mastery from verified results only |
| `gameplay/` | `station.ts`: the pure Station Ops simulation, seeded missions and the run orchestrator; `solutions.ts` is test-only |
| `runtime/` | `world.ts`: the Code-to-World protocol and its validator (new); `pySource.ts` / `jsSource.ts` gain the `station` API |
| `engine/codegen.ts` | block program → Python / JavaScript text (read-only learning aid) |
| `services/worldState.ts` | device-local persistence (shards, beacon, practice missions, camera, Station Ops drafts) |

### Region states
`locked | available | in-progress | completed | mastered`, derived from the server progress summary (`regionState`). *Mastered* = every level has the best verified result (3 stars for block games, no mistakes and no hints for code games). **No primary region is hard-locked**: the server gives level 1 of every game to every player and the Daily Challenge can land anywhere, so a lock would contradict the backend. The `locked` state and gates are fully implemented and tested, and are used by the optional landmarks (for example Station Ops opens after 2 Code Breaker levels). The recommended order is shown as guidance only.

### Code-to-World (Station Ops)
1. The host builds a read-only **snapshot** of the station from a seed and passes it into the existing Worker (Pyodide, or the throw-away JS Blob worker).
2. The program imports `station` and calls approved commands (`activate_cell`, `open_door`, `send_message`, `restock`; camelCase in JavaScript). They are only **recorded**. The program gets copies of the data, never a handle on the game.
3. When the run ends the worker returns the list as JSON text. The host parses it as **untrusted input** (`runtime/world.ts`: exact keys, types and ranges, max 200 commands, 40 KB, control characters refused, never throws), then a pure simulation decides the consequences (a cell comes online, a hot cell burns out, a door breaches...). Objectives are judged on the final world state, and the scene only animates the frames the simulation produced.
4. **Check mission** runs the program on three different stations (one visible, two unseen), so printing or hard-coding an answer cannot pass. A run that errors never passes.

Nothing about the sandbox was weakened: the worker still imports only `limits` and `pySource` (a test asserts it), the blocked-globals list and time/output limits are unchanged, and the CSP was not touched. To add a command: extend `WORLD_COMMANDS` and the parser, the simulation, and both preludes (Python and JavaScript), then add tests.

### What the Codeverse does NOT claim
* **Success is still reported by the browser.** Supabase controls XP amounts and prevents duplicate payouts, exactly as before. This upgrade adds **no** server-side verification of code. Station Ops, collectibles and mastery are therefore **not** competitive or high-stakes data.
* **Station Ops is practice**: no XP, no achievements, no verified mastery; completion is stored in this browser only (`localStorage`), as are shards and the beacon. Clearing site data removes them. Syncing them would need an additive table with owner-only RLS (not created).
* **Mastery** is computed client-side from `play_game_progress` rows (what the server verified); it is a display, not a stored or rewarded value.
* **No database migration is required** and none was added.

### New learning mechanics
Bug Hunter: an *investigation* (run, hypothesis, edit, test, restore); the error-line marker in the editor appears once a hypothesis is chosen. Both code games show a *system panel* with one lamp per test case that lights only when that case really passed. Block games: *Preview route* (the engine predicts the path, nothing is submitted) and *Show my blocks as code*. Editors: autocomplete (language plus station API), resizable height, a Stop button (a stopped run is never counted as a mistake).

### Checks
`npm run test:play` (original 28 + 25 Codeverse tests, including real Python 3 / Node runs of the sandbox preludes), `npm run test:utils`, `npm run test:ui` (server-renders the new UI in English and Arabic), `npm run typecheck`, `npm run lint`, `npm run build`. The `ByteFactory.tsx` (13) and `store/engine.ts` (2) lint errors and one `GridGame.tsx` warning existed before the upgrade and were left alone.

### Not built (and why)
* **Function-call blocks, moving obstacles, robot customization, new Robot Run mechanics.** They need new engine semantics, new reference solutions and new server-side level validation. Existing mechanics are unchanged.
* **Python/JavaScript control of the Robot Run grid.** It would need the grid engine inside the worker with parity guarantees. The block → code view is the bridge for now.
* **Levels 9+, new XP rules, new achievements.** The database pins levels to 1..8 and the XP and achievement ids; changing them needs a coordinated migration.
* **Solution reveal after failed attempts.** Reference solutions are deliberately not shipped in the bundle.

## SEO & public lesson pages

`npm run build` runs `scripts/seo-postbuild.mjs` after Vite. It:
- writes one static HTML file per public route (`/`, `/ar`, `/signup`, …) from `src/seo/meta.json`;
- builds **public lesson pages** with `scripts/seo-learn.mjs`: `/learn`, `/learn/<track>`, `/learn/<track>/<slug>` and the same under `/ar/learn/…` (68 pages, full lesson text, no JavaScript needed), from the same JSON the app uses (`src/data/masar/content/*.json`);
- writes `sitemap.xml` (no `lastmod` on purpose: a build date on every URL would claim everything changed on every deploy).

Rules to keep: add a lesson to the JSON and it appears in `/learn` on the next build; English and Arabic files must have the same `slug`/`order` per lesson (the build fails otherwise). `/login` and `/signup` are `noindex`. `vercel.json` only rewrites `/app`, `/onboarding`, `/auth`, `/reset-password` to the SPA, so any other unknown URL returns a real 404 (`public/404.html`). `/learn` pages are plain static HTML, so the service worker skips them and links to them use `<a>`, not `<Link>`.
