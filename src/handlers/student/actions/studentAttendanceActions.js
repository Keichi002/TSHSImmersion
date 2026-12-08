import { logAction } from '../../../storage/auditStorage.js';
import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261208_v6';
import {
  STUDENT_DOCUMENTS,
  getDownloadUrl,
  getDocumentSummary,
  round,
  slugify,
  renderStudentLoadingState,
  formatDate,
  formatTime,
  getHoursFromRecord,
  getStudentProgressMetrics,
  getStudentKpis,
  renderProgressBar,
  getJournalStatusBadge,
  getJournalStatusLabel,
  getJournalStats,
  syncSharedAttendanceRecord,
  checkStudentCompliance,
  getHoursFromRange
} from '../studentHelpers.js';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261208_v1';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261207_v2';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20261205_v5';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead } from '../../../storage/announcementStorage.js?v=20261208_v6';

function getUser() { return window.currentUser || null; }
function renderWorkspace() { if (typeof window.renderWorkspace === 'function') window.renderWorkspace(); }
let currentUser = window.currentUser || null;

let studentReports = studentState.reports;
let studentAttendanceRecords = studentState.attendanceRecords;
let studentOpenAttendance = studentState.openAttendance;
let studentJournalView = studentState.journalView;
let studentJournalDraft = studentState.journalDraft;
let studentJournalEditId = studentState.journalEditId;
let studentJournalSearch = studentState.journalSearch;
let studentJournalStatusFilter = studentState.journalStatusFilter;
let studentJournalDateFilter = studentState.journalDateFilter;
let studentJournalSort = studentState.journalSort;
let studentJournalPage = studentState.journalPage;
let studentDocumentQuery = studentState.documentQuery;
let studentDocumentStatusFilter = studentState.documentStatusFilter;
let studentDocumentSort = studentState.documentSort;
let studentDocumentPage = studentState.documentPage;
let studentAttendanceQuery = studentState.attendanceQuery;
let studentAttendanceStatusFilter = studentState.attendanceStatusFilter;
let studentAttendanceSort = studentState.attendanceSort;
let studentModuleViews = studentState.moduleViews;

