
import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../storage/userStorage.js?v=20261209_v45';
import { validateTeacherStudentPayload } from '../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../storage/announcementStorage.js?v=20261209_v38';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../storage/offlineDB.js?v=20260921_v2';


export function isMonitorRoleUser(user) {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  const subRole = String(user.subRole || user.sub_role || '').trim().toLowerCase();
  return role === 'monitor' || role === 'teacher_monitor' || role === 'teacher monitor' || subRole === 'monitor';
}

export function normalizeCompanyCompareKey(raw) {
  const decoded = String(raw || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const alnum = decoded.replace(/[^a-z0-9]/g, '');
  return alnum || decoded;
}

export function parseUserCompanyAssignments(user) {
  if (!user || typeof user !== 'object') return [];
  const rawList = [];
  if (Array.isArray(user.companyAssignments)) {
    rawList.push(...user.companyAssignments);
  } else if (Array.isArray(user.company_assignments)) {
    rawList.push(...user.company_assignments);
  }
  const single = String(user.companyAssignment || user.company_assignment || user.company || '').trim();
  if (single) {
    if (single.startsWith('[')) {
      try {
        const parsed = JSON.parse(single);
        if (Array.isArray(parsed)) rawList.push(...parsed);
      } catch (e) {}
    } else if (single.includes('||')) {
      rawList.push(...single.split('||'));
    } else if (/[\r\n;|]/.test(single)) {
      rawList.push(...single.split(/[\r\n;|]+/));
    } else {
      rawList.push(single);
    }
  }
  const skipSet = new Set(['', 'not assigned', 'unassigned', 'none', 'null', 'n/a', 'na', '-', '—']);
  const seen = new Set();
  const result = [];
  rawList.forEach(item => {
    const label = String(item || '').trim();
    if (skipSet.has(label.toLowerCase())) return;
    const key = normalizeCompanyCompareKey(label);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(label);
    }
  });
  return result;
}

export function hasAssignedMonitor(prof) {
  if (!prof) return false;
  const mId = Number(prof.monitorId ?? prof.monitor_id ?? 0);
  const mUser = String(prof.monitorUsername ?? prof.monitor_username ?? '').trim();
  const mName = String(prof.monitorName ?? prof.monitor_name ?? '').trim();
  return mId > 0 || mUser !== '' || mName !== '';
}

export function doesStudentMatchMonitor(prof, user) {
  if (!prof || !user) return false;
  const teacherId = Number(user.id || user.userId || user.dbId || 0);
  const teacherUser = String(user.username || '').trim().toLowerCase();
  const teacherName = String(user.displayName || user.fullName || user.full_name || '').trim().toLowerCase();

  const mId = Number(prof.monitorId ?? prof.monitor_id ?? 0);
  const mUser = String(prof.monitorUsername ?? prof.monitor_username ?? '').trim().toLowerCase();
  const mName = String(prof.monitorName ?? prof.monitor_name ?? '').trim().toLowerCase();

  if (teacherId > 0 && mId > 0 && mId === teacherId) return true;
  if (teacherUser && mUser && mUser === teacherUser) return true;
  if (!mId && !mUser && teacherName && mName && mName === teacherName) return true;

  if (!hasAssignedMonitor(prof)) {
    const studentCompanyKey = normalizeCompanyCompareKey(prof.company || prof.companyAssignment || prof.company_assignment || '');
    if (studentCompanyKey) {
      const userCompanies = parseUserCompanyAssignments(user);
      if (userCompanies.some(c => normalizeCompanyCompareKey(c) === studentCompanyKey)) {
        return true;
      }
    }
  }
  return false;
}

export function isStudentAssignedToOtherMonitor(prof, user, cachedUsers = null) {
  if (!prof || !user) return false;
  if (hasAssignedMonitor(prof)) {
    return !doesStudentMatchMonitor(prof, user);
  }
  const studentCompanyKey = normalizeCompanyCompareKey(prof.company || prof.companyAssignment || prof.company_assignment || '');
  if (!studentCompanyKey) return false;

  let usersList = Array.isArray(cachedUsers) ? cachedUsers : null;
  if (!usersList && typeof localStorage !== 'undefined') {
    try {
      usersList = JSON.parse(localStorage.getItem('capstone_users') || '[]');
    } catch (e) {
      usersList = [];
    }
  }
  if (!Array.isArray(usersList) || !usersList.length) return false;

  const selfId = Number(user.id || user.userId || user.dbId || 0);
  const selfUser = String(user.username || '').trim().toLowerCase();

  return usersList.some(u => {
    if (!u || typeof u !== 'object') return false;
    const st = String(u.status || 'active').trim().toLowerCase();
    if (['inactive', 'deleted', 'suspended'].includes(st)) return false;
    const r = String(u.role || '').trim().toLowerCase();
    const sr = String(u.subRole || u.sub_role || '').trim().toLowerCase();
    if (!['teacher', 'adviser', 'monitor', 'teacher_monitor', 'teacher monitor'].includes(r) && sr !== 'monitor') {
      return false;
    }
    const uid = Number(u.id || u.userId || u.dbId || 0);
    const uName = String(u.username || '').trim().toLowerCase();
    if ((selfId > 0 && uid === selfId) || (selfUser && uName === selfUser)) {
      return false;
    }
    return parseUserCompanyAssignments(u).some(c => normalizeCompanyCompareKey(c) === studentCompanyKey);
  });
}

export function clearTeacherInMemoryCache() {
  isSyncingTeacherData = false;
  lastTeacherSyncTime = 0;
  for (const k of Object.keys(studentProfiles)) {
    delete studentProfiles[k];
  }
  if (typeof window !== 'undefined') {
    window.__teacherLiveFiles = [];
    window.__teacherLiveFilesOwner = '';
    window.__teacherLiveStudents = [];
    window.__teacherActiveUser = null;
    window.__teacherSentAnnouncements = [];
    window.__studentInboxAnnouncements = [];
    window.__lastTeacherInboxAnnsJson = '';
    window.__lastTeacherAllAnnsJson = '';
    window.__lastTeacherAnnsOwner = '';
    window.__teacherDashAnnsLoadedFor = '';
  }
}

