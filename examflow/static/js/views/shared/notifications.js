import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { fmt } from '../../core/format.js';
import { navigate } from '../../core/router.js';
import { ui } from '../../core/store.js';

const html = String.raw;
const TONES = { success: ['green', 'check2-circle'], warning: ['amber', 'exclamation-circle'], info: ['blue', 'info-circle'], danger: ['red', 'x-circle'] };

export default {
  setup() {
    const items = ref([]);
    const filter = ref('all');
    const loading = ref(true);

    async function load() {
      try {
        const data = await api.get('/notifications', { limit: 100 });
        items.value = data.items;
        ui.unread = data.unread;
      } catch (e) { reportError(e); } finally { loading.value = false; }
    }
    const visible = computed(() => (filter.value === 'unread' ? items.value.filter((n) => !n.is_read) : items.value));

    async function open(n) {
      if (!n.is_read) {
        const res = await api.post(`/notifications/${n.id}/read`).catch(() => null);
        n.is_read = true;
        if (res) ui.unread = res.unread;
      }
      if (n.link) navigate(n.link);
    }
    async function readAll() {
      await api.post('/notifications/read-all');
      items.value.forEach((n) => { n.is_read = true; });
      ui.unread = 0;
    }

    onMounted(load);
    return { items, filter, loading, visible, open, readAll, ui, fmt, TONES };
  },
  template: html`
    <PageHeader title="Notifications" subtitle="Updates about bookings, results and approvals.">
      <template #actions><button class="btn" :disabled="!ui.unread" @click="readAll"><i class="bi bi-check2-all"></i> Mark all as read</button></template>
    </PageHeader>
    <div class="card" style="max-width:820px">
      <div style="padding:6px 16px 0">
        <Tabs v-model="filter" :tabs="[{ key: 'all', label: 'All', count: items.length }, { key: 'unread', label: 'Unread', count: ui.unread }]" />
      </div>
      <SkeletonRows v-if="loading" :rows="5" :height="40" />
      <EmptyState v-else-if="!visible.length" icon="bell-slash" title="Nothing here" text="You're all caught up." />
      <div v-else>
        <div v-for="n in visible" :key="n.id" class="note-item" :class="{ unread: !n.is_read }" @click="open(n)" style="padding:16px 22px">
          <div class="list-icon" :class="'tone-' + (TONES[n.tone] || TONES.info)[0]"><i :class="'bi bi-' + (TONES[n.tone] || TONES.info)[1]"></i></div>
          <div class="grow">
            <div class="note-title">{{ n.title }}</div>
            <div class="note-msg">{{ n.message }}</div>
            <div class="note-time">{{ fmt.relative(n.created_at) }} · {{ fmt.dateTime(n.created_at) }}</div>
          </div>
        </div>
      </div>
    </div>`,
};
