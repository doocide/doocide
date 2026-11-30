# Doocide

Free, local-first decision tool based on the Pugh Matrix. No server, no accounts, no analytics. Revival of doocide.com (2008–2010 web app, then a mobile app).

## Status

Milestone 1 released as v0.1.0 (2026-10-20), live at https://doocide.github.io: solo decisions, share links and files, paste-a-table import, CSV export, private/shared notes, facts, EN + RO.

Milestone 2a released as v0.2.0 (2026-10-20), live at https://doocide.github.io: invites and ballots by link or file, organizer approval, anonymous or named ballots (locked after the first ballot), blind or open scoring, combined results (average or median), a disagreement list, and a group results share.

Milestone 2b released as v0.3.0 (2026-10-21): signed invites and ballots (a device key for invites and named ballots, a fresh key per decision for anonymous ones), bad signatures refused, a person's later ballots held to the same key, and 12-digit short codes compared aloud to mark named ballots as verified.

v0.3.1 (2026-10-21): a layout toggle saved in the decision file (`settings.rows`). Desktop shows factors or options as rows; phones score one factor or one option at a time. CSV export follows the layout.

Milestone 2c released as v0.4.0 (2026-10-21): links and files locked with a passphrase (PBKDF2-SHA-256, 600k iterations, then AES-GCM), ballots sealed to the organizer (a per-decision ECDH P-256 sealing key carried in the signed invite, a one-time key per ballot, HKDF, AES-GCM), and the optional library lock (a random data key wrapped with the passphrase key; locked rows and backups). Option and factor names wrap in full.

v0.4.1 (2026-10-21): sealing made plain. Invites and ballots that won't be sealed say so (unsigned or older invites); sealing is worded as "the organizer's device", and organizers are told to open ballots in the browser that made the invite; in named groups, a participant's first ballot waits until they compare the organizer's code or choose to skip.