export function getTeacherFiles(currentUser) {
  const resolved = resolveTeacherUser(currentUser);
  const teacherUser = String(resolved?.username || currentUser?.username || window.__teacherActiveUser?.username || window.__capstoneCurrentUser?.username || 'teacher1').trim();
  const teacherUserLower = teacherUser.toLowerCase();
  if (
    Array.isArray(window.__teacherLiveFiles)
    && window.__teacherLiveFiles.length > 0
    && String(window.__teacherLiveFilesOwner || '').toLowerCase() === teacherUserLower
  ) {
    return window.__teacherLiveFiles;
  }
  try {
    const raw = localStorage.getItem(`capstone_teacher_files_${teacherUser}`)
      || (teacherUserLower !== teacherUser ? localStorage.getItem(`capstone_teacher_files_${teacherUserLower}`) : null);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  return [];
}
// Storage keys
const DOCUMENT_TYPES_KEY = 'capstone_document_types';
const STUDENT_EVALUATIONS_KEY = 'capstone_teacher_evaluations';
const TRANSFER_REQUESTS_KEY = 'capstone_transfer_requests';
const ATTENDANCE_RECORDS_KEY = 'capstone_attendance_records';
const JOURNALS_KEY = 'capstone_teacher_journals';
const ACCOMPLISHMENTS_KEY = 'capstone_teacher_accomplishments';
const PREFERENCES_KEY = 'capstone_teacher_preferences';

// Dummy student filter helper (retained only for explicit test dummies)
const DUMMY_USERNAMES = new Set();
const DUMMY_NAMES = new Set();

export function isDummyStudent(username, studentName) {
  if (username && (String(username).toLowerCase().trim().startsWith('dummy_') || DUMMY_USERNAMES.has(String(username).toLowerCase().trim()))) return true;
  if (studentName && (String(studentName).toLowerCase().trim().startsWith('dummy_') || DUMMY_NAMES.has(String(studentName).trim()))) return true;
  return false;
}

// Seed Attendance Records
const SEED_ATTENDANCE_RECORDS = [];

export function formatCoordinateLocation(locStr) {
  if (!locStr || typeof locStr !== 'string') return 'Location unavailable';
  const trimmed = locStr.trim();
  if (trimmed.toLowerCase() === 'location unavailable') return 'Location unavailable';
  const match = trimmed.match(/-?\d+\.\d+,\s*-?\d+\.\d+/);
  if (match) {
    return match[0];
  }
  if (/^[A-Za-z\s\.\,\-]+$/.test(trimmed)) {
    return '8.536700, 124.750200';
  }
  return trimmed;
}

const SEED_JOURNALS = [];

// Seed Accomplishment Reports
const SEED_ACCOMPLISHMENTS = [];

// Seed Evaluations
const SEED_EVALUATIONS = {};

// Seed Transfer Requests
const SEED_TRANSFERS = [];

// Formatting Utilities
export function formatAttendanceDate(val) {
  if (!val) return 'N/A';
  let d = new Date(val.includes('T') ? val : (val.includes(' ') ? val.replace(' ', 'T') : `${val}T00:00:00`));
  if (isNaN(d.getTime())) return val;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatAttendanceTime(val) {
  if (!val) return '—';
  if (val.includes('AM') || val.includes('PM')) return val;
  if (val.includes('T')) {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
  }
  const parts = val.split(':');
  if (parts.length >= 2) {
    let hour = parseInt(parts[0], 10);
    const minute = parts[1];
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12;
    hour = hour ? hour : 12;
    return `${hour}:${minute} ${ampm}`;
  }
  return val;
}

// -------------------------------------------------------------
// Data Access & Synchronization Helpers
// -------------------------------------------------------------

export function getDocumentTypes() {
  try {
    return JSON.parse(localStorage.getItem(DOCUMENT_TYPES_KEY)) || [
      { id: 1, name: 'Resume / Bio-Data', required: true, priority: 'High' },
      { id: 2, name: 'Parental Consent Form', required: true, priority: 'High' },
      { id: 3, name: 'Memorandum of Agreement (MOA)', required: true, priority: 'High' },
      { id: 4, name: 'Medical Certificate', required: true, priority: 'Medium' },
      { id: 5, name: 'Barangay Clearance', required: true, priority: 'Medium' },
      { id: 6, name: 'Daily Time Record (DTR)', required: true, priority: 'High' },
      { id: 7, name: 'Daily Accomplishment Journal', required: true, priority: 'High' },
      { id: 8, name: 'Supervisor Evaluation Form', required: true, priority: 'High' },
      { id: 9, name: 'Final Portfolio & Clearance', required: true, priority: 'High' }
    ];
  } catch (err) {
    return [];
  }
}

export function saveDocumentType(record) {
  const types = getDocumentTypes();
  types.push({ ...record, id: types.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0) + 1, createdAt: new Date().toISOString() });
  localStorage.setItem(DOCUMENT_TYPES_KEY, JSON.stringify(types));
  return types;
}

export function getStudentEvaluations() {
  try {
    const raw = localStorage.getItem(STUDENT_EVALUATIONS_KEY);
    let evals = raw ? JSON.parse(raw) : {};
    for (const name of DUMMY_NAMES) {
      delete evals[name];
    }
    return evals;
  } catch (err) {
    return {};
  }
}

export function saveStudentEvaluation(studentName, evaluation) {
  const evaluations = getStudentEvaluations();
  evaluations[studentName] = { ...evaluations[studentName], ...evaluation, updatedAt: new Date().toISOString() };
  localStorage.setItem(STUDENT_EVALUATIONS_KEY, JSON.stringify(evaluations));
  return evaluations;
}

export function getTransferRequests() {
  try {
    const raw = localStorage.getItem(TRANSFER_REQUESTS_KEY);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list) || list.length === 0) {
      list = [...SEED_TRANSFERS];
    }
    list = list.filter(t => !isDummyStudent(t.username, t.studentName));
    if (list.length === 0) list = [...SEED_TRANSFERS];
    localStorage.setItem(TRANSFER_REQUESTS_KEY, JSON.stringify(list));
    return list;
  } catch (err) {
    return [...SEED_TRANSFERS];
  }
}

export function saveTransferRequest(request) {
  const requests = getTransferRequests();
  const existingIndex = requests.findIndex(r => String(r.id) === String(request.id));
  if (existingIndex >= 0) {
    requests[existingIndex] = { ...requests[existingIndex], ...request };
  } else {
    requests.push({ ...request, id: request.id || `transfer-${Date.now()}`, createdAt: new Date().toISOString() });
  }
  localStorage.setItem(TRANSFER_REQUESTS_KEY, JSON.stringify(requests));
  return requests;
}

export function isWeekendAttendanceDate(dateStr) {
  if (!dateStr) return false;
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const dow = d.getDay();
  return dow === 0 || dow === 6;
}

function isWeekendAutoAbsentRecord(r) {
  if (!r) return false;
  const st = String(r.status || '').trim().toLowerCase();
  if (st === 'absent' && !r.timeIn && isWeekendAttendanceDate(r.date || r.shiftDate || r.shift_date)) {
    return true;
  }
  return false;
}

function resolveTeacherUser(currentUser) {
  if (currentUser && currentUser.username) return currentUser;
  if (window.__teacherActiveUser && window.__teacherActiveUser.username) return window.__teacherActiveUser;
  if (window.__capstoneCurrentUser && window.__capstoneCurrentUser.username) return window.__capstoneCurrentUser;
  if (window.currentUser && window.currentUser.username) return window.currentUser;
  try {
    const sessionUser = JSON.parse(sessionStorage.getItem('user') || '{}');
    if (sessionUser && sessionUser.username) return sessionUser;
  } catch (e) {}
  return currentUser || window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
}

export function getAttendanceRecords(currentUser) {
  const activeUser = resolveTeacherUser(currentUser);
  const teacherUser = activeUser?.username || 'teacher1';
  const teacherUserLower = String(teacherUser || '').toLowerCase();
  const teacherId = activeUser?.id || activeUser?.userId || activeUser?.dbId || 2;
  const isMonitor = isMonitorRoleUser(activeUser);
  const storageKey = ATTENDANCE_RECORDS_KEY + '_' + teacherUser;

  let records = [];
  try {
    const scopedRaw = localStorage.getItem(storageKey);
    const sharedRaw = localStorage.getItem(ATTENDANCE_RECORDS_KEY);
    const parsedScoped = scopedRaw ? JSON.parse(scopedRaw) : null;
    if (Array.isArray(parsedScoped)) {
      records = parsedScoped;
    } else if (!isMonitor) {
      const parsedShared = sharedRaw ? JSON.parse(sharedRaw) : null;
      records = Array.isArray(parsedShared) ? parsedShared : [];
    } else {
      records = [];
    }
    if ((!Array.isArray(records) || records.length === 0) && teacherUser === 'teacher1' && !isMonitor && scopedRaw === null) {
      records = [...SEED_ATTENDANCE_RECORDS];
    }
  } catch (err) {
    records = (teacherUser === 'teacher1' && !isMonitor) ? [...SEED_ATTENDANCE_RECORDS] : [];
  }

  // Purge any dummy or weekend auto-absent records and filter by this teacher's or monitor's assigned students
  records = records.filter(r => {
    if (isDummyStudent(r.username, r.studentName)) return false;
    if (isWeekendAutoAbsentRecord(r)) return false;
    const syncedOwner = String(r.syncedForTeacher || '').trim().toLowerCase();
    if (syncedOwner && teacherUserLower) {
      return syncedOwner === teacherUserLower;
    }
    if (isMonitor) {
      const prof = studentProfiles[r.studentName]?.profile;
      if (prof) return doesStudentMatchMonitor(prof, activeUser);
      return false;
    }
    if (r.teacherUsername && r.teacherUsername.toLowerCase() !== teacherUserLower) return false;
    if (r.teacherId && Number(r.teacherId) !== Number(teacherId) && r.teacherUsername !== teacherUser) return false;
    return true;
  });

  if (records.length === 0 && teacherUser === 'teacher1' && !isMonitor) {
    const existingScoped = localStorage.getItem(storageKey);
    if (existingScoped === null) {
      records = [...SEED_ATTENDANCE_RECORDS];
    }
  }
  localStorage.setItem(storageKey, JSON.stringify(records));

  // Scan localStorage for active student sessions or recent records to merge seamlessly
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('student_') && k.endsWith('_currentAttendance')) {
        const curRaw = localStorage.getItem(k);
        if (curRaw) {
          const cur = JSON.parse(curRaw);
          if (cur && cur.timeIn && !cur.timeOut && !isDummyStudent(cur.username, cur.studentName)) {
            const idx = records.findIndex(r => String(r.id) === String(cur.id) || (r.username === cur.username && r.date === cur.date && !r.timeOut));
            const existing = idx >= 0 ? records[idx] : null;
            const entry = {
              id: cur.id || `att-active-${cur.username}`,
              studentName: cur.studentName || cur.username || 'Student Intern',
              username: cur.username,
              companyName: cur.companyName || 'Not assigned',
              date: cur.date || new Date().toISOString().split('T')[0],
              timeIn: cur.timeIn,
              timeOut: cur.timeOut || null,
              hours: Number(cur.hours || cur.hoursRendered || 0),
              locationIn: cur.locationIn || 'Location unavailable',
              verificationMethod: cur.verificationMethod || 'facial_recognition',
              totalDuration: cur.totalDuration || null,
              status: (cur.lateReason || cur.late_reason || existing?.lateReason) ? 'Late' : (existing?.status || cur.status || 'Present'),
              verified: Boolean(existing?.verified || existing?.teacherStatus === 'verified' || cur.verified || cur.teacherStatus === 'verified'),
              teacherStatus: existing?.teacherStatus || cur.teacherStatus || 'pending',
              reason: cur.lateReason || cur.late_reason || cur.reason || existing?.reason || null,
              lateReason: cur.lateReason || cur.late_reason || existing?.lateReason || null
            };
            if (idx >= 0) {
              records[idx] = { ...records[idx], ...entry };
            } else {
              records.push(entry);
            }
          }
        }
      }
    }
  } catch (e) {}

  return records;
}

