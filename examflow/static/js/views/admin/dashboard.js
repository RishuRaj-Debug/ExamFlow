import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { PHASES, firstName, fmt, greeting } from '../../core/format.js';
import { session } from '../../core/store.js';

const html = String.raw;

const PHASE_COLORS = {
  draft: '#9aa0bb', upcoming: '#0ea5e9', scheduling: '#8b5cf6', awaiting: '#f59e0b',
  booking: '#10b981', evaluation: '#ec4899', archived: '#cbd0e0',
};
const VERB_ICONS = {
  booking: ['ticket-perforated', 'green'], result: ['award', 'violet'], slot: ['calendar-plus', 'blue'],
  exam: ['journal-text', 'primary'], user: ['person', 'amber'], course: ['collection', 'pink'],
};

export default {
  setup() {
    const data = ref(null);
    const loading = ref(true);

    async function load() {
      try { data.value = await api.get('/dashboard/admin'); } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    const trend = computed(() => (data.value?.bookings_trend || []).map((d) => ({
      label: new Date(d.date + 'T00:00').getDate(), value: d.count, title: fmt.date(d.date + 'T00:00'),
    })));
    const trendTotal = computed(() => (data.value?.bookings_trend || []).reduce((s, d) => s + d.count, 0));
    const phases = computed(() => (data.value?.phases || []).map((p) => ({
      label: PHASES[p.phase]?.label || p.phase, value: p.count, color: PHASE_COLORS[p.phase],
    })));
    const utilisation = computed(() => {
      const k = data.value?.kpis;
      return k && k.seat_capacity ? Math.round((k.seats_booked / k.seat_capacity) * 100) : 0;
    });

    async function approve(user) {
      try {
        await api.post(`/users/${user.id}/approve`);
        toast.success(`${user.full_name} can now sign in as an examiner.`);
        load();
      } catch (e) { reportError(e); }
    }
    async function reject(user) {
      const ok = await confirmAction({ title: 'Reject application?', message: `${user.full_name}'s examiner application will be deleted.`, confirmText: 'Reject' });
      if (!ok) return;
      try { await api.del(`/users/${user.id}`); toast.info('Application rejected.'); load(); } catch (e) { reportError(e); }
    }

    const verbIcon = (verb) => VERB_ICONS[verb.split('.')[0]] || ['dot', 'neutral'];

    onMounted(load);
    return { data, loading, trend, trendTotal, phases, utilisation, approve, reject, verbIcon, fmt, greeting, firstName, session };
  },
  template: html`
    <PageHeader :title="greeting() + ', ' + firstName(session.user.full_name)" subtitle="Here's what is happening across ExamFlow today.">
      <template #actions>
        <RouterLink to="/admin/courses" class="btn"><i class="bi bi-collection"></i> Courses</RouterLink>
        <RouterLink to="/admin/exams?new=1" class="btn btn-primary"><i class="bi bi-plus-lg"></i> New exam</RouterLink>
      </template>
    </PageHeader>

    <SkeletonCards v-if="loading" :count="4" />
    <template v-else-if="data">
      <div class="grid grid-4 fade-in">
        <StatCard icon="mortarboard" tone="green" label="Students" :value="data.kpis.students" :meta="data.kpis.active_bookings + ' active bookings'" />
        <StatCard icon="person-badge" tone="blue" label="Active examiners" :value="data.kpis.examiners">
          <RouterLink v-if="data.kpis.pending_examiners" to="/admin/users?status=pending" class="text-amber bold">{{ data.kpis.pending_examiners }} awaiting approval</RouterLink>
          <span v-else>No pending applications</span>
        </StatCard>
        <StatCard icon="door-open" tone="primary" label="Open for booking" :value="data.kpis.live_exams" :meta="data.kpis.exams + ' exams in total'" />
        <StatCard icon="award" tone="pink" label="Results published" :value="data.kpis.results_published" :meta="data.kpis.courses + ' active courses'" />
      </div>

      <div class="split mt-4">
        <div class="card">
          <div class="card-header">
            <div><div class="card-title">Booking activity</div><div class="card-sub">New bookings over the last 14 days</div></div>
            <Badge tone="primary" large>{{ trendTotal }} bookings</Badge>
          </div>
          <div class="card-body"><BarChart :data="trend" :height="230" /></div>
        </div>
        <div class="card">
          <div class="card-header"><div><div class="card-title">Exams by phase</div><div class="card-sub">Where every exam is in its life cycle</div></div></div>
          <div class="card-body row wrap" style="gap:24px;justify-content:center">
            <DonutChart :segments="phases" :center="data.kpis.exams" caption="EXAMS" />
            <div class="legend">
              <div class="legend-item" v-for="p in phases" :key="p.label">
                <span class="legend-swatch" :style="{ background: p.color }"></span>
                <span class="grow">{{ p.label }}</span><strong>{{ p.value }}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid grid-3 mt-4">
        <div class="card">
          <div class="card-header"><div class="card-title">Seat utilisation</div><Badge :tone="utilisation > 75 ? 'amber' : 'green'">{{ utilisation }}%</Badge></div>
          <div class="card-body">
            <p class="text-muted text-sm">{{ data.kpis.seats_booked }} of {{ data.kpis.seat_capacity }} seats booked across upcoming sessions.</p>
            <div class="progress mt-3" style="height:10px"><span :style="{ width: utilisation + '%' }"></span></div>
            <div class="stack-sm mt-4">
              <div v-for="e in data.live_exams" :key="e.id">
                <div class="row between text-sm mb-1"><RouterLink :to="'/admin/exams/' + e.id" class="truncate bold" style="color:var(--text)">{{ e.title }}</RouterLink></div>
                <CapacityBar :taken="e.stats.booked" :capacity="e.stats.capacity" />
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">Examiner applications</div><RouterLink to="/admin/users?status=pending" class="btn btn-ghost btn-sm">View all</RouterLink></div>
          <div class="card-body" style="padding:10px 0 6px">
            <EmptyState v-if="!data.pending_examiners.length" icon="person-check" title="All caught up" text="No one is waiting for approval." compact />
            <div class="list">
              <div class="list-item" v-for="u in data.pending_examiners" :key="u.id" style="flex-wrap:wrap">
                <Person :user="u" :sub="u.department + ' · ' + fmt.relative(u.created_at)" style="flex:1 1 170px" />
                <div class="row-sm" style="margin-left:auto">
                  <button class="icon-btn sm bordered" title="Reject" @click="reject(u)"><i class="bi bi-x-lg"></i></button>
                  <button class="btn btn-success btn-sm" @click="approve(u)"><i class="bi bi-check-lg"></i> Approve</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">Recent activity</div></div>
          <div class="card-body">
            <div class="timeline">
              <div class="timeline-item" v-for="a in data.activity" :key="a.id" :class="'tone-' + verbIcon(a.verb)[1]">
                <div class="text-sm">{{ a.summary }}</div>
                <div class="text-xs text-faint">{{ fmt.relative(a.created_at) }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card mt-4">
        <div class="card-header bordered">
          <div><div class="card-title">Upcoming sessions</div><div class="card-sub">The next sessions on the calendar</div></div>
          <RouterLink to="/admin/schedule" class="btn btn-sm">Full schedule <i class="bi bi-arrow-right"></i></RouterLink>
        </div>
        <EmptyState v-if="!data.upcoming_sessions.length" icon="calendar-x" title="Nothing scheduled" text="Sessions will show up here once examiners publish them." />
        <div class="table-wrap" v-else>
          <table class="table">
            <thead><tr><th>When</th><th>Exam</th><th>Examiner</th><th>Location</th><th>Seats</th></tr></thead>
            <tbody>
              <tr v-for="s in data.upcoming_sessions" :key="s.id">
                <td><div class="cell-main">{{ fmt.date(s.starts_at) }}</div><div class="cell-sub">{{ fmt.range(s.starts_at, s.ends_at) }}</div></td>
                <td><RouterLink :to="'/admin/exams/' + s.exam.id" class="cell-main" style="color:var(--text)">{{ s.exam.title }}</RouterLink><div class="cell-sub"><CourseTag :course="s.exam.course" /></div></td>
                <td><Person :user="s.examiner" :sub="s.examiner.department" size="sm" /></td>
                <td class="text-2">{{ s.location || '—' }}</td>
                <td style="width:180px"><CapacityBar :taken="s.seats_taken" :capacity="s.capacity" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>`,
};
