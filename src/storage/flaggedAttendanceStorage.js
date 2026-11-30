

import { apiRequest } from './apiClient.js';

let flaggedAttendanceCache = [];
let cacheLoaded = false;

export async function refreshFlaggedAttendance() {
  const json = await apiRequest('api/flagged_attendance.php');
  if (json && json.success && Array.isArray(json.data)) {
    flaggedAttendanceCache = json.data;
    cacheLoaded = true;
    return flaggedAttendanceCache;
  }
  return flaggedAttendanceCache;
}

export function getFlaggedAttendanceCache() {
  return Array.isArray(flaggedAttendanceCache) ? flaggedAttendanceCache : [];
}

export function getFlaggedAttendanceForStudentCached(studentName = '') {
  const cleanName = String(studentName || '').trim().toLowerCase();
  if (!cleanName) return [];
  return (Array.isArray(flaggedAttendanceCache) ? flaggedAttendanceCache : []).filter((item) => {
    const name = String(item.studentName || item.username || '').toLowerCase().trim();
    return name.includes(cleanName) || cleanName.includes(name);
  });
}

export async function getFlaggedAttendanceNotifications() {
  try {
    const json = await apiRequest('api/flagged_attendance.php');
    if (json && json.success && Array.isArray(json.data)) {
      flaggedAttendanceCache = json.data;
      cacheLoaded = true;
      return flaggedAttendanceCache;
    }
  } catch (e) {
    console.warn('[FlaggedAttendanceStorage] Error fetching notifications:', e.message);
  }
  return flaggedAttendanceCache;
}

export async function addFlaggedAttendanceNotification(payload = {}) {
  const recordId = payload.recordId || null;
  const studentName = payload.studentName || '';
  const date = payload.date || payload.shiftDate || new Date().toISOString().split('T')[0];
  const reason = payload.reason || 'Attendance record flagged for review.';
  const timeIn = payload.timeIn || '—';
  const timeOut = payload.timeOut || '—';
  const hours = payload.hours || 0;
  const flaggedBy = payload.flaggedBy || 'teacher';

  try {
    const json = await apiRequest('api/flagged_attendance.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recordId,
        studentName,
        date,
        reason,
        timeIn,
        timeOut,
        hours,
        flaggedBy
      })
    });

    if (json && json.success && json.data) {
      flaggedAttendanceCache.unshift(json.data);
      return json.data;
    }
  } catch (e) {
    console.error('[FlaggedAttendanceStorage] Failed to save flagged attendance:', e.message);
  }

  const fallbackItem = {
    id: `flag-att-${recordId || Date.now()}`,
    recordId,
    studentName,
    date,
    reason,
    timeIn,
    timeOut,
    hours,
    status: 'pending',
    timestamp: Date.now()
  };
  flaggedAttendanceCache.unshift(fallbackItem);
  return fallbackItem;
}

export async function getFlaggedAttendanceForStudent(studentName = '') {
  const cleanName = String(studentName || '').trim();
  if (!cleanName) return [];

  try {
    const json = await apiRequest(`api/flagged_attendance.php?student=${encodeURIComponent(cleanName)}`);
    if (json && json.success && Array.isArray(json.data)) {
      return json.data;
    }
  } catch (e) {
    console.warn('[FlaggedAttendanceStorage] Error fetching for student:', e.message);
  }

  const query = cleanName.toLowerCase();
  return flaggedAttendanceCache.filter((item) => {
    const name = String(item.studentName || item.username || '').toLowerCase().trim();
    return name.includes(query) || query.includes(name);
  });
}

if (typeof window !== 'undefined') {
  setTimeout(() => { refreshFlaggedAttendance().catch(() => {}); }, 300);
}