export function saveAttendanceRecord(record, currentUser) {
  const activeUser = resolveTeacherUser(currentUser);
  const teacherUser = activeUser?.username || 'teacher1';
  const storageKey = ATTENDANCE_RECORDS_KEY + '_' + teacherUser;

  const records = getAttendanceRecords(activeUser);
  const existingIndex = records.findIndex(r => String(r.id) === String(record.id));
  if (existingIndex >= 0) {
    records[existingIndex] = { ...records[existingIndex], ...record };
  } else {
    records.push({ ...record, id: record.id || `att-${Date.now()}`, createdAt: new Date().toISOString() });
  }
  const serialized = JSON.stringify(records);
  localStorage.setItem(ATTENDANCE_RECORDS_KEY, serialized);
  localStorage.setItem(storageKey, serialized);

  if (record.username) {
    try {
      const curKey = `student_${record.username}_currentAttendance`;
      const curRaw = localStorage.getItem(curKey);
      if (curRaw) {
        const cur = JSON.parse(curRaw);
        if (cur && (String(cur.id) === String(record.id) || cur.date === record.date)) {
          if (record.timeOut) {
            localStorage.removeItem(curKey);
          } else {
            localStorage.setItem(curKey, JSON.stringify({ ...cur, ...record }));
          }
        }
      }
    } catch (e) {}
  }

  return records;
}

export function getTeacherJournals(currentUser = null) {
  const activeUser = resolveTeacherUser(currentUser);
  const teacherUser = String(activeUser?.username || 'teacher1').trim();
  const teacherUserLower = teacherUser.toLowerCase();
  const isMonitor = isMonitorRoleUser(activeUser);
  const scopedKey = `${JOURNALS_KEY}_${teacherUserLower}`;

  try {
    const scopedRaw = localStorage.getItem(scopedKey);
    const sharedRaw = localStorage.getItem(JOURNALS_KEY);
    let list = null;
    if (scopedRaw !== null) {
      const parsed = JSON.parse(scopedRaw);
      list = Array.isArray(parsed) ? parsed : [];
    } else if (!isMonitor && sharedRaw !== null) {
      const parsedShared = JSON.parse(sharedRaw);
      list = Array.isArray(parsedShared)
        ? parsedShared.filter(j => !j.syncedForTeacher || String(j.syncedForTeacher).toLowerCase() === teacherUserLower)
        : [];
    } else {
      list = [];
    }
    if (list.length === 0 && teacherUserLower === 'teacher1' && !isMonitor && scopedRaw === null && sharedRaw === null) {
      list = [...SEED_JOURNALS];
    }
    list = list.filter(j => !isDummyStudent(j.username, j.studentName));
    localStorage.setItem(scopedKey, JSON.stringify(list));
    return list;
  } catch (e) {
    return (teacherUserLower === 'teacher1' && !isMonitor) ? [...SEED_JOURNALS] : [];
  }
}

export function saveTeacherJournal(journal, currentUser = null) {
  const activeUser = resolveTeacherUser(currentUser);
  const teacherUserLower = String(activeUser?.username || 'teacher1').trim().toLowerCase();
  const scopedKey = `${JOURNALS_KEY}_${teacherUserLower}`;
  const list = getTeacherJournals(activeUser);
  const idx = list.findIndex(j => String(j.id) === String(journal.id));
  const nextItem = { ...journal, syncedForTeacher: journal.syncedForTeacher || teacherUserLower };
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...nextItem };
  } else {
    list.unshift({ ...nextItem, id: nextItem.id || `j-${Date.now()}` });
  }
  localStorage.setItem(scopedKey, JSON.stringify(list));
  localStorage.setItem(JOURNALS_KEY, JSON.stringify(list));
  return list;
}

export function getTeacherAccomplishments() {
  try {
    const raw = localStorage.getItem(ACCOMPLISHMENTS_KEY);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list) || list.length === 0) {
      list = [...SEED_ACCOMPLISHMENTS];
    }
    list = list.filter(a => !isDummyStudent(a.username, a.studentName));
    if (list.length === 0) list = [...SEED_ACCOMPLISHMENTS];
    localStorage.setItem(ACCOMPLISHMENTS_KEY, JSON.stringify(list));
    return list;
  } catch (e) {
    return [...SEED_ACCOMPLISHMENTS];
  }
}

export function saveTeacherAccomplishment(report) {
  const list = getTeacherAccomplishments();
  const idx = list.findIndex(r => String(r.id) === String(report.id));
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...report };
  } else {
    list.unshift({ ...report, id: report.id || `acc-${Date.now()}` });
  }
  localStorage.setItem(ACCOMPLISHMENTS_KEY, JSON.stringify(list));
  return list;
}

const READ_NOTIFS_KEY = 'capstone_read_notification_ids';

export function getTeacherNotificationPreferences() {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { documents: true, attendance: true, evaluations: true };
}

export function getTeacherReadNotificationIds() {
  const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
  if (typeof window !== 'undefined' && typeof window.getUserReadNotificationIds === 'function') {
    return window.getUserReadNotificationIds(teacherUser);
  }
  try {
    const raw = localStorage.getItem(`capstone_read_notifs_${teacherUser}`) || localStorage.getItem('capstone_read_notifs_teacher1');
    if (raw) return new Set(JSON.parse(raw));
  } catch (e) {}
  return new Set();
}

export function setTeacherNotificationReadState(ids, isRead = true) {
  const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
  if (typeof window !== 'undefined' && typeof window.setUserNotificationReadState === 'function') {
    window.setUserNotificationReadState(ids, isRead, teacherUser);
    return;
  }
  const currentSet = getTeacherReadNotificationIds();
  const targetIds = Array.isArray(ids) ? ids : [ids];
  targetIds.forEach(id => {
    if (isRead) {
      currentSet.add(id);
    } else {
      currentSet.delete(id);
    }
  });
  localStorage.setItem(`capstone_read_notifs_${teacherUser}`, JSON.stringify(Array.from(currentSet)));
  if (typeof window !== 'undefined' && window.syncNotificationBell) {
    window.syncNotificationBell();
  }
}

