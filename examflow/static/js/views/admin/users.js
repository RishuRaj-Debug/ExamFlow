import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { ROLES, fmt } from '../../core/format.js';
import { route, setQuery } from '../../core/router.js';
import { session } from '../../core/store.js';

const html = String.raw;

const TABS = [
  { key: 'all', label: 'Everyone', icon: 'people' },
  { key: 'student', label: 'Students', icon: 'mortarboard' },
  { key: 'examiner', label: 'Examiners', icon: 'person-badge' },
  { key: 'admin', label: 'Admins', icon: 'shield-lock' },
  { key: 'pending', label: 'Pending', icon: 'hourglass-split' },
  { key: 'suspended', label: 'Suspended', icon: 'slash-circle' },
];

export default {
  setup() {
    const tab = ref(route.query.status || route.query.role || 'all');
    const q = ref('');
    const page = ref(1);
    const data = ref({ items: [], meta: null, counts: {} });
    const loading = ref(true);
    const detail = ref(null);
    const addOpen = ref(false);
    const saving = ref(false);
    const errors = ref({});
    const form = reactive({ role: 'student', full_name: '', email: '', password: '', department: '', phone: '' });

    const tabs = computed(() => TABS.map((t) => ({ ...t, count: data.value.counts[t.key] })));

    async function load() {
      loading.value = true;
      const params = { q: q.value, page: page.value };
      if (['student', 'examiner', 'admin'].includes(tab.value)) params.role = tab.value;
      if (['pending', 'suspended'].includes(tab.value)) params.status = tab.value;
      try { data.value = await api.get('/users', params); } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    watch(tab, (t) => { page.value = 1; setQuery({ status: ['pending', 'suspended'].includes(t) ? t : null, role: null }); load(); });
    watch(q, () => { page.value = 1; load(); });

    async function act(user, action, message) {
      try {
        await api.post(`/users/${user.id}/${action}`);
        toast.success(message);
        load();
        if (detail.value?.id === user.id) openDetail(user);
      } catch (e) { reportError(e); }
    }
    const approve = (u) => act(u, 'approve', `${u.full_name} approved.`);
    const reactivate = (u) => act(u, 'reactivate', `${u.full_name} reactivated.`);
    async function suspend(u) {
      const ok = await confirmAction({ title: `Suspend ${u.full_name}?`, message: 'They will be signed out and unable to sign in until reactivated.', confirmText: 'Suspend' });
      if (ok) act(u, 'suspend', `${u.full_name} suspended.`);
    }
    async function reject(u) {
      const ok = await confirmAction({ title: 'Reject application?', message: `${u.full_name}'s examiner application will be deleted.`, confirmText: 'Reject' });
      if (!ok) return;
      try { await api.del(`/users/${u.id}`); toast.info('Application rejected.'); detail.value = null; load(); } catch (e) { reportError(e); }
    }

    async function openDetail(u) {
      try { detail.value = await api.get(`/users/${u.id}`); } catch (e) { reportError(e); }
    }

    function openAdd() {
      Object.assign(form, { role: 'student', full_name: '', email: '', password: '', department: '', phone: '' });
      errors.value = {};
      addOpen.value = true;
    }
    async function create() {
      saving.value = true;
      errors.value = {};
      try {
        await api.post('/users', form);
        toast.success('Account created.');
        addOpen.value = false;
        load();
      } catch (e) {
        errors.value = e.fields;
        if (!Object.keys(e.fields).length) toast.error(e.message);
      } finally { saving.value = false; }
    }

    onMounted(load);
    return { tab, tabs, q, page, data, loading, detail, addOpen, saving, errors, form, load, approve, reactivate, suspend, reject, openDetail, openAdd, create, fmt, ROLES, session };
  },
  template: html`
    <PageHeader title="People" subtitle="Students, examiners and administrators on the platform.">
      <template #actions><button class="btn btn-primary" @click="openAdd"><i class="bi bi-person-plus"></i> Add person</button></template>
    </PageHeader>

    <div class="card">
      <div style="padding:6px 16px 0"><Tabs :tabs="tabs" v-model="tab" /></div>
      <div class="toolbar" style="padding:16px 22px">
        <SearchBox v-model="q" placeholder="Search name, email or department…" />
      </div>
      <SkeletonRows v-if="loading" :rows="6" :height="38" />
      <EmptyState v-else-if="!data.items.length" icon="person-x" title="No one here" text="Nobody matches this filter yet." />
      <div class="table-wrap" v-else>
        <table class="table">
          <thead><tr><th>Person</th><th>Role</th><th>Status</th><th class="hide-sm">Details</th><th class="hide-sm">Joined</th><th></th></tr></thead>
          <tbody>
            <tr v-for="u in data.items" :key="u.id" class="is-clickable" @click="openDetail(u)">
              <td><Person :user="u" /></td>
              <td><Badge :tone="ROLES[u.role].tone" :icon="ROLES[u.role].icon">{{ ROLES[u.role].label }}</Badge></td>
              <td><StatusBadge :status="u.status" kind="account" /></td>
              <td class="hide-sm text-sm text-2">
                <template v-if="u.role === 'student'">{{ fmt.plural(u.stats.bookings, 'booking') }}<span v-if="u.stats.average !== null"> · avg {{ fmt.pct(u.stats.average) }}</span></template>
                <template v-else-if="u.role === 'examiner'">{{ u.department }} · {{ fmt.plural(u.stats.exams, 'exam') }}</template>
                <template v-else>{{ u.department || '—' }}</template>
              </td>
              <td class="hide-sm text-sm text-muted nowrap">{{ fmt.relative(u.created_at) }}</td>
              <td @click.stop>
                <div class="table-actions">
                  <template v-if="u.status === 'pending'">
                    <button class="btn btn-sm" @click="reject(u)">Reject</button>
                    <button class="btn btn-sm btn-success" @click="approve(u)"><i class="bi bi-check-lg"></i> Approve</button>
                  </template>
                  <button v-else-if="u.status === 'suspended'" class="btn btn-sm" @click="reactivate(u)"><i class="bi bi-arrow-counterclockwise"></i> Reactivate</button>
                  <button v-else-if="u.role !== 'admin' && u.id !== session.user.id" class="btn btn-sm btn-ghost" @click="suspend(u)"><i class="bi bi-slash-circle"></i> Suspend</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :meta="data.meta" @change="(p) => { page = p; load(); }" />
    </div>

    <Modal :open="!!detail" :title="detail?.full_name" :subtitle="detail?.email" size="lg" @close="detail = null">
      <template v-if="detail">
        <div class="row wrap mb-4">
          <Avatar :name="detail.full_name" :initials="detail.initials" size="lg" />
          <div class="grow">
            <div class="row-sm wrap">
              <Badge :tone="ROLES[detail.role].tone" :icon="ROLES[detail.role].icon">{{ ROLES[detail.role].label }}</Badge>
              <StatusBadge :status="detail.status" kind="account" />
            </div>
            <div class="text-sm text-muted mt-1">Joined {{ fmt.date(detail.created_at) }} · Last sign-in {{ detail.last_login_at ? fmt.relative(detail.last_login_at) : 'never' }}</div>
          </div>
        </div>
        <dl class="kv mb-4">
          <dt>Department</dt><dd>{{ detail.department || '—' }}</dd>
          <dt>Phone</dt><dd>{{ detail.phone || '—' }}</dd>
          <dt v-if="detail.bio">About</dt><dd v-if="detail.bio">{{ detail.bio }}</dd>
        </dl>
        <template v-if="detail.bookings">
          <div class="upper text-muted mb-2">Recent bookings</div>
          <EmptyState v-if="!detail.bookings.length" icon="ticket" title="No bookings yet" compact />
          <div class="list card" v-else>
            <div class="list-item" v-for="b in detail.bookings" :key="b.id">
              <DateTile :iso="b.slot.starts_at" />
              <div class="grow"><div class="cell-main truncate">{{ b.exam.title }}</div><div class="cell-sub">{{ b.reference }} · {{ fmt.range(b.slot.starts_at, b.slot.ends_at) }}</div></div>
              <Badge v-if="b.result" tone="violet">{{ fmt.pct(b.result.percentage) }} · {{ b.result.grade }}</Badge>
              <StatusBadge :status="b.status" />
            </div>
          </div>
        </template>
        <template v-if="detail.exams">
          <div class="upper text-muted mb-2">Assigned exams</div>
          <EmptyState v-if="!detail.exams.length" icon="journal" title="No exams assigned" compact />
          <div class="list card" v-else>
            <RouterLink class="list-item is-link" v-for="e in detail.exams" :key="e.id" :to="'/admin/exams/' + e.id" style="color:inherit">
              <CourseTag :course="e.course" /><div class="grow cell-main truncate">{{ e.title }}</div><PhaseBadge :phase="e.phase" />
            </RouterLink>
          </div>
        </template>
      </template>
      <template #footer v-if="detail">
        <button v-if="detail.status === 'pending'" class="btn btn-success" @click="approve(detail)"><i class="bi bi-check-lg"></i> Approve examiner</button>
        <button v-else-if="detail.status === 'suspended'" class="btn" @click="reactivate(detail)">Reactivate</button>
        <button v-else-if="detail.role !== 'admin'" class="btn btn-danger-soft" @click="suspend(detail)">Suspend account</button>
        <button class="btn" @click="detail = null">Close</button>
      </template>
    </Modal>

    <Modal :open="addOpen" title="Add a person" subtitle="The account is active immediately. Share the password with them securely." @close="addOpen = false">
      <form class="stack" id="add-user" @submit.prevent="create">
        <Field label="Role" group>
          <div class="segmented">
            <button type="button" v-for="(r, key) in ROLES" :key="key" :class="{ 'is-active': form.role === key }" @click="form.role = key"><i :class="'bi bi-' + r.icon"></i> {{ r.label }}</button>
          </div>
        </Field>
        <div class="field-grid">
          <Field label="Full name" :error="errors.full_name" span><input class="input" v-model="form.full_name" /></Field>
          <Field label="Email" :error="errors.email" span><input class="input" type="email" v-model.trim="form.email" /></Field>
          <Field label="Department" :optional="form.role !== 'examiner'" :error="errors.department"><input class="input" v-model="form.department" /></Field>
          <Field label="Phone" optional :error="errors.phone"><input class="input" v-model="form.phone" /></Field>
          <Field label="Temporary password" :error="errors.password" hint="At least 8 characters, including a number." span><input class="input" type="text" v-model="form.password" autocomplete="off" /></Field>
        </div>
      </form>
      <template #footer>
        <button class="btn" @click="addOpen = false">Cancel</button>
        <button class="btn btn-primary" :class="{ 'is-loading': saving }" type="submit" form="add-user">Create account</button>
      </template>
    </Modal>`,
};
