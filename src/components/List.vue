<!-- A list from the page model, nested to any depth: an item is a segment list, or { segs, ul: [item] } with a sub-list -->
<template>
  <component :is="ordered ? 'ol' : 'ul'">
    <li v-for="item in items"><template v-if="Array.isArray(item)"><Rich :segs="item" /></template><template v-else><Rich :segs="item.segs" /><List v-if="item.ul" :items="item.ul" /></template></li>
  </component>
</template>

<script>
export default {
  name: 'List',
  components: { Rich: require('./Rich.vue') },
  props: { items: { type: Array, required: true }, ordered: { type: Boolean, default: false } },
};
</script>
