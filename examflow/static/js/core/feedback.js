// Toast notifications and a promise-based confirmation dialog.
import { reactive } from 'vue';

export const toasts = reactive([]);
let nextId = 1;

const ICONS = { success: 'check-circle-fill', error: 'x-octagon-fill', warning: 'exclamation-triangle-fill', info: 'info-circle-fill' };
const TONES = { success: 'green', error: 'red', warning: 'amber', info: 'blue' };

export function toast(message, kind = 'info', { title = null, timeout = 4200 } = {}) {
  const item = { id: nextId++, message, title, icon: ICONS[kind], tone: TONES[kind] };
  toasts.push(item);
  if (timeout) setTimeout(() => dismissToast(item.id), timeout);
}
toast.success = (message, opts) => toast(message, 'success', opts);
toast.error = (message, opts) => toast(message, 'error', { timeout: 6000, ...opts });
toast.warning = (message, opts) => toast(message, 'warning', opts);
toast.info = (message, opts) => toast(message, 'info', opts);

export function dismissToast(id) {
  const index = toasts.findIndex((t) => t.id === id);
  if (index !== -1) toasts.splice(index, 1);
}

// ---------------------------------------------------------------------------
export const dialog = reactive({
  open: false,
  title: '',
  message: '',
  confirmText: 'Confirm',
  tone: 'red',
  icon: 'exclamation-triangle',
  input: null, // { label, placeholder, value }
  resolve: null,
});

/**
 * Ask the user to confirm something.
 * Resolves to false when cancelled, true when confirmed,
 * or { value } when an input field was requested.
 */
export function confirmAction({ title, message, confirmText = 'Confirm', tone = 'red', icon = 'exclamation-triangle', input = null }) {
  return new Promise((resolve) => {
    Object.assign(dialog, {
      open: true, title, message, confirmText, tone, icon,
      input: input ? { label: input.label, placeholder: input.placeholder || '', value: '' } : null,
      resolve,
    });
  });
}

export function closeDialog(confirmed) {
  const { resolve, input } = dialog;
  dialog.open = false;
  if (resolve) resolve(confirmed ? (input ? { value: input.value.trim() } : true) : false);
  dialog.resolve = null;
}
