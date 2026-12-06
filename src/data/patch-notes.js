// Patch notes: the Patch notes hub (every entry, newest first, by month) and a page per entry, from
// research/patch-notes/topics/ (written by scripts/fetch-patch-notes.js, which a GitHub workflow runs every few hours).
// An entry is one day of a hotfix thread, one Beta build's development notes, or one staff announcement.
// Class and dungeon pages show their own changes with changesFor().
const fs = require('fs');
const path = require('path');
const { RESEARCH } = require('./research');
const D = require('../lib/doc');
const { plural } = require('../lib/wiki');

const DIR = path.join(RESEARCH, 'patch-notes', 'topics');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
const monthOf = (iso) => { const [y, m] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const KIND = { hotfixes: 'Hotfixes', 'development-notes': 'Development notes', announcement: 'Announcement' };
const plain = (runs) => runs.map((r) => (typeof r === 'string' ? r : r.text)).join('').trim();
const allBold = (runs) => runs.length > 0 && runs.every((r) => (typeof r === 'string' ? !r.trim() : r.b && !r.href));
const anchor = (text) => text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Changes';

// "Alterac Valley Adjustments - November 25" -> "Alterac Valley Adjustments"
const baseTitle = (t) => t.replace(/\s*[-–—:]\s*(?:Updated\s+)?(?:\w+\.? \d{1,2}(?:\s*[,&]\s*\d{1,2})*(?:,? \d{4})?)\s*$/i, '').replace(/^WoW:? Forever\s+/i, '').trim();

function entryTitle(topic, date) {
  const when = longDate(date);
  if (topic.kind === 'hotfixes') return `${topic.beta ? 'Beta hotfixes' : 'Hotfixes'} (${when})`;
  if (topic.kind === 'development-notes') return `${topic.beta ? 'Beta development notes' : 'Development notes'} (${when})`;
  // an announcement keeps its forum title, unless it has several entries or the title has no date to tell it apart
  if (topic.entries.length === 1 && baseTitle(topic.title) !== topic.title) return topic.title.replace(/^WoW:? Forever\s+/i, '');
  return `${baseTitle(topic.title)} (${when})`;
}

// Every entry, newest first. Two topics giving the same title on the same day (two hotfix threads) share one page.
let ENTRIES = null;
function entries() {
  if (ENTRIES) return ENTRIES;
  const topics = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))) : [];
  const byTitle = new Map();
  for (const t of topics) {
    for (const e of t.entries) {
      const title = entryTitle(t, e.date);
      const src = { topic: t.title, url: e.post > 1 ? `${t.url}/${e.post}` : t.url, author: t.author };
      const prev = byTitle.get(title);
      if (prev) { prev.intro.push(...e.intro); prev.sections.push(...e.sections); prev.sources.push(src); continue; }
      byTitle.set(title, { title, date: e.date, kind: t.kind, beta: !!t.beta, intro: [...e.intro], sections: [...e.sections], sources: [src] });
    }
  }
  ENTRIES = [...byTitle.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  return ENTRIES;
}

