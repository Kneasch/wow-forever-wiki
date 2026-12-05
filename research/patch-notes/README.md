# Patch notes

Blizzard's WoW Forever patch notes, read from the official forums (`us.forums.blizzard.com/en/wow`). `src/data/patch-notes.js`
turns them into the Patch notes hub, a page per entry, the main page's "Latest patch notes" box and the
**Patch changes** section of class and dungeon pages.

## Keeping it up to date

`.github/workflows/patch-notes.yml` runs `node scripts/fetch-patch-notes.js` every three hours (and on demand from the
Actions tab). When a file here changes, it runs `npm run check`, commits to `main` and starts the Pages deploy. By hand:

```bash
NODE_USE_ENV_PROXY=1 node scripts/fetch-patch-notes.js            # find and refresh every topic (a few minutes)
NODE_USE_ENV_PROXY=1 node scripts/fetch-patch-notes.js 2403040    # refresh one topic
```

## Which posts

`config.json` says where to look:

- `categories`, `authors`: the script searches each category for topics each author started (Discourse search,
  `#<category> @<author> in:first`), then reads every post of those topics. Only posts by Blizzard staff are kept.
- `include_title` / `exclude_title`: regular expressions on the topic title that decide which topics are patch notes
  (hotfixes, development notes, tuning, adjustments, ...) and which are not (podcasts, maintenance, known issues, ...).
- `include_topics` / `exclude_topics`: topic ids that override the title rules. A topic that only links elsewhere
  (2360719, "Beta is Up - Development Notes Posted") is excluded.

Topics already saved are refreshed on every run, even when search no longer finds them.

## Files

`topics/<topic id>.json`, one per forum topic:

- `topic_id`, `title` (the forum's, which the hotfix thread changes every day), `url`, `kind` (`hotfixes`,
  `development-notes` or `announcement`, from the title), `beta`, `author`, `created_at`
- `entries[]`, newest first: `{ date, post, intro, sections }`
  - `date`: `YYYY-MM-DD`, from a bold date line in the post ("December 4, 2026"), or the day the post was made
    (Pacific time) for a post without one
  - `post`: the post number in the topic it came from
  - `intro`: paragraphs before the first heading
  - `sections[]`: `{ title, blocks }`, started by a heading or a bold line ("Classes", "Dungeons"); a block is
    `{ p: runs }` or `{ ul: [item] }`, item `{ runs, items? }` (lists keep their nesting)
  - runs: a string, or `{ text, b?, i?, href? }` for bold, italic and links

The hotfix thread is one post that Blizzard edits every day with a dated section per day, plus a reply per day. The
edited first post wins for a day both have; a reply's note for that day ("Please note: ... went live late") is added to
it. A day that is in the saved file but no longer on the forums is kept.

## On the pages

- Entry page titles: `Hotfixes (December 4, 2026)`, `Beta development notes (October 1, 2026)`, and an announcement's
  forum title (with the date added when the title has none). Entries with the same title share a page.
- Names of wiki pages are linked: a bold name ("Hunter", "Blackmaw Hold"), a quoted quest title, and a zone before a dash
  at the start of an item ("Durotar - ...").
- `changesFor(name)` collects, from every entry, the items under a bold `name` and sections titled `name`; class and dungeon
  pages show the newest 12 entries.