export function getPhilippinesTime() {
  let now;
  try {
    const baseMs = Date.now() + (window.__serverTimeOffset || 0);
    return new Date(new Date(baseMs).toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
  } catch (e) {
    now = new Date(Date.now() + (window.__serverTimeOffset || 0));
  }
  const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
  return new Date(utcMs + (8 * 60 * 60 * 1000));
}

async function checkStudentLateStatus() {
  const currentUser = getUser();
  if (!currentUser || currentUser.role !== 'student') {
    if (window.__studentLateCheckInterval) {
      clearInterval(window.__studentLateCheckInterval);
      window.__studentLateCheckInterval = null;
    }
    window.__studentLateReasonRequired = false;
    return;
  }

  // 1. If undeployed, attendance & late status do not apply
  const comp = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  const hasCompany = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
  const isUndeployed = !hasCompany;
  if (isUndeployed) {
    window.__studentLateReasonRequired = false;
    return;
  }

  const phNow = getPhilippinesTime();
  const todayStr = (typeof window.getPhilippinesDateString === 'function') ? window.getPhilippinesDateString(phNow) : ((typeof getPhilippinesDateString === 'function') ? getPhilippinesDateString(phNow) : phNow.toISOString().split('T')[0]);

  // 2. Newly created student check:
  // If account was created today or within 24 hours and has no past records, they are brand new and NOT late
  const accountCreated = currentUser.created_at || currentUser.createdAt;
  const hasPastRecords = Array.isArray(studentAttendanceRecords) && studentAttendanceRecords.length > 0;
  if (accountCreated) {
    const createdDate = new Date(accountCreated).toISOString().split('T')[0];
    if (createdDate === todayStr && !hasPastRecords) {
      window.__studentLateReasonRequired = false;
      return;
    }
  } else if (!hasPastRecords) {
    window.__studentLateReasonRequired = false;
    return;
  }

  // 3. Workday check (DepEd immersion workdays: Mon-Fri, 0 = Sun, 6 = Sat)
  const dayOfWeek = phNow.getDay();
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    window.__studentLateReasonRequired = false;
    return;
  }

  if (window.currentSection !== 'Dashboard' && window.currentSection !== 'Attendance') {
    return;
  }

  // 4. If already timed in today, late rules do not apply
  const hasTimedInToday = Boolean(
    (studentOpenAttendance && studentOpenAttendance.date === todayStr && !studentOpenAttendance.timeOut) ||
    (Array.isArray(studentAttendanceRecords) && studentAttendanceRecords.some(r => (r.date === todayStr || r.shiftDate === todayStr) && (r.timeIn || r.time_in)))
  );

  if (hasTimedInToday) {
    window.__studentLateReasonRequired = false;
    return;
  }

  const shiftTimeStr = currentUser.shiftStartTime || currentUser.config?.sections?.Profile?.shiftStartTime || '08:00:00';
  const shiftEndTimeStr = currentUser.shiftEndTime || currentUser.config?.sections?.Profile?.shiftEndTime || '17:00:00';
  const timeParts = shiftTimeStr.split(':').map(Number);
  const endParts = shiftEndTimeStr.split(':').map(Number);
  
  const currentTimeSec = (phNow.getHours() * 3600) + (phNow.getMinutes() * 60) + phNow.getSeconds();
  const shiftStartSec = (timeParts[0] || 8) * 3600 + (timeParts[1] || 0) * 60;
  const shiftEndSec = (endParts[0] || 17) * 3600 + (endParts[1] || 0) * 60;

  // 5. If shift out time has passed, shift is ended for today (cannot time in; student is absent and flagged)
  const autoTimeoutSec = shiftEndSec + (30 * 60);
  if (studentOpenAttendance && currentTimeSec >= autoTimeoutSec) {
    window.__studentLateReasonRequired = false;
    window.__studentShiftEnded = true;
    if (typeof window.handleStudentAutoTimeOut === 'function') {
      window.handleStudentAutoTimeOut();
    }
    return;
  }
  if (currentTimeSec >= shiftEndSec) {
    window.__studentLateReasonRequired = false;
    window.__studentShiftEnded = true;
    window.__studentIsAbsentToday = true;

    const absentNotifKey = `absent_flagged_sent_${currentUser.username}_${todayStr}`;
    if (!sessionStorage.getItem(absentNotifKey)) {
      sessionStorage.setItem(absentNotifKey, '1');
      fetch('api/flagged_attendance.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: currentUser.name || currentUser.fullName || currentUser.username,
          username: currentUser.username,
          date: todayStr,
          reason: 'Absent: Student did not time in for scheduled shift before 12:00 AM / shift end reset.',
          timeIn: '—',
          timeOut: '—',
          hours: 0,
          flaggedBy: 'system'
        })
      }).catch(() => {});
    }
    return;
  }
  window.__studentShiftEnded = false;
  window.__studentIsAbsentToday = false;

  const secondsLate = currentTimeSec - shiftStartSec;
  const minutesLate = Math.floor(secondsLate / 60);

  if (minutesLate < 5) {
    window.__studentIsLate = false;
    window.__studentLateReasonRequired = false;
    return;
  }

  const notifKey = `late_warning_sent_${currentUser.username}_${todayStr}`;

  if (minutesLate >= 5 && minutesLate < 15) {
    if (!sessionStorage.getItem(notifKey)) {
      sessionStorage.setItem(notifKey, '1');
      fetch('api/notifications.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: currentUser.username,
          role: 'student',
          type: 'late_warning',
          title: 'Shift Time-In Reminder',
          message: "You're running late — please time in as soon as possible."
        })
      }).then(() => {
        if (typeof fetchLiveNotifications === 'function') {
          fetchLiveNotifications();
        }
      }).catch(() => {});
    }
    window.__studentLateReasonRequired = false;
    return;
  }

  if (minutesLate >= 15) {
    window.__studentIsLate = true;
    window.__studentMinutesLate = minutesLate;
    sessionStorage.setItem(notifKey, '1');
    const studentId = currentUser.studentProfileId || currentUser.id || '';
    try {
      const checkRes = await fetch(`api/late-reason.php?username=${encodeURIComponent(currentUser.username)}&studentId=${encodeURIComponent(studentId)}&shiftDate=${todayStr}`);
      const checkJson = await checkRes.json();
      if (checkJson && checkJson.success && checkJson.data?.hasSubmitted) {
        window.__studentLateReasonRequired = false;
        window.__studentSubmittedLateReason = checkJson.data.record?.reason || true;
      } else {
        const wasRequired = window.__studentLateReasonRequired;
        window.__studentLateReasonRequired = true;
        window.__studentMinutesLate = minutesLate;
        if (!wasRequired && typeof renderStudentWorkspace === 'function') {
          renderStudentWorkspace(false);
        }
      }
    } catch (e) {
      if (!window.__studentSubmittedLateReason) {
        window.__studentLateReasonRequired = true;
        window.__studentMinutesLate = minutesLate;
      }
    }
  }
}

