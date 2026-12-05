#!/usr/bin/env node
// Refresh the patch notes in research/patch-notes/topics/ from Blizzard's WoW Forever forums.
// Usage: NODE_USE_ENV_PROXY=1 node scripts/fetch-patch-notes.js [topic id ...]   (default: discover the topics)
//
// Blizzard posts Forever's changes on its Discourse forums, which serve every page as JSON as well:
//   search   <forum>/search.json?q=#<category> @<author> in:first      staff topics in the Forever categories
//   topic    <forum>/t/<id>.json, <forum>/t/<id>/posts.json?post_ids[]=  every post of a topic
// research/patch-notes/config.json says which categories and staff to search, and which topic titles count as patch
// notes (include_title / exclude_title, regular expressions; include_topics / exclude_topics override them by id).
//
// Only posts by Blizzard staff are read. A post is split into entries at each bold date ("December 4, 2026"): the
// hotfix thread is one long post with a dated section per day, and a reply per day. A post without a date is one
// entry, dated by when it was posted (Pacific time). Within an entry, a bold line or heading starts a section, and lists
// keep their nesting. Entries are merged with the topic's file, so a day Blizzard later trims from the post is kept.
// The GitHub workflow .github/workflows/patch-notes.yml runs this every few hours and redeploys when anything changed.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'research', 'patch-notes');
const TOPICS = path.join(DIR, 'topics');
const config = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const FORUM = config.forum.replace(/\/$/, '');
const ORIGIN = new URL(FORUM).origin;

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.status === 429 && attempt < 5) { await sleep(5000 * attempt); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 3) throw new Error(`${url}: ${e.message}`);
      await sleep(1000 * attempt);
    }
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- HTML -> tree. Discourse's "cooked" HTML is well formed, so a small tokenizer is enough.
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  : ENTITIES[e.toLowerCase()] ?? m));

function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
  for (const m of html.matchAll(re)) {
    const top = stack[stack.length - 1];
    if (m[4] != null || m[0] === '<') { top.children.push({ text: decode(m[4] ?? '<') }); continue; }
    if (!m[2]) continue; // comment
    const tag = m[2].toLowerCase();
    if (m[1]) { // closing tag: pop to the matching open tag, if there is one
      const i = stack.map((n) => n.tag).lastIndexOf(tag);
      if (i > 0) stack.length = i;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    const node = { tag, attrs, children: [] };
    top.children.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(node);
  }
  return root;
}

// ---- Inline content: runs of text, each a string or { text, b?, i?, href? }
const LISTS = new Set(['ul', 'ol']);
function runsOf(node, skipLists = true) {
  const out = [];
  const walk = (n, fmt) => {
    if (n.text != null) { out.push({ ...fmt, text: n.text }); return; }
    if (skipLists && LISTS.has(n.tag)) return;
    if (n.tag === 'br') { out.push({ ...fmt, text: ' ' }); return; }
    if (n.tag === 'img' || n.tag === 'script' || n.tag === 'style') return;
    const f = { ...fmt };
    if (n.tag === 'strong' || n.tag === 'b') f.b = true;
    if (n.tag === 'em' || n.tag === 'i') f.i = true;
    if (n.tag === 'a') {
      const href = n.attrs.href || '';
      if (/\banchor\b/.test(n.attrs.class || '') || href.startsWith('#')) return; // heading anchors
      if (href) f.href = href.startsWith('/') ? ORIGIN + href : href;
    }
    for (const c of n.children) walk(c, f);
  };
  for (const c of node.children) walk(c, {});
  // merge neighbours with the same formatting, collapse white space
  const merged = [];
  for (const r of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.b === r.b && prev.i === r.i && prev.href === r.href) prev.text += r.text;
    else merged.push({ ...r });
  }
  for (const r of merged) r.text = r.text.replace(/\s+/g, ' ');
  while (merged.length && !merged[0].text.trim()) merged.shift();
  while (merged.length && !merged[merged.length - 1].text.trim()) merged.pop();
  if (merged.length) { merged[0].text = merged[0].text.trimStart(); merged[merged.length - 1].text = merged[merged.length - 1].text.trimEnd(); }
  // white space only runs lose their formatting; plain runs are stored as strings
  return merged.map((r) => (!r.text.trim() || (!r.b && !r.i && !r.href) ? r.text : { text: r.text, ...(r.b ? { b: true } : {}), ...(r.i ? { i: true } : {}), ...(r.href ? { href: r.href } : {}) }))
    .reduce((acc, r) => (typeof r === 'string' && typeof acc[acc.length - 1] === 'string' ? (acc[acc.length - 1] += r, acc) : (acc.push(r), acc)), []);
}
const plain = (runs) => runs.map((r) => (typeof r === 'string' ? r : r.text)).join('').trim();
const allBold = (runs) => runs.length > 0 && runs.every((r) => (typeof r === 'string' ? !r.trim() : r.b && !r.href));

