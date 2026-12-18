<!--
  A class page, laid out like the main page (src/pages/Home.vue): a banner with the class's numbers, a row of tiles that
  jump to each section, then boxed sections. Rows are either two columns of boxes (main and side) or one wide box, for
  the talent calculator and the big tables.
  Data comes from src/data/classes.js; a box's content is page-model blocks (src/lib/doc.js), the talent calculator
  (src/components/TalentCalc.vue) or a grid of classes: see src/components/ClassBox.vue. Styles: "Main page" and "Class pages" in site/assets/wiki.css.
-->
<template>
  <Layout>
    <nav class="tabs" aria-label="Page">
      <ul class="tabs-left"><li class="selected"><a :href="self">{{ tab }}</a></li></ul>
      <ul class="tabs-right"><li class="selected"><a :href="self">Read</a></li></ul>
      <SearchForm />
    </nav>
    <main id="content" class="mainpage classpage">
      <SiteNotice />

      <header class="mp-welcome cp-banner">
        <h1 class="cp-title"><img v-if="banner.icon" :src="banner.icon" alt="" width="44" height="44">{{ title }}</h1>
        <p class="mp-welcome-sub"><Rich :segs="banner.sub" /></p>
        <ul class="mp-stats" aria-label="Class statistics">
          <li v-for="s in banner.stats" :key="s.label"><b>{{ s.value }}</b> {{ s.label }}</li>
        </ul>
      </header>

      <ul class="mp-portals" aria-label="Sections">
        <li v-for="p in portals" :key="p.label">
          <WikiLink v-if="p.to" :to="p.to"><img v-if="p.icon" :src="p.icon" alt="" width="36" height="36"><span class="mp-portal-label">{{ p.label }}</span><span class="mp-portal-note">{{ p.note }}</span></WikiLink>
          <a v-else :href="p.href"><img v-if="p.icon" :src="p.icon" alt="" width="36" height="36"><span class="mp-portal-label">{{ p.label }}</span><span class="mp-portal-note">{{ p.note }}</span></a>
        </li>
      </ul>

      <template v-for="(row, ri) in rows" :key="ri">
        <div v-if="row.wide" class="cp-wide">
          <ClassBox :box="row.wide" :calc="calc" />
        </div>
        <div v-else class="mp-columns">
          <div class="mp-col mp-col-main"><ClassBox v-for="b in row.main" :key="b.id" :box="b" :calc="calc" /></div>
          <div class="mp-col mp-col-side"><ClassBox v-for="b in row.side" :key="b.id" :box="b" :calc="calc" /></div>
        </div>
      </template>
    </main>
  </Layout>
</template>

<script>
const { pageHref } = require('../lib/wiki');

export default {
  components: {
    Layout: require('../layout/Layout.vue'),
    SearchForm: require('../components/SearchForm.vue'),
    SiteNotice: require('../components/SiteNotice.vue'),
    Rich: require('../components/Rich.vue'),
    ClassBox: require('../components/ClassBox.vue'),
  },
  props: {
    title: { type: String, required: true },
    tab: { type: String, required: true },
    banner: { type: Object, required: true },
    portals: { type: Array, required: true },
    rows: { type: Array, required: true },
    calc: { type: Object, default: null },
  },
  computed: { self() { return pageHref(this.title); } },
};
</script>