window.checkStudentLateStatus = checkStudentLateStatus;

window.openLateReasonModal = function() {
  const minutes = window.__studentMinutesLate || 15;
  openModal('Late Time-In Explanation Required', `
    <form id="lateReasonForm" class="teacher-form space-y-4" style="padding:8px;">
      <div style="background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:12px;color:#92400e;font-size:14.5px;display:flex;gap:10px;align-items:flex-start;">
        <i class="fa-solid fa-clock" style="font-size:18px;margin-top:2px;color:#d97706;"></i>
        <div>
          <strong>You are ${minutes} minutes past your scheduled shift start.</strong>
          <p style="margin:4px 0 0 0;line-height:1.4;">In accordance with immersion policy, students arriving 15+ minutes late must provide a valid written explanation before Time In can proceed.</p>
        </div>
      </div>
      <div>
        <label for="lateReasonInput" style="font-weight:600;font-size:14.5px;display:block;margin-bottom:6px;">Reason for Tardiness <span style="color:#ef4444;">*</span></label>
        <textarea id="lateReasonInput" class="form-input" rows="4" style="width:100%;box-sizing:border-box;" placeholder="Please explain why you were delayed today..." required></textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="display:inline-flex;align-items:center;gap:6px;">
          <i class="fa-solid fa-check"></i> Submit & Continue
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('lateReasonForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reasonEl = document.getElementById('lateReasonInput');
      const reason = reasonEl ? reasonEl.value.trim() : '';
      if (!reason) {
        showToast('Please provide a reason for being late.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
      }

      try {
        const todayStr = new Date().toISOString().split('T')[0];
        const studentId = currentUser.studentProfileId || currentUser.id || 0;
        const res = await fetch('api/late-reason.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentId,
            username: currentUser.username,
            shiftDate: todayStr,
            minutesLate: window.__studentMinutesLate || minutes,
            reason
          })
        });
        const json = await res.json();
        if (json && json.success) {
          window.__studentLateReasonRequired = false;
          window.__studentSubmittedLateReason = reason;
          closeModal();
          showToast('Late reason submitted. Unlocking Face Capture Time In...', 'success');
          if (typeof renderWorkspace === 'function') {
            renderWorkspace();
          }
          setTimeout(() => {
            if (typeof window.handleStudentTimeIn === 'function') {
              window.handleStudentTimeIn();
            }
          }, 200);
        } else {
          showToast(json?.error || 'Failed to submit late reason.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Submit & Continue';
          }
        }
      } catch (err) {
        showToast('Network error submitting reason.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Submit & Continue';
        }
      }
    });
  }, 60);
};

window.handleStudentTimeIn = async function() {
  if (!currentUser || currentUser.role !== 'student') return;
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    showToast('Cannot Time In: All pre-immersion documents must be approved by your teacher before clocking in.', 'error');
    return;
  }
  const phNow = (typeof getPhilippinesTime === 'function') ? getPhilippinesTime() : new Date();
  const todayStr = (typeof getPhilippinesDateString === 'function')
    ? getPhilippinesDateString(phNow)
    : `${phNow.getFullYear()}-${String(phNow.getMonth() + 1).padStart(2, '0')}-${String(phNow.getDate()).padStart(2, '0')}`;
  const isTodayRec = (r) => r && (r.date === todayStr || r.shiftDate === todayStr || String(r.timeIn || '').startsWith(todayStr));
  const openRecToday = (studentAttendanceRecords || studentState.attendanceRecords || []).find(r => isTodayRec(r) && !!r.timeIn && !r.timeOut);
  if (studentOpenAttendance || openRecToday) {
    if (openRecToday && !studentOpenAttendance) {
      studentOpenAttendance = openRecToday;
      studentState.openAttendance = openRecToday;
    }
    showToast('You are already clocked in for an active shift.', 'warning');
    renderWorkspace();
    return;
  }
  if ((studentAttendanceRecords || studentState.attendanceRecords || []).some(r => isTodayRec(r) && !!r.timeOut)) {
    showToast('Shift Completed: You have already recorded attendance for today.', 'warning');
    renderWorkspace();
    return;
  }

  if (window.__studentLateReasonRequired) {
    window.openLateReasonModal();
    return;
  }

  // Profile Face Registration Gate: student must have enrolled their face in Profile before Time In
  const uname = String(currentUser.username || '').trim().toLowerCase();
  const isFaceRegistered = Boolean(
    window.__studentFaceInfoCache?.[uname]?.registered ||
    window.__studentLiveProfile?.has_face_registered ||
    window.__studentLiveProfile?.face_descriptor ||
    (typeof localStorage !== 'undefined' && localStorage.getItem(`capstone_student_face_registered_${uname}`) === 'true')
  );

  if (!isFaceRegistered) {
    showToast('Face registration required! Please register your face in your profile before timing in.', 'warning');
    if (typeof window.studentEnrollFacialBiometrics === 'function') {
      window.studentEnrollFacialBiometrics();
    }
    return;
  }

  openFaceAttendanceModal({
    mode: 'timein',
    currentUser,
    onSuccess: async (faceResult) => {
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const timeInIso = now.toISOString();
      const timeInSql = now.toTimeString().split(' ')[0];
      const studentName = currentUser.displayName || currentUser.fullName || currentUser.username || 'Student';
      const username = String(currentUser.username || '').trim().toLowerCase();
      const companyName = currentUser.config?.sections?.Profile?.company || 'Company';
      const recordId = `att-${Date.now()}`;

      let locationIn = 'Location unavailable';
      try {
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          const position = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 })
          );
          locationIn = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
        }
      } catch (geoErr) {
        locationIn = 'Location unavailable';
        showToast('Location permission denied or timed out — shift recorded without GPS coordinates.', 'info');
      }

      const isLateWithReason = Boolean(window.__studentSubmittedLateReason);
      const matchScore = faceResult?.confidence || 98;
      studentOpenAttendance = {
        id: recordId,
        studentName,
        username,
        companyName,
        date: dateStr,
        timeIn: timeInIso,
        locationIn,
        timeOut: null,
        hours: 0,
        hoursRendered: 0,
        verificationMethod: 'face_capture',
        status: isLateWithReason ? 'Late' : 'Present',
        reason: window.__studentSubmittedLateReason || null,
        lateReason: window.__studentSubmittedLateReason || null,
        verified: true,
        teacherStatus: 'pending',
        supervisorStatus: 'pending'
      };
      const prevRecordsSnapshot = Array.isArray(studentAttendanceRecords) ? [...studentAttendanceRecords] : [];
      studentAttendanceRecords = prevRecordsSnapshot.filter(r => !(r && (r.date === dateStr || r.shiftDate === dateStr) && !r.timeIn));
      studentAttendanceRecords.push(studentOpenAttendance);
      studentState.openAttendance = studentOpenAttendance;
      studentState.attendanceRecords = studentAttendanceRecords;
      studentReports = studentReports || [];
      studentState.reports = studentReports;
      saveStudentState();
      syncSharedAttendanceRecord(studentOpenAttendance);
      logAction('Face Capture Time In', currentUser, 'attendance', null, `Student verified with Face Capture (Match: ${matchScore}%, Location: ${locationIn})`).catch(() => {});

      try {
        const res = await fetch('api/dtr.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'timein',
            studentName,
            username,
            companyName,
            date: dateStr,
            timeIn: timeInSql,
            locationIn: studentOpenAttendance.locationIn,
            verificationMethod: faceResult?.verificationMethod || 'face_capture',
            lateReason: window.__studentSubmittedLateReason || null
          })
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || (json && json.success === false)) {
          const errMsg = json?.error || json?.message || `Unable to record attendance (HTTP ${res.status}).`;
          const isDuplicate = /already timed in|already completed/i.test(errMsg);
          if (!isDuplicate) {
            studentOpenAttendance = null;
            studentState.openAttendance = null;
            studentAttendanceRecords = prevRecordsSnapshot;
            studentState.attendanceRecords = prevRecordsSnapshot;
            saveStudentState();
          }
          renderWorkspace();
          showToast(errMsg, 'warning');
          return;
        }
        if (json?.data?.id) {
          studentOpenAttendance.dbId = json.data.id;
          if (json.data.status) studentOpenAttendance.status = json.data.status;
          if (json.data.lateReason) {
            studentOpenAttendance.lateReason = json.data.lateReason;
            studentOpenAttendance.reason = json.data.lateReason;
          }
          studentAttendanceRecords = (studentAttendanceRecords || []).map(r => r.id === studentOpenAttendance.id ? studentOpenAttendance : r);
          studentState.attendanceRecords = studentAttendanceRecords;
          studentState.openAttendance = studentOpenAttendance;
          saveStudentState();
          syncSharedAttendanceRecord(studentOpenAttendance);
        }
      } catch (e) {}

      renderWorkspace();
      showToast(`Face Capture verified (${matchScore}% match)! Time in recorded successfully. Shift is active.`, 'success');
    },
    onCancel: () => {
      showToast('Face Capture scan cancelled.', 'info');
    }
  });
};

function resolveActiveOpenAttendance(user) {
  const active = studentState.openAttendance;
  if (active && !active.timeOut) {
    studentOpenAttendance = active;
    return active;
  }

  const todayDateStr = (typeof window !== 'undefined' && typeof window.getPhilippinesDateString === 'function')
    ? window.getPhilippinesDateString()
    : ((typeof getPhilippinesTime === 'function')
      ? (() => {
          const ph = getPhilippinesTime();
          return ph.getFullYear() + '-' + String(ph.getMonth() + 1).padStart(2, '0') + '-' + String(ph.getDate()).padStart(2, '0');
        })()
      : new Date().toISOString().split('T')[0]);

  const activeUser = user || (typeof window !== 'undefined' ? window.currentUser : null) || (typeof getUser === 'function' ? getUser() : null);
  const uname = String(activeUser?.username || '').trim();
  if (uname && typeof localStorage !== 'undefined' && typeof getStudentStorageKey === 'function') {
    try {
      const saved = JSON.parse(localStorage.getItem(getStudentStorageKey(uname, 'currentAttendance')) || 'null');
      if (saved && saved.timeIn && !saved.timeOut && (saved.date === todayDateStr || saved.shiftDate === todayDateStr)) {
        studentOpenAttendance = saved;
        studentState.openAttendance = saved;
        return saved;
      }
    } catch (e) {}
  }

  const records = studentState.attendanceRecords || [];
  const openRec = records.find((r) => r && r.timeIn && !r.timeOut && (r.date === todayDateStr || r.shiftDate === todayDateStr));
  if (openRec) {
    studentOpenAttendance = openRec;
    studentState.openAttendance = openRec;
    return openRec;
  }
  return null;
}

async function completeAttendanceTimeOut({
  earlyLeaveReason = null,
  faceResult = null,
  verificationMethod = 'face_capture'
} = {}) {
  const isEarlyLeave = Boolean(earlyLeaveReason);
  const activeUser = (typeof window !== 'undefined' && window.currentUser) ? window.currentUser : currentUser;
  if (!activeUser || activeUser.role !== 'student') return false;
  currentUser = activeUser;
  studentOpenAttendance = resolveActiveOpenAttendance(activeUser);
  if (!studentOpenAttendance) {
    showToast('No active attendance session found. Please time in first.', 'warning');
    return false;
  }

  const nowOut = (typeof getPhilippinesTime === 'function') ? getPhilippinesTime() : new Date();
  const dateStr = (typeof window !== 'undefined' && typeof window.getPhilippinesDateString === 'function')
    ? window.getPhilippinesDateString(nowOut)
    : nowOut.toISOString().split('T')[0];
  const timeOutIso = nowOut.toISOString();
  const timeOutSql = `${String(nowOut.getHours()).padStart(2, '0')}:${String(nowOut.getMinutes()).padStart(2, '0')}:${String(nowOut.getSeconds()).padStart(2, '0')}`;
  const studentName = currentUser.displayName || currentUser.fullName || currentUser.username || 'Student';
  const username = String(currentUser.username || '').trim().toLowerCase();
  const companyName = currentUser.config?.sections?.Profile?.company || currentUser.companyAssignment || studentOpenAttendance.companyName || 'Company';
  const targetRecId = Number(studentOpenAttendance.dbId || studentOpenAttendance.id || 0) || 0;

  let locationOut = 'Location unavailable';
  try {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const position = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: isEarlyLeave ? 2500 : 8000 })
      );
      locationOut = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
    }
  } catch (geoErr) {
    locationOut = 'Location unavailable';
  }

  const hours = getHoursFromRange(studentOpenAttendance.timeIn, timeOutIso);
  const finalMethod = faceResult?.verificationMethod || verificationMethod || (isEarlyLeave ? 'early_leave_reason' : 'face_capture');
  const completedAttendance = {
    ...studentOpenAttendance,
    timeOut: timeOutIso,
    locationOut,
    hours,
    hoursRendered: hours,
    verificationMethod: finalMethod,
    status: studentOpenAttendance.status === 'Late' ? 'Late' : 'Present',
    earlyLeave: isEarlyLeave,
    earlyLeaveReason: earlyLeaveReason || null,
    remarks: earlyLeaveReason ? ((studentOpenAttendance.remarks ? studentOpenAttendance.remarks + ' | ' : '') + 'Early Leave: ' + earlyLeaveReason) : (studentOpenAttendance.remarks || ''),
    verified: false,
    teacherStatus: 'pending',
    supervisorStatus: 'pending'
  };

  let durationMsg = `${hours} hour(s)`;
  try {
    const res = await fetch('api/dtr.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'timeout',
        recordId: targetRecId > 0 ? targetRecId : undefined,
        id: targetRecId > 0 ? targetRecId : undefined,
        studentName,
        username,
        actorUsername: username,
        actorRole: 'student',
        actorId: currentUser.dbId || currentUser.id || 0,
        companyName,
        date: dateStr,
        timeOut: timeOutSql,
        locationOut,
        verificationMethod: finalMethod,
        earlyLeaveReason: earlyLeaveReason || null,
        earlyLeave: isEarlyLeave,
        remarks: earlyLeaveReason ? ('Early Leave: ' + earlyLeaveReason) : (isEarlyLeave ? 'Early Leave' : '')
      })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || (json && json.success === false)) {
      showToast(json?.error || json?.message || `Unable to record ${isEarlyLeave ? 'Early Leave' : 'Time Out'} (HTTP ${res.status}).`, 'warning');
      return false;
    }
    if (json?.data?.totalDuration) durationMsg = json.data.totalDuration;
    if (json?.data?.hoursRendered !== undefined) {
      completedAttendance.hours = Number(json.data.hoursRendered);
      completedAttendance.hoursRendered = Number(json.data.hoursRendered);
    }
    if (json?.data?.id) {
      completedAttendance.id = json.data.id;
      completedAttendance.dbId = json.data.id;
    }
  } catch (e) {
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      showToast('Network error closing your shift. Please try again.', 'error');
      return false;
    }
  }

  studentAttendanceRecords = (studentAttendanceRecords || []).filter(r => !(String(r.id) === String(completedAttendance.id) || ((r.date === dateStr || r.shiftDate === dateStr) && !r.timeOut)));
  studentAttendanceRecords.push(completedAttendance);
  studentState.attendanceRecords = studentAttendanceRecords;
  studentOpenAttendance = null;
  studentState.openAttendance = null;
  saveStudentState();
  syncSharedAttendanceRecord(completedAttendance);
  logAction(isEarlyLeave ? 'Early Leave Time Out' : 'Face Capture Time Out', currentUser, 'attendance', completedAttendance.id || null, `Student timed out (${durationMsg}, Location: ${locationOut})`).catch(() => {});

  renderWorkspace();
  showToast(
    isEarlyLeave
      ? `Early leave submitted and shift closed (${durationMsg}). Awaiting verification.`
      : `Face Capture verified! Time out recorded successfully. Total Duration: ${durationMsg}`,
    'success'
  );
  return true;
}

window.handleStudentEarlyLeave = function() {
  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!user || user.role !== 'student') return;
  const current = resolveActiveOpenAttendance(user);
  if (!current) {
    if (typeof showToast === 'function') showToast('No active attendance session found. Please time in first.', 'warning');
    return;
  }

  const phNow = (typeof getPhilippinesTime === 'function') ? getPhilippinesTime() : new Date();
  const displayTime = (typeof formatTime === 'function') ? formatTime(phNow.toISOString()) : phNow.toLocaleTimeString();

  openModal('Early Leave Confirmation', `
    <form id="earlyLeaveForm" class="teacher-form space-y-4" style="padding:10px;">
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px;color:#92400e;font-size:14.5px;display:flex;gap:10px;align-items:flex-start;">
        <i class="fa-solid fa-person-walking-arrow-right" style="font-size:20px;margin-top:2px;color:#d97706;"></i>
        <div>
          <strong>You are clocking out before shift end (5:00 PM)</strong>
          <p style="margin:4px 0 0 0;line-height:1.4;">
            Immersion shifts run 8 hours per day, ending at <strong>5:00 PM</strong>. Timing out now at <strong>${displayTime}</strong> will be recorded as an <strong>Early Leave</strong> and closed for verification.
          </p>
        </div>
      </div>
      <div>
        <label for="earlyLeaveReasonInput" style="font-weight:600;font-size:14.5px;display:block;margin-bottom:6px;">
          Reason for Early Leave <span style="color:#ef4444;">*</span>
        </label>
        <textarea id="earlyLeaveReasonInput" class="form-input" rows="3" style="width:100%;box-sizing:border-box;" placeholder="Please specify why you need to leave before 5:00 PM..." required></textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="earlyLeaveSubmitBtn" class="btn btn-warning" style="display:inline-flex;align-items:center;gap:6px;background:#f59e0b;color:#fff;border:none;">
          <i class="fa-solid fa-check"></i> Submit Reason &amp; Close Shift
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('earlyLeaveForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reasonEl = document.getElementById('earlyLeaveReasonInput');
      const reason = reasonEl ? reasonEl.value.trim() : '';
      if (!reason) {
        if (typeof showToast === 'function') showToast('Please provide a reason for early leave.', 'warning');
        reasonEl?.focus();
        return;
      }
      const submitBtn = document.getElementById('earlyLeaveSubmitBtn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Closing Shift...';
      }
      const ok = await completeAttendanceTimeOut({
        earlyLeaveReason: reason,
        verificationMethod: 'early_leave_reason'
      });
      if (ok) {
        closeModal();
      } else if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Submit Reason &amp; Close Shift';
      }
    });
  }, 60);
};

window.handleStudentTimeOut = async function(earlyLeaveReason = null) {
  const activeUser = (typeof window !== 'undefined' && window.currentUser) ? window.currentUser : currentUser;
  if (!activeUser || activeUser.role !== 'student') return;
  currentUser = activeUser;
  studentOpenAttendance = resolveActiveOpenAttendance(activeUser);
  if (!studentOpenAttendance) {
    showToast('No active attendance session found. Please time in first.', 'warning');
    return;
  }

  openFaceAttendanceModal({
    mode: 'timeout',
    currentUser,
    onSuccess: async (faceResult) => {
      await completeAttendanceTimeOut({
        earlyLeaveReason,
        faceResult,
        verificationMethod: faceResult?.verificationMethod || 'face_capture'
      });
    },
    onCancel: () => {
      showToast('Face Capture scan cancelled.', 'info');
    }
  });
};

export function initStudentAttendanceActions() {
  currentUser = getUser();
}

export { checkStudentLateStatus };
