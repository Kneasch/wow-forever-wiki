<!--
  The Talent calculator. Every class's talent trees are rendered here as static HTML (one class shown at a time);
  site/assets/talents.js makes them work: the class drop-down, the level, spending points and the tooltips.
  The calculator itself is src/components/TalentCalc.vue, which each class page also shows for its own class.
  Data comes from src/data/talents.js. Styles: "Talent calculator" in site/assets/wiki.css.
-->
<template>
  <Article :title="title" :tab="tab">
    <p>Plan a talent build for WoW Forever. Pick a class and your character's level: you get one talent point at level
      {{ minLevel }} and one more every level after, {{ levels[0] - minLevel + 1 }} at level {{ levels[0] }}. Each row of a tree
      opens after 5 more points in that tree, and a talent with an arrow into it needs the talent the arrow comes from at
      full rank.</p>
    <p class="tc-help">Click a talent to add a point; right-click or Shift-click it to take one off. On a touch screen,
      turn on <i>Remove points</i> to take points off. The address bar keeps your build, so you can bookmark or share it.</p>
    <noscript><p class="tc-noscript">The calculator needs JavaScript. Without it you can still read the trees below; hover a talent for its name.</p></noscript>

    <TalentCalc :classes="classes" :levels="levels" :min-level="minLevel" />
  </Article>
</template>

<script>
export default {
  components: { TalentCalc: require('../components/TalentCalc.vue') },
  props: {
    title: { type: String, required: true },
    tab: { type: String, required: true },
    classes: { type: Array, required: true },
    levels: { type: Array, required: true },
    minLevel: { type: Number, required: true },
  },
};
</script>
