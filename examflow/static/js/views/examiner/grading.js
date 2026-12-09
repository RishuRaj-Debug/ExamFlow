// Grading queue: who still needs a mark, which marks are unpublished, and what went out recently.
import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { fmt, gradeTone } from '../../core/format.js';
import { route, setQuery } from '../../core/router.js';

const html = String.raw;

export default {
  setup() {
    const data = ref({ to_grade: [], unpublished: [], published: [] });
    const loading = ref(true);
    const tab = ref(route.query.tab || 'to_grade');
    const q = ref('');
    watch(tab, (v) => setQuery({ tab: v === 'to_grade' ? undefined : v }));

    async function load() {
      try { data.value = await api.get('/grading/queue'); } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    const tabs = computed(() => [
      { key: 'to_grade', label: 'To grade', icon: 'hourglass-split', count: data.value.to_grade.length },
      { key: 'unpublished', label: 'Not published', icon: 'eye-slash', count: data.value.unpublished.length },
      { key: 'published', label: 'Recently published', icon: 'check2-circle', count: data.value.published.length },
    ]);
    const rows = computed(() => {
      const needle = q.value.trim().toLowerCase();
      const list = data.value[tab.value] || [];
      return needle ? list.filter((b) => `${b.student.full_name} ${b.exam.title} ${b.reference}`.toLowerCase().includes(needle)) : list;
    });

    async function publish(b) {
      try {
        await api.post(`/bookings/${b.id}/result/publish`);
        toast.success(`Published ${b.student.full_name}'s result.`);
        load();
      } catch (e) { reportError(e); }
    }
    async function publishAll() {
      const list = data.value.unpublished;
      const ok = await confirmAction({ title: `Publish ${fmt.plural(list.length, 'result')}?`, message: 'Every student in this list will be notified and can see their grade and feedback.', confirmText: 'Publish all', tone: 'primary', icon: 'megaphone' });
      if (!ok) return;
      let done = 0;
      for (const b of list) {
        try { await api.post(`/bookings/${b.id}/result/publish`); done += 1; } catch (e) { reportError(e); }
      }
      toast.success(`Published ${fmt.plural(done, 'result')}.`);
      load();
    }
    async function markAbsent(b) {
      const ok = await confirmAction({ title: 'Mark as absent?', message: `${b.student.full_name} will be recorded as absent for ${b.exam.title}.`, confirmText: 'Mark absent' });
      if (!ok) return;
      try { await api.post(`/bookings/${b.id}/attendance`, { present: false }); toast.info('Marked as absent.'); load(); } catch (e) { reportError(e); }
    }

    onMounted(load);
    return { data, loading, tab, tabs, q, rows, publish, publishAll, markAbsent, fmt, gradeTone };
  },
  template: html`
    <PageHeader title="Grading" subtitle="Mark submissions against the rubric and publish results when you're ready.">
      <template #actions>
        <button class="btn btn-primary" v-if="data.unpublished.length" @click="publishAll"><i class="bi bi-megaphone"></i> Publish all ({{ data.unpublished.length }})</button>
      </template>
    </PageHeader>

    <div class="card">
      <div class="row between wrap" style="padding:6px 18px 0;gap:12px">
        <Tabs v-model="tab" :tabs="tabs" />
        <div style="width:260px;padding-bottom:8px"><SearchBox v-model="q" placeholder="Filter by student or exam" :delay="0" /></div>
      </div>
      <SkeletonRows v-if="loading" :rows="5" :height="36" />
      <EmptyState v-else-if="!rows.length" :icon="tab === 'to_grade' ? 'check2-all' : 'inbox'"
        :title="tab === 'to_grade' ? 'Nothing left to grade' : 'Nothing here'"
        :text="tab === 'to_grade' ? 'Great work. New submissions appear after each session ends.' : ''" />
      <div class="table-wrap" v-else>
        <table class="table">
          <thead><tr><th>Student</th><th>Exam</th><th>Session</th><th v-if="tab !== 'to_grade'">Score</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            <tr v-for="b in rows" :key="b.id">
              <td><Person :user="b.student" :sub="b.reference" /></td>
              <td><div class="cell-main">{{ b.exam.title }}</div><div class="cell-sub"><CourseTag :course="b.exam.course" /></div></td>
              <td><div class="cell-main">{{ fmt.date(b.slot.starts_at) }}</div><div class="cell-sub">{{ fmt.relative(b.slot.starts_at) }}</div></td>
              <td v-if="tab !== 'to_grade'">
                <div class="row-sm" v-if="b.result">
                  <Badge :tone="gradeTone(b.result.grade)">{{ b.result.grade }}</Badge>
                  <span class="tnum bold">{{ fmt.pct(b.result.percentage) }}</span>
                  <span class="text-faint text-sm">{{ fmt.num(b.result.total_score, 2) }}/{{ b.result.total_marks }}</span>
                </div>
              </td>
              <td>
                <div class="table-actions">
                  <template v-if="tab === 'to_grade'">
                    <button class="btn btn-ghost btn-sm" @click="markAbsent(b)"><i class="bi bi-person-x"></i> Absent</button>
                    <RouterLink :to="'/grade/' + b.id" class="btn btn-primary btn-sm"><i class="bi bi-pencil-square"></i> Grade</RouterLink>
                  </template>
                  <template v-else-if="tab === 'unpublished'">
                    <RouterLink :to="'/grade/' + b.id" class="btn btn-sm">Edit</RouterLink>
                    <button class="btn btn-success btn-sm" @click="publish(b)"><i class="bi bi-megaphone"></i> Publish</button>
                  </template>
                  <RouterLink v-else :to="'/grade/' + b.id" class="btn btn-ghost btn-sm">View</RouterLink>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`,
};
