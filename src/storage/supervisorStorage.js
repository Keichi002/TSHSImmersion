import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty } from './localStore.js';

const ASSIGNED_STUDENTS_KEY = 'sup_assigned_students';
const DTR_KEY = 'sup_dtr_records';
const JOURNALS_KEY = 'sup_journals';
const MILESTONES_KEY = 'sup_milestones';
const APPRAISALS_KEY = 'sup_appraisals';
const SUBMISSIONS_KEY = 'sup_shift_submissions';
const ACTIVITY_KEY = 'sup_recent_activity';

const SEED_ASSIGNED_STUDENTS = [];

const SEED_DTR_RECORDS = [];

const SEED_JOURNALS = [];

const SEED_MILESTONES = [];

const SEED_APPRAISALS = [];

const SEED_ACTIVITY = [];

export function getSupervisorCompany() {
  if (typeof window !== 'undefined') {
    const user = window.__supervisorCtx || window.currentUser;
    if (user?.companyAssignment) return user.companyAssignment;
    if (user?.company) return user.company;
    if (user?.config?.sections?.['Dashboard Overview']?.welcome?.company) {
      return user.config.sections['Dashboard Overview'].welcome.company;
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const session = JSON.parse(sessionStorage.getItem('user') || '{}');
      if (session.companyAssignment) return session.companyAssignment;
      if (session.company) return session.company;
    } catch (e) {}
  }
  return '';
}

function getCollection(key, seed) {
  return seedIfEmpty(key, seed);
}

function persist(key, records) {
  save(key, records);
}

function addActivity(entry) {
  const activity = getCollection(ACTIVITY_KEY, SEED_ACTIVITY);
  activity.unshift({
    id: `ac-${Date.now()}`,
    ...entry
  });
  persist(ACTIVITY_KEY, activity);
}

export async function getRecentActivity() {
  return getCollection(ACTIVITY_KEY, SEED_ACTIVITY);
}

