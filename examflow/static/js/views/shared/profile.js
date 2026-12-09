import { reactive, ref } from 'vue';
import { api } from '../../core/api.js';
import { toast } from '../../core/feedback.js';
import { ROLES, fmt } from '../../core/format.js';
import { navigate } from '../../core/router.js';
import { session, setTheme, ui } from '../../core/store.js';

const html = String.raw;

export default {
  setup() {
    const u = session.user;
    const profile = reactive({ full_name: u.full_name, email: u.email, phone: u.phone || '', department: u.department || '', bio: u.bio || '' });
    const pw = reactive({ current_password: '', new_password: '', confirm: '' });
    const errors = ref({});
    const pwErrors = ref({});
    const saving = ref(false);
    const savingPw = ref(false);

    async function saveProfile() {
      saving.value = true;
      errors.value = {};
      try {
        session.setUser(await api.patch('/auth/me', profile));
        toast.success('Profile updated.');
      } catch (e) {
        errors.value = e.fields;
        if (!Object.keys(e.fields).length) toast.error(e.message);
      } finally { saving.value = false; }
    }

    async function changePassword() {
      pwErrors.value = {};
      if (pw.new_password !== pw.confirm) { pwErrors.value = { confirm: 'Passwords do not match.' }; return; }
      savingPw.value = true;
      try {
        await api.post('/auth/me/password', { current_password: pw.current_password, new_password: pw.new_password });
        Object.assign(pw, { current_password: '', new_password: '', confirm: '' });
        toast.success('Password changed.');
      } catch (e) {
        pwErrors.value = e.fields;
        if (!Object.keys(e.fields).length) toast.error(e.message);
      } finally { savingPw.value = false; }
    }

    function signOut() { session.signOut(); navigate('/login'); }

    return { session, profile, pw, errors, pwErrors, saving, savingPw, saveProfile, changePassword, signOut, ui, setTheme, ROLES, fmt };
  },
  template: html`
    <PageHeader title="Profile & security" subtitle="Manage your personal details, password and appearance." />

    <div class="split">
      <div class="stack-lg">
        <div class="card">
          <div class="card-header bordered"><div><div class="card-title">Personal details</div><div class="card-sub">Visible to administrators and your examiners.</div></div></div>
          <form class="card-body field-grid" @submit.prevent="saveProfile">
            <Field label="Full name" :error="errors.full_name"><input class="input" v-model="profile.full_name" /></Field>
            <Field label="Email" :error="errors.email"><input class="input" type="email" v-model.trim="profile.email" /></Field>
            <Field label="Phone" optional :error="errors.phone"><input class="input" v-model="profile.phone" /></Field>
            <Field label="Department" :optional="session.role !== 'examiner'" :error="errors.department"><input class="input" v-model="profile.department" /></Field>
            <Field label="About you" optional :error="errors.bio" span><textarea class="textarea" v-model="profile.bio" placeholder="A short bio"></textarea></Field>
            <div class="span-2 row end"><button class="btn btn-primary" :class="{ 'is-loading': saving }" type="submit">Save changes</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header bordered"><div><div class="card-title">Change password</div><div class="card-sub">Use at least 8 characters with letters and a number.</div></div></div>
          <form class="card-body field-grid" @submit.prevent="changePassword">
            <Field label="Current password" :error="pwErrors.current_password" span><input class="input" type="password" v-model="pw.current_password" autocomplete="current-password" /></Field>
            <Field label="New password" :error="pwErrors.new_password"><input class="input" type="password" v-model="pw.new_password" autocomplete="new-password" /></Field>
            <Field label="Confirm new password" :error="pwErrors.confirm"><input class="input" type="password" v-model="pw.confirm" autocomplete="new-password" /></Field>
            <div class="span-2 row end"><button class="btn btn-primary" :class="{ 'is-loading': savingPw }" type="submit">Update password</button></div>
          </form>
        </div>
      </div>

      <div class="stack-lg">
        <div class="card card-body text-center">
          <Avatar :name="session.user.full_name" :initials="session.user.initials" size="xl" style="margin:0 auto" />
          <h3 class="mt-3">{{ session.user.full_name }}</h3>
          <div class="text-muted text-sm">{{ session.user.email }}</div>
          <div class="row center mt-3"><Badge :tone="ROLES[session.role].tone" :icon="ROLES[session.role].icon" large>{{ ROLES[session.role].label }}</Badge></div>
          <hr />
          <dl class="kv text-sm" style="text-align:left">
            <dt>Member since</dt><dd>{{ fmt.date(session.user.created_at) }}</dd>
            <dt>Last sign-in</dt><dd>{{ session.user.last_login_at ? fmt.relative(session.user.last_login_at) : '—' }}</dd>
          </dl>
        </div>

        <div class="card card-body">
          <div class="card-title mb-3">Appearance</div>
          <div class="grid grid-2" style="gap:10px">
            <button class="role-option" :class="{ 'is-active': ui.theme === 'light' }" @click="setTheme('light')"><i class="bi bi-sun"></i><div><strong>Light</strong><small>Bright & clean</small></div></button>
            <button class="role-option" :class="{ 'is-active': ui.theme === 'dark' }" @click="setTheme('dark')"><i class="bi bi-moon-stars"></i><div><strong>Dark</strong><small>Easy on the eyes</small></div></button>
          </div>
        </div>

        <div class="card card-body">
          <div class="card-title">Session</div>
          <p class="text-muted text-sm mt-1 mb-3">You're signed in with a token that expires automatically.</p>
          <button class="btn btn-danger-soft btn-block" @click="signOut"><i class="bi bi-box-arrow-right"></i> Sign out</button>
        </div>
      </div>
    </div>`,
};
