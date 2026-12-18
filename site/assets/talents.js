// Talent calculator (/w/Talent_calculator and each class page), in the browser. The page has the trees as static HTML
// (src/components/TalentCalc.vue); this script shows the chosen class and keeps the points.
//   - class drop-down (with class icons) and level select; one point at the first talent level and one per level after
//   - click a talent to add a point; right-click, Shift-click, Backspace/Delete or "Remove points" mode to take one off
//   - row N of a tree needs 5 x (N - 1) points in that tree; a talent with a prerequisite needs it at full rank
//   - the build is kept in the URL: ?class=mage&level=60#<tree>-<tree>-<tree>, each tree its talents' ranks as digits
//     in reading order, trailing zeros dropped (e.g. #2305-0-05)
//   - on a class page (data-tc-single: one class, no drop-down) the build is kept in ?talents=2305-0-05&talent-level=40
//     instead, so the page's own #section links and the gear picker's ?spec=&level= are left alone
(function () {
  var root = document.querySelector('[data-talent-calc]');
  if (!root) return;

  var MIN_LEVEL = Number(root.getAttribute('data-min-level')) || 10;
  var ROW_POINTS = 5;
  var levelSelect = root.querySelector('[data-tc-level]');
  var MAX_LEVEL = Number(levelSelect.options[0].value);
  var tooltip = root.querySelector('[data-tc-tooltip]');
  var removeMode = root.querySelector('[data-tc-remove-mode]');
  var single = root.hasAttribute('data-tc-single');
  var BUILD = /^[0-9-]+$/;

  // Classes from the page: { id, name, icon, el, trees: [{ name, el, talents: [{ el, row, max, requires, ... }] }] }
  var classes = [].map.call(root.querySelectorAll('.tc-class'), function (el) {
    return {
      id: el.getAttribute('data-class'),
      name: el.getAttribute('data-name'),
      icon: el.getAttribute('data-icon'),
      el: el,
      trees: [].map.call(el.querySelectorAll('.tc-tree'), function (treeEl) {
        return {
          name: treeEl.querySelector('.tc-tree-name').textContent,
          el: treeEl,
          talents: [].map.call(treeEl.querySelectorAll('.tc-talent'), function (b) {
            var req = b.getAttribute('data-requires');
            return {
              el: b,
              rankEl: b.querySelector('[data-tc-rank]'),
              name: b.getAttribute('data-name'),
              row: Number(b.getAttribute('data-row')),
              max: Number(b.getAttribute('data-max')),
              requires: req === null || req === '' ? null : Number(req),
              spell: b.getAttribute('data-spell'),
              ranks: JSON.parse(b.getAttribute('data-ranks') || '[]'),
              arrow: treeEl.querySelector('.tc-arrow[data-target="' + b.getAttribute('data-index') + '"]'),
              points: 0,
            };
          }),
        };
      }),
    };
  });
  if (!classes.length) return;
  var byId = {};
  classes.forEach(function (c) { byId[c.id] = c; });

  var current = classes[0];
  var level = MAX_LEVEL;

  // ---------- Rules ----------
  function available() { return Math.max(0, level - MIN_LEVEL + 1); }
  function treeSpent(tree) { return tree.talents.reduce(function (n, t) { return n + t.points; }, 0); }
  function classSpent(c) { return c.trees.reduce(function (n, tree) { return n + treeSpent(tree); }, 0); }
  function spentAbove(tree, row) {
    return tree.talents.reduce(function (n, t) { return t.row < row ? n + t.points : n; }, 0);
  }
  function rowNeeds(row) { return ROW_POINTS * (row - 1); }
  function prereqMet(tree, t) { return t.requires === null || tree.talents[t.requires].points >= tree.talents[t.requires].max; }
  function unlocked(tree, t) { return spentAbove(tree, t.row) >= rowNeeds(t.row) && prereqMet(tree, t); }
  function canAdd(tree, t) { return t.points < t.max && classSpent(current) < available() && unlocked(tree, t); }
  function canRemove(tree, t) {
    if (t.points <= 0) return false;
    t.points--;
    var ok = tree.talents.every(function (o, i) {
      if (!o.points) return true;
      if (spentAbove(tree, o.row) < rowNeeds(o.row)) return false;
      return o.requires === null || tree.talents[o.requires].points >= tree.talents[o.requires].max;
    });
    t.points++;
    return ok;
  }

  // After the level goes down: take points off, deepest rows first, until the build fits
  function trim() {
    while (classSpent(current) > available()) {
      var best = null;
      current.trees.forEach(function (tree) {
        tree.talents.forEach(function (t) {
          if (canRemove(tree, t) && (!best || t.row > best.t.row)) best = { tree: tree, t: t };
        });
      });
      if (!best) break;
      best.t.points--;
    }
  }

  // ---------- URL ----------
  function buildString(c) {
    return c.trees.map(function (tree) {
      return tree.talents.map(function (t) { return t.points; }).join('').replace(/0+$/, '');
    }).join('-').replace(/-+$/, '');
  }
  function loadBuild(c, s) {
    c.trees.forEach(function (tree) { tree.talents.forEach(function (t) { t.points = 0; }); });
    if (!s) return;
    // Add points in order, row by row, through the same rules as clicking, so a bad link cannot break them
    var parts = s.split('-');
    var saved = current;
    current = c;
    for (var row = 1; row <= 7; row++) {
      c.trees.forEach(function (tree, ti) {
        var digits = parts[ti] || '';
        tree.talents.forEach(function (t, i) {
          if (t.row !== row) return;
          var want = Math.min(t.max, Number(digits.charAt(i)) || 0);
          while (t.points < want && canAdd(tree, t)) t.points++;
        });
      });
    }
    current = saved;
  }
  function writeUrl() {
    var build = buildString(current);
    if (single) {
      var u = new URL(location.href);
      if (build) u.searchParams.set('talents', build); else u.searchParams.delete('talents');
      if (level !== MAX_LEVEL) u.searchParams.set('talent-level', level); else u.searchParams.delete('talent-level');
      try { history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
      return;
    }
    var url = location.pathname + '?class=' + current.id + (level !== MAX_LEVEL ? '&level=' + level : '') + (build ? '#' + build : '');
    try { history.replaceState(null, '', url); } catch (e) {}
  }
  function readUrl() {
    var params = new URLSearchParams(location.search);
    var build = single ? params.get('talents') || '' : location.hash.replace(/^#/, '');
    var c = !single && byId[(params.get('class') || '').toLowerCase()];
    if (c) current = c;
    var l = Number(params.get(single ? 'talent-level' : 'level'));
    if (l >= MIN_LEVEL && l <= MAX_LEVEL) level = Math.floor(l);
    loadBuild(current, BUILD.test(build) ? build : '');
  }

  // ---------- Drawing ----------
  function render() {
    classes.forEach(function (c) { c.el.hidden = c !== current; });
    levelSelect.value = String(level);
    var spent = classSpent(current);
    var left = available() - spent;
    root.querySelector('[data-tc-left]').textContent = left;
    root.querySelector('[data-tc-total]').textContent = available();
    root.querySelector('[data-tc-split]').textContent = current.trees.map(treeSpent).join(' / ');
    root.querySelector('[data-tc-required]').textContent = spent ? String(MIN_LEVEL - 1 + spent) : '–';
    current.trees.forEach(function (tree) {
      tree.el.querySelector('[data-tc-tree-points]').textContent = treeSpent(tree);
      tree.talents.forEach(function (t) {
        var open = unlocked(tree, t);
        var state = t.points >= t.max ? 'maxed' : t.points > 0 ? 'partial' : open && left > 0 ? 'open' : 'locked';
        t.el.className = 'tc-talent tc-' + state;
        t.rankEl.textContent = t.points + '/' + t.max;
        t.el.setAttribute('aria-label', t.name + ', ' + t.points + ' of ' + t.max);
        if (t.arrow) t.arrow.classList.toggle('tc-arrow-on', open);
      });
    });
    renderClassButton();
  }

  function renderClassButton() {
    if (!listEl) return;
    root.querySelector('[data-tc-class-icon]').src = current.icon;
    root.querySelector('[data-tc-class-name]').textContent = current.name;
    [].forEach.call(listEl.children, function (li) {
      li.setAttribute('aria-selected', li.getAttribute('data-value') === current.id ? 'true' : 'false');
    });
  }

  // ---------- Tooltip ----------
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function showTooltip(tree, t) {
    var html = '<p class="tc-tip-name">' + esc(t.name) + '</p><p class="tc-tip-rank">Rank ' + t.points + '/' + t.max + '</p>';
    if (spentAbove(tree, t.row) < rowNeeds(t.row)) {
      html += '<p class="tc-tip-req">Requires ' + rowNeeds(t.row) + ' points in ' + esc(tree.name) + ' Talents</p>';
    }
    if (!prereqMet(tree, t)) {
      var p = tree.talents[t.requires];
      html += '<p class="tc-tip-req">Requires ' + p.max + ' point' + (p.max === 1 ? '' : 's') + ' in ' + esc(p.name) + '</p>';
    }
    if (t.spell) html += '<p class="tc-tip-spell">' + t.spell.split(' | ').map(esc).join('<br>') + '</p>';
    if (t.points > 0) html += '<p>' + esc(t.ranks[t.points - 1] || '') + '</p>';
    if (t.points < t.max) {
      html += (t.points > 0 ? '<p class="tc-tip-next">Next rank:</p>' : '') + '<p>' + esc(t.ranks[t.points] || '') + '</p>';
    }
    if (canAdd(tree, t)) html += '<p class="tc-tip-hint">Click to learn</p>';
    else if (canRemove(tree, t)) html += '<p class="tc-tip-hint">Right-click to unlearn</p>';
    tooltip.innerHTML = html;
    tooltip.hidden = false;
    t.el.setAttribute('aria-describedby', 'tc-tooltip');
    // Beside the talent, kept inside the window
    var r = t.el.getBoundingClientRect();
    var box = root.getBoundingClientRect();
    var w = tooltip.offsetWidth;
    var h = tooltip.offsetHeight;
    var x = r.right + 8;
    if (x + w > document.documentElement.clientWidth - 8) x = r.left - w - 8;
    if (x < 8) x = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - w - 8));
    var y = x === r.right + 8 || x === r.left - w - 8 ? r.top : r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
    tooltip.style.left = x - box.left + 'px';
    tooltip.style.top = y - box.top + 'px';
  }
  var tipFor = null;
  function hideTooltip() {
    tooltip.hidden = true;
    if (tipFor) tipFor.t.el.removeAttribute('aria-describedby');
    tipFor = null;
  }

  // ---------- Talents ----------
  function find(el) {
    var b = el.closest && el.closest('.tc-talent');
    if (!b) return null;
    var treeEl = b.closest('.tc-tree');
    var tree = current.trees[Number(treeEl.getAttribute('data-tree'))];
    return { tree: tree, t: tree.talents[Number(b.getAttribute('data-index'))] };
  }
  function change(hit, remove) {
    if (remove ? canRemove(hit.tree, hit.t) : canAdd(hit.tree, hit.t)) {
      hit.t.points += remove ? -1 : 1;
      render();
      writeUrl();
    }
    showTooltip(hit.tree, hit.t);
    tipFor = hit;
  }
  root.addEventListener('click', function (e) {
    var hit = find(e.target);
    if (hit) change(hit, e.shiftKey || removeMode.checked);
  });
  root.addEventListener('contextmenu', function (e) {
    var hit = find(e.target);
    if (!hit) return;
    e.preventDefault();
    change(hit, true);
  });
  root.addEventListener('keydown', function (e) {
    if (e.key !== 'Backspace' && e.key !== 'Delete' && e.key !== '-') return;
    var hit = find(e.target);
    if (!hit) return;
    e.preventDefault();
    change(hit, true);
  });
  function over(e) {
    var hit = find(e.target);
    if (!hit) return;
    tipFor = hit;
    showTooltip(hit.tree, hit.t);
  }
  function out(e) {
    var hit = find(e.target);
    if (hit && (!e.relatedTarget || !hit.t.el.contains(e.relatedTarget))) hideTooltip();
  }
  root.addEventListener('mouseover', over);
  root.addEventListener('focusin', over);
  root.addEventListener('mouseout', out);
  root.addEventListener('focusout', out);
  // The native title would cover the tooltip; it is there for readers without JavaScript
  [].forEach.call(root.querySelectorAll('.tc-talent'), function (b) { b.removeAttribute('title'); });

  [].forEach.call(root.querySelectorAll('[data-tc-tree-reset]'), function (b) {
    b.addEventListener('click', function () {
      var tree = current.trees[Number(b.closest('.tc-tree').getAttribute('data-tree'))];
      tree.talents.forEach(function (t) { t.points = 0; });
      render();
      writeUrl();
    });
  });
  root.querySelector('[data-tc-reset]').addEventListener('click', function () {
    loadBuild(current, '');
    render();
    writeUrl();
  });

  levelSelect.addEventListener('change', function () {
    level = Number(levelSelect.value);
    trim();
    render();
    writeUrl();
  });

  // ---------- Class drop-down (a listbox, so each class can show its icon) ----------
  var selectEl = root.querySelector('[data-tc-class]');
  var button = root.querySelector('[data-tc-class-button]');
  var listEl = root.querySelector('[data-tc-class-list]');
  var options = listEl ? [].slice.call(listEl.children) : [];
  var active = 0;

  function setActive(i) {
    active = (i + options.length) % options.length;
    options.forEach(function (o, j) { o.classList.toggle('tc-option-active', j === active); });
    listEl.setAttribute('aria-activedescendant', options[active].id);
    options[active].scrollIntoView({ block: 'nearest' });
  }
  function openList() {
    listEl.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    setActive(classes.indexOf(current));
    listEl.focus();
  }
  function closeList(focusButton) {
    listEl.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focusButton) button.focus();
  }
  function choose(id) {
    if (byId[id] && byId[id] !== current) {
      current = byId[id];
      hideTooltip();
      trim();
      render();
      writeUrl();
    }
    closeList(true);
  }
  if (listEl) {
    button.addEventListener('click', function () { if (listEl.hidden) openList(); else closeList(false); });
    button.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openList(); }
    });
    listEl.addEventListener('click', function (e) {
      var li = e.target.closest('[role="option"]');
      if (li) choose(li.getAttribute('data-value'));
    });
    listEl.addEventListener('mousemove', function (e) {
      var li = e.target.closest('[role="option"]');
      if (li && options.indexOf(li) !== active) setActive(options.indexOf(li));
    });
    listEl.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') setActive(active + 1);
      else if (e.key === 'ArrowUp') setActive(active - 1);
      else if (e.key === 'Home') setActive(0);
      else if (e.key === 'End') setActive(options.length - 1);
      else if (e.key === 'Enter' || e.key === ' ') choose(options[active].getAttribute('data-value'));
      else if (e.key === 'Escape') closeList(true);
      else if (e.key === 'Tab') { closeList(false); return; }
      else if (/^[a-z]$/i.test(e.key)) {
        // Type a letter to jump to the next class starting with it
        for (var k = 1; k <= options.length; k++) {
          var j = (active + k) % options.length;
          if (options[j].textContent.trim().charAt(0).toLowerCase() === e.key.toLowerCase()) { setActive(j); break; }
        }
      } else return;
      e.preventDefault();
    });
    document.addEventListener('click', function (e) {
      if (!listEl.hidden && !selectEl.contains(e.target)) closeList(false);
    });
  }

  readUrl();
  trim();
  render();
  // On the calculator page the build is the URL's #hash; a class page's hash is a section link
  if (!single) window.addEventListener('hashchange', function () { readUrl(); trim(); render(); });
})();
