#!/usr/bin/env python3
"""Fill every profession's recipes, crafting materials and camp features from the WoW Forever client tables.

Usage:  python3 scripts/fetch-recipes.py                       (latest Forever build on wago.tools)
        python3 scripts/fetch-recipes.py --build 1.60.1.71309
        python3 scripts/fetch-recipes.py --no-tooltips          (skip the Wowhead calls: no new icons or drop sources)
Then:   NODE_USE_ENV_PROXY=1 node scripts/fetch-professions.js  (fills the new materials' and camp features' fields)

What comes from where:
  Client tables (https://wago.tools/db2/<table>?build=<build>, product "wowf"), authoritative for:
    SkillLine, SkillLineAbility  which spells belong to a profession, and the skill-up thresholds:
                                 TrivialSkillLineRankLow is where a recipe turns yellow, TrivialSkillLineRankHigh
                                 where it turns grey; green is halfway (as Wowhead shows it)
    SpellName                    recipe names
    SpellReagents                reagents and counts
    SpellEffect                  the created item (effect 24) and how many
    SpellCastingRequirements,
    SpellFocusObject             the object needed nearby (Anvil, Forge, Cooking Fire ...)
    SpellTotems                  tools needed in the bags (Blacksmith Hammer, Mining Pick ...)
    ItemEffect, ItemXItemEffect  which recipe item (Pattern:, Plans:, Formula: ...) teaches a recipe
    ItemSparse, Item             item names, quality, required skill of recipe items, item class
  Wowhead Forever tooltip API (https://nether.wowhead.com/forever/tooltip/<type>/<id>):
    item and spell icons, and "Dropped by" and reputation requirements of recipe items.

The client does not say what skill a trainer recipe needs: required_skill is set only for recipes taught by an
item (the item's RequiredSkillRank) or learned with the profession (1). Hand-written required_skill values in
a file are kept when the client has none (Mining's Smelting, with skill_basis "classic").

The Forever client is built on the same code as Season of Discovery and still holds its recipes. Spells with IDs
400000-1239999 are Season of Discovery's and are left out, except camp features (items 279900-279999), which
are Forever's. Recipes whose created item is not in the client are left out too.

Each profession file gets:
  recipes[]    every recipe (camp features excluded), basis "client"
  materials[]  production professions only: every reagent that is a trade good or reagent and is not already a
               material of another file, given to the profession whose recipes use it most. Skinning gets the leather, hide and scale nobody crafts.
  camp[]       camp features (recipes that create items 279900-279999) not already in the file
Item icons go into research/icons.json and site/assets/icons/, as fetch-professions.js does.
"""
import argparse
import concurrent.futures
import csv
import io
import json
import os
import re
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DIR = os.path.join(ROOT, 'research', 'professions')
ICON_MAP = os.path.join(ROOT, 'research', 'icons.json')
ICON_DIR = os.path.join(ROOT, 'site', 'assets', 'icons')
WAGO = 'https://wago.tools'
API = 'https://nether.wowhead.com/forever/tooltip'
UA = {'User-Agent': 'Mozilla/5.0 (wow-forever-wiki fetch-recipes)'}  # wago.tools refuses Python's default
QUALITY = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary']
CAMP_ITEMS = range(279900, 280000)
SOD_SPELLS = range(400000, 1240000)
FOREVER_SPELL = 1240000
FOREVER_ITEM = 248000

