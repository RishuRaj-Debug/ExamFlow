import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { PHASES } from '../../core/format.js';
import { route, setQuery } from '../../core/router.js';

const html = String.raw;

export default {
  setup() {
    const items = ref([]);
    const loading = ref(true);
    const q = ref(route.query.q || '');
    const phase = ref(route.query.phase || 'all');

    async function load() {
      try { items.value = (await api.get('/exams', { q: q.value })).items; } catch (e) { reportError(e); } finally { loading.value = false; }
    }
    watch(q, (v) => { setQuery({ q: v || undefined }); load(); });
    watch(phase, (v) => setQuery({ phase: v === 'all' ? undefined : v }));

    const counts = computed(() => items.value.reduce((acc, e) => ({ ...acc, [e.phase]: (acc[e.phase] || 0) + 1 }), {}));
    const tabs = computed(() => [
      { key: 'all', label: 'All', count: items.value.length },
      ...Object.keys(PHASES).filter((p) => counts.value[p]).map((p) => ({ key: p, label: PHASES[p].label, count: counts.value[p] })),
    ]);
    const visible = computed(() => (phase.value === 'all' ? items.value : items.value.filter((e) => e.phase === phase.value)));

    onMounted(load);
    return { items, loading, q, phase, tabs, visible };
  },
  template: html`
    <PageHeader title="My exams" subtitle="Exams you're responsible for: set up the rubric, open sessions and publish results." />
    <div class="toolbar mb-3">
      <SearchBox v-model="q" placeholder="Search by title or course" />
    </div>
    <Tabs v-model="phase" :tabs="tabs" class="mb-4" />
    <SkeletonCards v-if="loading" :count="6" :height="190" />
    <EmptyState v-else-if="!visible.length" icon="journal-x" title="No exams found" text="Try a different search or filter." />
    <div class="grid grid-auto" v-else>
      <ExamCard v-for="e in visible" :key="e.id" :exam="e" :to="'/examiner/exams/' + e.id" show-capacity>
        <div class="row-sm text-sm text-muted">
          <span title="Rubric criteria"><i class="bi bi-list-check"></i> {{ e.criteria_count }}</span>
          <span title="Sessions"><i class="bi bi-calendar3"></i> {{ e.stats.sessions }}</span>
          <span title="Graded"><i class="bi bi-award"></i> {{ e.stats.graded }}</span>
        </div>
        <RouterLink :to="'/examiner/exams/' + e.id" class="btn btn-sm">Open <i class="bi bi-arrow-right"></i></RouterLink>
      </ExamCard>
    </div>`,
};
