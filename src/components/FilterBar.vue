<!--
  Filter buttons for the table rows of a page: { name, label, options: [{ value, label, match, count, sub? }], note? }.
  Rendered hidden; site/assets/filters.js shows it and does the filtering, so without JavaScript the page is the
  full list. A row matches an option when its data-<name> attribute holds one of the words in the option's match.
-->
<template>
  <form class="filter-bar" :data-filter="f.name" hidden>
    <span class="filter-label">{{ f.label }}</span>
    <span class="filter-opts">
      <label v-for="(o, i) in f.options" :class="['filter-opt', o.sub ? 'filter-sub' : null]">
        <input type="radio" :name="f.name" :value="o.value" :data-match="o.match.join(' ')" :checked="i === 0">
        <span>{{ o.label }} <span class="filter-count">{{ o.count }}</span></span>
      </label>
    </span>
    <output class="filter-status" aria-live="polite"></output>
    <span v-if="f.note" class="filter-note">{{ f.note }}</span>
  </form>
</template>

<script>
export default {
  props: { f: { type: Object, required: true } },
};
</script>
