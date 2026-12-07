import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_DTR = [];

function getDtrFallback() {
  return seedIfEmpty('dtr', SEED_DTR);
}

function persistDtrFallback(records) {
  save('dtr', records);
}

export async function getAllDtrRecords() {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/dtr.php');
      if (json && json.success && Array.isArray(json.data?.records || json.data)) {
        const records = (json.data.records || json.data).map((r) => ({
          id: r.id,
          studentName: r.studentName || r.student_name || '',
          studentId: r.lrn || r.studentId || r.username || '',
          lrn: r.lrn || '',
          shiftDate: r.date || r.shift_date || r.shiftDate || '',
          schoolYear: r.schoolYear || r.school_year || '',
          hostCompany: r.companyName || r.company_name || r.hostCompany || '',
          timeIn: r.timeIn || r.time_in || '08:00',
          timeOut: r.timeOut || r.time_out || '17:00',
          hours: Number(r.hoursRendered ?? r.hours_rendered ?? r.hours ?? 0),
          tasksCompleted: r.remarks || r.tasksCompleted || '—',
          skillsLearned: r.skillsLearned || '—',
          reflection: r.reflection || '—',
          supervisorFeedback: r.supervisorStatus === 'approved' ? 'Verified on site' : (r.supervisorFeedback || 'Pending review'),
          teacherFeedback: r.teacherStatus === 'verified' ? 'Verified compliance' : (r.teacherFeedback || 'Pending review'),
          status: r.status ? (r.status.charAt(0).toUpperCase() + r.status.slice(1).toLowerCase()) : 'Approved',
          teacherVerified: r.teacherStatus === 'verified' || String(r.status).toLowerCase() === 'approved' || String(r.status).toLowerCase() === 'completed',
          revisionComments: r.remarks || ''
        }));
        persistDtrFallback(records);
        return records;
      }
    }
  } catch (e) {}
  return getDtrFallback();
}

export async function getDtrRecordById(id, currentUser) {
  const all = await getAllDtrRecords();
  return all.find((r) => String(r.id) === String(id)) || null;
}

export async function createDtrRecord(data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/dtr.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: data.studentName || currentUser?.displayName || currentUser?.fullName || '',
          username: data.studentId || currentUser?.username || '',
          companyName: data.hostCompany || '',
          date: data.shiftDate || new Date().toISOString().split('T')[0],
          timeIn: data.timeIn || '08:00',
          timeOut: data.timeOut || '17:00',
          hoursRendered: Number(data.hours) || 8,
          locationIn: 'Host Enterprise Site',
          locationOut: 'Host Enterprise Site',
          status: data.status || 'pending',
          remarks: data.tasksCompleted || '',
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getDtrFallback();
        all.push(json.data);
        persistDtrFallback(all);
        return json.data;
      }
    }
  } catch (e) {}

  const records = getDtrFallback();
  const record = {
    id: nextId(records),
    studentName: data.studentName || '',
    studentId: data.studentId || '',
    shiftDate: data.shiftDate || new Date().toISOString().split('T')[0],
    hostCompany: data.hostCompany || '',
    timeIn: data.timeIn || '',
    timeOut: data.timeOut || '',
    hours: Number(data.hours) || 0,
    tasksCompleted: data.tasksCompleted || '',
    skillsLearned: data.skillsLearned || '',
    reflection: data.reflection || '',
    supervisorFeedback: data.supervisorFeedback || '',
    teacherFeedback: data.teacherFeedback || '',
    status: data.status || 'pending',
    teacherVerified: Boolean(data.teacherVerified),
    revisionComments: data.revisionComments || '',
    createdAt: new Date().toISOString(),
  };
  records.push(record);
  persistDtrFallback(records);
  return record;
}

export async function updateDtrRecord(id, data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/dtr.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          status: data.status,
          supervisorStatus: data.supervisorFeedback ? 'approved' : undefined,
          teacherStatus: data.teacherVerified ? 'verified' : undefined,
          remarks: data.revisionComments || data.tasksCompleted,
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getDtrFallback();
        const target = all.find((r) => String(r.id) === String(id));
        if (target) Object.assign(target, data);
        persistDtrFallback(all);
        return json.data;
      }
    }
  } catch (e) {}

  const records = getDtrFallback();
  const target = findById(records, id);
  if (!target) throw new Error('DTR record not found.');
  Object.assign(target, data);
  persistDtrFallback(records);
  return target;
}

export function formatDtrStatus(status) {
  const map = { approved: 'Approved', pending: 'Pending Review', revision: 'Needs Revision' };
  return map[status] || status;
}
