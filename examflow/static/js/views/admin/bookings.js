import { onMounted, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { BOOKING_STATUS, fmt } from '../../core/format.js';

const html = String.raw;

export default {
  setup() {
    const data = ref({ items: [], meta: null });
    const exams = ref([]);
    const loading = ref(true);
    const q = ref('');
    const status = ref('');
    const examId = ref('');
    const page = ref(1);
    const moving = ref(null);
    const options = ref([]);
    const target = ref(null);
    const saving = ref(false);

    async function load() {
      loading.value = true;
      try {
        data.value = await api.get('/bookings', { q: q.value, status: status.value, exam_id: examId.value, page: page.value });
      } catch (e) { reportError(e); } finally { loading.value = false; }
    }
    watch([q, status, examId], () => { page.value = 1; load(); });

    async function openMove(booking) {
      moving.value = booking;
      target.value = null;
      options.value = [];
      try {
        const res = await api.get(`/exams/${booking.exam.id}/slots`);
        options.value = res.items.filter((s) => !s.has_started && s.id !== booking.slot.id);
      } catch (e) { reportError(e); }
    }
    async function move() {
      saving.value = true;
      try {
        await api.post(`/bookings/${moving.value.id}/reschedule`, { slot_id: target.value });
        toast.success(`${moving.value.student.full_name} was moved and notified.`);
        moving.value = null;
        load();
      } catch (e) { reportError(e); } finally { saving.value = false; }
    }
    async function cancel(booking) {
      const res = await confirmAction({
        title: 'Cancel this booking?', message: `${booking.student.full_name} will be notified that their seat for ${booking.exam.title} was cancelled.`,
        confirmText: 'Cancel booking', input: { label: 'Reason shown to the student', placeholder: 'e.g. Examiner unavailable' },
      });
      if (!res) return;
      try {
        await api.post(`/bookings/${booking.id}/cancel`, { reason: res.value || null });
        toast.success('Booking cancelled.');
        load();
      } catch (e) { reportError(e); }
    }

    onMounted(async () => {
      load();
      exams.value = (await api.get('/exams')).items;
    });
    return { data, exams, loading, q, status, examId, page, moving, options, target, saving, load, openMove, move, cancel, fmt, BOOKING_STATUS };
  },
  template: html`
    <PageHeader title="Bookings" subtitle="Every seat reservation across all exams. Move or cancel bookings on a student's behalf." />

    <div class="card">
      <div class="toolbar" style="padding:18px 22px">
        <SearchBox v-model="q" placeholder="Student, email, exam or reference…" />
        <select class="select" style="width:auto" v-model="status">
          <option value="">Any status</option>
          <option v-for="(s, key) in BOOKING_STATUS" :key="key" :value="key">{{ s.label }}</option>
        </select>
        <select class="select" style="width:auto;max-width:280px" v-model="examId">
          <option value="">All exams</option>
          <option v-for="e in exams" :key="e.id" :value="String(e.id)">{{ e.title }}</option>
        </select>
      </div>
      <SkeletonRows v-if="loading" :rows="8" :height="36" />
      <EmptyState v-else-if="!data.items.length" icon="ticket" title="No bookings found" text="Try clearing the filters." />
      <div class="table-wrap" v-else>
        <table class="table">
          <thead><tr><th>Student</th><th>Exam</th><th>Session</th><th>Status</th><th>Result</th><th></th></tr></thead>
          <tbody>
            <tr v-for="b in data.items" :key="b.id">
              <td><Person :user="b.student" :sub="b.reference" /></td>
              <td><div class="cell-main">{{ b.exam.title }}</div><div class="cell-sub"><CourseTag :course="b.exam.course" /></div></td>
              <td class="nowrap"><div class="text-sm">{{ fmt.date(b.slot.starts_at) }}</div><div class="cell-sub">{{ fmt.range(b.slot.starts_at, b.slot.ends_at) }}</div></td>
              <td>
                <StatusBadge :status="b.status" />
                <div class="cell-sub mt-1" v-if="b.reschedule_count">Moved {{ fmt.plural(b.reschedule_count, 'time') }}</div>
                <div class="cell-sub mt-1" v-if="b.cancel_reason" :title="b.cancel_reason">“{{ b.cancel_reason }}”</div>
              </td>
              <td>
                <span v-if="b.result" class="row-sm"><strong>{{ fmt.pct(b.result.percentage) }}</strong><Badge :tone="b.result.published ? 'green' : 'amber'">{{ b.result.published ? 'Published' : 'Draft' }}</Badge></span>
                <span v-else class="text-faint">—</span>
              </td>
              <td>
                <div class="table-actions" v-if="b.status === 'confirmed' && !b.result && !b.slot.has_started">
                  <button class="btn btn-sm" @click="openMove(b)"><i class="bi bi-arrow-left-right"></i> Move</button>
                  <button class="icon-btn sm" title="Cancel booking" @click="cancel(b)"><i class="bi bi-x-circle"></i></button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :meta="data.meta" @change="(p) => { page = p; load(); }" />
    </div>

    <Modal :open="!!moving" title="Move booking" :subtitle="moving ? moving.student.full_name + ' · ' + moving.exam.title : ''" @close="moving = null">
      <template v-if="moving">
        <div class="callout tone-primary mb-3"><i class="bi bi-info-circle"></i><div>Currently booked for <strong>{{ fmt.date(moving.slot.starts_at) }}, {{ fmt.range(moving.slot.starts_at, moving.slot.ends_at) }}</strong>. The student is notified automatically.</div></div>
        <EmptyState v-if="!options.length" icon="calendar-x" title="No other sessions" text="There are no upcoming sessions to move this booking to." compact />
        <div class="slot-grid" v-else>
          <button v-for="s in options" :key="s.id" type="button" class="slot-card" :class="{ 'is-selected': target === s.id }" :disabled="s.seats_left === 0" @click="target = s.id">
            <span class="text-xs text-muted">{{ fmt.date(s.starts_at) }}</span>
            <span class="time">{{ fmt.range(s.starts_at, s.ends_at) }}</span>
            <CapacityBar :taken="s.seats_taken" :capacity="s.capacity" />
          </button>
        </div>
      </template>
      <template #footer>
        <button class="btn" @click="moving = null">Cancel</button>
        <button class="btn btn-primary" :disabled="!target" :class="{ 'is-loading': saving }" @click="move">Move booking</button>
      </template>
    </Modal>`,
};
