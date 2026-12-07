<!-- Link to a wiki page by its title: <WikiLink to="Copper Vein" /> or <WikiLink to="Mining" cls="q-common">text</WikiLink>;
     anchor="Section_id" links to a section of the page -->
<template><a v-bind="attrs"><slot>{{ to }}</slot></a></template>

<script>
const { pageHref } = require('../lib/wiki');

export default {
  props: { to: { type: String, required: true }, cls: { type: String, default: null }, anchor: { type: String, default: null } },
  // class only when given: :class="null" would still write class=""
  computed: {
    attrs() {
      const href = pageHref(this.to) + (this.anchor ? '#' + this.anchor : '');
      return this.cls ? { class: this.cls, href } : { href };
    },
  },
};
</script>
