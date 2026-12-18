<!--
  One boxed section of a class page (src/pages/ClassPage.vue), styled like the main page's boxes:
    { id, label, blocks?, calc?: true, classes?: [{ name, icon, current }], more?: { to, anchor?, text } }
  blocks are page-model blocks (src/lib/doc.js); calc shows the class's talent calculator (src/components/TalentCalc.vue).
-->
<template>
  <section class="mp-box" :aria-labelledby="box.id">
    <h2 :id="box.id" class="mp-box-head">{{ box.label }}</h2>
    <div class="mp-box-body">
      <Blocks v-if="box.blocks" :blocks="box.blocks" />
      <TalentCalc v-if="box.calc && calc" :classes="calc.classes" :levels="calc.levels" :min-level="calc.minLevel" single />
      <ul v-if="box.classes" class="mp-class-grid">
        <li v-for="c in box.classes" :key="c.name">
          <b v-if="c.current" class="cp-current"><img v-if="c.icon" :src="c.icon" alt="" width="28" height="28">{{ c.name }}</b>
          <WikiLink v-else :to="c.name"><img v-if="c.icon" :src="c.icon" alt="" width="28" height="28">{{ c.name }}</WikiLink>
        </li>
      </ul>
      <p v-if="box.more" class="mp-more"><WikiLink :to="box.more.to" :anchor="box.more.anchor || null">{{ box.more.text }}</WikiLink></p>
    </div>
  </section>
</template>

<script>
export default {
  components: { Blocks: require('./Blocks.vue'), TalentCalc: require('./TalentCalc.vue') },
  props: { box: { type: Object, required: true }, calc: { type: Object, default: null } },
};
</script>
