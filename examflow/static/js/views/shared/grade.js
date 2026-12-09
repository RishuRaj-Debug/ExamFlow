// Grade one booking against the exam rubric, with a live score preview.
import { computed, onMounted, reactive, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { fmt, gradeTone } from '../../core/format.js';
import { navigate, route } from '../../core/router.js';
import { session } from '../../core/store.js';

const html = String.raw;
const BANDS = [[90, 'A+'], [80, 'A'], [70, 'B'], [60, 'C'], [50, 'D']];

export default {
  setup() {
    const id = route.params.id;
    const booking = ref(null);
    const exam = ref(null);
    const result = ref(null);
    const loading = ref(true);
    const saving = ref('');
    const errors = ref({});
    const scores = reactive({});
    const comments = reactive({});
    const form = reactive({ total_score: '', feedback: '' });
    const back = session.role === 'admin' ? '/admin/exams' : '/examiner/grading';

    async function load() {
      try {
        booking.value = await api.get(`/bookings/${id}`);
        exam.value = booking.value.exam_detail;
        result.value = booking.value.result ? await api.get(`/bookings/${id}/result`) : null;
        for (const c of exam.value.criteria) {
          const saved = result.value?.scores.find((s) => s.criterion_id === c.id);
          scores[c.id] = saved?.score ?? Math.round(c.max_score * 0.7 * 2) / 2;
          comments[c.id] = saved?.comment || '';
        }
        form.total_score = result.value?.total_score ?? '';
        form.feedback = result.value?.feedback || '';
      } catch (e) { reportError(e); navigate(back); } finally { loading.value = false; }
    }

    const hasRubric = computed(() => exam.value?.criteria.length > 0);
    const total = computed(() => {
      const e = exam.value;
      if (!e) return 0;
      if (!hasRubric.value) return Number(form.total_score) || 0;
      const weights = e.criteria.reduce((s, c) => s + c.weight, 0);
      const blended = e.criteria.reduce((s, c) => s + ((Number(scores[c.id]) || 0) / c.max_score) * c.weight, 0) / (weights || 1);
      return Math.round(blended * e.total_marks * 100) / 100;
    });
    const percentage = computed(() => (exam.value ? Math.round((total.value / exam.value.total_marks) * 1000) / 10 : 0));
    const grade = computed(() => {
      if (!exam.value) return '—';
      if (percentage.value < exam.value.pass_percentage) return 'F';
      return (BANDS.find(([floor]) => percentage.value >= floor) || [0, 'E'])[1];
    });

    async function save(publish = false) {
      saving.value = publish ? 'publish' : 'save';
      errors.value = {};
      try {
        const payload = { feedback: form.feedback };
        if (hasRubric.value) payload.scores = exam.value.criteria.map((c) => ({ criterion_id: c.id, score: scores[c.id], comment: comments[c.id] }));
        else payload.total_score = form.total_score;
        result.value = await api.put(`/bookings/${id}/result`, payload);
        if (publish) {
          result.value = await api.post(`/bookings/${id}/result/publish`);
          toast.success(`Result published. ${booking.value.student.full_name} has been notified.`);
          navigate(back);
        } else {
          toast.success('Grade saved as a draft.');
        }
      } catch (e) {
        errors.value = e.fields;
        toast.error(e.message);
      } finally { saving.value = ''; }
    }

    async function markAbsent() {
      const ok = await confirmAction({ title: 'Mark as absent?', message: `${booking.value.student.full_name} will be recorded as absent and won't receive a grade.`, confirmText: 'Mark absent' });
      if (!ok) return;
      try {
        await api.post(`/bookings/${id}/attendance`, { present: false });
        toast.info('Marked as absent.');
        navigate(back);
      } catch (e) { reportError(e); }
    }

    onMounted(load);
    return { booking, exam, result, loading, saving, errors, scores, comments, form, hasRubric, total, percentage, grade, save, markAbsent, back, fmt, gradeTone };
  },
  template: html`
    <div v-if="loading" class="page-loading"><div class="spinner"></div></div>
    <template v-else-if="booking">
      <PageHeader title="Grade submission" :subtitle="exam.title">
        <template #above><RouterLink :to="back" class="back-link"><i class="bi bi-arrow-left"></i> Back</RouterLink></template>
        <template #actions>
          <button class="btn btn-ghost" v-if="!result" @click="markAbsent"><i class="bi bi-person-x"></i> Mark absent</button>
        </template>
      </PageHeader>

      <div class="split">
        <div class="stack">
          <div class="callout tone-amber" v-if="result?.published"><i class="bi bi-broadcast"></i><div>This result is <strong>published</strong>. Changes you save are visible to the student straight away.</div></div>

          <div class="card">
            <div class="card-header bordered"><div><div class="card-title">{{ hasRubric ? 'Rubric scores' : 'Total score' }}</div><div class="card-sub">{{ hasRubric ? 'Score each criterion; the final mark is calculated for you.' : 'This exam has no rubric, so enter the total directly.' }}</div></div></div>
            <div class="card-body">
              <template v-if="hasRubric">
                <div class="criterion-row" v-for="(c, i) in exam.criteria" :key="c.id">
                  <div class="row between top">
                    <div>
                      <div class="cell-main">{{ i + 1 }}. {{ c.title }}</div>
                      <div class="text-sm text-muted" v-if="c.guidance">{{ c.guidance }}</div>
                    </div>
                    <div class="row-sm shrink-0">
                      <input class="input input-sm score-input" type="number" min="0" :max="c.max_score" step="0.5" v-model.number="scores[c.id]" :class="{ 'has-error': errors['criterion_' + c.id] }" />
                      <span class="text-muted text-sm">/ {{ c.max_score }}</span>
                    </div>
                  </div>
                  <input type="range" class="range" min="0" :max="c.max_score" step="0.5" v-model.number="scores[c.id]" />
                  <div class="field-error" v-if="errors['criterion_' + c.id]">{{ errors['criterion_' + c.id] }}</div>
                  <input class="input input-sm" v-model="comments[c.id]" placeholder="Optional comment on this criterion" />
                </div>
              </template>
              <Field v-else label="Total score" :error="errors.total_score" :hint="'Out of ' + exam.total_marks">
                <input class="input" type="number" min="0" :max="exam.total_marks" step="0.5" v-model.number="form.total_score" style="max-width:200px" />
              </Field>
            </div>
          </div>

          <div class="card card-body">
            <Field label="Feedback for the student" optional :error="errors.feedback">
              <textarea class="textarea" v-model="form.feedback" placeholder="Strengths, gaps and what to work on next…" style="min-height:120px"></textarea>
            </Field>
          </div>
        </div>

        <div class="stack sticky-side">
          <div class="card">
            <div class="score-summary">
              <ScoreRing :value="percentage" :size="132" :stroke="11" :label="fmt.pct(percentage)" :color="percentage >= exam.pass_percentage ? 'var(--green)' : 'var(--red)'" style="margin:0 auto" />
              <div class="mt-3 tnum" style="font-size:1.25rem;font-weight:700">{{ fmt.num(total, 2) }} <span class="text-muted" style="font-weight:500">/ {{ exam.total_marks }}</span></div>
              <div class="row center mt-2"><Badge :tone="gradeTone(grade)" large>Grade {{ grade }}</Badge><Badge :tone="percentage >= exam.pass_percentage ? 'green' : 'red'" large>{{ percentage >= exam.pass_percentage ? 'Pass' : 'Below pass mark' }}</Badge></div>
            </div>
            <div class="card-footer stack-sm">
              <button class="btn btn-success btn-block" :class="{ 'is-loading': saving === 'publish' }" @click="save(true)"><i class="bi bi-megaphone"></i> Save & publish</button>
              <button class="btn btn-block" :class="{ 'is-loading': saving === 'save' }" @click="save(false)"><i class="bi bi-floppy"></i> Save as draft</button>
            </div>
          </div>

          <div class="card card-body">
            <div class="row mb-3">
              <Avatar :name="booking.student.full_name" :initials="booking.student.initials" size="lg" />
              <div style="min-width:0"><div class="cell-main">{{ booking.student.full_name }}</div><div class="cell-sub truncate">{{ booking.student.email }}</div></div>
            </div>
            <dl class="kv text-sm">
              <dt>Reference</dt><dd class="mono">{{ booking.reference }}</dd>
              <dt>Session</dt><dd>{{ fmt.date(booking.slot.starts_at) }}<br>{{ fmt.range(booking.slot.starts_at, booking.slot.ends_at) }}</dd>
              <dt>Location</dt><dd>{{ booking.slot.location || '—' }}</dd>
              <dt>Status</dt><dd><StatusBadge :status="booking.status" /></dd>
              <dt v-if="result">Last saved</dt><dd v-if="result">{{ fmt.relative(result.updated_at) }}</dd>
            </dl>
          </div>
        </div>
      </div>
    </template>`,
};
