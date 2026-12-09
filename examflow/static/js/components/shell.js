// Layout chrome: signed-in shell, public header/footer, toasts and dialogs.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '../core/api.js';
import { closeDialog, dialog, dismissToast, toasts } from '../core/feedback.js';
import { ROLES, fmt } from '../core/format.js';
import { navigate, route } from '../core/router.js';
import { homeFor, session, toggleTheme, ui } from '../core/store.js';

const html = String.raw;

const NAV = {
  admin: [
    { label: 'Workspace', items: [
      { to: '/admin', icon: 'grid-1x2', label: 'Overview', exact: true },
      { to: '/admin/exams', icon: 'journal-text', label: 'Exams' },
      { to: '/admin/courses', icon: 'collection', label: 'Courses' },
      { to: '/admin/schedule', icon: 'calendar3', label: 'Schedule' },
    ] },
    { label: 'People', items: [
      { to: '/admin/users', icon: 'people', label: 'People' },
      { to: '/admin/bookings', icon: 'ticket-perforated', label: 'Bookings' },
    ] },
  ],
  examiner: [
    { label: 'Workspace', items: [
      { to: '/examiner', icon: 'grid-1x2', label: 'Overview', exact: true },
      { to: '/examiner/exams', icon: 'journal-text', label: 'My exams' },
      { to: '/examiner/schedule', icon: 'calendar3', label: 'Schedule' },
      { to: '/examiner/grading', icon: 'clipboard-check', label: 'Grading' },
    ] },
  ],
  student: [
    { label: 'Learning', items: [
      { to: '/student', icon: 'house', label: 'Home', exact: true },
      { to: '/student/exams', icon: 'compass', label: 'Explore exams' },
      { to: '/student/bookings', icon: 'ticket-perforated', label: 'My bookings' },
      { to: '/student/results', icon: 'bar-chart-line', label: 'Results' },
    ] },
  ],
};

export const ThemeToggle = {
  setup() { return { ui, toggleTheme }; },
  template: html`
    <button class="icon-btn" @click="toggleTheme" :title="ui.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'" aria-label="Toggle theme">
      <i :class="ui.theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars'"></i>
    </button>`,
};

export const NotificationBell = {
  setup() {
    const open = ref(false);
    const items = ref([]);
    let timer = null;

    async function refresh() {
      if (!session.isSignedIn) return;
      try {
        const data = await api.get('/notifications', { limit: 6 });
        items.value = data.items;
        ui.unread = data.unread;
      } catch { /* the bell is non-critical */ }
    }
    async function openItem(note) {
      open.value = false;
      if (!note.is_read) {
        const res = await api.post(`/notifications/${note.id}/read`).catch(() => null);
        note.is_read = true;
        if (res) ui.unread = res.unread;
      }
      if (note.link) navigate(note.link);
    }
    async function readAll() {
      await api.post('/notifications/read-all');
      items.value.forEach((n) => { n.is_read = true; });
      ui.unread = 0;
    }
    onMounted(() => { refresh(); timer = setInterval(refresh, 45000); });
    onBeforeUnmount(() => clearInterval(timer));
    watch(open, (isOpen) => { if (isOpen) refresh(); });
    watch(() => route.path, () => { open.value = false; });
    return { open, items, ui, fmt, openItem, readAll };
  },
  template: html`
    <div class="dropdown" v-click-outside="() => open = false">
      <button class="icon-btn" @click="open = !open" aria-label="Notifications">
        <i class="bi bi-bell"></i>
        <span class="dot-badge" v-if="ui.unread">{{ ui.unread > 9 ? '9+' : ui.unread }}</span>
      </button>
      <div class="dropdown-menu wide" v-if="open">
        <div class="dropdown-header row between">
          <strong>Notifications</strong>
          <button class="btn btn-ghost btn-sm" v-if="ui.unread" @click="readAll">Mark all read</button>
        </div>
        <div v-if="!items.length" class="empty" style="padding:28px 16px">
          <div class="empty-icon"><i class="bi bi-bell-slash"></i></div>
          <div class="empty-text">You're all caught up.</div>
        </div>
        <div v-for="n in items" :key="n.id" class="note-item" :class="{ unread: !n.is_read }" @click="openItem(n)">
          <div class="list-icon" :class="'tone-' + ({success:'green', warning:'amber', info:'blue', danger:'red'}[n.tone] || 'blue')">
            <i :class="'bi bi-' + ({success:'check2-circle', warning:'exclamation-circle', info:'info-circle', danger:'x-circle'}[n.tone] || 'bell')"></i>
          </div>
          <div class="grow">
            <div class="note-title">{{ n.title }}</div>
            <div class="note-msg">{{ n.message }}</div>
            <div class="note-time">{{ fmt.relative(n.created_at) }}</div>
          </div>
        </div>
        <RouterLink to="/notifications" class="dropdown-item" style="justify-content:center;border-top:1px solid var(--border);border-radius:0 0 12px 12px;padding:12px" @click="open = false">
          View all notifications
        </RouterLink>
      </div>
    </div>`,
};

