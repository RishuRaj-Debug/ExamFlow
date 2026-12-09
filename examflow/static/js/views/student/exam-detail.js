// Exam details for students: pick a day, pick a session, then book, move or cancel.
import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { KINDS, fmt } from '../../core/format.js';
import { navigate, route } from '../../core/router.js';

const html = String.raw;

export default {
  setup() {
    const id = route.params.id;
    const exam = ref(null);
    const slots = ref([]);
    const booking = ref(null);
    const loading = ref(true);
    const busy = ref(false);
    const day = ref('');
    const selected = ref(null);

    async function load() {
      try {
        const [e, s] = await Promise.all([api.get(`/exams/${id}`), api.get(`/exams/${id}/slots`)]);
        exam.value = e;
        slots.value = s.items.slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        booking.value = e.my_booking ? await api.get(`/bookings/${e.my_booking.id}`) : null;
        const mine = slots.value.find((x) => x.is_mine);
        const firstFree = slots.value.find((x) => x.seats_left > 0);
        if (!days.value.some((d) => d.key === day.value)) day.value = (mine || firstFree || slots.value[0])?.starts_at.slice(0, 10) || '';
        selected.value = null;
      } catch (err) { reportError(err); navigate('/student/exams'); } finally { loading.value = false; }
    }

    const days = computed(() => {
      const map = new Map();
      for (const s of slots.value) {
        const key = s.starts_at.slice(0, 10);
        if (!map.has(key)) map.set(key, { key, iso: s.starts_at, free: 0, mine: false });
        const d = map.get(key);
        d.free += s.seats_left;
        d.mine = d.mine || s.is_mine;
      }
      return [...map.values()];
    });
    const daySlots = computed(() => slots.value.filter((s) => s.starts_at.startsWith(day.value)));
    const canBook = computed(() => exam.value?.bookable && !booking.value);
    const canMove = computed(() => booking.value?.can_change);
    const kind = computed(() => (exam.value ? KINDS[exam.value.kind] : null));

    const notice = computed(() => {
      const e = exam.value;
      if (!e) return null;
      if (booking.value?.status === 'completed') return { tone: 'blue', icon: 'check2-circle', text: 'You sat this exam. Your result will appear under Results once it is published.' };
      if (booking.value?.status === 'absent') return { tone: 'red', icon: 'person-x', text: 'You were marked absent for this exam. Contact the exam office if this is wrong.' };
      if (booking.value && !booking.value.can_change) return { tone: 'amber', icon: 'lock', text: 'Your booking is locked because the session has started or booking has closed.' };
      if (booking.value) return { tone: 'green', icon: 'check2-circle', text: `You're booked. You can move to another session or cancel until booking closes on ${fmt.date(e.booking_closes_at)}.` };
      if (e.phase === 'booking' && !e.bookable) return { tone: 'red', icon: 'x-octagon', text: 'Every session is full. Check back later in case a seat frees up.' };
      if (['upcoming', 'scheduling', 'awaiting'].includes(e.phase)) return { tone: 'blue', icon: 'clock', text: `Booking opens on ${fmt.date(e.booking_opens_at)} at ${fmt.time(e.booking_opens_at)}.` };
      if (e.phase === 'evaluation' || e.phase === 'archived') return { tone: 'neutral', icon: 'lock', text: 'Booking for this exam has closed.' };
      return null;
    });

    function pick(slot) {
      if (slot.is_mine || (!canBook.value && !canMove.value) || slot.seats_left <= 0) return;
      selected.value = selected.value?.id === slot.id ? null : slot;
    }

    async function book() {
      busy.value = true;
      try {
        const res = await api.post('/bookings', { slot_id: selected.value.id });
        toast.success(`Booked! Your reference is ${res.reference}.`);
        await load();
      } catch (err) { reportError(err); await load(); } finally { busy.value = false; }
    }
    async function move() {
      busy.value = true;
      try {
        await api.post(`/bookings/${booking.value.id}/reschedule`, { slot_id: selected.value.id });
        toast.success(`Moved to ${fmt.date(selected.value.starts_at)}, ${fmt.time(selected.value.starts_at)}.`);
        await load();
      } catch (err) { reportError(err); await load(); } finally { busy.value = false; }
    }
    async function cancel() {
      const res = await confirmAction({ title: 'Cancel your booking?', message: 'Your seat will be released for other students. You can book again while booking is open.', confirmText: 'Cancel booking', input: { label: 'Reason (optional)', placeholder: 'e.g. Clash with another exam' } });
      if (!res) return;
      try {
        await api.post(`/bookings/${booking.value.id}/cancel`, { reason: res.value || null });
        toast.info('Booking cancelled.');
        await load();
      } catch (err) { reportError(err); }
    }
    function downloadIcs() { api.download(`/bookings/${booking.value.id}/calendar.ics`, 'exam.ics').catch(reportError); }

    onMounted(load);
    return { exam, slots, booking, loading, busy, day, days, daySlots, selected, canBook, canMove, kind, notice, pick, book, move, cancel, downloadIcs, fmt };
  },
  template: html`
    <div v-if="loading" class="page-loading"><div class="spinner"></div></div>
    <template v-else-if="exam">
      <PageHeader :title="exam.title">
        <template #above><RouterLink to="/student/exams" class="back-link"><i class="bi bi-arrow-left"></i> Exam catalogue</RouterLink></template>
        <template #below>
          <div class="row-sm wrap mt-2">
            <CourseTag :course="exam.course" /><PhaseBadge :phase="exam.phase" />
            <span class="text-sm text-muted">{{ exam.course.title }}</span>
          </div>
        </template>
      </PageHeader>

      <div class="callout mb-4" :class="'tone-' + notice.tone" v-if="notice"><i :class="'bi bi-' + notice.icon"></i><div>{{ notice.text }}</div></div>

      <div class="split">
        <div class="stack-lg">
          <div class="card">
            <div class="card-header bordered">
              <div><div class="card-title">Choose a session</div><div class="card-sub">{{ fmt.plural(slots.length, 'upcoming session') }} · {{ fmt.plural(exam.open_seats, 'seat') }} free</div></div>
            </div>
            <div class="card-body">
              <EmptyState v-if="!slots.length" icon="calendar-x" title="No sessions to show" text="Sessions appear here once the examiner publishes them." compact />
              <template v-else>
                <div class="day-pills mb-4">
                  <button v-for="d in days" :key="d.key" class="day-pill" :class="{ 'is-active': day === d.key }" @click="day = d.key; selected = null">
                    <div class="dow">{{ fmt.dow(d.iso) }}</div>
                    <div class="num">{{ fmt.day(d.iso) }}</div>
                    <div class="mon">{{ d.mine ? '★ yours' : d.free ? d.free + ' free' : 'full' }}</div>
                  </button>
                </div>
                <div class="slot-grid">
                  <button v-for="s in daySlots" :key="s.id" class="slot-card"
                          :class="{ 'is-selected': selected && selected.id === s.id, 'is-mine': s.is_mine }"
                          :disabled="!s.is_mine && (s.seats_left <= 0 || (!canBook && !canMove))" @click="pick(s)">
                    <div class="row between"><span class="time">{{ fmt.time(s.starts_at) }}</span>
                      <Badge v-if="s.is_mine" tone="green" icon="check2">Your seat</Badge>
                      <Badge v-else-if="s.seats_left <= 0" tone="red">Full</Badge>
                      <Badge v-else-if="s.seats_left <= 2" tone="amber">{{ s.seats_left }} left</Badge>
                    </div>
                    <div class="text-sm text-muted"><i class="bi bi-clock"></i> until {{ fmt.time(s.ends_at) }}</div>
                    <div class="text-sm text-muted truncate"><i class="bi bi-geo-alt"></i> {{ s.location || 'Location TBA' }}</div>
                    <CapacityBar :taken="s.seats_taken" :capacity="s.capacity" :show-text="false" />
                  </button>
                </div>
              </template>
            </div>
          </div>

          <div class="card" v-if="exam.instructions">
            <div class="card-header bordered"><div class="card-title"><i class="bi bi-info-circle"></i> Instructions</div></div>
            <div class="card-body" style="white-space:pre-line">{{ exam.instructions }}</div>
          </div>

          <div class="card" v-if="exam.criteria.length">
            <div class="card-header bordered"><div><div class="card-title">How you'll be assessed</div><div class="card-sub">The rubric your examiner grades against</div></div></div>
            <div>
              <div class="rubric-item" v-for="(c, i) in exam.criteria" :key="c.id">
                <div class="rubric-num">{{ i + 1 }}</div>
                <div><div class="cell-main">{{ c.title }}</div><div class="text-sm text-muted" v-if="c.guidance">{{ c.guidance }}</div></div>
                <Badge tone="primary">weight {{ c.weight }}</Badge>
              </div>
            </div>
          </div>
        </div>

        <div class="stack sticky-side">
          <div class="card">
            <div class="card-header bordered"><div class="card-title">{{ booking ? 'Your booking' : 'Booking summary' }}</div></div>
            <div class="card-body">
              <template v-if="booking">
                <div class="row between mb-3"><span class="mono bold">{{ booking.reference }}</span><StatusBadge :status="booking.status" /></div>
                <dl class="kv text-sm">
                  <dt>Date</dt><dd>{{ fmt.date(booking.slot.starts_at) }}</dd>
                  <dt>Time</dt><dd>{{ fmt.range(booking.slot.starts_at, booking.slot.ends_at) }}</dd>
                  <dt>Location</dt><dd>{{ booking.slot.location || 'TBA' }}</dd>
                  <dt>Moved</dt><dd>{{ fmt.plural(booking.reschedule_count, 'time') }}</dd>
                </dl>
                <div v-if="selected" class="callout tone-primary mt-3"><i class="bi bi-arrow-left-right"></i><div>Move to <strong>{{ fmt.date(selected.starts_at) }}, {{ fmt.time(selected.starts_at) }}</strong>?</div></div>
              </template>
              <template v-else-if="selected">
                <div class="text-sm text-muted mb-2">Selected session</div>
                <div class="cell-main" style="font-size:1.05rem">{{ fmt.date(selected.starts_at) }}</div>
                <div class="text-2">{{ fmt.range(selected.starts_at, selected.ends_at) }}</div>
                <div class="text-sm text-muted mt-1"><i class="bi bi-geo-alt"></i> {{ selected.location || 'TBA' }}</div>
              </template>
              <p v-else class="text-muted text-sm mb-0">{{ canBook ? 'Pick a day and a session on the left to continue.' : 'Booking is not available right now.' }}</p>
            </div>
            <div class="card-footer stack-sm">
              <button v-if="canBook" class="btn btn-primary btn-block" :disabled="!selected" :class="{ 'is-loading': busy }" @click="book"><i class="bi bi-check2-circle"></i> Confirm booking</button>
              <template v-if="booking">
                <button v-if="canMove" class="btn btn-primary btn-block" :disabled="!selected" :class="{ 'is-loading': busy }" @click="move"><i class="bi bi-arrow-left-right"></i> Move to selected session</button>
                <button v-if="booking.status === 'confirmed'" class="btn btn-block" @click="downloadIcs"><i class="bi bi-calendar-plus"></i> Add to calendar</button>
                <button v-if="canMove" class="btn btn-danger-soft btn-block" @click="cancel"><i class="bi bi-x-circle"></i> Cancel booking</button>
              </template>
            </div>
          </div>

          <div class="card card-body">
            <div class="card-title mb-3">At a glance</div>
            <dl class="kv text-sm">
              <dt>Type</dt><dd><i :class="'bi bi-' + kind.icon"></i> {{ kind.label }}</dd>
              <dt>Duration</dt><dd>{{ fmt.minutes(exam.duration_minutes) }}</dd>
              <dt>Marks</dt><dd>{{ exam.total_marks }} (pass at {{ exam.pass_percentage }}%)</dd>
              <dt>Examiner</dt><dd>{{ exam.examiner ? exam.examiner.full_name : 'TBA' }}</dd>
              <dt>Booking</dt><dd>{{ fmt.dateTime(exam.booking_opens_at) }} →<br>{{ fmt.dateTime(exam.booking_closes_at) }}</dd>
            </dl>
          </div>
        </div>
      </div>
    </template>`,
};
