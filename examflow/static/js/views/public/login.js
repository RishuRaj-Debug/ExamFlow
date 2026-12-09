import { reactive, ref } from 'vue';
import { api } from '../../core/api.js';
import { toast } from '../../core/feedback.js';
import { firstName } from '../../core/format.js';
import { navigate, route } from '../../core/router.js';
import { homeFor, session, ui } from '../../core/store.js';
import AuthAside from './auth-aside.js';

const html = String.raw;

export default {
  components: { AuthAside },
  setup() {
    const form = reactive({ email: '', password: '' });
    const errors = ref({});
    const message = ref('');
    const loading = ref(false);
    const demoBusy = ref('');
    const showPassword = ref(false);

    function finish(data) {
      session.signIn(data);
      toast.success(`Welcome back, ${firstName(data.user.full_name)}!`);
      const next = route.query.next;
      navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : homeFor(data.user.role));
    }

    async function submit() {
      loading.value = true;
      errors.value = {};
      message.value = '';
      try {
        finish(await api.post('/auth/login', form));
      } catch (error) {
        errors.value = error.fields;
        message.value = error.message;
      } finally {
        loading.value = false;
      }
    }

    async function demo(role) {
      demoBusy.value = role;
      try {
        finish(await api.post('/auth/demo', { role }));
      } catch (error) {
        message.value = error.message;
      } finally {
        demoBusy.value = '';
      }
    }

    return { form, errors, message, loading, demoBusy, showPassword, submit, demo, ui };
  },
  template: html`
    <div class="auth">
      <AuthAside headline="Welcome back to calmer exam seasons." lead="Sign in to manage sessions, book your slot or publish results." />
      <main class="auth-main">
        <div class="auth-top"><ThemeToggle /><RouterLink to="/" class="btn btn-ghost btn-sm"><i class="bi bi-arrow-left"></i> Home</RouterLink></div>
        <div class="auth-card fade-in">
          <h1>Sign in</h1>
          <p class="text-muted mt-1">New here? <RouterLink to="/register">Create an account</RouterLink></p>

          <div class="callout tone-red mt-4" v-if="message"><i class="bi bi-exclamation-octagon"></i><div>{{ message }}</div></div>

          <form class="stack mt-4" @submit.prevent="submit" novalidate>
            <Field label="Email address" :error="errors.email">
              <div class="input-wrap"><i class="bi bi-envelope"></i>
                <input class="input" :class="{ 'has-error': errors.email }" type="email" v-model.trim="form.email" autocomplete="email" placeholder="you@example.com" required />
              </div>
            </Field>
            <Field label="Password" :error="errors.password">
              <div class="input-wrap"><i class="bi bi-lock"></i>
                <input class="input" :class="{ 'has-error': errors.password }" :type="showPassword ? 'text' : 'password'" v-model="form.password" autocomplete="current-password" placeholder="Your password" required />
                <button type="button" class="icon-btn sm input-action" @click="showPassword = !showPassword" :aria-label="showPassword ? 'Hide password' : 'Show password'">
                  <i :class="showPassword ? 'bi bi-eye-slash' : 'bi bi-eye'"></i>
                </button>
              </div>
            </Field>
            <button class="btn btn-primary btn-lg btn-block" :class="{ 'is-loading': loading }" type="submit">Sign in</button>
          </form>

          <template v-if="ui.meta?.demo_mode">
            <div class="divider">or explore the demo</div>
            <div class="demo-grid">
              <button class="demo-btn" :class="{ 'is-loading': demoBusy === 'admin' }" @click="demo('admin')">
                <i class="bi bi-shield-lock tone-violet"></i><span>Admin</span><small>Run the platform</small>
              </button>
              <button class="demo-btn" @click="demo('examiner')">
                <i class="bi bi-person-badge tone-blue"></i><span>Examiner</span><small>Sessions & grading</small>
              </button>
              <button class="demo-btn" @click="demo('student')">
                <i class="bi bi-mortarboard tone-green"></i><span>Student</span><small>Book & track</small>
              </button>
            </div>
          </template>
        </div>
      </main>
    </div>`,
};