export async function getAssignedStudents() {
  const company = getSupervisorCompany();
  let supId = '';
  let supUser = '';
  if (typeof window !== 'undefined') {
    const user = window.__supervisorCtx || window.currentUser ||
      (() => { try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) { return null; } })() ||
      (() => { try { return JSON.parse(localStorage.getItem('currentUser') || localStorage.getItem('user') || 'null'); } catch (e) { return null; } })();
    supId = user?.id || '';
    supUser = user?.username || '';
  }

  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const qParams = new URLSearchParams();
      if (company) qParams.set('company', company);
      if (supId) qParams.set('supervisor_id', supId);
      if (supUser) qParams.set('supervisor_username', supUser);
      const json = await apiRequest(`api/students.php?${qParams.toString()}`);
      if (json && json.success && Array.isArray(json.data)) {
        // Fetch fresh DTR records to accurately compute rendered hours
        let dtrList = [];
        try {
          dtrList = await getAllDtrRecords();
        } catch (e) {
          dtrList = getCollection(DTR_KEY, []);
        }

        let liveUsers = [];
        try {
          liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
            String(u.role).toLowerCase() === 'student'
          );
        } catch (e) {
          liveUsers = [];
        }
        const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

        const studentsWithAccounts = json.data.filter(s => {
          const sName = s.full_name || s.fullName || s.student_name || s.studentName || s.name || '';
          const sNorm = norm(sName);
          const hasUser = !!s.user_id || !!s.portal_username || liveUsers.some(u => {
            const uFull = norm(u.fullName || u.full_name);
            const uName = norm(u.username);
            return uFull === sNorm || uName === sNorm;
          });
          return hasUser;
        });

        // Match students explicitly assigned to this supervisor OR placed in their host company
        const supCompanyNorm = String(company || '').trim().toLowerCase();
        const myAssignedStudents = studentsWithAccounts.filter(s => {
          if (!supId && !supUser && !supCompanyNorm) return false;
          const sSupId = s.supervisor_id || s.supervisorId;
          const sSupUser = (s.supervisor_username || s.supervisorUsername || '').toLowerCase();
          const sComp = String(s.company_assignment || s.companyAssignment || '').trim().toLowerCase();
          const matchId = supId && sSupId && String(sSupId) === String(supId);
          const matchUser = supUser && sSupUser && sSupUser === String(supUser).toLowerCase();
          const matchCompany = supCompanyNorm && sComp && sComp === supCompanyNorm;
          return matchId || matchUser || matchCompany;
        });

        const mapped = myAssignedStudents.map((s) => {
          const sName = s.full_name || s.fullName || s.student_name || s.studentName || s.name || 'Student Intern';
          const sId = `st-${s.id}`;
          const sUsername = String(s.portal_username || s.username || '').trim().toLowerCase();

          // Sum non-absent DTR shift hours rendered from DB, falling back to enriched checklist/profile hours
          const myValidDtrs = (dtrList || []).filter(r => {
            if (String(r.shiftStatus || '').trim().toLowerCase() === 'absent') return false;
            const rStId = String(r.studentId || '').replace(/^st-/, '');
            const rUname = String(r.username || '').trim().toLowerCase();
            return (
              rStId === String(s.id) ||
              (s.user_id && rStId === String(s.user_id)) ||
              (sUsername && rUname && rUname === sUsername) ||
              String(r.studentName || '').trim().toLowerCase() === sName.trim().toLowerCase()
            );
          });
          let computedHours = myValidDtrs.reduce((sum, r) => sum + (Number(r.hours) || 0), 0);
          if (computedHours <= 0) {
            computedHours = Number(s.hoursRendered ?? s.hours_rendered ?? s.evaluationChecklist?.hoursRendered ?? 0) || 0;
          }
          const renderedHours = Math.round(computedHours * 100) / 100;

          let placementStatus = 'Assigned';
          if (renderedHours >= 80 && renderedHours > 0) {
            placementStatus = 'Completed';
          } else if (renderedHours > 0 || myValidDtrs.length > 0) {
            placementStatus = 'Active';
          } else {
            placementStatus = 'Assigned';
          }

          return {
            id: sId,
            dbId: s.id,
            userId: s.user_id,
            name: sName,
            username: s.portal_username || s.username || '',
            email: s.email || `${sName.toLowerCase().replace(/\s+/g, '.')}@tshs.edu.ph`,
            lrn: s.lrn || '',
            strand: s.track || s.strand || 'N/A',
            section: s.section ? `${s.track || s.strand || ''} ${s.section}` : '',
            schoolYear: s.school_year || s.schoolYear || '2026-2027',
            teacherAdviser: s.teacher_name || s.teacherName || 'Not Assigned',
            teacherEmail: s.teacher_email || '',
            photo: s.photo || s.face_photo || '',
            hostCompany: s.company_assignment || s.companyAssignment || company,
            renderedHours,
            requiredHours: 80,
            placementStatus,
            hasInfoSheet: Boolean(Number(s.has_info_sheet) || s.sis_id || s.sis_submitted_at),
            infoSheetSubmittedAt: s.sis_submitted_at || null,
            evaluationEligible: s.evaluationEligible !== undefined ? Boolean(s.evaluationEligible) : (renderedHours >= 80),
            evaluationMissing: Array.isArray(s.evaluationMissing) ? s.evaluationMissing : (renderedHours < 80 ? [`Immersion Hours (${renderedHours}/80 hrs)`] : []),
            evaluationChecklist: s.evaluationChecklist || null
          };
        });

        persist(ASSIGNED_STUDENTS_KEY, mapped);
        return mapped;
      }
    }
  } catch (e) {
    console.warn('[SupervisorStorage] getAssignedStudents API error:', e);
  }

  const cached = getCollection(ASSIGNED_STUDENTS_KEY, SEED_ASSIGNED_STUDENTS);
  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student'
    );
  } catch (e) {
    liveUsers = [];
  }
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

  return (cached || [])
    .filter(s => {
      const sNorm = norm(s.name);
      return !!s.userId || !!s.username || liveUsers.some(u => norm(u.fullName || u.full_name) === sNorm || norm(u.username) === sNorm);
    })
    .map(s => {
    const hrs = Number(s.renderedHours) || 0;
    if (hrs < 80 && s.placementStatus === 'Completed') {
      s.placementStatus = hrs > 0 ? 'Active' : 'Assigned';
    }
    return s;
  });
}

