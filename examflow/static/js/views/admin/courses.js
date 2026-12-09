import { computed, onMounted, reactive, ref } from 'vue';
import { api, reportError } from '../../core/api.js';
import { confirmAction, toast } from '../../core/feedback.js';
import { fmt } from '../../core/format.js';

const html = String.raw;
const ACCENTS = ['#6366f1', '#0ea5e9', '#14b8a6', '#10b981', '#f59e0b', '#f97316', '#ec4899', '#8b5cf6', '#ef4444', '#94a3b8'];

export default {
  setup() {
    const courses = ref([]);
    const loading = ref(true);
    const q = ref('');
    const showInactive = ref(true);
    const modal = ref(false);
    const editing = ref(null);
    const saving = ref(false);
    const errors = ref({});
    const form = reactive({ code: '', title: '', summary: '', credits: 4, accent: ACCENTS[0], is_active: true });

    async function load() {
      try { courses.value = (await api.get('/courses')).items; } catch (e) { reportError(e); } finally { loading.value = false; }
    }

    const visible = computed(() => courses.value.filter((c) => {
      const text = (c.code + ' ' + c.title).toLowerCase();
      return (showInactive.value || c.is_active) && text.includes(q.value.toLowerCase());
    }));

    function open(course = null) {
      editing.value = course;
      errors.value = {};
      Object.assign(form, course
        ? { code: course.code, title: course.title, summary: course.summary || '', credits: course.credits || '', accent: course.accent, is_active: course.is_active }
        : { code: '', title: '', summary: '', credits: 4, accent: ACCENTS[courses.value.length % ACCENTS.length], is_active: true });
      modal.value = true;
    }

    async function save() {
      saving.value = true;
      errors.value = {};
      try {
        if (editing.value) await api.patch(`/courses/${editing.value.id}`, form);
        else await api.post('/courses', form);
        toast.success(editing.value ? 'Course updated.' : 'Course added.');
        modal.value = false;
        load();
      } catch (e) {
        errors.value = e.fields;
        if (!Object.keys(e.fields).length) toast.error(e.message);
      } finally { saving.value = false; }
    }

    async function toggle(course) {
      try {
        await api.patch(`/courses/${course.id}`, { is_active: !course.is_active });
        course.is_active = !course.is_active;
        toast.info(`${course.code} is now ${course.is_active ? 'active' : 'inactive'}.`);
      } catch (e) { reportError(e); }
    }

    async function remove(course) {
      const ok = await confirmAction({ title: `Delete ${course.code}?`, message: 'This permanently removes the course. Courses with exams can only be made inactive.', confirmText: 'Delete course' });
      if (!ok) return;
      try { await api.del(`/courses/${course.id}`); toast.success('Course deleted.'); load(); } catch (e) { reportError(e); }
    }

    onMounted(load);
    return { courses, loading, q, showInactive, visible, modal, editing, saving, errors, form, ACCENTS, open, save, toggle, remove, fmt };
  },
  template: html`
    <PageHeader title="Courses" subtitle="The catalogue every exam belongs to.">
      <template #actions><button class="btn btn-primary" @click="open()"><i class="bi bi-plus-lg"></i> Add course</button></template>
    </PageHeader>

    <div class="toolbar mb-4">
      <SearchBox v-model="q" placeholder="Search courses…" :delay="0" />
      <label class="switch"><input type="checkbox" v-model="showInactive" /> Show inactive</label>
      <span class="text-muted text-sm" style="margin-left:auto">{{ visible.length }} of {{ courses.length }} courses</span>
    </div>

    <SkeletonCards v-if="loading" :count="6" :height="190" />
    <EmptyState v-else-if="!visible.length" icon="collection" title="No courses found" text="Add your first course to start creating exams.">
      <button class="btn btn-primary" @click="open()">Add course</button>
    </EmptyState>
    <div class="grid grid-auto" v-else>
      <div class="card exam-card fade-in" v-for="c in visible" :key="c.id" :style="{ '--accent': c.accent, opacity: c.is_active ? 1 : 0.7 }">
        <div class="stripe"></div>
        <div class="body">
          <div class="row between">
            <CourseTag :course="c" />
            <Badge :tone="c.is_active ? 'green' : 'neutral'" dot>{{ c.is_active ? 'Active' : 'Inactive' }}</Badge>
          </div>
          <h3>{{ c.title }}</h3>
          <p class="text-muted text-sm" style="flex:1">{{ c.summary || 'No description yet.' }}</p>
          <div class="exam-meta">
            <span><i class="bi bi-journal-text"></i> {{ fmt.plural(c.exam_count, 'exam') }}</span>
            <span v-if="c.credits"><i class="bi bi-award"></i> {{ c.credits }} credits</span>
          </div>
        </div>
        <div class="foot">
          <label class="switch text-sm"><input type="checkbox" :checked="c.is_active" @change="toggle(c)" /> Active</label>
          <div class="row-sm">
            <button class="icon-btn sm" title="Edit" @click="open(c)"><i class="bi bi-pencil"></i></button>
            <button class="icon-btn sm" title="Delete" @click="remove(c)"><i class="bi bi-trash3"></i></button>
          </div>
        </div>
      </div>
    </div>

    <Modal :open="modal" :title="editing ? 'Edit course' : 'Add a course'" @close="modal = false">
      <form class="stack" id="course-form" @submit.prevent="save">
        <div class="field-grid">
          <Field label="Course code" :error="errors.code"><input class="input" v-model="form.code" placeholder="CS201" style="text-transform:uppercase" /></Field>
          <Field label="Credits" optional :error="errors.credits"><input class="input" type="number" min="1" max="20" v-model.number="form.credits" /></Field>
          <Field label="Title" :error="errors.title" span><input class="input" v-model="form.title" placeholder="Database Systems" /></Field>
          <Field label="Summary" optional :error="errors.summary" span><textarea class="textarea" v-model="form.summary" placeholder="What the course covers"></textarea></Field>
        </div>
        <Field label="Accent colour" :error="errors.accent" group>
          <div class="swatches">
            <button type="button" v-for="a in ACCENTS" :key="a" class="swatch" :class="{ 'is-active': form.accent === a }" :style="{ background: a }" @click="form.accent = a" :aria-label="a"></button>
          </div>
        </Field>
        <label class="switch"><input type="checkbox" v-model="form.is_active" /> Active – visible to students</label>
      </form>
      <template #footer>
        <button class="btn" @click="modal = false">Cancel</button>
        <button class="btn btn-primary" :class="{ 'is-loading': saving }" type="submit" form="course-form">{{ editing ? 'Save changes' : 'Add course' }}</button>
      </template>
    </Modal>`,
};