# Material kinds, from the item's class and subclass (class 7 is Trade Goods)
# Skinned from creatures in Classic (WoW Forever adds Fel Hide, Fel Leather and the scarce Pristine materials)
SKINNED = {
    'Ruined Leather Scraps', 'Light Leather', 'Light Hide', 'Medium Leather', 'Medium Hide', 'Heavy Leather', 'Heavy Hide',
    'Thick Leather', 'Thick Hide', 'Rugged Leather', 'Rugged Hide', 'Scorpid Scale', 'Heavy Scorpid Scale', 'Turtle Scale',
    'Worn Dragonscale', 'Green Dragonscale', 'Blue Dragonscale', 'Black Dragonscale', 'Red Dragonscale', 'Deviate Scale',
    'Perfect Deviate Scale', 'Devilsaur Leather', 'Warbear Leather', 'Frostsaber Leather', 'Chimera Leather', 'Core Leather',
    'Scale of Onyxia', 'Primal Bat Leather', 'Primal Tiger Leather', 'Light Silithid Carapace', 'Heavy Silithid Carapace',
    'Fel Hide', 'Fel Leather', 'Pristine Leather', 'Pristine Hide', 'Pristine Scale',
}
KIND_OWNER = {'cloth': 'Tailoring', 'leather': 'Leatherworking', 'metal': 'Blacksmithing', 'enchanting': 'Enchanting', 'meat': 'Cooking', 'part': 'Engineering', 'herb': 'Alchemy'}
TRADE_KIND = {5: 'cloth', 6: 'leather', 7: 'metal', 8: 'meat', 9: 'herb', 10: 'elemental', 12: 'enchanting', 1: 'part', 11: 'other', 0: 'other', 2: 'part', 3: 'part'}


def get(url, binary=False):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
                return data if binary else data.decode('utf-8')
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err = e
        except Exception as e:  # noqa: BLE001 - retry network errors
            err = e
    print(f'  failed {url}: {err}')
    return None


def table(name, build):
    return list(csv.DictReader(io.StringIO(get(f'{WAGO}/db2/{name}/csv?build={build}'))))


def tooltip(kind, id_):
    t = get(f'{API}/{kind}/{id_}')
    try:
        d = json.loads(t) if t else None
    except ValueError:
        return None
    return None if not d or d.get('error') else d


def text(html):
    return re.sub(r'<[^>]+>', '\n', html).replace('&nbsp;', ' ').replace('&amp;', '&').replace('&quot;', '"')


