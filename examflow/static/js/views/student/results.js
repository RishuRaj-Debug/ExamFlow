// Published results with class comparison and a per-criterion breakdown.
import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { fmt, gradeTone } from '../../core/format.js';

const html = String.raw;

export default {
  setup() {
    const data = ref({ summary: {}, items: [] });
    const loading = ref(true);
    const open = ref(null);

    onMounted(async () => {
      try { data.value = await api.get('/me/results'); } catch (e) { reportError(e); } finally { loading.value = false; }
    });

    const trend = computed(() => data.value.items.slice().reverse().map((r) => ({
      label: r.course.code, value: r.result.percentage, title: `${r.exam.title} · ${fmt.short(r.session_at)}`,
    })));
    const passRate = computed(() => (data.value.summary.count ? Math.round((data.value.summary.passed / data.value.summary.count) * 100) : null));
    const ringColor = (r) => (r.result.passed ? 'var(--green)' : 'var(--red)');
    const diff = (r) => (r.class_average === null ? null : Math.round((r.result.percentage - r.class_average) * 10) / 10);

    return { data, loading, open, trend, passRate, ringColor, diff, fmt, gradeTone };
  },
  template: html`
    <PageHeader title="My results" subtitle="Grades and feedback from your examiners, with the class average for context." />

    <SkeletonCards v-if="loading" :count="4" />
    <EmptyState v-else-if="!data.items.length" icon="award" title="No results yet" text="Results show up here as soon as your examiner publishes them. You'll get a notification too." />
    <template v-else>
      <div class="grid grid-4">
        <StatCard icon="journal-check" tone="primary" label="Exams graded" :value="data.summary.count" />
        <StatCard icon="graph-up-arrow" tone="blue" label="Average" :value="fmt.pct(data.summary.average)" />
        <StatCard icon="trophy" tone="amber" label="Best score" :value="fmt.pct(data.summary.best)" />
        <StatCard icon="patch-check" tone="green" label="Pass rate" :value="passRate === null ? '—' : passRate + '%'" :meta="data.summary.passed + ' of ' + data.summary.count + ' passed'" />
      </div>

      <div class="card mt-4" v-if="trend.length > 1">
        <div class="card-header"><div><div class="card-title">Progress over time</div><div class="card-sub">Oldest on the left</div></div></div>
        <div class="card-body"><BarChart :data="trend" :height="200" :max="100" suffix="%" show-values /></div>
      </div>

      <h2 class="section-title mt-5 mb-3">All results</h2>
      <div class="stack">
        <div v-for="r in data.items" :key="r.result.id" class="card result-card interactive fade-in" @click="open = r">
          <ScoreRing :value="r.result.percentage" :size="74" :stroke="7" :label="Math.round(r.result.percentage) + '%'" :color="ringColor(r)" />
          <div style="min-width:0">
            <div class="row-sm mb-1"><CourseTag :course="r.course" /><span class="text-xs text-faint">{{ r.reference }}</span></div>
            <div class="cell-main" style="font-size:1.02rem">{{ r.exam.title }}</div>
            <div class="text-sm text-muted">{{ fmt.date(r.session_at) }} · {{ fmt.num(r.result.total_score, 2) }} / {{ r.result.total_marks }} marks</div>
            <div class="text-sm mt-1" v-if="diff(r) !== null">
              <span :class="diff(r) >= 0 ? 'text-green' : 'text-red'"><i :class="'bi bi-arrow-' + (diff(r) >= 0 ? 'up' : 'down') + '-right'"></i> {{ Math.abs(diff(r)) }} pts</span>
              <span class="text-muted"> vs class average {{ fmt.pct(r.class_average) }}</span>
            </div>
          </div>
          <div class="row-sm">
            <div class="text-center">
              <div class="grade-letter" :class="'text-' + (r.result.passed ? 'green' : 'red')" style="font-size:2.2rem">{{ r.result.grade }}</div>
              <div class="text-xs text-muted">{{ r.result.passed ? 'Passed' : 'Not passed' }}</div>
            </div>
            <i class="bi bi-chevron-right text-faint"></i>
          </div>
        </div>
      </div>
    </template>

    <Modal :open="!!open" @close="open = null" :title="open ? open.exam.title : ''" :subtitle="open ? 'Published ' + fmt.date(open.result.published_at) : ''" size="lg">
      <template v-if="open">
        <div class="row wrap" style="gap:22px">
          <ScoreRing :value="open.result.percentage" :size="110" :stroke="10" :label="fmt.pct(open.result.percentage)" :color="ringColor(open)" />
          <div class="grow">
            <div class="row-sm mb-2"><Badge :tone="gradeTone(open.result.grade)" large>Grade {{ open.result.grade }}</Badge><Badge :tone="open.result.passed ? 'green' : 'red'" large>{{ open.result.passed ? 'Pass' : 'Below pass mark' }}</Badge></div>
            <dl class="kv text-sm">
              <dt>Score</dt><dd>{{ fmt.num(open.result.total_score, 2) }} / {{ open.result.total_marks }}</dd>
              <dt>Class average</dt><dd>{{ fmt.pct(open.class_average) }}</dd>
              <dt>Graded by</dt><dd>{{ open.result.graded_by ? open.result.graded_by.full_name : '—' }}</dd>
            </dl>
          </div>
        </div>

        <div v-if="open.result.scores.length" class="mt-4">
          <div class="card-title mb-2">Breakdown</div>
          <div class="breakdown-row" v-for="s in open.result.scores" :key="s.criterion_id">
            <div>
              <div class="cell-main">{{ s.title }} <span class="text-xs text-faint">· weight {{ s.weight }}</span></div>
              <div class="progress sm mt-2"><span :style="{ width: ((s.score || 0) / s.max_score * 100) + '%' }"></span></div>
              <div class="text-sm text-muted mt-1" v-if="s.comment"><i class="bi bi-chat-left-quote"></i> {{ s.comment }}</div>
            </div>
            <div class="text-right tnum bold">{{ s.score === null ? '—' : fmt.num(s.score, 1) }} <span class="text-faint" style="font-weight:500">/ {{ s.max_score }}</span></div>
          </div>
        </div>

        <div class="mt-4" v-if="open.result.feedback">
          <div class="card-title mb-2">Examiner feedback</div>
          <div class="callout tone-primary"><i class="bi bi-chat-quote"></i><div style="white-space:pre-line">{{ open.result.feedback }}</div></div>
        </div>
      </template>
    </Modal>`,
};