export async function updateAssignedStudent(studentId, data = {}) {
  const students = await getAssignedStudents();
  const target = students.find((s) => String(s.id) === String(studentId) || String(s.dbId) === String(studentId));
  if (!target) throw new Error('Student not found.');
  Object.assign(target, data);
  persist(ASSIGNED_STUDENTS_KEY, students);
  return target;
}

let supDtrInFlightPromise = null;
let supDtrLastFetchedAt = 0;

export async function getAllDtrRecords(force = false) {
  const now = Date.now();
  if (!force && supDtrInFlightPromise) {
    return supDtrInFlightPromise;
  }
  if (!force && (now - supDtrLastFetchedAt < 3000)) {
    const cached = getCollection(DTR_KEY, SEED_DTR_RECORDS);
    if (Array.isArray(cached) && cached.length > 0) return cached;
  }

  const company = getSupervisorCompany();
  let supId = '';
  let supUser = '';
  if (typeof window !== 'undefined') {
    const user = window.__supervisorCtx || window.currentUser ||
      (() => { try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) { return null; } })() ||
      (() => { try { return JSON.parse(localStorage.getItem('currentUser') || localStorage.getItem('user') || 'null'); } catch (e) { return null; } })();
    supId = user?.id || '';
    supUser = user?.username || '';
  }

  const runFetch = async () => {
    try {
      if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
        const qParams = new URLSearchParams();
        if (company) qParams.set('company', company);
        if (supId) {
          qParams.set('supervisor_id', supId);
          qParams.set('actorId', supId);
        }
        if (supUser) {
          qParams.set('supervisor_username', supUser);
          qParams.set('actorUsername', supUser);
        }
        qParams.set('actorRole', 'supervisor');
        qParams.set('_t', String(Date.now()));
        const json = await apiRequest(`api/dtr.php?${qParams.toString()}`);
        if (json && json.success && Array.isArray(json.data?.records || json.data)) {
          const rawList = json.data.records || json.data;
          const records = rawList.map((r) => {
            const isApproved = (String(r.supervisorStatus || '').toLowerCase() === 'approved' || String(r.status || '').toLowerCase() === 'approved');
            const isFlagged = (String(r.supervisorStatus || '').toLowerCase() === 'flagged' || String(r.supervisorStatus || '').toLowerCase() === 'returned' || String(r.status || '').toLowerCase() === 'flagged');
            const remarksText = String(r.remarks || r.supervisorRemarks || '');
            const parsedEarlyMatch = remarksText.match(/\bEarly Leave:\s*([^|\r\n]+)/i);
            const earlyLeaveReason = (r.earlyLeaveReason || r.early_leave_reason || (parsedEarlyMatch ? parsedEarlyMatch[1].trim() : '') || '').trim();
            const earlyLeave = Boolean(r.earlyLeave || r.early_leave || earlyLeaveReason || /\bEarly Leave\b/i.test(remarksText));
            const isVerifiedEarly = earlyLeave && String(r.teacherStatus || r.teacher_status || '').toLowerCase() === 'verified';

            return {
              id: r.id,
              dbId: r.id,
              studentId: `st-${r.student_id || r.studentId || 1}`,
              username: r.username || '',
              studentName: r.studentName || r.student_name,
              shiftDate: r.date || r.shift_date || r.shiftDate,
              schoolYear: r.schoolYear || r.school_year || '',
              timeIn: r.timeIn || r.time_in || '—',
              timeOut: r.timeOut || r.time_out || (r.timeIn ? 'In Progress' : '—'),
              hours: isVerifiedEarly ? 8 : (Number(r.hoursRendered ?? r.hours_rendered ?? r.hours ?? 0) || 0),
              shiftStatus: (r.status || 'Present').charAt(0).toUpperCase() + (r.status || 'Present').slice(1).toLowerCase(),
              verificationStatus: isApproved ? 'Approved' : (isFlagged ? 'Flagged' : 'Pending'),
              earlyLeave,
              earlyLeaveReason,
              lateReason: r.lateReason || r.late_reason || '',
              remarks: remarksText,
              geofenceAlert: Boolean(r.geofenceAlert || r.geofence_alert || (r.remarks && String(r.remarks).toLowerCase().includes('geofence')))
            };
          });
          persist(DTR_KEY, records);
          supDtrLastFetchedAt = Date.now();
          return records;
        }
      }
    } catch (e) {
      console.warn('[SupervisorStorage] getAllDtrRecords API error:', e);
    }
    return getCollection(DTR_KEY, SEED_DTR_RECORDS);
  };

  supDtrInFlightPromise = runFetch().finally(() => {
    supDtrInFlightPromise = null;
  });
  return supDtrInFlightPromise;
}

