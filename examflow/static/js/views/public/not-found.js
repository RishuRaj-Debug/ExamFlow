import { homeFor, session } from '../../core/store.js';

const html = String.raw;

export default {
  setup() { return { session, homeFor }; },
  template: html`
    <section class="not-found fade-in">
      <div>
        <div class="code gradient-text">404</div>
        <h2 class="mt-2">This page took an unscheduled break</h2>
        <p class="text-muted mt-2">The link may be broken, or the page may have moved.</p>
        <div class="row center mt-4">
          <RouterLink :to="session.isSignedIn ? homeFor(session.role) : '/'" class="btn btn-primary"><i class="bi bi-house"></i> Take me home</RouterLink>
          <RouterLink to="/docs" class="btn">API reference</RouterLink>
        </div>
      </div>
    </section>`,
};
