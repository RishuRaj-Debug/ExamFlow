import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { firstName, fmt, gradeTone, greeting } from '../../core/format.js';
import { session } from '../../core/store.js';

const html = String.raw;

export default {
  setup() {
    const data = ref(null);
    const loading = ref(true);
    onMounted(async () => {
      try { data.value = await api.get('/dashboard/student'); } catch (e) { reportError(e); } finally { loading.value = false; }
    });
    const trend = computed(() => (data.value?.trend || []).map((t) => ({ label: t.label, value: t.percentage, title: `${t.title} · ${fmt.short(t.date)}` })));
    const next = computed(() => data.value?.next_booking);
    return { data, loading, trend, next, session, fmt, gradeTone, greeting, firstName };
  },
  template: html`
    <SkeletonCards v-if="loading" :count="4" />
    <template v-else-if="data">
      <div class="card highlight welcome fade-in">
        <div>
          <div class="text-sm" style="opacity:.8">{{ greeting() }}, {{ firstName(session.user.full_name) }} 👋</div>
          <template v-if="next">
            <h2 class="mt-1">{{ next.exam.title }}</h2>
            <p class="mt-1" style="opacity:.88">
              <i class="bi bi-calendar-event"></i> {{ fmt.date(next.slot.starts_at) }} · {{ fmt.range(next.slot.starts_at, next.slot.ends_at) }}
              <span v-if="next.slot.location"> · <i class="bi bi-geo-alt"></i> {{ next.slot.location }}</span>
            </p>
            <div class="row wrap mt-3">
              <RouterLink to="/student/bookings" class="btn solid"><i class="bi bi-ticket-perforated"></i> View ticket</RouterLink>
              <RouterLink :to="'/student/exams/' + next.exam.id" class="btn">Exam details</RouterLink>
            </div>
          </template>
          <template v-else>
            <h2 class="mt-1">You have no upcoming exams</h2>
            <p class="mt-1" style="opacity:.88">{{ data.kpis.open_exams ? fmt.plural(data.kpis.open_exams, 'exam is', 'exams are') + ' open for booking right now.' : 'We will notify you when booking opens for your next exam.' }}</p>
            <div class="row wrap mt-3"><RouterLink to="/student/exams?open=1" class="btn solid"><i class="bi bi-search"></i> Browse exams</RouterLink></div>
          </template>
        </div>
        <div v-if="next" class="text-center">
          <div class="text-xs upper mb-2" style="opacity:.75;letter-spacing:.12em">Starts in</div>
          <Countdown :to="next.slot.starts_at" />
        </div>
      </div>

      <div class="grid grid-4 mt-4">
        <StatCard icon="door-open" tone="green" label="Open for booking" :value="data.kpis.open_exams" meta="Exams you can book now" />
        <StatCard icon="calendar-check" tone="blue" label="Upcoming" :value="data.kpis.upcoming" meta="Confirmed sessions" />
        <StatCard icon="award" tone="violet" label="Results" :value="data.kpis.completed" meta="Published so far" />
        <StatCard icon="graph-up-arrow" tone="amber" label="Average score" :value="data.kpis.average === null ? '—' : fmt.pct(data.kpis.average)" meta="Across published results" />
      </div>

      <div class="split mt-4">
        <div class="card">
          <div class="card-header">
            <div><div class="card-title">Performance trend</div><div class="card-sub">Your percentage in each published exam</div></div>
            <RouterLink to="/student/results" class="btn btn-ghost btn-sm">All results</RouterLink>
          </div>
          <div class="card-body">
            <EmptyState v-if="!trend.length" icon="bar-chart" title="No results yet" text="Your chart fills in as results are published." compact />
            <BarChart v-else :data="trend" :height="220" :max="100" suffix="%" show-values />
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Upcoming sessions</div><RouterLink to="/student/bookings" class="btn btn-ghost btn-sm">Bookings</RouterLink></div>
          <EmptyState v-if="!data.upcoming.length" icon="calendar-x" title="Nothing booked" compact />
          <div class="list" v-else>
            <div class="list-item" v-for="b in data.upcoming" :key="b.id">
              <DateTile :iso="b.slot.starts_at" />
              <div class="grow" style="min-width:0">
                <div class="cell-main truncate">{{ b.exam.title }}</div>
                <div class="cell-sub">{{ fmt.range(b.slot.starts_at, b.slot.ends_at) }} · {{ fmt.relative(b.slot.starts_at) }}</div>
              </div>
              <CourseTag :course="b.exam.course" />
            </div>
          </div>
        </div>
      </div>

      <div class="grid grid-2 mt-4">
        <div class="card">
          <div class="card-header bordered"><div class="card-title">Latest results</div></div>
          <EmptyState v-if="!data.results.length" icon="award" title="No results yet" compact />
          <div class="list" v-else>
            <RouterLink v-for="b in data.results" :key="b.id" to="/student/results" class="list-item" style="color:inherit">
              <ScoreRing :value="b.result.percentage" :size="46" :stroke="5" :label="Math.round(b.result.percentage) + ''" :color="b.result.passed ? 'var(--green)' : 'var(--red)'" />
              <div class="grow" style="min-width:0">
                <div class="cell-main truncate">{{ b.exam.title }}</div>
                <div class="cell-sub">{{ fmt.num(b.result.total_score, 2) }} / {{ b.result.total_marks }} · {{ fmt.relative(b.result.published_at) }}</div>
              </div>
              <Badge :tone="gradeTone(b.result.grade)" large>{{ b.result.grade }}</Badge>
            </RouterLink>
          </div>
        </div>
        <div class="card">
          <div class="card-header bordered"><div class="card-title">Book next</div><RouterLink to="/student/exams?open=1" class="btn btn-ghost btn-sm">Catalogue</RouterLink></div>
          <EmptyState v-if="!data.open_exams.length" icon="check2-circle" title="You're all booked" text="Nothing else is open for booking right now." compact />
          <div class="list" v-else>
            <div class="list-item" v-for="e in data.open_exams" :key="e.id">
              <div class="list-icon tone-green"><i class="bi bi-door-open"></i></div>
              <div class="grow" style="min-width:0">
                <div class="cell-main truncate">{{ e.title }}</div>
                <div class="cell-sub">{{ e.course.code }} · {{ fmt.plural(e.open_seats, 'seat') }} left · closes {{ fmt.relative(e.booking_closes_at) }}</div>
              </div>
              <RouterLink :to="'/student/exams/' + e.id" class="btn btn-primary btn-sm">Book</RouterLink>
            </div>
          </div>
        </div>
      </div>
    </template>`,
};
