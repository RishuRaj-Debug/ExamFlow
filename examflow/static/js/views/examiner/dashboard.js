import { onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { firstName, fmt, greeting } from '../../core/format.js';
import { session } from '../../core/store.js';

const html = String.raw;

export default {
  setup() {
    const data = ref(null);
    const loading = ref(true);
    onMounted(async () => {
      try { data.value = await api.get('/dashboard/examiner'); } catch (e) { reportError(e); } finally { loading.value = false; }
    });
    return { data, loading, session, fmt, greeting, firstName };
  },
  template: html`
    <SkeletonCards v-if="loading" :count="4" />
    <template v-else-if="data">
      <div class="card highlight welcome fade-in">
        <div>
          <div class="text-sm" style="opacity:.8">{{ greeting() }}, {{ firstName(session.user.full_name) }}</div>
          <template v-if="data.next_session">
            <h2 class="mt-1">Next up: {{ data.next_session.exam.title }}</h2>
            <p class="mt-1" style="opacity:.85">
              <i class="bi bi-calendar-event"></i> {{ fmt.date(data.next_session.starts_at) }} · {{ fmt.range(data.next_session.starts_at, data.next_session.ends_at) }}
              <span v-if="data.next_session.location"> · <i class="bi bi-geo-alt"></i> {{ data.next_session.location }}</span>
              · {{ fmt.plural(data.next_session.seats_taken, 'student') }} booked
            </p>
          </template>
          <template v-else>
            <h2 class="mt-1">No sessions on your calendar</h2>
            <p class="mt-1" style="opacity:.85">Open one of your exams to add sessions for students to book.</p>
          </template>
          <div class="row wrap mt-3">
            <RouterLink v-if="data.kpis.to_grade" to="/examiner/grading" class="btn solid"><i class="bi bi-pencil-square"></i> Grade {{ fmt.plural(data.kpis.to_grade, 'submission') }}</RouterLink>
            <RouterLink to="/examiner/schedule" class="btn"><i class="bi bi-calendar3"></i> My schedule</RouterLink>
          </div>
        </div>
        <Countdown v-if="data.next_session && !data.next_session.has_started" :to="data.next_session.starts_at" />
        <Badge v-else-if="data.next_session" tone="green" large icon="broadcast">In progress</Badge>
      </div>

      <div class="grid grid-4 mt-4">
        <StatCard icon="journal-text" tone="primary" label="My exams" :value="data.kpis.exams" meta="Assigned to you" />
        <StatCard icon="calendar3" tone="blue" label="Upcoming sessions" :value="data.kpis.upcoming_sessions" :meta="fmt.plural(data.kpis.students_booked, 'student') + ' booked'" />
        <StatCard icon="hourglass-split" tone="amber" label="Waiting for a grade" :value="data.kpis.to_grade" :meta="data.kpis.to_grade ? 'Sessions already held' : 'Nothing pending'" />
        <StatCard icon="eye-slash" tone="pink" label="Graded, not published" :value="data.kpis.unpublished" meta="Students can't see these yet" />
      </div>

      <div class="split mt-4">
        <div class="card">
          <div class="card-header bordered">
            <div><div class="card-title">Grading queue</div><div class="card-sub">Students who sat a session and still need a mark</div></div>
            <RouterLink to="/examiner/grading" class="btn btn-sm">Open queue <i class="bi bi-arrow-right"></i></RouterLink>
          </div>
          <EmptyState v-if="!data.queue.length" icon="check2-all" title="All graded" text="New submissions will appear here after each session." compact />
          <div class="list" v-else>
            <div class="list-item" v-for="b in data.queue" :key="b.id">
              <Person :user="b.student" :sub="b.exam.title" />
              <div class="text-sm text-muted hide-sm" style="margin-left:auto">{{ fmt.relative(b.slot.starts_at) }}</div>
              <RouterLink :to="'/grade/' + b.id" class="btn btn-primary btn-sm">Grade</RouterLink>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header bordered">
            <div><div class="card-title">Upcoming sessions</div><div class="card-sub">Next on your calendar</div></div>
          </div>
          <EmptyState v-if="!data.sessions.length" icon="calendar-x" title="No sessions" compact />
          <div class="list" v-else>
            <RouterLink v-for="s in data.sessions" :key="s.id" :to="'/examiner/exams/' + s.exam.id + '?tab=sessions'" class="list-item" style="color:inherit">
              <DateTile :iso="s.starts_at" />
              <div style="min-width:0" class="grow">
                <div class="cell-main truncate">{{ s.exam.title }}</div>
                <div class="cell-sub">{{ fmt.range(s.starts_at, s.ends_at) }} · {{ s.location || 'TBA' }}</div>
              </div>
              <Badge :tone="s.seats_left ? 'neutral' : 'red'">{{ s.seats_taken }}/{{ s.capacity }}</Badge>
            </RouterLink>
          </div>
        </div>
      </div>

      <div class="row between mt-5 mb-3">
        <h2 class="section-title">Your exams</h2>
        <RouterLink to="/examiner/exams" class="btn btn-ghost btn-sm">View all <i class="bi bi-arrow-right"></i></RouterLink>
      </div>
      <EmptyState v-if="!data.exams.length" icon="journal-x" title="No exams yet" text="An administrator assigns exams to you." />
      <div class="grid grid-auto" v-else>
        <ExamCard v-for="e in data.exams.slice(0, 6)" :key="e.id" :exam="e" :to="'/examiner/exams/' + e.id" show-capacity>
          <span class="text-sm text-muted">{{ e.stats.graded }} graded · {{ e.stats.published }} published</span>
          <RouterLink :to="'/examiner/exams/' + e.id" class="btn btn-sm">Manage</RouterLink>
        </ExamCard>
      </div>
    </template>`,
};
