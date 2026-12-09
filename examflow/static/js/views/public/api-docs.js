// Live API reference generated from GET /api/v1/ (the server describes its own routes).
import { computed, onMounted, ref } from 'vue';
import { api, reportError } from '../../core/api.js';

const html = String.raw;
const ACCESS_TONES = { public: 'neutral', any: 'primary', admin: 'violet', examiner: 'blue', student: 'green' };

export default {
  setup() {
    const index = ref(null);
    const q = ref('');
    const origin = window.location.origin;

    onMounted(async () => {
      try { index.value = await api.get('/'); } catch (e) { reportError(e); }
    });

    const sections = computed(() => {
      if (!index.value) return [];
      const needle = q.value.trim().toLowerCase();
      return index.value.sections
        .map((s) => ({ ...s, endpoints: s.endpoints.filter((e) => !needle || `${e.method} ${e.path} ${e.summary}`.toLowerCase().includes(needle)) }))
        .filter((s) => s.endpoints.length);
    });
    const jump = (name) => document.getElementById('api-' + name)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const accessLabel = (a) => (a === 'any' ? 'signed in' : a);

    const curlLogin = `curl -X POST ${origin}/api/v1/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"email": "you@example.com", "password": "••••••••"}'`;
    const curlCall = `curl ${origin}/api/v1/exams \\
  -H "Authorization: Bearer <token>"`;
    const errorShape = `{
  "error": {
    "message": "Please fix the highlighted fields.",
    "code": "validation_failed",
    "fields": { "email": "Enter a valid email address." }
  }
}`;

    return { index, q, sections, jump, accessLabel, curlLogin, curlCall, errorShape, ACCESS_TONES };
  },
  template: html`
    <section class="lp-container" style="padding-top:48px;padding-bottom:80px">
      <div class="section-head" style="text-align:left;margin:0 0 32px;max-width:760px">
        <div class="section-kicker"><i class="bi bi-braces"></i> REST API · v1</div>
        <h1 style="font-size:clamp(2rem,4vw,2.8rem);letter-spacing:-0.04em">API reference</h1>
        <p class="text-2 mt-2" style="font-size:1.05rem">
          The ExamFlow web app is a client of this JSON API. Everything you can do in the interface
          (booking sessions, grading, publishing results) you can also do with plain HTTP requests.
          This page is generated live from the server's route table.
        </p>
        <div class="row-sm wrap mt-3" v-if="index">
          <Badge tone="primary" large icon="signpost-split">{{ index.endpoint_count }} endpoints</Badge>
          <Badge tone="neutral" large icon="link-45deg"><span class="mono">{{ index.base_url }}</span></Badge>
          <Badge tone="green" large icon="shield-lock">JWT bearer auth</Badge>
        </div>
      </div>

      <div class="grid grid-3 mb-5">
        <div class="card card-body">
          <div class="card-title mb-2"><span class="text-primary">1.</span> Get a token</div>
          <p class="text-sm text-muted">Sign in with your email and password. The response contains a <code>token</code>.</p>
          <pre class="code-block wrap mt-3">{{ curlLogin }}</pre>
        </div>
        <div class="card card-body">
          <div class="card-title mb-2"><span class="text-primary">2.</span> Call the API</div>
          <p class="text-sm text-muted">Send the token in the <code>Authorization</code> header on every request.</p>
          <pre class="code-block wrap mt-3">{{ curlCall }}</pre>
        </div>
        <div class="card card-body">
          <div class="card-title mb-2"><span class="text-primary">3.</span> Handle errors</div>
          <p class="text-sm text-muted">Errors always share one shape, with per-field messages for validation problems.</p>
          <pre class="code-block wrap mt-3">{{ errorShape }}</pre>
        </div>
      </div>

      <div v-if="!index" class="page-loading"><div class="spinner"></div></div>
      <div class="api-layout" v-else>
        <nav class="api-toc">
          <div class="nav-group-label" style="padding:0 12px 6px">Sections</div>
          <button v-for="s in sections" :key="s.name" @click="jump(s.name)">{{ s.name }} <span class="text-faint">{{ s.endpoints.length }}</span></button>
        </nav>
        <div class="stack-lg">
          <SearchBox v-model="q" placeholder="Filter endpoints, e.g. bookings or POST" :delay="0" />
          <EmptyState v-if="!sections.length" icon="search" title="No endpoints match" />
          <div v-for="s in sections" :key="s.name" :id="'api-' + s.name" class="card" style="scroll-margin-top:90px">
            <div class="card-header bordered"><div class="card-title" style="text-transform:capitalize">{{ s.name }}</div><span class="text-sm text-muted">{{ s.endpoints.length }}</span></div>
            <div>
              <div class="endpoint" v-for="e in s.endpoints" :key="e.method + e.path">
                <span class="method" :class="e.method">{{ e.method }}</span>
                <div style="min-width:0">
                  <div class="path">{{ e.path }}</div>
                  <div class="text-sm text-muted">{{ e.summary }}</div>
                  <div class="text-xs text-faint mt-1" v-if="e.details" style="white-space:pre-line">{{ e.details }}</div>
                </div>
                <div class="row-sm wrap" style="justify-content:flex-end">
                  <Badge v-for="a in e.access" :key="a" :tone="ACCESS_TONES[a] || 'neutral'">{{ accessLabel(a) }}</Badge>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>`,
};
