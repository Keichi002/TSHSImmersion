import { getApiEndpoint } from '../../storage/apiClient.js';

export const studentState = {
  reports: [],
  attendanceRecords: [],
  openAttendance: null,
  journalView: 'management',
  journalDraft: null,
  journalEditId: null,
  journalSearch: '',
  journalStatusFilter: 'all',
  journalDateFilter: '',
  journalSort: 'newest',
  journalPage: 1,
  documentQuery: '',
  documentStatusFilter: 'all',
  documentSort: 'name',
  documentPage: 1,
  attendanceQuery: '',
  attendanceStatusFilter: 'all',
  attendanceSort: 'newest',
  attendancePage: 1,
  moduleViews: {
    'Requirements & Documents': 'uploads',
    Documents: 'uploads',
    Attendance: 'log',
    'Daily Learning Journal': 'management',
    'Accomplishment Report': 'management',
    Reports: 'management',
    Evaluations: 'teacher'
  }
};

export function getStudentStorageKey(username, key) {
  return `student_${username}_${key}`;
}

export function resetStudentState() {
  studentState.reports = [];
  studentState.attendanceRecords = [];
  studentState.openAttendance = null;
  studentState.journalView = 'management';
  studentState.journalDraft = null;
  studentState.journalEditId = null;
  studentState.journalSearch = '';
  studentState.journalStatusFilter = 'all';
  studentState.journalDateFilter = '';
  studentState.journalSort = 'newest';
  studentState.journalPage = 1;
  studentState.documentQuery = '';
  studentState.documentStatusFilter = 'all';
  studentState.documentSort = 'name';
  studentState.documentPage = 1;
  studentState.attendanceQuery = '';
  studentState.attendanceStatusFilter = 'all';
  studentState.attendanceSort = 'newest';
  studentState.attendancePage = 1;
  studentState.moduleViews = {
    'Requirements & Documents': 'uploads',
    Documents: 'uploads',
    Attendance: 'log',
    'Daily Learning Journal': 'management',
    'Accomplishment Report': 'management',
    Reports: 'management',
    Evaluations: 'teacher'
  };
  window.__studentInfoSheetComplete = false;
  window.__studentInfoSheetData = null;
  window.__studentLiveProfile = null;
  window.__studentFaceInfoCache = null;
  window.__studentReflectionText = null;
}

export function loadStudentState(currentUser) {
  const user = currentUser || window.currentUser;
  if (!user || !user.username) return;

  studentState.reports = JSON.parse(localStorage.getItem(getStudentStorageKey(user.username, 'reports')) || '[]');
  studentState.attendanceRecords = JSON.parse(localStorage.getItem(getStudentStorageKey(user.username, 'attendance')) || '[]');
  
  const savedOpen = JSON.parse(localStorage.getItem(getStudentStorageKey(user.username, 'currentAttendance')) || 'null');
  const todayStr = (typeof window.getPhilippinesDateString === 'function')
    ? window.getPhilippinesDateString()
    : ((typeof window.getPhilippinesTime === 'function')
      ? (window.getPhilippinesTime().getFullYear() + '-' + String(window.getPhilippinesTime().getMonth() + 1).padStart(2, '0') + '-' + String(window.getPhilippinesTime().getDate()).padStart(2, '0'))
      : new Date().toISOString().split('T')[0]);

  if (savedOpen && savedOpen.date === todayStr && !savedOpen.timeOut) {
    studentState.openAttendance = savedOpen;
  } else {
    studentState.openAttendance = null;
    localStorage.removeItem(getStudentStorageKey(user.username, 'currentAttendance'));
  }
  const savedViews = localStorage.getItem(getStudentStorageKey(user.username, 'moduleViews'));
  if (savedViews) {
    try {
      studentState.moduleViews = { ...studentState.moduleViews, ...JSON.parse(savedViews) };
    } catch (e) {}
  }
  const savedFiles = localStorage.getItem(getStudentStorageKey(user.username, 'files'));
  if (savedFiles) {
    try {
      window.studentFiles = JSON.parse(savedFiles);
    } catch (e) {}
  }
}

export function saveStudentState(currentUser) {
  const user = currentUser || window.currentUser;
  if (!user || !user.username) return;

  localStorage.setItem(getStudentStorageKey(user.username, 'reports'), JSON.stringify(studentState.reports));
  localStorage.setItem(getStudentStorageKey(user.username, 'attendance'), JSON.stringify(studentState.attendanceRecords));
  localStorage.setItem(getStudentStorageKey(user.username, 'currentAttendance'), JSON.stringify(studentState.openAttendance));
  if (studentState.moduleViews) {
    localStorage.setItem(getStudentStorageKey(user.username, 'moduleViews'), JSON.stringify(studentState.moduleViews));
  }
}

