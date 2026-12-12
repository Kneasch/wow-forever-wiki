// Builders for the JSON page model that src/pages/Doc.vue renders. Data modules (src/data) describe pages
// with these, and never write HTML.
//
// Inline content ("segs") is an array of segments, rendered by src/components/Rich.vue:
//   'plain text'
//   { link: 'Page title', cls?, text?, anchor? }   wiki link (text defaults to the title; anchor: a section id)
//   { ext: 'https://…', text, cls? }        external link (cls: e.g. an item quality colour)
//   { b: 'text' }                           bold
//   { i: 'text' }                           italic
//   { q: 'rare', text }                     text in an item quality colour
//   { icon: 'inv_ore_copper_01' }           18px item icon
//   { tag: 'New in Forever' }               small green tag
//   { unknown: true | 'text' }              "?" (or the text) in the not-known-yet style
//   { skill: 75 }                           skill-up colour bar for a required skill
//   { skill: 75 | null, levels: [y, g, grey] }   the same, with a recipe's own yellow, green and grey levels
//
// A page: { title, tab, infobox?, intro: [block], toc: bool, sections: [{ id, label, blocks: [block] }] }
// Blocks, rendered by src/components/Blocks.vue:
//   { p: segs }                             paragraph
//   { ul: [item] }, { ol: [item] }          lists; item: segs, or { segs, ul: [item] } with a nested list
//   { h3: segs, id? }                       sub-heading
//   { table: { head: [text], rows: [[cell]], cls?, rowAttrs? } }   cell: { segs, cls?, title? };
//                                           rowAttrs: HTML attributes per row, such as data-* for a page script
//   { filter: { name, label, options: [{ value, label, match, count, sub? }], note? } }
//                                           filter buttons for a page script (site/assets/filters.js): each option
//                                           shows the table rows whose data-<name> holds one of the words in match
//                                           (empty match: every row); sub indents an option under the one before
//   { gear: {...} }                         best in slot gear picker (src/data/gear.js, src/components/GearPicker.vue)
//   { map: zoneMap(...) }                   zone map with pins (src/lib/maps.js)
//   { key: 'skill' | 'rarity' }             colour keys
//   { tooltip: [line] }                     item tooltip (src/components/Tooltip.vue)
// Infobox: { name, image?, rows: [{ th, segs } | { sub: 'Database' }] }
//   image: { cls, label, src | null, placeholder? }
const { isBlank } = require('./wiki');

const link = (to, cls, text, anchor) => ({ link: to, ...(cls ? { cls } : {}), ...(text != null ? { text: String(text) } : {}), ...(anchor ? { anchor } : {}) });
const ext = (url, text, cls) => ({ ext: url, text: String(text), ...(cls ? { cls } : {}) });
const b = (text) => ({ b: String(text) });
const i = (text) => ({ i: String(text) });
const q = (quality, text) => ({ q: quality, text: String(text) });
const icon = (name) => ({ icon: name });
const tag = (text) => ({ tag: text });
const unknown = (text = true) => ({ unknown: text });
const skill = (req, levels) => ({ skill: req, ...(levels ? { levels } : {}) });

// A value, or "?" when it is missing
const val = (v) => (isBlank(v) ? [unknown()] : [String(v)]);
// Segment lists joined with a separator: join([[a], [b, c]]) -> [a, ', ', b, c]
const join = (parts, sep = ', ') => parts.flatMap((p, i) => (i ? [sep, ...p] : p));
// "a, b and c" for segment lists
const andList = (parts) => (parts.length < 2 ? parts.flat() : [...join(parts.slice(0, -1)), ' and ', ...parts[parts.length - 1]]);
const cell = (segs, cls, title) => ({ segs: [].concat(segs), ...(cls ? { cls } : {}), ...(title ? { title } : {}) });
const table = (head, rows, cls = 'wikitable', rowAttrs) => ({ table: { head, rows, cls, ...(rowAttrs ? { rowAttrs } : {}) } });
const section = (id, label, blocks) => ({ id, label, blocks: blocks.filter(Boolean) });

module.exports = { link, ext, b, i, q, icon, tag, unknown, skill, val, join, andList, cell, table, section };