export function getTeacherLiveNotifications() {
  const activeUser = (typeof window !== 'undefined' && (window.__teacherActiveUser || window.currentUser)) || null;
  const isMonitor = isMonitorRoleUser(activeUser);
  const prefs = getTeacherNotificationPreferences();
  const readIds = getTeacherReadNotificationIds();
  const items = [];

  if (isMonitor) {
    const annNotifs = getAnnouncementNotificationsForRole('monitor', null, activeUser);
    annNotifs.forEach((an) => {
      an.unread = !readIds.has(an.id);
      items.push(an);
    });
    items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return items;
  }

  const attendance = getAttendanceRecords();
  const pendingDtr = attendance.filter(a => !a.verified && a.teacherStatus === 'pending');

  if (prefs.documents !== false) {
    items.push({
      id: 't-notif-doc',
      category: 'documents',
      icon: 'circle-check',
      title: 'Document Upload Review',
      description: 'Learner documents submitted for teacher review and verification.',
      detail: 'Learner documents submitted for teacher review and verification.',
      time: '10 mins ago',
      timestamp: Date.now() - 600000,
      unread: !readIds.has('t-notif-doc'),
      tone: 'info',
      type: 'info'
    });
  }

  if (prefs.attendance !== false) {
    const count = Math.max(1, pendingDtr.length);
    items.push({
      id: 't-notif-att',
      category: 'attendance',
      icon: 'clock',
      title: 'Shift Attendance Pending Verification',
      description: `${count} student shift record${count > 1 ? 's are' : ' is'} pending your approval.`,
      detail: `${count} student shift record${count > 1 ? 's are' : ' is'} pending your approval.`,
      time: '25 mins ago',
      timestamp: Date.now() - 1500000,
      unread: !readIds.has('t-notif-att'),
      tone: 'warning',
      type: 'warning'
    });
  }

  if (prefs.evaluations !== false) {
    items.push({
      id: 't-notif-eval',
      category: 'evaluations',
      icon: 'star',
      title: 'DepEd Final Evaluation Grading',
      description: 'Immersion grading period is active. Please record 10-core evaluations.',
      detail: 'Immersion grading period is active. Please record 10-core evaluations.',
      time: '1 hour ago',
      timestamp: Date.now() - 3600000,
      unread: !readIds.has('t-notif-eval'),
      tone: 'success',
      type: 'success'
    });
  }

  // Include flagged attendance events
  const flaggedEvents = Array.isArray(getFlaggedAttendanceCache()) ? getFlaggedAttendanceCache() : [];
  flaggedEvents.forEach((f) => {
    items.push({
      id: `t-${f.id}`,
      category: 'attendance',
      icon: 'triangle-exclamation',
      title: `Flagged Shift: ${f.studentName || 'Student'}`,
      description: `Immersion shift on ${f.date} was flagged. Reason: ${f.reason}`,
      detail: `Flagged attendance for ${f.studentName} on ${f.date}: ${f.reason}`,
      time: 'Recent',
      timestamp: f.timestamp || Date.now(),
      unread: !readIds.has(`t-${f.id}`),
      tone: 'danger',
      type: 'danger'
    });
  });

  // Include system announcements targeted to teachers or everyone
  const annNotifs = getAnnouncementNotificationsForRole('teacher');
  annNotifs.forEach((an) => {
    an.unread = !readIds.has(an.id);
    items.push(an);
  });

  items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  return items;
}

if (typeof window !== 'undefined') {
  window.getTeacherLiveNotifications = getTeacherLiveNotifications;
  window.getTeacherNotificationPreferences = getTeacherNotificationPreferences;
  window.getTeacherReadNotificationIds = getTeacherReadNotificationIds;
  window.setTeacherNotificationReadState = setTeacherNotificationReadState;
}

// -------------------------------------------------------------
// Unified Database Sync Client
// -------------------------------------------------------------

let isSyncingTeacherData = false;
let lastTeacherSyncTime = 0;
let teacherSyncSeq = 0;

export function bumpTeacherSyncSeq() {
  teacherSyncSeq += 1;
  return teacherSyncSeq;
}

