import { apiRequest } from './apiClient.js';

export async function getReflection({ studentId = null, username = null, schoolYear = '', semester = '' } = {}) {
  try {
    const params = new URLSearchParams();
    if (studentId) params.append('student_id', studentId);
    if (username)  params.append('username', username);
    if (schoolYear) params.append('school_year', schoolYear);
    if (semester)   params.append('semester', semester);

    const json = await apiRequest(`api/reflection.php?${params.toString()}`);
    if (json && json.success) return json.data || null;
  } catch (e) {
    console.warn('[Reflection] getReflection error:', e);
  }
  return null;
}

export async function saveReflection({ studentId, username, reflectionText, schoolYear = '2026-2027', semester = '1st Semester' } = {}) {
  if (!reflectionText || !reflectionText.trim()) {
    throw new Error('Reflection text is required.');
  }
  try {
    const json = await apiRequest('api/reflection.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, username, reflectionText, schoolYear, semester })
    });
    if (json && json.success) return json.data || { reflectionText };
  } catch (e) {
    console.warn('[Reflection] saveReflection error:', e);
    throw e;
  }
  return null;
}
