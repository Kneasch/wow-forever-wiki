<!--
  Best in slot gear picker (src/data/gear.js): { className, classes: [{ id, name, icon, current }],
  specs: [{ id, name, role, icon }], levels: [n], defaultSpec, defaultLevel, panels: [{ spec, level, heading, caption, table }] }.
  Every spec and level has its own table. Without JavaScript they are all shown, one after another; site/assets/gear.js
  shows the Class, Spec and Level drop-downs and only the chosen table. The class links are where the Class drop-down goes.
-->
<template>
  <div class="gear" data-gear :data-default-spec="g.defaultSpec" :data-default-level="g.defaultLevel">
    <div class="gear-controls tc-controls" data-gear-controls hidden>
      <label class="tc-field">
        <span class="tc-field-label">Class</span>
        <select data-gear-class>
          <option v-for="c in g.classes" :key="c.id" :value="c.id" :selected="c.current">{{ c.name }}</option>
        </select>
      </label>
      <label class="tc-field">
        <span class="tc-field-label">Spec</span>
        <select data-gear-spec>
          <option v-for="s in g.specs" :key="s.id" :value="s.id" :selected="s.id === g.defaultSpec">{{ s.name }} ({{ s.role.toLowerCase() }})</option>
        </select>
      </label>
      <label class="tc-field">
        <span class="tc-field-label">Level</span>
        <select data-gear-level>
          <option v-for="l in g.levels" :key="l" :value="l" :selected="l === g.defaultLevel">{{ l }}</option>
        </select>
      </label>
      <template v-for="s in g.specs" :key="'i' + s.id"><img v-if="s.icon" class="gear-spec-icon" :src="s.icon" alt="" width="36" height="36" :data-gear-spec-icon="s.id" :hidden="s.id !== g.defaultSpec"></template>
    </div>
    <p class="gear-classes">Best in slot gear for other classes: <template v-for="(c, i) in g.classes" :key="c.id"><template v-if="i">, </template><b v-if="c.current">{{ c.name }}</b><WikiLink v-else :to="c.name" anchor="Best_in_slot_gear" :data-gear-class-link="c.id" /></template>.</p>
    <section v-for="p in g.panels" :key="`${p.spec}-${p.level}`" :class="['gear-panel', p.spec === g.defaultSpec && p.level === g.defaultLevel ? 'is-shown' : null]" :data-spec="p.spec" :data-level="p.level" :aria-label="p.heading">
      <h3 :id="`gear-${p.spec}-${p.level}`">{{ p.heading }}</h3>
      <p><Rich :segs="p.caption" /></p>
      <DataTable :t="p.table.table" />
    </section>
  </div>
</template>

<script>
export default {
  components: { Rich: require('./Rich.vue'), DataTable: require('./DataTable.vue') },
  props: { g: { type: Object, required: true } },
};
</script>
