<!-- Skill-up colours. With req only, the Classic rule: orange to +24, yellow to +49, green to +99, then grey.
     With levels [orange, yellow, green, grey] (from the client's recipe data), those thresholds; an unknown
     orange (a trainer recipe whose required skill is not in the client) shows as "?". -->
<template><span v-if="!bands" class="unknown">?</span><span v-else class="skill-range"><span v-for="[c, a, z] in bands" :class="`sk-${c}`" :title="cap(c)">{{ a ?? '?' }}{{ z != null ? `–${z}` : z === undefined ? '+' : '' }}</span></span></template>

<script>
const { cap } = require('../lib/wiki');

export default {
  props: { req: { type: Number, default: null }, levels: { type: Array, default: null } },
  computed: {
    bands() {
      if (this.levels) {
        // Drop bands that are empty (yellow = grey means it goes straight from orange to grey)
        const [o, y, g, gr] = this.levels;
        const out = [];
        if (o == null || o < y) out.push(['orange', o, y - 1]);
        if (y < g) out.push(['yellow', y, g - 1]);
        if (g < gr) out.push(['green', g, gr - 1]);
        out.push(['grey', gr, undefined]);
        return out;
      }
      const r = this.req;
      if (r == null) return null;
      return [['orange', Math.max(r, 1), r + 24], ['yellow', r + 25, r + 49], ['green', r + 50, r + 99], ['grey', r + 100, undefined]];
    },
  },
  methods: { cap },
};
</script>