function listItems(list) {
  return list.children.filter((c) => c.tag === 'li').map((li) => {
    const items = li.children.filter((c) => LISTS.has(c.tag)).flatMap(listItems);
    return { runs: runsOf(li), ...(items.length ? { items } : {}) };
  }).filter((it) => it.runs.length || it.items);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE = new RegExp(`^(${MONTHS.join('|')}) (\\d{1,2}),? (\\d{4})$`);
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
function dateOf(text) {
  const m = text.replace(/[.:]$/, '').match(DATE);
  return m ? iso(m[3], MONTHS.indexOf(m[1]) + 1, m[2]) : null;
}
// The calendar date of a timestamp in Pacific time, where Blizzard's US team posts
const pacificDate = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(ts));

// The top-level parts of a post: { date } | { heading } | { p } | { ul }
function partsOf(html) {
  const parts = [];
  const visit = (n) => {
    if (n.text != null) { if (n.text.trim()) parts.push({ p: [n.text.replace(/\s+/g, ' ').trim()] }); return; }
    if (LISTS.has(n.tag)) { const items = listItems(n); if (items.length) parts.push({ ul: items }); return; }
    if (n.tag === 'hr' || n.tag === 'img' || n.tag === 'br') return;
    // a quote of another forum post is shown as a link to it, without the quoted text
    if (n.tag === 'aside' && /\bquote\b/.test(n.attrs.class || '')) {
      const title = findTag(n, 'div');
      const a = title && findTag(title, 'a');
      if (a && a.attrs.href) parts.push({ p: [{ text: plain(runsOf(a)) || a.attrs.href, href: a.attrs.href.startsWith('/') ? ORIGIN + a.attrs.href : a.attrs.href }] });
      return;
    }
    if (['div', 'aside', 'blockquote', 'details', 'section', 'article'].includes(n.tag)) {
      // a link preview (onebox) is shown as its link
      if (/onebox|video/.test(n.attrs.class || '')) {
        const a = findTag(n, 'a');
        const title = n.attrs['data-video-title'] || (a && plain(runsOf(a))) || '';
        if (a && a.attrs.href) parts.push({ p: [{ text: title || a.attrs.href, href: a.attrs.href }] });
        return;
      }
      n.children.forEach(visit);
      return;
    }
    const runs = runsOf(n);
    if (!runs.length) return;
    const text = plain(runs);
    const heading = /^h[1-6]$/.test(n.tag) || (n.tag === 'p' && allBold(runs) && text.length <= 80);
    const date = heading && dateOf(text);
    if (date) parts.push({ date });
    else if (heading) parts.push({ heading: text });
    else parts.push({ p: runs });
  };
  parseHtml(html).children.forEach(visit);
  return parts;
}
function findTag(n, tag) {
  for (const c of n.children || []) {
    if (c.tag === tag) return c;
    const f = findTag(c, tag);
    if (f) return f;
  }
  return null;
}

// A post's parts -> { preamble: [runs], entries: [{ date, intro: [runs], sections }] }. Sections: { title, blocks }.
function entriesOf(parts) {
  const preamble = [];
  const entries = [];
  let entry = null;
  let section = null;
  for (const part of parts) {
    if (part.date) {
      entry = { date: part.date, intro: [], sections: [] };
      entries.push(entry);
      section = null;
      continue;
    }
    if (!entry) { // before the first date
      if (part.p) preamble.push(part.p);
      if (part.heading) preamble.push({ heading: part.heading });
      if (part.ul) preamble.push({ ul: part.ul });
      continue;
    }
    if (part.heading) { section = { title: part.heading, blocks: [] }; entry.sections.push(section); continue; }
    if (!section) {
      if (part.p) { entry.intro.push(part.p); continue; }
      section = { title: null, blocks: [] };
      entry.sections.push(section);
    }
    section.blocks.push(part.p ? { p: part.p } : { ul: part.ul });
  }
  return { preamble, entries };
}

// A post with no dates: its parts as one entry, headings starting sections
function undatedEntry(parts, date) {
  return entriesOf([{ date }, ...parts]).entries[0];
}

const kindOf = (title) => (/hotfix/i.test(title) ? 'hotfixes' : /development notes/i.test(title) ? 'development-notes' : 'announcement');
const empty = (e) => !e.intro.length && !e.sections.some((s) => s.blocks.length);

async function postsOf(id) {
  const t = await get(`${FORUM}/t/${id}.json`);
  if (!t) return null;
  const posts = [...t.post_stream.posts];
  const have = new Set(posts.map((p) => p.id));
  const rest = t.post_stream.stream.filter((pid) => !have.has(pid));
  for (let i = 0; i < rest.length; i += 20) {
    const q = rest.slice(i, i + 20).map((pid) => `post_ids[]=${pid}`).join('&');
    const more = await get(`${FORUM}/t/${id}/posts.json?${q}`);
    posts.push(...(more?.post_stream?.posts || []));
    await sleep(300);
  }
  return { topic: t, posts: posts.sort((a, b) => a.post_number - b.post_number) };
}