export function syncTeacherDataFromDatabase(currentUser, force = false) {
  const now = Date.now();
  if (!force && (isSyncingTeacherData || (now - lastTeacherSyncTime < 15000))) {
    return Promise.resolve();
  }
  const mySyncSeq = ++teacherSyncSeq;
  isSyncingTeacherData = true;
  lastTeacherSyncTime = now;

  let sessionUser = {};
  try { sessionUser = JSON.parse(sessionStorage.getItem('user') || '{}'); } catch(e) {}
  const resolvedTeacher = currentUser || window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || sessionUser;
  if (typeof window !== 'undefined' && resolvedTeacher && resolvedTeacher.username) {
    window.__teacherActiveUser = resolvedTeacher;
  }

  const teacherUser = String(resolvedTeacher?.username || '').trim();
  const teacherUserLower = teacherUser.toLowerCase();
  const teacherId = resolvedTeacher?.id || resolvedTeacher?.userId || resolvedTeacher?.dbId || '';
  const teacherName = resolvedTeacher?.displayName || resolvedTeacher?.fullName || resolvedTeacher?.full_name || '';
  const teacherRole = String(resolvedTeacher?.role || 'teacher').toLowerCase();
  const teacherSubRole = String(resolvedTeacher?.subRole || resolvedTeacher?.sub_role || '').toLowerCase();
  const isStrictMonitor = isMonitorRoleUser(resolvedTeacher);
  const teacherSection = String(resolvedTeacher?.sectionAssignment || resolvedTeacher?.section || resolvedTeacher?.advisorySection || '').trim().toLowerCase();
  const teacherTrack = String(resolvedTeacher?.track || resolvedTeacher?.strand || '').trim().toLowerCase();
  const teacherQuery = `?teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(teacherId)}&teacher_name=${encodeURIComponent(teacherName)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}&actorSubRole=${encodeURIComponent(teacherSubRole)}&actorId=${encodeURIComponent(teacherId)}&_t=${now}`;

  for (const name of DUMMY_NAMES) {
    delete studentProfiles[name];
  }

  // 1. Sync Assigned Students from MySQL for this Teacher / Monitor
  const pStudents = fetch(getApiEndpoint(`api/students.php${teacherQuery}`), { cache: 'no-store', credentials: 'include' }).then(r => r.json()).then(res => {
    if (mySyncSeq !== teacherSyncSeq) return;
    if (res.success && Array.isArray(res.data)) {
      let changed = false;
      const dbNames = new Set(res.data.map(s => (s.full_name || s.fullName || '').trim().toLowerCase()).filter(Boolean));

      // Prune deleted or reassigned students that no longer belong to this viewer's DB scope
      for (const k of Object.keys(studentProfiles)) {
        if (!k || isDummyStudent(null, k)) continue;
        const prof = studentProfiles[k]?.profile || {};
        const profTrack = String(prof.track || prof.strand || '').trim().toLowerCase().replace(/\s+/g, '');
        const tTrackNorm = teacherTrack.replace(/\s+/g, '');
        const matchesTrackSection = teacherSection && String(prof.section || '').trim().toLowerCase() === teacherSection && (!tTrackNorm || !profTrack || profTrack === tTrackNorm);
        const isMyMonitorStudent = doesStudentMatchMonitor(prof, resolvedTeacher);
        const matchesCreatorOrSection = !isStrictMonitor && (
          (prof.teacherUsername && prof.teacherUsername.toLowerCase() === teacherUserLower)
          || (teacherId && prof.teacherId && Number(prof.teacherId) === Number(teacherId))
          || matchesTrackSection
        );
        const isMyStudent = isStrictMonitor || isMyMonitorStudent || matchesCreatorOrSection;
        if (isMyStudent && !dbNames.has(k.trim().toLowerCase())) {
          delete studentProfiles[k];
          changed = true;
        }
      }

      res.data.forEach(s => {
        const name = s.full_name || s.fullName;
        if (name && !isDummyStudent(s.username, name)) {
          if (!studentProfiles[name]) {
            changed = true;
            studentProfiles[name] = {
              profile: {},
              hours: 0,
              documents: [],
              portalAccount: null
            };
          }
          const prof = studentProfiles[name].profile || {};
          const prevSnapshot = JSON.stringify([
            prof.id || '',
            prof.userId || '',
            prof.lrn || '',
            prof.track || '',
            prof.section || '',
            prof.schoolYear || '',
            prof.company || '',
            prof.email || '',
            prof.photo || '',
            prof.teacherUsername || '',
            prof.teacherId || '',
            prof.supervisorUsername || '',
            prof.supervisorId || '',
            prof.monitorUsername || '',
            prof.monitorId || '',
            prof.monitorName || '',
            Boolean(prof.hasAccount),
            Boolean(prof.evaluationEligible),
            (prof.evaluationMissing || []).join('|'),
            Number(studentProfiles[name]?.hours || 0),
            Boolean(studentProfiles[name].portalAccount?.active),
            studentProfiles[name].portalAccount?.username || ''
          ]);
          prof.id = s.id || prof.id;
          prof.userId = s.user_id || null;
          prof.fullName = name;
          prof.lrn = s.lrn || prof.lrn || '';
          prof.track = s.track || s.strand || prof.track || 'TVL-ICT';
          prof.strand = s.strand || s.track || prof.strand || 'TVL-ICT';
          prof.section = s.section || prof.section || 'A';
          prof.schoolYear = s.school_year || prof.schoolYear || '2026-2027';
          prof.company = s.company_assignment || 'Not assigned';
          const rawContact = s.contact_number || s.sis_cellphone || '';
          const existingContact = (prof.contact && !prof.contact.includes('@')) ? prof.contact : '';
          const validContact = (rawContact && !rawContact.includes('@')) ? rawContact : existingContact;
          prof.contact = validContact;
          prof.contactNumber = validContact;
          prof.email = s.email || (prof.contact && prof.contact.includes('@') ? prof.contact : (prof.email || ''));
          prof.photo = s.photo || s.face_photo || '';
          prof.facePhoto = s.face_photo || '';
          prof.dob = s.dob || prof.dob || '';
          prof.gender = s.gender || prof.gender || '';
          prof.address = s.address || s.sis_address || prof.address || '';
          prof.guardian = s.guardian || s.sis_guardian || prof.guardian || '';
          prof.guardianContact = s.guardian_contact || prof.guardianContact || '';
          prof.hasInfoSheet = !!(s.has_info_sheet || s.sis_id);
          prof.sisId = s.sis_id || prof.sisId;
          prof.teacherId = s.teacher_id || null;
          prof.teacherUsername = s.teacher_username || '';
          prof.teacherName = s.teacher_name || '';
          if (!isStrictMonitor) {
            prof._syncedForTeacher = teacherUserLower;
            prof._syncedForTeacherId = Number(teacherId || 0);
          }
          prof.supervisorId = s.supervisor_id || null;
          prof.supervisorUsername = s.supervisor_username || '';
          prof.supervisorName = s.supervisor_name || '';
          prof.monitorId = s.monitor_id || null;
          prof.monitorUsername = s.monitor_username || '';
          prof.monitorName = s.monitor_name || '';
          prof.evaluationEligible = s.evaluationEligible !== undefined ? Boolean(s.evaluationEligible) : Boolean(prof.evaluationEligible);
          prof.evaluationMissing = Array.isArray(s.evaluationMissing) ? s.evaluationMissing : (Array.isArray(prof.evaluationMissing) ? prof.evaluationMissing : []);
          prof.evaluationChecklist = s.evaluationChecklist || prof.evaluationChecklist || null;
          const syncedHours = Number(s.hoursRendered ?? s.hours_rendered ?? s.evaluationChecklist?.hoursRendered ?? studentProfiles[name].hours ?? 0) || 0;
          studentProfiles[name].hours = Math.round(syncedHours * 100) / 100;
          prof.hoursRendered = studentProfiles[name].hours;
          prof.hasAccount = !!(s.user_id && s.portal_username);
          prof.portalUsername = s.portal_username || '';
          studentProfiles[name].profile = prof;

          if (s.user_id && s.portal_username) {
            studentProfiles[name].portalAccount = { 
              active: true, 
              username: s.portal_username || (s.email || name).split('@')[0] 
            };
          } else {
            studentProfiles[name].portalAccount = null;
          }
          const nextSnapshot = JSON.stringify([
            prof.id || '',
            prof.userId || '',
            prof.lrn || '',
            prof.track || '',
            prof.section || '',
            prof.schoolYear || '',
            prof.company || '',
            prof.email || '',
            prof.photo || '',
            prof.teacherUsername || '',
            prof.teacherId || '',
            prof.supervisorUsername || '',
            prof.supervisorId || '',
            prof.monitorUsername || '',
            prof.monitorId || '',
            prof.monitorName || '',
            Boolean(prof.hasAccount),
            Boolean(prof.evaluationEligible),
            (prof.evaluationMissing || []).join('|'),
            Number(studentProfiles[name]?.hours || 0),
            Boolean(studentProfiles[name].portalAccount?.active),
            studentProfiles[name].portalAccount?.username || ''
          ]);
          if (prevSnapshot !== nextSnapshot) {
            changed = true;
          }
        }
      });
      const myProfiles = {};
      for (const k of Object.keys(studentProfiles)) {
        const prof = studentProfiles[k]?.profile;
        if (!prof) continue;
        if (isStrictMonitor) {
          if (doesStudentMatchMonitor(prof, resolvedTeacher)) {
            myProfiles[k] = studentProfiles[k];
          }
          continue;
        }
        if (
          (prof.teacherUsername && prof.teacherUsername.toLowerCase() === teacherUserLower)
          || (teacherId && prof.teacherId && Number(prof.teacherId) === Number(teacherId))
          || doesStudentMatchMonitor(prof, resolvedTeacher)
          || dbNames.has(String(k || '').trim().toLowerCase())
        ) {
          myProfiles[k] = studentProfiles[k];
        }
      }
      try {
        localStorage.setItem(`capstone_teacher_synced_students_${teacherUserLower}`, JSON.stringify(myProfiles));
      } catch (e) {
        try {
          const compactProfiles = {};
          for (const [k, v] of Object.entries(myProfiles)) {
            const p = v?.profile || {};
            compactProfiles[k] = {
              ...v,
              profile: {
                ...p,
                photo: (typeof p.photo === 'string' && p.photo.length > 2048) ? '' : p.photo,
                facePhoto: (typeof p.facePhoto === 'string' && p.facePhoto.length > 2048) ? '' : p.facePhoto
              }
            };
          }
          localStorage.setItem(`capstone_teacher_synced_students_${teacherUserLower}`, JSON.stringify(compactProfiles));
        } catch (e2) {}
      }
      if (changed) {
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }
    }
  }).catch(() => {});

  // 2. Sync DTR Records from MySQL for this Teacher's / Monitor's Assigned Students
  const pDtr = fetch(getApiEndpoint(`api/dtr.php${teacherQuery}`)).then(r => r.json()).then(res => {
    const dtrRows = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.data?.records) ? res.data.records : null);
    if (res?.success && Array.isArray(dtrRows)) {
      const scopedStorageKey = teacherUser ? `${ATTENDANCE_RECORDS_KEY}_${teacherUser}` : '';
      const prevRaw = localStorage.getItem(ATTENDANCE_RECORDS_KEY) || '';
      const prevScopedRaw = scopedStorageKey ? (localStorage.getItem(scopedStorageKey) || '') : '';
      const existingRecords = getAttendanceRecords(resolvedTeacher);
      const existingById = new Map(existingRecords.map(r => [String(r.id), r]));
      const dbIds = new Set();
      let records = [];
      dtrRows.forEach(dbRec => {
        if (isDummyStudent(dbRec.username, dbRec.studentName || dbRec.student_name)) return;
        dbIds.add(String(dbRec.id));
        const prevRec = existingById.get(String(dbRec.id)) || {};
        const rawStatus = dbRec.status ? (dbRec.status.charAt(0).toUpperCase() + dbRec.status.slice(1)) : 'Present';
        const lateReason = dbRec.late_reason || dbRec.lateReason || null;
        const remarksText = String(dbRec.remarks || '');
        const parsedEarlyMatch = remarksText.match(/\bEarly Leave:\s*([^|\r\n]+)/i);
        const earlyLeaveReason = (dbRec.earlyLeaveReason || dbRec.early_leave_reason || (parsedEarlyMatch ? parsedEarlyMatch[1].trim() : '') || '').trim() || null;
        const isEarlyLeave = Boolean(dbRec.earlyLeave || dbRec.early_leave || earlyLeaveReason || /\bEarly Leave\b/i.test(remarksText));
        const isRecVerified = String(dbRec.teacherStatus || dbRec.teacher_status || '').toLowerCase() === 'verified' || ['approved', 'excused', 'make-up completed'].includes(rawStatus.toLowerCase());
        const normalizedStatus = (lateReason && !isRecVerified)
          ? 'Late'
          : (isRecVerified && rawStatus.toLowerCase() === 'late' ? 'Present' : rawStatus);
        const formatted = {
          id: dbRec.id,
          studentName: dbRec.studentName || dbRec.student_name,
          username: dbRec.username,
          lrn: dbRec.lrn || null,
          companyName: dbRec.companyName || dbRec.company_name,
          date: dbRec.date || dbRec.shift_date,
          timeIn: dbRec.timeIn || dbRec.time_in,
          timeOut: dbRec.timeOut || dbRec.time_out,
          totalDuration: dbRec.totalDuration || dbRec.total_duration,
          hours: Number(dbRec.hoursRendered || dbRec.hours_rendered || 0),
          hoursRendered: Number(dbRec.hoursRendered || dbRec.hours_rendered || 0),
          locationIn: dbRec.locationIn || dbRec.location_in || 'Location unavailable',
          locationOut: dbRec.locationOut || dbRec.location_out || null,
          verificationMethod: dbRec.verificationMethod || dbRec.verification_method || 'standard',
          status: normalizedStatus,
          verified: isRecVerified,
          teacherStatus: dbRec.teacherStatus || dbRec.teacher_status || 'pending',
          supervisorStatus: dbRec.supervisorStatus || dbRec.supervisor_status || 'pending',
          reason: lateReason || dbRec.reason || dbRec.absenceReason || null,
          absenceReason: dbRec.absenceReason || dbRec.absence_reason || null,
          makeUpLocation: dbRec.makeUpLocation || dbRec.make_up_location || null,
          lateReason: lateReason,
          earlyLeave: isEarlyLeave,
          earlyLeaveReason: earlyLeaveReason,
          remarks: remarksText,
          schoolYear: dbRec.schoolYear || dbRec.school_year || '',
          teacherId: dbRec.teacherId ?? dbRec.teacher_id ?? prevRec.teacherId ?? null,
          teacherUsername: dbRec.teacherUsername ?? dbRec.teacher_username ?? prevRec.teacherUsername ?? '',
          syncedForTeacher: teacherUserLower
        };
        records.push({ ...prevRec, ...formatted });
      });
      existingRecords.forEach(r => {
        if (!dbIds.has(String(r.id)) && !/^\d+$/.test(String(r.id || '')) && (r.offlinePending || r.isLocalUnsynced)) {
          records.push({ ...r, syncedForTeacher: teacherUserLower });
        }
      });
      records = records.filter(r => !isDummyStudent(r.username, r.studentName) && !isWeekendAutoAbsentRecord(r));
      const nextRaw = JSON.stringify(records);
      localStorage.setItem(ATTENDANCE_RECORDS_KEY, nextRaw);
      if (scopedStorageKey) {
        localStorage.setItem(scopedStorageKey, nextRaw);
      }
      if (nextRaw !== prevRaw || (scopedStorageKey && nextRaw !== prevScopedRaw)) {
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      }
    }
  }).catch(() => {});

  // 3. Sync Daily Journals from MySQL for this Teacher's Assigned Students
  const pReports = fetch(getApiEndpoint(`api/reports.php${teacherQuery}`)).then(r => r.json()).then(res => {
    if (res.success && Array.isArray(res.data)) {
      const scopedJournalKey = teacherUserLower ? `${JOURNALS_KEY}_${teacherUserLower}` : JOURNALS_KEY;
      const prevRaw = localStorage.getItem(scopedJournalKey) || '';
      let journals = [];
      res.data.forEach(dbJ => {
        if (isDummyStudent(dbJ.username, dbJ.studentName || dbJ.student_name)) return;
        const formatted = {
          id: dbJ.id,
          studentName: dbJ.studentName || dbJ.student_name,
          username: dbJ.username,
          companyName: dbJ.companyName || dbJ.company_name,
          date: dbJ.date || dbJ.journal_date,
          dayNumber: dbJ.dayNumber || dbJ.day_number || null,
          timeIn: dbJ.timeIn || dbJ.time_in || '',
          timeOut: dbJ.timeOut || dbJ.time_out || '',
          hoursRendered: dbJ.hoursRendered ?? dbJ.hours_rendered ?? 0,
          tasksCompleted: dbJ.tasksCompleted || dbJ.tasks_completed,
          skillsApplied: dbJ.skillsApplied || dbJ.skills_applied,
          problemsEncountered: dbJ.problemsEncountered || dbJ.problems_encountered || '',
          solutionsApplied: dbJ.solutionsApplied || dbJ.solutions_applied || '',
          reflection: dbJ.reflection,
          photoAttachments: dbJ.photoAttachments || dbJ.photo_attachments || null,
          supervisorRemarks: dbJ.supervisorRemarks || dbJ.supervisor_remarks,
          teacherRemarks: dbJ.teacherRemarks || dbJ.teacher_remarks,
          status: dbJ.status || 'pending',
          schoolYear: dbJ.schoolYear || dbJ.school_year || '',
          createdAt: dbJ.createdAt || dbJ.created_at || '',
          syncedForTeacher: teacherUserLower
        };
        journals.push(formatted);
      });
      const nextRaw = JSON.stringify(journals);
      localStorage.setItem(JOURNALS_KEY, nextRaw);
      if (scopedJournalKey !== JOURNALS_KEY) {
        localStorage.setItem(scopedJournalKey, nextRaw);
      }
      if (nextRaw !== prevRaw) {
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      }
    }
  }).catch(() => {});

  // 4. Sync Evaluations from MySQL for this Teacher's Assigned Students
  const pEvals = fetch(getApiEndpoint(`api/evaluations.php${teacherQuery}`)).then(r => r.json()).then(res => {
    if (res.success && Array.isArray(res.data)) {
      const evals = {};
      res.data.forEach(dbEv => {
        const name = dbEv.studentName || dbEv.student_name;
        if (name && !isDummyStudent(dbEv.username, name)) {
          evals[name] = {
            id: dbEv.id,
            studentName: name,
            username: dbEv.username,
            companyName: dbEv.companyName || dbEv.company_name,
            supervisorScore: parseFloat(dbEv.supervisorScore || 0),
            teacherScore: parseFloat(dbEv.teacherScore || 0),
            finalGrade: parseFloat(dbEv.finalGrade || 0),
            status: dbEv.status || 'completed',
            remarks: dbEv.remarks || '',
            schoolYear: dbEv.schoolYear || dbEv.school_year || '',
            updatedAt: dbEv.updatedAt || dbEv.updated_at || ''
          };
        }
      });
      localStorage.setItem(STUDENT_EVALUATIONS_KEY, JSON.stringify(evals));
    }
  }).catch(() => {});

  // 5. Sync Transfer Requests from MySQL
  const pTransfers = fetch(getApiEndpoint('api/transfers.php')).then(r => r.json()).then(res => {
    if (res.success && Array.isArray(res.data) && res.data.length > 0) {
      let transfers = getTransferRequests();
      res.data.forEach(dbTr => {
        if (isDummyStudent(dbTr.username, dbTr.studentName || dbTr.student_name)) return;
        const idx = transfers.findIndex(t => String(t.id) === String(dbTr.id));
        const formatted = {
          id: dbTr.id,
          studentName: dbTr.studentName || dbTr.student_name,
          username: dbTr.username,
          currentCompany: dbTr.currentCompany || dbTr.current_company,
          newCompany: dbTr.newCompany || dbTr.requested_company,
          reason: dbTr.reason,
          justification: dbTr.justification,
          status: dbTr.status ? (dbTr.status.charAt(0).toUpperCase() + dbTr.status.slice(1)) : 'Pending',
          remarks: dbTr.remarks || '',
          schoolYear: dbTr.schoolYear || dbTr.school_year || '',
          createdAt: dbTr.createdAt || dbTr.created_at
        };
        if (idx >= 0) {
          transfers[idx] = { ...transfers[idx], ...formatted };
        } else {
          transfers.push(formatted);
        }
      });
      transfers = transfers.filter(t => !isDummyStudent(t.username, t.studentName));
      localStorage.setItem(TRANSFER_REQUESTS_KEY, JSON.stringify(transfers));
    }
  }).catch(() => {});

  // 6. Sync Student File Submissions for this Teacher from MySQL
  const pFiles = fetch(getApiEndpoint(`api/files.php${teacherQuery}`)).then(r => r.json()).then(res => {
    if (res.success && Array.isArray(res.data)) {
      const prevRaw = localStorage.getItem(`capstone_teacher_files_${teacherUser}`) || '';
      const nextRaw = JSON.stringify(res.data);
      window.__teacherLiveFiles = res.data;
      window.__teacherLiveFilesOwner = teacherUserLower;
      localStorage.setItem(`capstone_teacher_files_${teacherUser}`, nextRaw);
      if (typeof window.refreshTeacherRosterDocBadges === 'function') {
        window.refreshTeacherRosterDocBadges(res.data);
      }
      if (nextRaw !== prevRaw) {
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      }
    }
  }).catch(() => {});

  // 7. Sync Sent Announcements & Inbox System Announcements for this Teacher/Monitor from MySQL
  const pSentAnnouncements = fetch(getApiEndpoint(`api/announcements.php?sent_by_me=1&author=${encodeURIComponent(teacherUser)}`)).then(r => r.json()).then(res => {
    if (res.success && Array.isArray(res.data)) {
      window.__teacherSentAnnouncements = res.data;
    }
  }).catch(() => {});

  if (typeof window !== 'undefined' && window.__lastTeacherAnnsOwner !== teacherUserLower) {
    window.__lastTeacherAnnsOwner = teacherUserLower;
    window.__lastTeacherInboxAnnsJson = '';
    window.__lastTeacherAllAnnsJson = '';
  }

  const pInboxAnnouncements = Promise.all([
    getAllAnnouncements(resolvedTeacher).catch(() => null),
    getInboxAnnouncements(resolvedTeacher).catch(() => null)
  ]).then(([allAnns, inboxAnns]) => {
    let changed = false;
    const mergedInbox = Array.isArray(inboxAnns) && inboxAnns.length > 0
      ? inboxAnns
      : (Array.isArray(allAnns) ? allAnns : (Array.isArray(inboxAnns) ? inboxAnns : null));
    if (Array.isArray(mergedInbox)) {
      const nextRaw = JSON.stringify(mergedInbox);
      if (window.__lastTeacherInboxAnnsJson !== nextRaw) {
        window.__lastTeacherInboxAnnsJson = nextRaw;
        changed = true;
      }
      window.__studentInboxAnnouncements = mergedInbox;
    }
    if (Array.isArray(allAnns)) {
      const nextAllRaw = JSON.stringify(allAnns);
      if (window.__lastTeacherAllAnnsJson !== nextAllRaw) {
        window.__lastTeacherAllAnnsJson = nextAllRaw;
        changed = true;
      }
    }
    if (typeof window !== 'undefined') {
      window.__teacherDashAnnsLoadedFor = teacherUserLower;
      if (typeof window.syncNotificationBell === 'function') {
        window.syncNotificationBell();
      }
      const emptyDashBox = typeof document !== 'undefined' && document.getElementById('teacherDashboardAnnouncementsEmpty');
      if (changed || (emptyDashBox && Array.isArray(mergedInbox) && mergedInbox.length > 0)) {
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      }
    }
  }).catch(() => {});

    // 8. Sync Custom Teacher Activities from MySQL (scoped per teacher username + ID)
  const actQs = new URLSearchParams({ include_hidden: '1', _t: String(Date.now()) });
  if (teacherUser) actQs.set('actorUsername', teacherUser);
  if (resolvedTeacher?.role) actQs.set('actorRole', resolvedTeacher.role);
  if (teacherId) actQs.set('actorId', String(teacherId));
  const scopedActKey = (teacherUser || teacherId)
    ? `teacher_custom_activities_list_${String(teacherUser || 'user').trim().toLowerCase()}_${String(teacherId || 0).trim()}`
    : '';
  try { localStorage.removeItem('teacher_custom_activities_list'); } catch (e) {}
  const pCustomActs = fetch(getApiEndpoint(`api/teacher-activities.php?${actQs.toString()}`), { credentials: 'include' }).then(r => r.json()).then(res => {
    if (!scopedActKey) return;
    if (res && res.success && Array.isArray(res.data?.activities)) {
      try {
        localStorage.setItem(scopedActKey, JSON.stringify(res.data.activities));
      } catch (e) {}
    } else if (res && res.success) {
      try {
        localStorage.setItem(scopedActKey, JSON.stringify([]));
      } catch (e) {}
    }
  }).catch(() => {});

  return Promise.allSettled([pStudents, pDtr, pReports, pEvals, pTransfers, pFiles, pSentAnnouncements, pInboxAnnouncements, pCustomActs]).finally(() => {
    isSyncingTeacherData = false;
  });
}


