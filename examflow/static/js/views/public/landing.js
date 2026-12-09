import { ref } from 'vue';
import { api } from '../../core/api.js';
import { toast } from '../../core/feedback.js';
import { navigate } from '../../core/router.js';
import { homeFor, session, ui } from '../../core/store.js';

const html = String.raw;

const FEATURES = [
  { icon: 'calendar2-week', tone: 'primary', title: 'Smart session planning', text: 'Examiners generate a whole day of back-to-back sessions in one step. Overlaps are detected automatically.' },
  { icon: 'ticket-perforated', tone: 'green', title: 'Self-service booking', text: 'Students pick a session that suits them, reschedule within the window and add it to their calendar.' },
  { icon: 'ui-checks-grid', tone: 'amber', title: 'Rubric-based grading', text: 'Weighted criteria with sliders compute the final score for you. No spreadsheets, no arithmetic slips.' },
  { icon: 'bar-chart-line', tone: 'blue', title: 'Live analytics', text: 'Score distributions, pass rates and per-criterion averages update as soon as grades are saved.' },
  { icon: 'bell', tone: 'pink', title: 'Notifications built in', text: 'Confirmations, reschedules, approvals and published results land in everyone’s inbox instantly.' },
  { icon: 'shield-lock', tone: 'violet', title: 'Role-based access', text: 'JWT-secured API with separate admin, examiner and student permissions enforced on every endpoint.' },
];

const STEPS = [
  { title: 'Set up the exam', text: 'Admins create the course, exam, rubric and the two time windows, then assign an examiner.', who: 'Admin' },
  { title: 'Publish sessions', text: 'During the setup window the examiner adds sessions with capacity and location.', who: 'Examiner' },
  { title: 'Book a seat', text: 'When booking opens, students reserve a session, and can move or cancel it until it closes.', who: 'Student' },
  { title: 'Grade & release', text: 'Examiners score each criterion, then publish results individually or in bulk.', who: 'Examiner' },
];

const ROLES = [
  { key: 'student', title: 'Students', text: 'Everything you need on exam day.', points: ['Browse exams open for booking', 'Pick, move or cancel your session', 'Countdown to your next exam', 'Results with rubric breakdown & class average', 'Download sessions to your calendar'] },
  { key: 'examiner', title: 'Examiners', text: 'Less admin, more assessing.', featured: true, points: ['Generate sessions in bulk', 'See rosters for every session', 'Grade with weighted rubric sliders', 'Mark attendance & publish in bulk', 'Export result sheets as CSV'] },
  { key: 'admin', title: 'Administrators', text: 'Full control of the exam calendar.', points: ['Courses, exams & rubrics', 'Approve examiner applications', 'Seat utilisation & booking trends', 'Move or cancel any booking', 'Complete audit trail'] },
];

const FAQS = [
  { q: 'Is ExamFlow a real REST API or just a website?', a: 'Both. The Flask back-end exposes a versioned JSON API under /api/v1 secured with JWT bearer tokens. This interface is a separate Vue single-page app that talks to it, and the API reference page lists every endpoint automatically.' },
  { q: 'Can I try it without creating an account?', a: 'Yes. On the sign-in page, use the demo buttons to explore as an administrator, an examiner or a student. The demo data is generated relative to today, so there is always an exam open for booking.' },
  { q: 'How are final scores calculated?', a: 'Each rubric criterion has a maximum score and a weight. The final mark is the weighted average of every criterion’s percentage, scaled to the exam’s total marks. Without a rubric, examiners enter the total directly.' },
  { q: 'What stops a session from being overbooked?', a: 'Seat counts are computed from live bookings rather than stored, and the API checks capacity, booking windows and duplicate bookings on every request.' },
  { q: 'Can examiners register themselves?', a: 'Yes. Examiner sign-ups go into an approval queue. An administrator reviews the application and the examiner is notified as soon as it is approved.' },
];

