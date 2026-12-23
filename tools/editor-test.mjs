#!/usr/bin/env node
// npm run test: the page driven in Chromium, end to end. The catalog editor (add, change, delete, undo, sections, a
// section as a tab), a reload before saving, Save and Save team copy (as downloads), the saved team copy opened fresh
// (its links, its tabs, search, pins, no editor), markup in a name drawn as text, and Import links from a copy.
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const D = mkdtempSync(join(tmpdir(), 'sdash-test-')) + '/';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
let failed = 0;
copyFileSync(ROOT + 'maintainer/sustainment-dashboard-maintainer.html', D + 'm.html');
const b0 = await chromium.launch();
// every context starts with a name on file, as for someone who has edited before (the name prompt is tested on its own)
// The name is seeded from the page once it has loaded, never from an init script: in Chromium a file:// page that
// touches storage while it is still being created can be given a storage area of its own, and a reload then lands in
// another (the page's draft, pins and all vanished; ORBIT's pmo-save check met the same thing). seeded() wraps goto.
const seedWho = (pg, name) => pg.evaluate(n => { try { if (!localStorage.getItem('sdash.who')) localStorage.setItem('sdash.who', JSON.stringify(n)); } catch {} }, name);
const seeded = (pg, name) => { const go = pg.goto.bind(pg); pg.goto = async (...a) => { const r = await go(...a); if (name) await seedWho(pg, name); return r; }; return pg; };
const b = { newContext: async (o) => { const c = await b0.newContext(o); const np = c.newPage.bind(c); c.newPage = async () => seeded(await np(), 'Test Person'); return c; }, close: () => b0.close() }; const ctx = await b.newContext({ acceptDownloads: true }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
const ok = (c, m) => { if (!c) failed++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// no file-writing API, so Save falls back to a download we can read
await p.addInitScript(() => { delete window.showSaveFilePicker; });
await p.goto('file://' + D + 'm.html');
const rows = () => p.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
await p.click('[data-e="toggle"]');
ok(await p.$('[data-e="addSection"]'), 'Edit catalog shows Add a section');
ok((await p.$$eval('#main .scard h3', a => a.map(x => x.textContent))).includes('Air Force employees'), 'empty Air Force section shows while editing');
// add a link to Air Force employees, Excel guessed from the address
await p.click('[data-e="addLink"][data-s="af"]');
await p.fill('#eName', 'myPay'); await p.fill('#eUrl', 'https://mypay.dfas.mil/'); await p.fill('#eNote', 'Leave and earnings statements');
await p.click('[data-e="saveLink"]');
ok((await rows()).includes('myPay'), 'link added');
await p.click('[data-e="addLink"][data-s="trackers"]');
await p.fill('#eName', 'Tracker X'); await p.fill('#eUrl', 'https://x.sharepoint.com/:x:/r/sites/a/T.xlsx');
ok(await p.$eval('#eType', e => e.value) === 'excel', 'type guessed as Excel from the pasted link');
await p.click('[data-e="saveLink"]');
// refusals
await p.click('[data-e="addLink"][data-s="trackers"]'); await p.fill('#eName', 'Bad'); await p.fill('#eUrl', 'javascript:alert(1)'); await p.click('[data-e="saveLink"]');
ok(/https/.test(await p.$eval('#eErr', e => e.textContent)), 'a non-https link is refused');
await p.fill('#eName', 'mypay'); await p.fill('#eUrl', ''); await p.click('[data-e="saveLink"]');
ok(/already has that name/.test(await p.$eval('#eErr', e => e.textContent)), 'a repeated name is refused');
await p.click('#sdlg [data-e="close"] >> nth=0');
// pin, then rename: the pin follows
await p.click('[data-pin="c:mypay"]');
await p.click('[data-e="editLink"][data-k="c:mypay"]'); await p.fill('#eName', 'myPay (DFAS)'); await p.click('[data-e="saveLink"]');
ok((await p.$$eval('[aria-pressed=true][data-pin]', a => a.map(x => x.dataset.pin))).includes('c:mypay'), 'renamed link keeps its pin');
// delete and undo
await p.click('[data-e="delLink"][data-k="c:funds-control-tracker"]');
ok(!(await rows()).includes('Funds Control Tracker'), 'link deleted');
await p.click('[data-e="undo"]');
ok((await rows()).includes('Funds Control Tracker'), 'undo puts it back');
// sections: add, rename, move, delete with its links
await p.click('[data-e="addSection"]'); await p.fill('#sName', 'Travel'); await p.check('#sTab'); await p.click('[data-e="saveSection"]');
ok(!!(await p.$('.tabs [data-tab="s:travel"]')), 'a section marked as a tab gets a tab');
ok((await p.$$eval('#main .scard h3', a => a.map(x => x.textContent))).includes('Travel'), 'section added');
await p.click('[data-e="addLink"][data-s="travel"]'); await p.fill('#eName', 'DTS'); await p.fill('#eUrl', 'https://dtsproweb.defensetravel.osd.mil/'); await p.click('[data-e="saveLink"]');
await p.click('[data-e="mv"][data-s="travel"][data-d="-1"]');
const order = await p.$$eval('#main .scard h3', a => a.map(x => x.textContent));
ok(order.indexOf('Travel') < order.indexOf('Sites & dashboards'), 'section moved up');
// reload before saving: nothing is lost. (settle() is only a margin: the vanishing drafts this once chased were the
// storage islands seedWho explains, not timing.)
const settle = pg => pg.waitForTimeout(400);
await settle(p); await p.reload();
const kept = (await rows()).includes('myPay (DFAS)') && (await rows()).includes('DTS');
ok(kept, 'unsaved edits survive a reload');
ok(/Unsaved/.test(await p.$eval('#maintBar', e => e.textContent)), 'bar says unsaved');
// Save (download fallback) and Save team copy
const [dm] = await Promise.all([p.waitForEvent('download'), p.click('[data-e="save"]')]);
await dm.saveAs(D + 'm2.html');
ok(/Saved/.test(await p.$eval('#maintBar', e => e.textContent)) && !/Unsaved/.test(await p.$eval('#maintBar', e => e.textContent)), 'bar says saved after Save');
ok(/downloaded|Saved to/.test(await p.$eval('header.top #sysMsg', e => e.hidden ? '' : e.textContent)), 'what Save did is said in the top bar');
const [dt] = await Promise.all([p.waitForEvent('download'), p.click('[data-e="saveTeam"]').then(() => p.click('[data-e="saveGo"]'))]);
await dt.saveAs(D + 't2.html');
const t2 = readFileSync(D + 't2.html', 'utf8'), m2 = readFileSync(D + 'm2.html', 'utf8');
{ const why = [/github/i.test(t2) && 'GitHub: …' + (t2.match(/.{50}github.{30}/i) || [''])[0], t2.includes('MAINT>') && 'a fence', /function openSettings/.test(t2) && 'the Settings panel'].filter(Boolean);
  ok(!why.length, 'saved team copy has no GitHub, no fence, no Settings panel' + (why.length ? ' (has ' + why.join('; ') + ')' : '')); }
ok(t2.includes('myPay (DFAS)') && m2.includes('myPay (DFAS)'), 'both saved files carry the new links');
// open the saved files fresh (new browser storage) and look
const ctx2 = await b.newContext(); const q = await ctx2.newPage(); q.on('pageerror', e => errs.push('saved: ' + e.message));
await q.goto('file://' + D + 't2.html');
const tr = await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
ok(tr.includes('DTS') && tr.includes('myPay (DFAS)'), 'saved team copy shows the new links');
ok(!(await q.$('#gear')) && !(await q.$('[data-e="saveTeam"]')) && !(await q.$('[data-e="import"]')) && !!(await q.$('[data-e="toggle"]')), 'saved team copy: Edit links for everyone, but no Settings, Save team copy or Import');
await q.click('.tabs [data-tab="s:af"]');
ok(JSON.stringify(await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))) === JSON.stringify(['myPay (DFAS)']), 'Air Force tab shows only Air Force links');
await q.click('.tabs [data-tab="files"]');
const fl = await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
ok(fl.includes('Tracker X') && !fl.includes('DTS'), 'Files tab shows files, not websites');
await q.click('.tabs [data-tab="web"]');
ok((await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('DTS'), 'Websites tab shows websites');
await q.click('.tabs [data-tab="all"]'); await q.fill('#q', 'pay'); await q.press('#q', 'Enter');
ok((await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).some(t => /myPay/.test(t)), 'search finds a link from Everything');
await q.fill('#q', ''); await q.dispatchEvent('#q', 'input');
ok(!!(await q.$('.tabs [data-tab="tools"]')) && (await q.$$eval('#main .trow .ttile b', a => a.map(e => e.textContent.trim()))).join('|').match(/^APEX.*\|CCaR/) && !(await q.$('#main .feature')), 'two tools from the start: APEX and CCaR are slim tiles in the Tools row, with a Tools tab');
await q.fill('#q', 'apex'); await q.press('#q', 'Enter');
ok((await q.$$eval('#main .ttile b', a => a.map(x => x.textContent))).some(t => /APEX/.test(t)), 'search finds a tool');
await q.fill('#q', ''); await q.dispatchEvent('#q', 'input');
await q.click('.lrow [data-pin="c:dts"]');
ok((await q.$$eval('.fav .ftile span', a => a.map(x => x.textContent))).includes('DTS'), 'starring a link makes a pinned tile');
await q.click('.fav [data-pin="c:dts"]');
ok(!(await q.$('.fav')), 'the × on a tile unpins it');
await q.goto('file://' + D + 'm2.html');
ok(/Saved/.test(await q.$eval('#maintBar', e => e.textContent)), 'saved maintainer copy opens as saved');
// a hostile link name is drawn as text
await q.click('[data-e="toggle"]'); await q.click('[data-e="addLink"][data-s="trackers"]');
await q.fill('#eName', '<img src=x onerror=alert(9)>"quote'); await q.click('[data-e="saveLink"]');
ok((await q.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('<img src=x onerror=alert(9)>"quote') && !(await q.$('#main img')), 'markup in a name is shown as text');
// import links from a copy into a fresh build
const ctx3 = await b.newContext(); const r = await ctx3.newPage(); r.on('pageerror', e => errs.push('import: ' + e.message)); r.on('dialog', d => d.accept());
copyFileSync(ROOT + 'maintainer/sustainment-dashboard-maintainer.html', D + 'fresh.html');
await r.goto('file://' + D + 'fresh.html');
// a copy never saved is a new version: the bar says so and offers the import first
ok(/New copy \(v\d/.test(await r.$eval('#maintBar', e => e.textContent)) && !!(await r.$('.newver [data-e="import"]')), 'a fresh copy offers Import from last version, first');
ok(readFileSync(D + 'm2.html', 'utf8').includes('"version":"v'), 'a saved copy records the version that wrote it');
await r.setInputFiles('#impFile', D + 'm2.html');
await r.waitForSelector('#sdlg[open] [data-e="impReplace"]');
const ib = await r.$eval('#sdlg', d => d.textContent);
ok(/Written by\s*Sustainment Dashboard v\d/.test(ib) && /Holds\s*\d+ links, \d+ sections/.test(ib), 'the import box says which version wrote the file and what it holds');
await r.click('[data-e="impReplace"]');
ok((await r.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('DTS'), 'Replace with these carries the links into a new build');
ok(!/New copy/.test(await r.$eval('#maintBar', e => e.textContent)) && /Unsaved/.test(await r.$eval('#maintBar', e => e.textContent)), 'after importing, the bar says to save, not that the copy is new');
// merge: a link typed into the new copy first is kept, and the old file's links are added beside it
const ctx3b = await b.newContext(); const r2 = await ctx3b.newPage(); r2.on('pageerror', e => errs.push('merge: ' + e.message)); r2.on('dialog', d => d.accept());
await r2.goto('file://' + D + 'fresh.html'); await r2.click('[data-e="toggle"]');
await r2.click('[data-e="addLink"][data-s="trackers"]'); await r2.fill('#eName', 'Typed first'); await r2.fill('#eUrl', 'https://first.example.mil/'); await r2.click('[data-e="saveLink"]');
await r2.setInputFiles('#impFile', D + 'm2.html'); await r2.waitForSelector('#sdlg[open] [data-e="impMerge"]');
await r2.click('[data-e="impMerge"]');
const mn = await r2.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
ok(mn.includes('Typed first') && mn.includes('DTS') && mn.filter(x => x === 'ATR/BTR Tracker').length === 1, 'Add the ones I don’t have keeps what was typed, adds the rest, and repeats nothing');
ok((await r2.$$eval('#main .scard h3', a => a.map(x => x.textContent))).filter(x => x === 'Travel').length === 1, 'a section the old file had is added once');
// training: dated sessions split the Training tab into the schedule, upcoming and past
{
  const ctx4 = await b.newContext({ acceptDownloads: true }); const t = await ctx4.newPage(); t.on('pageerror', e => errs.push('training: ' + e.message)); t.on('dialog', d => d.accept());
  await t.addInitScript(() => { delete window.showSaveFilePicker; });   // as above: Save downloads, which the test can read
  copyFileSync(ROOT + 'maintainer/sustainment-dashboard-maintainer.html', D + 'tr.html');
  await t.goto('file://' + D + 'tr.html'); await t.click('[data-e="toggle"]');
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const add = async (name, url, date, note) => { await t.click('[data-e="addLink"][data-s="training"]'); await t.fill('#eName', name); await t.fill('#eUrl', url); if (note) await t.fill('#eNote', note); if (date) await t.fill('#eDate', date); await t.click('[data-e="saveLink"]'); };
  await add('Spend plan basics', 'https://x.sharepoint.com/sites/t/stream.aspx?id=1', iso(-40), 'Topic: building the spend plan');
  await add('CR cash needs', 'https://x.sharepoint.com/sites/t/b.pptx', iso(-5), 'Topic: CR cash windows');
  await add('FYDP drills', 'https://x.sharepoint.com/sites/t/c', iso(10), 'Topic: the five-year plan');
  await add('Today session', 'https://x.sharepoint.com/sites/t/d', iso(0), '');
  ok(await t.$eval('[data-e="editLink"][data-k="c:spend-plan-basics"]', () => true).catch(() => false), 'dated links are added');
  await t.click('[data-e="toggle"]');
  await t.click('.tabs [data-tab="s:training"]');
  const part = id => t.$$eval('#' + id + ' ~ * .cname, section:has(> header #' + id + ') .cname', a => a.map(x => x.textContent));
  ok(JSON.stringify(await part('sc-res')) === JSON.stringify(['Training schedule']), 'Training tab: the schedule under Schedule & resources');
  ok(JSON.stringify(await part('sc-up')) === JSON.stringify(['Today session', 'FYDP drills']), 'Training tab: upcoming, soonest first, today counted as upcoming');
  ok(JSON.stringify(await part('sc-past')) === JSON.stringify(['CR cash needs', 'Spend plan basics']), 'Training tab: past sessions, newest first');
  ok(await t.$eval('section:has(> header #sc-past) .lrow:first-child .ldate', e => /\d{4}$/.test(e.textContent)), 'a session shows its date');
  ok((await t.$$eval('section:has(> header #sc-past) .lrow .ctype', a => a.map(x => x.title))).includes('Recording'), 'a Stream link is guessed as a Recording');
  await t.click('.tabs [data-tab="all"]'); await t.fill('#q', 'cash windows'); await t.press('#q', 'Enter');
  ok((await t.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('CR cash needs'), 'search finds a session by its topic');
  await t.fill('#q', ''); await t.dispatchEvent('#q', 'input');
  await t.click('.tabs [data-tab="files"]');
  ok((await t.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('Spend plan basics'), 'a recording is listed under Files');
  // the date survives Save team copy, and a date that is not a day is refused
  const [dt] = await Promise.all([t.waitForEvent('download'), t.click('[data-e="saveTeam"]').then(() => t.click('[data-e="saveGo"]'))]);
  await dt.saveAs(D + 'tr-team.html');
  ok(readFileSync(D + 'tr-team.html', 'utf8').includes('"date":"' + iso(10) + '"'), 'the saved team copy carries the dates');
  await t.click('[data-e="toggle"]'); await t.click('.tabs [data-tab="all"]');
  await t.click('[data-e="addLink"][data-s="training"]'); await t.fill('#eName', 'Bad date');
  await t.evaluate(() => { const i = document.getElementById('eDate'); i.type = 'text'; i.value = '2026-02-30'; });
  await t.click('[data-e="saveLink"]');
  ok(/not a date/.test(await t.$eval('#eErr', e => e.textContent)), 'a date that is not a day is refused');
}
// the office hub: settings, report and suggest, the updated stamp, a downloaded copy, keywords, checking, Excel in and
// out, announcements and coming up, the glossary, Help
{
  const ctx5 = await b.newContext({ acceptDownloads: true }); const h = await ctx5.newPage();
  h.on('pageerror', e => errs.push('hub: ' + e.message)); h.on('dialog', d => d.accept());
  await h.addInitScript(() => { delete window.showSaveFilePicker; });
  copyFileSync(ROOT + 'maintainer/sustainment-dashboard-maintainer.html', D + 'hub.html');
  await h.goto('file://' + D + 'hub.html');
  const names = () => h.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  await h.click('[data-e="toggle"]');
  // office settings
  await h.click('.maint [data-e="office"] >> nth=-1'); await h.fill('#oMail', 'not an address'); await h.click('[data-e="saveOffice"]');
  ok(/not an email/.test(await h.$eval('#eErr', e => e.textContent)), 'a contact that is not an email address is refused');
  await h.fill('#oMail', 'office.box@example.mil'); await h.click('[data-e="saveOffice"]');
  // a link with keywords, checked today; another never checked
  await h.click('[data-e="addLink"][data-s="forms"]'); await h.fill('#eName', 'DD 448'); await h.fill('#eUrl', 'https://forms.example.mil/dd448.pdf'); await h.fill('#eKw', 'MIPR interdepartmental');
  await h.click('[data-e="saveLink"]');
  await h.click('[data-e="addLink"][data-s="websites"]'); await h.fill('#eName', 'Old site'); await h.fill('#eUrl', 'https://old.example.mil/'); await h.uncheck('#eChk'); await h.click('[data-e="saveLink"]');
  await h.click('[data-e="checkList"]');
  const due = await h.$$eval('#sdlg .lrow .cname', a => a.map(x => x.textContent));
  ok(due.includes('Old site') && !due.includes('DD 448'), 'Needs checking lists the unchecked link, not the one checked today');
  await h.click('#sdlg [data-e="markChecked"][data-k="c:old-site"]');
  ok(!(await h.$$eval('#sdlg .lrow .cname', a => a.map(x => x.textContent))).includes('Old site'), 'It works marks a link checked');
  await h.click('#sdlg footer [data-e="close"]');
  // paste from Excel: headings, a new section, a US date, an update, a bad row
  await h.click('[data-e="paste"]');
  await h.fill('#pIn', 'Name\tLink\tSection\tType\tNote\tDate\nTSP\thttps://www.tsp.gov/\tBenefits\t\tThrift Savings Plan\t\nSFCB board\thttps://x.sharepoint.com/b.pptx\tBriefings & slides\tPowerPoint\tNext board\t12/15/2026\nDD 448\thttps://forms.example.mil/dd448-v2.pdf\t\t\t\t\nBroken\tjavascript:alert(1)\tTrackers\t\t\t\n');
  await h.click('[data-e="pasteCheck"]');
  const chk = await h.$eval('#pOut', e => e.textContent);
  ok(/2 new links, 1 to update, new section: Benefits/.test(chk) && /row 5 \(Broken\)/.test(chk), 'Paste from Excel: checked first, with the bad row named');
  await h.click('[data-e="pasteAdd"]');
  ok((await names()).includes('TSP') && (await h.$$eval('#main .scard h3', a => a.map(x => x.textContent))).includes('Benefits'), 'pasted links are added, and their new section made');
  // export to Excel
  const [csvD] = await Promise.all([h.waitForEvent('download'), h.click('[data-e="export"]')]);
  await csvD.saveAs(D + 'links.csv'); const csv = readFileSync(D + 'links.csv', 'utf8'); if (process.env.SHOW_CSV) console.log(csv);
  ok(/^﻿Name,Link,Section,Type,Note,Date,Keywords,Last checked/.test(csv) && /DD 448,https:\/\/forms\.example\.mil\/dd448-v2\.pdf,Forms,PDF,,,MIPR interdepartmental,\r?\n/.test(csv), 'Export to Excel writes every link, the pasted update included (a new address clears its last-checked date)');
  ok(/SFCB board,[^\n]*,2026-12-15,/.test(csv), 'a pasted US date is stored as a date');
  // the action tracker (v1.13): a title and a due date each, added in any order, listed soonest due first
  await h.click('.tabs [data-tab="all"]');
  await h.click('[data-e="addNews"]'); await h.fill('#nText', 'Summit slide updates'); await h.click('[data-e="saveNews"]');
  ok(/due date/.test(await h.$eval('#eErr', e => e.textContent)), 'a tasker with no due date is refused');
  await h.fill('#nDate', iso(32)); await h.click('[data-e="saveNews"]');
  await h.click('[data-e="addNews"]'); await h.fill('#nText', 'Closeout guidance is out'); await h.fill('#nDate', iso(5)); await h.click('[data-e="saveNews"]');
  await h.click('[data-e="addNews"]'); await h.fill('#nText', 'Late data call'); await h.fill('#nDate', iso(-2)); await h.click('[data-e="saveNews"]');
  await h.click('[data-e="addNews"]'); await h.fill('#nText', 'Drop me'); await h.fill('#nDate', iso(1)); await h.click('[data-e="saveNews"]');
  ok(JSON.stringify(await h.$$eval('.news li.task .ttl', a => a.map(x => x.textContent))) === JSON.stringify(['Late data call', 'Drop me', 'Closeout guidance is out', 'Summit slide updates']), 'taskers are sorted by due date, whatever order they were added in');
  ok(await h.$eval('.news li.task.late', e => /Late data call/.test(e.textContent) && /Overdue/.test(e.textContent)), 'a tasker past its due date says Overdue');
  await h.click('.news li.task:has(.ttl:text-is("Drop me")) [data-e="delNews"]');
  ok(!(await h.$$eval('.news li.task .ttl', a => a.map(x => x.textContent))).includes('Drop me'), 'a tasker is deleted from its row');
  await h.click('.news li.task:has(.ttl:text-is("Summit slide updates")) [data-e="editNews"]'); await h.fill('#nDate', iso(3)); await h.click('[data-e="saveNews"]');
  ok((await h.$$eval('.news li.task .ttl', a => a.map(x => x.textContent)))[1] === 'Summit slide updates', 'a changed due date moves the tasker to its place');
  // Recently completed (v1.16): ticking moves it under the tracker, latest on top; See all lists every one ever completed
  await h.click('#taskCard li.task:has(.ttl:text-is("Late data call")) .tdone');
  ok(!(await h.$$eval('#taskCard li .ttl', a => a.map(x => x.textContent))).includes('Late data call') && /2 open/.test(await h.$eval('#taskCard h2', e => e.textContent)), 'ticking done takes a tasker out of the tracker and its open count');
  ok(await h.$eval('#doneCard li.done', e => /Late data call/.test(e.textContent) && /due /.test(e.textContent)), 'it shows in Recently completed, with its due date');
  ok(await h.$eval('#doneCard li.done .tdone', e => e.checked && document.activeElement === e), 'the box stays ticked and keeps the keyboard');
  await new Promise(r => setTimeout(r, 15));
  await h.click('#taskCard li.task:has(.ttl:text-is("Summit slide updates")) .tdone');
  ok(JSON.stringify(await h.$$eval('#doneCard li .ttl', a => a.map(x => x.textContent))) === JSON.stringify(['Summit slide updates', 'Late data call']), 'the most recently completed is on top');
  await h.click('#doneCard [data-e="allDone"]');
  ok(JSON.stringify(await h.$$eval('.donelist li .ttl', a => a.map(x => x.textContent))) === JSON.stringify(['Summit slide updates', 'Late data call']), 'See all lists every completed tasker, latest first');
  await h.fill('#doneQ', 'late'); ok(/1 of 2/.test(await h.$eval('#doneN', e => e.textContent)) && await h.$$eval('.donelist li:not([hidden])', a => a.length) === 1, 'See all filters as you type');
  await h.click('.donelist li:has(.ttl:text-is("Late data call")) .tdone');
  ok(await h.$$eval('.donelist li', a => a.length) === 1 && (await h.$$eval('#taskCard li .ttl', a => a.map(x => x.textContent))).includes('Late data call'), 'unticking in See all reopens it into the tracker');
  await h.click('#sdlg [data-e="close"]');
  // announcements and key dates (v1.14)
  await h.evaluate(() => { CATALOG.keydates = []; draw(); });   // the starting quarter ends would depend on today
  await h.click('[data-e="sideAdd"][data-kind="post"]'); await h.fill('#sText', 'Closeout memo posted'); await h.fill('#sUrl', 'javascript:x'); await h.click('[data-e="sideSave"]');
  ok(/cannot be opened/.test(await h.$eval('#eErr', e => e.textContent)), 'an announcement’s link that cannot be opened is refused');
  await h.fill('#sUrl', 'https://x.sharepoint.com/memo'); await h.click('[data-e="sideSave"]');
  for (const [tt, d] of [['CR expires', iso(40)], ['Old cut-off', iso(-3)], ['Q2 ends', iso(10)], ['Drop this date', iso(2)]]) { await h.click('[data-e="sideAdd"][data-kind="keydate"]'); await h.fill('#sText', tt); await h.fill('#sDate', d); await h.click('[data-e="sideSave"]'); }
  ok(JSON.stringify(await h.$$eval('.news li.kd .ttl', a => a.map(x => x.textContent))) === JSON.stringify(['Old cut-off', 'Drop this date', 'Q2 ends', 'CR expires']), 'key dates sort themselves, and while editing the passed one shows too');
  ok(/in 10 days/.test(await h.$eval('.news li.kd:has(.ttl:text-is("Q2 ends"))', e => e.textContent)), 'a key date says how far off it is');
  await h.click('.news li.kd:has(.ttl:text-is("Drop this date")) [data-e="sideDel"]');
  ok(!(await h.$$eval('.news li.kd .ttl', a => a.map(x => x.textContent))).includes('Drop this date'), 'a key date is deleted from its row');
  // glossary
  await h.click('.tabs [data-tab="gloss"]');
  await h.click('[data-e="addTerm"]'); await h.fill('#gTerm', 'ufr'); await h.fill('#gMean', 'dup'); await h.click('[data-e="saveTerm"]');
  ok(/already in the glossary/.test(await h.$eval('#eErr', e => e.textContent)), 'a term already in the glossary is refused');
  await h.fill('#gTerm', 'SFCB'); await h.fill('#gMean', 'The office’s funding board.'); await h.click('[data-e="saveTerm"]');
  // save the team copy, and open it as the team would
  await h.click('[data-e="toggle"]');
  const [td] = await Promise.all([h.waitForEvent('download'), h.click('[data-e="saveTeam"]').then(() => h.click('[data-e="saveGo"]'))]);
  const { mkdirSync } = await import('node:fs'); mkdirSync(D + 'Downloads', { recursive: true });
  await td.saveAs(D + 'hub-team.html'); copyFileSync(D + 'hub-team.html', D + 'Downloads/hub-team.html');
  const ctx6 = await b.newContext(); const t = await ctx6.newPage(); t.on('pageerror', e => errs.push('hub team: ' + e.message));
  await t.goto('file://' + D + 'hub-team.html');
  ok(/Links updated \d+ \w{3} \d{4}/.test(await t.$eval('#updStamp', e => e.textContent)), 'the team copy says when its links were updated');
  ok(!(await t.$eval('#staleNote', e => e.textContent)), 'no downloaded-copy note when opened from its own place');
  const sug = await t.$eval('#suggestSlot a', a => a.getAttribute('href'));
  ok(sug.startsWith('mailto:office.box@example.mil?subject=Suggestion'), 'Suggest a link emails the office contact');
  // a row's controls are drawn when it is reached: none before, all after hovering it, and on keyboard focus too
  ok(await t.$eval('.lrow:has(.cname:text-is("TSP")) .lmore', e => e.innerHTML === ''), 'a row’s Browser, Copy and Report are not drawn until the row is reached');
  await t.hover('.lrow:has(.cname:text-is("TSP"))');
  const rep = await t.$eval('a[aria-label="Report a broken link: TSP"]', a => decodeURIComponent(a.getAttribute('href')));
  ok(rep.startsWith('mailto:office.box@example.mil?') && rep.includes('“TSP”') && rep.includes('https://www.tsp.gov/'), 'the flag on a link emails a report naming it and its address');
  const newsTxt = await t.$eval('.news', e => e.textContent);
  ok(/Action tracker/.test(newsTxt) && newsTxt.includes('Closeout guidance is out') && !newsTxt.includes('Drop me') && !(await t.$('.news [data-e="editNews"]')), 'the team copy shows the action tracker, with no pencil until editing');
  ok(!/Coming up/i.test(newsTxt) && /Announcements/.test(newsTxt) && /Key dates/.test(newsTxt), 'Coming up is gone; Announcements and Key dates sit beside the tracker');
  ok(newsTxt.includes('Closeout memo posted') && JSON.stringify(await t.$$eval('.news li.kd .ttl', a => a.map(x => x.textContent))) === JSON.stringify(['Q2 ends', 'CR expires']), 'the team copy shows the announcement and the key dates ahead, soonest first, not the one passed', JSON.stringify(await t.$$eval('.news li.kd .ttl', a => a.map(x => x.textContent))));
  await t.focus('.lrow:has(.cname:text-is("DD 448")) .cname'); await t.keyboard.press('Tab');
  ok(/Copy the link to DD 448|Browser version of DD 448/.test(await t.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent)), 'Tab from a link reaches its controls, drawn as the keyboard arrives');
  // search waits for a pause in typing, then answers; Enter answers at once
  await t.fill('#q', 'interdepartmental');
  await t.waitForFunction(() => /result/.test(document.getElementById('main').textContent));
  await t.fill('#q', 'interdepartmental'); await t.press('#q', 'Enter');
  ok((await t.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('DD 448'), 'search finds a link by a keyword it does not show');
  await t.fill('#q', 'funding board'); await t.press('#q', 'Enter');
  ok((await t.$$eval('#main .gt dt', a => a.map(x => x.textContent))).includes('SFCB'), 'search finds a glossary term by its meaning');
  await t.fill('#q', ''); await t.dispatchEvent('#q', 'input');
  await t.click('.tabs [data-tab="gloss"]');
  const terms = await t.$$eval('#main .gt dt', a => a.map(x => x.textContent));
  ok(terms.length >= 16 && terms.includes('PPBE') && terms.includes('SFCB'), 'the Glossary tab lists the starting terms and the added one');
  ok(JSON.stringify(terms) === JSON.stringify(terms.slice().sort((a, x) => a.localeCompare(x, undefined, { sensitivity: 'base' }))), 'the glossary is A to Z');
  // hovering a row shows its extra controls over the row and moves nothing (a version that widened the row rewrapped the
  // name, rebalanced the columns and made the cards jump under the pointer)
  const boxes = () => t.$$eval('.scard', a => a.map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.height)].join(','); }).join(' '));
  await t.click('.tabs [data-tab="all"]');
  const row = '.scard .lrow:has(a.cname) >> nth=0';   // a row with a link, so it has controls to show
  const nameW = () => t.$eval('.scard .lrow:has(a.cname) .lmain', e => Math.round(e.getBoundingClientRect().width));
  const before = await boxes(), w0 = await nameW(); await t.hover(row);
  ok(await t.$eval('.scard .lrow:has(a.cname) .lmore', e => getComputedStyle(e).opacity === '1') && (await boxes()) === before && (await nameW()) === w0, 'hovering a row shows its controls and moves nothing, not even its name');
  await t.click('.tabs [data-tab="gloss"]');
  await t.click('#helpBtn');
  ok(await t.$eval('#hdlg', d => d.open) && /office\.box@example\.mil/.test(await t.$eval('#hdlg', d => d.textContent)), 'Help opens, and names where reports go');
  await t.keyboard.press('Escape');
  ok(!(await t.$eval('#hdlg', d => d.open)), 'Esc closes Help');
  ok(!(await t.$('#gear')) && !(await t.$('[data-e="saveTeam"]')) && !(await t.$('[data-e="office"]')), 'the team copy has no Settings, Save team copy or Office settings');
  await t.goto('file://' + D + 'Downloads/hub-team.html');
  ok(/downloaded copy/.test(await t.$eval('#staleNote', e => e.textContent)), 'a copy opened from Downloads says it may be out of date');
}
// ---- shared editing (Brad, 23 Nov 2026: "anyone using to be able to update the links"). Everyone opens the team copy
// from Teams, edits, saves, and puts it back; two people working at once must both keep their work.
{
  const team0 = D + 'team0.html'; copyFileSync(ROOT + 'sustainment-dashboard.html', team0);
  const person = async (name) => {
    const c = await b0.newContext({ acceptDownloads: true }); const pg = await c.newPage();
    pg.on('pageerror', e => errs.push(name + ': ' + e.message)); pg.on('dialog', d => d.accept());
    await pg.addInitScript(() => { delete window.showSaveFilePicker; });   // no storage here: see seedWho
    return seeded(pg, name);
  };
  const save = async (pg, theirs, out) => {
    await pg.click('[data-e="save"]'); await pg.waitForSelector('#sdlg[open] [data-e="saveGo"]');
    if (theirs) { await pg.setInputFiles('#theirsFile', theirs); await pg.waitForFunction(() => /✓/.test(document.getElementById('theirsSay').textContent)); }
    const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-e="saveGo"]')]);
    await d.saveAs(out);
    await pg.waitForSelector('#sdlg[open]'); await pg.click('#sdlg footer .btn.pri');   // "now put it back on Teams"
    return readFileSync(out, 'utf8');
  };
  const linksIn = html => JSON.parse(html.match(/<script id="catData" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  // the name is asked once, before the first edit
  const n0 = await person(''); await n0.goto('file://' + team0);
  ok(/Anyone can add, change or delete links/.test(await n0.$eval('header.top .tr [data-e="toggle"]', e => e.title)) && /Edit links/.test(await n0.$eval('header.top .tr [data-e="toggle"]', e => e.textContent)), 'everyone’s copy offers Edit links beside Help');
  ok(await n0.$eval('#maintBar', e => e.hidden && getComputedStyle(e).display === 'none'), 'the edit bar is hidden until editing');
  await n0.click('[data-e="toggle"]'); await n0.waitForSelector('#sdlg[open] #wName');
  await n0.click('[data-e="whoCancel"]');
  ok(!(await n0.$('[data-e="addLink"]')), 'no name, no editing');
  await n0.click('[data-e="toggle"]'); await n0.fill('#wName', 'Pat Lee'); await n0.click('[data-e="whoOk"]');
  ok(!!(await n0.$('[data-e="addLink"]')) && /Editing as Pat Lee/.test(await n0.$eval('#maintBar', e => e.textContent)), 'with a name, editing opens and says who');
  // A and B open the same copy. A adds a link and changes one; saves.
  const A = await person('Alex Ames'); await A.goto('file://' + team0); await A.click('[data-e="toggle"]');
  await A.click('[data-e="addLink"][data-s="trackers"]'); await A.fill('#eName', 'From A'); await A.fill('#eUrl', 'https://a.example.mil/'); await A.click('[data-e="saveLink"]');
  await A.click('[data-e="editLink"][data-k="c:funds-control-tracker"]'); await A.fill('#eNote', 'A’s note'); await A.click('[data-e="saveLink"]');
  await A.click('[data-e="editLink"][data-k="c:execution-review-slides"]'); await A.fill('#eNote', 'A says monthly'); await A.click('[data-e="saveLink"]');
  const fileA = await save(A, null, D + 'fileA.html');
  // B opened the same copy before A saved: adds a link, deletes one, and changes the same link A changed, differently
  const B = await person('Blair Bell'); await B.goto('file://' + team0); await B.click('[data-e="toggle"]');
  await B.click('[data-e="addLink"][data-s="trackers"]'); await B.fill('#eName', 'From B'); await B.fill('#eUrl', 'https://b.example.mil/'); await B.click('[data-e="saveLink"]');
  await B.click('[data-e="delLink"][data-k="c:office-overview"]');
  await B.click('[data-e="editLink"][data-k="c:execution-review-slides"]'); await B.fill('#eNote', 'B says weekly'); await B.click('[data-e="saveLink"]');
  // B chooses A's saved file as the newest copy: nothing of A's is lost
  const fileB = await save(B, D + 'fileA.html', D + 'fileB.html');
  const cb = linksIn(fileB), nm = cb.items.map(x => x.name), note = n => (cb.items.find(x => x.name === n) || {}).note;
  ok(nm.includes('From A') && nm.includes('From B'), 'merge: both people’s new links are in the saved file');
  ok(note('Funds Control Tracker') === 'A’s note', 'merge: a change only A made is kept');
  ok(!nm.includes('Office overview'), 'merge: a link only B deleted is gone');
  ok(note('Execution Review Slides') === 'B says weekly', 'merge: where both changed one link, the person saving keeps theirs');
  const logW = cb.log.map(e => e.who + ': ' + e.what);
  ok(logW.some(x => /^Alex Ames: added link “From A”/.test(x)) && logW.some(x => /^Blair Bell: deleted link “Office overview”/.test(x)), 'the change log carries both people’s changes, by name');
  ok(cb.trash.some(x => x.kind === 'link' && x.rec.name === 'Office overview' && x.who === 'Blair Bell'), 'the deleted link is in Recently deleted, with who deleted it');
  // without choosing the newest copy, the last save would have lost A's work: show the merge is what saved it
  ok(!linksIn(readFileSync(team0, 'utf8')).items.some(x => x.name === 'From A'), '(the copy B opened did not have A’s link: the merge brought it)');
  // C opens B's file: the log and Recently deleted, and a restore
  const C = await person('Casey Cole'); await C.goto('file://' + D + 'fileB.html'); await C.click('[data-e="toggle"]');
  await C.click('[data-e="log"]');
  ok(/Blair Bell/.test(await C.$eval('#sdlg', e => e.textContent)) && /Alex Ames/.test(await C.$eval('#sdlg', e => e.textContent)), 'Change log shows who changed what');
  await C.click('#sdlg footer .btn.pri');
  await C.click('[data-e="trash"]'); await C.click('#sdlg [data-e="restore"]'); await C.click('#sdlg footer .btn.pri');
  ok((await C.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('Office overview'), 'anyone can restore a deleted link');
  // the team copy imports too: Casey replaces with an OLDER copy by mistake, and nothing is lost
  ok(!!(await C.$('.maint [data-e="import"]')), 'the team copy offers Import from another copy while editing');
  const logBefore = (await C.evaluate(() => CATALOG.log.length));
  await C.setInputFiles('#impFile', team0); await C.waitForSelector('#sdlg[open] [data-e="impReplace"]');
  ok(/Import from another copy/.test(await C.$eval('#sdlg', e => e.textContent)), 'the team copy’s import box says what it is');
  await C.click('[data-e="impReplace"]');
  const cn = await C.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
  const tr = await C.evaluate(() => CATALOG.trash.filter(x => x.kind === 'link').map(x => x.rec.name));
  ok(!cn.includes('From A') && tr.includes('From A') && tr.includes('From B'), 'Replace with an older copy: links it lacks go to Recently deleted');
  ok((await C.evaluate(() => CATALOG.log.length)) >= logBefore, 'Replace keeps the change log');
  await C.click('[data-e="trash"]'); await C.click('#sdlg li:has-text("From A") [data-e="restore"]'); await C.click('#sdlg footer .btn.pri');
  ok((await C.$$eval('#main .lrow .cname', a => a.map(x => x.textContent))).includes('From A'), 'a link a Replace removed can be restored');
  await C.setInputFiles('#impFile', D + 'fileB.html'); await C.waitForSelector('#sdlg[open] [data-e="impMerge"]'); await C.click('[data-e="impMerge"]');
  const cm = await C.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
  ok(cm.includes('From B') && cm.filter(x => x === 'From A').length === 1, 'Add the ones I don’t have brings the rest back, once each');
  // D edits an old copy without saving, then opens the newer file: the edits are laid over it, nothing lost
  const Dp = await person('Dana Diaz'); await Dp.goto('file://' + team0); await Dp.click('[data-e="toggle"]');
  await Dp.click('[data-e="addLink"][data-s="trackers"]'); await Dp.fill('#eName', 'Draft D'); await Dp.fill('#eUrl', 'https://d.example.mil/'); await Dp.click('[data-e="saveLink"]');
  await settle(Dp); await Dp.goto('file://' + D + 'fileB.html');
  const dn = await Dp.$$eval('#main .lrow .cname', a => a.map(x => x.textContent));
  ok(dn.includes('Draft D') && dn.includes('From A') && dn.includes('From B') && /Unsaved/.test(await Dp.$eval('#maintBar', e => e.textContent)), 'unsaved edits from an older copy are laid over the newer file, and still unsaved');
  // TOOL LINKS (Brad, 23 Nov 2026): anyone sets the link to APEX (and any tool added later), from its panel while editing,
  // as a web address or a network path; it is kept in the file, merged like any link, and opens from the cards
  const E = await person('Eli Ford'); await E.goto('file://' + team0);
  ok(!(await E.$('[data-e="editTool"]')), 'tool links: no pencil until editing');
  ok(await E.$eval('.ttile.off', e => /APEX/.test(e.textContent)), 'tool links: a tool with no link shows as not set');
  await E.click('[data-e="toggle"]');
  await E.click('[data-e="editTool"][data-k="apex"]');
  await E.fill('#tUrl', 'javascript:alert(1)'); await E.click('[data-e="saveTool"]');
  ok(/cannot be opened/.test(await E.$eval('#tErr', e => e.textContent)), 'tool links: an address that cannot be opened is refused');
  await E.fill('#tUrl', '\\\\srv01\\Budget Share\\APEX.html');
  ok(await E.$eval('#tTry a', a => a.getAttribute('href')) === 'file://srv01/Budget%20Share/APEX.html', 'tool links: a network path is offered to try, as a file address');
  await E.click('[data-e="saveTool"]');
  ok(await E.$eval('a.ttile[data-open="apex"]', a => a.getAttribute('href')) === 'file://srv01/Budget%20Share/APEX.html', 'tool links: the APEX tile opens the network path');
  const fileE = await save(E, null, D + 'fileE.html'), ce = linksIn(fileE);
  ok(JSON.stringify(ce.tools.filter(x => !x.name)) === JSON.stringify([{ id: 'apex', url: '\\\\srv01\\Budget Share\\APEX.html' }]), 'tool links: kept in the saved file, as typed', JSON.stringify(ce.tools));
  ok(ce.log.some(x => /Eli Ford: changed the link to APEX|added the link to “APEX”/.test(x.who + ': ' + x.what)), 'tool links: the change log says who set the APEX link');
  // F opened the same copy before E saved and adds a link; she chooses E's file as the newest: E's APEX stays
  const F = await person('Fran Gale'); await F.goto('file://' + team0); await F.click('[data-e="toggle"]');
  await F.click('[data-e="addLink"][data-s="trackers"]'); await F.fill('#eName', 'From F'); await F.fill('#eUrl', 'https://f.example.mil/'); await F.click('[data-e="saveLink"]');
  const cf = linksIn(await save(F, D + 'fileE.html', D + 'fileF.html')), tl = Object.fromEntries(cf.tools.map(x => [x.id, x.url]));
  ok(tl.apex === '\\\\srv01\\Budget Share\\APEX.html' && cf.items.some(x => x.name === 'From F'), 'tool links: merge keeps E’s APEX and F’s link', JSON.stringify(tl));
  // the saved file opened fresh: the cards open what was typed
  const G = await person('Gus Hale'); await G.goto('file://' + D + 'fileF.html');
  ok(await G.$eval('a.ttile[data-open="apex"]', a => a.getAttribute('href')) === 'file://srv01/Budget%20Share/APEX.html', 'tool links: the saved file’s APEX tile opens the network path');
  ok(!/github/i.test(readFileSync(D + 'fileF.html', 'utf8')), 'tool links: the team copy still says nothing of GitHub');
  // ADDED TOOLS (v1.19, Brad, 21 Dec 2026: "the option to add more to Tools ... CCaR"): + Tool while editing adds one with a
  // name, a link and a line; CCaR is there from the start; it is changed, deleted to Recently deleted, restored and saved
  const H = await person('Hal Ives'); await H.goto('file://' + team0);
  ok(!(await H.$('[data-e="addTool"]')) && await H.$eval('.ttile.off', () => true), 'added tools: no + Tool until editing');
  ok((await H.$$eval('#main .ttile b', a => a.map(x => x.textContent))).some(t => /CCaR/.test(t)), 'added tools: CCaR is offered from the start');
  await H.click('[data-e="toggle"]'); await H.click('[data-e="addTool"]');
  await H.click('[data-e="saveAdded"]');
  ok(/name/.test(await H.$eval('#tErr', e => e.textContent)), 'added tools: a tool needs a name');
  await H.fill('#tName', 'apex'); await H.click('[data-e="saveAdded"]');
  ok(/already a tool/.test(await H.$eval('#tErr', e => e.textContent)), 'added tools: a name already in Tools is refused');
  await H.fill('#tName', 'DEAMS'); await H.fill('#tUrl', 'https://deams.example.mil/'); await H.fill('#tAbout', 'Accounting <b>system</b>'); await H.click('[data-e="saveAdded"]');
  ok(await H.$eval('a.ttile[data-open="deams"]', a => a.getAttribute('href') === 'https://deams.example.mil/' && /Accounting <b>system<\/b>/.test(a.textContent)), 'added tools: the new tile opens its link, its line drawn as text');
  await H.click('[data-e="editTool"][data-k="ccar"]'); await H.fill('#tUrl', 'https://ccar.example.mil/'); await H.click('[data-e="saveAdded"]');
  ok(await H.$eval('a.ttile[data-open="ccar"]', a => a.getAttribute('href')) === 'https://ccar.example.mil/', 'added tools: CCaR’s link is set in the page');
  await H.click('[data-e="editTool"][data-k="deams"]'); await H.click('[data-e="delTool"]');
  ok(!(await H.$('[data-open="deams"]')), 'added tools: Delete takes the tile away');
  await H.click('[data-e="trash"]'); await H.click('#sdlg [data-e="restore"]'); await H.click('#sdlg [data-e="close"]');
  ok(!!(await H.$('a.ttile[data-open="deams"]')), 'added tools: Recently deleted puts it back');
  const ch = linksIn(await save(H, null, D + 'fileH.html')), byId = Object.fromEntries(ch.tools.map(x => [x.id, x]));
  ok(byId.ccar && byId.ccar.url === 'https://ccar.example.mil/' && byId.deams && byId.deams.name === 'DEAMS', 'added tools: kept in the saved file', JSON.stringify(ch.tools));
  ok(ch.log.some(x => /added tool “DEAMS”/.test(x.what)) && ch.log.some(x => /changed tool “CCaR”/.test(x.what)), 'added tools: the change log names them');
  const I = await person('Ivy Jo'); await I.goto('file://' + D + 'fileH.html');
  ok(await I.$eval('a.ttile[data-open="deams"]', a => a.getAttribute('href')) === 'https://deams.example.mil/' && !!(await I.$('.tabs [data-tab="tools"]')), 'added tools: the saved file opens with them, and the Tools tab');
}
// v1.20 (Brad, 21 Dec 2026): the action tracker, Recently completed and Key dates hold every row, six showing, and scroll
{
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const lists = readFileSync(ROOT + 'sustainment-dashboard.html', 'utf8').replace(/(<script id="catData" type="application\/json">)([\s\S]*?)(<\/script>)/, (m, a, j, z) => {
    const c = JSON.parse(j);
    c.notices = Array.from({ length: 10 }, (_, i) => ({ id: 'n' + i, text: 'Tasker ' + i, date: d(i + 1) })).concat(Array.from({ length: 9 }, (_, i) => ({ id: 'c' + i, text: 'Closed ' + i, date: d(-i), done: d(-i), doneT: d(-i) + 'T09:00:00Z' })));
    c.keydates = Array.from({ length: 4 }, (_, i) => ({ id: 'k' + i, title: 'Date ' + i, date: d(i + 2) }));
    return a + JSON.stringify(c).replace(/</g, '\\u003c') + z; });
  writeFileSync(D + 'lists.html', lists);
  const ctx8 = await b.newContext(); const l = await ctx8.newPage(); l.on('pageerror', e => errs.push('lists: ' + e.message));
  await l.goto('file://' + D + 'lists.html');
  const box = sel => l.$eval(sel, u => { const li = u.querySelectorAll(':scope > ul > li'); return { n: li.length, h: u.clientHeight, sh: u.scrollHeight, six: li.length > 6 ? li[6].offsetTop - li[0].offsetTop : 0 }; });
  const t = await box('#taskCard .scroll'), c = await box('#doneCard .scroll'), k = await box('#kdCard .scroll');
  ok(t.n === 10 && Math.abs(t.h - t.six) <= 1 && t.sh > t.h, 'the action tracker holds all 10 taskers, six showing, and scrolls', JSON.stringify(t));
  ok(c.n === 9 && Math.abs(c.h - c.six) <= 1 && c.sh > c.h, 'Recently completed holds all 9, six showing, and scrolls', JSON.stringify(c));
  ok(k.n === 4 && k.sh === k.h, 'Key dates with four rows do not scroll', JSON.stringify(k));
  await l.setViewportSize({ width: 420, height: 900 });
  const t2 = await box('#taskCard .scroll');
  ok(Math.abs(t2.h - t2.six) <= 1, 'on a phone the list is still six whole rows tall', JSON.stringify(t2));
  await ctx8.close();
}
// a long section shows 12 on Everything and a Show all button; its tab and search show every link
{
  const many = readFileSync(ROOT + 'sustainment-dashboard.html', 'utf8').replace(/(<script id="catData" type="application\/json">)([\s\S]*?)(<\/script>)/, (m, a, j, z) => {
    const c = JSON.parse(j); c.items = c.items.concat(Array.from({ length: 30 }, (_, i) => ({ name: 'Bulk ' + String(i).padStart(2, '0'), note: '', category: 'trackers', type: 'web', url: 'https://bulk.example.mil/' + i })));
    return a + JSON.stringify(c).replace(/</g, '\\u003c') + z; });
  writeFileSync(D + 'many.html', many);
  const ctx7 = await b.newContext(); const m = await ctx7.newPage(); m.on('pageerror', e => errs.push('many: ' + e.message));
  await m.goto('file://' + D + 'many.html');
  const card = '.scard:has(#sc-trackers)';
  ok((await m.$$eval(card + ' .lrow', a => a.length)) === 12 && /32 links/.test(await m.$eval(card + ' .sn', e => e.textContent)), 'Everything shows a long section’s first 12, and counts them all');
  await m.click(card + ' .smore');
  ok((await m.$$eval(card + ' .lrow', a => a.length)) === 32 && !(await m.$(card + ' .smore')), 'Show all shows every link in the section');
  await m.fill('#q', 'bulk'); await m.press('#q', 'Enter');
  ok((await m.$$eval('#main .lrow .cname', a => a.filter(x => /^Bulk/.test(x.textContent)).length)) === 30, 'search shows every match, uncapped');
}
// v1.21 (the code review, 22 Dec 2026): each fault the review found, held. Every check here failed on v1.20.
{
  const team1 = D + 'team1.html'; copyFileSync(ROOT + 'sustainment-dashboard.html', team1);
  const c9 = await b.newContext({ acceptDownloads: true }); const r = await c9.newPage(); r.on('pageerror', e => errs.push('v1.21: ' + e.message)); r.on('dialog', d => d.accept());
  await r.addInitScript(() => { delete window.showSaveFilePicker; });
  await r.goto('file://' + team1);
  // a tool added with a long name: its id is at most 40 characters, so the saved file opens with it
  await r.click('[data-e="toggle"]'); await r.click('[data-e="addTool"]');
  await r.fill('#tName', 'Contract Closeout and Reconciliation Tracker App'); await r.fill('#tUrl', 'https://close.example.mil/'); await r.click('[data-e="saveAdded"]');
  await r.click('[data-e="save"]'); await r.waitForSelector('#sdlg[open] [data-e="saveGo"]');
  const [dl] = await Promise.all([r.waitForEvent('download'), r.click('[data-e="saveGo"]')]); await dl.saveAs(D + 'long.html');
  const r2 = await c9.newPage(); await r2.goto('file://' + D + 'long.html');
  ok(await r2.$$eval('a.ttile', a => a.some(x => /Contract Closeout and Reconciliation Tracker App/.test(x.textContent))), 'a tool added with a long name is still there when the saved file is opened');
  ok(await r2.evaluate(() => normCatalog({ tools: [{ id: 'x'.repeat(50), name: 'Saved by v1.20', url: '' }] }).tools.some(t => t.name === 'Saved by v1.20' && t.id.length <= 40)), 'a file v1.20 saved with a long tool id keeps the tool');
  await r.reload();
  // Restore puts a thing back even when its id has been taken since; a term waits while its term is taken
  const rs = await r.evaluate(() => {
    CATALOG.tools = CATALOG.tools.concat([{ id: 'zed', name: 'Zed', url: '' }]); delTool('zed');
    CATALOG.tools = CATALOG.tools.concat([{ id: 'zed', name: 'Zed', url: 'https://zed.example.mil/' }]);
    restoreTrash(CATALOG.trash.find(x => x.kind === 'tool').id);
    const zeds = CATALOG.tools.filter(t => t.name === 'Zed').map(t => t.id), toolGone = !CATALOG.trash.some(x => x.kind === 'tool');
    CATALOG.glossary.push({ term: 'Zqterm', meaning: 'first' }); delTerm('Zqterm'); CATALOG.glossary.push({ term: 'Zqterm', meaning: 'second' });
    restoreTrash(CATALOG.trash.find(x => x.kind === 'term').id);
    return { zeds, toolGone, termKept: CATALOG.trash.some(x => x.kind === 'term' && x.rec.meaning === 'first'), terms: CATALOG.glossary.filter(g => g.term === 'Zqterm').length };
  });
  ok(rs.zeds.length === 2 && new Set(rs.zeds).size === 2 && rs.toolGone, 'Restore puts a deleted tool back under a new id when its own was taken', JSON.stringify(rs));
  ok(rs.termKept && rs.terms === 1, 'a term whose term is taken stays in Recently deleted, and says so', JSON.stringify(rs));
  await r.reload();
  // Import › Replace: everything this page had and the file has not goes to Recently deleted; a newer file's empty list is empty
  const ir = await r.evaluate(() => {
    CATALOG.notices = [{ id: 'na', text: 'Open one', date: '2027-03-01' }, { id: 'nb', text: 'Done one', date: '2027-01-01', done: '2027-01-02' }];
    CATALOG.glossary = [{ term: 'MIPR', meaning: 'x' }]; CATALOG.posts = [{ id: 'pa', text: 'Post', date: '2026-12-01' }]; CATALOG.keydates = [{ id: 'ka', title: 'Q2', date: '2027-03-31' }];
    CATALOG.categories = CATALOG.categories.concat([{ id: 'mine', name: 'Mine only', blurb: '' }]);
    const t0 = CATALOG.tools.filter(t => t.name).length;
    IMP = { cat: normCatalog({ meta: { version: 'v1.20' }, categories: CATALOG.categories.filter(k => k.id !== 'mine'), items: CATALOG.items, notices: [], posts: [], keydates: [], glossary: [], tools: [] }), name: 'newer.html' };
    importReplace();
    const kinds = CATALOG.trash.map(x => x.kind);
    const out = { kinds, posts: CATALOG.posts.length, keydates: CATALOG.keydates.length, toolsTrashed: kinds.filter(k => k === 'tool').length, t0 };
    CATALOG.posts = [{ id: 'pb', text: 'Kept', date: '2026-12-01' }];
    IMP = { cat: normCatalog({ categories: CATALOG.categories, items: CATALOG.items }), name: 'old.html' };   // no version: before v1.7
    importReplace(); out.oldKeepsPosts = CATALOG.posts.length === 1;
    return out;
  });
  ok(['notice', 'term', 'post', 'keydate', 'section'].every(k => ir.kinds.includes(k)) && ir.kinds.filter(k => k === 'notice').length === 2 && ir.toolsTrashed === ir.t0 && ir.t0 > 0, 'Import › Replace sends taskers (done ones too), terms, sections, announcements, key dates and added tools to Recently deleted', JSON.stringify(ir));
  ok(ir.posts === 0 && ir.keydates === 0 && ir.oldKeepsPosts, 'Replace with a v1.14+ file that has none empties them; a file from before keeps this page’s', JSON.stringify(ir));
  await r.reload();
  // two people add different things whose names make the same id: the merge keeps both
  const mg = await r.evaluate(() => {
    const B = plainCat(), M = plainCat(), T = plainCat();
    M.items.push({ id: 'o-m-tool', name: 'O&M Tool', note: '', category: 'trackers', type: 'web', url: 'https://a.example.mil/' });
    T.items.push({ id: 'o-m-tool', name: 'O-M Tool', note: '', category: 'trackers', type: 'web', url: 'https://b.example.mil/' });
    M.categories.push({ id: 'o-m', name: 'O&M', blurb: '' }); M.items.push({ id: 'in-mine', name: 'In my O&M', note: '', category: 'o-m', type: 'web', url: '' });
    T.categories.push({ id: 'o-m', name: 'O-M', blurb: '' });
    M.tools.push({ id: 'cc-tool', name: 'CC Tool', url: '' }); T.tools.push({ id: 'cc-tool', name: 'CC-Tool', url: '' });
    M.items.push({ id: 'same', name: 'Same', note: 'mine', category: 'trackers', type: 'web', url: '' }); T.items.push({ id: 'same', name: 'Same', note: 'theirs', category: 'trackers', type: 'web', url: '' });
    const r = merge3(B, M, T), sec = r.cat.categories.find(k => k.name === 'O&M');
    return { links: r.cat.items.filter(c => /^O.M Tool$/.test(c.name)).length, secs: r.cat.categories.filter(k => /^O.M$/.test(k.name)).length,
      moved: !!sec && (r.cat.items.find(c => c.name === 'In my O&M') || {}).category === sec.id, tools: r.cat.tools.filter(x => /^CC.Tool$/.test(x.name || '')).length,
      ids: new Set(r.cat.items.map(c => c.id)).size === r.cat.items.length, conflicts: r.conflicts, same: r.cat.items.filter(c => c.name === 'Same').length };
  });
  ok(mg.links === 2 && mg.secs === 2 && mg.tools === 2 && mg.ids && mg.moved, 'two people adding different things whose names make one id: both are kept, and a section keeps its own links', JSON.stringify(mg));
  ok(mg.same === 1 && mg.conflicts.length === 1 && /link “Same”/.test(mg.conflicts[0]), 'the same thing added twice, differently, is still one, with mine kept and named', JSON.stringify(mg));
  // an added tool whose id the tool list later takes stays a tool of its own; one of the same name becomes its link
  const sh = await r.evaluate(() => { const a = normCatalog({ tools: [{ id: 'apex', name: 'My APEX notes', url: 'https://n.example.mil/' }] }).tools, b = normCatalog({ tools: [{ id: 'apex', name: 'APEX', url: 'https://apex.example.mil/' }] }).tools; return { a, b }; });
  ok(sh.a.length === 1 && sh.a[0].name === 'My APEX notes' && sh.a[0].id !== 'apex', 'an added tool that shares an id with a tool in the tool list keeps its name, under a new id', JSON.stringify(sh));
  ok(sh.b.length === 1 && sh.b[0].id === 'apex' && !sh.b[0].name && sh.b[0].url === 'https://apex.example.mil/', 'an added tool the tool list now has under the same name becomes that tool’s link', JSON.stringify(sh));
  // search marks never land inside the &amp; an & becomes
  const hm = await r.evaluate(() => { const q0 = S.q; S.q = 'amp'; const a = hl('O&M'); S.q = 'O&M'; const b = hl('O&M budget'); S.q = q0; return [a, b]; });
  ok(hm[0] === 'O&amp;M' && hm[1] === '<mark>O&amp;M</mark> budget', 'search marks the words as written, never the markup an & becomes', JSON.stringify(hm));
  // two taskers an older file gave one id tick apart
  ok(await r.evaluate(() => { const n = normCatalog({ notices: [{ text: 'Same', date: '2027-01-01' }, { text: 'Same', date: '2027-01-01' }, { id: 'n1', text: 'A', date: '2027-01-01' }, { id: 'n1', text: 'B', date: '2027-01-01' }] }).notices; return new Set(n.map(x => x.id)).size === 4; }), 'taskers that shared an id are given ids of their own');
  // Save asks the browser for this page's own file, never the one saved last from another copy
  const keys = await r.evaluate(async () => { const seen = [], g = IDB.get; IDB.get = async k => { seen.push(k); return null; }; await saveFile({ team: false }); IDB.get = g; return seen; });
  ok(keys.length && keys.every(k => k === 'page|file://' + team1), 'Save remembers the file per page address', JSON.stringify(keys));
  // the stylesheet: the dashed box when nothing matches is styled again
  await r.goto('file://' + team1); await r.fill('#q', 'zzzqqq nothing'); await r.press('#q', 'Enter');
  ok(await r.$eval('.empty', e => getComputedStyle(e).borderTopStyle === 'dashed'), 'Nothing matches has its dashed box (a stray line had swallowed the rule)');
  // a draw reads the pins once, not once per row
  const reads = await r.evaluate(() => { let n = 0; const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (k === 'sdash.pins') n++; return g.call(this, k); }; S.q = ''; draw(); Storage.prototype.getItem = g; return n; });
  ok(reads <= 2, 'a draw reads the pins once, not once per row', String(reads));
  await c9.close();
}
// v1.23 (Brad, 23 Dec 2026): click the jet and it flies at you and off the screen, then comes back; clicks around it still work
{
  const c10 = await b.newContext({ viewport: { width: 1366, height: 800 } }); const j = await c10.newPage(); j.on('pageerror', e => errs.push('jet: ' + e.message));
  await j.goto('file://' + ROOT + 'sustainment-dashboard.html');
  const box = await j.$eval('#jet', e => { const r = e.getBoundingClientRect(); return { x: r.right - 120, y: r.top + 60 }; });
  ok(await j.evaluate(({ x, y }) => document.elementFromPoint(x, y).id === 'jet', box), 'the jet can be clicked where nothing else sits over it');
  await j.mouse.click(box.x, box.y);
  ok(await j.evaluate(() => document.getElementById('jetfly').getAnimations().length === 1 && document.getElementById('jet').classList.contains('gone')), 'a click sends the jet off and empties its place');
  await j.waitForFunction(() => !document.getElementById('jetfly').getAnimations().length, null, { timeout: 5000 });
  ok(await j.$eval('#jetfly', e => getComputedStyle(e).opacity === '0'), 'once it has flown, the flyer is out of sight again');
  await j.waitForFunction(() => !document.getElementById('jet').classList.contains('gone'), null, { timeout: 6000 });
  ok(true, 'the flying jet leaves the page, and the jet comes back to the band');
  await j.click('#q'); ok(await j.evaluate(() => document.activeElement.id === 'q'), 'the search box beside the jet still takes a click');
  await j.click('.tabs [data-tab="files"]'); ok(await j.evaluate(() => S.tab === 'files'), 'the tabs under the jet still take a click');
  await j.setViewportSize({ width: 420, height: 800 });
  ok(await j.$eval('#jet', e => getComputedStyle(e).display === 'none'), 'no jet at phone width');
  await c10.close();
}
console.log('page errors:', errs.length ? errs : 'none'); await b.close();
if (failed || errs.length) { console.error(failed + ' FAILING, ' + errs.length + ' page error(s)'); process.exit(1); }
console.log('ALL PASSED');
