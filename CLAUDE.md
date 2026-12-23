# Sustainment Dashboard

One self-contained HTML page (`sustainment-dashboard.html`) that links every sustainment tool Brad builds. Since v1.12
that is APEX alone (in `bradludington-ui/orbit-board`); ORBIT and the tools still being built were taken off (Brad,
4 Dec 2026: "just leave APEX ... a bigger logo ... good but professional"). See README.md for what it is and how it is updated.

## Rules

- **Built, never hand-edited.** `src/` is the source; `npm run build` writes the page. Commit both.
- **Before every commit: `npm run check`.** It fails when the page is not what `src/` builds, when the tool list has an
  unknown area, status or icon, a repeated id, or a link that is not https, and when the page references anything
  outside itself.
- **One file, nothing from the network.** It is opened from Teams (SharePoint), which hands people the file on its own,
  so a stylesheet or script beside it would not come along. The CSP in `src/shell.html` refuses every outside load;
  links still navigate. Do not add a CDN, a web font or a fetch.
- **Two copies, and GitHub stays out of the team's.** `build.mjs` writes `sustainment-dashboard.html` (the team copy,
  for Teams) and `maintainer/sustainment-dashboard-maintainer.html` (Brad's, with the Settings panel of download links).
  Only the maintainer copy carries `src/sources.js` and `src/maint.js`; `edit.js` is in both, so it may never name
  GitHub or the Settings panel's function, and its fence markers are built from pieces that do not look like a fence
  (`npm run check` refuses `MAINT>` / `MAINT@` in the team copy). Brad, 22 Nov 2026: he does not want others to
  readily be able to download the latest versions. So the links are LEFT OUT of the team copy, never hidden in it
  (View Source would show them). `npm run check` fails on any mention of GitHub in the team copy, comments included:
  never write a GitHub address, or the panel's code, into tools.js, app.js, style.css or shell.html.
- **Two lists, one home each.** `src/tools.js` describes the tools built here; the catalog holds links to everything
  else (trackers, briefings, forms, job websites, Air Force and Navy employee links, other dashboards). Nothing is
  listed in both.
- **The catalog lives in the saved file, ORBIT's way** (Brad, 22 Nov 2026: "I need to be able to add, modify and
  delete"). It is a JSON block, `<script id="catData">`, read by `readCatalog()` → `normCatalog()` (the one reading of a
  catalog, also used by Import and the merge).
- **Anyone edits (Brad, 23 Nov 2026: "I want the ability for anyone using to be able to update the links").** The
  editor is `src/edit.js`, in EVERY copy; only the Settings panel (`maint.js`, `sources.js`) is fenced. Office settings
  and Save team copy are the maintainer's (`IS_MAINT()`); Import is in both (Brad, 23 Nov 2026: "Add import to the team
  copy too"), and its Replace puts every link it removes into `trash` and keeps both logs, so a wrong file loses nothing. The team opens the file from Teams
  and saves it back (Brad: "It does not synch"), so the last save must never wipe out the others: **Save merges**
  (`merge3`: base = the catalog this page started from, `ED.base`; mine; theirs = the file reread, or the newest copy
  the person chooses). Only-mine changes are mine, only-theirs are kept, both-different keeps mine and says so. Every
  link and announcement has an id (`normCatalog` makes one) because the merge keys by it. Each save writes the change
  `log` (who, from `sdash.who`) and deletes go to `trash` (90 days, anyone restores). A draft carries its `baseCat`, so
  unsaved edits from an older copy are merged over a newer file on opening. `npm test` drives two people saving at
  once and checks nothing of either is lost. `src/catalog.js` is only the STARTING catalog of a fresh build:
  never assume it matches what Brad's files hold. A new build carries his links across with Import from last version (`importFile` → Replace or `importMerge`). `VERSION` in app.js is written into every saved file as `meta.version`: raise it on every functional change.
- **The team copy is the maintainer copy with the fences cut out.** `sources.js` and `maint.js` are built inside
  `/*@MAINT>*/ … /*<MAINT@*/`; `teamOf()` in build.mjs and `htmlWith(…, true)` in edit.js cut them the same way, so the
  page's own Save team copy and the build cannot drift apart. A fence marker never appears literally in a source file
  (build it from pieces): a cut that met its own marker would eat the code doing the cutting. Every `<` in the catalog
  block is written `\u003c`, so a link or note holding `</script>` cannot end the block.