export async function updateDtrRecord(recordId, data = {}) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      await fetch('api/dtr.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: recordId,
          supervisorStatus: data.verificationStatus ? data.verificationStatus.toLowerCase() : undefined,
          status: data.shiftStatus || undefined,
          remarks: data.remarks || undefined
        })
      });
    }
  } catch (e) {}

  const records = getCollection(DTR_KEY, SEED_DTR_RECORDS);
  const target = records.find((r) => String(r.id) === String(recordId));
  if (!target) throw new Error('DTR record not found.');
  Object.assign(target, data);
  persist(DTR_KEY, records);
  return target;
}

export async function approveDtrRecord(recordId, verificationRemarks = '') {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const supCtxUser = (typeof window !== 'undefined' && (window.__supervisorCtx || window.currentUser)) || null;
      const payload = {
        id: recordId,
        supervisorStatus: 'approved',
        status: 'approved',
        actorUsername: supCtxUser?.username || '',
        actorRole: 'supervisor',
        actorId: supCtxUser?.id || null
      };
      if (verificationRemarks) payload.remarks = verificationRemarks;
      const res = await fetch('api/dtr.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || (json && json.success === false)) {
        throw new Error(json?.error || json?.message || `Failed to verify attendance (HTTP ${res.status}).`);
      }
    }
  } catch (e) {
    if (e && e.message && !e.message.toLowerCase().includes('fetch')) throw e;
  }

  const records = getCollection(DTR_KEY, SEED_DTR_RECORDS);
  const target = records.find((r) => String(r.id) === String(recordId));
  if (target) {
    target.verificationStatus = 'Approved';
    target.shiftStatus = target.shiftStatus || 'Present';
    if (verificationRemarks) target.remarks = verificationRemarks;
    if (!target.hours || target.hours <= 0) target.hours = 8;
    persist(DTR_KEY, records);
  }

  // Synchronously update student rendered hours in cache
  const students = getCollection(ASSIGNED_STUDENTS_KEY, SEED_ASSIGNED_STUDENTS);
  const student = target ? students.find((s) => String(s.id) === String(target.studentId) || s.name === target.studentName) : null;
  if (student && target) {
    const studentValidHours = records
      .filter((r) => String(r.shiftStatus || '').trim().toLowerCase() !== 'absent' && (String(r.studentId) === String(student.id) || String(r.studentName || '').trim().toLowerCase() === String(student.name || '').trim().toLowerCase()))
      .reduce((sum, r) => sum + (Number(r.hours) || 0), 0);
    student.renderedHours = Math.round(studentValidHours * 100) / 100;
    if (student.renderedHours >= (student.requiredHours || 80) && student.renderedHours > 0) {
      student.placementStatus = 'Completed';
    } else if (student.renderedHours > 0) {
      student.placementStatus = 'Active';
    } else {
      student.placementStatus = 'Assigned';
    }
    persist(ASSIGNED_STUDENTS_KEY, students);
  }

  if (target) {
    addActivity({
      studentName: target.studentName,
      shiftDate: target.shiftDate,
      clockIn: target.timeIn,
      clockOut: target.timeOut,
      verification: 'Approved'
    });
  }

  return target;
}

