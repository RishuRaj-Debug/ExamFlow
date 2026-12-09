// Create / edit exam dialog (admin only).
import { reactive, ref, watch } from 'vue';
import { api } from '../core/api.js';
import { toast } from '../core/feedback.js';
import { KINDS, localDateTime, toInput } from '../core/format.js';

const html = String.raw;

function blank() {
  return {
    course_id: '', title: '', kind: 'viva', examiner_id: '', duration_minutes: 30, total_marks: 100, pass_percentage: 40,
    slot_opens_at: localDateTime(0, 9), slot_closes_at: localDateTime(7, 18),
    booking_opens_at: localDateTime(8, 9), booking_closes_at: localDateTime(21, 18),
    instructions: '', state: 'draft',
  };
}

export default {
  props: { open: Boolean, exam: Object },
  emits: ['close', 'saved'],
  setup(props, { emit }) {
    const form = reactive(blank());
    const errors = ref({});
    const saving = ref(false);
    const courses = ref([]);
    const examiners = ref([]);

    watch(() => props.open, async (open) => {
      if (!open) return;
      errors.value = {};
      Object.assign(form, blank());
      if (props.exam) {
        const e = props.exam;
        Object.assign(form, {
          course_id: e.course.id, title: e.title, kind: e.kind, examiner_id: e.examiner?.id || '',
          duration_minutes: e.duration_minutes, total_marks: e.total_marks, pass_percentage: e.pass_percentage,
          slot_opens_at: toInput(e.slot_opens_at), slot_closes_at: toInput(e.slot_closes_at),
          booking_opens_at: toInput(e.booking_opens_at), booking_closes_at: toInput(e.booking_closes_at),
          instructions: e.instructions || '', state: e.state,
        });
      }
      const [c, x] = await Promise.all([api.get('/courses'), api.get('/examiners')]);
      courses.value = c.items;
      examiners.value = x.items;
    }, { immediate: true });

    async function save() {
      saving.value = true;
      errors.value = {};
      try {
        const payload = { ...form, examiner_id: form.examiner_id || null };
        const saved = props.exam
          ? await api.patch(`/exams/${props.exam.id}`, payload)
          : await api.post('/exams', payload);
        toast.success(props.exam ? 'Exam updated.' : 'Exam created.');
        emit('saved', saved);
      } catch (error) {
        errors.value = error.fields;
        if (!Object.keys(error.fields).length) toast.error(error.message);
      } finally {
        saving.value = false;
      }
    }
    return { form, errors, saving, courses, examiners, save, KINDS };
  },
  template: html`
    <Modal :open="open" :title="exam ? 'Edit exam' : 'Create an exam'" subtitle="Students only see an exam once it is published." size="lg" @close="$emit('close')">
      <form class="stack-lg" @submit.prevent="save" id="exam-form">
        <div class="field-grid">
          <Field label="Course" :error="errors.course_id">
            <select class="select" v-model="form.course_id" :class="{ 'has-error': errors.course_id }">
              <option value="" disabled>Choose a course</option>
              <option v-for="c in courses" :key="c.id" :value="c.id">{{ c.code }} · {{ c.title }}{{ c.is_active ? '' : ' (inactive)' }}</option>
            </select>
          </Field>
          <Field label="Exam type" :error="errors.kind">
            <select class="select" v-model="form.kind">
              <option v-for="(k, key) in KINDS" :key="key" :value="key">{{ k.label }}</option>
            </select>
          </Field>
          <Field label="Title" :error="errors.title" span>
            <input class="input" v-model="form.title" :class="{ 'has-error': errors.title }" placeholder="e.g. Database Systems — Viva Voce" />
          </Field>
          <Field label="Examiner" :error="errors.examiner_id" hint="Required before publishing.">
            <select class="select" v-model="form.examiner_id" :class="{ 'has-error': errors.examiner_id }">
              <option value="">Not assigned yet</option>
              <option v-for="x in examiners" :key="x.id" :value="x.id">{{ x.full_name }} · {{ x.department }}</option>
            </select>
          </Field>
          <Field label="Visibility" :error="errors.state" group>
            <div class="segmented">
              <button type="button" v-for="s in ['draft', 'published', 'archived']" :key="s" :class="{ 'is-active': form.state === s }" @click="form.state = s" style="text-transform:capitalize">{{ s }}</button>
            </div>
          </Field>
        </div>

        <div>
          <div class="upper text-muted mb-2">Marking</div>
          <div class="field-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            <Field label="Duration (min)" :error="errors.duration_minutes"><input class="input" type="number" min="5" v-model.number="form.duration_minutes" /></Field>
            <Field label="Total marks" :error="errors.total_marks"><input class="input" type="number" min="1" v-model.number="form.total_marks" /></Field>
            <Field label="Pass mark (%)" :error="errors.pass_percentage"><input class="input" type="number" min="0" max="100" v-model.number="form.pass_percentage" /></Field>
          </div>
        </div>

        <div>
          <div class="upper text-muted mb-2">Time windows</div>
          <div class="callout tone-primary mb-3"><i class="bi bi-lightbulb"></i><div>Examiners add sessions during <strong>session setup</strong>. Students book during the <strong>booking window</strong>, which can start later but must stay open until setup closes.</div></div>
          <div class="field-grid">
            <Field label="Session setup opens" :error="errors.slot_opens_at"><input class="input" type="datetime-local" v-model="form.slot_opens_at" /></Field>
            <Field label="Session setup closes" :error="errors.slot_closes_at"><input class="input" type="datetime-local" v-model="form.slot_closes_at" /></Field>
            <Field label="Booking opens" :error="errors.booking_opens_at"><input class="input" type="datetime-local" v-model="form.booking_opens_at" /></Field>
            <Field label="Booking closes" :error="errors.booking_closes_at"><input class="input" type="datetime-local" v-model="form.booking_closes_at" /></Field>
          </div>
        </div>

        <Field label="Instructions for students" optional :error="errors.instructions">
          <textarea class="textarea" v-model="form.instructions" placeholder="What to bring, what will be assessed, where to report…"></textarea>
        </Field>
      </form>
      <template #footer>
        <button class="btn" @click="$emit('close')">Cancel</button>
        <button class="btn btn-primary" :class="{ 'is-loading': saving }" type="submit" form="exam-form">{{ exam ? 'Save changes' : 'Create exam' }}</button>
      </template>
    </Modal>`,
};
