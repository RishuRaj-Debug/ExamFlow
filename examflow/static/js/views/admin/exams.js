import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { KINDS, PHASES, fmt } from '../../core/format.js';
import { navigate, route, setQuery } from '../../core/router.js';
import ExamForm from '../../components/exam-form.js';

const html = String.raw;

export default {
  components: { ExamForm },
  setup() {
    const exams = ref([]);
    const courses = ref([]);
    const loading = ref(true);
    const q = ref(route.query.q || '');
    const courseId = ref(route.query.course_id || '');
    const phase = ref(route.query.phase || '');
    const formOpen = ref(route.query.new === '1');
    const editing = ref(null);

    async function load() {
      loading.value = true;
      try {
        const data = await api.get('/exams', { q: q.value, course_id: courseId.value });
        exams.value = data.items;
      } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    const phaseCounts = computed(() => {
      const counts = {};
      exams.value.forEach((e) => { counts[e.phase] = (counts[e.phase] || 0) + 1; });
      return counts;
    });
    const visible = computed(() => (phase.value ? exams.value.filter((e) => e.phase === phase.value) : exams.value));

    watch([q, courseId], () => { setQuery({ q: q.value, course_id: courseId.value }); load(); });
    watch(phase, () => setQuery({ phase: phase.value }));

    function openNew() { editing.value = null; formOpen.value = true; }
    function openEdit(exam) { editing.value = exam; formOpen.value = true; }
    function closeForm() { formOpen.value = false; if (route.query.new) setQuery({ new: null }); }
    function onSaved(exam) {
      const isNew = !editing.value;
      closeForm();
      if (isNew) navigate(`/admin/exams/${exam.id}`); else load();
    }

    async function remove(exam) {
      const ok = await confirmAction({ title: 'Delete exam?', message: `"${exam.title}" will be permanently removed.`, confirmText: 'Delete exam' });
      if (!ok) return;
      try { await api.del(`/exams/${exam.id}`); toast.success('Exam deleted.'); load(); } catch (e) { reportError(e); }
    }

    onMounted(async () => {
      load();
      courses.value = (await api.get('/courses')).items;
    });
    return { exams, courses, loading, q, courseId, phase, phaseCounts, visible, formOpen, editing, openNew, openEdit, closeForm, onSaved, remove, navigate, fmt, PHASES, KINDS };
  },
  template: html`
    <PageHeader title="Exams" subtitle="Create exams, assign examiners and follow each one through its life cycle.">
      <template #actions><button class="btn btn-primary" @click="openNew"><i class="bi bi-plus-lg"></i> New exam</button></template>
    </PageHeader>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap">
        <div class="toolbar grow">
          <SearchBox v-model="q" placeholder="Search by title or course…" />
          <select class="select" style="width:auto;min-width:200px" v-model="courseId">
            <option value="">All courses</option>
            <option v-for="c in courses" :key="c.id" :value="String(c.id)">{{ c.code }} · {{ c.title }}</option>
          </select>
        </div>
      </div>
      <div class="row wrap" style="padding:16px 22px 4px;gap:8px">
        <button class="chip" :class="{ 'is-active': !phase }" @click="phase = ''">All <span class="count">{{ exams.length }}</span></button>
        <button v-for="(p, key) in PHASES" :key="key" v-show="phaseCounts[key]" class="chip" :class="{ 'is-active': phase === key }" @click="phase = key">
          {{ p.label }} <span class="count">{{ phaseCounts[key] }}</span>
        </button>
      </div>

      <SkeletonRows v-if="loading" :rows="6" :height="40" />
      <EmptyState v-else-if="!visible.length" icon="journal-x" title="No exams match" text="Try a different filter, or create a new exam.">
        <button class="btn btn-primary" @click="openNew"><i class="bi bi-plus-lg"></i> New exam</button>
      </EmptyState>
      <div class="table-wrap mt-3" v-else>
        <table class="table">
          <thead><tr><th>Exam</th><th>Phase</th><th>Examiner</th><th>Booking window</th><th>Seats</th><th></th></tr></thead>
          <tbody>
            <tr v-for="e in visible" :key="e.id" class="is-clickable" @click="navigate('/admin/exams/' + e.id)">
              <td>
                <div class="row-sm"><CourseTag :course="e.course" /><span class="cell-sub"><i :class="'bi bi-' + KINDS[e.kind].icon"></i> {{ e.kind_label }}</span></div>
                <div class="cell-main mt-1">{{ e.title }}</div>
              </td>
              <td><PhaseBadge :phase="e.phase" /></td>
              <td><Person :user="e.examiner" :sub="e.examiner?.department" size="sm" /></td>
              <td class="nowrap"><div class="text-sm">{{ fmt.short(e.booking_opens_at) }} → {{ fmt.short(e.booking_closes_at) }}</div><div class="cell-sub">{{ e.stats.sessions }} sessions</div></td>
              <td style="width:170px"><CapacityBar :taken="e.stats.booked" :capacity="e.stats.capacity" /></td>
              <td @click.stop>
                <div class="table-actions">
                  <button class="icon-btn sm" title="Edit" @click="openEdit(e)"><i class="bi bi-pencil"></i></button>
                  <button class="icon-btn sm" title="Delete" @click="remove(e)" :disabled="e.stats.sessions > 0"><i class="bi bi-trash3"></i></button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <ExamForm :open="formOpen" :exam="editing" @close="closeForm" @saved="onSaved" />`,
};