export async function flagDtrRecord(recordId, remarks = '') {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const supCtxUser = (typeof window !== 'undefined' && (window.__supervisorCtx || window.currentUser)) || null;
      await fetch('api/dtr.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: recordId,
          supervisorStatus: 'flagged',
          status: 'flagged',
          remarks: remarks || 'Flagged for supervisor review.',
          actorUsername: supCtxUser?.username || '',
          actorRole: 'supervisor',
          actorId: supCtxUser?.id || null
        })
      });
    }
  } catch (e) {}

  const records = getCollection(DTR_KEY, SEED_DTR_RECORDS);
  const target = records.find((r) => String(r.id) === String(recordId));
  if (target) {
    target.verificationStatus = 'Flagged';
    target.remarks = remarks || 'Flagged for supervisor review.';
    persist(DTR_KEY, records);
    addActivity({
      studentName: target.studentName,
      shiftDate: target.shiftDate,
      clockIn: target.timeIn,
      clockOut: target.timeOut,
      verification: 'Flagged'
    });
  }
  return target;
}

export async function batchApprovePendingDtr() {
  const records = getCollection(DTR_KEY, SEED_DTR_RECORDS);
  const pending = records.filter((r) => r.verificationStatus === 'Pending');
  let count = 0;

  for (const record of pending) {
    try {
      if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
        const supCtxUser = (typeof window !== 'undefined' && (window.__supervisorCtx || window.currentUser)) || null;
        await fetch('api/dtr.php', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: record.id,
            supervisorStatus: 'approved',
            status: 'approved',
            actorUsername: supCtxUser?.username || '',
            actorRole: 'supervisor',
            actorId: supCtxUser?.id || null
          })
        });
      }
    } catch (e) {}

    record.verificationStatus = 'Approved';
    record.shiftStatus = record.shiftStatus || 'Present';
    if (!record.hours || record.hours <= 0) record.hours = 8;
    count += 1;
  }
  persist(DTR_KEY, records);

  // Recalculate rendered hours for all students
  const students = getCollection(ASSIGNED_STUDENTS_KEY, SEED_ASSIGNED_STUDENTS);
  students.forEach((student) => {
    const validHours = records
      .filter((r) => String(r.shiftStatus || '').trim().toLowerCase() !== 'absent' && (String(r.studentId) === String(student.id) || String(r.studentName || '').trim().toLowerCase() === String(student.name || '').trim().toLowerCase()))
      .reduce((sum, r) => sum + (Number(r.hours) || 0), 0);
    student.renderedHours = Math.round(validHours * 100) / 100;
    if (student.renderedHours >= (student.requiredHours || 80) && student.renderedHours > 0) {
      student.placementStatus = 'Completed';
    } else if (student.renderedHours > 0) {
      student.placementStatus = 'Active';
    } else {
      student.placementStatus = 'Assigned';
    }
  });
  persist(ASSIGNED_STUDENTS_KEY, students);

  return count;
}