- **A link is a web address or a network path (v1.9, Brad, 23 Nov 2026: "update the link to APEX, ORBIT, and the
  other hot links").** `linkHref()` in app.js is the one reading: https/http and `file://` as written, `\\server\share\…`
  and `S:\…` turned into `file://`, anything else '' ("not set"); `linkOk` is `linkHref() !== ''`, and every `href` drawn
  goes through it. A link is stored as typed. `tools.js` stays https-only (`npm run check`); a tool's link set in the page
  is `catalog.tools` (`[{id, url}]`, in `normCatalog`, `catOut`, `merge3`, `describe`, `importMerge`), read by `tools()`,
  so it wins everywhere the tool is drawn. Office's `ms-excel:ofe|u|` form is for web addresses only: a network file
  opens as itself.
- **The editor plugs in through `HOOK()`** in app.js (`MAINT_HOOKS`, defined in edit.js). Maintainer-only behaviour
  checks `IS_MAINT()` inside edit.js; app.js stays free of editing code.
- **Office links open in the desktop app** through Office's own form (`ms-excel:ofe|u|<https address>`, and
  `ms-powerpoint`, `ms-word`), with a Browser button beside it. Brad asked for Office files never to open in preview.
- **No data, ever.** The hub links to tools; it never holds budget or contract figures. Tools that hold data live in
  their own files and follow ORBIT's rule: the repo holds the program, never a populated copy. A tool built in this repo
  goes in a folder of its own (`contract-tracker/`, ...) with its own build and checks, and gets a card in `tools.js`.
- **The look is Harbor, shared with ORBIT and APEX.** Token names in `src/style.css` are APEX's (`--sbg`, `--acc`,
  `--steal`, ...). A status is always its colour AND its word. Marks are ORBIT's family: a ring, a satellite at two
  o'clock, and something inside.
- **Escape everything drawn** (`esc()` in `src/app.js`), even from the tool list: a quote in a tagline must not break a card.
- **What's new is the action tracker (v1.13, Brad, 21 Dec 2026: "a due date and a title ... dates are auto sorted").**
  A tasker is stored as an announcement was (`notices`: `text` = title, `date` = due date, `id`), so merge, Recently
  deleted and Import carry it unchanged. `taskers()` sorts soonest due first; past due says Overdue (colour AND word).
  The done box (`doneNews`, every copy, no Edit links needed; it asks the name once for the log) stores `done` (the day),
  `doneT` (when) and `doneBy`, and moves the tasker to **Recently completed** under the tracker (v1.16, Brad, 21 Dec 2026),
  latest on top (`completed()`), six showing and the rest by scrolling (v1.20); **See all** (`allDone`) lists every tasker ever completed, with a filter.
  Completed taskers are kept for good (no Clear done); untick reopens. An older file's `until` and `url` are kept but
  not offered.
- **Announcements and Key dates sit beside the tracker (v1.14, Brad, 21 Dec 2026, in place of Coming up).** Two catalog
  parts, `posts` ({id, text, date posted, url?}, newest first, five shown) and `keydates` ({id, title, date}, from today
  on, soonest first, "in N days"; a passed one shows only while editing). Both go through `normCatalog`, `catOut`,
  `merge3`, `describe`, Recently deleted and Import, edited by one form (`SIDE`, `sideForm`/`sideSave`/`sideDel` in
  edit.js). Import Replace from a file older than v1.14 keeps this page's, rather than emptying them.
