// Best in slot gear picker on the class pages (src/components/GearPicker.vue), in the browser. The page has a table
// for every spec and level; this script shows the Class, Spec and Level drop-downs and only the chosen table.
//   - Spec and Level are kept in the address (?spec=fire&level=30), so a list can be shared
//   - choosing another class goes to that class's page, at the same level
(function () {
  function setup(root) {
    var controls = root.querySelector('[data-gear-controls]');
    var classSelect = root.querySelector('[data-gear-class]');
    var specSelect = root.querySelector('[data-gear-spec]');
    var levelSelect = root.querySelector('[data-gear-level]');
    var panels = [].slice.call(root.querySelectorAll('.gear-panel'));
    var icons = [].slice.call(root.querySelectorAll('[data-gear-spec-icon]'));
    if (!controls || !panels.length) return;

    var has = function (select, value) {
      return [].some.call(select.options, function (o) { return o.value === value; });
    };

    function show(remember) {
      var spec = specSelect.value, level = levelSelect.value;
      panels.forEach(function (p) {
        p.classList.toggle('is-shown', p.getAttribute('data-spec') === spec && p.getAttribute('data-level') === level);
      });
      icons.forEach(function (img) { img.hidden = img.getAttribute('data-gear-spec-icon') !== spec; });
      if (!remember || !window.history.replaceState) return;
      var url = new URL(window.location.href);
      url.searchParams.set('spec', spec);
      url.searchParams.set('level', level);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    var params = new URLSearchParams(window.location.search);
    if (has(specSelect, params.get('spec'))) specSelect.value = params.get('spec');
    else specSelect.value = root.getAttribute('data-default-spec');
    if (has(levelSelect, params.get('level'))) levelSelect.value = params.get('level');
    else levelSelect.value = root.getAttribute('data-default-level');

    specSelect.addEventListener('change', function () { show(true); });
    levelSelect.addEventListener('change', function () { show(true); });
    classSelect.addEventListener('change', function () {
      var link = root.querySelector('[data-gear-class-link="' + classSelect.value + '"]');
      if (!link) return;
      // The link's href already has the site's base path; keep the level, the new class has its own specs
      var url = new URL(link.href, window.location.href);
      url.searchParams.set('level', levelSelect.value);
      window.location.href = url.pathname + url.search + url.hash;
    });

    controls.hidden = false;
    root.classList.add('gear-ready');
    show(false);
  }

  function init() {
    [].forEach.call(document.querySelectorAll('[data-gear]'), setup);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
