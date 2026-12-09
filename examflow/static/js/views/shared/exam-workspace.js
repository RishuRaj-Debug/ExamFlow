// One exam, four tabs: overview, rubric, sessions and results. Used by admins and examiners.
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { KINDS, fmt, gradeTone, localDay, toInput } from '../../core/format.js';
import { navigate, route, setQuery } from '../../core/router.js';
import { session } from '../../core/store.js';
import ExamForm from '../../components/exam-form.js';

const html = String.raw;
const SEGMENT_COLORS = ['#5b45e3', '#14b8a6', '#f59e0b', '#ec4899', '#0ea5e9', '#8b5cf6', '#10b981', '#ef4444'];

export default {
  components: { ExamForm },
  setup() {
    const id = route.params.id;
    const isAdmin = session.role === 'admin';
    const base = isAdmin ? '/admin' : '/examiner';
    const tab = ref(route.query.tab || 'overview');
    const exam = ref(null);
    const slots = ref([]);
    const roster = ref([]);
    const analytics = ref(null);
    const loading = ref(true);
    const editOpen = ref(false);

    async function loadExam() {
      try { exam.value = await api.get(`/exams/${id}`); } catch (e) { reportError(e); navigate(base + '/exams'); }
    }
    async function loadSlots() { slots.value = (await api.get(`/exams/${id}/slots`)).items; }
    async function loadResults() {
      const [r, a] = await Promise.all([api.get(`/exams/${id}/roster`), api.get(`/exams/${id}/analytics`)]);
      roster.value = r.items;
      analytics.value = a;
    }
    async function refreshAll() {
      await Promise.all([loadExam(), loadSlots().catch(reportError), loadResults().catch(reportError)]);
      loading.value = false;
    }
    watch(tab, (t) => setQuery({ tab: t === 'overview' ? null : t }));

    const tabs = computed(() => [
      { key: 'overview', label: 'Overview', icon: 'info-circle' },
      { key: 'rubric', label: 'Rubric', icon: 'ui-checks-grid', count: exam.value?.criteria.length },
      { key: 'sessions', label: 'Sessions', icon: 'calendar3', count: slots.value.length },
      { key: 'results', label: 'Results', icon: 'award', count: exam.value?.stats.graded },
    ]);

    // ------------------------------------------------------------ overview
    const now = Date.now();
    const lifecycle = computed(() => {
      const e = exam.value;
      if (!e) return [];
      const t = (iso) => new Date(iso).getTime();
      const first = slots.value[0]?.starts_at;
      const last = slots.value[slots.value.length - 1]?.ends_at;
      return [
        { label: 'Session setup', when: `${fmt.short(e.slot_opens_at)} – ${fmt.short(e.slot_closes_at)}`, start: t(e.slot_opens_at), end: t(e.slot_closes_at) },
        { label: 'Booking window', when: `${fmt.short(e.booking_opens_at)} – ${fmt.short(e.booking_closes_at)}`, start: t(e.booking_opens_at), end: t(e.booking_closes_at) },
        { label: 'Sessions run', when: first ? `${fmt.short(first)} – ${fmt.short(last)}` : 'No sessions yet', start: first ? t(first) : Infinity, end: last ? t(last) : Infinity },
        { label: 'Results', when: `${e.stats.published} of ${e.stats.booked - e.stats.absent} published`, start: last ? t(last) : Infinity, end: Infinity },
      ].map((s) => ({ ...s, done: now > s.end, current: now >= s.start && now <= s.end }));
    });

    async function setState(state) {
      try {
        exam.value = await api.patch(`/exams/${id}`, { state });
        toast.success(state === 'published' ? 'Exam published – students can now see it.' : state === 'archived' ? 'Exam archived.' : 'Exam moved back to draft.');
      } catch (e) { reportError(e); }
    }
    async function onSaved() { editOpen.value = false; refreshAll(); }

    // ------------------------------------------------------------ rubric
    const weightTotal = computed(() => (exam.value?.criteria || []).reduce((s, c) => s + c.weight, 0));
    const segments = computed(() => (exam.value?.criteria || []).map((c, i) => ({
      ...c, share: weightTotal.value ? (c.weight / weightTotal.value) * 100 : 0, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length],
    })));
    const critModal = ref(false);
    const critEditing = ref(null);
    const critForm = reactive({ title: '', max_score: 10, weight: 1, guidance: '' });
    const critErrors = ref({});
    function openCriterion(c = null) {
      critEditing.value = c;
      critErrors.value = {};
      Object.assign(critForm, c ? { title: c.title, max_score: c.max_score, weight: c.weight, guidance: c.guidance || '' } : { title: '', max_score: 10, weight: 1, guidance: '' });
      critModal.value = true;
    }
    async function saveCriterion() {
      critErrors.value = {};
      try {
        if (critEditing.value) await api.patch(`/criteria/${critEditing.value.id}`, critForm);
        else await api.post(`/exams/${id}/criteria`, critForm);
        critModal.value = false;
        toast.success('Rubric updated.');
        loadExam();
      } catch (e) { critErrors.value = e.fields; if (!Object.keys(e.fields).length) toast.error(e.message); }
    }
    async function deleteCriterion(c) {
      const ok = await confirmAction({ title: 'Remove criterion?', message: `"${c.title}" will be removed from the rubric.`, confirmText: 'Remove' });
      if (!ok) return;
      try { await api.del(`/criteria/${c.id}`); loadExam(); } catch (e) { reportError(e); }
    }
    async function moveCriterion(index, delta) {
      const ids = exam.value.criteria.map((c) => c.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + delta, 0, moved);
      try { exam.value.criteria = (await api.put(`/exams/${id}/criteria/order`, { ids })).items; } catch (e) { reportError(e); }
    }

    // ------------------------------------------------------------ sessions
    const slotDays = computed(() => {
      const groups = {};
      for (const s of slots.value) (groups[fmt.dayKey(s.starts_at)] ||= []).push(s);
      return Object.entries(groups).map(([day, items]) => ({ day, items }));
    });
    const slotModal = ref(false);
    const slotEditing = ref(null);
    const slotForm = reactive({ starts_at: '', ends_at: '', capacity: 6, location: '', notes: '' });
    const slotErrors = ref({});
    const batchModal = ref(false);
    const batchForm = reactive({ day: localDay(1), first_start: '10:00', last_end: '13:00', session_minutes: 30, gap_minutes: 0, capacity: 1, location: '' });
    const batchErrors = ref({});
    const batchPreview = computed(() => {
      const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      if (!batchForm.first_start || !batchForm.last_end || !batchForm.session_minutes) return 0;
      let cursor = toMin(batchForm.first_start);
      const stop = toMin(batchForm.last_end);
      let n = 0;
      while (cursor + batchForm.session_minutes <= stop && n < 40) { n++; cursor += batchForm.session_minutes + (batchForm.gap_minutes || 0); }
      return n;
    });
    const savingSlot = ref(false);

    function openSlot(s = null) {
      slotEditing.value = s;
      slotErrors.value = {};
      const e = exam.value;
      Object.assign(slotForm, s
        ? { starts_at: toInput(s.starts_at), ends_at: toInput(s.ends_at), capacity: s.capacity, location: s.location || '', notes: s.notes || '' }
        : { starts_at: localDay(1) + 'T10:00', ends_at: '', capacity: 6, location: slots.value.at(-1)?.location || '', notes: '' });
      if (!s && e) {
        const end = new Date(slotForm.starts_at);
        end.setMinutes(end.getMinutes() + e.duration_minutes);
        slotForm.ends_at = toInput(new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString());
      }
      slotModal.value = true;
    }
    async function saveSlot() {
      savingSlot.value = true;
      slotErrors.value = {};
      try {
        if (slotEditing.value) await api.patch(`/slots/${slotEditing.value.id}`, slotForm);
        else await api.post('/slots', { ...slotForm, exam_id: Number(id) });
        slotModal.value = false;
        toast.success(slotEditing.value ? 'Session updated.' : 'Session added.');
        loadSlots(); loadExam();
      } catch (e) { slotErrors.value = e.fields; if (!Object.keys(e.fields).length) toast.error(e.message); } finally { savingSlot.value = false; }
    }
    function openBatch() {
      batchErrors.value = {};
      batchForm.session_minutes = exam.value.duration_minutes;
      batchForm.location = slots.value.at(-1)?.location || '';
      batchModal.value = true;
    }
    async function saveBatch() {
      savingSlot.value = true;
      batchErrors.value = {};
      try {
        const res = await api.post('/slots/batch', { ...batchForm, exam_id: Number(id) });
        batchModal.value = false;
        toast.success(`Created ${fmt.plural(res.created.length, 'session')}` + (res.skipped ? ` (${res.skipped} skipped for overlaps)` : '.'));
        loadSlots(); loadExam();
      } catch (e) { batchErrors.value = e.fields; if (!Object.keys(e.fields).length) toast.error(e.message); } finally { savingSlot.value = false; }
    }
    async function deleteSlot(s) {
      const ok = await confirmAction({ title: 'Delete session?', message: `${fmt.date(s.starts_at)}, ${fmt.range(s.starts_at, s.ends_at)} will be removed.`, confirmText: 'Delete' });
      if (!ok) return;
      try { await api.del(`/slots/${s.id}`); toast.success('Session deleted.'); loadSlots(); loadExam(); } catch (e) { reportError(e); }
    }
    const rosterSlot = ref(null);
    const rosterItems = ref([]);
    async function openRoster(s) {
      rosterSlot.value = s;
      rosterItems.value = [];
      try { rosterItems.value = (await api.get(`/slots/${s.id}/roster`)).items; } catch (e) { reportError(e); }
    }
    async function attendance(b, present) {
      try {
        await api.post(`/bookings/${b.id}/attendance`, { present });
        toast.info(`${b.student.full_name} marked ${present ? 'present' : 'absent'}.`);
        openRoster(rosterSlot.value);
        loadResults();
      } catch (e) { reportError(e); }
    }

    // ------------------------------------------------------------ results
    const unpublishedCount = computed(() => roster.value.filter((b) => b.result && !b.result.published).length);
    const distribution = computed(() => (analytics.value?.distribution || []).map((d) => ({ label: d.label.split('-')[0], value: d.count, title: d.label + '%' })));
    async function publishAll() {
      const ok = await confirmAction({ title: `Publish ${fmt.plural(unpublishedCount.value, 'result')}?`, message: 'Students will be notified and can see their scores and feedback immediately.', confirmText: 'Publish', tone: 'green', icon: 'megaphone' });
      if (!ok) return;
      try {
        const res = await api.post(`/exams/${id}/results/publish`);
        toast.success(`${fmt.plural(res.published, 'result')} published.`);
        refreshAll();
      } catch (e) { reportError(e); }
    }
    async function publishOne(b) {
      try { await api.post(`/bookings/${b.id}/result/publish`); toast.success(`Result published for ${b.student.full_name}.`); loadResults(); loadExam(); } catch (e) { reportError(e); }
    }
    async function exportCsv() {
      try { await api.download(`/exams/${id}/results.csv`, 'results.csv'); } catch (e) { reportError(e); }
    }

    onMounted(refreshAll);
    return {
      isAdmin, base, tab, tabs, exam, slots, roster, analytics, loading, editOpen, lifecycle, setState, onSaved,
      weightTotal, segments, critModal, critEditing, critForm, critErrors, openCriterion, saveCriterion, deleteCriterion, moveCriterion,
      slotDays, slotModal, slotEditing, slotForm, slotErrors, batchModal, batchForm, batchErrors, batchPreview, savingSlot,
      openSlot, saveSlot, openBatch, saveBatch, deleteSlot, rosterSlot, rosterItems, openRoster, attendance,
      unpublishedCount, distribution, publishAll, publishOne, exportCsv, navigate, fmt, gradeTone, KINDS,
    };
  },
  template: html`
    <div v-if="loading" class="page-loading"><div class="spinner"></div></div>
    <template v-else-if="exam">
      <PageHeader :title="exam.title">
        <template #above>
          <RouterLink :to="base + '/exams'" class="back-link"><i class="bi bi-arrow-left"></i> All exams</RouterLink>
        </template>
        <template #below>
          <div class="row wrap mt-2" style="gap:8px">
            <CourseTag :course="exam.course" />
            <PhaseBadge :phase="exam.phase" />
            <Badge tone="neutral" :icon="KINDS[exam.kind].icon">{{ exam.kind_label }}</Badge>
            <span class="text-sm text-muted">{{ exam.course.title }}</span>
          </div>
        </template>
        <template #actions>
          <button class="btn" @click="exportCsv"><i class="bi bi-download"></i> Export CSV</button>
          <template v-if="isAdmin">
            <button v-if="exam.state === 'draft'" class="btn btn-success" @click="setState('published')"><i class="bi bi-send"></i> Publish</button>
            <button v-else-if="exam.state === 'published'" class="btn btn-ghost" @click="setState('archived')"><i class="bi bi-archive"></i> Archive</button>
            <button v-else class="btn btn-ghost" @click="setState('published')"><i class="bi bi-arrow-counterclockwise"></i> Restore</button>
            <button class="btn btn-primary" @click="editOpen = true"><i class="bi bi-pencil"></i> Edit exam</button>
          </template>
        </template>
      </PageHeader>

      <Tabs :tabs="tabs" v-model="tab" class="mb-4" />

      <!-- ============ OVERVIEW ============ -->
      <div v-if="tab === 'overview'" class="stack-lg fade-in">
        <div class="grid grid-4">
          <StatCard icon="calendar3" tone="primary" label="Sessions" :value="exam.stats.sessions" :meta="exam.stats.capacity + ' seats in total'" />
          <StatCard icon="people" tone="green" label="Students booked" :value="exam.stats.booked" :meta="exam.stats.capacity ? Math.round(exam.stats.booked / exam.stats.capacity * 100) + '% of capacity' : 'No sessions yet'" />
          <StatCard icon="clipboard-check" tone="amber" label="Graded" :value="exam.stats.graded" :meta="exam.stats.absent + ' absent'" />
          <StatCard icon="megaphone" tone="pink" label="Published" :value="exam.stats.published" :meta="analytics?.average != null ? 'Average ' + fmt.pct(analytics.average) : 'No results yet'" />
        </div>

        <div class="card">
          <div class="card-header"><div><div class="card-title">Life cycle</div><div class="card-sub">The exam moves through these phases automatically based on its time windows.</div></div></div>
          <div class="card-body">
            <div class="phase-track">
              <div v-for="s in lifecycle" :key="s.label" class="phase-step" :class="{ done: s.done, current: s.current }">
                <div class="label">{{ s.label }} <Badge v-if="s.current" tone="green" style="margin-left:4px">Now</Badge></div>
                <div class="when">{{ s.when }}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="split">
          <div class="card">
            <div class="card-header"><div class="card-title">Instructions for students</div></div>
            <div class="card-body">
              <p class="text-2" style="white-space:pre-line" v-if="exam.instructions">{{ exam.instructions }}</p>
              <p class="text-faint" v-else>No instructions yet.<span v-if="isAdmin"> Add some with “Edit exam”.</span></p>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><div class="card-title">Details</div></div>
            <div class="card-body">
              <dl class="kv">
                <dt>Examiner</dt><dd><Person :user="exam.examiner" :sub="exam.examiner?.department" size="sm" /></dd>
                <dt>Duration</dt><dd>{{ fmt.minutes(exam.duration_minutes) }} per student</dd>
                <dt>Total marks</dt><dd>{{ exam.total_marks }}</dd>
                <dt>Pass mark</dt><dd>{{ exam.pass_percentage }}%</dd>
                <dt>Visibility</dt><dd style="text-transform:capitalize">{{ exam.state }}</dd>
              </dl>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ RUBRIC ============ -->
      <div v-else-if="tab === 'rubric'" class="stack fade-in">
        <div class="callout tone-amber" v-if="exam.rubric_locked"><i class="bi bi-lock"></i><div><strong>Rubric locked.</strong> Grading has started, so scores and weights can't change. You can still edit titles and guidance.</div></div>
        <div class="card">
          <div class="card-header bordered">
            <div><div class="card-title">Marking rubric</div><div class="card-sub">Final mark = weighted average of each criterion, scaled to {{ exam.total_marks }} marks.</div></div>
            <button class="btn btn-primary btn-sm" @click="openCriterion()" :disabled="exam.rubric_locked"><i class="bi bi-plus-lg"></i> Add criterion</button>
          </div>
          <div v-if="segments.length" style="padding:16px 22px 4px">
            <div class="row" style="height:12px;gap:3px">
              <div v-for="s in segments" :key="s.id" :style="{ flex: s.share, background: s.color, height: '100%', borderRadius: '6px' }" :title="s.title + ': ' + s.share.toFixed(0) + '%'"></div>
            </div>
          </div>
          <EmptyState v-if="!exam.criteria.length" icon="ui-checks-grid" title="No rubric yet" text="Without a rubric, examiners enter the total score directly. Add criteria for structured, transparent grading.">
            <button class="btn btn-primary" @click="openCriterion()"><i class="bi bi-plus-lg"></i> Add first criterion</button>
          </EmptyState>
          <div v-for="(c, i) in segments" :key="c.id" class="rubric-item">
            <div class="rubric-num" :style="{ background: c.color + '22', color: c.color }">{{ i + 1 }}</div>
            <div>
              <div class="cell-main">{{ c.title }}</div>
              <div class="text-sm text-muted" v-if="c.guidance">{{ c.guidance }}</div>
              <div class="row-sm wrap mt-2">
                <Badge tone="neutral">Out of {{ c.max_score }}</Badge>
                <Badge tone="primary">Weight {{ c.weight }} · {{ c.share.toFixed(0) }}%</Badge>
              </div>
            </div>
            <div class="row-sm">
              <button class="icon-btn sm" :disabled="i === 0" @click="moveCriterion(i, -1)" title="Move up"><i class="bi bi-arrow-up"></i></button>
              <button class="icon-btn sm" :disabled="i === segments.length - 1" @click="moveCriterion(i, 1)" title="Move down"><i class="bi bi-arrow-down"></i></button>
              <button class="icon-btn sm" @click="openCriterion(c)" title="Edit"><i class="bi bi-pencil"></i></button>
              <button class="icon-btn sm" @click="deleteCriterion(c)" :disabled="exam.rubric_locked" title="Remove"><i class="bi bi-trash3"></i></button>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ SESSIONS ============ -->
      <div v-else-if="tab === 'sessions'" class="stack fade-in">
        <div class="row between wrap">
          <p class="text-muted text-sm">Session setup: <strong class="text-2">{{ fmt.dateTime(exam.slot_opens_at) }}</strong> → <strong class="text-2">{{ fmt.dateTime(exam.slot_closes_at) }}</strong><span v-if="isAdmin"> · admins can add sessions at any time</span></p>
          <div class="row-sm">
            <button class="btn" @click="openBatch"><i class="bi bi-magic"></i> Generate sessions</button>
            <button class="btn btn-primary" @click="openSlot()"><i class="bi bi-plus-lg"></i> Add session</button>
          </div>
        </div>
        <div class="card" v-if="!slots.length">
          <EmptyState icon="calendar-plus" title="No sessions yet" text="Add sessions one by one, or generate a full day of back-to-back sessions in one go.">
            <button class="btn btn-primary" @click="openBatch"><i class="bi bi-magic"></i> Generate sessions</button>
          </EmptyState>
        </div>
        <div class="card" v-for="d in slotDays" :key="d.day">
          <div class="card-header bordered"><div class="row"><DateTile :iso="d.items[0].starts_at" /><div><div class="card-title">{{ fmt.date(d.items[0].starts_at) }}</div><div class="card-sub">{{ fmt.plural(d.items.length, 'session') }} · {{ fmt.relative(d.items[0].starts_at) }}</div></div></div></div>
          <div class="list">
            <div class="list-item" v-for="s in d.items" :key="s.id">
              <div class="list-icon" :class="s.has_ended ? 'tone-neutral' : 'tone-primary'"><i class="bi bi-clock"></i></div>
              <div class="grow">
                <div class="cell-main">{{ fmt.range(s.starts_at, s.ends_at) }} <Badge v-if="s.has_ended" tone="neutral">Finished</Badge><Badge v-else-if="s.has_started" tone="green" dot>In progress</Badge></div>
                <div class="cell-sub"><i class="bi bi-geo-alt"></i> {{ s.location || 'Location TBA' }}<span v-if="isAdmin"> · {{ s.examiner.full_name }}</span></div>
              </div>
              <div style="width:170px" class="hide-sm"><CapacityBar :taken="s.seats_taken" :capacity="s.capacity" /></div>
              <div class="row-sm">
                <button class="btn btn-sm" @click="openRoster(s)"><i class="bi bi-people"></i> Roster</button>
                <button class="icon-btn sm" title="Edit" @click="openSlot(s)" :disabled="s.has_started"><i class="bi bi-pencil"></i></button>
                <button class="icon-btn sm" title="Delete" @click="deleteSlot(s)" :disabled="s.seats_taken > 0"><i class="bi bi-trash3"></i></button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ RESULTS ============ -->
      <div v-else-if="tab === 'results'" class="stack-lg fade-in">
        <div class="grid grid-4" v-if="analytics">
          <StatCard icon="clipboard-data" tone="primary" label="Graded" :value="analytics.count" :meta="roster.length + ' students booked'" />
          <StatCard icon="graph-up" tone="green" label="Average" :value="fmt.pct(analytics.average)" :meta="'Median ' + fmt.pct(analytics.median)" />
          <StatCard icon="patch-check" tone="blue" label="Pass rate" :value="fmt.pct(analytics.pass_rate)" :meta="'Pass mark ' + exam.pass_percentage + '%'" />
          <StatCard icon="arrows-expand" tone="amber" label="Range" :value="analytics.count ? fmt.num(analytics.lowest) + '–' + fmt.num(analytics.highest) + '%' : '—'" meta="Lowest to highest" />
        </div>

        <div class="split-even" v-if="analytics?.count">
          <div class="card">
            <div class="card-header"><div><div class="card-title">Score distribution</div><div class="card-sub">Number of students per 10% band</div></div></div>
            <div class="card-body"><BarChart :data="distribution" :height="200" /></div>
          </div>
          <div class="card">
            <div class="card-header"><div><div class="card-title">Criterion performance</div><div class="card-sub">Average score as a percentage of each maximum</div></div></div>
            <div class="card-body stack-sm">
              <div v-for="c in analytics.criteria" :key="c.id">
                <div class="row between text-sm mb-1"><span>{{ c.title }}</span><strong>{{ fmt.pct(c.average) }}</strong></div>
                <div class="progress"><span :style="{ width: (c.average || 0) + '%' }"></span></div>
              </div>
              <p class="text-muted text-sm" v-if="!analytics.criteria.length">This exam has no rubric criteria.</p>
              <div class="row wrap mt-2" style="gap:6px">
                <Badge v-for="(n, g) in analytics.grades" :key="g" :tone="gradeTone(g)">{{ g }} × {{ n }}</Badge>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header bordered">
            <div><div class="card-title">Students</div><div class="card-sub">{{ unpublishedCount }} graded result(s) waiting to be published</div></div>
            <button class="btn btn-success btn-sm" :disabled="!unpublishedCount" @click="publishAll"><i class="bi bi-megaphone"></i> Publish all graded</button>
          </div>
          <EmptyState v-if="!roster.length" icon="people" title="No bookings yet" text="Students appear here once they book a session." />
          <div class="table-wrap" v-else>
            <table class="table">
              <thead><tr><th>Student</th><th>Session</th><th>Status</th><th>Score</th><th></th></tr></thead>
              <tbody>
                <tr v-for="b in roster" :key="b.id">
                  <td><Person :user="b.student" :sub="b.reference" /></td>
                  <td class="nowrap"><div class="text-sm">{{ fmt.date(b.slot.starts_at) }}</div><div class="cell-sub">{{ fmt.range(b.slot.starts_at, b.slot.ends_at) }}</div></td>
                  <td><StatusBadge :status="b.status" /> <Badge v-if="b.needs_grading" tone="amber">Needs grade</Badge></td>
                  <td>
                    <div class="row-sm" v-if="b.result">
                      <strong class="tnum">{{ fmt.num(b.result.total_score, 2) }}/{{ b.result.total_marks }}</strong>
                      <Badge :tone="gradeTone(b.result.grade)">{{ b.result.grade }}</Badge>
                      <Badge :tone="b.result.published ? 'green' : 'neutral'" dot>{{ b.result.published ? 'Published' : 'Draft' }}</Badge>
                    </div>
                    <span v-else class="text-faint">—</span>
                  </td>
                  <td>
                    <div class="table-actions">
                      <button v-if="b.result && !b.result.published" class="btn btn-sm btn-ghost" @click="publishOne(b)">Publish</button>
                      <button v-if="b.slot.has_started && (b.status === 'confirmed' || b.status === 'completed')" class="btn btn-sm" :class="b.result ? '' : 'btn-primary'" @click="navigate('/grade/' + b.id)">
                        <i :class="b.result ? 'bi bi-pencil' : 'bi bi-clipboard-check'"></i> {{ b.result ? 'Edit grade' : 'Grade' }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- ============ MODALS ============ -->
      <ExamForm v-if="isAdmin" :open="editOpen" :exam="exam" @close="editOpen = false" @saved="onSaved" />

      <Modal :open="critModal" :title="critEditing ? 'Edit criterion' : 'Add criterion'" @close="critModal = false">
        <form class="field-grid" id="crit-form" @submit.prevent="saveCriterion">
          <Field label="Criterion" :error="critErrors.title" span><input class="input" v-model="critForm.title" placeholder="e.g. Conceptual clarity" /></Field>
          <Field label="Maximum score" :error="critErrors.max_score"><input class="input" type="number" min="1" v-model.number="critForm.max_score" :disabled="exam.rubric_locked" /></Field>
          <Field label="Weight" :error="critErrors.weight" hint="Relative importance, e.g. 0.4 or 2"><input class="input" type="number" min="0.01" step="0.05" v-model.number="critForm.weight" :disabled="exam.rubric_locked" /></Field>
          <Field label="Guidance for examiners" optional :error="critErrors.guidance" span><textarea class="textarea" v-model="critForm.guidance" placeholder="What does a top score look like?"></textarea></Field>
        </form>
        <template #footer>
          <button class="btn" @click="critModal = false">Cancel</button>
          <button class="btn btn-primary" type="submit" form="crit-form">Save criterion</button>
        </template>
      </Modal>

      <Modal :open="slotModal" :title="slotEditing ? 'Edit session' : 'Add a session'" :subtitle="'Each student needs ' + fmt.minutes(exam.duration_minutes) + '.'" @close="slotModal = false">
        <form class="field-grid" id="slot-form" @submit.prevent="saveSlot">
          <Field label="Starts" :error="slotErrors.starts_at"><input class="input" type="datetime-local" v-model="slotForm.starts_at" /></Field>
          <Field label="Ends" :error="slotErrors.ends_at"><input class="input" type="datetime-local" v-model="slotForm.ends_at" /></Field>
          <Field label="Capacity" :error="slotErrors.capacity" hint="Students who can book this session"><input class="input" type="number" min="1" v-model.number="slotForm.capacity" /></Field>
          <Field label="Location" optional :error="slotErrors.location"><input class="input" v-model="slotForm.location" placeholder="Room 204 or a meeting link" /></Field>
          <Field label="Notes" optional :error="slotErrors.notes" span><textarea class="textarea" v-model="slotForm.notes" style="min-height:70px"></textarea></Field>
        </form>
        <template #footer>
          <button class="btn" @click="slotModal = false">Cancel</button>
          <button class="btn btn-primary" :class="{ 'is-loading': savingSlot }" type="submit" form="slot-form">{{ slotEditing ? 'Save session' : 'Add session' }}</button>
        </template>
      </Modal>

      <Modal :open="batchModal" title="Generate sessions" subtitle="Split a block of time into back-to-back sessions." @close="batchModal = false">
        <form class="field-grid" id="batch-form" @submit.prevent="saveBatch">
          <Field label="Day" :error="batchErrors.day" span><input class="input" type="date" v-model="batchForm.day" /></Field>
          <Field label="First session starts" :error="batchErrors.first_start"><input class="input" type="time" v-model="batchForm.first_start" /></Field>
          <Field label="Last session ends by" :error="batchErrors.last_end"><input class="input" type="time" v-model="batchForm.last_end" /></Field>
          <Field label="Session length (min)" :error="batchErrors.session_minutes"><input class="input" type="number" :min="exam.duration_minutes" v-model.number="batchForm.session_minutes" /></Field>
          <Field label="Break between (min)" :error="batchErrors.gap_minutes"><input class="input" type="number" min="0" v-model.number="batchForm.gap_minutes" /></Field>
          <Field label="Seats per session" :error="batchErrors.capacity"><input class="input" type="number" min="1" v-model.number="batchForm.capacity" /></Field>
          <Field label="Location" optional :error="batchErrors.location"><input class="input" v-model="batchForm.location" /></Field>
        </form>
        <div class="callout tone-primary mt-3"><i class="bi bi-magic"></i><div>This creates <strong>{{ fmt.plural(batchPreview, 'session') }}</strong> with {{ fmt.plural(batchPreview * (batchForm.capacity || 0), 'seat') }} in total. Overlapping sessions are skipped.</div></div>
        <template #footer>
          <button class="btn" @click="batchModal = false">Cancel</button>
          <button class="btn btn-primary" :class="{ 'is-loading': savingSlot }" :disabled="!batchPreview" type="submit" form="batch-form">Generate</button>
        </template>
      </Modal>

      <Modal :open="!!rosterSlot" title="Session roster" :subtitle="rosterSlot ? fmt.date(rosterSlot.starts_at) + ' · ' + fmt.range(rosterSlot.starts_at, rosterSlot.ends_at) : ''" size="lg" @close="rosterSlot = null">
        <EmptyState v-if="!rosterItems.length" icon="people" title="Nobody booked yet" compact />
        <div class="list card" v-else>
          <div class="list-item" v-for="b in rosterItems" :key="b.id">
            <Person :user="b.student" :sub="b.reference" />
            <div class="row-sm" style="margin-left:auto">
              <StatusBadge :status="b.status" />
              <template v-if="rosterSlot.has_started && !b.result && (b.status === 'confirmed' || b.status === 'absent')">
                <button v-if="b.status === 'confirmed'" class="btn btn-sm btn-ghost" @click="attendance(b, false)">Mark absent</button>
                <button v-else class="btn btn-sm btn-ghost" @click="attendance(b, true)">Mark present</button>
              </template>
              <button v-if="rosterSlot.has_started && (b.status === 'confirmed' || b.status === 'completed')" class="btn btn-sm btn-primary" @click="navigate('/grade/' + b.id)">{{ b.result ? 'Edit grade' : 'Grade' }}</button>
            </div>
          </div>
        </div>
      </Modal>
    </template>`,
};