export const UserMenu = {
  setup() {
    const open = ref(false);
    const role = computed(() => ROLES[session.role] || {});
    function signOut() {
      session.signOut();
      navigate('/login');
    }
    watch(() => route.path, () => { open.value = false; });
    return { open, session, role, signOut, toggleTheme, ui };
  },
  template: html`
    <div class="dropdown" v-click-outside="() => open = false">
      <button class="user-button" @click="open = !open">
        <Avatar :name="session.user.full_name" :initials="session.user.initials" size="sm" />
        <span class="name truncate">{{ session.user.full_name }}</span>
        <i class="bi bi-chevron-down text-xs text-muted"></i>
      </button>
      <div class="dropdown-menu" v-if="open">
        <div class="dropdown-header">
          <div class="bold">{{ session.user.full_name }}</div>
          <div class="text-sm text-muted truncate">{{ session.user.email }}</div>
          <Badge :tone="role.tone" :icon="role.icon" class="mt-2">{{ role.label }}</Badge>
        </div>
        <div style="padding:6px">
          <RouterLink to="/profile" class="dropdown-item"><i class="bi bi-person"></i> Profile & security</RouterLink>
          <RouterLink to="/notifications" class="dropdown-item"><i class="bi bi-bell"></i> Notifications</RouterLink>
          <button class="dropdown-item" @click="toggleTheme"><i :class="ui.theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars'"></i> {{ ui.theme === 'dark' ? 'Light' : 'Dark' }} mode</button>
          <a href="/docs" target="_blank" class="dropdown-item"><i class="bi bi-braces"></i> API reference</a>
          <div class="dropdown-divider"></div>
          <button class="dropdown-item danger" @click="signOut"><i class="bi bi-box-arrow-right"></i> Sign out</button>
        </div>
      </div>
    </div>`,
};

export const AppShell = {
  setup() {
    const groups = computed(() => NAV[session.role] || []);
    const roleInfo = computed(() => ROLES[session.role] || {});
    return { groups, roleInfo, ui, route, session, homeFor };
  },
  template: html`
    <div class="shell" :class="{ 'sidebar-open': ui.sidebarOpen }">
      <aside class="sidebar">
        <RouterLink :to="homeFor(session.role)" class="brand">
          <img src="/static/img/logo.svg" alt="" />
          <span class="brand-name">Exam<span>Flow</span></span>
          <span class="role-chip">{{ roleInfo.label }}</span>
        </RouterLink>
        <nav class="nav">
          <div v-for="g in groups" :key="g.label">
            <div class="nav-group-label">{{ g.label }}</div>
            <RouterLink v-for="item in g.items" :key="item.to" :to="item.to" :exact="item.exact" class="nav-link">
              <i :class="'bi bi-' + item.icon"></i><span>{{ item.label }}</span>
            </RouterLink>
          </div>
          <div>
            <div class="nav-group-label">Account</div>
            <RouterLink to="/notifications" class="nav-link">
              <i class="bi bi-bell"></i><span>Notifications</span>
              <span class="nav-badge" v-if="ui.unread">{{ ui.unread }}</span>
            </RouterLink>
            <RouterLink to="/profile" class="nav-link"><i class="bi bi-person-gear"></i><span>Profile</span></RouterLink>
          </div>
        </nav>
        <div class="sidebar-card">
          <div class="title"><i class="bi bi-braces"></i> Developer API</div>
          <p>Everything you see is powered by a documented REST API.</p>
          <a href="/docs" target="_blank" class="btn btn-sm btn-soft btn-block">Open API reference</a>
        </div>
      </aside>
      <div class="sidebar-backdrop" @click="ui.sidebarOpen = false"></div>

      <div class="main">
        <header class="topbar">
          <button class="icon-btn mobile-only" @click="ui.sidebarOpen = true" aria-label="Open menu"><i class="bi bi-list"></i></button>
          <div class="crumbs truncate">
            <span class="hide-sm">{{ roleInfo.label }}</span>
            <i class="bi bi-chevron-right hide-sm"></i>
            <template v-if="route.record?.parent"><span class="hide-sm">{{ route.record.parent }}</span><i class="bi bi-chevron-right hide-sm"></i></template>
            <strong class="truncate">{{ route.record?.title }}</strong>
          </div>
          <div class="topbar-actions">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main class="content"><slot /></main>
      </div>
    </div>`,
};

