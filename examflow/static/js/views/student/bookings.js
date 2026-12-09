// Student bookings shown as tickets, with calendar export, cancel and reschedule.
import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { fmt, gradeTone } from '../../core/format.js';
import { route, setQuery } from '../../core/router.js';

const html = String.raw;

export default {
  setup() {
    const all = ref([]);
    const loading = ref(true);
    const tab = ref(route.query.tab || 'upcoming');
    watch(tab, (v) => setQuery({ tab: v === 'upcoming' ? undefined : v }));

    async function load() {
      try { all.value = (await api.get('/bookings', { scope: 'all' })).items; } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    const groups = computed(() => {
      const now = Date.now();
      const upcoming = all.value.filter((b) => b.status === 'confirmed' && new Date(b.slot.ends_at) >= now)
        .sort((a, b) => a.slot.starts_at.localeCompare(b.slot.starts_at));
      const cancelled = all.value.filter((b) => b.status === 'cancelled');
      const past = all.value.filter((b) => !upcoming.includes(b) && !cancelled.includes(b));
      return { upcoming, past, cancelled };
    });
    const tabs = computed(() => [
      { key: 'upcoming', label: 'Upcoming', icon: 'calendar-check', count: groups.value.upcoming.length },
      { key: 'past', label: 'Past', icon: 'clock-history', count: groups.value.past.length },
      { key: 'cancelled', label: 'Cancelled', icon: 'x-circle', count: groups.value.cancelled.length },
    ]);
    const list = computed(() => groups.value[tab.value] || []);

    async function cancel(b) {
      const res = await confirmAction({ title: 'Cancel this booking?', message: `Your seat for ${b.exam.title} on ${fmt.date(b.slot.starts_at)} will be released.`, confirmText: 'Cancel booking', input: { label: 'Reason (optional)', placeholder: 'e.g. Clash with another exam' } });
      if (!res) return;
      try {
        await api.post(`/bookings/${b.id}/cancel`, { reason: res.value || null });
        toast.info('Booking cancelled.');
        load();
      } catch (e) { reportError(e); }
    }
    function ics(b) { api.download(`/bookings/${b.id}/calendar.ics`, `${b.reference}.ics`).catch(reportError); }
    function copyRef(b) {
      navigator.clipboard?.writeText(b.reference).then(() => toast.info(`Copied ${b.reference}`)).catch(() => {});
    }

    onMounted(load);
    return { loading, tab, tabs, list, cancel, ics, copyRef, fmt, gradeTone };
  },
  template: html`
    <PageHeader title="My bookings" subtitle="Your exam tickets. Bring your reference number to every session.">
      <template #actions><RouterLink to="/student/exams?open=1" class="btn btn-primary"><i class="bi bi-plus-lg"></i> Book an exam</RouterLink></template>
    </PageHeader>
    <Tabs v-model="tab" :tabs="tabs" class="mb-4" />

    <SkeletonCards v-if="loading" :count="3" :height="140" />
    <EmptyState v-else-if="!list.length" :icon="tab === 'upcoming' ? 'calendar-plus' : 'inbox'"
      :title="tab === 'upcoming' ? 'No upcoming exams' : tab === 'past' ? 'No past exams yet' : 'No cancelled bookings'"
      :text="tab === 'upcoming' ? 'Find an exam that is open for booking and choose a session.' : ''">
      <RouterLink v-if="tab === 'upcoming'" to="/student/exams?open=1" class="btn btn-primary">Browse exams</RouterLink>
    </EmptyState>

    <div class="stack" v-else>
      <div v-for="b in list" :key="b.id" class="card ticket fade-in" :class="{ 'is-muted': b.status === 'cancelled' || b.status === 'absent' }" :style="{ '--accent': b.exam.course.accent }">
        <div class="ticket-stub">
          <div class="m">{{ fmt.month(b.slot.starts_at) }}</div>
          <div class="d">{{ fmt.day(b.slot.starts_at) }}</div>
          <div class="t">{{ fmt.time(b.slot.starts_at) }}</div>
        </div>
        <div class="ticket-body">
          <div class="row between top wrap">
            <div style="min-width:0">
              <div class="row-sm mb-1"><CourseTag :course="b.exam.course" /><StatusBadge :status="b.status" /></div>
              <h3 style="font-size:1.06rem">{{ b.exam.title }}</h3>
            </div>
            <button class="chip mono" title="Copy reference" @click="copyRef(b)"><i class="bi bi-qr-code"></i> {{ b.reference }}</button>
          </div>
          <div class="exam-meta">
            <span><i class="bi bi-calendar-event"></i>{{ fmt.date(b.slot.starts_at) }}</span>
            <span><i class="bi bi-clock"></i>{{ fmt.range(b.slot.starts_at, b.slot.ends_at) }}</span>
            <span><i class="bi bi-geo-alt"></i>{{ b.slot.location || 'TBA' }}</span>
            <span v-if="b.slot.examiner"><i class="bi bi-person-badge"></i>{{ b.slot.examiner.full_name }}</span>
          </div>
          <div v-if="b.status === 'cancelled'" class="text-sm text-muted">Cancelled {{ fmt.relative(b.cancelled_at) }}<span v-if="b.cancel_reason"> · “{{ b.cancel_reason }}”</span></div>
          <div class="row between wrap" style="gap:10px">
            <div class="text-sm">
              <template v-if="b.result"><Badge :tone="gradeTone(b.result.grade)">Grade {{ b.result.grade }}</Badge> <span class="tnum bold">{{ fmt.pct(b.result.percentage) }}</span></template>
              <span v-else-if="b.status === 'confirmed' && b.slot.has_started" class="text-muted"><i class="bi bi-hourglass-split"></i> Waiting for result</span>
              <span v-else-if="b.status === 'confirmed'" class="text-muted">{{ fmt.relative(b.slot.starts_at) }}</span>
              <span v-else-if="b.status === 'completed'" class="text-muted"><i class="bi bi-hourglass-split"></i> Result not published yet</span>
            </div>
            <div class="row-sm wrap">
              <RouterLink v-if="b.result" to="/student/results" class="btn btn-sm">View result</RouterLink>
              <template v-if="b.status === 'confirmed' && !b.slot.has_ended">
                <button class="btn btn-sm" @click="ics(b)"><i class="bi bi-calendar-plus"></i> Calendar</button>
                <RouterLink v-if="b.can_change" :to="'/student/exams/' + b.exam.id" class="btn btn-sm"><i class="bi bi-arrow-left-right"></i> Reschedule</RouterLink>
                <button v-if="b.can_change" class="btn btn-danger-soft btn-sm" @click="cancel(b)">Cancel</button>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>`,
};