export default {
  setup() {
    const openFaq = ref(0);
    const busy = ref('');

    async function tryDemo(role) {
      busy.value = role;
      try {
        session.signIn(await api.post('/auth/demo', { role }));
        toast.success(`Signed in to the ${role} demo.`);
        navigate(homeFor(role));
      } catch (error) {
        toast.error(error.message);
      } finally {
        busy.value = '';
      }
    }
    const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

    return { FEATURES, STEPS, ROLES, FAQS, openFaq, busy, tryDemo, scrollTo, ui, session, homeFor };
  },
  template: html`
    <section class="hero">
      <div class="lp-container hero-grid">
        <div class="fade-in">
          <span class="eyebrow"><b>NEW</b> Rubric analytics & bulk publishing</span>
          <h1 class="hero-title">Exams, scheduled<br><span class="gradient-text">without the chaos.</span></h1>
          <p class="hero-sub">ExamFlow runs the exam calendar for vivas, practicals and project demos: examiners publish sessions, students book a seat, and results come back graded against a clear rubric.</p>
          <div class="hero-cta">
            <RouterLink v-if="session.isSignedIn" :to="homeFor(session.role)" class="btn btn-primary btn-lg">Open your dashboard <i class="bi bi-arrow-right"></i></RouterLink>
            <template v-else>
              <RouterLink to="/register" class="btn btn-primary btn-lg">Create free account <i class="bi bi-arrow-right"></i></RouterLink>
              <button class="btn btn-lg" @click="scrollTo('roles')"><i class="bi bi-play-circle"></i> Try the live demo</button>
            </template>
          </div>
          <div class="hero-note">
            <span><i class="bi bi-check-circle-fill"></i> No setup needed</span>
            <span><i class="bi bi-check-circle-fill"></i> Three roles</span>
            <span><i class="bi bi-check-circle-fill"></i> Open REST API</span>
          </div>
        </div>

        <div class="hero-visual fade-in" style="animation-delay:.1s">
          <div class="mock-window">
            <div class="mock-bar"><span></span><span></span><span></span><em>examflow.app/examiner</em></div>
            <div class="mock-body">
              <div class="mock-card">
                <div class="mock-title">Today's sessions</div>
                <div class="mock-slot" v-for="s in [
                  { t: '09:30', n: 'Database Viva', c: 'Room 204', b: 5, cap: 6 },
                  { t: '11:00', n: 'Web Practical', c: 'Lab 3', b: 8, cap: 8 },
                  { t: '14:00', n: 'ML Project Demo', c: 'Innovation Lab', b: 3, cap: 6 }]" :key="s.t">
                  <span class="time">{{ s.t }}</span>
                  <div class="info">
                    <b>{{ s.n }}</b>
                    <CapacityBar :taken="s.b" :capacity="s.cap" :show-text="false" />
                  </div>
                  <Badge :tone="s.b >= s.cap ? 'red' : 'green'">{{ s.b }}/{{ s.cap }}</Badge>
                </div>
              </div>
              <div class="stack-sm">
                <div class="mock-card row">
                  <ScoreRing :value="86" :size="58" :stroke="6" color="var(--mint-500)" />
                  <div><div class="mock-title" style="margin:0">Class average</div><b>86% · A</b></div>
                </div>
                <div class="mock-card">
                  <div class="mock-title">Bookings this week</div>
                  <BarChart :data="[{label:'M',value:4},{label:'T',value:7},{label:'W',value:5},{label:'T',value:9},{label:'F',value:6}]" :height="120" :show-values="false" />
                </div>
              </div>
            </div>
          </div>
          <div class="mock-floating one tone-green"><i class="bi bi-check2"></i><div><b>Booking confirmed</b><small>Ref EF-7KQ2MP · Thu 10:00</small></div></div>
          <div class="mock-floating two tone-violet"><i class="bi bi-megaphone"></i><div><b>Results published</b><small>24 students notified</small></div></div>
        </div>
      </div>

      <div class="lp-container">
        <div class="stats-strip fade-in" v-if="ui.meta">
          <div><strong>{{ ui.meta.stats.exams }}</strong><span>Published exams</span></div>
          <div><strong>{{ ui.meta.stats.sessions }}</strong><span>Sessions scheduled</span></div>
          <div><strong>{{ ui.meta.stats.students }}</strong><span>Active students</span></div>
          <div><strong>{{ ui.meta.stats.results }}</strong><span>Results released</span></div>
        </div>
      </div>
    </section>

    <section class="lp-section" id="features">
      <div class="lp-container">
        <div class="section-head">
          <div class="section-kicker">Features</div>
          <h2>Everything exam day needs, in one place</h2>
          <p>Replace the spreadsheets, email threads and paper sign-up sheets with one clear workflow.</p>
        </div>
        <div class="feature-grid">
          <div class="feature" v-for="f in FEATURES" :key="f.title">
            <div class="stat-icon" :class="'tone-' + f.tone"><i :class="'bi bi-' + f.icon"></i></div>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lp-section" id="how">
      <div class="lp-container">
        <div class="section-head">
          <div class="section-kicker">How it works</div>
          <h2>From exam set-up to published results</h2>
          <p>Each exam moves through clear phases driven by two time windows, so everyone knows what happens next.</p>
        </div>
        <div class="steps">
          <div class="step" v-for="s in STEPS" :key="s.title">
            <h4>{{ s.title }}</h4>
            <p>{{ s.text }}</p>
            <div class="who"><Badge :tone="s.who === 'Admin' ? 'violet' : s.who === 'Student' ? 'green' : 'blue'">{{ s.who }}</Badge></div>
          </div>
        </div>
      </div>
    </section>

    <section class="lp-section" id="roles">
      <div class="lp-container">
        <div class="section-head">
          <div class="section-kicker">Built for every role</div>
          <h2>Jump in with a demo account</h2>
          <p>Each role sees its own workspace. Pick one below to sign in instantly with realistic sample data.</p>
        </div>
        <div class="roles-grid">
          <div class="role-card" v-for="r in ROLES" :key="r.key" :class="{ featured: r.featured }">
            <div>
              <h3>{{ r.title }}</h3>
              <p class="text-muted mt-1">{{ r.text }}</p>
            </div>
            <ul><li v-for="p in r.points" :key="p"><i class="bi bi-check-circle-fill"></i>{{ p }}</li></ul>
            <button v-if="ui.meta?.demo_mode" class="btn btn-block" :class="[r.featured ? 'btn-dark' : 'btn-primary', { 'is-loading': busy === r.key }]"
                    style="margin-top:6px" @click="tryDemo(r.key)">
              Try as {{ r.title.slice(0, -1).toLowerCase() }} <i class="bi bi-arrow-right"></i>
            </button>
            <RouterLink v-else to="/register" class="btn btn-primary btn-block">Get started</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <section class="lp-section">
      <div class="lp-container">
        <div class="api-band">
          <div>
            <div class="section-kicker">API-first</div>
            <h2 style="font-size:2rem;font-weight:800;letter-spacing:-.04em;margin-top:10px">A documented REST API underneath</h2>
            <ul>
              <li><i class="bi bi-braces"></i> JSON over HTTP, versioned under <code>/api/v1</code></li>
              <li><i class="bi bi-key"></i> Stateless JWT bearer authentication</li>
              <li><i class="bi bi-exclamation-diamond"></i> Consistent error format with per-field messages</li>
              <li><i class="bi bi-filetype-csv"></i> CSV result exports and .ics calendar invites</li>
            </ul>
            <RouterLink to="/docs" class="btn btn-primary">Browse the API reference <i class="bi bi-arrow-right"></i></RouterLink>
          </div>
          <pre class="code-block"><span class="c"># 1. Sign in</span>
<span class="k">POST</span> /api/v1/auth/login
{ <span class="s">"email"</span>: <span class="s">"you@example.com"</span>, <span class="s">"password"</span>: <span class="s">"••••••••"</span> }

<span class="c"># 2. Book a session with the token you got back</span>
<span class="k">POST</span> /api/v1/bookings
Authorization: Bearer &lt;token&gt;
{ <span class="s">"slot_id"</span>: <span class="n">12</span> }

<span class="c"># 201 Created</span>
{ <span class="s">"reference"</span>: <span class="s">"EF-7KQ2MP"</span>, <span class="s">"status"</span>: <span class="s">"confirmed"</span>, ... }</pre>
        </div>
      </div>
    </section>

    <section class="lp-section" id="faq">
      <div class="lp-container">
        <div class="section-head">
          <div class="section-kicker">FAQ</div>
          <h2>Questions, answered</h2>
        </div>
        <div class="faq">
          <div class="faq-item" v-for="(f, i) in FAQS" :key="f.q" :class="{ open: openFaq === i }">
            <button class="faq-q" @click="openFaq = openFaq === i ? -1 : i">{{ f.q }} <i class="bi bi-plus-lg"></i></button>
            <div class="faq-a" v-if="openFaq === i">{{ f.a }}</div>
          </div>
        </div>

        <div class="cta-band">
          <h2>Run your next exam season on ExamFlow</h2>
          <p>Set up a course in minutes and give every student a clear, fair way to book their session.</p>
          <RouterLink :to="session.isSignedIn ? homeFor(session.role) : '/register'" class="btn btn-lg">
            {{ session.isSignedIn ? 'Go to dashboard' : 'Create your account' }} <i class="bi bi-arrow-right"></i>
          </RouterLink>
        </div>
      </div>
    </section>`,
};