export async function getJournals() {
  const company = getSupervisorCompany();
  let supId = '';
  let supUser = '';
  if (typeof window !== 'undefined') {
    const user = window.__supervisorCtx || window.currentUser ||
      (() => { try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) { return null; } })() ||
      (() => { try { return JSON.parse(localStorage.getItem('currentUser') || localStorage.getItem('user') || 'null'); } catch (e) { return null; } })();
    supId = user?.id || '';
    supUser = user?.username || '';
  }

  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const qParams = new URLSearchParams();
      if (company) qParams.set('company', company);
      if (supId) qParams.set('supervisor_id', supId);
      if (supUser) qParams.set('supervisor_username', supUser);
      if (supUser) qParams.set('actorUsername', supUser);
      if (supId) qParams.set('actorId', supId);
      qParams.set('actorRole', 'supervisor');
      qParams.set('_t', String(Date.now()));
      const json = await apiRequest(`api/reports.php?${qParams.toString()}`);
      if (json && json.success && Array.isArray(json.data)) {
        const journals = json.data.map((j) => {
          const sId = j.studentId || j.student_id;
          return {
            id: `jr-${j.id}`,
            dbId: j.id,
            studentId: sId ? `st-${sId}` : (j.username ? `st-${j.username}` : (j.studentName ? `st-${j.studentName}` : 'st-1')),
            studentName: j.studentName || j.student_name,
            username: j.username || '',
            companyName: j.companyName || j.company_name || '',
            entryDate: j.date || j.journal_date,
            schoolYear: j.schoolYear || j.school_year || '',
            dayNumber: j.dayNumber || j.day_number || null,
            timeIn: j.timeIn || j.time_in || '',
            timeOut: j.timeOut || j.time_out || '',
            hoursRendered: j.hoursRendered ?? j.hours_rendered ?? 0,
            tasksCompleted: j.tasksCompleted || j.tasks_completed,
            skillsApplied: j.skillsApplied || j.skills_applied,
            problemsEncountered: j.problemsEncountered || j.problems_encountered || '',
            solutionsApplied: j.solutionsApplied || j.solutions_applied || '',
            reflectiveLearning: j.reflection || '',
            photoAttachment: j.photoAttachments || j.photo_attachments || '',
            guidanceRemarks: j.supervisorRemarks || j.supervisor_remarks || '',
            teacherRemarks: j.teacherRemarks || j.teacher_remarks || '',
            status: j.status || 'pending'
          };
        });
        persist(JOURNALS_KEY, journals);
        return journals;
      }
    }
  } catch (e) {
    console.warn('[SupervisorStorage] getJournals API error:', e);
  }

  return getCollection(JOURNALS_KEY, SEED_JOURNALS);
}

export async function saveJournalRemarks(journalId, remarks) {
  const cleanId = String(journalId).replace(/^jr-/, '');
  const supCtxUser = (typeof window !== 'undefined' && (window.__supervisorCtx || window.currentUser)) || null;
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    const res = await apiRequest('api/reports.php', {
      method: 'PUT',
      body: JSON.stringify({
        id: cleanId,
        supervisorRemarks: remarks,
        actorUsername: supCtxUser?.username || '',
        actorRole: 'supervisor',
        actorId: supCtxUser?.id || null
      })
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Unable to save supervisor remark.');
    }
  }

  const journals = getCollection(JOURNALS_KEY, SEED_JOURNALS);
  const target = journals.find((j) => String(j.id) === String(journalId) || String(j.dbId) === cleanId);
  if (target) {
    target.guidanceRemarks = remarks;
    persist(JOURNALS_KEY, journals);
  }
  return target || { id: journalId, guidanceRemarks: remarks };
}

export async function getMilestones() {
  return getCollection(MILESTONES_KEY, SEED_MILESTONES);
}

export async function approveMilestone(milestoneId) {
  const milestones = getCollection(MILESTONES_KEY, SEED_MILESTONES);
  const target = milestones.find((m) => String(m.id) === String(milestoneId));
  if (!target) throw new Error('Milestone not found.');
  target.status = 'Approved';
  persist(MILESTONES_KEY, milestones);
  return target;
}