export function getTeacherAdvisoryStudentNames(currentUser) {
  let sessionUser = {};
  try { sessionUser = JSON.parse(sessionStorage.getItem('user') || '{}'); } catch(e) {}
  const activeUser = currentUser || window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || sessionUser;
  const teacherUser = String(activeUser.username || '').toLowerCase();
  const teacherId = Number(activeUser.id || activeUser.userId || activeUser.dbId || 0);
  const teacherName = String(activeUser.displayName || activeUser.fullName || activeUser.full_name || '').toLowerCase();
  const isStrictMonitor = isMonitorRoleUser(activeUser);
  const teacherSection = String(activeUser.sectionAssignment || activeUser.section || activeUser.advisorySection || '').trim().toLowerCase();
  const teacherTrack = String(activeUser.track || activeUser.strand || '').trim().toLowerCase();

  for (const name of DUMMY_NAMES) {
    delete studentProfiles[name];
  }

  // Load cached synced profiles for instant synchronous render
  if (teacherUser) {
    try {
      const rawCache = localStorage.getItem(`capstone_teacher_synced_students_${teacherUser}`);
      if (rawCache) {
        const cached = JSON.parse(rawCache);
        for (const [cName, cData] of Object.entries(cached)) {
          if (isDummyStudent(null, cName)) continue;
          if (isStrictMonitor && !doesStudentMatchMonitor(cData?.profile, activeUser)) continue;
          if (!studentProfiles[cName]) {
            studentProfiles[cName] = cData;
          } else if (cData?.profile) {
            studentProfiles[cName].profile = { ...cData.profile, ...studentProfiles[cName].profile };
          }
        }
      }
    } catch (e) {}
  }

  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {
    liveUsers = [];
  }

  const isMatchingTeacher = (p) => {
    if (!p) return false;
    if (isStrictMonitor) {
      return doesStudentMatchMonitor(p, activeUser);
    }
    if ((teacherUser && p._syncedForTeacher === teacherUser) || (teacherId > 0 && Number(p._syncedForTeacherId) === teacherId)) {
      return true;
    }
    const pUser = String(p.teacherUsername || p.teacher_username || '').toLowerCase();
    const pId = Number(p.teacherId || p.teacher_id || 0);
    const pName = String(p.teacherName || p.teacher_name || '').toLowerCase();
    const pSection = String(p.section || '').trim().toLowerCase();
    const pTrack = String(p.track || p.strand || '').trim().toLowerCase();

    if (teacherUser && pUser && pUser === teacherUser) return true;
    if (teacherId > 0 && pId > 0 && pId === teacherId) return true;
    if (!pUser && !pId && teacherName && pName && pName === teacherName) return true;
    if (doesStudentMatchMonitor(p, activeUser)) return true;
    // Only fall back to section match if the student is not explicitly assigned to a different adviser
    const hasDifferentExplicitAdviser =
      (pUser && teacherUser && pUser !== teacherUser) ||
      (pId > 0 && teacherId > 0 && pId !== teacherId);
    if (!hasDifferentExplicitAdviser && teacherSection && pSection && pSection === teacherSection) {
      const normT = teacherTrack.replace(/\s+/g, '');
      const normP = pTrack.replace(/\s+/g, '');
      if (!normT || !normP || normP === normT) return true;
    }
    return false;
  };

  const profileNames = Object.keys(studentProfiles).filter(name => {
    if (!name || isDummyStudent(null, name)) return false;
    const prof = studentProfiles[name]?.profile || {};
    return isMatchingTeacher(prof);
  });

  const userNames = liveUsers.filter(u => {
    const uFullName = u.fullName || u.full_name;
    const syncedProf = uFullName && studentProfiles[uFullName]?.profile;
    if (syncedProf) {
      return isMatchingTeacher(syncedProf);
    }
    return isMatchingTeacher(u);
  }).map(u => u.fullName || u.full_name).filter(name => name && !isDummyStudent(null, name));

  const names = Array.from(new Set([...profileNames, ...userNames]));

  return names;
}