// One topic -> its research file, merged with what the file already holds
async function topicFile(id, known) {
  const got = await postsOf(id);
  if (!got) { console.warn(`  topic ${id}: not found`); return null; }
  const { topic: t, posts } = got;
  const staff = posts.filter((p) => p.staff && p.cooked && !p.hidden && !p.deleted_at);
  if (!staff.length) { console.warn(`  topic ${id}: no staff posts`); return null; }
  const kind = kindOf(t.title);
  const byDate = new Map(); // date -> entry (with the post it came from)
  const add = (e, post, replace) => {
    e.post = post.post_number;
    const prev = byDate.get(e.date);
    if (!prev) { byDate.set(e.date, e); return; }
    if (replace) { byDate.set(e.date, e); return; }
    // the same day again: notes join the intro, new sections are added
    prev.intro.push(...e.intro);
    const titles = new Set(prev.sections.map((s) => JSON.stringify([s.title, s.blocks])));
    prev.sections.push(...e.sections.filter((s) => !titles.has(JSON.stringify([s.title, s.blocks]))));
  };
  // Dated posts first, the first post (edited as the running log) before the replies; then undated posts
  const parsed = staff.map((p) => ({ post: p, ...entriesOf(partsOf(p.cooked)) }));
  const dated = parsed.filter((x) => x.entries.length);
  for (const x of dated) {
    x.entries.forEach((e, i) => {
      // the post's own note ("Please note: ... the following changes went live") belongs to its first day
      if (i === 0) e.intro.unshift(...x.preamble.filter((r) => Array.isArray(r)));
      const prev = byDate.get(e.date);
      if (!prev) add(e, x.post, false);
      else { // the running log already has this day: keep only a note it lacks
        const seen = new Set(prev.intro.map((r) => JSON.stringify(r)));
        prev.intro.push(...e.intro.filter((r) => !seen.has(JSON.stringify(r))));
      }
    });
  }
  for (const x of parsed.filter((y) => !y.entries.length)) {
    const parts = partsOf(x.post.cooked);
    if (!parts.length) continue;
    const e = undatedEntry(parts, pacificDate(x.post.created_at));
    if (!empty(e)) add(e, x.post, false);
  }
  const prev = known.get(id);
  for (const e of prev?.entries || []) if (!byDate.has(e.date)) byDate.set(e.date, e); // kept from earlier fetches
  const entries = [...byDate.values()].filter((e) => !empty(e)).sort((a, b) => b.date.localeCompare(a.date))
    .map(({ date, post, intro, sections }) => ({ date, post, intro, sections }));
  const category = config.categories.find((c) => c === t.category_slug) || t.category_id;
  return {
    topic_id: t.id,
    title: t.title,
    url: `${FORUM}/t/${t.slug}/${t.id}`,
    kind,
    beta: /beta/i.test(t.title) || /beta/i.test(String(category)) || t.category_id === 349,
    author: staff[0].name || staff[0].username,
    created_at: t.created_at,
    entries,
  };
}

async function discover() {
  const include = new RegExp(config.include_title, 'i');
  const exclude = new RegExp(config.exclude_title, 'i');
  const found = new Map();
  for (const cat of config.categories) {
    for (const author of config.authors) {
      for (let page = 1; page <= 10; page++) {
        const q = encodeURIComponent(`#${cat} @${author} in:first order:latest_topic`);
        const res = await get(`${FORUM}/search.json?q=${q}&page=${page}`);
        const topics = res?.topics || [];
        for (const t of topics) found.set(t.id, t.title);
        await sleep(1000);
        if (!res?.grouped_search_result?.more_full_page_results || !topics.length) break;
      }
    }
  }
  const ids = [...found].filter(([id, title]) => config.include_topics.includes(id)
    || (!config.exclude_topics.includes(id) && include.test(title) && !exclude.test(title))).map(([id]) => id);
  for (const id of config.include_topics) if (!ids.includes(id)) ids.push(id);
  return ids;
}

(async () => {
  fs.mkdirSync(TOPICS, { recursive: true });
  const known = new Map();
  for (const f of fs.readdirSync(TOPICS).filter((x) => x.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(path.join(TOPICS, f), 'utf8'));
    known.set(d.topic_id, d);
  }
  const args = process.argv.slice(2).map(Number).filter(Boolean);
  const ids = args.length ? args : await discover();
  // Topics already saved are refreshed too, even when search no longer finds them
  for (const id of known.keys()) if (!args.length && !ids.includes(id) && !config.exclude_topics.includes(id)) ids.push(id);
  console.log(`${ids.length} topics`);
  let changed = 0;
  for (const id of ids) {
    const file = path.join(TOPICS, `${id}.json`);
    const data = await topicFile(id, known);
    await sleep(500);
    if (!data) continue;
    const json = JSON.stringify(data, null, 2) + '\n';
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (old !== json) { fs.writeFileSync(file, json); changed++; }
    console.log(`  ${old === json ? ' ' : old ? '~' : '+'} ${id} ${data.title} (${data.entries.length} ${data.entries.length === 1 ? 'entry' : 'entries'})`);
  }
  console.log(`${changed} file(s) changed`);
})().catch((e) => { console.error(e); process.exit(1); });