export async function getAppraisals() {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/supervisor-eval.php');
      if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
        const domainFields = [
          'natureOfBusiness', 'productsServices', 'targetClientele',
          'organizationalStructure', 'companyRules', 'safetyQuality',
          'dtrCompliance', 'dailyJournal', 'handsOnPerformance',
          'punctuality', 'grooming', 'behavior'
        ];
        const mapped = json.data.map(item => {
          const ratings = {};
          domainFields.forEach((df, idx) => {
            ratings[idx + 1] = Number(item[df]) || 8;
          });
          return {
            id: `ap-${item.id}`,
            dbId: item.id,
            studentId: `st-${item.studentId}`,
            studentDbId: item.studentId,
            studentName: item.studentName || 'Student Intern',
            ratings,
            rawScore: Number(item.rawScore) || 0,
            weightedScore: Number(item.rating60pct) || Number(item.rating_60pct) || 0,
            endorsement: item.endorsement || '',
            feedback: item.comments || item.feedbackOverall || '',
            whatWentWell: item.whatWentWell || '',
            whatNeedsImprovement: item.whatNeedsImprovement || '',
            status: item.status === 'submitted' ? 'sealed' : (item.status || 'pending'),
            schoolYear: item.schoolYear || item.school_year || '',
            sealedAt: item.submittedAt ? item.submittedAt.split(' ')[0] : null
          };
        });
        persist(APPRAISALS_KEY, mapped);
        return mapped;
      }
    }
  } catch (e) {
    console.warn('[SupervisorStorage] getAppraisals API error:', e);
  }

  return getCollection(APPRAISALS_KEY, SEED_APPRAISALS);
}

export async function saveAppraisalDraft(studentId, data = {}) {
  const appraisals = getCollection(APPRAISALS_KEY, SEED_APPRAISALS);
  const existing = appraisals.find((a) => String(a.studentId) === String(studentId));
  if (existing) {
    Object.assign(existing, data);
    persist(APPRAISALS_KEY, appraisals);
    return existing;
  }
  const students = getCollection(ASSIGNED_STUDENTS_KEY, SEED_ASSIGNED_STUDENTS);
  const student = students.find((s) => String(s.id) === String(studentId));
  const record = {
    id: `ap-${Date.now()}`,
    studentId,
    studentName: student?.name || 'Unknown Student',
    ratings: data.ratings || {},
    rawScore: data.rawScore || 0,
    weightedScore: data.weightedScore || 0,
    endorsement: data.endorsement || '',
    feedback: data.feedback || '',
    whatWentWell: data.whatWentWell || '',
    whatNeedsImprovement: data.whatNeedsImprovement || '',
    status: 'pending',
    sealedAt: null
  };
  appraisals.push(record);
  persist(APPRAISALS_KEY, appraisals);
  return record;
}

export async function sealAppraisal(studentId) {
  const appraisals = getCollection(APPRAISALS_KEY, SEED_APPRAISALS);
  const target = appraisals.find((a) => String(a.studentId) === String(studentId));
  if (!target) throw new Error('Appraisal record not found.');

  const students = getCollection(ASSIGNED_STUDENTS_KEY, SEED_ASSIGNED_STUDENTS);
  const student = students.find((s) => String(s.id) === String(studentId));

  if (student && student.evaluationEligible === false) {
    const missingText = Array.isArray(student.evaluationMissing) && student.evaluationMissing.length
      ? student.evaluationMissing.join(', ')
      : 'All immersion requirements must be completed first.';
    throw new Error(`Evaluation locked: ${missingText}`);
  }

  const totalPossible = 120;
  const raw = target.rawScore || (target.weightedScore ? (target.weightedScore / 60) * 120 : 100);
  const supervisorPercentage = Math.min(100, Math.max(0, (raw / totalPossible) * 100));

  const ratings = target.ratings || {};
  const criteriaKeys = [
    'nature_of_business', 'products_services', 'target_clientele',
    'organizational_structure', 'company_rules', 'safety_quality',
    'dtr_compliance', 'daily_journal', 'hands_on_performance',
    'punctuality', 'grooming', 'behavior'
  ];
  const numericStudentId = student?.dbId || student?.userId || parseInt(String(studentId).replace(/\D/g, ''), 10) || 1;

  const evalPayload = {
    student_id: numericStudentId,
    studentId: numericStudentId,
    studentName: target.studentName || student?.name || '',
    username: student?.username || '',
    endorsement: target.endorsement || '',
    comments: target.feedback || '',
    what_went_well: target.whatWentWell || target.what_went_well || '',
    what_needs_improvement: target.whatNeedsImprovement || target.what_needs_improvement || '',
    feedback_overall: target.feedback || '',
    status: 'submitted'
  };
  criteriaKeys.forEach((k, idx) => {
    evalPayload[k] = ratings[idx + 1] || 8;
  });

  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    const supRes = await fetch('api/supervisor-eval.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evalPayload)
    });
    const supJson = await supRes.json().catch(() => null);
    if (!supRes.ok || (supJson && supJson.success === false)) {
      throw new Error(supJson?.message || supJson?.error || `Unable to submit evaluation (${supRes.status}).`);
    }

    fetch('api/evaluations.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: numericStudentId,
        studentName: target.studentName || student?.name || '',
        username: student?.username || (target.studentName ? target.studentName.toLowerCase().replace(/\s+/g, '.') : ''),
        supervisorScore: supervisorPercentage,
        remarks: target.feedback || target.endorsement || 'Supervisor performance evaluation completed.'
      })
    }).catch((err) => {
      console.warn('Failed to post evaluation to evaluations.php:', err);
    });
  }

  target.status = 'sealed';
  target.sealedAt = new Date().toISOString().split('T')[0];
  persist(APPRAISALS_KEY, appraisals);

  if (student) {
    student.evaluationStatus = 'Sealed';
    persist(ASSIGNED_STUDENTS_KEY, students);
  }

  return target;
}