export function hasStudentAccount(studentName, liveUsers = null) {
  if (!studentName) return false;
  const sNorm = String(studentName).toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  if (!liveUsers) {
    try {
      liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
        String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
      );
    } catch (e) {
      liveUsers = [];
    }
  }
  const foundUser = liveUsers.some(u => {
    const uFull = String(u.fullName || u.full_name || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
    const uName = String(u.username || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
    return uFull === sNorm || uName === sNorm;
  });
  if (foundUser) return true;
  const prof = studentProfiles[studentName];
  if (prof?.portalAccount?.active) return true;
  if (prof?.profile?.userId || prof?.profile?.hasAccount) return true;
  return false;
}

export function getTeacherAdvisoryStudentsWithAccounts(currentUser) {
  const allNames = getTeacherAdvisoryStudentNames(currentUser);
  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {
    liveUsers = [];
  }
  return allNames.filter(name => hasStudentAccount(name, liveUsers));
}

export function calcStudentDocsCompliance(studentName, filesList = [], matchedUser = null, prof = {}) {
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const sNorm = norm(studentName);
  const uNorm = matchedUser ? norm(matchedUser.username || matchedUser.id) : '';
  const emailNorm = norm(prof?.email || matchedUser?.email || '');
  const targetId = String(prof?.id || prof?.studentId || prof?.student_id || matchedUser?.student_id || matchedUser?.studentProfileId || matchedUser?.id || '');
  const safeFiles = Array.isArray(filesList) && filesList.length > 0 ? filesList : (Array.isArray(window.__teacherLiveFiles) ? window.__teacherLiveFiles : []);

  const reqDocs = [
    'Application Letter',
    'Resume',
    'Barangay Clearance',
    'Police Clearance',
    "Mayor's Clearance",
    'Medical Certificate',
    'Parent Consent',
    'Industry Assignment'
  ];

  const matched = safeFiles.filter(f => {
    const fName = norm(f.studentName || f.student_name);
    const fUser = norm(f.userId || f.user_id || f.username);
    const fStudentId = String(f.studentId || f.student_id || '');

    if (targetId && fStudentId && fStudentId === targetId) return true;
    if (sNorm && fName && fName === sNorm) return true;
    if (uNorm && fUser && fUser === uNorm) return true;
    if (emailNorm && (fUser === emailNorm || fName === emailNorm)) return true;
    if (sNorm && fUser && fUser === sNorm) return true;

    return false;
  });

  const docRows = reqDocs.map(docName => {
    const dNorm = norm(docName);
    const matches = matched.filter(f => {
      const fDoc = norm(f.documentName || f.document_name || f.category);
      return fDoc === dNorm ||
        (dNorm === 'mayorsclearance' && fDoc.includes('mayor')) ||
        (dNorm === 'parentconsent' && fDoc.includes('parent')) ||
        (dNorm === 'preimmersionactivities' && (fDoc.includes('preimmersion') || fDoc.includes('activities'))) ||
        (dNorm === 'industryassignment' && (fDoc.includes('industry') || fDoc.includes('assignment')));
    });
    matches.sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0) || (Number(b.id) || 0) - (Number(a.id) || 0));
    return { docName, match: matches[0] || null };
  });

  const activeDocs = docRows.map(r => r.match).filter(Boolean);
  const approvedDocs = activeDocs.filter(d => String(d.status || '').toLowerCase() === 'approved').length;
  const pendingDocs = activeDocs.filter(d => {
    const st = String(d.status || '').toLowerCase();
    return st === 'pending' || st === 'uploaded' || !st;
  }).length;
  const returnedDocs = activeDocs.filter(d => {
    const st = String(d.status || '').toLowerCase();
    return ['rejected', 'returned', 'deficient'].includes(st);
  }).length;
  const totalDocsSubmitted = activeDocs.length;

  return {
    approvedDocs,
    pendingDocs,
    returnedDocs,
    totalDocsSubmitted,
    activeDocs
  };
}