v0.4.2 (2026-10-21): invites kept in step. Each participant copy follows an invite version (the organizer's last-change time), and older invites can't roll it back; a newer invite lists what it changes (new, removed and renamed items, importance, rules); organizers see when they've edited since their last invite (`invites.ts` fingerprints what an invite shows); the scoring rules lock once an invite is out.

Milestone 2d released as v0.5.0 (2026-10-21), which finishes milestone 2: a shared cloud folder for a group (`folder.ts`, the only file touching folder handles; read or written only on a tap, never watched). Organizers connect a folder, put the signed invite in it, collect sealed ballots with "Check for new ballots", and publish results there: never, when they publish, or after each approval (open scoring only; `settings.folderResults`). Results files are signed by the organizer's device key (`signEnvelope`) and can be locked with a passphrase whose derived key is kept, non-extractable, by the organizer and by each participant after one entry. Participants save sealed ballots to the folder and "Check for updates" (newer results, or a newer invite). Browsers without folder access download files and pick them back. Also: an instant description tooltip on option cells, new options and factors take focus, and Safari's file pickers fixed (inputs stay in the page while open).

v0.5.1 (2026-10-21): hovering a score cell lights up its option's name strip in both layouts (the winner turns blue with a gold border, the Pugh baseline gets a blue ring); only the option heads re-render on hover (a small external store in `Grid.tsx`). The "People expected" help says the organizer's own scores don't count.

v0.5.2 (2026-10-21): chat-safe links. Link data is still base64url(deflate-raw(JSON)) after `#d=`, but written with "_" as "-1" and "-" as "-0" (`toLinkText`/`fromLinkText` in `codec.ts`), so it holds only letters, digits and "-" and chat apps don't take it for formatting. Older `#d=` links (plain base64url, with "_") still open: `readFragment` tells them apart by their characters. The README's example link is regenerated with `node tools/demo-link.mjs --update-readme`.

v0.5.3 (2026-10-21): link previews. The page carries Open Graph tags and a preview image (`public/og.png`, drawn by `tools/make-og.mjs`), the same for every link, since preview services never see past `#`. Copy puts the decision's title on the line above an unlocked link, so the chat shows it; locked and sealed links stay link-only, and the share sheet gets the title only for unlocked links.

v0.5.4 (2026-10-22): abstaining from an option (a conflict of interest, say). The person ticks it in the option's details; their copy keeps `group.abstain` (scores stay on the device, so unticking brings them back), and the ballot carries `abstain` (option ids, signed) instead of scores or notes for those options. Abstentions are left out of the group result, never counted as zero; the organizer's own abstentions too. Anonymous groups warn that the organizer sees which ballot abstained. The organizer's review shows "Abstains from: X" and an "Abstained" column; the person's own ranking leaves the option out. An organizer on an older offline file would refuse a ballot that abstains (the unknown field breaks its signature check); ballots without abstentions are unchanged.

v0.5.5 (2026-10-22): selection summaries. The organizer picks the options they selected and a language (any interface language; `translatorFor` in `src/i18n` loads its pack on demand, `makeTranslator` in `src/i18n/translator.ts` is the pure part), and Doocide drafts a plain-text summary: rank, strongest and weakest factors, splits, evidence, how many ballots each number rests on, partial and abstaining ballots, cells nobody scored, and optionally a comparison with the options left out (best left out, a selected option that ranked lower, the closest call via `analyze` on the pair). Facts come from `selectionFacts` (`src/engine/selection.ts`), wording from `src/app/selectionText.ts`; only combined numbers, names and facts go in. The organizer can copy it or add it to the group results (`group.summary`, carried as `groupResult.summary` in results shares and folder results, signed with them); participants see it in a marked frame, and the selected options get a "Selected" badge.

v0.5.6 (2026-10-22): phones swipe between factors or options (`src/app/swipe.ts`: a clearly sideways drag or a quick flick turns the page, the page follows the finger and resists at the ends, right-to-left reverses it; touches starting on a slider, text field or select never swipe, since a slider's whole track moves its value). Text fields are 16px on touch screens, so phones don't zoom into them on focus; the viewport never limits zoom (pinch-zoom stays available; a test guards both).

v0.5.7 (2026-10-24): long option names. Factors as rows, names get their own header row (`name-row`, under the fixed-height `rank-row` of ranks and summaries, pinned at `--rank-head-h`), so the table stretches every name cell to the tallest name; a percentage height inside a header cell never grew the row in some browsers, which cut long names off. Option columns widen for a long name until it fits on two lines, up to `--option-max-w` (options as rows: the name column, up to `--row-option-max-w`); `src/app/nameWidth.ts` measures names in their font. Each decision page has a lock badge (`PrivacyBadge.tsx`): "On this device" for saved decisions, "In the link (or file), not on this site" for previews (none for built-in templates); tapping it says where the data lives, and that anyone who can open the browser can see it unless the library lock is on.

v0.5.8 (2026-10-25): long descriptions cut to two lines (`src/app/Clamp.tsx`, `.clamp` in the stylesheet; `useCut` measures whether text is cut and how many lines it takes in full). The decision's description gets "Show more" / "Show less" in place, or a dialog past 8 lines so the grid keeps its room. Factor descriptions (both layouts) and cell facts show the full text in the instant tooltip when cut; a fact's link stays visible under its text; tooltips stop at 14 lines; the details dialog always has everything. Phone cards keep their full text.

v0.6.0 (2026-11-22): versioned decisions. A decision can name the earlier versions it replaces, and options and factors can name the ids they had, so scores follow a rename. The carry screen copies scores from an earlier version into empty cells and leaves the source as it is. A decision scored on this device is recognized by its own id, the same as one saved from a file is recognized by that file's id. In a group, a newer invite sets scores for removed items aside instead of dropping them, and the organizer sees which ballots were scored before the change.

v0.5.9 (2026-10-25): sending decisions as files, and Doocide as an installable app. The share dialog's file button hands the `.doocide` file to the device's share sheet with a line on how to open it, where the browser allows it (Safari does; Chrome, Edge and Firefox refuse such files, so it's saved instead), and says how the other person opens it. Links over 4,000 characters (`LONG_LINK`, a guess: one chat app refused a 9,800-character link) show their length and put "Send as file" first, from the same envelope. Files dropped anywhere open like "Open a file" (several, on an organizer's decision, as ballots). Installed (`public/manifest.webmanifest`, icons from `tools/make-icons.mjs`), Doocide opens `.doocide` files with a double-click in Chrome and Edge on computers (`file_handlers`, read in `folder.ts`), and receives them from an Android share menu (`share_target`: `public/sw.js` catches the POST, keeps the file briefly, and the app takes it once through `received.ts`). Every file goes through `readFileText` (size cap) and opens as a read-only preview. The library offers "Install" where the browser does (`install.ts`). The footer shows the version beside About; `__VERSION__` comes from package.json, so a release bumps only package.json and package-lock.json.

v0.7.0 (2026-11-30): Doocide moves to https://doocide.com, a custom domain on `doocide/doocide.github.io` set by `public/CNAME`. In-app safety, privacy and newer-version text, the line sent with shared files, the preview image tag, README links and the demo link use the new address. The schema `$id` keeps the old one, since existing files carry it. The new address is a new origin: decisions, preferences, device keys and folder connections a browser stored under doocide.github.io don't show on doocide.com.

v0.7.1 (not yet released): a "Privacy and terms" page (`LegalDialog` in `InfoDialogs.tsx`, text in the `legal.*` keys, English and Romanian), linked from the footer and About, and opened by `#privacy` over any screen, the lock screen included (`LegalFromLink`). It's the only fragment that isn't decision data: it shows fixed text and takes nothing from the link. `LEGAL_UPDATED` is the date of the release that ships the latest change to the text. The page names the hosting provider, because a privacy notice has to say who hosts the app.

Next: milestone 3 (AI copy-prompt and MCP, public sharing, room mode with QR codes, decision journal, ~35 languages). Plan it first.

## Stack and commands

React 19 + TypeScript 7 + Vite 8, built into one HTML file (vite-plugin-singlefile). No UI or state libraries; plain CSS with tokens in `src/styles.css`, using StudentGrader's colors. Source in `doocide/doocide`; each published release is copied by `.github/workflows/pages.yml` into `doocide/doocide.github.io`, served at https://doocide.com (a custom domain on that repo, set by `public/CNAME`; owner setup and release checklist: `sandbox/maintainer/publishing.md`, local and gitignored). Both repos stay public.

- `npm run dev`: dev server (no security policy in dev; check it with the build).
- `npm run build`: `dist/index.html` + `dist/locales/*.json` + `dist/templates/*.json`, the app manifest, icons and `sw.js` (from `public/`), plus `dist/doocide.html` (offline, every pack embedded, no manifest).
- `npm test`: vitest. `REQUIRE_BUILD=1 npm test` also checks the built pages (CI does this).
- npm 10 fails to resolve Vite 8 (an npm resolver bug). Use npm 11 (Node 24 includes it, or `npx npm@11 install`).

## Layout and licenses

- `src/format/` (MIT): file format, checks (`validate.ts`), cleaning (`sanitize.ts`), links (`codec.ts`), the only share path (`share.ts`), signatures, short codes and encryption (`crypto.ts`, the only file allowed to use `crypto.subtle`), tables and CSV, versions (`carry.ts`: matching options and factors across versions, carrying scores over, finding earlier versions).
- `src/engine/` (MIT): scoring and sensitivity ("what flips the winner").
- `src/app/` (AGPL): the UI. `net.ts` is the only file allowed to call `fetch`; `prefs.ts` the only one allowed to use localStorage; `keys.ts` picks and keeps signing and sealing keys (non-extractable, in IndexedDB); `store.ts` encrypts stored decisions while the library lock is on; `Lock.tsx` holds every passphrase screen; `invites.ts` keeps invites and participants' copies in step; `folder.ts` is the only file allowed to touch folder and file handles (shared folders: one checked way in, never watched); `groupFiles.ts` makes and checks the group's files (signed invites and results, ballots from files or the folder, updates for participants); `SharedFolder.tsx` is the organizer's folder block; `received.ts` is the only file touching the service worker and its storage (registers `public/sw.js`, takes a file shared to the installed app, once); `install.ts` keeps the browser's install offer for the Install button; `CarryDialog.tsx` is the "Carry your scores over" screen. `folder.ts` also takes files opened with the installed app (`launchQueue`). IndexedDB version 4 adds a `handles` store for folder handles.
- `src/i18n/`: language system; packs in `src/i18n/locales/*.json`, list in `languages.ts`.
- `src/packs/`: `remote.ts` (online, fetch packs on demand) or `embedded.ts` (offline build), chosen by Vite alias `@packs`.
- `tools/`: build plugins (security policy hashes, static packs). `make-og.mjs` draws the link preview image `public/og.png` (the same for every link: previews never see past `#`); `make-icons.mjs` draws the app icons in `public/` for the manifest.
- `schema/` (MIT): JSON Schema. `templates/` (CC0): starter templates.
- `docs/assets/`: README logo and screenshots. The example decision `summer-trip.doocide` drives the README's example link and every screenshot; when the UI changes visibly, refresh them with `sandbox/maintainer/screenshots.md` (local, gitignored) and `node tools/demo-link.mjs --update-readme`.
- `tests/`: `privacy.test.ts` and `input.test.ts` enforce the never-lists below; `group.test.ts` checks merging and the ballot checks; `crypto.test.ts` checks signatures, short codes and encryption; `invites.test.ts` checks invite versions and changes; `folder.test.ts` checks what goes in a shared folder, signed and locked results, and the folder setting; `abstain.test.ts` checks abstaining (ballots, signatures, the result, review flags); `selection.test.ts` checks selection summaries (facts, wording in two languages, what travels in results); `swipe.test.ts` checks the swipe rule and that zoom stays allowed; `nameWidth.test.ts` checks how option columns widen for long names and that the name row stays a real table row; `clamp.test.ts` checks that long descriptions are cut and tooltips capped; `installable.test.ts` checks the manifest, the icons and what the service worker may do; `versions.test.ts` checks `replaces`, `was`, `origin` and `carriedFrom` (what travels where); `carry.test.ts` checks matching and carrying scores over; `groupVersions.test.ts` checks set-aside scores, renamed items and ballots scored on an earlier version; `legal.test.ts` checks the privacy and terms page's address and link placeholders; `build.test.ts` checks the built pages.

The app is AGPL-3.0-or-later. The file format, schema, templates and scoring engine are MIT or CC0, so other tools can adopt them.

## Never: privacy rules

Breaking one of these is a bug, not a style issue. Each needs an automated test that fails the build.

"Shared output" means: ballot, template link, public share, QR code, a file written to a shared or synced folder, clipboard share, AI prompt.

- Never put private notes in any shared output. Private notes stay in the user's local store, never in a shared or synced folder.
- Never put a name or identity in an anonymous ballot. Leave the field out entirely; hiding it isn't enough. No stable device ID, and no long-lived signing key that links anonymous ballots together. Use a throwaway key per decision, or no signature.
- Never let the anonymity setting change after the first ballot exists.
- Never put decision data in the URL path or query string. Only after `#`, which browsers don't send to servers.
- Never make a network call the user didn't start. The only exceptions are loading the app (with its manifest, icons and service worker), its language packs and its templates, all from the app's own origin. The service worker only receives files shared to the installed app: it caches, fetches and sends nothing. No analytics, telemetry, error reporting, remote fonts or third-party scripts.
- Never send anything to an AI automatically. AI use goes through copy-prompt or the user's own AI client. Private notes are left out unless the user ticks the box for that prompt.
- Never share without a preview that lists exactly what's included.
- Never trust an incoming link or file. See "Never: incoming links and files" below.
- Never turn on GitHub Pages for any other repo in the `doocide` organization. Other repos' Pages sites would sit under the same `doocide.com` origin, so they would share Doocide's storage and could read users' decisions. See the owner checklist in `sandbox/maintainer/publishing.md`.
- Never store a passphrase or private key in plain text. Never write our own crypto (use WebCrypto only), and never reuse an IV.

## Never: incoming links and files

Treat every link, file, pasted table and ballot from someone else as hostile.

- Never render incoming content as HTML. Plain text only: no `dangerouslySetInnerHTML`, no unsanitized Markdown. Ship a strict Content-Security-Policy in the HTML: hashed inline scripts, and `connect-src 'self'` only.
- Never fetch an address that comes from link or file data. Templates load only by name (`#t=name`) from the app's own `templates/` folder. No remote images.
- Never let a link perform an action. Links carry data only, and URLs never carry settings or commands. An incoming decision opens as a read-only preview. Saving it, or adding a ballot to a decision, needs the user's tap.
- Never let someone else's content look like app UI. Show it in a marked frame with the author named, and don't let it use the app's warning styles. The app never asks for passwords, payment or personal info.
- Never keep direction-override characters (U+202A–U+202E, U+2066–U+2069) or invisible characters (U+200B, U+2060, U+FEFF) in incoming text, and cap stacked combining marks. Keep ZWNJ and ZWJ (U+200C, U+200D): Persian, Indic scripts and emoji need them. Real right-to-left text must keep working: isolate each field with `dir="auto"` or `<bdi>`.
- Never make a link clickable unless it's http/https. Show the real domain beside it, flag domains that mix alphabets (look-alike letters), and confirm before opening. Open it with `rel="noopener noreferrer"`.
- Never parse without limits. Cap link length, payload size, unpacked size (abort while unpacking), counts, field lengths and nesting depth. Validate against the schema into fresh objects, so no `__proto__` pollution. If the file's format version is newer than the app understands, show "Made with a newer Doocide" instead of guessing.
- Never export a cell that starts with `=`, `+`, `-` or `@` to CSV or XLSX unescaped. Prefix it with `'`.
- Never put decision content in an AI prompt without wrapping it as untrusted data from its author. Warn when the content reads like instructions to an AI.

## Never: signatures and anonymity

- Never sign an anonymous ballot with a long-lived key. Anonymous mode uses a fresh key made for that one decision. Attributed mode uses the person's long-lived device key.
- Never reuse a per-decision key in another decision, and never derive it from the long-lived key.
- Never show a name as verified unless its signature checks out against a key the group confirmed by comparing short codes. Otherwise label the name "self-declared".
- Never merge a ballot without the organizer's approval. Flag likely duplicates, and flag when ballots outnumber the expected participant count.
- Never accept an invite code (the random QR cards) twice, and never record which person received which code.
- Never describe anonymous mode as more than it is. Ballots are anonymous to other participants and to anyone who sees the results or the shared folder, but not necessarily to whoever collects them.

## Never: losing someone's scores

- Never lose a score silently. Carrying scores over copies them into empty cells and never changes the source decision; deleting the source is a separate, confirmed step. A newer invite sets aside scores and notes for removed items instead of dropping them.
- Never match an option or factor by id alone when its name changed: ids get reused with a new meaning. Suggest by declaration (`was`, only for the version it speaks about), then by name; the person confirms every match.
- Never put `replaces` or `was` in signed invites or results: an older Doocide drops unknown fields and would refuse the signature. Plain decision and template shares only. `origin` and `carriedFrom` never leave the device.

## Never: brand names where users see them

- Never put brand or product names in anything users see: interface text, translations, templates, example and test data, marketing, commit messages. Use stand-ins like "Car A", "Option B", "any spreadsheet app", "a mobile app", example.com.
- Factual product names are fine in developer-only places: code comments, test names, the README's build and browser-support notes, and the maintainer notes in `sandbox/`. Example: "Chrome returns 'cancel' from confirm() without showing it".
- Always fine: Claude, the Pugh Matrix and Stuart Pugh, Doocide, StudentGrader. Repo addresses and required technical identifiers stay as they are.

## Never: committing

- Never commit `sandbox/`, real decisions, real people's names or data, or keys. Tests and templates use made-up data.
