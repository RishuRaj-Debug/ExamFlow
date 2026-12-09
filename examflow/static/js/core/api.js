// Thin fetch wrapper for the ExamFlow REST API (/api/v1).
// Adds the bearer token, parses JSON and turns error bodies into ApiError.
import { session } from './store.js';
import { navigate } from './router.js';
import { toast } from './feedback.js';

const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(message, { status = 0, code = null, fields = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields || {};
  }
}

function queryString(params) {
  if (!params) return '';
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries).toString() : '';
}

async function request(method, path, { body, params, raw = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;

  let response;
  try {
    response = await fetch(BASE + path + queryString(params), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Is it still running?');
  }

  if (response.ok && raw) return response;

  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    const err = data?.error || {};
    if (response.status === 401 && session.token && !path.startsWith('/auth/login')) {
      session.signOut();
      toast.warning(err.message || 'Please sign in again.');
      navigate('/login?next=' + encodeURIComponent(location.pathname + location.search));
    }
    throw new ApiError(err.message || `Request failed (${response.status})`, {
      status: response.status, code: err.code, fields: err.fields,
    });
  }
  return data;
}

export const api = {
  get: (path, params) => request('GET', path, { params }),
  post: (path, body = {}) => request('POST', path, { body }),
  put: (path, body = {}) => request('PUT', path, { body }),
  patch: (path, body = {}) => request('PATCH', path, { body }),
  del: (path) => request('DELETE', path),

  /** Fetch a protected file (CSV, .ics) and hand it to the browser as a download. */
  async download(path, fallbackName) {
    const response = await request('GET', path, { raw: true });
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: match?.[1] || fallbackName });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

/** Show a toast for an error and return its field messages (for forms). */
export function reportError(error, fallback = 'Something went wrong.') {
  toast.error(error?.message || fallback);
  return error?.fields || {};
}