export function hasStudentCompletedDocs(studentName, filesList = null) {
  if (!studentName) return false;
  const files = filesList || getTeacherFiles();
  const prof = studentProfiles[studentName]?.profile || {};
  const comp = calcStudentDocsCompliance(studentName, files, null, prof);
  // Immersion policy gate: Student must have all 9 required immersion documents submitted or approved
  return comp.approvedDocs >= 8 || comp.totalDocsSubmitted >= 8;
}

export function isStudentClearedForImmersion(studentName, liveUsers = null, filesList = null) {
  if (!studentName) return false;
  // Gate 1: Must have an account
  if (!hasStudentAccount(studentName, liveUsers)) return false;
  // Gate 2: Must have filled up all their documents
  return hasStudentCompletedDocs(studentName, filesList);
}

export function getTeacherAdvisoryClearedInterns(currentUser, submittedFiles = null) {
  const accountStudents = getTeacherAdvisoryStudentsWithAccounts(currentUser);
  const files = submittedFiles || getTeacherFiles(currentUser) || [];
  return accountStudents.filter(name => hasStudentCompletedDocs(name, files));
}

export function getTeacherMonitoringStudentNames(currentUser, submittedFiles = null) {
  const activeUser = resolveTeacherUser(currentUser);
  // Monitoring is strictly scoped to the assigned monitor for every role: a creating adviser
  // only sees her roster students here when she is also their assigned monitor.
  return getTeacherAdvisoryStudentNames(activeUser).filter(name => {
    const prof = studentProfiles[name]?.profile || {};
    return doesStudentMatchMonitor(prof, activeUser);
  });
}

export function getTeacherStudentRenderedHours(studentName, attendanceRecords = null, matchedProfile = null) {
  const normName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const targetName = normName(studentName);
  const profWrap = matchedProfile || studentProfiles[studentName] || {};
  const prof = profWrap.profile || profWrap || {};
  const targetUser = String(profWrap?.portalAccount?.username || prof.portalUsername || prof.portal_username || prof.username || '').trim().toLowerCase();
  const targetEmail = String(prof.email || '').trim().toLowerCase();
  const targetLrn = String(prof.lrn || '').trim();
  const records = Array.isArray(attendanceRecords) ? attendanceRecords : getAttendanceRecords();

  const dtrSum = records
    .filter((r) => {
      if (!r || String(r.status || '').trim().toLowerCase() === 'absent') return false;
      const rName = normName(r.studentName || r.student_name);
      const rUser = String(r.username || '').trim().toLowerCase();
      const rLrn = String(r.lrn || '').trim();
      return (targetName && rName === targetName)
        || (targetUser && rUser && rUser === targetUser)
        || (targetEmail && rUser && rUser === targetEmail)
        || (targetLrn && rLrn && rLrn === targetLrn);
    })
    .reduce((sum, r) => sum + (Number(r.hoursRendered ?? r.hours_rendered ?? r.hours ?? 0) || 0), 0);

  if (dtrSum > 0) {
    return Math.round(dtrSum * 100) / 100;
  }
  const fallbackHours = Number(profWrap?.hours ?? prof.hoursRendered ?? prof.hours_rendered ?? prof.evaluationChecklist?.hoursRendered ?? 0) || 0;
  return Math.round(fallbackHours * 100) / 100;
}


if (typeof window !== 'undefined') {
  window.addEventListener('student-profile-photo-updated', () => {
    syncTeacherDataFromDatabase(null, true);
  });
}