// ---- Forum text -> page segments. Names of wiki pages are linked: a bold name ("Blackmaw Hold"), a quoted quest
// title ("“The Great Masquerade.”") and a zone before a dash at the start of an item ("Durotar - Fixed ...").
function segsOf(runs, titles) {
  const out = [];
  runs.forEach((r, n) => {
    const run = typeof r === 'string' ? { text: r } : r;
    if (run.href) { out.push(D.ext(run.href, run.text)); return; }
    if (run.b && titles.has(run.text.trim())) { out.push(D.link(run.text.trim())); return; }
    if (run.b) { out.push(D.b(run.text)); return; }
    if (run.i) { out.push(D.i(run.text)); return; }
    let text = run.text;
    const zone = n === 0 && text.match(/^([A-Z][^-–]{1,40}?) [-–] /);
    if (zone && titles.has(zone[1])) { out.push(D.link(zone[1])); text = text.slice(zone[1].length); }
    let last = 0;
    for (const m of text.matchAll(/([“"])([^”"]{2,80}?)([.,!?]?)([”"])/g)) {
      if (!titles.has(m[2])) continue;
      out.push(text.slice(last, m.index) + m[1], D.link(m[2]), m[3] + m[4]);
      last = m.index + m[0].length;
    }
    out.push(text.slice(last));
  });
  return out.filter((s) => s !== '');
}
const itemOf = (node, titles) => (node.items ? { segs: segsOf(node.runs, titles), ul: node.items.map((x) => itemOf(x, titles)) } : segsOf(node.runs, titles));

// A section's blocks. A top-level item that is only a bold name with a list under it ("Hunter", "Blackmaw Hold")
// becomes a sub-heading over its list.
function blocksOf(blocks, titles, ids) {
  const out = [];
  let list = null;
  for (const bl of blocks) {
    if (bl.p) { list = null; out.push({ p: segsOf(bl.p, titles) }); continue; }
    for (const node of bl.ul) {
      if (node.items && allBold(node.runs)) {
        let id = anchor(plain(node.runs));
        while (ids.has(id)) id += '_';
        ids.add(id);
        out.push({ h3: segsOf(node.runs, titles), id });
        list = { ul: [] };
        out.push(list);
        list.ul.push(...node.items.map((x) => itemOf(x, titles)));
        list = null;
        continue;
      }
      if (!list) { list = { ul: [] }; out.push(list); }
      list.ul.push(itemOf(node, titles));
    }
  }
  return out;
}

const countChanges = (nodes) => nodes.reduce((n, x) => n + (x.items ? countChanges(x.items) : 1), 0);
const changeCount = (e) => e.sections.reduce((n, s) => n + s.blocks.reduce((m, bl) => m + (bl.ul ? countChanges(bl.ul) : 0), 0), 0);
const sectionNames = (e) => [...new Set(e.sections.filter((s) => s.blocks.length).map((s) => s.title).filter(Boolean))];

/**
 * The changes to one subject (a class, a dungeon), newest first, as list items for its page: in every entry, the items
 * under a bold "<name>" and the sections titled "<name>". Empty when no entry names it.
 */
function changesFor(name, { limit = 12 } = {}) {
  const found = [];
  for (const e of entries()) {
    const items = [];
    const walk = (nodes) => {
      for (const x of nodes) {
        if (x.items && allBold(x.runs) && plain(x.runs) === name) items.push(...x.items);
        else if (x.items) walk(x.items);
      }
    };
    for (const s of e.sections) {
      if (s.title === name) for (const bl of s.blocks) { if (bl.ul) items.push(...bl.ul); else items.push({ runs: bl.p }); }
      else for (const bl of s.blocks) if (bl.ul) walk(bl.ul);
    }
    if (items.length) found.push({ segs: [D.link(e.title)], ul: items.map((x) => itemOf(x, new Set())) });
  }
  return { items: found.slice(0, limit), more: Math.max(0, found.length - limit) };
}

/** A "Patch changes" section for a page about `name`, or null when no patch notes mention it. */
function patchSection(name) {
  const { items, more } = changesFor(name);
  if (!items.length) return null;
  return D.section('Patch_changes', 'Patch changes', [
    { p: [`Changes to ${name} in Blizzard's patch notes, newest first. See `, D.link('Patch notes'), ' for every change.'] },
    { ul: items },
    more && { p: [`${plural(more, 'older entry', 'older entries')} also mention ${name}: see `, D.link('Patch notes'), '.'] },
  ]);
}

// Titles of every other page, for linking names in the notes (computed once: it renders nothing, but reads everything)
let TITLES = null;
function titles() {
  if (!TITLES) {
    const { collectPages } = require('../build/render');
    TITLES = new Set(collectPages({ sources: ['zones', 'professions', 'classes', 'talents', 'dungeons', 'quests', 'riding', 'camping'] }).map((p) => p.title));
  }
  return TITLES;
}

function pages() {
  const all = entries();
  if (!all.length) return [];
  const names = titles();
  const Doc = require('../pages/Doc.vue');
  const chrono = [...all].reverse();

  const entryPages = all.map((e) => {
    const i = chrono.indexOf(e);
    const older = chrono[i - 1];
    const newer = chrono[i + 1];
    const ids = new Set(['Sources']);
    const intro = [];
    const sections = [];
    for (const s of e.sections.filter((x) => x.blocks.length)) {
      if (!s.title) { intro.push(...blocksOf(s.blocks, names, ids)); continue; }
      let id = anchor(s.title);
      while (ids.has(id)) id += '_';
      ids.add(id);
      sections.push(D.section(id, s.title, blocksOf(s.blocks, names, ids)));
    }
    const kind = KIND[e.kind] + (e.beta ? ' (Beta)' : '');
    return {
      title: e.title,
      component: Doc,
      searchNote: longDate(e.date),
      props: {
        title: e.title, tab: 'Patch notes', toc: sections.length > 2,
        infobox: {
          name: e.title,
          rows: [
            { th: 'Type', segs: [kind] },
            { th: 'Date', segs: [longDate(e.date)] },
            { th: 'Posted by', segs: [[...new Set(e.sources.map((s) => s.author))].join(', ')] },
            { th: 'Changes', segs: [String(changeCount(e))] },
            { sub: 'Patch notes' },
            ...(older ? [{ th: 'Previous', segs: [D.link(older.title)] }] : []),
            ...(newer ? [{ th: 'Next', segs: [D.link(newer.title)] }] : []),
            { th: 'All', segs: [D.link('Patch notes')] },
          ],
        },
        intro: [
          { p: [`${kind === 'Announcement' ? 'A WoW Forever announcement' : `WoW Forever ${kind.toLowerCase()}`} posted by Blizzard on ${longDate(e.date)}. The text below is Blizzard's, with links to wiki pages added.`] },
          ...e.intro.map((runs) => ({ p: segsOf(runs, names) })),
          ...intro,
        ],
        sections: [
          ...sections,
          D.section('Sources', 'Source', [{ ul: e.sources.map((s) => [D.ext(s.url, s.topic), ' on the official forums']) }]),
        ],
      },
    };
  });

  // The hub: a table per month
  const months = [];
  for (const e of all) {
    const label = monthOf(e.date);
    if (!months.length || months[months.length - 1].label !== label) months.push({ label, entries: [] });
    months[months.length - 1].entries.push(e);
  }
  const latest = all[0];
  const hub = {
    title: 'Patch notes',
    component: Doc,
    props: {
      title: 'Patch notes', tab: 'Guide', toc: true,
      infobox: {
        name: 'Patch notes',
        image: { cls: 'item-icon', label: 'Patch notes icon', src: '/assets/icons/inv_misc_note_01.jpg' },
        rows: [
          { th: 'Latest', segs: [D.link(latest.title)] },
          { th: 'Entries', segs: [String(all.length)] },
          { th: 'Since', segs: [longDate(chrono[0].date)] },
          { th: 'Source', segs: [D.ext('https://us.forums.blizzard.com/en/wow/c/wow-forever/346', 'Official forums')] },
        ],
      },
      intro: [
        { p: [D.b('Patch notes'), ' lists every change Blizzard has announced for WoW Forever: the daily hotfixes, the Beta development notes and staff announcements such as class tuning, newest first. Each entry has its own page with the full notes.'] },
        { p: ['The list updates itself: every few hours the wiki reads Blizzard\'s posts on the official forums and rebuilds when there is something new. Class and dungeon pages show their own changes in a ', D.b('Patch changes'), ' section.'] },
        { p: ['Latest: ', D.link(latest.title), sectionNames(latest).length ? ` (${sectionNames(latest).join(', ')})` : '', '.'] },
      ],
      sections: months.map((m) => D.section(anchor(m.label), m.label, [
        D.table(['Date', 'Patch notes', 'Type', 'Changes to'], m.entries.map((e) => [
          D.cell([longDate(e.date)], 'nowrap'),
          D.cell([D.link(e.title)]),
          D.cell([KIND[e.kind] + (e.beta ? ' (Beta)' : '')]),
          D.cell([sectionNames(e).join(', ') || '–', ...(changeCount(e) ? [` (${plural(changeCount(e), 'change')})`] : [])]),
        ])),
      ])),
    },
  };
  return [hub, ...entryPages];
}

/** The newest entries, for the main page */
const latest = (n = 5) => entries().slice(0, n).map((e) => ({ title: e.title, date: longDate(e.date), kind: KIND[e.kind], about: sectionNames(e).slice(0, 4).join(', ') }));

module.exports = { pages, changesFor, patchSection, latest };
