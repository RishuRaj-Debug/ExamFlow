// A small history-API router with role-based guards and lazy-loaded pages.
import { computed, defineAsyncComponent, h, markRaw, reactive } from 'vue';
import { homeFor, session, ui } from './store.js';

const ALL = ['admin', 'examiner', 'student'];
const STAFF = ['admin', 'examiner'];

const PageLoading = { render: () => h('div', { class: 'page-loading' }, [h('div', { class: 'spinner' })]) };
const PageFailed = {
  render: () => h('div', { class: 'empty' }, [
    h('div', { class: 'empty-icon' }, [h('i', { class: 'bi bi-wifi-off' })]),
    h('div', { class: 'empty-title' }, 'This page failed to load'),
    h('div', { class: 'empty-text' }, 'Check your connection and refresh the page.'),
  ]),
};

const page = (loader) => markRaw(defineAsyncComponent({
  loader, loadingComponent: PageLoading, errorComponent: PageFailed, delay: 150,
}));

// layout: 'app' (sidebar shell, default), 'public' (marketing header/footer) or 'bare'
const ROUTES = [
  { path: '/', layout: 'public', title: 'Exam scheduling made effortless', view: page(() => import('../views/public/landing.js')) },
  { path: '/login', layout: 'bare', guestOnly: true, title: 'Sign in', view: page(() => import('../views/public/login.js')) },
  { path: '/register', layout: 'bare', guestOnly: true, title: 'Create account', view: page(() => import('../views/public/register.js')) },
  { path: '/docs', layout: 'public', title: 'API reference', view: page(() => import('../views/public/api-docs.js')) },

  { path: '/admin', roles: ['admin'], title: 'Overview', view: page(() => import('../views/admin/dashboard.js')) },
  { path: '/admin/exams', roles: ['admin'], title: 'Exams', view: page(() => import('../views/admin/exams.js')) },
  { path: '/admin/exams/:id', roles: ['admin'], title: 'Exam workspace', parent: 'Exams', view: page(() => import('../views/shared/exam-workspace.js')) },
  { path: '/admin/courses', roles: ['admin'], title: 'Courses', view: page(() => import('../views/admin/courses.js')) },
  { path: '/admin/users', roles: ['admin'], title: 'People', view: page(() => import('../views/admin/users.js')) },
  { path: '/admin/bookings', roles: ['admin'], title: 'Bookings', view: page(() => import('../views/admin/bookings.js')) },
  { path: '/admin/schedule', roles: ['admin'], title: 'Schedule', view: page(() => import('../views/shared/schedule.js')) },

  { path: '/examiner', roles: ['examiner'], title: 'Overview', view: page(() => import('../views/examiner/dashboard.js')) },
  { path: '/examiner/exams', roles: ['examiner'], title: 'My exams', view: page(() => import('../views/examiner/exams.js')) },
  { path: '/examiner/exams/:id', roles: ['examiner'], title: 'Exam workspace', parent: 'My exams', view: page(() => import('../views/shared/exam-workspace.js')) },
  { path: '/examiner/schedule', roles: ['examiner'], title: 'Schedule', view: page(() => import('../views/shared/schedule.js')) },
  { path: '/examiner/grading', roles: ['examiner'], title: 'Grading', view: page(() => import('../views/examiner/grading.js')) },
  { path: '/grade/:id', roles: STAFF, title: 'Grade submission', parent: 'Grading', view: page(() => import('../views/shared/grade.js')) },

  { path: '/student', roles: ['student'], title: 'Home', view: page(() => import('../views/student/dashboard.js')) },
  { path: '/student/exams', roles: ['student'], title: 'Explore exams', view: page(() => import('../views/student/catalog.js')) },
  { path: '/student/exams/:id', roles: ['student'], title: 'Book a session', parent: 'Explore exams', view: page(() => import('../views/student/exam-detail.js')) },
  { path: '/student/bookings', roles: ['student'], title: 'My bookings', view: page(() => import('../views/student/bookings.js')) },
  { path: '/student/results', roles: ['student'], title: 'Results', view: page(() => import('../views/student/results.js')) },

  { path: '/profile', roles: ALL, title: 'Profile & security', view: page(() => import('../views/shared/profile.js')) },
  { path: '/notifications', roles: ALL, title: 'Notifications', view: page(() => import('../views/shared/notifications.js')) },
];

const NOT_FOUND = { path: '*', layout: 'public', title: 'Page not found', view: page(() => import('../views/public/not-found.js')) };

for (const r of ROUTES) {
  const keys = [];
  const pattern = r.path.replace(/:([a-zA-Z]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; });
  r.regex = new RegExp(`^${pattern}/?$`);
  r.keys = keys;
}

export const route = reactive({ path: '/', params: {}, query: {}, record: null, fullPath: '/' });

function match(pathname) {
  for (const record of ROUTES) {
    const found = record.regex.exec(pathname);
    if (found) {
      const params = Object.fromEntries(record.keys.map((k, i) => [k, decodeURIComponent(found[i + 1])]));
      return { record, params };
    }
  }
  return { record: NOT_FOUND, params: {} };
}

function guard(record, fullPath) {
  if (record.roles) {
    if (!session.isSignedIn) return '/login?next=' + encodeURIComponent(fullPath);
    if (!record.roles.includes(session.role)) return homeFor(session.role);
  }
  if (record.guestOnly && session.isSignedIn) return homeFor(session.role);
  return null;
}

function sync() {
  const { pathname, search } = window.location;
  const { record, params } = match(pathname);
  const redirect = guard(record, pathname + search);
  if (redirect) {
    history.replaceState(null, '', redirect);
    return sync();
  }
  const samePage = route.record === record && route.path === pathname;
  Object.assign(route, {
    path: pathname, params, record, fullPath: pathname + search,
    query: Object.fromEntries(new URLSearchParams(search)),
  });
  document.title = `${record.title} · ExamFlow`;
  ui.sidebarOpen = false;
  if (!samePage) window.scrollTo({ top: 0 });
}

export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  sync();
}

/** Update the query string without adding a history entry (filters, tabs). */
export function setQuery(patch) {
  const params = new URLSearchParams(location.search);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === '') params.delete(key);
    else params.set(key, value);
  }
  const qs = params.toString();
  navigate(location.pathname + (qs ? `?${qs}` : ''), { replace: true });
}

export function startRouter() {
  window.addEventListener('popstate', sync);
  sync();
}

export const RouterLink = {
  name: 'RouterLink',
  props: { to: { type: String, required: true }, exact: Boolean, activeClass: { type: String, default: 'is-active' } },
  setup(props) {
    const isActive = computed(() => {
      const base = props.to.split('?')[0];
      return props.exact ? route.path === base : route.path === base || route.path.startsWith(base + '/');
    });
    function onClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(props.to);
    }
    return { isActive, onClick };
  },
  template: `<a :href="to" :class="{ [activeClass]: isActive }" @click="onClick"><slot /></a>`,
};
