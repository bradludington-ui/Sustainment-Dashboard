'use strict';
// ===================================================================================================================
// THE EDITOR, IN EVERY COPY (Brad, 23 Nov 2026: "I want the ability for anyone using to be able to update the links")
//
// The record is the file. CATALOG (app.js) is read from the file's data block; an edit changes CATALOG and is kept in
// this browser at once as a draft (sdash.draft), so a closed tab loses nothing. Save writes the file.
//
// Many people edit, and they open the file from Teams and save it back, so the last one to save must never wipe out
// the others. Save therefore MERGES: it reads the newest copy (the file itself where the browser can reopen it, or a
// copy the person downloads from Teams and chooses), and lays this person's changes over it (merge3): what only they
// changed is theirs, what only others changed is kept, and where both changed one thing differently this person's
// version is kept and the change log says so. ED.base is the catalog this page started from; the merge needs it.
//
// The maintainer copy adds the Settings panel (maint.js) and two things only Brad does: Office settings, and Save team
// copy (which merges into the team's file the same way). Import is in every copy (Brad, 23 Nov 2026).

const SRC0 = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;   // this page as it opened, before it drew
const FA = '/*@MAI' + 'NT>*/', FB = '/*<MAI' + 'NT@*/';               // built from pieces: a cut must never meet its own marker, and
                                                                       // this file is in every copy, so no piece may look like a fence
const ED = { on: false, fileSig: '', teamSig: '', dirty: false, undo: null, base: null, theirs: null };
// every part of a catalog that is written to a file. sigOf leaves out the stamp and version Save writes, so saving one
// copy never makes another read as changed.
const catOut = cat => ({ meta: cat.meta || {}, categories: cat.categories, items: cat.items, notices: cat.notices || [], posts: cat.posts || [], keydates: cat.keydates || [], glossary: cat.glossary || [], tools: cat.tools || [], trash: cat.trash || [], log: cat.log || [] });
const sigOf = cat => { const o = catOut(cat), m = { ...o.meta }; delete m.updated; delete m.version; const j = JSON.stringify({ ...o, meta: m }); let h = 5381; for (let i = 0; i < j.length; i++) h = ((h * 33) ^ j.charCodeAt(i)) >>> 0; return j.length + '.' + h.toString(36); };
const plainOf = cat => JSON.parse(JSON.stringify(catOut(cat)));
const plainCat = () => plainOf(CATALOG);
const who = () => String(store.get('who', '') || '').slice(0, 60);

function edKeep() {   // after every edit: keep the draft (with the catalog it started from), mark unsaved, redraw
  ED.sig = sigOf(CATALOG); ED.dirty = ED.sig !== ED.fileSig;   // the bar reads ED.sig rather than working it out on every draw
  if (ED.dirty) store.set('draft', { base: ED.fileSig, baseCat: ED.base, cat: plainCat(), t: Date.now() });
  else try { localStorage.removeItem('sdash.draft'); } catch {}
  draw();
}
// a new id from a name: never one already taken, and never longer than the 40 characters a file keeps (v1.21: a tool
// added with a long name was given a longer id, and the next opening dropped it)
function slugId(name, taken) {
  const base = slug(name, 'item');
  let id = base, n = 2;
  while (taken.has(id)) id = base.slice(0, 36).replace(/-+$/, '') + '-' + n++;
  return id;
}

// ---- the page's own file, rewritten: the catalog goes into the data block, nothing else changes
function htmlWith(cat, team) {
  const json = JSON.stringify(catOut(cat)).replace(/</g, '\\u003c');
  const re = /(<script id="catData" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!re.test(SRC0)) throw new Error('this page has lost its catalog block');
  let html = SRC0.replace(re, (m, a, b) => a + json + b);
  if (team) {
    let out = '', i = 0, j;
    while ((j = html.indexOf(FA, i)) >= 0) { const k = html.indexOf(FB, j); if (k < 0) throw new Error('a maintainer fence is not closed'); out += html.slice(i, j); i = k + FB.length; }
    html = (out + html.slice(i)).replace('<title>Sustainment Dashboard (maintainer)</title>', '<title>Sustainment Dashboard</title>');
    if (html.includes(FA) || html.includes('function ' + 'openSettings')) throw new Error('the team copy would still carry maintainer material');   // the words in pieces: written whole, this check would be what it finds
  }
  return html;
}

// ---- THE MERGE. Each part of a catalog is a list of things with a key; for every key, the base (where this page
// started), mine (this page now) and theirs (the newest file) decide: unchanged by me -> theirs; unchanged by them ->
// mine (a deletion included); both the same -> that; both changed differently -> mine, and named as a conflict.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// THE PARTS of a catalog the merge and the change log walk, in one table so the two cannot drift apart: each part's key,
// how a thing in it is named in words, and (where two people can add different things that happen to share a key, as
// "O&M Tool" and "O-M Tool" both make o-m-tool) what tells them apart and how the second gets a key of its own
const PARTS = [
  { p: 'categories', key: k => k.id, say: k => 'section “' + k.name + '”', ident: k => k.name.toLowerCase(), rekey: (k, taken) => ({ ...k, id: slugId(k.name, taken) }) },
  { p: 'items', key: c => ckey(c), say: c => 'link “' + c.name + '”', ident: c => c.name.toLowerCase(), rekey: (c, taken) => ({ ...c, id: slugId(c.name, taken) }), bare: k => k.slice(2) },
  { p: 'glossary', key: g => g.term.toLowerCase(), say: g => 'term “' + g.term + '”' },
  { p: 'notices', key: n => n.id, say: n => 'tasker “' + n.text.slice(0, 50) + '”' },
  { p: 'posts', key: n => n.id, say: n => 'announcement “' + n.text.slice(0, 50) + '”' },
  { p: 'keydates', key: n => n.id, say: n => 'key date “' + n.title.slice(0, 50) + '”' },
  { p: 'tools', key: x => x.id, say: x => x.name ? 'tool “' + x.name + '”' : 'the link to “' + toolName(x.id) + '”', ident: x => x.name ? x.name.toLowerCase() : null,
    rekey: (x, taken) => ({ ...x, id: slugId(x.name, new Set([...taken, ...(DASH.tools || []).map(t => t.id)])) }) },
];
function merge3list(B, M, T, P, conflicts, renamed) {
  const key = P.key, map = L => new Map((L || []).map(x => [key(x), x]));
  const b = map(B), m = map(M), t = map(T), both = [];
  const pick = k => {
    const vb = b.get(k), vm = m.get(k), vt = t.get(k);
    if (same(vm, vb)) return vt;
    if (same(vt, vb)) return vm;
    if (same(vm, vt)) return vm;
    // two different things added on both sides under one key: both are kept, mine under a key of its own
    if (vb === undefined && vm && vt && P.ident && P.ident(vm) != null && P.ident(vm) !== P.ident(vt)) { both.push(vm); return vt; }
    conflicts.push(P.say(vm || vt || vb));
    return vm !== undefined ? vm : vt;   // mine wins; if I deleted it and they changed it, their change is kept
  };
  // their order, then what only I have, in my order; but if only I reordered (sections), my order
  const ko = L => (L || []).map(key);
  let order = ko(T).concat(ko(M).filter(k => !t.has(k)));
  if (!same(ko(M), ko(B)) && same(ko(T), ko(B))) order = ko(M).concat(ko(T).filter(k => !m.has(k)));
  const out = order.map(pick).filter(x => x !== undefined);
  if (both.length) {
    const bare = P.bare || (k => k), taken = new Set([...b.keys(), ...m.keys(), ...t.keys()].map(bare));
    for (const x of both) { const y = P.rekey(x, taken); taken.add(bare(key(y))); if (renamed) renamed.set(key(x), key(y)); out.push(y); }
  }
  return out;
}
// the change log is everyone's: every entry from both, once each, oldest first
const LOG_MAX = 500;
function mergeLogs(a, b) {
  const seen = new Set(), log = [];
  for (const e of (a || []).concat(b || [])) { const k = e.t + '|' + e.who + '|' + e.what; if (!seen.has(k)) { seen.add(k); log.push(e); } }
  return log.sort((x, y) => x.t.localeCompare(y.t)).slice(-LOG_MAX);
}
function merge3(B, M, T) {
  const conflicts = [], out = { meta: {} };
  for (const P of PARTS) {
    const renamed = new Map();
    out[P.p] = merge3list(B[P.p], M[P.p], T[P.p], P, conflicts, renamed);
    // a section of mine given a new id takes my links in it along
    if (P.p === 'categories' && renamed.size) M = { ...M, items: (M.items || []).map(c => renamed.has(c.category) ? { ...c, category: renamed.get(c.category) } : c) };
  }
  out.trash = merge3list(B.trash, M.trash, T.trash, { key: x => x.id, say: () => 'a deleted item' }, []);
  for (const f of new Set(Object.keys(M.meta || {}).concat(Object.keys(T.meta || {})))) {
    const vb = (B.meta || {})[f], vm = (M.meta || {})[f], vt = (T.meta || {})[f];
    const v = same(vm, vb) ? vt : vm; if (v !== undefined) out.meta[f] = v;
  }
  out.log = mergeLogs(T.log, M.log);
  return { cat: out, conflicts };
}
// what this person changed, in words, for the change log
function describe(B, M) {
  const out = [], idx = (L, key) => new Map((L || []).map(x => [key(x), x]));
  for (const P of PARTS) {
    const a = idx(B[P.p], P.key), b = idx(M[P.p], P.key);
    for (const [k, v] of b) if (!a.has(k)) out.push('added ' + P.say(v)); else if (!same(a.get(k), v)) out.push('changed ' + P.say(v));
    for (const [k, v] of a) if (!b.has(k)) out.push('deleted ' + P.say(v));
  }
  const mb = { ...B.meta }, mm = { ...M.meta }; for (const o of [mb, mm]) { delete o.updated; delete o.version; }
  if (!same(mb, mm)) out.push('changed the office settings');
  if (!same((B.categories || []).map(k => k.id), (M.categories || []).map(k => k.id)) && !out.some(x => / section /.test(x))) out.push('reordered the sections');
  return out;
}

