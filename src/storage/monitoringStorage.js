import { apiRequest } from './apiClient.js';

export async function getMonitoringSummary(filters = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.schoolYear || filters.school_year) params.append('school_year', filters.schoolYear || filters.school_year);
    if (filters.semester) params.append('semester', filters.semester);
    if (filters.teacherUsername || filters.teacher_username) params.append('teacher_username', filters.teacherUsername || filters.teacher_username);

    const json = await apiRequest(`api/monitoring.php?${params.toString()}`);
    if (json && json.success) return json.data;
  } catch (e) {
    console.warn('[monitoringStorage] getMonitoringSummary error:', e);
  }
  return null;
}

export async function triggerAbsenceDetection() {
  try {
    const json = await apiRequest('api/absence-detection.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'detect' })
    });
    if (json && json.success) return json.data;
  } catch (e) {
    console.warn('[monitoringStorage] triggerAbsenceDetection error:', e);
  }
  return { detected: 0, studentNames: [] };
}

export async function getAbsenceReasons(filters = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.studentId || filters.student_id) params.append('student_id', filters.studentId || filters.student_id);
    if (filters.username) params.append('username', filters.username);
    if (filters.date) params.append('date', filters.date);

    const json = await apiRequest(`api/absence-detection.php?${params.toString()}`);
    if (json && json.success && Array.isArray(json.data)) {
      return json.data;
    }
  } catch (e) {
    console.warn('[monitoringStorage] getAbsenceReasons error:', e);
  }
  return [];
}

export async function submitAbsenceReason(payload = {}) {
  try {
    const json = await apiRequest('api/absence-detection.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'explain', ...payload })
    });
    if (json && json.success) return json.data;
    throw new Error(json?.error || 'Failed to submit absence explanation');
  } catch (e) {
    console.warn('[monitoringStorage] submitAbsenceReason error:', e);
    throw e;
  }
}

export async function getReportData(type, filters = {}) {
  try {
    const params = new URLSearchParams();
    params.append('type', type);
    Object.entries(filters).forEach(([k, v]) => {
      if (v != null && v !== '' && v !== 'all') {
        params.append(k, v);
      }
    });
    const json = await apiRequest(`api/reports.php?${params.toString()}`);
    if (json && json.success) return json.data;
  } catch (e) {
    console.warn(`[monitoringStorage] getReportData (${type}) error:`, e);
  }
  return [];
}
