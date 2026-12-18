<!--
  The talent calculator: talent trees rendered as static HTML, made to work by site/assets/talents.js.
  Data comes from src/data/talents.js (classTrees). Styles: "Talent calculator" in site/assets/wiki.css.
    <TalentCalc :classes="classes" :levels="levels" :min-level="10" />          every class, with a class drop-down
    <TalentCalc :classes="[mage]" :levels="levels" :min-level="10" single />    one class, on its class page
  On a single-class page the build is kept in ?talents=…&talent-level=…, so the page's #section links still work;
  on the Talent calculator page it is kept in ?class=…&level=…#build.
-->
<template>
  <div class="tc" data-talent-calc :data-min-level="minLevel" v-bind="single ? { 'data-tc-single': '' } : {}">
    <div class="tc-controls">
      <div v-if="single" class="tc-field">
        <span class="tc-field-label">Class</span>
        <span class="tc-class-static"><img :src="classes[0].icon" alt="" width="24" height="24">{{ classes[0].name }}</span>
      </div>
      <div v-else class="tc-field">
        <span class="tc-field-label" id="tc-class-label">Class</span>
        <div class="tc-select" data-tc-class>
          <button type="button" class="tc-select-button" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="tc-class-label tc-class-current" data-tc-class-button><img :src="classes[0].icon" alt="" width="24" height="24" data-tc-class-icon><span id="tc-class-current" data-tc-class-name>{{ classes[0].name }}</span><span class="tc-caret" aria-hidden="true">▾</span></button>
          <ul class="tc-select-list" role="listbox" aria-labelledby="tc-class-label" tabindex="-1" hidden data-tc-class-list>
            <li v-for="(c, i) in classes" :key="c.id" role="option" :id="`tc-opt-${c.id}`" :data-value="c.id" :aria-selected="i === 0 ? 'true' : 'false'"><img :src="c.icon" alt="" width="24" height="24">{{ c.name }}</li>
          </ul>
        </div>
      </div>
      <label class="tc-field">
        <span class="tc-field-label">Level</span>
        <select data-tc-level>
          <option v-for="l in levels" :key="l" :value="l">{{ l }}</option>
        </select>
      </label>
      <dl class="tc-summary">
        <div><dt>Points left</dt><dd><b data-tc-left>{{ levels[0] - minLevel + 1 }}</b> of <span data-tc-total>{{ levels[0] - minLevel + 1 }}</span></dd></div>
        <div><dt>Spent</dt><dd data-tc-split>0 / 0 / 0</dd></div>
        <div><dt>Required level</dt><dd data-tc-required>–</dd></div>
      </dl>
      <div class="tc-actions">
        <label class="tc-remove-mode"><input type="checkbox" data-tc-remove-mode> Remove points</label>
        <button type="button" class="tc-button" data-tc-reset>Reset all</button>
      </div>
    </div>

    <section v-for="(c, ci) in classes" :key="c.id" class="tc-class" :data-class="c.id" :data-name="c.name" :data-icon="c.icon" :hidden="ci !== 0" :aria-label="`${c.name} talents`">
      <div v-for="(t, ti) in c.trees" :key="t.name" class="tc-tree" :data-tree="ti">
        <div class="tc-tree-head">
          <img :src="t.icon" alt="" width="28" height="28">
          <component :is="single ? 'h3' : 'h2'" class="tc-tree-name">{{ t.name }}</component>
          <span class="tc-tree-points" data-tc-tree-points>0</span>
          <button type="button" class="tc-tree-reset" data-tc-tree-reset :aria-label="`Reset ${t.name}`" title="Reset this tree">×</button>
        </div>
        <div class="tc-grid" :style="{ '--tc-rows': t.rows }">
          <div v-for="a in t.arrows" :key="`a${a.target}`" :class="['tc-arrow', `tc-arrow-${a.dir}`]" :data-target="a.target" :style="a.dir === 'down' ? { gridColumn: a.col, gridRow: `${a.from} / ${a.to + 1}` } : { gridRow: a.row, gridColumn: `${a.from} / ${a.to + 1}` }"></div>
          <button v-for="(x, xi) in t.talents" :key="x.name" type="button" class="tc-talent" :style="{ gridRow: x.row, gridColumn: x.col }" :data-index="xi" :data-row="x.row" :data-max="x.max" :data-requires="x.requires == null ? null : x.requires" :data-name="x.name" :data-spell="x.spell" :data-ranks="JSON.stringify(x.ranks)" :aria-label="`${x.name}, 0 of ${x.max}`" :title="x.name"><img :src="x.icon" alt="" width="40" height="40" loading="lazy"><span class="tc-rank" data-tc-rank>0/{{ x.max }}</span></button>
        </div>
      </div>
      <p class="tc-source">Talent data: <a :href="c.source.url">{{ c.source.name }}</a> ({{ c.source.data_version }}). {{ c.source.note.split('. ')[0].replace(/\.$/, '') }}.</p>
    </section>

    <div class="tc-tooltip" role="tooltip" id="tc-tooltip" hidden data-tc-tooltip></div>
  </div>
</template>

<script>
export default {
  props: {
    classes: { type: Array, required: true },
    levels: { type: Array, required: true },
    minLevel: { type: Number, required: true },
    single: { type: Boolean, default: false },
  },
};
</script>
