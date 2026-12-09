// Shared branded panel for the sign-in and register screens.
const html = String.raw;

export default {
  props: { headline: String, lead: String },
  template: html`
    <aside class="auth-aside">
      <div class="grid-deco"></div>
      <RouterLink to="/" class="brand"><img src="/static/img/logo.svg" alt="" /><span class="brand-name">Exam<span>Flow</span></span></RouterLink>
      <h2>{{ headline }}</h2>
      <p class="lead">{{ lead }}</p>
      <ul class="auth-points">
        <li><i class="bi bi-calendar-check"></i> Book and reschedule exam sessions in seconds</li>
        <li><i class="bi bi-ui-checks-grid"></i> Transparent, rubric-based grading</li>
        <li><i class="bi bi-graph-up-arrow"></i> Track your results and progress over time</li>
      </ul>
    </aside>`,
};
