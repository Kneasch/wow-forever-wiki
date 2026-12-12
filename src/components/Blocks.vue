<!-- The blocks of a page section (see src/lib/doc.js) -->
<template>
  <template v-for="bl in blocks">
    <p v-if="bl.p"><Rich :segs="bl.p" /></p>
    <List v-else-if="bl.ul" :items="bl.ul" />
    <List v-else-if="bl.ol" :items="bl.ol" ordered />
    <h3 v-else-if="bl.h3" v-bind="bl.id ? { id: bl.id } : {}"><Rich :segs="bl.h3" /></h3>
    <DataTable v-else-if="bl.table" :t="bl.table" />
    <ZoneMap v-else-if="bl.map" :map="bl.map" />
    <ColourKey v-else-if="bl.key" :kind="bl.key" />
    <Tooltip v-else-if="bl.tooltip" :lines="bl.tooltip" />
    <FilterBar v-else-if="bl.filter" :f="bl.filter" />
    <GearPicker v-else-if="bl.gear" :g="bl.gear" />
  </template>
</template>

<script>
export default {
  components: {
    Rich: require('./Rich.vue'),
    List: require('./List.vue'),
    DataTable: require('./DataTable.vue'),
    ZoneMap: require('./ZoneMap.vue'),
    ColourKey: require('./ColourKey.vue'),
    Tooltip: require('./Tooltip.vue'),
    FilterBar: require('./FilterBar.vue'),
    GearPicker: require('./GearPicker.vue'),
  },
  props: { blocks: { type: Array, required: true } },
};
</script>
