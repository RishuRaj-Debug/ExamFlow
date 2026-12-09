import { computed, reactive, ref } from 'vue';
import { api } from '../../core/api.js';
import { toast } from '../../core/feedback.js';
import { firstName } from '../../core/format.js';
import { navigate } from '../../core/router.js';
import { session } from '../../core/store.js';
import AuthAside from './auth-aside.js';

const html = String.raw;

export default {
  components: { AuthAside },
  setup() {
    const form = reactive({ role: 'student', full_name: '', email: '', password: '', confirm: '', department: '', phone: '' });
    const errors = ref({});
    const message = ref('');
    const loading = ref(false);
    const pending = ref(null);

    const strength = computed(() => {
      const p = form.password;
      let score = 0;
      if (p.length >= 8) score++;
      if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
      if (/\d/.test(p)) score++;
      if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) score++;
      const labels = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'];
      const colors = ['var(--red)', 'var(--red)', 'var(--amber)', 'var(--blue)', 'var(--green)'];
      return { score, label: labels[score], color: colors[score] };
    });

    async function submit() {
      errors.value = {};
      message.value = '';
      if (form.password !== form.confirm) {
        errors.value = { confirm: 'Passwords do not match.' };
        return;
      }
      loading.value = true;
      try {
        const { confirm, ...payload } = form;
        const data = await api.post('/auth/register', payload);
        if (data.pending) {
          pending.value = data.message;
        } else {
          session.signIn(data);
          toast.success(`Welcome to ExamFlow, ${firstName(data.user.full_name)}!`);
          navigate('/student');
        }
      } catch (error) {
        errors.value = error.fields;
        message.value = error.message;
      } finally {
        loading.value = false;
      }
    }
    return { form, errors, message, loading, pending, strength, submit };
  },
  template: html`
    <div class="auth">
      <AuthAside headline="Join the smarter way to run exams." lead="Students book sessions in seconds. Examiners spend their time assessing, not scheduling." />
      <main class="auth-main">
        <div class="auth-top"><ThemeToggle /><RouterLink to="/" class="btn btn-ghost btn-sm"><i class="bi bi-arrow-left"></i> Home</RouterLink></div>

        <div class="auth-card fade-in" v-if="pending">
          <div class="empty-icon" style="width:64px;height:64px;font-size:1.8rem"><i class="bi bi-hourglass-split"></i></div>
          <h1 class="mt-3">Application sent</h1>
          <p class="text-muted mt-2">{{ pending }}</p>
          <div class="callout tone-blue mt-4"><i class="bi bi-info-circle"></i><div>We'll send you a notification the moment an administrator approves your account.</div></div>
          <RouterLink to="/login" class="btn btn-primary btn-block btn-lg mt-4">Back to sign in</RouterLink>
        </div>

        <div class="auth-card fade-in" v-else>
          <h1>Create your account</h1>
          <p class="text-muted mt-1">Already registered? <RouterLink to="/login">Sign in</RouterLink></p>

          <div class="callout tone-red mt-4" v-if="message && !Object.keys(errors).length"><i class="bi bi-exclamation-octagon"></i><div>{{ message }}</div></div>

          <form class="stack mt-4" @submit.prevent="submit" novalidate>
            <div class="role-picker">
              <button type="button" class="role-option" :class="{ 'is-active': form.role === 'student' }" @click="form.role = 'student'">
                <i class="bi bi-mortarboard"></i><div><strong>I'm a student</strong><small>Book sessions & see results</small></div>
              </button>
              <button type="button" class="role-option" :class="{ 'is-active': form.role === 'examiner' }" @click="form.role = 'examiner'">
                <i class="bi bi-person-badge"></i><div><strong>I'm an examiner</strong><small>Requires admin approval</small></div>
              </button>
            </div>

            <Field label="Full name" :error="errors.full_name">
              <input class="input" :class="{ 'has-error': errors.full_name }" v-model="form.full_name" autocomplete="name" placeholder="e.g. Priya Raman" />
            </Field>
            <Field label="Email address" :error="errors.email">
              <input class="input" :class="{ 'has-error': errors.email }" type="email" v-model.trim="form.email" autocomplete="email" placeholder="you@example.com" />
            </Field>

            <div class="field-grid" v-if="form.role === 'examiner'">
              <Field label="Department" :error="errors.department">
                <input class="input" :class="{ 'has-error': errors.department }" v-model="form.department" placeholder="Computer Science" />
              </Field>
              <Field label="Contact number" :error="errors.phone">
                <input class="input" :class="{ 'has-error': errors.phone }" v-model="form.phone" placeholder="+91 98765 43210" />
              </Field>
            </div>

            <Field label="Password" :error="errors.password">
              <input class="input" :class="{ 'has-error': errors.password }" type="password" v-model="form.password" autocomplete="new-password" placeholder="At least 8 characters with a number" />
              <div class="strength" v-if="form.password">
                <span v-for="n in 4" :key="n" :style="{ background: n <= strength.score ? strength.color : '' }"></span>
              </div>
              <span class="field-hint" v-if="form.password && !errors.password">Strength: {{ strength.label }}</span>
            </Field>
            <Field label="Confirm password" :error="errors.confirm">
              <input class="input" :class="{ 'has-error': errors.confirm }" type="password" v-model="form.confirm" autocomplete="new-password" placeholder="Type it again" />
            </Field>

            <button class="btn btn-primary btn-lg btn-block" :class="{ 'is-loading': loading }" type="submit">
              {{ form.role === 'examiner' ? 'Apply as examiner' : 'Create student account' }}
            </button>
          </form>
        </div>
      </main>
    </div>`,
};
