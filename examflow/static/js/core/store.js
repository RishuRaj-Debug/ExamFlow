// Global reactive state: who is signed in, the theme, and UI flags.
import { reactive } from 'vue';

const TOKEN_KEY = 'examflow.token';
const USER_KEY = 'examflow.user';
const THEME_KEY = 'examflow.theme';

function readUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
}

export const session = reactive({
  token: localStorage.getItem(TOKEN_KEY),
  user: readUser(),

  get role() { return this.user?.role ?? null; },
  get isSignedIn() { return Boolean(this.token && this.user); },

  signIn({ token, user }) {
    this.token = token;
    this.user = user;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },

  setUser(user) {
    this.user = user;
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },

  signOut() {
    this.token = null;
    this.user = null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    ui.unread = 0;
  },
});

export const ui = reactive({
  theme: document.documentElement.dataset.theme || 'light',
  sidebarOpen: false,
  unread: 0,
  meta: null, // /api/v1/meta – demo flag, version, stats
});

export function setTheme(theme) {
  ui.theme = theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
}

export function toggleTheme() {
  setTheme(ui.theme === 'dark' ? 'light' : 'dark');
}

export const HOME = { admin: '/admin', examiner: '/examiner', student: '/student' };

export function homeFor(role) {
  return HOME[role] || '/';
}
