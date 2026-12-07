<!-- Skill-up colours for a required skill. Classic rule: orange to +24, yellow to +49, green to +99, then grey.
     With levels ([yellow, green, grey], from a recipe's client data) the bands follow those instead; the orange
     band then starts at the required skill, or is shown as "below yellow" when that is not known. -->
<template><span v-if="req == null && !levels" class="unknown">?</span><span v-else class="skill-range"><span v-for="[c, a, z] in bands" :class="`sk-${c}`" :title="cap(c)">{{ a == null ? `<${z + 1}` : `${a}${z == null ? '+' : z > a ? `–${z}` : ''}` }}</span></span></template>

<script>
const { cap } = require('../lib/wiki');

export default {
  props: { req: { type: Number, default: null }, levels: { type: Array, default: null } },
  computed: {
    bands() {
      const r = this.req;
      if (!this.levels) return [['orange', Math.max(r, 1), r + 24], ['yellow', r + 25, r + 49], ['green', r + 50, r + 99], ['grey', r + 100, null]];
      const [y, g, grey] = this.levels;
      // A band is left out when it is empty (a recipe that goes from orange straight to grey)
      return [['orange', r == null ? null : Math.max(r, 1), y - 1], ['yellow', y, g - 1], ['green', g, grey - 1], ['grey', grey, null]]
        .filter(([, a, z]) => z == null || z >= (a ?? 1));
    },
  },
  methods: { cap },
};
</script>