- **The welcome band is slim (v1.17, Brad, 21 Dec 2026: "Readiness starts here", and the F-35 "as a silhouette in the
  background").** Small "Sustainment Finance" over the motto (v1.18: "Readiness Starts Here", bold over a gold bar, `.motto`), the search beside them, the tabs below; Links updated sits in the
  small label. The jet is Brad's own photo, cut out (clouds and smoke trail removed) and stored as a ~19 KB WebP `data:` address
  on `#jet` (`.hero2 > .jet`, style.css), faded in from the left at 55%; the CSP's `img-src data:` allows it. Hidden at phone width.
  **The Easter egg (v1.23, Brad, 23 Dec 2026: "it flies at you and off the screen"):** a click on the jet runs `flyJet()`, which
  sends a full-strength copy (`.jetfly`) toward the reader and off the page, then the jet fades back. Less motion asked for:
  a fade only. v1.24 ("make the fly off smoother"): sixteen keyframes of an approach (size = 1 / distance), transform and
  opacity only, no blur, 2.2 s. v1.25 ("even more smoother"): the flyer (`#jetfly`) is made when the page opens, so the
  first frame has nothing to draw; it grows at a steady rate (7 to the power of an eased t) over sixty keyframes and 2.4 s,
  and cross-fades with the band's jet. Largest growth in one frame went 5.3% → 1.8%; largest change in speed 0.25% → 0.05%. The band's rows let clicks through their empty parts (`pointer-events`), so the jet is reachable and the
  search and tabs still take their own clicks; `npm test` holds both.
- **Edit links and the save messages are in the top bar (v1.18, Brad, 21 Dec 2026).** The edit toggle (`data-e="toggle"`,
  ✎ Edit links / ✎ Edit catalog / Done editing) is drawn by `drawBar` into `#editSlot` beside Help; the team copy's edit bar
  (`#maintBar`) is hidden until editing or unsaved changes. What a save did (saved, downloaded, could not write, team copy
  written) goes through `note()` into `#sysMsg` beside the dashboard's name and stays until ✕ or the next one; every other
  message is still a `toast()`. The downloaded-copy note (`#staleNote`) is a pill there too, its long reason in its title.
- **The tracker row is G4 and its lists scroll (v1.20, Brad, 21 Dec 2026: "just show the first 6 and make it scrollable";
  "huge gaps").** Announcements is a slim bar across the top (`#annCard.nann`); under it `.ncols` holds the Action tracker
  (`#taskCard`), Recently completed (`#doneCard`) and Key dates (`#kdCard`) side by side (two columns below 1150px, one below
  760px), stretched to one height, so a short column never leaves a grey hole. Those three lists hold every row inside
  `.scroll` (a focusable `role=region` wrapping the `ul`), and `fitLists()` sets its height to the first six rows as drawn,
  after every draw and on resize. Recently completed no longer stops at five; See all still lists everything with a filter.
- **Tools are slim tiles after the pins (v1.15, Brad, 21 Dec 2026: "Remove APEX as a big banner link").** v1.12's
  feature panel (`toolFeature`) is gone; every tool, one or many, is a `toolTile` in the Tools row. The Tools tab still
  shows only with two or more (`toolsTabOn()`).
- **Tools can be added in the page (v1.19, Brad, 21 Dec 2026: "the option to add more to Tools ... CCaR").** A
  `catalog.tools` entry WITH a `name` is a tool added in the page (`{id, url, name, about?}`, `addedTools()`); without one it
  is the link set for a `tools.js` tool, and a name on a tools.js id is ignored. `tools()` lists tools.js's, then the added
  ones (status Live, a letter icon). While editing, `+ Tool` (`toolsAdd` hook) and each added tile's pencil open
  `addedToolForm` (name, address, a line; Delete goes to Recently deleted as kind `tool`). The change log names them
  "tool"; Import carries them, and Replace from a file before v1.19 keeps this page's. CCaR is in the starter catalog.
- **The layout is D** (Brad, 22 Nov 2026, from four mock-ups): a welcome band with the search and the tabs at its foot,
  pinned tiles, a slim tools row, then the catalog as section cards in columns. Tabs are buttons with `aria-pressed`,
  never ARIA tabs. `KIND` in app.js maps Files, Websites and Forms to link types; a section with `tab: true` is a tab.
- **A link may carry a date** (`YYYY-MM-DD`, read by `dateOk()`; one that is not a real day is set aside, said, and
  refused in the editor). Dated links sort newest first after the undated ones (`linkOrder`), and a section's own tab
  splits into Schedule & resources, Upcoming and Past sessions once any of its links is dated (`sectionTab`). "Upcoming"
  includes today, in the reader's own time zone (`today()`), never UTC's.
- **The office hub (Brad, 23 Nov 2026: "the end all, be all")** adds to the catalog `meta` (`contact`, `office`,
  `updated`), `notices` and `glossary`, and to a link `keywords` and `checked`. All of it goes through `normCatalog()`.
  `catOut()` in maint.js is every part written to a file; a new part goes in both, or a save silently drops it.
  `sigOf()` leaves out `meta.updated` so saving one copy never makes the other read as changed. The stamp is applied
  only once the write has landed.
- **Report and Suggest are `mailto:` links to `meta.contact`**, which Brad types in Office settings. Never write an
  address into the source. Without a contact they do not show.
- **A spreadsheet cell starting `= + - @`, a tab or a CR is written with a leading apostrophe** (`csvCell`), so Excel
  never runs a link name as a formula.
- **A row's extra controls (`.lmore`) sit over the row and move nothing.** A version that widened the row on hover
  rewrapped the name and made the cards jump under the pointer; `npm test` holds the row, the name's width and every
  card still while hovering, and was shown failing on that version.
- **`npm run a11y`** (axe-core, dev only) must report no findings. A link not set is told apart by a dashed edge, never
  by fading: fading took the Live badge under 4.5:1.
- **A browser test never touches storage from an init script**: in Chromium a `file://` page that touches storage while
  it is being created can get a storage area of its own, and a reload lands in another (drafts "vanished" until the
  tests seeded the name from the loaded page, `seedWho`). ORBIT's pmo-save check met the same thing.
- **Draw only what can be seen (v1.11, Brad, 25 Nov 2026: "optimize the code").** Measured on 600 links with the CPU
  slowed 4×: the cost was the browser laying out hidden controls, not the JavaScript. So a row's Browser, Copy and
  Report are drawn when the row is hovered or focused (`lmoreHtml` via `rowReached`; on a touch screen, after every
  draw), Everything shows a long section's first `CARD_CAP` links with Show all (its tab and search show all), and the
  search waits for a pause in typing (Enter answers at once). Opening went 1.2 s → 0.5 s, editing 1.0 s → 0.2 s,
  starring 0.7 s → 0.2 s. Tried and undone: one shared icon `<use>`d by every row made layout slower. Measure first.
- **The code review (v1.21, Brad, 22 Dec 2026: "build v1.21 with all of it").** Rules it left:
  - **An id is at most 40 characters.** `slug()` (app.js) makes one from a name and `slugId()` (edit.js) a new one that is
    not taken; a v1.20 file's longer tool id is shortened on opening, never dropped.
  - **The merge and the change log walk one table, `PARTS`** (edit.js). A new part of the catalog goes in it, and in
    `normCatalog`, `catOut`, Recently deleted and Import. Two different things added on both sides under one key (names that
    slug alike, "O&M Tool" and "O-M Tool") are both kept, the second under a new id; a section takes its links with it.
  - **Import › Replace sends everything this page has and the file has not to Recently deleted**, every kind. Whether a file
    is too old to carry a part is read from `meta.version` (`verBefore`), never from the part being empty.
  - **Restore always puts a thing back**, under a new id where its own is taken; only a term waits while its term is in use.
  - **A tool added in the page whose id the tool list later takes** keeps its name under a new id (`normCatalog`).
  - **Save remembers its file per page address** (`pageFileKey`), so a Downloads copy never writes over the synced one.
  - **Per-draw lookups** (`linkByKey`, `pins`, `pinSet`, `tools`) are worked out once and forgotten at the top of `draw()`;
    code that changes the catalog redraws (`edKeep`), so none of them is read stale. `ED.sig` is the catalog's signature
    as of the last edit, for the bar.
  - **A CSS rule whose first line is deleted swallows the rule after it** (the parser reads the leftover as a selector):
    after removing CSS, check the rules still exist (`document.styleSheets`), as the review did.
- **Help says how to sync (v1.22, Brad, 22 Dec 2026: "Add it to the help button").** "Is there an easier way to save?" in
  `openHelp()` is the step-by-step for syncing the Teams folder and the four things that get in the way. Keep it in step
  with how Save works: a change to the first Save, the browsers it writes in, or Import's button names changes it too.
- **`npm test`** drives the page in Chromium end to end (`tools/editor-test.mjs`); run it with `npm run check` before a
  commit that touches app.js, edit.js or maint.js.
- Check appearance with `npm run shoot` at 1440, 1366 and a phone width (420) before calling a change done
  (`--catalog --links` fills it with stand-in links and pins).
