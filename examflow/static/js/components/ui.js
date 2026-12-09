// Small presentational building blocks, registered globally in main.js.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ACCOUNT_STATUS, BOOKING_STATUS, KINDS, PHASES, avatarColor, fmt } from '../core/format.js';

const html = String.raw;

export const PageHeader = {
  props: { title: String, subtitle: String },
  template: html`
    <div class="page-header fade-in">
      <div class="grow">
        <slot name="above" />
        <h1 class="page-title">{{ title }}</h1>
        <p v-if="subtitle" class="page-sub">{{ subtitle }}</p>
        <slot name="below" />
      </div>
      <div class="page-actions" v-if="$slots.actions"><slot name="actions" /></div>
    </div>`,
};

export const StatCard = {
  props: { icon: String, tone: { type: String, default: 'primary' }, label: String, value: [String, Number], meta: String },
  template: html`
    <div class="card stat">
      <div class="stat-icon" :class="'tone-' + tone"><i :class="'bi bi-' + icon"></i></div>
      <div class="grow">
        <div class="stat-label">{{ label }}</div>
        <div class="stat-value tnum">{{ value ?? '—' }}</div>
        <div class="stat-meta" v-if="meta || $slots.default"><slot>{{ meta }}</slot></div>
      </div>
    </div>`,
};

export const EmptyState = {
  props: { icon: { type: String, default: 'inbox' }, title: String, text: String, compact: Boolean },
  template: html`
    <div class="empty" :style="compact ? 'padding:26px 18px' : ''">
      <div class="empty-icon"><i :class="'bi bi-' + icon"></i></div>
      <div class="empty-title">{{ title }}</div>
      <div class="empty-text" v-if="text">{{ text }}</div>
      <div class="row mt-2" v-if="$slots.default"><slot /></div>
    </div>`,
};

export const SkeletonRows = {
  props: { rows: { type: Number, default: 4 }, height: { type: Number, default: 18 } },
  template: html`
    <div class="stack-sm" style="padding:20px 22px">
      <div v-for="n in rows" :key="n" class="skeleton" :style="{ height: height + 'px', width: (100 - (n % 3) * 14) + '%' }"></div>
    </div>`,
};

export const SkeletonCards = {
  props: { count: { type: Number, default: 4 }, height: { type: Number, default: 110 } },
  template: html`
    <div class="grid grid-auto-sm">
      <div v-for="n in count" :key="n" class="skeleton" :style="{ height: height + 'px', borderRadius: '18px' }"></div>
    </div>`,
};

export const Badge = {
  props: { tone: { type: String, default: 'neutral' }, icon: String, dot: Boolean, large: Boolean },
  template: html`
    <span class="badge" :class="['tone-' + tone, { lg: large }]">
      <span v-if="dot" class="dot"></span><i v-if="icon" :class="'bi bi-' + icon"></i><slot />
    </span>`,
};

export const PhaseBadge = {
  props: { phase: String, large: Boolean },
  setup(props) {
    const info = computed(() => PHASES[props.phase] || { label: props.phase, tone: 'neutral' });
    return { info };
  },
  template: html`<span class="badge" :class="['tone-' + info.tone, { lg: large }]"><span class="dot"></span>{{ info.label }}</span>`,
};

export const StatusBadge = {
  props: { status: String, kind: { type: String, default: 'booking' } },
  setup(props) {
    const info = computed(() => (props.kind === 'account' ? ACCOUNT_STATUS : BOOKING_STATUS)[props.status] || { label: props.status, tone: 'neutral' });
    return { info };
  },
  template: html`<span class="badge" :class="'tone-' + info.tone">{{ info.label }}</span>`,
};

export const Avatar = {
  props: { name: { type: String, default: '' }, initials: String, size: { type: String, default: '' } },
  setup(props) {
    const letters = computed(() => props.initials || props.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase());
    const bg = computed(() => avatarColor(props.name));
    return { letters, bg };
  },
  template: html`<span class="avatar" :class="size" :style="{ '--avatar-bg': bg }" :title="name">{{ letters }}</span>`,
};

