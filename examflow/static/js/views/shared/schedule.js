// Agenda view of sessions grouped by day (admin: everything, examiner: own sessions).
import { computed, onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { fmt } from '../../core/format.js';
import { session } from '../../core/store.js';

const html = String.raw;

export default {
  setup() {
    const isAdmin = session.role === 'admin';
    const base = isAdmin ? '/admin' : '/examiner';
    const scope = ref('upcoming');
    const items = ref([]);
    const loading = ref(true);

    async function load() {
      loading.value = true;
      try { items.value = (await api.get('/slots', { scope: scope.value })).items; } catch (e) { reportError(e); } finally { loading.value = false; }
    }
    watch(scope, load);

    const days = computed(() => {
      const groups = new Map();
      for (const s of items.value) {
        const key = fmt.dayKey(s.starts_at);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
      }
      return [...groups.entries()].map(([key, list]) => ({ key, list, first: list[0].starts_at }));
    });
    const totals = computed(() => ({
      sessions: items.value.length,
      seats: items.value.reduce((s, x) => s + x.capacity, 0),
      booked: items.value.reduce((s, x) => s + x.seats_taken, 0),
      exams: new Set(items.value.map((x) => x.exam.id)).size,
    }));
    function relativeDay(iso) {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const d = new Date(iso); d.setHours(0, 0, 0, 0);
      const diff = Math.round((d - start) / 86400000);
      return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : fmt.relative(iso);
    }

    onMounted(load);
    return { isAdmin, base, scope, items, loading, days, totals, relativeDay, fmt };
  },
  template: html`
    <PageHeader title="Schedule" :subtitle="isAdmin ? 'Every session across all exams.' : 'Your sessions, day by day.'">
      <template #actions>
        <div class="segmented">
          <button :class="{ 'is-active': scope === 'upcoming' }" @click="scope = 'upcoming'">Upcoming</button>
          <button :class="{ 'is-active': scope === 'past' }" @click="scope = 'past'">Past</button>
        </div>
      </template>
    </PageHeader>

    <div class="grid grid-4 mb-4">
      <StatCard icon="calendar3" tone="primary" label="Sessions" :value="totals.sessions" />
      <StatCard icon="journal-text" tone="blue" label="Exams" :value="totals.exams" />
      <StatCard icon="people" tone="green" label="Students booked" :value="totals.booked" />
      <StatCard icon="grid-3x3-gap" tone="amber" label="Seats" :value="totals.seats" :meta="totals.seats ? Math.round(totals.booked / totals.seats * 100) + '% filled' : ''" />
    </div>

    <div class="card card-body">
      <SkeletonRows v-if="loading" :rows="6" :height="48" />
      <EmptyState v-else-if="!days.length" icon="calendar-x" :title="scope === 'upcoming' ? 'Nothing coming up' : 'No past sessions'" text="Sessions appear here once they are added to an exam." />
      <div v-else>
        <div class="agenda-day" v-for="d in days" :key="d.key">
          <div class="agenda-date">
            <div class="dow">{{ fmt.dow(d.first) }}</div>
            <div class="num">{{ fmt.day(d.first) }} {{ fmt.month(d.first) }}</div>
            <div class="rel">{{ relativeDay(d.first) }}</div>
          </div>
          <div class="agenda-items">
            <RouterLink v-for="s in d.list" :key="s.id" :to="base + '/exams/' + s.exam.id + '?tab=sessions'" class="agenda-item" :style="{ '--accent': s.exam.course.accent, color: 'inherit' }">
              <div class="time">{{ fmt.time(s.starts_at) }}<div class="text-faint">{{ fmt.time(s.ends_at) }}</div></div>
              <div style="min-width:0">
                <div class="cell-main truncate">{{ s.exam.title }}</div>
                <div class="cell-sub"><i class="bi bi-geo-alt"></i> {{ s.location || 'TBA' }}<span v-if="isAdmin"> · {{ s.examiner.full_name }}</span></div>
              </div>
              <div style="width:150px"><CapacityBar :taken="s.seats_taken" :capacity="s.capacity" /></div>
            </RouterLink>
          </div>
        </div>
      </div>
    </div>`,
};