export const PublicHeader = {
  setup() {
    const scrolled = ref(false);
    const onScroll = () => { scrolled.value = window.scrollY > 8; };
    onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }));
    onBeforeUnmount(() => window.removeEventListener('scroll', onScroll));
    function goSection(id) {
      const jump = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (route.path !== '/') { navigate('/'); setTimeout(jump, 350); } else jump();
    }
    return { scrolled, session, homeFor, goSection };
  },
  template: html`
    <header class="lp-header" :class="{ scrolled }">
      <div class="lp-container lp-nav">
        <RouterLink to="/" class="brand" style="padding:0">
          <img src="/static/img/logo.svg" alt="" />
          <span class="brand-name">Exam<span>Flow</span></span>
        </RouterLink>
        <nav class="lp-links">
          <button @click="goSection('features')">Features</button>
          <button @click="goSection('how')">How it works</button>
          <button @click="goSection('roles')">Roles</button>
          <RouterLink to="/docs">API</RouterLink>
          <button @click="goSection('faq')">FAQ</button>
        </nav>
        <div class="lp-actions">
          <ThemeToggle />
          <template v-if="session.isSignedIn">
            <RouterLink :to="homeFor(session.role)" class="btn btn-primary"><span class="hide-sm">Open dashboard</span><span class="show-sm">Dashboard</span> <i class="bi bi-arrow-right"></i></RouterLink>
          </template>
          <template v-else>
            <RouterLink to="/login" class="btn btn-ghost hide-sm">Sign in</RouterLink>
            <RouterLink to="/register" class="btn btn-primary">Get started</RouterLink>
          </template>
        </div>
      </div>
    </header>`,
};

export const PublicFooter = {
  setup() {
    const year = new Date().getFullYear();
    return { year, ui };
  },
  template: html`
    <footer class="lp-footer">
      <div class="lp-container">
        <div class="lp-footer-grid">
          <div>
            <div class="brand" style="padding:0 0 12px"><img src="/static/img/logo.svg" alt="" /><span class="brand-name">Exam<span>Flow</span></span></div>
            <p class="text-muted text-sm" style="max-width:300px">Session scheduling, seat booking and rubric-based grading for practical exams, vivas and project demos.</p>
          </div>
          <div><h5>Product</h5><ul>
            <li><RouterLink to="/register">Create an account</RouterLink></li>
            <li><RouterLink to="/login">Sign in</RouterLink></li>
            <li><RouterLink to="/docs">API reference</RouterLink></li>
          </ul></div>
          <div><h5>Roles</h5><ul>
            <li><RouterLink to="/register">Students</RouterLink></li>
            <li><RouterLink to="/register">Examiners</RouterLink></li>
            <li><RouterLink to="/login">Administrators</RouterLink></li>
          </ul></div>
          <div><h5>Built with</h5><ul>
            <li><span class="text-2 text-sm">Flask REST API</span></li>
            <li><span class="text-2 text-sm">Vue 3 single-page app</span></li>
            <li><span class="text-2 text-sm">SQLAlchemy + SQLite</span></li>
          </ul></div>
        </div>
        <div class="lp-footer-bottom">
          <span>© {{ year }} ExamFlow. Built as a portfolio project.</span>
          <span v-if="ui.meta">v{{ ui.meta.version }}</span>
        </div>
      </div>
    </footer>`,
};

export const ToastHost = {
  setup() { return { toasts, dismissToast }; },
  template: html`
    <div class="toast-stack" aria-live="polite">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="'tone-' + t.tone">
        <i :class="'bi bi-' + t.icon"></i>
        <div class="grow">
          <div class="toast-title" v-if="t.title">{{ t.title }}</div>
          <div class="toast-msg">{{ t.message }}</div>
        </div>
        <button class="icon-btn sm" @click="dismissToast(t.id)" aria-label="Dismiss"><i class="bi bi-x"></i></button>
      </div>
    </div>`,
};

export const ConfirmHost = {
  setup() { return { dialog, closeDialog }; },
  template: html`
    <Modal :open="dialog.open" title="" size="sm" @close="closeDialog(false)">
      <div class="stack">
        <div class="confirm-icon" :class="'tone-' + dialog.tone"><i :class="'bi bi-' + dialog.icon"></i></div>
        <div>
          <h3>{{ dialog.title }}</h3>
          <p class="text-muted mt-1">{{ dialog.message }}</p>
        </div>
        <Field v-if="dialog.input" :label="dialog.input.label" optional>
          <input class="input" v-model="dialog.input.value" :placeholder="dialog.input.placeholder" @keyup.enter="closeDialog(true)" />
        </Field>
      </div>
      <template #footer>
        <button class="btn" @click="closeDialog(false)">Keep it</button>
        <button class="btn" :class="dialog.tone === 'red' ? 'btn-danger' : 'btn-primary'" @click="closeDialog(true)">{{ dialog.confirmText }}</button>
      </template>
    </Modal>`,
};