def recipe_item_extra(d):
    """Drop source and reputation from a recipe item's tooltip."""
    t = text(d['tooltip'])
    by = re.search(r'Dropped by: ([^\n]+)', t)
    pct = re.search(r'Drop Chance: ([\d.]+)%', t)
    rep = re.search(r'Requires ([A-Z][^\n]+?) - (Friendly|Honored|Revered|Exalted)', t)
    return {
        'dropped_by': {'npc': by.group(1).strip(), 'drop_chance_pct': float(pct.group(1)) if pct else None} if by else None,
        'reputation': {'faction': rep.group(1).strip(), 'standing': rep.group(2)} if rep else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--build', help='Forever client build (default: latest on wago.tools)')
    ap.add_argument('--no-tooltips', action='store_true')
    args = ap.parse_args()
    build = args.build or json.loads(get(f'{WAGO}/api/builds'))['wowf'][0]['version']
    print(f'Forever build {build}')

    skill_lines = {int(r['ID']): r['DisplayName_lang'] for r in table('SkillLine', build)}
    spell_names = {int(r['ID']): r['Name_lang'] for r in table('SpellName', build)}
    items = {int(r['ID']): r for r in table('ItemSparse', build)}
    item_class = {int(r['ID']): (int(r['ClassID']), int(r['SubclassID'])) for r in table('Item', build)}
    reagents = {}
    for r in table('SpellReagents', build):
        reagents[int(r['SpellID'])] = [(int(r[f'Reagent_{i}']), int(r[f'ReagentCount_{i}'])) for i in range(8) if r[f'Reagent_{i}'] not in ('0', '')]
    creates = {}
    for r in table('SpellEffect', build):
        if r['Effect'] == '24' and r['EffectItemType'] != '0':
            creates[int(r['SpellID'])] = (int(r['EffectItemType']), max(1, round(float(r['EffectBasePointsF'] or 1))))
    focus_names = {int(r['ID']): r['Name_lang'] for r in table('SpellFocusObject', build)}
    focus = {int(r['SpellID']): focus_names.get(int(r['RequiresSpellFocus'])) for r in table('SpellCastingRequirements', build) if r['RequiresSpellFocus'] != '0'}
    tools = {int(r['SpellID']): [int(r[k]) for k in ('Totem_0', 'Totem_1') if r[k] not in ('0', '')] for r in table('SpellTotems', build)}
    effects = {int(r['ID']): r for r in table('ItemEffect', build)}
    taught_by = {}  # spell -> [recipe item ids]
    for r in table('ItemXItemEffect', build):
        e = effects.get(int(r['ItemEffectID']))
        if e and e['TriggerType'] == '6':
            taught_by.setdefault(int(e['SpellID']), []).append(int(r['ItemID']))
    sla = table('SkillLineAbility', build)

    def item_name(i):
        return items[i]['Display_lang'] if i in items else None

    def quality(i):
        return QUALITY[int(items[i]['OverallQualityID'])] if i in items else None

    index = json.load(open(os.path.join(DIR, 'index.json')))
    order = [p for g in index['groups'] for p in g['professions'] if p['file']]
    files = {p['name']: os.path.join(DIR, p['file']) for p in order}
    data = {name: json.load(open(f)) for name, f in files.items()}

    # ----- Recipes and camp features per profession -----
    rank_names = {p['name'] for p in order} | {'Smelting', 'Find Minerals', 'Find Herbs', 'Find Fish', 'Basic Campfire', 'Disenchant'}
    recipes_of = {}
    camp_of = {}
    for name in data:
        rows = [r for r in sla if skill_lines.get(int(r['SkillLine'])) == name]
        recipes, camp = {}, []
        for r in rows:
            spell = int(r['Spell'])
            made = creates.get(spell)
            if made and made[0] not in items:
                continue  # its item is not in the Forever client
            is_camp = bool(made and made[0] in CAMP_ITEMS)
            if spell in SOD_SPELLS and not is_camp:
                continue
            nm = spell_names.get(spell) or (item_name(made[0]) if made else None)
            if not nm or nm in rank_names:
                continue
            low, high = int(r['TrivialSkillLineRankLow']), int(r['TrivialSkillLineRankHigh'])
            if not made and low == 0 and high == 0:
                continue  # abilities such as Tanning, not recipes
            if any((item_name(i) or '').startswith('DEPRECATED') for i, _ in reagents.get(spell, [])):
                continue  # cut content, such as Crystal Infused Bandage
            teachers = sorted(i for i in taught_by.get(spell, []) if i in items)
            if is_camp:
                camp.append({'spell_id': spell, 'placed_item_id': made[0], 'blueprint_item_id': teachers[0] if teachers else made[0],
                             'kind': 'blueprint' if teachers else 'item', 'required_skill': low or None})
                continue
            req = None
            basis = None
            if teachers:
                req = int(items[teachers[0]]['RequiredSkillRank']) or None
                basis = 'recipe item'
            elif int(r['MinSkillLineRank']) > 1:
                req, basis = int(r['MinSkillLineRank']), 'client'
            elif r['AcquireMethod'] == '1':
                req, basis = 1, 'learned with the profession'
            yellow = max(low, req or 0)
            levels = [req, yellow, (yellow + high) // 2, high] if high else None
            rec = {
                'spell_id': spell,
                'name': nm,
                'required_skill': req,
                'skill_basis': basis,
                'skill_levels': levels,
                'learned': 'item' if teachers else 'profession' if r['AcquireMethod'] == '1' else 'trainer',
                'recipe_items': [{'item_id': i, 'name': item_name(i), 'quality': quality(i)} for i in teachers],
                'reagents': [{'name': item_name(i), 'item_id': i, 'count': n} for i, n in reagents.get(spell, [])],
                'creates': {'name': item_name(made[0]), 'item_id': made[0], 'count': made[1], 'quality': quality(made[0])} if made else None,
                'focus': focus.get(spell),
                'tools': [{'name': item_name(t), 'item_id': t} for t in tools.get(spell, []) if t in items],
                'new_in_forever': spell >= FOREVER_SPELL or bool(made and made[0] >= FOREVER_ITEM),
                'basis': 'client',
            }
            # Two skill-line rows for one spell: keep the first
            recipes.setdefault(spell, rec)
        recipes_of[name] = sorted(recipes.values(), key=lambda x: ((x['required_skill'] if x['required_skill'] is not None else (x['skill_levels'] or [0, 0])[1]), x['name']))
        camp_of[name] = camp
        print(f'{name}: {len(recipes_of[name])} recipes, {len(camp)} camp features')

    # ----- Materials: reagents that are trade goods, owned by the first profession that lists them -----
    owned = {m['item_id'] for d in data.values() for m in d.get('materials', [])}
    new_materials = {name: [] for name in data}
    # Skinning: leather, hide and scale (class 7, subclass 6) that some recipe uses, except what Leatherworking
    # makes from them (cured hides) and the salt, dye and thread in the same subclass. skinned: true marks what
    # comes from skinning in Classic (SKINNED); the rest of the subclass drops from creatures or quests.
    used = {x['item_id'] for rs in recipes_of.values() for r in rs for x in r['reagents']}
    if 'Skinning' in data:
        for i in sorted(used):
            nm = item_name(i) or ''
            if item_class.get(i) == (7, 6) and i not in owned and not re.search(r'Cured|Enchanted|Salt|Dye|Thread|Kit|Refined', nm):
                new_materials['Skinning'].append({'item_id': i, 'kind': 'leather', 'skinned': nm in SKINNED})
                owned.add(i)

    # Every other trade good or reagent goes to the profession its kind belongs to when that profession uses it
    # (cloth: Tailoring), otherwise to the profession whose recipes use it most (ties: hub order)
    uses = {}
    prof_order = list(data)
    for name in data:
        if data[name].get('kind') != 'production' and name not in ('Cooking', 'First Aid'):
            continue
        for r in recipes_of[name]:
            for x in r['reagents']:
                uses.setdefault(x['item_id'], {}).setdefault(name, 0)
                uses[x['item_id']][name] += 1
    for i in sorted(uses):
        cls = item_class.get(i)
        if i in owned or not cls:
            continue
        if cls[0] == 7:
            kind = TRADE_KIND.get(cls[1], 'other')
        elif cls in ((15, 1), (15, 0)) or cls[0] == 5:
            kind = 'reagent'
        else:
            continue  # potions, gear and the like used as reagents get no material page
        natural = KIND_OWNER.get(kind)
        owner = natural if natural in uses[i] else max(uses[i].items(), key=lambda kv: (kv[1], -prof_order.index(kv[0])))[0]
        new_materials[owner].append({'item_id': i, 'kind': kind})
        owned.add(i)

    # ----- Tooltips: icons for every item and enchant spell shown, sources of recipe items -----
    icons = json.load(open(ICON_MAP)) if os.path.exists(ICON_MAP) else {}
    extra = {}
    if not args.no_tooltips:
        want_items = set()
        want_spells = set()
        recipe_items = set()
        for rs in recipes_of.values():
            for r in rs:
                want_items.update(x['item_id'] for x in r['reagents'])
                if r['creates']:
                    want_items.add(r['creates']['item_id'])
                else:
                    want_spells.add(r['spell_id'])
                for x in r['recipe_items']:
                    recipe_items.add(x['item_id'])
        todo = [('item', i) for i in sorted((want_items - {int(k) for k in icons}) | recipe_items)] + [('spell', s) for s in sorted(want_spells)]
        print(f'Reading {len(todo)} tooltips')
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            for (kind, i), d in zip(todo, pool.map(lambda t: tooltip(*t), todo)):
                if not d:
                    continue
                if kind == 'item':
                    if d.get('icon'):
                        icons[str(i)] = d['icon']
                    if i in recipe_items:
                        extra[i] = recipe_item_extra(d)
                else:
                    extra[('spell', i)] = d.get('icon')
    for rs in recipes_of.values():
        for r in rs:
            r['icon'] = icons.get(str(r['creates']['item_id'])) if r['creates'] else extra.get(('spell', r['spell_id']))
            for x in r['recipe_items']:
                x.update(extra.get(x['item_id'], {}))

    # ----- Write -----
    for name, d in data.items():
        old = {r['spell_id']: r for r in d.get('recipes', [])}
        recipes = []
        for r in recipes_of[name]:
            prev = old.get(r['spell_id'])
            if r['required_skill'] is None and prev and prev.get('required_skill') is not None:
                r['required_skill'], r['skill_basis'] = prev['required_skill'], prev.get('skill_basis')
                r['skill_levels'][0] = r['required_skill']
                r['skill_levels'][1] = max(r['skill_levels'][1], r['required_skill'])
                r['skill_levels'][2] = (r['skill_levels'][1] + r['skill_levels'][3]) // 2
            if prev and prev.get('description'):
                r['description'] = prev['description']
            # Without tooltips (--no-tooltips, or a failed request) keep what an earlier run fetched
            if prev and not r.get('icon') and prev.get('icon'):
                r['icon'] = prev['icon']
            prev_items = {x['item_id']: x for x in (prev or {}).get('recipe_items', [])}
            for x in r['recipe_items']:
                for k in ('dropped_by', 'reputation'):
                    if k not in x and k in prev_items.get(x['item_id'], {}):
                        x[k] = prev_items[x['item_id']][k]
            recipes.append(r)
        d['recipes'] = recipes
        # Recipes guides described before the client had them, now found: drop them from recipes_unresearched
        made = {r['creates']['item_id'] for r in recipes if r['creates']}
        if d.get('recipes_unresearched'):
            d['recipes_unresearched'] = [r for r in d['recipes_unresearched'] if r.get('creates_item_id') not in made]
        for m in new_materials[name]:
            if m['item_id'] >= FOREVER_ITEM:
                m['new_in_forever'] = True
            if (item_name(m['item_id']) or '').startswith('Pristine '):
                m['scarce'] = True
        d.setdefault('materials', []).extend(new_materials[name])
        have = {c.get('placed_item_id') for c in d.setdefault('camp', [])}
        for c in camp_of[name]:
            if c['placed_item_id'] not in have:
                d['camp'].append({k: v for k, v in c.items() if k != 'spell_id'})
        d['recipes_build'] = build
        with open(files[name], 'w') as f:
            f.write(re.sub(r'\[\n\s+([\d.]+|null),\n\s+([\d.]+),\n\s+([\d.]+),\n\s+([\d.]+)\n\s+\]', r'[\1, \2, \3, \4]',
                           re.sub(r'\[\n\s+([\d.]+),\n\s+([\d.]+)\n\s+\]', r'[\1, \2]', json.dumps(d, indent=2, ensure_ascii=False))) + '\n')
    with open(ICON_MAP, 'w') as f:
        f.write(json.dumps(dict(sorted(icons.items(), key=lambda kv: int(kv[0]))), indent=2) + '\n')

    os.makedirs(ICON_DIR, exist_ok=True)
    shown = {r['icon'] for rs in recipes_of.values() for r in rs if r['icon']}
    shown |= {icons[str(x['item_id'])] for rs in recipes_of.values() for r in rs for x in r['reagents'] if str(x['item_id']) in icons}
    missing = sorted(i for i in shown if not os.path.exists(os.path.join(ICON_DIR, i + '.jpg')))

    def download(icon):
        img = get(f'https://wow.zamimg.com/images/wow/icons/large/{icon}.jpg', binary=True)
        if img:
            with open(os.path.join(ICON_DIR, icon + '.jpg'), 'wb') as f:
                f.write(img)
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        list(pool.map(download, missing))
    print(f'Downloaded {len(missing)} icon images')


if __name__ == '__main__':
    main()
