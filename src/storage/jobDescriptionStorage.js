import { apiRequest } from './apiClient.js';

export async function getJobDescription({ studentId = null, username = null } = {}) {
  try {
    const params = new URLSearchParams();
    if (studentId) params.append('student_id', studentId);
    if (username) params.append('username', username);

    const json = await apiRequest(`api/job-description.php?${params.toString()}`);
    if (json && json.success) return json.data;
  } catch (e) {
    console.warn('[jobDescriptionStorage] getJobDescription error:', e);
  }
  return null;
}

export async function saveJobDescription(payload = {}) {
  try {
    const json = await apiRequest('api/job-description.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success) return json.data;
    throw new Error(json?.error || 'Failed to save job description');
  } catch (e) {
    console.warn('[jobDescriptionStorage] saveJobDescription error:', e);
    throw e;
  }
}
