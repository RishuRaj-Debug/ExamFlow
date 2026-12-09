// Formatting helpers and display metadata shared by every page.

const locale = undefined; // use the browser's locale

const dateFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
const dowFmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short' });
const relFmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

export const toDate = (iso) => (iso ? new Date(iso) : null);

export const fmt = {
  date: (iso) => (iso ? dateFmt.format(toDate(iso)) : '—'),
  short: (iso) => (iso ? shortDateFmt.format(toDate(iso)) : '—'),
  time: (iso) => (iso ? timeFmt.format(toDate(iso)) : '—'),
  dateTime: (iso) => (iso ? `${shortDateFmt.format(toDate(iso))}, ${timeFmt.format(toDate(iso))}` : '—'),
  range: (a, b) => `${timeFmt.format(toDate(a))} – ${timeFmt.format(toDate(b))}`,
  dow: (iso) => dowFmt.format(toDate(iso)),
  month: (iso) => monthFmt.format(toDate(iso)),
  day: (iso) => toDate(iso).getDate(),
  dayKey: (iso) => iso.slice(0, 10),

  relative(iso) {
    if (!iso) return '—';
    const diff = (toDate(iso) - Date.now()) / 1000;
    const abs = Math.abs(diff);
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [unit, secs] of units) {
      if (abs >= secs) return relFmt.format(Math.round(diff / secs), unit);
    }
    return 'just now';
  },

  minutes(total) {
    if (total < 60) return `${total} min`;
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  },

  num: (n, digits = 1) => (n === null || n === undefined ? '—' : Number(n).toLocaleString(locale, { maximumFractionDigits: digits })),
  pct: (n) => (n === null || n === undefined ? '—' : `${Number(n).toLocaleString(locale, { maximumFractionDigits: 1 })}%`),
  plural: (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`,
};

/** "2026-12-10T10:00" → value for <input type="datetime-local"> */
export const toInput = (iso) => (iso ? iso.slice(0, 16) : '');

/** Local date as YYYY-MM-DD (for <input type="date">). */
export function localDay(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localDateTime(offsetDays = 0, hour = 9) {
  return `${localDay(offsetDays)}T${String(hour).padStart(2, '0')}:00`;
}

export const PHASES = {
  draft:      { label: 'Draft',        tone: 'neutral', icon: 'pencil' },
  upcoming:   { label: 'Upcoming',     tone: 'blue',    icon: 'hourglass-split' },
  scheduling: { label: 'Session setup', tone: 'violet', icon: 'calendar-plus' },
  awaiting:   { label: 'Booking soon', tone: 'amber',   icon: 'clock' },
  booking:    { label: 'Booking open', tone: 'green',   icon: 'door-open' },
  evaluation: { label: 'Evaluation',   tone: 'pink',    icon: 'clipboard-check' },
  archived:   { label: 'Archived',     tone: 'neutral', icon: 'archive' },
};

export const KINDS = {
  viva:         { label: 'Viva voce',          icon: 'mic' },
  practical:    { label: 'Practical',          icon: 'cpu' },
  project_demo: { label: 'Project demo',       icon: 'easel2' },
  written:      { label: 'Written assessment', icon: 'pencil-square' },
};

export const BOOKING_STATUS = {
  confirmed: { label: 'Confirmed', tone: 'green' },
  completed: { label: 'Completed', tone: 'blue' },
  absent:    { label: 'Absent',    tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const ACCOUNT_STATUS = {
  active:    { label: 'Active',    tone: 'green' },
  pending:   { label: 'Pending',   tone: 'amber' },
  suspended: { label: 'Suspended', tone: 'red' },
};

export const ROLES = {
  admin:    { label: 'Admin',    tone: 'violet', icon: 'shield-lock' },
  examiner: { label: 'Examiner', tone: 'blue',   icon: 'person-badge' },
  student:  { label: 'Student',  tone: 'green',  icon: 'mortarboard' },
};

export function gradeTone(grade) {
  return { 'A+': 'green', A: 'green', B: 'blue', C: 'violet', D: 'amber', E: 'amber', F: 'red' }[grade] || 'neutral';
}

const AVATAR_COLORS = ['#5b45e3', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#10b981', '#ef4444', '#6366f1', '#f97316'];
export function avatarColor(seed = '') {
  let hash = 0;
  for (const ch of String(seed)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function firstName(fullName = '') {
  const parts = fullName.replace(/^(Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, '').split(' ');
  return parts[0];
}
