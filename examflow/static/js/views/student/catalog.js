// Browse every published exam, filter it, and jump to booking.
import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { KINDS, fmt } from '../../core/format.js';
import { route, setQuery } from '../../core/router.js';

const html = String.raw;

export default {
  setup() {
    const exams = ref([]);
    const courses = ref([]);
    const loading = ref(true);
    const q = ref(route.query.q || '');
    const course = ref(route.query.course || '');
    const kind = ref(route.query.kind || '');
    const openOnly = ref(route.query.open === '1');

    async function load() {
      loading.value = true;
      try {
        exams.value = (await api.get('/exams', { q: q.value, course_id: course.value, kind: kind.value })).items;
      } catch (e) { reportError(e); } finally { loading.value = false; }
    }
    watch([q, course, kind], () => {
      setQuery({ q: q.value || undefined, course: course.value || undefined, kind: kind.value || undefined });
      load();
    });
    watch(openOnly, (v) => setQuery({ open: v ? '1' : undefined }));

    const visible = computed(() => (openOnly.value ? exams.value.filter((e) => e.bookable || e.my_booking) : exams.value));
    const summary = computed(() => ({
      open: exams.value.filter((e) => e.bookable).length,
      booked: exams.value.filter((e) => e.my_booking).length,
    }));
    function clear() { q.value = ''; course.value = ''; kind.value = ''; openOnly.value = false; }

    onMounted(async () => {
      api.get('/courses').then((r) => { courses.value = r.items; }).catch(() => {});
      load();
    });
    return { exams, courses, loading, q, course, kind, openOnly, visible, summary, clear, KINDS, fmt };
  },
  template: html`
    <PageHeader title="Exam catalogue" subtitle="Find your exams, check the booking window and pick a session.">
      <template #below>
        <div class="row-sm mt-3 wrap">
          <Badge tone="green" icon="door-open">{{ summary.open }} open for booking</Badge>
          <Badge tone="blue" icon="ticket-perforated">{{ summary.booked }} booked</Badge>
        </div>
      </template>
    </PageHeader>

    <div class="card card-body mb-4">
      <div class="toolbar">
        <SearchBox v-model="q" placeholder="Search exams or course codes" />
        <select class="select" v-model="course" style="max-width:240px">
          <option value="">All courses</option>
          <option v-for="c in courses" :key="c.id" :value="String(c.id)">{{ c.code }} · {{ c.title }}</option>
        </select>
        <label class="switch"><input type="checkbox" v-model="openOnly" /> Open or booked only</label>
      </div>
      <div class="row-sm wrap mt-3">
        <button class="chip" :class="{ 'is-active': !kind }" @click="kind = ''">All types</button>
        <button v-for="(k, key) in KINDS" :key="key" class="chip" :class="{ 'is-active': kind === key }" @click="kind = key"><i :class="'bi bi-' + k.icon"></i> {{ k.label }}</button>
      </div>
    </div>

    <SkeletonCards v-if="loading" :count="6" :height="200" />
    <EmptyState v-else-if="!visible.length" icon="search" title="No exams match" text="Try clearing a filter.">
      <button class="btn" @click="clear">Clear filters</button>
    </EmptyState>
    <div class="grid grid-auto" v-else>
      <ExamCard v-for="e in visible" :key="e.id" :exam="e" :to="'/student/exams/' + e.id" show-examiner>
        <template v-if="e.my_booking">
          <span class="text-sm"><Badge tone="green" icon="check2">Booked</Badge> <span class="text-muted">{{ fmt.short(e.my_booking.starts_at) }}, {{ fmt.time(e.my_booking.starts_at) }}</span></span>
          <RouterLink :to="'/student/exams/' + e.id" class="btn btn-sm">Manage</RouterLink>
        </template>
        <template v-else-if="e.bookable">
          <span class="text-sm text-muted">{{ fmt.plural(e.open_seats, 'seat') }} left</span>
          <RouterLink :to="'/student/exams/' + e.id" class="btn btn-primary btn-sm">Book a slot</RouterLink>
        </template>
        <template v-else>
          <span class="text-sm text-muted">{{ e.phase === 'booking' ? 'Fully booked' : e.phase === 'evaluation' || e.phase === 'archived' ? 'Booking closed' : 'Not open yet' }}</span>
          <RouterLink :to="'/student/exams/' + e.id" class="btn btn-ghost btn-sm">Details</RouterLink>
        </template>
      </ExamCard>
    </div>`,
};