export const Person = {
  props: { user: Object, sub: String, size: { type: String, default: '' } },
  template: html`
    <div class="person" v-if="user">
      <Avatar :name="user.full_name" :initials="user.initials" :size="size" />
      <div style="min-width:0">
        <div class="cell-main truncate">{{ user.full_name }}</div>
        <div class="cell-sub truncate">{{ sub ?? user.email }}</div>
      </div>
    </div>
    <span v-else class="text-faint">Unassigned</span>`,
};

export const CapacityBar = {
  props: { taken: Number, capacity: Number, showText: { type: Boolean, default: true } },
  setup(props) {
    const pct = computed(() => (props.capacity ? Math.min(100, Math.round((props.taken / props.capacity) * 100)) : 0));
    const tone = computed(() => (pct.value >= 100 ? 'tone-red' : pct.value >= 75 ? 'tone-amber' : 'tone-green'));
    return { pct, tone };
  },
  template: html`
    <div style="min-width:110px">
      <div class="row between text-xs mb-1" v-if="showText">
        <span class="text-muted">{{ taken }} / {{ capacity }} booked</span>
        <span class="bold">{{ pct }}%</span>
      </div>
      <div class="progress sm" :class="tone"><span :style="{ width: pct + '%' }"></span></div>
    </div>`,
};

export const Tabs = {
  props: { tabs: Array, modelValue: String },
  emits: ['update:modelValue'],
  template: html`
    <div class="tabs" role="tablist">
      <button v-for="t in tabs" :key="t.key" class="tab" :class="{ 'is-active': modelValue === t.key }"
              role="tab" :aria-selected="modelValue === t.key" @click="$emit('update:modelValue', t.key)">
        <i v-if="t.icon" :class="'bi bi-' + t.icon"></i>{{ t.label }}
        <span v-if="t.count !== undefined && t.count !== null" class="tab-count">{{ t.count }}</span>
      </button>
    </div>`,
};

export const SearchBox = {
  props: { modelValue: String, placeholder: { type: String, default: 'Search…' }, delay: { type: Number, default: 300 } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const local = ref(props.modelValue || '');
    let timer = null;
    watch(local, (value) => {
      clearTimeout(timer);
      timer = setTimeout(() => emit('update:modelValue', value), props.delay);
    });
    watch(() => props.modelValue, (v) => { if (v !== local.value) local.value = v || ''; });
    return { local };
  },
  template: html`
    <div class="input-wrap search">
      <i class="bi bi-search"></i>
      <input class="input" type="search" v-model="local" :placeholder="placeholder" />
    </div>`,
};

export const Field = {
  // Use group for fields that hold several buttons (a <label> would forward clicks to the first one).
  props: { label: String, error: String, hint: String, optional: Boolean, span: Boolean, group: Boolean },
  template: html`
    <component :is="group ? 'div' : 'label'" class="field" :class="{ 'span-2': span }">
      <span class="field-label" v-if="label">{{ label }} <span v-if="optional" class="optional">Optional</span></span>
      <slot />
      <span class="field-error" v-if="error"><i class="bi bi-exclamation-circle"></i>{{ error }}</span>
      <span class="field-hint" v-else-if="hint">{{ hint }}</span>
    </component>`,
};

export const Modal = {
  props: { open: Boolean, title: String, subtitle: String, size: { type: String, default: '' } },
  emits: ['close'],
  setup(props, { emit }) {
    const onKey = (e) => { if (e.key === 'Escape' && props.open) emit('close'); };
    onMounted(() => document.addEventListener('keydown', onKey));
    onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
    watch(() => props.open, (open) => { document.body.style.overflow = open ? 'hidden' : ''; });
    onBeforeUnmount(() => { document.body.style.overflow = ''; });
    return {};
  },
  template: html`
    <Teleport to="body">
      <div v-if="open" class="modal-backdrop" @mousedown.self="$emit('close')">
        <div class="modal" :class="size" role="dialog" aria-modal="true">
          <div class="modal-header">
            <div><div class="modal-title">{{ title }}</div><div class="modal-sub" v-if="subtitle">{{ subtitle }}</div></div>
            <button class="icon-btn sm" @click="$emit('close')" aria-label="Close"><i class="bi bi-x-lg"></i></button>
          </div>
          <div class="modal-body"><slot /></div>
          <div class="modal-footer" v-if="$slots.footer"><slot name="footer" /></div>
        </div>
      </div>
    </Teleport>`,
};

