// ExamFlow front-end entry point.
import { createApp } from 'vue';
import { api } from './core/api.js';
import { RouterLink, route, startRouter } from './core/router.js';
import { session, ui } from './core/store.js';
import * as ui_components from './components/ui.js';
import * as charts from './components/charts.js';
import * as shell from './components/shell.js';

const html = String.raw;

const App = {
  setup() { return { route }; },
  template: html`
    <template v-if="route.record">
      <AppShell v-if="!route.record.layout">
        <component :is="route.record.view" :key="route.path" />
      </AppShell>
      <div v-else-if="route.record.layout === 'public'" class="public-layout">
        <PublicHeader />
        <main><component :is="route.record.view" :key="route.path" /></main>
        <PublicFooter />
      </div>
      <component v-else :is="route.record.view" :key="route.path" />
    </template>
    <ToastHost />
    <ConfirmHost />`,
};

// Close dropdowns when clicking anywhere else.
const clickOutside = {
  mounted(el, binding) {
    el.__outside = (event) => { if (!el.contains(event.target)) binding.value(event); };
    document.addEventListener('pointerdown', el.__outside);
  },
  unmounted(el) { document.removeEventListener('pointerdown', el.__outside); },
};

async function boot() {
  // Refresh the stored profile so role changes or suspensions take effect.
  if (session.token) {
    try { session.setUser(await api.get('/auth/me')); } catch { session.signOut(); }
  }
  api.get('/meta').then((meta) => { ui.meta = meta; }).catch(() => {});

  const app = createApp(App);
  app.component('RouterLink', RouterLink);
  for (const [name, component] of Object.entries({ ...ui_components, ...charts, ...shell })) {
    app.component(name, component);
  }
  app.directive('click-outside', clickOutside);
  startRouter();
  app.mount('#app');
  window.__EXAMFLOW_BOOTED__ = true;
}

boot();
