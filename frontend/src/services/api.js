const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api';

export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
  } catch {
    throw new Error('Could not connect to the Flask server. Start the backend and try again.');
  }
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    const payload = contentType.includes('application/json') ? await response.json() : {};
    throw new Error(payload.error || `Request failed (${response.status}).`);
  }
  if (!contentType.includes('application/json')) return response;
  return response.json();
}

export const get = (path) => api(path);
export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
export const put = (path, body) => api(path, { method: 'PUT', body: JSON.stringify(body) });
export const del = (path) => api(path, { method: 'DELETE' });