export const Pager = {
  props: { meta: Object },
  emits: ['change'],
  template: html`
    <div class="row between" v-if="meta && meta.pages > 1" style="padding:12px 22px;border-top:1px solid var(--border)">
      <span class="text-sm text-muted">Page {{ meta.page }} of {{ meta.pages }} · {{ meta.total }} total</span>
      <div class="row-sm">
        <button class="btn btn-sm" :disabled="meta.page <= 1" @click="$emit('change', meta.page - 1)"><i class="bi bi-chevron-left"></i> Prev</button>
        <button class="btn btn-sm" :disabled="meta.page >= meta.pages" @click="$emit('change', meta.page + 1)">Next <i class="bi bi-chevron-right"></i></button>
      </div>
    </div>`,
};

export const DateTile = {
  props: { iso: String },
  setup(props) {
    return { month: computed(() => fmt.month(props.iso)), day: computed(() => fmt.day(props.iso)) };
  },
  template: html`<div class="date-tile"><div class="m">{{ month }}</div><div class="d">{{ day }}</div></div>`,
};

export const Countdown = {
  props: { to: String },
  setup(props) {
    const now = ref(Date.now());
    const timer = setInterval(() => { now.value = Date.now(); }, 1000);
    onBeforeUnmount(() => clearInterval(timer));
    const parts = computed(() => {
      let s = Math.max(0, Math.floor((new Date(props.to) - now.value) / 1000));
      const d = Math.floor(s / 86400); s -= d * 86400;
      const h = Math.floor(s / 3600); s -= h * 3600;
      const m = Math.floor(s / 60);
      return [{ v: d, l: 'days' }, { v: h, l: 'hours' }, { v: m, l: 'mins' }, { v: s % 60, l: 'secs' }];
    });
    return { parts };
  },
  template: html`
    <div class="countdown">
      <div v-for="p in parts" :key="p.l"><b class="tnum">{{ String(p.v).padStart(2, '0') }}</b><small>{{ p.l }}</small></div>
    </div>`,
};

export const CourseTag = {
  props: { course: Object },
  template: html`<span class="course-tag" v-if="course" :style="{ '--accent': course.accent }">{{ course.code }}</span>`,
};

/** Exam summary card used by examiner and student lists. Put actions in the default slot. */
export const ExamCard = {
  props: { exam: Object, to: String, showExaminer: Boolean, showCapacity: Boolean },
  setup(props) {
    const kind = computed(() => KINDS[props.exam.kind] || { label: props.exam.kind_label, icon: 'journal' });
    const when = computed(() => {
      const e = props.exam;
      if (e.phase === 'booking') return { icon: 'hourglass-split', text: 'Booking closes ' + fmt.relative(e.booking_closes_at) };
      if (e.phase === 'awaiting' || e.phase === 'scheduling' || e.phase === 'upcoming') return { icon: 'calendar-event', text: 'Booking opens ' + fmt.short(e.booking_opens_at) };
      if (e.phase === 'evaluation') return { icon: 'clipboard-check', text: 'Sessions closed ' + fmt.relative(e.booking_closes_at) };
      return null;
    });
    return { kind, when, fmt };
  },
  template: html`
    <div class="card exam-card interactive" :style="{ '--accent': exam.course.accent }">
      <div class="stripe"></div>
      <RouterLink :to="to" class="body" style="color:inherit">
        <div class="row between"><CourseTag :course="exam.course" /><PhaseBadge :phase="exam.phase" /></div>
        <h3>{{ exam.title }}</h3>
        <div class="exam-meta">
          <span><i :class="'bi bi-' + kind.icon"></i>{{ kind.label }}</span>
          <span><i class="bi bi-stopwatch"></i>{{ fmt.minutes(exam.duration_minutes) }}</span>
          <span><i class="bi bi-trophy"></i>{{ exam.total_marks }} marks</span>
          <span v-if="showExaminer && exam.examiner"><i class="bi bi-person-badge"></i>{{ exam.examiner.full_name }}</span>
        </div>
        <div class="text-sm text-muted row-sm" v-if="when"><i :class="'bi bi-' + when.icon"></i>{{ when.text }}</div>
        <CapacityBar v-if="showCapacity && exam.stats" :taken="exam.stats.booked" :capacity="exam.stats.capacity" />
      </RouterLink>
      <div class="foot" v-if="$slots.default"><slot /></div>
    </div>`,
};