// ---- reading and writing files. Where the browser can write files (Edge, Chrome) the file is written in place and
// its handle remembered, so the next Save can reopen it, merge and write; elsewhere the file is downloaded.
const IDB = {
  db() { return new Promise((ok, no) => { const r = indexedDB.open('sdash', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async get(k) { try { const d = await IDB.db(); return await new Promise(ok => { const r = d.transaction('h').objectStore('h').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); } catch { return null; } },
  async set(k, v) { try { const d = await IDB.db(); await new Promise(ok => { const t = d.transaction('h', 'readwrite'); t.objectStore('h').put(v, k); t.oncomplete = ok; t.onerror = ok; }); } catch {} },
};
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/html' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// a dashboard file's kind and its catalog: 'empty' (new), 'other' (not a dashboard), 'maint', 'team', 'unreadable'
function catOfText(t) {
  if (!t.trim()) return { kind: 'empty' };
  const m = /<script id="catData" type="application\/json">([\s\S]*?)<\/script>/.exec(t);
  if (!m) return { kind: 'other' };
  let cat = null; try { cat = normCatalog(JSON.parse(m[1])); } catch {}
  return { kind: t.includes(FA) ? 'maint' : 'team', cat };
}
async function readHandle(h) { try { return catOfText(await (await h.getFile()).text()); } catch { return { kind: 'unreadable' }; } }
async function writeTo(handle, html) { const w = await handle.createWritable(); await w.write(html); await w.close(); }
async function pickFile(name, key) {
  if (typeof window.showSaveFilePicker !== 'function') return null;
  return window.showSaveFilePicker({ suggestedName: name, id: key, types: [{ description: 'Web page', accept: { 'text/html': ['.html'] } }] });
}
const thisFileName = () => { try { return decodeURIComponent(location.pathname.split(/[\\/]/).pop()) || 'sustainment-dashboard.html'; } catch { return 'sustainment-dashboard.html'; } };
// opened from Downloads (or a "(1)" copy): it came from Teams by hand and has to go back by hand
// the browser's remembered handle to the file a Save writes: one per page address, so a copy opened from Downloads never
// writes over the one in the synced Teams folder (or the other way round) because it was the file saved last
const pageFileKey = () => 'page|' + String(location.href).split(/[?#]/)[0];

// the merge before a write: base -> mine over theirs. Returns what to write and what to say; CATALOG becomes the result.
function mergeInto(theirs, base) {
  const mine = plainCat(), b = base || { categories: [], items: [], glossary: [], notices: [], trash: [], log: [], meta: {} };
  const mineChanges = describe(b, mine);
  if (!theirs || sigOf(theirs) === sigOf(b)) return { changes: mineChanges, kept: 0, conflicts: [] };
  const kept = describe(b, plainOf(theirs)).length;
  const r = merge3(b, mine, plainOf(theirs));
  CATALOG = { ...r.cat, fixed: [] };
  return { changes: mineChanges, kept, conflicts: r.conflicts };
}
// one Save: merge, stamp, log, write. `team` writes the team copy (from the maintainer copy: Save team copy).
async function saveFile({ team, theirs = null, base = undefined, handle = null }) {
  const name = team ? 'sustainment-dashboard.html' : (IS_MAINT() ? 'sustainment-dashboard-maintainer.html' : thisFileName());
  const want = team || !IS_MAINT() ? 'team' : 'maint', pid = team || !IS_MAINT() ? 'teamFile' : 'maintFile', key = team ? 'teamFile' : pageFileKey();
  let h = handle, fresh = false;
  try {
    if (!h) {
      h = await IDB.get(key);
      if (h && h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') h = null;
      }
    }
    // a file the browser can reopen is read first: it is the newest copy, whoever saved it
    if (h && !theirs) {
      const r = await readHandle(h);
      if (r.kind === 'other') { alert('Not saved: “' + h.name + '” is not a Sustainment Dashboard file, and is left as it was.'); return false; }
      if (r.kind !== 'empty' && r.kind !== 'unreadable' && r.kind !== want) { alert('Not saved: “' + h.name + '” is the ' + (r.kind === 'maint' ? 'maintainer copy' : 'team copy') + '.'); await IDB.set(key, null); return false; }
      if (r.cat) theirs = r.cat;
    }
  } catch { h = null; }
  const prev = plainCat();
  const m = mergeInto(theirs, base === undefined ? ED.base : base);
  // the log: what this person changed, with their name
  const stamp = new Date().toISOString(), by = who() || 'someone';
  if (m.changes.length) {
    CATALOG.log = (CATALOG.log || []).concat(m.changes.slice(0, 40).map(what => ({ t: stamp, who: by, what })).concat(m.changes.length > 40 ? [{ t: stamp, who: by, what: 'and ' + (m.changes.length - 40) + ' more changes' }] : [])).slice(-LOG_MAX);
  }
  // deleted things are kept 90 days, then go for good
  const cut = new Date(Date.now() - 90 * 864e5).toISOString();
  CATALOG.trash = (CATALOG.trash || []).filter(x => x.t >= cut).slice(-200);
  let html;
  try { html = htmlWith({ ...CATALOG, meta: { ...CATALOG.meta, updated: stamp, version: VERSION } }, team); }
  catch (e) { CATALOG = { ...prev, fixed: [] }; alert('Not saved: ' + e.message); return false; }
  const done = how => {
    CATALOG.meta.updated = stamp; CATALOG.meta.version = VERSION;
    let msg = (how === 'written' ? 'Saved to ' + h.name : name + ' downloaded') + (m.kept ? '. Kept ' + m.kept + ' change(s) others had saved' : '');
    if (m.conflicts.length) msg += '. Both you and someone else changed ' + m.conflicts.join(', ') + ': yours was kept';
    note(msg);
    return { how, merged: m };
  };
  try {
    if (!h) { h = await pickFile(name, pid); fresh = true; }
    if (!h) { download(name, html); return done('downloaded'); }
    if (fresh && !/\.html?$/i.test(h.name || '')) { alert('Not saved: “' + h.name + '” is not an .html file.'); CATALOG = { ...prev, fixed: [] }; return false; }
    if (fresh && want === 'team' && /maintainer/i.test(h.name || '')) { alert('Not saved: “' + h.name + '” looks like the maintainer copy. Save the team copy under its own name.'); CATALOG = { ...prev, fixed: [] }; return false; }
    await writeTo(h, html);
    await IDB.set(key, h);
    return done('written');
  } catch (e) {
    if (e && e.name === 'AbortError') { CATALOG = { ...prev, fixed: [] }; return false; }   // the Save window was closed
    download(name, html);
    note('Could not write the file (' + (e && e.message || e) + '); downloaded instead');
    return done('downloaded');
  }
}
// after a save: this page now IS the saved catalog
function savedAs() {
  ED.base = plainCat(); ED.fileSig = sigOf(CATALOG); ED.theirs = null;
  try { localStorage.removeItem('sdash.draft'); } catch {}
  edKeep();
}

// ---- Save. A name first (the log says who). With a file the browser can reopen: merge and write, no questions.
// Otherwise the Save box: optionally choose the newest copy from Teams, save, and put it back on Teams.
async function edSave() {
  if (!(await askWho())) return;
  if (IS_MAINT()) { const r = await saveFile({ team: false }); if (r) savedAs(); return; }
  const h = await IDB.get(pageFileKey());
  if (h) { const r = await saveFile({ team: false, handle: null }); if (r) { savedAs(); afterSave(r); } return; }
  saveBox(false);
}
async function edSaveTeam() {
  if (!(await askWho())) return;
  saveBox(true);
}
function saveBox(team) {
  ED.theirs = null;
  const n = describe(ED.base || {}, plainCat()).length;
  dlg('<header><h2 id="sdlgT">' + (team ? 'Save the team copy' : 'Save your changes') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + (team ? '' : '<p>' + (n ? 'You made <b>' + n + '</b> change' + (n === 1 ? '' : 's') + '.' : 'Saving.') + ' Saving writes them into the dashboard file.</p>')
    + '<ol class="steps"><li><b>Get the newest copy</b> ' + (team ? 'of the team’s file' : '') + 'so nobody’s changes are lost: download the dashboard from Teams again, then <button type="button" class="btn sm" data-e="pickTheirs">Choose the newest copy…</button>'
    + '<div id="theirsSay" class="eh">Skip this only if you are sure nobody else has saved since you opened it.</div></li>'
    + '<li><b>Save</b>: choose the file to write (the one you will put back on Teams).</li>'
    + '<li><b>Put it back on Teams</b>: in the channel’s Files, Upload › choose the file › Replace.</li></ol>'
    + '<p class="eh">Opening the dashboard from a synced Teams folder skips all of this: Save then merges and writes straight to Teams. Help explains how to set it up.</p></div>'
    + '<footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button><button type="button" class="btn pri" data-e="saveGo" data-team="' + (team ? 1 : 0) + '">Save</button></footer>', '[data-e="pickTheirs"]');
}
async function saveGo(team) {
  const theirs = ED.theirs, base = team ? store.get('teamBase', null) : ED.base;
  dlgClose();
  const r = await saveFile({ team, theirs, base });
  if (!r) return;
  if (team) { store.set('teamBase', plainCat()); ED.teamSig = sigOf(CATALOG); store.set('teamSig', ED.teamSig); edKeep(); note('Team copy saved' + (r.merged.kept ? ', with ' + r.merged.kept + ' change(s) the team had made' : '') + '. Upload it to Teams (Replace).'); }
  else { savedAs(); afterSave(r); }
}
function afterSave(r) {
  if (IS_MAINT() || !(r.how === 'downloaded' || downloadedCopy())) return;
  dlg('<header><h2 id="sdlgT">Saved: now put it back on Teams</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + '<p>Your changes are in the file' + (r.how === 'written' ? '' : ' your browser just downloaded') + '. Nobody else sees them until it is back on Teams:</p>'
    + '<ol class="steps"><li>Open the channel in Teams › <b>Files</b>.</li><li><b>Upload</b> › choose the dashboard file you just saved.</li><li>When Teams asks, choose <b>Replace</b>.</li></ol>'
    + (r.merged.kept ? '<p class="eh">Your save kept ' + r.merged.kept + ' change(s) others had made, so replacing loses nobody’s work.</p>' : '<p class="eh">If someone else saved while you were working, choose their copy next time in Save (step 1) and nothing of theirs is lost.</p>')
    + '</div><footer><span class="sp"></span><button type="button" class="btn pri" data-e="close">Done</button></footer>', 'footer .btn');
}
async function pickTheirs(f) {
  const say = document.getElementById('theirsSay');
  if (!f) return;
  const r = catOfText(await f.text());
  if (!r.cat) { ED.theirs = null; say.innerHTML = '<span class="eerr">“' + esc(f.name) + '” is not a Sustainment Dashboard file. Choose the one from Teams.</span>'; return; }
  ED.theirs = r.cat;
  const others = describe(ED.base || {}, plainOf(r.cat));
  say.innerHTML = '✓ “' + esc(f.name) + '”' + (r.cat.meta.updated ? ', saved ' + esc(new Date(r.cat.meta.updated).toLocaleString()) : '') + ': '
    + (others.length ? '<b>' + others.length + '</b> change(s) by others since you opened yours; they will be kept.' : 'nobody else has changed it since you opened yours.');
}

// ---- who is editing: asked once, remembered in this browser, written into the change log
function askWho() {
  if (who()) return Promise.resolve(true);
  return new Promise(res => {
    dlg('<header><h2 id="sdlgT">Who is editing?</h2><button type="button" class="x" data-e="whoCancel" aria-label="Close">×</button></header><div class="eform">'
      + field('wName', 'Your name', '<input id="wName" maxlength="60" autocomplete="name" placeholder="First and last name">', 'Shown in the change log beside what you change. Asked once on this computer.')
      + '<p class="eerr" id="eErr" role="alert"></p></div><footer><span class="sp"></span><button type="button" class="btn" data-e="whoCancel">Cancel</button><button type="button" class="btn pri" data-e="whoOk">Continue</button></footer>', '#wName');
    ED.whoRes = res;
  });
}
function whoOk() {
  const v = document.getElementById('wName').value.trim();
  if (!v) { document.getElementById('eErr').textContent = 'Type your name.'; return; }
  store.set('who', v.slice(0, 60)); dlgClose(); const r = ED.whoRes; ED.whoRes = null; r && r(true); draw();
}
function whoCancel() { dlgClose(); const r = ED.whoRes; ED.whoRes = null; r && r(false); }

// ---- Recently deleted: anything deleted is kept in the file 90 days, and anyone can put it back
function trashPut(kind, rec, extra) {
  const e = { id: randId(kind + ':'), t: new Date().toISOString(), who: who() || 'someone', kind, rec, ...(extra || {}) };
  CATALOG.trash = (CATALOG.trash || []).concat([e]);
  return e.id;
}
function trashList() {
  const T = (CATALOG.trash || []).slice().reverse();
  const nm = x => x.kind === 'link' ? x.rec.name : x.kind === 'section' ? x.rec.name + (x.links && x.links.length ? ' (and its ' + x.links.length + ' links)' : '') : x.kind === 'term' ? x.rec.term : x.kind === 'keydate' ? x.rec.title : x.kind === 'tool' ? x.rec.name : x.rec.text;
  const noun = { link: 'Link', section: 'Section', term: 'Term', notice: 'Tasker', post: 'Announcement', keydate: 'Key date', tool: 'Tool' };
  dlg('<header><h2 id="sdlgT">Recently deleted</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + '<p class="eh">Everything deleted in the last 90 days. Restore puts it back (save afterwards).</p>'
    + (T.length ? '<ul class="llist boxed">' + T.map(x => '<li class="lrow"><span class="lmain"><span class="cname nolink">' + esc(nm(x)) + '</span><small>' + esc(noun[x.kind] || x.kind) + ' · deleted by ' + esc(x.who) + ', ' + esc(new Date(x.t).toLocaleString()) + '</small></span>'
      + '<button type="button" class="btn sm" data-e="restore" data-k="' + esc(x.id) + '">Restore</button></li>').join('') + '</ul>' : '<p class="sempty">Nothing has been deleted.</p>')
    + '</div><footer><span class="sp"></span><button type="button" class="btn pri" data-e="close">Done</button></footer>', 'button');
}
// a thing is always put back: under a new id where its own has been taken since. Only a glossary term, whose key is the
// term itself, waits in Recently deleted while another entry has the same term, and says so.
function restoreTrash(id) {
  const i = (CATALOG.trash || []).findIndex(x => x.id === id); if (i < 0) return;
  const x = CATALOG.trash[i], keys = new Set(CATALOG.items.map(c => ckey(c).slice(2)));
  const putLink = c => { const it = { ...c }; if (keys.has(ckey(it).slice(2))) it.id = slugId(it.name, keys); keys.add(ckey(it).slice(2)); if (!cats().some(k => k.id === it.category)) it.category = ''; CATALOG.items.push(it); };
  const freshId = (L, rec, p) => (L || []).some(n => n.id === rec.id) ? { ...rec, id: randId(p) } : rec;
  if (x.kind === 'term' && glossary().some(g => g.term.toLowerCase() === x.rec.term.toLowerCase())) {
    toast('There is already a term “' + x.rec.term + '”: change or delete it first. This one stays in Recently deleted.'); return;
  }
  if (x.kind === 'link') putLink(x.rec);
  if (x.kind === 'section') {
    let k = x.rec;
    if (cats().some(c => c.id === k.id)) k = { ...k, id: slugId(k.name, new Set(cats().map(c => c.id))) };
    CATALOG.categories.push(k); (x.links || []).forEach(c => putLink({ ...c, category: k.id }));
  }
  if (x.kind === 'term') CATALOG.glossary.push(x.rec);
  if (x.kind === 'notice') CATALOG.notices.push(freshId(CATALOG.notices, x.rec, 'n'));
  if (x.kind === 'tool') {
    const ids = new Set([...(DASH.tools || []), ...(CATALOG.tools || [])].map(t => t.id));
    CATALOG.tools = (CATALOG.tools || []).concat([ids.has(x.rec.id) ? { ...x.rec, id: slugId(x.rec.name, ids) } : x.rec]);
  }
  if (x.kind === 'post' || x.kind === 'keydate') { const L = SIDE[x.kind].list; CATALOG[L] = (CATALOG[L] || []).concat([freshId(CATALOG[L], x.rec, x.kind[0])]); }
  CATALOG.trash.splice(i, 1);
  edKeep(); trashList(); toast('Restored (not saved yet)');
}
// ---- the change log: who changed what, newest first
function logList() {
  const L = (CATALOG.log || []).slice().reverse();
  dlg('<header><h2 id="sdlgT">Change log</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + (L.length ? '<ul class="llist boxed">' + L.map(e => '<li class="lrow"><span class="lmain"><span class="cname nolink">' + esc(e.what) + '</span><small>' + esc(e.who) + ' · ' + esc(new Date(e.t).toLocaleString()) + '</small></span></li>').join('') + '</ul>'
      : '<p class="sempty">No changes saved yet.</p>')
    + '</div><footer><span class="sp"></span><button type="button" class="btn pri" data-e="close">Done</button></footer>', 'button');
}

// ---- the editing box (one <dialog>, used for a link and for a section)
function dlg(html, focusSel) {
  const d = document.getElementById('sdlg');
  d.innerHTML = '<div class="sdlg-in">' + html + '</div>';
  if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  (d.querySelector(focusSel || 'input,select,textarea,button') || d).focus();
  return d;
}
function dlgClose() { const d = document.getElementById('sdlg'); if (d.open) d.close(); }
const field = (id, label, control, hint) => '<div class="ef"><label for="' + id + '">' + label + '</label>' + control + (hint ? '<div class="eh" id="' + id + '-h">' + hint + '</div>' : '') + '</div>';

function linkForm(key, presetCat) {
  const c = key ? citems().find(x => ckey(x) === key) : null;
  const v = c || { name: '', note: '', category: presetCat || (cats()[0] || {}).id || '', type: 'web', url: '' };
  const catOpts = cats().map(k => '<option value="' + esc(k.id) + '"' + (k.id === v.category ? ' selected' : '') + '>' + esc(k.name) + '</option>').join('')
    + (v.category && !catOf(v) ? '<option value="' + esc(v.category) + '" selected>Other</option>' : '');
  const typeOpts = Object.keys(TYPES).map(t => '<option value="' + t + '"' + (t === v.type ? ' selected' : '') + '>' + esc(TYPES[t].label) + '</option>').join('');
  dlg('<header><h2 id="sdlgT">' + (c ? 'Change a link' : 'Add a link') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header>'
    + '<div class="eform">'
    + field('eName', 'Name', '<input id="eName" maxlength="120" value="' + esc(v.name) + '" autocomplete="off">')
    + field('eUrl', 'Link', '<input id="eUrl" type="text" inputmode="url" spellcheck="false" maxlength="2000" placeholder="https://… or \\\\server\\share\\…" value="' + esc(v.url) + '" autocomplete="off">',
      'In Teams or SharePoint: the file’s ⋯ menu › Copy link. A network path (\\\\server\\share\\…, S:\\…) works too. Leave it empty if you do not have it yet.')
    + '<div class="erow">' + field('eCat', 'Section', '<select id="eCat">' + catOpts + '</select>')
    + field('eType', 'Type', '<select id="eType">' + typeOpts + '</select>', 'Excel, PowerPoint and Word open in the desktop app.') + '</div>'
    + '<div class="erow">' + field('eNote', 'Note', '<input id="eNote" maxlength="200" value="' + esc(v.note) + '" placeholder="What it is, who owns it; for a session, its topic (optional)" autocomplete="off">')
    + '<div class="ef dt">' + '<label for="eDate">Date</label><input id="eDate" type="date" value="' + esc(v.date || '') + '"><div class="eh">Optional: a session or deadline.</div></div></div>'
    + field('eKw', 'Keywords', '<input id="eKw" maxlength="300" value="' + esc(v.keywords || '') + '" placeholder="Other words people search for: MIPR, DD 448, LES… (not shown)" autocomplete="off">')
    + '<label class="echk"><input type="checkbox" id="eChk"' + (!c || !v.checked ? ' checked' : '') + '> I checked this link works today'
    + (v.checked ? ' <span class="eh">(last checked ' + esc(dateTxt(v.checked)) + ')</span>' : '') + '</label>'
    + '<p class="eerr" id="eErr" role="alert"></p></div>'
    + '<footer>' + (c ? '<button type="button" class="btn danger" data-e="delLink" data-k="' + esc(key) + '">Delete</button>' : '')
    + '<span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveLink" data-k="' + esc(key || '') + '">' + (c ? 'Save changes' : 'Add link') + '</button></footer>', '#eName');
  // the type follows the link while the person has not chosen one: a pasted Excel link reads as Excel
  const url = document.getElementById('eUrl'), type = document.getElementById('eType');
  let typed = !!c;
  type.addEventListener('change', () => { typed = true; });
  const share = () => {   // a sharing link (…/:x:/…) may open the browser even from "Open in Excel"; say so where it matters
    const h = document.getElementById('eUrl-h'), office = ['excel', 'powerpoint', 'word'].includes(type.value);
    h.textContent = office && /\/:[xpw]:\//i.test(url.value) ? 'This is a sharing link. If “Open in ' + TYPES[type.value].appName + '” opens the browser instead, use the file’s own address (in SharePoint: the file’s details › Path, or Open in app and copy it from the app).'
      : 'In Teams or SharePoint: the file’s ⋯ menu › Copy link. A network path (\\\\server\\share\\…, S:\\…) works too. Leave it empty if you do not have it yet.';
  };
  url.addEventListener('input', () => { if (!typed) { const g = guessType(url.value); if (g) type.value = g; } share(); });
  type.addEventListener('change', share); share();
}
// ---- a tool's link (APEX and any tool in the tool list): typed here, kept in the file, winning over the tool list's own
const toolName = id => ((DASH.tools || []).find(t => t.id === id) || (CATALOG.tools || []).find(t => t.id === id && t.name) || { name: id }).name;
// a tool added in the page (v1.19): its name, its link and a line about it; deleted to Recently deleted
function addedToolForm(id) {
  const o = id ? addedTools().find(x => x.id === id) : { name: '', url: '', about: '' }; if (!o) return;
  dlg('<header><h2 id="sdlgT">' + (id ? 'Change ' + esc(o.name) : 'Add a tool') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + field('tName', 'Name', '<input id="tName" maxlength="60" value="' + esc(o.name) + '" placeholder="CCaR" autocomplete="off">')
    + field('tUrl', 'Address', '<input id="tUrl" type="text" inputmode="url" spellcheck="false" maxlength="2000" placeholder="https://…" value="' + esc(o.url) + '" autocomplete="off">',
      'Where it opens: ' + esc(LINK_HELP) + '. Leave it empty if it has no address yet.')
    + field('tAbout', 'What it is for', '<input id="tAbout" maxlength="160" value="' + esc(o.about || '') + '" placeholder="optional: one line under the name" autocomplete="off">')
    + '<p class="eh" id="tTry"></p><p class="eerr" id="tErr" role="alert"></p></div>'
    + '<footer>' + (id ? '<button type="button" class="btn danger" data-e="delTool" data-k="' + esc(id) + '">Delete</button>' : '')
    + '<span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveAdded" data-k="' + esc(id) + '">' + (id ? 'Save' : 'Add tool') + '</button></footer>', '#tName');
  tryIt(false);
}
// the Try it line under a tool's address, kept up to date as it is typed
function tryIt(netNote) {
  const u = document.getElementById('tUrl'), tr = document.getElementById('tTry');
  const show = () => { const h = linkHref(u.value); tr.innerHTML = h ? '<a href="' + esc(h) + '" target="_blank" rel="noopener noreferrer">Try it</a> (opens in a new tab)'
    + (netNote && !isWeb(u.value) ? ' · a network path opens when the dashboard itself is opened from the network or this computer; a browser may refuse it from a Teams or SharePoint page' : '') : ''; };
  u.addEventListener('input', show); show();
}
function saveAdded(id) {
  const name = document.getElementById('tName').value.trim(), url = document.getElementById('tUrl').value.trim(), about = document.getElementById('tAbout').value.trim(), err = document.getElementById('tErr');
  if (!name) { err.textContent = 'Give the tool a name.'; document.getElementById('tName').focus(); return; }
  if (tools().some(t => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'There is already a tool called ' + name + '.'; document.getElementById('tName').focus(); return; }
  if (url && !linkOk(url)) { err.textContent = 'That address cannot be opened. Use ' + LINK_HELP + '.'; document.getElementById('tUrl').focus(); return; }
  const rec = { id: id || slugId(name, new Set([...(DASH.tools || []), ...(CATALOG.tools || [])].map(x => x.id))), url, name, ...(about ? { about } : {}) };
  const L = CATALOG.tools || [], i = L.findIndex(x => x.id === id);
  CATALOG.tools = i >= 0 ? L.map((x, j) => j === i ? rec : x) : L.concat([rec]);
  dlgClose(); edKeep(); toast('Tool ' + (id ? 'changed' : 'added') + ' (not saved yet)');
}
function delTool(id) {
  const o = addedTools().find(x => x.id === id); if (!o) return;
  trashPut('tool', o); CATALOG.tools = CATALOG.tools.filter(x => x.id !== id);
  dlgClose(); edKeep(); toast('Deleted the tool “' + o.name + '”');
}
function toolForm(id) {
  if (!(DASH.tools || []).some(x => x.id === id)) return addedToolForm(id);
  const t = (DASH.tools || []).find(x => x.id === id); if (!t) return;
  const o = (CATALOG.tools || []).find(x => x.id === id), cur = o ? o.url : t.url;
  dlg('<header><h2 id="sdlgT">Link to ' + esc(t.name) + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header>'
    + '<div class="eform">'
    + field('tUrl', 'Address', '<input id="tUrl" type="text" inputmode="url" spellcheck="false" maxlength="2000" placeholder="https://… or \\\\server\\share\\' + esc(t.name) + '.html" value="' + esc(cur) + '" autocomplete="off">',
      'Where ' + esc(t.name) + ' is kept: ' + esc(LINK_HELP) + '. Leave it empty if it has no home yet.')
    + '<p class="eh" id="tTry"></p><p class="eerr" id="tErr" role="alert"></p></div>'
    + '<footer>' + (o && t.url ? '<button type="button" class="btn" data-e="toolDefault" data-k="' + esc(id) + '">Use the built-in link</button>' : '')
    + '<span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveTool" data-k="' + esc(id) + '">Save link</button></footer>', '#tUrl');
  tryIt(true);
}
function saveTool(id, useDefault) {
  const t = (DASH.tools || []).find(x => x.id === id); if (!t) return;
  const L = (CATALOG.tools || []).filter(x => x.id !== id);
  if (!useDefault) {
    const url = document.getElementById('tUrl').value.trim(), err = document.getElementById('tErr');
    if (url && !linkOk(url)) { err.textContent = 'That address cannot be opened. Use ' + LINK_HELP + '.'; document.getElementById('tUrl').focus(); return; }
    if (url !== t.url) L.push({ id, url });   // the same as the tool list's own: nothing to keep
  }
  const at = x => { const i = (DASH.tools || []).findIndex(t => t.id === x.id); return i < 0 ? 1e6 : i; };   // added tools keep their order, after
  CATALOG.tools = L.sort((a, b) => at(a) - at(b));
  dlgClose(); edKeep();
  toast('Link to ' + t.name + ' changed (not saved yet)');
}
function guessType(u) {
  u = String(u).toLowerCase();
  if (/\.xls[xmb]?(\?|$)|\/:x:\//.test(u)) return 'excel';
  if (/\.ppt[xm]?(\?|$)|\/:p:\//.test(u)) return 'powerpoint';
  if (/\.doc[xm]?(\?|$)|\/:w:\//.test(u)) return 'word';
  if (/\.pdf(\?|$)|\/:b:\//.test(u)) return 'pdf';
  if (/\.(mp4|mov|wmv|m4v)(\?|$)|\/stream\.aspx|\/:v:\//.test(u)) return 'video';
  if (/teams\.microsoft\.(com|us)/.test(u)) return 'teams';
  if (/\.sharepoint\.(com|us)|\.sharepoint-mil\.us/.test(u)) return 'sharepoint';
  return '';
}
function saveLink(key) {
  const g = id => document.getElementById(id).value.trim(), err = document.getElementById('eErr');
  const name = g('eName'), url = g('eUrl');
  if (!name) { err.textContent = 'Give the link a name.'; document.getElementById('eName').focus(); return; }
  if (url && !linkOk(url)) { err.textContent = 'That link cannot be opened. Use ' + LINK_HELP + ' (in Teams: the file’s ⋯ menu › Copy link).'; document.getElementById('eUrl').focus(); return; }
  const others = citems().filter(x => ckey(x) !== key);
  if (others.some(x => x.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'Another link already has that name. Give this one a name of its own.'; document.getElementById('eName').focus(); return; }
  const rec = { name, note: g('eNote'), category: g('eCat'), type: g('eType'), url };
  const date = g('eDate');
  if (date && !dateOk(date)) { err.textContent = 'That is not a date. Pick one from the calendar, or leave it empty.'; document.getElementById('eDate').focus(); return; }
  if (date) rec.date = date;
  if (g('eKw')) rec.keywords = g('eKw');
  const prev = key ? CATALOG.items.find(x => ckey(x) === key) : null;
  if (document.getElementById('eChk').checked && url) rec.checked = today(); else if (prev && prev.checked && prev.url === url) rec.checked = prev.checked;
  if (key) {
    const i = CATALOG.items.findIndex(x => ckey(x) === key);
    // a link keeps its key (pins and recently opened follow it) however it is renamed
    rec.id = CATALOG.items[i].id || key.slice(2);
    CATALOG.items[i] = rec;
  } else {
    rec.id = slugId(name, new Set(CATALOG.items.map(x => ckey(x).slice(2))));
    CATALOG.items.push(rec);
  }
  dlgClose(); edKeep();
  toast(key ? 'Link changed (not saved yet)' : 'Link added (not saved yet)');
}
function delLink(key) {
  const i = CATALOG.items.findIndex(x => ckey(x) === key);
  if (i < 0) return;
  const [gone] = CATALOG.items.splice(i, 1);
  ED.undo = { kind: 'link', rec: gone, at: i, trash: trashPut('link', gone) };
  dlgClose(); edKeep();
  toast('Deleted “' + gone.name + '”');
}

function sectionForm(id) {
  const k = id ? cats().find(x => x.id === id) : null;
  const n = k ? citems().filter(c => c.category === k.id).length : 0;
  dlg('<header><h2 id="sdlgT">' + (k ? 'Change a section' : 'Add a section') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header>'
    + '<div class="eform">' + field('sName', 'Name', '<input id="sName" maxlength="60" value="' + esc(k ? k.name : '') + '" autocomplete="off">')
    + field('sBlurb', 'Description', '<input id="sBlurb" maxlength="160" value="' + esc(k ? k.blurb : '') + '" placeholder="Shown while editing, and when the section is empty (optional)" autocomplete="off">')
    + '<label class="echk"><input type="checkbox" id="sTab"' + (k && k.tab ? ' checked' : '') + '> Show as a tab at the top (like Air Force and Navy), so its links are one click away</label>'
    + '<p class="eerr" id="eErr" role="alert"></p></div>'
    + '<footer>' + (k ? '<button type="button" class="btn danger" data-e="delSection" data-s="' + esc(k.id) + '">Delete section' + (n ? ' and its ' + n + ' link' + (n > 1 ? 's' : '') : '') + '</button>' : '')
    + '<span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveSection" data-s="' + esc(id || '') + '">' + (k ? 'Save changes' : 'Add section') + '</button></footer>', '#sName');
}
function saveSection(id) {
  const name = document.getElementById('sName').value.trim(), blurb = document.getElementById('sBlurb').value.trim(), err = document.getElementById('eErr');
  if (!name) { err.textContent = 'Give the section a name.'; return; }
  if (cats().some(k => k.id !== id && k.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'There is already a section with that name.'; return; }
  const tab = document.getElementById('sTab').checked;
  let k;
  if (id) { k = CATALOG.categories.find(x => x.id === id); k.name = name; k.blurb = blurb; }
  else { k = { id: slugId(name, new Set(cats().map(x => x.id))), name, blurb }; CATALOG.categories.push(k); }
  if (tab) k.tab = true; else { delete k.tab; delete k.tabName; }
  dlgClose(); edKeep();
  toast(id ? 'Section changed (not saved yet)' : 'Section added (not saved yet)');
}
function delSection(id) {
  const k = cats().find(x => x.id === id); if (!k) return;
  const links = citems().filter(c => c.category === id);
  if (links.length && !confirm('Delete the section “' + k.name + '” and its ' + links.length + ' link' + (links.length > 1 ? 's' : '') + '?\n\n' + links.map(c => '• ' + c.name).join('\n') + '\n\nUndo will put them back until you delete something else.')) return;
  const at = CATALOG.categories.indexOf(k);
  CATALOG.categories.splice(at, 1);
  CATALOG.items = CATALOG.items.filter(c => c.category !== id);
  ED.undo = { kind: 'section', rec: k, at, links, trash: trashPut('section', k, { links }) };
  dlgClose(); edKeep();
  toast('Deleted the section “' + k.name + '”');
}
function moveSection(id, d) {
  const a = CATALOG.categories, i = a.findIndex(x => x.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]];
  edKeep();
  (document.querySelector('[data-e="mv"][data-s="' + CSS.escape(id) + '"][data-d="' + d + '"]:not([disabled])') || document.querySelector('[data-e="mv"][data-s="' + CSS.escape(id) + '"]:not([disabled])'))?.focus();
}
function edUndo() {
  const u = ED.undo; if (!u) return;
  if (u.kind === 'link') CATALOG.items.splice(Math.min(u.at, CATALOG.items.length), 0, u.rec);
  else { CATALOG.categories.splice(Math.min(u.at, CATALOG.categories.length), 0, u.rec); CATALOG.items.push(...u.links); }
  CATALOG.trash = (CATALOG.trash || []).filter(x => x.id !== u.trash);
  ED.undo = null; edKeep(); toast('Put back');
}
function edDiscard() {
  if (!confirm('Throw away every change since the last Save, and go back to the links saved in this file?')) return;
  CATALOG = readCatalog(); ED.undo = null; edKeep(); toast('Back to the saved links');
}

// ---- links from another copy: a newer build starts with the starting catalog, and this carries Brad's across
function importPick() { document.getElementById('impFile').click(); }
let IMP = null;   // the catalog read from the file chosen, held while the import box is open
async function importFile(f) {
  if (!f) return;
  if (f.size > 20e6) { alert('Not imported: “' + f.name + '” is too large to be a dashboard.'); return; }
  const t = await f.text();
  const m = /<script id="catData" type="application\/json">([\s\S]*?)<\/script>/.exec(t);
  if (!m) { alert('Not imported: “' + f.name + '” is not a Sustainment Dashboard file with links in it.'); return; }
  let cat;
  try { cat = normCatalog(JSON.parse(m[1])); } catch (e) { alert('Not imported: the links in “' + f.name + '” could not be read (' + e.message + ').'); return; }
  IMP = { cat, name: f.name, team: !t.includes(FA) };
  const M = cat.meta, saved = M.updated ? new Date(M.updated) : null;
  const n = (x, w) => x + ' ' + w + (x === 1 ? '' : 's');
  const sum = c => n(c.items.length, 'link') + ', ' + n(c.categories.length, 'section') + ', ' + n(c.glossary.length, 'glossary term') + ', ' + n(c.notices.length, 'tasker') + ', ' + n((c.posts || []).length, 'announcement') + ', ' + n((c.keydates || []).length, 'key date');
  const merge = importMerge(cat, true);
  dlg('<header><h2 id="sdlgT">' + (IS_MAINT() ? 'Import from your last version' : 'Import from another copy') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + '<table class="imptab"><tr><th>File</th><td>' + esc(f.name) + (IMP.team ? ' <span class="eh">(a team copy)</span>' : '') + '</td></tr>'
    + '<tr><th>Written by</th><td>' + (M.version ? 'Sustainment Dashboard ' + esc(M.version) : 'a version before v1.7') + '</td></tr>'
    + '<tr><th>Saved</th><td>' + (saved ? esc(saved.toLocaleString()) : 'never saved') + '</td></tr>'
    + '<tr><th>Holds</th><td>' + esc(sum(cat)) + (M.contact ? ', contact ' + esc(M.contact) : '') + '</td></tr>'
    + '<tr><th>This page holds</th><td>' + esc(sum(CATALOG)) + '</td></tr></table>'
    + (cat.fixed.length ? '<p class="eh">Read with ' + cat.fixed.length + ' change(s): ' + cat.fixed.slice(0, 6).map(esc).join('; ') + '</p>' : '')
    + '<p class="eh"><b>Replace with these</b> makes this page exactly what that file held (use it when this is a fresh download); links it does not have go to Recently deleted. '
    + '<b>Add the ones I don’t have</b> keeps everything on this page and adds ' + esc(merge) + '. Nothing is written to a file until you Save.</p></div>'
    + '<footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn" data-e="impMerge">Add the ones I don’t have</button>'
    + '<button type="button" class="btn pri" data-e="impReplace">Replace with these</button></footer>', '[data-e="impReplace"]');
}
// adds what this page lacks (matched by name, ignoring case); with dry, only says what it would add
function importMerge(cat, dry) {
  const has = (list, k, v) => list.some(x => String(x[k]).toLowerCase() === String(v).toLowerCase());
  const secs = cat.categories.filter(k => !has(CATALOG.categories, 'name', k.name));
  const links = cat.items.filter(c => !has(CATALOG.items, 'name', c.name));
  const terms = cat.glossary.filter(g => !has(CATALOG.glossary || [], 'term', g.term));
  const news = cat.notices.filter(x => !has(CATALOG.notices || [], 'text', x.text));
  const posts = (cat.posts || []).filter(x => !has(CATALOG.posts || [], 'text', x.text));
  const kds = (cat.keydates || []).filter(x => !(CATALOG.keydates || []).some(k => k.title.toLowerCase() === x.title.toLowerCase() && k.date === x.date));
  const n = (x, w) => x + ' ' + w + (x === 1 ? '' : 's');
  const tset0 = new Set((CATALOG.tools || []).map(x => x.id)), tn = (cat.tools || []).filter(x => !tset0.has(x.id)).length;
  if (dry) return [n(links.length, 'link'), n(secs.length, 'section'), n(terms.length, 'term'), n(news.length, 'tasker'), n(posts.length, 'announcement'), n(kds.length, 'key date'), n(tn, 'tool')].join(', ');
  const ids = new Set(cats().map(k => k.id));
  for (const k of secs) { const nk = { ...k }; if (ids.has(nk.id)) nk.id = slugId(nk.name, ids); ids.add(nk.id); CATALOG.categories.push(nk); }
  // a link keeps its section by the section's NAME, which is what both copies agree on
  const secName = id => (cat.categories.find(k => k.id === id) || {}).name;
  const taken = new Set(CATALOG.items.map(x => ckey(x).slice(2)));
  for (const c of links) {
    const it = { ...c }, sn = secName(c.category), here = sn && CATALOG.categories.find(k => k.name.toLowerCase() === sn.toLowerCase());
    it.category = here ? here.id : c.category;
    if (taken.has(ckey(it).slice(2))) it.id = slugId(it.name, taken);
    taken.add(ckey(it).slice(2)); CATALOG.items.push(it);
  }
  CATALOG.glossary = (CATALOG.glossary || []).concat(terms);
  CATALOG.notices = (CATALOG.notices || []).concat(news);
  CATALOG.posts = (CATALOG.posts || []).concat(posts);
  CATALOG.keydates = (CATALOG.keydates || []).concat(kds);
  if (!CATALOG.meta.contact && cat.meta.contact) CATALOG.meta.contact = cat.meta.contact;
  if (!CATALOG.meta.office && cat.meta.office) CATALOG.meta.office = cat.meta.office;
  // a tool link this copy has not set comes across from the other
  const tset = new Set((CATALOG.tools || []).map(x => x.id)), tnew = (cat.tools || []).filter(x => !tset.has(x.id));
  CATALOG.tools = (CATALOG.tools || []).concat(tnew);
  return links.length + secs.length + terms.length + news.length + posts.length + kds.length + tnew.length;
}
// is the version a file says wrote it (v1.14) older than this one? A file that says none is from before v1.7.
const verBefore = (v, than) => { const a = String(v || 'v0').slice(1).split('.').map(Number), b = than.slice(1).split('.').map(Number); for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0); } return false; };
function importReplace() {
  const c = IMP.cat, keepVer = CATALOG.meta.version, old = v => verBefore(c.meta.version, v);
  // a part the file is too old to have (announcements and key dates came in v1.14, tools added in the page in v1.19) is
  // kept from this page; a newer file's empty list means empty
  const posts = old('v1.14') ? (CATALOG.posts || []) : (c.posts || []), keydates = old('v1.14') ? (CATALOG.keydates || []) : (c.keydates || []);
  const tools = old('v1.19') ? (c.tools || []).concat((CATALOG.tools || []).filter(x => x.name && !(c.tools || []).some(y => y.id === x.id))) : (c.tools || []);
  // EVERYTHING this page has that the imported file does not goes to Recently deleted, so a Replace from the wrong (or an
  // old) file is never a loss: links, sections, terms, taskers (completed ones too), announcements, key dates and tools
  // added in the page. Both files' change logs and deleted lists are kept.
  const by = who() || 'someone', t = new Date().toISOString(), lc = s => String(s || '').toLowerCase();
  const missing = (mine, theirs, k) => { const has = new Set((theirs || []).map(k)); return (mine || []).filter(x => !has.has(k(x))); };
  const gone = [].concat(
    missing(CATALOG.items, c.items, x => lc(x.name)).map(rec => ['link', rec]),
    missing(CATALOG.categories, c.categories, x => lc(x.name)).map(rec => ['section', rec]),
    missing(CATALOG.glossary, c.glossary, x => lc(x.term)).map(rec => ['term', rec]),
    missing(CATALOG.notices, c.notices, x => x.id).filter(x => !(c.notices || []).some(y => lc(y.text) === lc(x.text) && y.date === x.date)).map(rec => ['notice', rec]),
    missing(CATALOG.posts, posts, x => x.id).map(rec => ['post', rec]),
    missing(CATALOG.keydates, keydates, x => x.id).map(rec => ['keydate', rec]),
    missing(addedTools(), tools.filter(x => x.name), x => lc(x.name)).map(rec => ['tool', rec]))
    .map(([kind, rec]) => ({ id: randId(kind + ':'), t, who: by, kind, rec }));
  const ids = new Set(), trash = (CATALOG.trash || []).concat(c.trash || [], gone).filter(x => !ids.has(x.id) && ids.add(x.id));
  CATALOG = { meta: { ...c.meta }, categories: c.categories, items: c.items, notices: c.notices, posts, keydates, glossary: c.glossary, fixed: c.fixed,
    tools, trash, log: mergeLogs(CATALOG.log, c.log) };
  if (gone.length) setTimeout(() => toast(gone.length + ' thing(s) the imported file did not have are in Recently deleted'), 2300);
  // what this page's file says it is stays as it is until it is saved: the version and stamp belong to the file written
  delete CATALOG.meta.updated; delete CATALOG.meta.version; if (keepVer) CATALOG.meta.version = keepVer;
  dlgClose(); ED.undo = null; edKeep();
  toast('Imported ' + c.items.length + ' links from ' + IMP.name + ' (not saved yet: press Save)');
}

// ---- the hooks app.js calls
const MAINT_HOOKS = {
  editing: () => ED.on,
  init() {
    ED.fileSig = sigOf(CATALOG); ED.base = plainCat();
    ED.teamSig = store.get('teamSig', '');
    ED.on = !!store.get('editing', false);
    const d = store.get('draft', null);
    if (d && d.cat && d.base === ED.fileSig) { CATALOG = normCatalog(d.cat); ED.dirty = sigOf(CATALOG) !== ED.fileSig; }
    else if (d && d.cat && d.baseCat && sigOf(normCatalog(d.cat)) !== ED.fileSig) {
      // edits made in this browser to an older copy, and the file has moved on since (someone else saved): the same
      // merge Save does lays them over this file, so neither theirs nor these are lost
      const r = merge3(plainOf(normCatalog(d.baseCat)), plainOf(normCatalog(d.cat)), plainCat());
      CATALOG = { ...r.cat, fixed: [] }; ED.dirty = sigOf(CATALOG) !== ED.fileSig;
      ED.base = plainOf(normCatalog(d.baseCat)); store.set('draft', { base: ED.fileSig, baseCat: ED.base, cat: plainCat(), t: Date.now() });
      setTimeout(() => toast('Your unsaved edits from ' + new Date(d.t || 0).toLocaleString() + ' were laid over this newer copy. Save to keep them.'), 400);
    }
    else if (d && d.cat && sigOf(normCatalog(d.cat)) !== ED.fileSig) {
      // a draft made against a different saved catalog (another copy, or this one before a Save elsewhere)
      if (confirm('This browser holds unsaved catalog edits made to a different copy of the dashboard (' + new Date(d.t || 0).toLocaleString() + ').\n\nOK: show those edits here (Save to keep them).\nCancel: throw them away and show this file’s links.')) {
        CATALOG = normCatalog(d.cat); ED.dirty = true; store.set('draft', { base: ED.fileSig, baseCat: ED.base, cat: plainCat(), t: Date.now() });
      } else try { localStorage.removeItem('sdash.draft'); } catch {}
    } else if (d) try { localStorage.removeItem('sdash.draft'); } catch {}
    document.body.insertAdjacentHTML('beforeend', '<input type="file" id="impFile" accept=".html,.htm" hidden><input type="file" id="theirsFile" accept=".html,.htm" hidden>');
    document.getElementById('theirsFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; pickTheirs(f); });
    document.getElementById('impFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; importFile(f); });
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-e]'); if (!b) return;
      const k = b.dataset.k, sId = b.dataset.s;
      switch (b.dataset.e) {
        case 'toggle': if (!ED.on && !IS_MAINT()) { askWho().then(ok => { if (ok) { ED.on = true; store.set('editing', true); draw(); document.querySelector('[data-e="toggle"]')?.focus(); } }); break; }
          ED.on = !ED.on; store.set('editing', ED.on); if (ED.on && S.tab === 'tools') { S.tab = 'all'; store.set('tab', 'all'); } draw(); document.querySelector('[data-e="toggle"]')?.focus(); break;
        case 'save': edSave(); break;
        case 'saveTeam': edSaveTeam(); break;
        case 'import': importPick(); break;
        case 'impReplace': importReplace(); break;
        case 'impMerge': { const k = importMerge(IMP.cat, false); dlgClose(); ED.undo = null; edKeep(); toast('Added ' + k + ' from ' + IMP.name + ' (not saved yet: press Save)'); break; }
        case 'discard': edDiscard(); break;
        case 'undo': edUndo(); break;
        case 'addLink': linkForm('', sId); break;
        case 'editLink': linkForm(k); break;
        case 'delLink': if (confirm('Delete “' + (citems().find(x => ckey(x) === k) || {}).name + '”?')) delLink(k); break;
        case 'saveLink': saveLink(k); break;
        case 'editTool': toolForm(k); break;
        case 'saveTool': saveTool(k, false); break;
        case 'addTool': addedToolForm(''); break;
        case 'saveAdded': saveAdded(k); break;
        case 'delTool': delTool(k); break;
        case 'toolDefault': saveTool(k, true); break;
        case 'addSection': sectionForm(''); break;
        case 'editSection': sectionForm(sId); break;
        case 'delSection': delSection(sId); break;
        case 'saveSection': saveSection(sId); break;
        case 'mv': moveSection(sId, +b.dataset.d); break;
        case 'close': dlgClose(); break;
        case 'saveGo': saveGo(b.dataset.team === '1'); break;
        case 'pickTheirs': document.getElementById('theirsFile').click(); break;
        case 'whoOk': whoOk(); break;
        case 'whoCancel': whoCancel(); break;
        case 'whoChange': store.set('who', ''); askWho(); break;
        case 'trash': trashList(); break;
        case 'restore': restoreTrash(k); break;
        case 'log': logList(); break;
        case 'paste': pasteForm(); break;
        case 'pasteCheck': pasteCheck(false); break;
        case 'pasteAdd': pasteCheck(true); break;
        case 'export': exportCsv(); break;
        case 'checkList': checkList(); break;
        case 'markChecked': markChecked(k); break;
        case 'office': if (IS_MAINT()) officeForm(); break;
        case 'saveOffice': saveOffice(); break;
        case 'addNews': newsForm(''); break;
        case 'editNews': newsForm(b.dataset.k); break;
        case 'saveNews': saveNews(b.dataset.k); break;
        case 'delNews': delNews(b.dataset.k); break;
        case 'doneNews': doneNews(k); break;
        case 'sideAdd': sideForm(b.dataset.kind, ''); break;
        case 'sideEdit': sideForm(b.dataset.kind, k); break;
        case 'sideSave': sideSave(b.dataset.kind, k); break;
        case 'sideDel': sideDel(b.dataset.kind, k); break;
        case 'allDone': allDone(); break;
        case 'addTerm': termForm(''); break;
        case 'editTerm': termForm(b.dataset.t); break;
        case 'saveTerm': saveTerm(b.dataset.t); break;
        case 'delTerm': delTerm(b.dataset.t); break;
      }
    });
    // Enter in a box saves it
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !e.target.closest('#sdlg .eform') || /^(SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      e.preventDefault(); document.querySelector('#sdlg footer .btn.pri')?.click();
    });
    if (CATALOG.fixed && CATALOG.fixed.length) setTimeout(() => toast('The catalog was read with ' + CATALOG.fixed.length + ' change(s); see the console'), 300), console.warn('catalog:', CATALOG.fixed);
  },
  drawBar() {
    const bar = document.getElementById('maintBar'); if (!bar) return;
    const M = IS_MAINT(), nc = needsCheck().length;
    const save = '<button type="button" class="mb pri" data-e="save"' + (ED.dirty ? '' : ' aria-disabled="true"') + '>Save</button>';
    const tools = '<button type="button" class="mb" data-e="paste">Paste from Excel…</button><button type="button" class="mb" data-e="export">Export to Excel</button>'
      + '<button type="button" class="mb" data-e="checkList">Needs checking' + (nc ? ' <b class="cnt">' + nc + '</b>' : '') + '</button>'
      + '<button type="button" class="mb" data-e="trash">Recently deleted' + ((CATALOG.trash || []).length ? ' <b class="cnt">' + CATALOG.trash.length + '</b>' : '') + '</button>'
      + '<button type="button" class="mb" data-e="log">Change log</button>'
      + (M ? '' : '<button type="button" class="mb" data-e="import">Import from another copy…</button>');   // the maintainer's is in its own bar
    // v1.18 (Brad, 21 Dec 2026): Edit links sits in the top bar, beside Help; the bar below shows only while editing
    const slot = document.getElementById('editSlot');
    if (slot) slot.innerHTML = '<button type="button" class="tpill' + (ED.on ? ' on' : '') + '" data-e="toggle" aria-pressed="' + ED.on + '"'
      + (M ? '' : ' title="Anyone can add, change or delete links. Changes are logged and can be undone."') + '>'
      + (ED.on ? 'Done editing' : M ? '✎ Edit catalog' : '✎ Edit links') + '</button>';
    const status = (ED.dirty ? '<span class="pill warn" role="status">Unsaved changes</span>' : '') + (ED.undo ? '<button type="button" class="mb" data-e="undo">Undo delete</button>' : '');
    if (!M) {
      // everyone's copy: a slim bar that opens editing; while editing (or with unsaved changes), the tools and Save
      bar.hidden = !(ED.on || ED.dirty);
      bar.className = 'maint team on';
      bar.innerHTML = (ED.on && who() ? '<span class="mt">Editing as ' + esc(who()) + ' <button type="button" class="lnk" data-e="whoChange">not you?</button></span>' : ED.on ? '<span class="mt">Anyone can add, change or delete links. Changes are logged and can be undone.</span>' : '')
        + status + '<span class="sp"></span>' + (ED.on ? tools + (ED.dirty ? '<button type="button" class="mb" data-e="discard">Discard changes</button>' : '') : '') + (ED.on || ED.dirty ? save : '');
      return;
    }
    const teamOld = ED.teamSig !== (ED.sig || sigOf(CATALOG));
    const fresh = !CATALOG.meta.updated && !ED.dirty;   // a copy nobody has saved yet: a new version, just downloaded
    bar.innerHTML = (fresh ? '<span class="newver"><b>New copy (' + esc(VERSION) + ').</b> Bring your links across from your last version first: '
        + '<button type="button" class="mb pri" data-e="import">Import from last version…</button></span><span class="brk"></span>' : '')
      + '<span class="mt">Maintainer copy: keep this file to yourself.' + (CATALOG.meta.contact || fresh ? '' : ' <button type="button" class="lnk" data-e="office">Add your contact email</button> so people can report broken links.') + '</span>'
      + (ED.dirty ? '' : fresh ? '' : '<span class="pill" role="status">Saved</span>') + status
      + '<span class="sp"></span>'
      + (ED.on ? tools + '<button type="button" class="mb" data-e="office">Office settings…</button>' + (ED.dirty ? '<button type="button" class="mb" data-e="discard">Discard changes</button>' : '') : '')
      + (fresh ? '' : '<button type="button" class="mb" data-e="import">Import from last version…</button>')
      + save
      + '<button type="button" class="mb" data-e="saveTeam" title="Write sustainment-dashboard.html, the copy for Teams, with the team’s own changes kept">Save team copy…' + (teamOld ? ' <span class="dot-warn" aria-label="(out of date)">●</span>' : '') + '</button>';
  },
  rowActs(c, k) {
    if (!ED.on) return '';
    return '<button type="button" class="lic ed" data-e="editLink" data-k="' + esc(k) + '" title="Change" aria-label="Change ' + esc(c.name) + '">' + UI.edit + '</button>'
      + '<button type="button" class="lic ed danger" data-e="delLink" data-k="' + esc(k) + '" title="Delete" aria-label="Delete ' + esc(c.name) + '">' + UI.trash + '</button>';
  },
  toolsAdd: () => ED.on ? ' <span class="nacts"><button type="button" class="btn sm" data-e="addTool">+ Tool</button></span>' : '',
  toolActs(t) {
    if (!ED.on) return '';
    return '<button type="button" class="lic ed ttedit" data-e="editTool" data-k="' + esc(t.id) + '" title="' + (t.added ? 'Change' : 'Change the link') + '" aria-label="' + (t.added ? 'Change ' : 'Change the link to ') + esc(t.name) + '">' + UI.edit + '</button>';
  },
  sectionActs(g) {
    if (!ED.on) return '';
    const i = cats().findIndex(k => k.id === g.id);
    return '<span class="shacts"><button type="button" class="shb wide" data-e="addLink" data-s="' + esc(g.id) + '">+ Link</button>'
      + '<button type="button" class="shb" data-e="editSection" data-s="' + esc(g.id) + '" title="Change section" aria-label="Change the section ' + esc(g.name) + '">' + UI.edit + '</button>'
      + '<button type="button" class="shb" data-e="mv" data-s="' + esc(g.id) + '" data-d="-1" title="Move earlier" aria-label="Move ' + esc(g.name) + ' earlier"' + (i > 0 ? '' : ' disabled') + '>◀</button>'
      + '<button type="button" class="shb" data-e="mv" data-s="' + esc(g.id) + '" data-d="1" title="Move later" aria-label="Move ' + esc(g.name) + ' later"' + (i < cats().length - 1 ? '' : ' disabled') + '>▶</button></span>';
  },
  catalogFoot: () => '<div class="addsec"><button type="button" class="btn" data-e="addSection">+ Add a section</button></div>',
  newsActs: () => ED.on ? ' <span class="nacts">' + '<button type="button" class="btn sm" data-e="addNews">+ Tasker</button></span>' : '',
  listAdd: kind => ED.on ? ' <span class="nacts"><button type="button" class="btn sm" data-e="sideAdd" data-kind="' + kind + '">+ ' + SIDE[kind].add + '</button></span>' : '',
  listActs: (kind, n) => ED.on ? '<span class="tacts"><button type="button" class="lic ed" data-e="sideEdit" data-kind="' + kind + '" data-k="' + esc(n.id) + '" title="Change" aria-label="Change ' + esc(SIDE[kind].name(n)) + '">' + UI.edit + '</button>'
    + '<button type="button" class="lic ed danger" data-e="sideDel" data-kind="' + kind + '" data-k="' + esc(n.id) + '" title="Delete" aria-label="Delete ' + esc(SIDE[kind].name(n)) + '">' + UI.trash + '</button></span>' : '',
  taskActs: n => ED.on ? '<span class="tacts"><button type="button" class="lic ed" data-e="editNews" data-k="' + esc(n.id) + '" title="Change" aria-label="Change ' + esc(n.text) + '">' + UI.edit + '</button>'
    + '<button type="button" class="lic ed danger" data-e="delNews" data-k="' + esc(n.id) + '" title="Delete" aria-label="Delete ' + esc(n.text) + '">' + UI.trash + '</button></span>' : '',
  glossFoot: () => ED.on ? '<div class="addsec top"><button type="button" class="btn" data-e="addTerm">+ Add a term</button></div>' : '',
  termActs: g => ED.on ? ' <button type="button" class="lic ed" data-e="editTerm" data-t="' + esc(g.term) + '" aria-label="Change ' + esc(g.term) + '">' + UI.edit + '</button><button type="button" class="lic ed danger" data-e="delTerm" data-t="' + esc(g.term) + '" aria-label="Delete ' + esc(g.term) + '">' + UI.trash + '</button>' : '',
  footNote: () => IS_MAINT() ? ' Tools built here are listed in src/tools.js; their links, tools added with + Tool and the catalog are edited here, with Edit catalog.' : '',
};


// ===================================================================================================================
// THE OFFICE TOOLS: settings, links that need checking, Excel in and out, the action tracker, the glossary

// ---- office settings: who broken-link reports and suggestions go to
function officeForm() {
  dlg('<header><h2 id="sdlgT">Office settings</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + field('oMail', 'Contact email', '<input id="oMail" type="email" maxlength="120" value="' + esc(CATALOG.meta.contact || '') + '" placeholder="the address reports and suggestions go to" autocomplete="off">',
      'Shown to the team: the ⚑ on every link and Suggest a link open an email to this address. A shared office mailbox outlasts any one person.')
    + field('oName', 'Office name', '<input id="oName" maxlength="80" value="' + esc(CATALOG.meta.office || '') + '" placeholder="optional" autocomplete="off">')
    + '<p class="eerr" id="eErr" role="alert"></p></div><footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button><button type="button" class="btn pri" data-e="saveOffice">Save settings</button></footer>', '#oMail');
}
function saveOffice() {
  const m = document.getElementById('oMail').value.trim(), o = document.getElementById('oName').value.trim();
  if (m && !emailOk(m)) { document.getElementById('eErr').textContent = 'That is not an email address.'; return; }
  if (m) CATALOG.meta.contact = m; else delete CATALOG.meta.contact;
  if (o) CATALOG.meta.office = o; else delete CATALOG.meta.office;
  dlgClose(); edKeep(); toast('Settings changed (not saved yet)');
}

// ---- links nobody has checked lately (half a year), and links still waiting for an address
const CHECK_DAYS = 180;
function needsCheck() {
  const cut = (() => { const d = new Date(); d.setDate(d.getDate() - CHECK_DAYS); return d.toISOString().slice(0, 10); })();
  return citems().filter(c => linkOk(c.url) && (!c.checked || c.checked < cut)).sort((a, b) => String(a.checked || '').localeCompare(String(b.checked || '')));
}
function checkList() {
  const due = needsCheck(), none = citems().filter(c => !linkOk(c.url));
  const row = c => '<li class="lrow">' + typeTile(c) + '<span class="lmain">' + (hrefOf(c) ? aOpen(c, ckey(c), 'cname', esc(c.name)) : '<span class="cname">' + esc(c.name) + '</span>')
    + '<small>' + esc((catOf(c) || {}).name || 'Other') + ' · ' + (c.checked ? 'last checked ' + esc(dateTxt(c.checked)) : 'never checked') + '</small></span>'
    + (linkOk(c.url) ? '<button type="button" class="btn sm" data-e="markChecked" data-k="' + esc(ckey(c)) + '">It works</button>' : '<button type="button" class="btn sm" data-e="editLink" data-k="' + esc(ckey(c)) + '">Add its link</button>') + '</li>';
  dlg('<header><h2 id="sdlgT">Links that need checking</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + '<p class="eh">Open each one; if it still goes to the right place, press It works. Links not checked in ' + CHECK_DAYS + ' days are listed, oldest first.</p>'
    + (due.length ? '<ul class="llist boxed">' + due.map(row).join('') + '</ul>' : '<p class="sempty">Every link has been checked in the last ' + CHECK_DAYS + ' days.</p>')
    + (none.length ? '<h3 class="eh3">No link yet (' + none.length + ')</h3><ul class="llist boxed">' + none.map(row).join('') + '</ul>' : '')
    + '</div><footer><span class="sp"></span><button type="button" class="btn pri" data-e="close">Done</button></footer>', 'button');
}
function markChecked(k) {
  const c = CATALOG.items.find(x => ckey(x) === k); if (!c) return;
  c.checked = today(); edKeep(); checkList(); toast('“' + c.name + '” checked');
}

// ---- Excel out: every link as a spreadsheet (CSV, which Excel opens), for a review, a backup or a hand-over
const csvCell = v => {
  let t = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;   // a cell Excel would run as a formula is written as text
  return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
};
const CSV_COLS = ['Name', 'Link', 'Section', 'Type', 'Note', 'Date', 'Keywords', 'Last checked'];
function exportCsv() {
  const rows = [CSV_COLS].concat(citems().sort((a, b) => cats().findIndex(k => k.id === a.category) - cats().findIndex(k => k.id === b.category) || linkOrder(a, b))
    .map(c => [c.name, c.url, (catOf(c) || {}).name || 'Other', (TYPES[c.type] || TYPES.web).label, c.note, c.date || '', c.keywords || '', c.checked || '']));
  const csv = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  download('sustainment-dashboard-links-' + today() + '.csv', csv, 'text/csv');
  toast('Exported ' + (rows.length - 1) + ' links');
}

// ---- Excel in: rows pasted from a spreadsheet. Checked first, then added in one go; a name already in the catalog is
// that link, changed; a section that does not exist yet is made.
function pasteForm() {
  dlg('<header><h2 id="sdlgT">Paste links from Excel</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + '<p class="eh">In Excel, select the rows (with their heading row) and copy; paste them below. Columns, by heading: <b>Name</b> and <b>Link</b>, and any of Section, Type, Note, Date, Keywords. '
    + 'Without headings the columns are read in that order. A name already in the catalog updates that link; a new section is made for you. Type left empty is worked out from the link.</p>'
    + '<textarea id="pIn" rows="9" spellcheck="false" placeholder="Name&#9;Link&#9;Section&#9;Type&#9;Note"></textarea>'
    + '<div id="pOut" role="status"></div></div>'
    + '<footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button><button type="button" class="btn" data-e="pasteCheck">Check</button>'
    + '<button type="button" class="btn pri" data-e="pasteAdd" disabled>Add them</button></footer>', '#pIn');
  document.getElementById('pIn').addEventListener('input', () => { document.querySelector('[data-e="pasteAdd"]').disabled = true; document.getElementById('pOut').innerHTML = ''; });
}
function splitRows(t) {   // tab-separated (what Excel copies) or comma-separated, with quoted cells
  const sep = t.includes('\t') ? '\t' : ',', rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}
function pasteDate(v) {
  if (!v) return '';
  if (dateOk(v)) return v;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(v);   // 11/22/2026, as Excel shows a date in the US
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3], d = y + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0'); if (dateOk(d)) return d; }
  return null;
}
function pasteCheck(apply) {
  const out = document.getElementById('pOut'), rows = splitRows(document.getElementById('pIn').value);
  if (!rows.length) { out.innerHTML = '<p class="eerr">Nothing to read: paste the rows first.</p>'; return; }
  const H = { name: /^(name|title)$/, url: /^(link|url|address|web address)$/, section: /^(section|category|group)$/, type: /^(type|kind)$/, note: /^(note|notes|description|topic)$/, date: /^(date|when)$/, keywords: /^(keywords?|tags?)$/ };
  const first = rows[0].map(c => c.toLowerCase()), col = {};
  const hasHead = first.some(c => H.name.test(c)) && first.some(c => H.url.test(c));
  if (hasHead) first.forEach((c, i) => { for (const k in H) if (H[k].test(c) && !(k in col)) col[k] = i; });
  else ['name', 'url', 'section', 'type', 'note', 'date', 'keywords'].forEach((k, i) => { col[k] = i; });
  const body = hasHead ? rows.slice(1) : rows, errs = [], adds = [], upd = [], newSecs = new Map();
  const typeOf = v => { const l = v.toLowerCase(); return Object.keys(TYPES).find(k => k === l || TYPES[k].label.toLowerCase() === l) || (l === 'website' || l === 'site' ? 'web' : l === 'video' ? 'video' : ''); };
  body.forEach((r, i) => {
    const n = (hasHead ? i + 2 : i + 1), get = k => (col[k] === undefined ? '' : (r[col[k]] || ''));
    const name = get('name'), url = get('url'), secName = get('section'), tv = get('type'), date = pasteDate(get('date'));
    if (!name) { errs.push('row ' + n + ': no name'); return; }
    if (url && !linkOk(url)) { errs.push('row ' + n + ' (' + name + '): the link cannot be opened (use ' + LINK_HELP + ')'); return; }
    if (date === null) { errs.push('row ' + n + ' (' + name + '): “' + get('date') + '” is not a date'); return; }
    let type = tv ? typeOf(tv) : (guessType(url) || 'web');
    if (!type) { errs.push('row ' + n + ' (' + name + '): type “' + tv + '” is not one of ' + Object.values(TYPES).map(t => t.label).join(', ')); return; }
    let sec = secName ? cats().find(k => k.name.toLowerCase() === secName.toLowerCase() || k.id === secName.toLowerCase()) : null;
    if (secName && !sec) { const key = secName.toLowerCase(); if (!newSecs.has(key)) newSecs.set(key, secName); }
    const rec = { name, url, note: get('note'), type, secName, date: date || '', keywords: get('keywords') };
    (citems().some(c => c.name.toLowerCase() === name.toLowerCase()) ? upd : adds).push(rec);
  });
  const sum = '<p><b>' + adds.length + '</b> new link' + (adds.length === 1 ? '' : 's') + ', <b>' + upd.length + '</b> to update'
    + (newSecs.size ? ', new section' + (newSecs.size > 1 ? 's' : '') + ': ' + [...newSecs.values()].map(esc).join(', ') : '') + '.</p>'
    + (errs.length ? '<p class="eerr">' + errs.length + ' row' + (errs.length > 1 ? 's' : '') + ' left out:</p><ul class="perr">' + errs.slice(0, 12).map(e => '<li>' + esc(e) + '</li>').join('') + (errs.length > 12 ? '<li>…and ' + (errs.length - 12) + ' more</li>' : '') + '</ul>' : '');
  if (!apply) { out.innerHTML = sum; document.querySelector('[data-e="pasteAdd"]').disabled = !(adds.length + upd.length); return; }
  for (const [key, nm] of newSecs) CATALOG.categories.push({ id: slugId(nm, new Set(cats().map(k => k.id))), name: nm, blurb: '' });
  const secId = nm => nm ? (cats().find(k => k.name.toLowerCase() === nm.toLowerCase() || k.id === nm.toLowerCase()) || {}).id : ((cats()[0] || {}).id || '');
  const taken = new Set(CATALOG.items.map(x => ckey(x).slice(2)));
  for (const r of adds.concat(upd)) {
    const ex = CATALOG.items.find(c => c.name.toLowerCase() === r.name.toLowerCase());
    const it = ex || { name: r.name, id: slugId(r.name, taken), note: '', url: '', type: r.type, category: secId(r.secName) };
    if (!ex) { taken.add(it.id); CATALOG.items.push(it); }
    if (r.url) { if (r.url !== it.url) delete it.checked; it.url = r.url; }
    if (r.note) it.note = r.note;
    if (r.secName || !ex) it.category = secId(r.secName);
    if (r.type) it.type = r.type;
    if (r.date) it.date = r.date;
    if (r.keywords) it.keywords = r.keywords;
  }
  dlgClose(); edKeep();
  toast('Added ' + adds.length + ', updated ' + upd.length + ' (not saved yet)');
}

// ---- announcements and key dates (v1.14): the two cards beside the action tracker, edited the same way
const SIDE = {
  post:    { list: 'posts',    noun: 'announcement', add: 'Announcement', name: n => n.text,  text: 'text',  label: 'Announcement', dateLabel: 'Posted', dateHint: 'Newest shows first.', link: true },
  keydate: { list: 'keydates', noun: 'key date',     add: 'Key date',     name: n => n.title, text: 'title', label: 'What',         dateLabel: 'Date',   dateHint: 'Shown from today on, soonest first; it drops off after the day.' },
};
function sideForm(kind, k) {
  const D = SIDE[kind], L = CATALOG[D.list] || [], i = k ? L.findIndex(x => x.id === k) : -1, n = i >= 0 ? L[i] : { date: kind === 'post' ? today() : '' };
  dlg('<header><h2 id="sdlgT">' + (i >= 0 ? 'Change ' : 'Add ') + (kind === 'post' ? 'an ' : 'a ') + D.noun + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + field('sText', D.label, '<input id="sText" type="text" maxlength="' + (kind === 'post' ? 300 : 200) + '" value="' + esc(n[D.text] || '') + '" autocomplete="off" placeholder="' + (kind === 'post' ? 'Year-end closeout guidance is out' : 'End of Q2 (FY27)') + '">')
    + field('sDate', D.dateLabel, '<input id="sDate" type="date" value="' + esc(n.date || '') + '">', D.dateHint)
    + (D.link ? field('sUrl', 'Link', '<input id="sUrl" type="text" inputmode="url" spellcheck="false" maxlength="2000" placeholder="https://… (optional)" value="' + esc(n.url || '') + '" autocomplete="off">') : '')
    + '<p class="eerr" id="eErr" role="alert"></p></div><footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="sideSave" data-kind="' + kind + '" data-k="' + esc(i >= 0 ? k : '') + '">' + (i >= 0 ? 'Save changes' : 'Add ' + D.noun) + '</button></footer>', '#sText');
}
function sideSave(kind, k) {
  const D = SIDE[kind], v = id => (document.getElementById(id) || { value: '' }).value.trim(), err = document.getElementById('eErr');
  const L = CATALOG[D.list] = CATALOG[D.list] || [], i = k ? L.findIndex(x => x.id === k) : -1;
  const n = { [D.text]: v('sText'), date: v('sDate') };
  if (!n[D.text]) { err.textContent = kind === 'post' ? 'Write the announcement.' : 'Say what the date is.'; return; }
  if (!dateOk(n.date)) { err.textContent = 'Pick the date from the calendar.'; return; }
  if (D.link && v('sUrl')) { if (!linkOk(v('sUrl'))) { err.textContent = 'That link cannot be opened. Use ' + LINK_HELP + '.'; return; } n.url = v('sUrl'); }
  n.id = i >= 0 ? L[i].id : randId(kind[0]);
  if (i >= 0) L[i] = n; else L.push(n);
  dlgClose(); edKeep(); toast(D.add + ' ' + (i >= 0 ? 'changed' : 'added') + ' (not saved yet)');
}
function sideDel(kind, k) {
  const D = SIDE[kind], L = CATALOG[D.list] || [], i = L.findIndex(x => x.id === k), n = L[i];
  if (!n || !confirm('Delete the ' + D.noun + ' “' + D.name(n).slice(0, 80) + '”? It goes to Recently deleted.')) return;
  trashPut(kind, n); L.splice(i, 1); edKeep();
}

// ---- the action tracker: a tasker is a title and a due date, nothing else (Brad, 21 Dec 2026). It is stored as the
// announcements were (`notices`: text, date, id), so the merge, Recently deleted and Import carry it unchanged; the
// list sorts itself by due date (`taskers()` in app.js), so a tasker added late lands in its place.
const noticeById = k => (CATALOG.notices || []).findIndex(n => n.id === k);
function newsForm(k) {
  const i = k ? noticeById(k) : -1, n = i >= 0 ? CATALOG.notices[i] : { text: '', date: '' };
  dlg('<header><h2 id="sdlgT">' + (i >= 0 ? 'Change a tasker' : 'Add a tasker') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + field('nText', 'Title', '<input id="nText" type="text" maxlength="300" value="' + esc(n.text) + '" autocomplete="off" placeholder="Sustainment Summit slide updates">')
    + field('nDate', 'Due date', '<input id="nDate" type="date" value="' + esc(n.date) + '">', 'The list sorts itself by this date.')
    + '<p class="eerr" id="eErr" role="alert"></p></div><footer>' + '<span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveNews" data-k="' + esc(i >= 0 ? k : '') + '">' + (i >= 0 ? 'Save changes' : 'Add tasker') + '</button></footer>', '#nText');
}
function saveNews(k) {
  const v = id => document.getElementById(id).value.trim(), err = document.getElementById('eErr');
  const i = k ? noticeById(k) : -1;
  const n = i >= 0 ? { ...CATALOG.notices[i], text: v('nText'), date: v('nDate') } : { text: v('nText'), date: v('nDate') };
  if (!n.text) { err.textContent = 'Give the tasker a title.'; return; }
  if (!dateOk(n.date)) { err.textContent = 'Pick the due date from the calendar.'; return; }
  delete n.until;   // an end date from an announcement would hide nothing now; a tasker shows until it is deleted
  CATALOG.notices = CATALOG.notices || [];
  if (i < 0) n.id = randId('n');
  if (i >= 0) CATALOG.notices[i] = n; else CATALOG.notices.push(n);
  CATALOG.notices.sort((a, b) => a.date.localeCompare(b.date));
  dlgClose(); edKeep(); toast('Tasker ' + (i >= 0 ? 'changed' : 'added') + ' (not saved yet)');
}
// the done box works without Edit links, as a tick should; it is a change like any other, so it asks the name once
// (for the change log), marks the page unsaved and is kept by Save
function doneNews(k) {
  const apply = () => {
    const i = noticeById(k); if (i < 0) { draw(); return; }
    const n = { ...CATALOG.notices[i] };
    if (n.done) { delete n.done; delete n.doneT; delete n.doneBy; }
    else { n.done = today(); n.doneT = new Date().toISOString(); if (who()) n.doneBy = who(); }
    CATALOG.notices[i] = n; edKeep();
    toast((n.done ? 'Completed' : 'Reopened') + ' — Save to keep it');
    if (document.getElementById('sdlg')?.open && document.getElementById('doneQ')) allDone(document.getElementById('doneQ').value);
    else document.querySelector('[data-e="doneNews"][data-k="' + CSS.escape(k) + '"]')?.focus();
  };
  if (!IS_MAINT() && !who()) { askWho().then(ok => ok ? apply() : draw()); return; }
  apply();
}
// every tasker ever completed, the most recent first; a filter for a long history, and untick to reopen one
function allDone(q) {
  const D = completed();
  dlg('<header><h2 id="sdlgT">All completed taskers</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + (D.length ? field('doneQ', 'Find', '<input id="doneQ" type="search" autocomplete="off" placeholder="Type to filter" value="' + esc(q || '') + '">') + '<p class="eh" id="doneN" role="status"></p><p class="eh">The green date is the day it was completed.</p>'
      + '<ul class="llist boxed donelist">' + D.map(n => doneRow(n, 'task done') + '</li>').join('') + '</ul>'
      : '<p class="sempty">Nothing completed yet.</p>')
    + '</div><footer><span class="sp"></span><button type="button" class="btn pri" data-e="close">Done</button></footer>', q ? '#doneQ' : 'button');
  const inp = document.getElementById('doneQ'); if (!inp) return;
  const run = () => { const w = inp.value.trim().toLowerCase(); let n = 0;
    document.querySelectorAll('.donelist li').forEach(li => { const on = !w || li.textContent.toLowerCase().includes(w); li.hidden = !on; n += on; });
    document.getElementById('doneN').textContent = n + ' of ' + D.length + ' completed'; };
  inp.addEventListener('input', run); run();
}
function delNews(k) {
  const i = noticeById(k), n = CATALOG.notices[i]; if (!n || !confirm('Delete the tasker “' + n.text.slice(0, 80) + '”? It goes to Recently deleted.')) return;
  trashPut('notice', n); CATALOG.notices.splice(i, 1); edKeep();
}

// ---- the glossary
function termForm(term) {
  const g = term ? glossary().find(x => x.term === term) : { term: '', meaning: '', url: '' };
  dlg('<header><h2 id="sdlgT">' + (term ? 'Change a term' : 'Add a term') + '</h2><button type="button" class="x" data-e="close" aria-label="Close">×</button></header><div class="eform">'
    + field('gTerm', 'Term', '<input id="gTerm" maxlength="60" value="' + esc(g.term) + '" placeholder="UFR" autocomplete="off">')
    + field('gMean', 'What it means', '<textarea id="gMean" rows="4" maxlength="600" placeholder="Unfunded Requirement: …">' + esc(g.meaning) + '</textarea>')
    + field('gUrl', 'Read more', '<input id="gUrl" type="text" inputmode="url" spellcheck="false" maxlength="2000" placeholder="https://… (optional)" value="' + esc(g.url || '') + '" autocomplete="off">')
    + '<p class="eerr" id="eErr" role="alert"></p></div><footer><span class="sp"></span><button type="button" class="btn" data-e="close">Cancel</button>'
    + '<button type="button" class="btn pri" data-e="saveTerm" data-t="' + esc(term) + '">' + (term ? 'Save changes' : 'Add term') + '</button></footer>', '#gTerm');
}
function saveTerm(old) {
  const v = id => document.getElementById(id).value.trim(), err = document.getElementById('eErr');
  const e = { term: v('gTerm'), meaning: v('gMean') };
  if (!e.term || !e.meaning) { err.textContent = 'Give the term and what it means.'; return; }
  if (glossary().some(x => x.term !== old && x.term.toLowerCase() === e.term.toLowerCase())) { err.textContent = 'That term is already in the glossary.'; return; }
  if (v('gUrl')) { if (!linkOk(v('gUrl'))) { err.textContent = 'That link cannot be opened. Use ' + LINK_HELP + '.'; return; } e.url = v('gUrl'); }
  CATALOG.glossary = CATALOG.glossary || [];
  const i = CATALOG.glossary.findIndex(x => x.term === old);
  if (old && i >= 0) CATALOG.glossary[i] = e; else CATALOG.glossary.push(e);
  dlgClose(); edKeep(); toast('Term ' + (old ? 'changed' : 'added') + ' (not saved yet)');
}
function delTerm(term) {
  const i = CATALOG.glossary.findIndex(x => x.term === term);
  if (i < 0 || !confirm('Delete “' + term + '” from the glossary?')) return;
  trashPut('term', CATALOG.glossary[i]); CATALOG.glossary.splice(i, 1); edKeep(); toast('Deleted “' + term + '”');
}