export function getSupervisorKpis(students, dtrRecords, journals, milestones, appraisals) {
  const safeStudents = Array.isArray(students) ? students : [];
  const safeDtr = Array.isArray(dtrRecords) ? dtrRecords : [];
  const safeJournals = Array.isArray(journals) ? journals : [];
  const safeMilestones = Array.isArray(milestones) ? milestones : [];
  const safeAppraisals = Array.isArray(appraisals) ? appraisals : [];

  const assignedInterns = safeStudents.length;

  // Currently on immersion: students who timed in today or active shift today
  const todayStr = new Date().toISOString().split('T')[0];
  const timedInTodaySet = new Set(
    safeDtr.filter(r => (r.shiftDate === todayStr || r.date === todayStr) && r.timeIn && r.timeIn !== '—')
           .map(r => String(r.studentId || r.studentName))
  );
  let onImmersion = timedInTodaySet.size;
  if (onImmersion === 0) {
    // If before/after shift hours today, show students with active placement who rendered > 0 and < 80 hours
    onImmersion = safeStudents.filter((s) => (Number(s.renderedHours) || 0) > 0 && (Number(s.renderedHours) || 0) < 80).length;
  }

  // Completed 80 Hours
  const completed80 = safeStudents.filter((s) => (Number(s.renderedHours) || 0) >= (Number(s.requiredHours) || 80)).length;

  // Pending Evaluations (assigned students waiting for 60% evaluation)
  const pendingAppraisals = safeStudents.filter((s) => {
    const ap = safeAppraisals.find((a) => String(a.studentId) === String(s.id) || a.studentName === s.name);
    return !ap || ap.status !== 'sealed';
  }).length;

  const pendingDtr = safeDtr.filter((r) => String(r.verificationStatus || '').toLowerCase() === 'pending').length;
  const pendingJournals = safeJournals.filter((j) => String(j.status || '').toLowerCase() === 'pending').length;
  const pendingMilestones = safeMilestones.filter((m) => String(m.status || '').toLowerCase().includes('pending')).length;
  const pendingActivities = pendingJournals + pendingMilestones;

  const totalHours = safeStudents.reduce((sum, s) => sum + Number(s.renderedHours || 0), 0);
  const totalRequired = safeStudents.reduce((sum, s) => sum + Number(s.requiredHours || 80), 0);
  const completionRate = totalRequired ? Math.min(100, Math.round((totalHours / totalRequired) * 1000) / 10) : 0;

  return {
    assignedInterns,
    onImmersion,
    completed80,
    pendingDtr,
    pendingAppraisals,
    pendingActivities,
    completionRate,
    submittedJournals: safeJournals.filter((j) => String(j.status || '').toLowerCase() === 'reviewed').length,
    submittedMilestones: safeMilestones.filter((m) => String(m.status || '').toLowerCase() === 'approved').length
  };
}