let studentSyncInFlight = null;
let lastStudentSyncAt = 0;

export async function syncStudentDataFromDatabase(currentUser, force = false) {
  const user = currentUser || window.currentUser;
  if (!user || !user.username) return;

  const now = Date.now();
  if (!force && (studentSyncInFlight || (now - lastStudentSyncAt < 12000))) {
    return studentSyncInFlight || Promise.resolve();
  }

  const username = user.username;
  const actorParams = `?username=${encodeURIComponent(username)}&actorUsername=${encodeURIComponent(username)}&actorRole=student&_t=${now}`;

  const run = async () => {
    lastStudentSyncAt = Date.now();
    const dtrUrl = typeof getApiEndpoint === 'function' ? getApiEndpoint(`api/dtr.php${actorParams}`) : `api/dtr.php${actorParams}`;
    const repUrl = typeof getApiEndpoint === 'function' ? getApiEndpoint(`api/reports.php${actorParams}`) : `api/reports.php${actorParams}`;
    const filesUrl = typeof getApiEndpoint === 'function' ? getApiEndpoint(`api/files.php?userId=${encodeURIComponent(username)}&actorUsername=${encodeURIComponent(username)}&actorRole=student&_t=${now}`) : `api/files.php?userId=${encodeURIComponent(username)}&actorUsername=${encodeURIComponent(username)}&actorRole=student&_t=${now}`;
    const profUrl = typeof getApiEndpoint === 'function' ? getApiEndpoint(`api/students.php?me=1&username=${encodeURIComponent(username)}&userId=${encodeURIComponent(user.id || '')}&actorUsername=${encodeURIComponent(username)}&actorRole=student&_t=${now}`) : `api/students.php?me=1&username=${encodeURIComponent(username)}&userId=${encodeURIComponent(user.id || '')}&actorUsername=${encodeURIComponent(username)}&actorRole=student&_t=${now}`;

    const pDtr = fetch(dtrUrl).then(r => (r.ok ? r.json() : null)).then((dtrJson) => {
      if (!dtrJson) return;
      const rawRecords = Array.isArray(dtrJson.data)
        ? dtrJson.data
        : (Array.isArray(dtrJson.data?.records) ? dtrJson.data.records : null);
      if (dtrJson.success && Array.isArray(rawRecords)) {
        studentState.attendanceRecords = rawRecords.map(d => ({
          id: d.id,
          dbId: d.id,
          date: d.date || d.shiftDate || d.shift_date,
          timeIn: d.timeIn || d.time_in,
          timeOut: d.timeOut || d.time_out,
          hours: Number(d.hoursRendered || d.hours_rendered || d.hours || 0),
          hoursRendered: Number(d.hoursRendered || d.hours_rendered || d.hours || 0),
          locationIn: d.locationIn || d.location_in || 'Location unavailable',
          locationOut: d.locationOut || d.location_out || null,
          verificationMethod: d.verificationMethod || d.verification_method || 'standard',
          status: d.status ? (d.status.charAt(0).toUpperCase() + d.status.slice(1)) : 'Present',
          lateReason: d.lateReason || d.late_reason || null,
          reason: d.lateReason || d.late_reason || null,
          earlyLeave: Boolean(d.earlyLeave || d.early_leave),
          earlyLeaveReason: d.earlyLeaveReason || d.early_leave_reason || null,
          remarks: d.remarks || '',
          teacherStatus: d.teacherStatus || d.teacher_status || 'pending',
          supervisorStatus: d.supervisorStatus || d.supervisor_status || 'pending',
          verified: d.teacherStatus === 'verified' || d.supervisorStatus === 'approved' || String(d.status || '').toLowerCase() === 'approved'
        }));
        saveStudentState(user);

        const todayStr = (typeof window.getPhilippinesDateString === 'function')
          ? window.getPhilippinesDateString()
          : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
        const openRec = studentState.attendanceRecords.find(r => (r.date === todayStr || String(r.timeIn || '').startsWith(todayStr)) && !r.timeOut && r.timeIn);
        studentState.openAttendance = openRec || null;
        saveStudentState(user);
      }
    }).catch((e) => console.warn('[syncStudentData] DTR fetch error:', e));

    const pRep = fetch(repUrl).then(r => (r.ok ? r.json() : null)).then((repJson) => {
      if (repJson && repJson.success && Array.isArray(repJson.data)) {
        studentState.reports = repJson.data.map(r => ({
          id: r.id,
          date: r.date,
          dayNumber: r.dayNumber,
          timeIn: r.timeIn,
          timeOut: r.timeOut,
          hoursRendered: r.hoursRendered,
          tasksCompleted: r.tasksCompleted,
          skillsApplied: r.skillsApplied,
          problemsEncountered: r.problemsEncountered,
          solutionsApplied: r.solutionsApplied,
          reflection: r.reflection,
          photoAttachments: r.photoAttachments,
          captions: r.captions,
          supervisorRemarks: r.supervisorRemarks,
          teacherRemarks: r.teacherRemarks,
          status: r.status || 'pending',
          createdAt: r.createdAt
        }));
        saveStudentState(user);
      }
    }).catch((e) => console.warn('[syncStudentData] Journals fetch error:', e));

    const pFiles = fetch(filesUrl).then(r => (r.ok ? r.json() : null)).then((filesJson) => {
      if (filesJson && filesJson.success && Array.isArray(filesJson.data)) {
        window.studentFiles = filesJson.data;
        localStorage.setItem(getStudentStorageKey(user.username, 'files'), JSON.stringify(filesJson.data));
      }
    }).catch((e) => console.warn('[syncStudentData] Files fetch error:', e));

    const pProf = fetch(profUrl).then(r => (r.ok ? r.json() : null)).then((profJson) => {
      if (profJson && profJson.success && Array.isArray(profJson.data) && profJson.data.length > 0) {
        const sp = profJson.data[0];
        const comp = sp.company_assignment || sp.companyAssignment || sp.company_name || '';
        const hasComp = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
        if (sp.shift_start_time || sp.shiftStartTime) {
          user.shiftStartTime = sp.shift_start_time || sp.shiftStartTime;
        }
        if (sp.shift_end_time || sp.shiftEndTime) {
          user.shiftEndTime = sp.shift_end_time || sp.shiftEndTime;
        }
        if (hasComp) {
          user.companyAssignment = comp;
          user.company = comp;
          user.placement_status = 'assigned';
          user.placementStatus = 'assigned';
          if (user.config?.sections?.Profile) {
            const pSec = user.config.sections.Profile;
            pSec.company = comp;
            pSec.companyAddress = sp.company_address || sp.companyAddress || pSec.companyAddress || '';
            pSec.industrySector = sp.industry_sector || sp.industrySector || sp.sector || pSec.industrySector || '';
            pSec.companyContact = sp.company_contact || sp.companyContact || sp.company_email || pSec.companyContact || '';
            pSec.workplaceSupervisor = sp.workplace_supervisor || sp.workplaceSupervisor || sp.supervisor_name || sp.supervisorName || sp.company_contact_person || sp.companyContactPerson || pSec.workplaceSupervisor || '';
            pSec.supervisorContact = sp.supervisor_contact || sp.supervisorContact || sp.supervisor_email || sp.supervisorEmail || sp.company_contact || sp.companyContact || pSec.supervisorContact || '';
            pSec.coordinator = sp.teacher_name || sp.teacherName || pSec.coordinator || '';
            pSec.teacherAdviser = sp.teacher_name || sp.teacherName || pSec.teacherAdviser || '';
            pSec.jobTitle = sp.job_title || sp.jobTitle || pSec.jobTitle || '';
            pSec.jobDescription = sp.job_description || sp.jobDescription || pSec.jobDescription || '';
            pSec.shiftStartTime = sp.shift_start_time || sp.shiftStartTime || pSec.shiftStartTime || '';
            pSec.shiftEndTime = sp.shift_end_time || sp.shiftEndTime || pSec.shiftEndTime || '';
          }
          if (user.config?.sections?.Dashboard) {
            user.config.sections.Dashboard.assignedIndustry = comp;
            user.config.sections.Dashboard.assignedCoordinator = sp.teacher_name || sp.teacherName || user.config.sections.Dashboard.assignedCoordinator || '';
          }
        } else {
          user.placement_status = 'unassigned';
          user.placementStatus = 'unassigned';
        }
        window.__studentLiveProfile = Object.assign({ portal_username: username, user_id: user.id }, sp);
        if (!sp.photo && !sp.face_photo) {
          user.photo = '';
          user.facePhoto = '';
          user.face_photo = '';
          if (user.config?.sections?.Profile) user.config.sections.Profile.photo = '';
        }
        window.currentUser = user;
        try { sessionStorage.setItem('user', JSON.stringify(user)); } catch (e) {}
        if (typeof window.renderProfileMenu === 'function') window.renderProfileMenu();
      }
    }).catch((e) => console.warn('[syncStudentData] Profile fetch error:', e));

    await Promise.allSettled([pDtr, pRep, pFiles, pProf]);

    if (typeof window !== 'undefined') {
      if (typeof window.renderNav === 'function') {
        window.renderNav();
      }
      window.dispatchEvent(new CustomEvent('student-data-updated'));
    }
  };

  studentSyncInFlight = run().finally(() => {
    studentSyncInFlight = null;
    lastStudentSyncAt = Date.now();
  });
  return studentSyncInFlight;
}

if (typeof window !== 'undefined') {
  window.syncStudentState = syncStudentDataFromDatabase;
}
