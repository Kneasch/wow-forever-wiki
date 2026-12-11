// Filter buttons (src/components/FilterBar.vue) for the table rows of a page, such as the specialization filter of
// a profession's recipes page. A form[data-filter=<name>] filters the rows with a data-<name> attribute: an option
// shows the rows whose attribute holds one of the words in its data-match (an empty data-match shows every row).
// A table section with no rows left is hidden with its heading and contents entry. The choice is kept in the
// address as ?<name>=<value>, so a filtered list can be shared.
(function () {
  function setup(form) {
    var name = form.getAttribute('data-filter');
    var rows = [].slice.call(document.querySelectorAll('tr[data-' + name + ']'));
    if (!rows.length) return;
    var tables = rows.reduce(function (a, tr) {
      var t = tr.closest('table');
      if (a.indexOf(t) < 0) a.push(t);
      return a;
    }, []);
    var status = form.querySelector('.filter-status');
    var inputs = [].slice.call(form.querySelectorAll('input[type=radio]'));

    function apply(input) {
      var match = (input.getAttribute('data-match') || '').split(' ').filter(Boolean);
      var shown = 0;
      rows.forEach(function (tr) {
        var keys = (tr.getAttribute('data-' + name) || '').split(' ');
        var ok = !match.length || keys.some(function (k) { return match.indexOf(k) >= 0; });
        tr.hidden = !ok;
        if (ok) shown++;
      });
      tables.forEach(function (t) {
        var n = 0;
        [].forEach.call(t.tBodies[0].rows, function (tr) {
          tr.classList.toggle('alt', !tr.hidden && n++ % 2 === 1);
        });
        t.classList.toggle('is-filtered', match.length > 0);
        // The table's section: the heading before its wrapper, and the section's contents entry
        var wrap = t.closest('.table-scroll') || t;
        var h = wrap.previousElementSibling;
        while (h && !/^H[23]$/.test(h.tagName)) h = h.previousElementSibling;
        wrap.hidden = n === 0;
        if (h && h.tagName === 'H2') {
          h.hidden = n === 0;
          var toc = h.id && document.querySelector('.toc a[href="#' + h.id + '"]');
          if (toc && toc.parentNode) toc.parentNode.hidden = n === 0;
        }
      });
      if (status) status.textContent = match.length ? 'Showing ' + shown + ' of ' + rows.length + ' recipes' : '';
    }

    function choose(input, remember) {
      input.checked = true;
      apply(input);
      if (!remember || !window.history.replaceState) return;
      var url = new URL(window.location.href);
      if (input === inputs[0]) url.searchParams.delete(name);
      else url.searchParams.set(name, input.value);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    form.addEventListener('change', function (e) {
      if (e.target.name === name) choose(e.target, true);
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    var wanted = new URLSearchParams(window.location.search).get(name);
    var start = inputs.filter(function (i) { return i.value === wanted; })[0] || inputs[0];
    form.hidden = false;
    choose(start, false);
  }

  function init() {
    [].forEach.call(document.querySelectorAll('form[data-filter]'), setup);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
