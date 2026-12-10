import { logAction } from '../../storage/auditStorage.js';
import { studentState, saveStudentState, loadStudentState, getStudentStorageKey, normalizeStudentJournalEntry } from './studentState.js?v=20261210_v60';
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
  getHoursFromRange,
  resolveAttendanceShiftInfo,
  resolveJournalDayNumber,
  getStudentProgressMetrics,
  getStudentKpis,
  renderProgressBar,
  getJournalStatusBadge,
  getJournalStatusLabel,
  getJournalStats,
  syncSharedAttendanceRecord,
  checkStudentCompliance,
  getDisplayDocumentRemarks,
  buildStudentDocumentPreviewModalHtml
} from './studentHelpers.js?v=20261210_v60';
import { sanitizeHTML, showToast, openModal, closeModal, setSession, validateComplexPassword } from '../../utils/security.js?v=20261209_v32';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../components/faceModal.js?v=20261207_v2';
import { getStudentFaceInfo } from '../../utils/faceRecognition.js?v=20261205_v5';
import { isOnline } from '../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementPriorityMeta, getAnnouncementsForRole, markAnnouncementAsRead } from '../../storage/announcementStorage.js?v=20261210_v56';
import { BRIDGE_EVENTS, emitBridgeEvent, validateAction } from '../../storage/connectivityBridge.js?v=20261209_v29';
import { generateOfficialPortfolioHtml } from '../../storage/portfolioStorage.js?v=20261208_v3';
import { apiRequest, getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { findJournalById } from '../../utils/journalView.js?v=20261209_v2';


let currentUser = window.currentUser || null;
function getUser() {
  currentUser = window.currentUser || null;
  return currentUser;
}
function renderWorkspace() { if (typeof window.renderWorkspace === 'function') window.renderWorkspace(); }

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
let studentAttendancePage = studentState.attendancePage;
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
window.getPhilippinesTime = getPhilippinesTime;

export function getPhilippinesDateString(dateObj = null) {
  const d = dateObj || getPhilippinesTime();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
window.getPhilippinesDateString = getPhilippinesDateString;

async function checkStudentLateStatus() {
  const currentUser = getUser();
  const currentSection = window.currentSection || 'Dashboard';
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
  const todayStr = (typeof getPhilippinesDateString === 'function') ? getPhilippinesDateString(phNow) : phNow.toISOString().split('T')[0];

  // 2. Newly created student check:
  // If account was created today or within 24 hours and has no past records, they are brand new and NOT late
  // Student late check
  const accountCreated = false;
  const hasPastRecords = true;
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

  if (currentSection !== 'Dashboard' && currentSection !== 'Attendance') {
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

  // 5. If shift out time has passed without an active shift, Time In is closed for today
  if (!studentOpenAttendance && currentTimeSec >= shiftEndSec) {
    window.__studentLateReasonRequired = false;
    window.__studentShiftEnded = true;
    return;
  }
  if (studentOpenAttendance && currentTimeSec >= shiftEndSec) {
    window.__studentLateReasonRequired = false;
    window.__studentShiftEnded = false;
    return;
  }
  window.__studentShiftEnded = false;

  const secondsLate = currentTimeSec - shiftStartSec;
  const minutesLate = Math.floor(secondsLate / 60);

  // If before shift or within 5-minute grace period
  if (minutesLate < 5) {
    window.__studentIsLate = false;
    window.__studentLateReasonRequired = false;
    return;
  }

  const notifKey = `late_warning_sent_${currentUser.username}_${todayStr}`;

  // 5–15 minutes late: One-time warning notification per day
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

  // 15+ minutes late: Mandatory written explanation gate before Time In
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
        <textarea id="lateReasonInput" class="form-input" rows="4" style="width:100%;box-sizing:border-box;" required></textarea>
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
            actorUsername: currentUser.username,
            actorRole: currentUser.role || 'student',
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

window.handleStudentAutoTimeOut = async function() {
  // Disabled: attendance shifts must only be closed by explicit user Time Out action.
  return;
};

window.openForgotTimeoutModal = function(recordId = null, targetDate = null) {
  const user = window.currentUser || getUser() || JSON.parse(sessionStorage.getItem('user') || '{}');
  if (!user || user.role !== 'student') return;
  const phNow = (typeof getPhilippinesTime === 'function') ? getPhilippinesTime() : new Date();
  const todayStr = (typeof getPhilippinesDateString === 'function') ? getPhilippinesDateString(phNow) : phNow.toISOString().split('T')[0];
  const shiftDate = targetDate || todayStr;

  const list = Array.isArray(studentAttendanceRecords) ? studentAttendanceRecords : (studentState?.attendanceRecords || []);
  const found = list.find(r => (recordId && Number(r.id) === Number(recordId)) || (r.date === shiftDate || r.shiftDate === shiftDate));
  const existingReason = found ? (found.timeoutReason || found.timeout_reason || '').trim() : '';

  openModal('Forgot Time-Out Explanation Required', `
    <form id="forgotTimeoutReasonForm" class="teacher-form space-y-4" style="padding:10px;">
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px;color:#92400e;font-size:14.5px;display:flex;gap:10px;align-items:flex-start;">
        <i class="fa-solid fa-triangle-exclamation" style="font-size:22px;margin-top:2px;color:#d97706;"></i>
        <div>
          <strong>Automatic Time-Out Recorded (Exceeded 30-min Checkout Window)</strong>
          <p style="margin:4px 0 0 0;line-height:1.4;">
            Your shift ended at <strong>5:00 PM</strong>. Because you were not timed out within 30 minutes of shift completion (by 5:30 PM), the system automatically timed you out. As required by DepEd immersion guidelines, please provide the reason why you could not time out on time.
          </p>
        </div>
      </div>
      <div>
        <label for="forgotTimeoutReasonInput" style="font-weight:600;font-size:14.5px;display:block;margin-bottom:6px;">
          Reason for Missing Time-Out <span style="color:#ef4444;">*</span>
        </label>
        <textarea id="forgotTimeoutReasonInput" class="form-input" rows="3" style="width:100%;box-sizing:border-box;" placeholder="Please specify why you were unable to time out at 5:00 PM (e.g. connectivity issue, urgent field task, forgot to click)..." required>${sanitizeHTML(existingReason)}</textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        <button type="submit" class="btn btn-warning" style="display:inline-flex;align-items:center;gap:6px;background:#f59e0b;color:#fff;border:none;">
          <i class="fa-solid fa-check"></i> Submit Explanation
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('forgotTimeoutReasonForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reasonEl = document.getElementById('forgotTimeoutReasonInput');
      const reason = reasonEl ? reasonEl.value.trim() : '';
      if (!reason) {
        showToast('Please enter an explanation.', 'warning');
        return;
      }
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
      }
      try {
        const studentId = user.studentProfileId || user.id || 0;
        const res = await fetch('api/dtr.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_timeout_reason',
            recordId: recordId || (found ? found.id : 0),
            studentId,
            username: user.username,
            reason: reason,
            shiftDate: shiftDate
          })
        });
        const json = await res.json();
        if (json && json.success) {
          if (found) {
            found.timeoutReason = reason;
            found.timeout_reason = reason;
          }
          if (studentState && Array.isArray(studentState.attendanceRecords)) {
            const stFound = studentState.attendanceRecords.find(r => (recordId && Number(r.id) === Number(recordId)) || (r.date === shiftDate || r.shiftDate === shiftDate));
            if (stFound) {
              stFound.timeoutReason = reason;
              stFound.timeout_reason = reason;
            }
          }
          saveStudentState();
          closeModal();
          showToast('Time-out explanation submitted successfully.', 'success');
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(user, window.currentSection || 'Attendance', true);
          }
        } else {
          showToast(json?.message || 'Failed to submit explanation.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Submit Explanation';
          }
        }
      } catch (err) {
        showToast('Network error while submitting explanation.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Submit Explanation';
        }
      }
    });
  }, 60);
};

export function openLateReasonModalForRecord(recordId, shiftDate, passedReason) {
  const user = window.currentUser || getUser() || JSON.parse(sessionStorage.getItem('user') || '{}');
  if (!user || (user.role && user.role !== 'student')) {
    // If guest or no session, ensure session user is loaded
    const sessionUser = JSON.parse(sessionStorage.getItem('user') || 'null');
    if (!sessionUser || sessionUser.role !== 'student') return;
  }

  const targetDate = shiftDate || (new Date()).toISOString().split('T')[0];

  // Robustly resolve existing reason from passedReason or attendance records
  let existingReason = (typeof passedReason === 'string' && passedReason.trim() !== '') ? passedReason.trim() : '';
  if (!existingReason) {
    const list = Array.isArray(studentAttendanceRecords) ? studentAttendanceRecords : (studentState?.attendanceRecords || []);
    const found = list.find(r => (recordId && Number(r.id) === Number(recordId)) || (targetDate && (r.date === targetDate || r.shiftDate === targetDate)));
    if (found) {
      existingReason = (found.lateReason || found.late_reason || found.reason || '').trim();
    }
    if (!existingReason && studentOpenAttendance) {
      if ((recordId && Number(studentOpenAttendance.id) === Number(recordId)) || (targetDate && (studentOpenAttendance.date === targetDate || studentOpenAttendance.shiftDate === targetDate))) {
        existingReason = (studentOpenAttendance.lateReason || studentOpenAttendance.late_reason || studentOpenAttendance.reason || '').trim();
      }
    }
  }

  const isEditing = Boolean(existingReason && existingReason.trim() !== '');

  const setupForm = () => {
    const form = document.getElementById('recordLateReasonForm');
    if (!form || form.dataset.bound === '1') return;
    form.dataset.bound = '1';

    const reasonEl = document.getElementById('recordLateReasonInput');
    if (reasonEl && existingReason) {
      reasonEl.value = existingReason;
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentReasonEl = document.getElementById('recordLateReasonInput');
      const reason = currentReasonEl ? currentReasonEl.value.trim() : '';
      if (!reason) {
        showToast('Please enter your explanation.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
      }

      try {
        const studentId = user.studentProfileId || user.id || 0;
        const username = user.username || '';

        const res = await fetch('api/late-reason.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordId: recordId || 0,
            studentId,
            username,
            shiftDate: targetDate,
            minutesLate: 15,
            reason
          })
        });
        const json = await res.json();
        if (json && json.success) {
          // Update in-memory records so UI reflects immediately
          const list = Array.isArray(studentAttendanceRecords) ? studentAttendanceRecords : (studentState?.attendanceRecords || []);
          const found = list.find(r => (recordId && Number(r.id) === Number(recordId)) || r.date === targetDate || r.shiftDate === targetDate);
          if (found) {
            found.lateReason = reason;
            found.late_reason = reason;
            found.reason = reason;
          }
          if (studentState && Array.isArray(studentState.attendanceRecords)) {
            const stFound = studentState.attendanceRecords.find(r => (recordId && Number(r.id) === Number(recordId)) || r.date === targetDate || r.shiftDate === targetDate);
            if (stFound) {
              stFound.lateReason = reason;
              stFound.late_reason = reason;
              stFound.reason = reason;
            }
          }
          if (studentOpenAttendance && ((recordId && Number(studentOpenAttendance.id) === Number(recordId)) || studentOpenAttendance.date === targetDate || studentOpenAttendance.shiftDate === targetDate)) {
            studentOpenAttendance.lateReason = reason;
            studentOpenAttendance.late_reason = reason;
            studentOpenAttendance.reason = reason;
            studentState.openAttendance = studentOpenAttendance;
          }
          saveStudentState();
          closeModal();
          showToast('Late explanation saved successfully.', 'success');
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(user, window.currentSection || 'Attendance', true);
          } else if (typeof renderWorkspace === 'function') {
            renderWorkspace();
          }
        } else {
          showToast(json?.error || 'Failed to submit late explanation.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> ' + (isEditing ? 'Save Reason' : 'Submit Reason');
          }
        }
      } catch (err) {
        showToast('Network error submitting reason.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> ' + (isEditing ? 'Save Reason' : 'Submit Reason');
        }
      }
    });
  };

  openModal(isEditing ? 'Update Late Attendance Explanation' : 'Submit Late Attendance Explanation', `
    <form id="recordLateReasonForm" class="teacher-form space-y-4" style="padding:8px;">
      <div style="background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:12px;color:#92400e;font-size:14.5px;display:flex;gap:10px;align-items:flex-start;">
        <i class="fa-solid fa-triangle-exclamation" style="font-size:18px;margin-top:2px;color:#d97706;"></i>
        <div>
          <strong>Attendance Flagged for ${targetDate}</strong>
          <p style="margin:4px 0 0 0;line-height:1.4;">Please provide your official explanation for being late or flagged on this date. Your teacher coordinator will review this submission.</p>
        </div>
      </div>
      <div>
        <label for="recordLateReasonInput" style="font-weight:600;font-size:14.5px;display:block;margin-bottom:6px;">Explanation / Reason <span style="color:#ef4444;">*</span></label>
        <textarea id="recordLateReasonInput" class="form-input" rows="4" style="width:100%;box-sizing:border-box;" required>${sanitizeHTML(existingReason)}</textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="display:inline-flex;align-items:center;gap:6px;background:#f59e0b;border-color:#d97706;">
          <i class="fa-solid fa-check"></i> ${isEditing ? 'Save Reason' : 'Submit Reason'}
        </button>
      </div>
    </form>
  `, setupForm);

  setTimeout(setupForm, 60);
}
window.openLateReasonModalForRecord = openLateReasonModalForRecord;

window.handleStudentTimeIn = async function() {
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;
  studentOpenAttendance = studentState.openAttendance;
  if (!studentOpenAttendance && studentState.openAttendance) {
    studentOpenAttendance = studentState.openAttendance;
  }
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    showToast('Cannot Time In: All pre-immersion documents must be approved by your teacher before clocking in.', 'error');
    return;
  }
  if (studentOpenAttendance) {
    showToast('You are already clocked in for an active shift.', 'warning');
    return;
  }

  // DepEd Error Prevention Guard: Student cannot Time-In if not deployed to a company
  const comp = String(
    currentUser.companyAssignment ||
    currentUser.company ||
    currentUser.config?.sections?.Profile?.company ||
    currentUser.config?.sections?.Dashboard?.assignedIndustry ||
    window.__studentLiveProfile?.company_assignment ||
    window.__studentLiveProfile?.companyAssignment ||
    ''
  ).trim();
  if (!comp || ['not assigned', 'unassigned', 'none', 'null'].includes(comp.toLowerCase())) {
    showToast('Cannot Time In: You have not been deployed to a partner company yet. Please contact your Work Immersion teacher.', 'error');
    return;
  }

  // Real-time Philippines GMT+8 check for shift hours and days
  const phNow = getPhilippinesTime();
  const dayOfWeek = phNow.getDay();
  const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
  const shiftEndTimeStr = currentUser.shiftEndTime || currentUser.config?.sections?.Profile?.shiftEndTime || '17:00:00';
  const shiftStartTimeStr = currentUser.shiftStartTime || currentUser.config?.sections?.Profile?.shiftStartTime || '08:00:00';
  const startParts = shiftStartTimeStr.split(':').map(Number);
  const endParts = shiftEndTimeStr.split(':').map(Number);
  const shiftStartSec = (Number.isFinite(startParts[0]) ? startParts[0] : 8) * 3600 + (Number.isFinite(startParts[1]) ? startParts[1] : 0) * 60;
  const shiftEndSec = (Number.isFinite(endParts[0]) ? endParts[0] : 17) * 3600 + (Number.isFinite(endParts[1]) ? endParts[1] : 0) * 60;
  const currentTimeSec = (phNow.getHours() * 3600) + (phNow.getMinutes() * 60) + phNow.getSeconds();

  const todayStr = (typeof getPhilippinesDateString === 'function') ? getPhilippinesDateString(phNow) : `${phNow.getFullYear()}-${String(phNow.getMonth() + 1).padStart(2, '0')}-${String(phNow.getDate()).padStart(2, '0')}`;
  const isTodayRecord = (r) => r && (r.date === todayStr || r.shiftDate === todayStr || String(r.timeIn || '').startsWith(todayStr));
  const openRecToday = (studentAttendanceRecords || studentState.attendanceRecords || []).find(r => isTodayRecord(r) && !!r.timeIn && !r.timeOut);
  if (openRecToday) {
    studentOpenAttendance = openRecToday;
    studentState.openAttendance = openRecToday;
    showToast('You are already clocked in for an active shift today.', 'warning');
    renderWorkspace();
    return;
  }
  const alreadyCompletedToday = (studentAttendanceRecords || studentState.attendanceRecords || []).some(r =>
    isTodayRecord(r) && !!r.timeOut
  );

  if (!window.__testBypassShiftHours) {
    if (alreadyCompletedToday) {
      showToast('Shift Completed: You have already recorded both Time In and Time Out for today\'s immersion session.', 'warning');
      return;
    }

    if (isWeekend) {
      showToast('Weekend Attendance Closed: Work immersion shifts are scheduled Monday through Friday only.', 'error');
      return;
    }

  if (currentTimeSec >= shiftEndSec) {
      showToast('Shift Out Time Passed: Scheduled shift hours (8:00 AM – 5:00 PM) have ended. Time In is closed for today.', 'error');
      return;
    }

    if (currentTimeSec < shiftStartSec) {
      showToast(`Early Clock-In Closed: Scheduled shift hours begin at ${formatTime('1970-01-01T' + shiftStartTimeStr)}. Time In is not open yet.`, 'error');
      return;
    }
  }

  // Mandatory late reason gate
  const lateThresholdSec = shiftStartSec + (15 * 60);
  const minutesLate = Math.floor((currentTimeSec - shiftStartSec) / 60);
  if (window.__studentLateReasonRequired || (currentTimeSec >= lateThresholdSec && !window.__studentSubmittedLateReason)) {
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
    } else if (typeof window.openFaceRegistrationModal === 'function') {
      const studentName = currentUser.displayName || currentUser.fullName || currentUser.username || 'Student';
      const lrn = currentUser.config?.sections?.Profile?.lrn || currentUser.lrn || '';
      const email = currentUser.email || '';
      window.openFaceRegistrationModal({
        student: { fullName: studentName, studentName, lrn, email, username: uname },
        currentUser,
        registeredBy: 'student',
        onRegistered: () => {
          showToast('Face registered successfully! You can now use Face Capture for attendance.', 'success');
        }
      });
    }
    return;
  }

  openFaceAttendanceModal({
    mode: 'timein',
    currentUser,
    onSuccess: async (faceResult) => {
      const now = getPhilippinesTime();
      const dateStr = (typeof getPhilippinesDateString === 'function')
        ? getPhilippinesDateString(now)
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const timeInIso = now.toISOString();
      const timeInSql = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      const studentName = currentUser.displayName || currentUser.fullName || currentUser.username || 'Student';
      const username = String(currentUser.username || '').trim().toLowerCase();
      const companyName = currentUser.config?.sections?.Profile?.company || 'Company';
      const recordId = `att-${Date.now()}`;

      // Capture real device GPS coordinates via Geolocation API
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
        verified: false,
        teacherStatus: 'pending',
        supervisorStatus: 'pending'
      };
      const prevRecordsSnapshot = Array.isArray(studentAttendanceRecords) ? [...studentAttendanceRecords] : [];
      studentAttendanceRecords = prevRecordsSnapshot.filter(r => !(r && (r.date === dateStr || r.shiftDate === dateStr) && !r.timeIn));
      studentAttendanceRecords.push(studentOpenAttendance);
      studentState.attendanceRecords = studentAttendanceRecords;
      if (!Array.isArray(studentState.reports)) studentState.reports = [];
      studentReports = studentState.reports;
      studentState.openAttendance = studentOpenAttendance;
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
            actorUsername: username,
            actorRole: 'student',
            actorId: currentUser.dbId || currentUser.id || 0,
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
          } else if (typeof syncStudentDataFromDatabase === 'function') {
            await syncStudentDataFromDatabase(currentUser).catch(() => {});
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
      } catch (e) {
        console.warn('[handleStudentTimeIn] Network warning:', e);
      }

      // — Bridge: notify supervisor, teacher, and admin that student timed in —
      emitBridgeEvent(BRIDGE_EVENTS.DTR_SUBMITTED, {
        action: 'timein',
        studentName,
        username,
        companyName,
        date: dateStr,
        timeIn: timeInSql
      }, currentUser);

      renderWorkspace();
      showToast(`Face Capture verified (${matchScore}% match)! Time in recorded successfully. Shift is active.`, 'success');
    },
    onCancel: () => {
      showToast('Face Capture scan cancelled.', 'info');
    }
  });
};


function resolveActiveOpenAttendance(user) {
  const todayDateStr = (typeof window !== 'undefined' && typeof window.getPhilippinesDateString === 'function')
    ? window.getPhilippinesDateString()
    : ((typeof getPhilippinesTime === 'function')
      ? (() => {
          const ph = getPhilippinesTime();
          return ph.getFullYear() + '-' + String(ph.getMonth() + 1).padStart(2, '0') + '-' + String(ph.getDate()).padStart(2, '0');
        })()
      : new Date().toISOString().split('T')[0]);

  const active = studentState.openAttendance;
  if (active && !active.timeOut && (active.date === todayDateStr || active.shiftDate === todayDateStr || String(active.timeIn || '').startsWith(todayDateStr))) {
    studentOpenAttendance = active;
    return active;
  }

  const activeUser = user || (typeof window !== 'undefined' ? window.currentUser : null) || (typeof getUser === 'function' ? getUser() : null);
  const uname = String(activeUser?.username || '').trim();
  if (uname && typeof localStorage !== 'undefined' && typeof getStudentStorageKey === 'function') {
    try {
      const saved = JSON.parse(localStorage.getItem(getStudentStorageKey(uname, 'currentAttendance')) || 'null');
      if (saved && saved.timeIn && !saved.timeOut && (saved.date === todayDateStr || saved.shiftDate === todayDateStr || String(saved.timeIn || '').startsWith(todayDateStr))) {
        studentOpenAttendance = saved;
        studentState.openAttendance = saved;
        return saved;
      }
    } catch (e) {}
  }

  const records = studentState.attendanceRecords || [];
  const openRec = records.find((r) => r && r.timeIn && !r.timeOut && (r.date === todayDateStr || r.shiftDate === todayDateStr || String(r.timeIn || '').startsWith(todayDateStr)));
  if (openRec) {
    studentOpenAttendance = openRec;
    studentState.openAttendance = openRec;
    return openRec;
  }
  return null;
}

async function completeStudentTimeOut({
  earlyLeaveReason = null,
  faceResult = null,
  verificationMethod = 'face_capture'
} = {}) {
  const isEarlyLeave = Boolean(earlyLeaveReason);
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return false;
  studentOpenAttendance = resolveActiveOpenAttendance(currentUser);
  if (!studentOpenAttendance) {
    showToast('No active attendance session found. Please time in first.', 'warning');
    return false;
  }

  const nowOut = getPhilippinesTime();
  const dateStr = (typeof getPhilippinesDateString === 'function')
    ? getPhilippinesDateString(nowOut)
    : `${nowOut.getFullYear()}-${String(nowOut.getMonth() + 1).padStart(2, '0')}-${String(nowOut.getDate()).padStart(2, '0')}`;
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

  const standardDailyHours = 8.0;
  let lateHours = 0;
  let elapsedHours = 0;
  let hours = 0;
  try {
    let timeInDateObj;
    if (studentOpenAttendance.timeIn && String(studentOpenAttendance.timeIn).includes('T')) {
      timeInDateObj = new Date(studentOpenAttendance.timeIn);
    } else if (studentOpenAttendance.timeIn) {
      const dStr = studentOpenAttendance.date || studentOpenAttendance.shiftDate || dateStr;
      timeInDateObj = new Date(`${dStr}T${studentOpenAttendance.timeIn}`);
    } else {
      timeInDateObj = nowOut;
    }
    const timeInMs = Number.isNaN(timeInDateObj.getTime()) ? nowOut.getTime() : timeInDateObj.getTime();
    const shiftStartParts = (currentUser.shiftStartTime || '08:00:00').split(':').map(Number);
    const shiftStartMs = new Date(nowOut.getFullYear(), nowOut.getMonth(), nowOut.getDate(), shiftStartParts[0] || 8, shiftStartParts[1] || 0, 0).getTime();
    if (timeInMs > shiftStartMs + (5 * 60 * 1000)) {
      lateHours = Math.round(((timeInMs - shiftStartMs) / 3600000) * 100) / 100;
    }
    elapsedHours = getHoursFromRange(studentOpenAttendance.timeIn, timeOutIso);
    const maxCreditedHours = Math.max(0, Math.round((standardDailyHours - lateHours) * 100) / 100);
    hours = Math.min(elapsedHours, maxCreditedHours);
  } catch (calcErr) {
    console.error('[completeStudentTimeOut] Hours calculation fallback:', calcErr);
    hours = 0;
  }

  const finalVerificationMethod = faceResult?.verificationMethod || verificationMethod || (isEarlyLeave ? 'early_leave_reason' : 'face_capture');
  const nextRemarks = earlyLeaveReason
    ? ((studentOpenAttendance.remarks ? studentOpenAttendance.remarks + ' | ' : '') + 'Early Leave: ' + earlyLeaveReason)
    : (studentOpenAttendance.remarks || '');
  const completedAttendance = {
    ...studentOpenAttendance,
    timeOut: timeOutIso,
    locationOut,
    hours,
    hoursRendered: hours,
    verificationMethod: finalVerificationMethod,
    status: (studentOpenAttendance.status === 'Late' || studentOpenAttendance.status === 'Flagged' || lateHours > 0) ? 'Late' : 'Present',
    earlyLeave: isEarlyLeave,
    earlyLeaveReason: earlyLeaveReason || null,
    remarks: nextRemarks,
    verified: false,
    teacherStatus: 'pending',
    supervisorStatus: 'pending'
  };

  let durationMsg = `${hours} hour(s)`;
  let serverRecordUpdated = false;
  try {
    const res = await fetch('api/dtr.php', {
      method: 'POST',
      cache: 'no-store',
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
        verificationMethod: finalVerificationMethod,
        earlyLeaveReason: earlyLeaveReason || null,
        earlyLeave: isEarlyLeave,
        remarks: earlyLeaveReason ? ('Early Leave: ' + earlyLeaveReason) : (isEarlyLeave ? 'Early Leave' : '')
      })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || (json && json.success === false)) {
      const errMsg = json?.error || json?.message || `Unable to record ${isEarlyLeave ? 'Early Leave' : 'Time Out'} (HTTP ${res.status}).`;
      if (/no active time in/i.test(errMsg) && typeof syncStudentDataFromDatabase === 'function') {
        await syncStudentDataFromDatabase(currentUser, true).catch(() => {});
        renderWorkspace();
      }
      showToast(errMsg, 'warning');
      return false;
    }
    serverRecordUpdated = true;
    if (json?.data?.totalDuration) {
      durationMsg = json.data.totalDuration;
    }
    if (json?.data?.hoursRendered !== undefined) {
      const sHrs = Number(json.data.hoursRendered);
      completedAttendance.hours = sHrs;
      completedAttendance.hoursRendered = sHrs;
    }
    if (json?.data?.timeOut) {
      completedAttendance.timeOut = json.data.timeOut;
    }
    if (json?.data?.id) {
      completedAttendance.id = json.data.id;
      completedAttendance.dbId = json.data.id;
    }
    if (json?.data?.earlyLeave !== undefined) {
      completedAttendance.earlyLeave = Boolean(json.data.earlyLeave);
    }
    if (json?.data?.earlyLeaveReason !== undefined) {
      completedAttendance.earlyLeaveReason = json.data.earlyLeaveReason;
    }
    if (json?.data?.status) {
      completedAttendance.status = json.data.status;
    }
    if (completedAttendance.earlyLeave) {
      completedAttendance.teacherStatus = 'pending';
      completedAttendance.supervisorStatus = 'pending';
      completedAttendance.verified = false;
    } else {
      if (json?.data?.teacherStatus) completedAttendance.teacherStatus = json.data.teacherStatus;
      if (json?.data?.supervisorStatus) completedAttendance.supervisorStatus = json.data.supervisorStatus;
      completedAttendance.verified = Boolean(
        json?.data?.verified ||
        String(completedAttendance.teacherStatus || '').toLowerCase() === 'verified'
      );
    }
  } catch (e) {
    console.error('[completeStudentTimeOut] Network error:', e);
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      showToast('Network error closing your shift. Please try again.', 'error');
      return false;
    }
  }

  const existingRecs = Array.isArray(studentState.attendanceRecords) ? studentState.attendanceRecords : (studentAttendanceRecords || []);
  studentAttendanceRecords = existingRecs.filter(r => !(
    String(r.id) === String(completedAttendance.id) ||
    String(r.id) === String(studentOpenAttendance.id) ||
    ((r.date === dateStr || r.shiftDate === dateStr || String(r.timeIn || '').startsWith(dateStr)) && !r.timeOut)
  ));
  studentAttendanceRecords.push(completedAttendance);
  studentState.attendanceRecords = studentAttendanceRecords;
  studentOpenAttendance = null;
  studentState.openAttendance = null;
  saveStudentState();
  syncSharedAttendanceRecord(completedAttendance);

  try {
    if (typeof logAction === 'function') {
      logAction(
        isEarlyLeave ? 'Early Leave Time Out' : 'Face Capture Time Out',
        currentUser,
        'attendance',
        completedAttendance.id || null,
        isEarlyLeave
          ? `Student closed shift early (${durationMsg}, Reason: ${earlyLeaveReason}, Location: ${locationOut})`
          : `Student verified with Face Capture (Match: ${faceResult?.confidence || 98}%, Location: ${locationOut})`
      ).catch(() => {});
    }
  } catch (e) {}

  emitBridgeEvent(BRIDGE_EVENTS.DTR_SUBMITTED, {
    action: 'timeout',
    earlyLeave: isEarlyLeave,
    earlyLeaveReason: earlyLeaveReason || null,
    studentName,
    username,
    companyName,
    date: dateStr,
    timeOut: timeOutSql,
    hours: completedAttendance.hoursRendered
  }, currentUser);

  renderWorkspace();
  showToast(
    isEarlyLeave
      ? `Early leave submitted and shift closed (${durationMsg}). Awaiting verification.`
      : `Face Capture verified! Time out recorded successfully. Total Duration: ${durationMsg}`,
    serverRecordUpdated ? 'success' : 'info'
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
      const ok = await completeStudentTimeOut({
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
  const activeUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  currentUser = activeUser;
  if (!currentUser || currentUser.role !== 'student') return;
  studentOpenAttendance = resolveActiveOpenAttendance(currentUser);
  if (!studentOpenAttendance) {
    showToast('No active attendance session found. Please time in first.', 'warning');
    return;
  }

  openFaceAttendanceModal({
    mode: 'timeout',
    currentUser,
    onSuccess: async (faceResult) => {
      await completeStudentTimeOut({
        earlyLeaveReason,
        faceResult,
        verificationMethod: faceResult?.verificationMethod || 'facial_recognition'
      });
    },
    onCancel: () => {
      showToast('Face Capture scan cancelled.', 'info');
    }
  });
};

window.openStudentJournalEditor = function() {
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    if (typeof showToast === 'function') showToast('Access Restricted: All pre-immersion documents must be approved before adding journals.', 'warning');
    if (typeof window.navigateStudentSection === 'function') window.navigateStudentSection('Requirements & Documents');
    return;
  }
  studentJournalView = 'add';
  studentJournalEditId = null;
  studentJournalDraft = null;
  studentState.journalView = 'add';
  studentState.journalEditId = null;
  studentState.journalDraft = null;
  studentState.activeJournalEntry = null;
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Daily Learning Journal'] = 'add';
  studentModuleViews['Daily Learning Journal'] = 'add';
  studentState.moduleViews['Accomplishment Report'] = 'add';
  studentModuleViews['Accomplishment Report'] = 'add';
  studentState.moduleViews['Reports'] = 'add';
  studentModuleViews['Reports'] = 'add';
  renderWorkspace();
};

window.openStudentJournalManagement = function() {
  studentJournalView = 'management';
  studentJournalEditId = null;
  studentJournalDraft = null;
  studentState.journalView = 'management';
  studentState.journalEditId = null;
  studentState.journalDraft = null;
  studentState.activeJournalEntry = null;
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Daily Learning Journal'] = 'management';
  studentModuleViews['Daily Learning Journal'] = 'management';
  studentState.moduleViews['Accomplishment Report'] = 'management';
  studentModuleViews['Accomplishment Report'] = 'management';
  studentState.moduleViews['Reports'] = 'management';
  studentModuleViews['Reports'] = 'management';
  renderWorkspace();
};

window.changeStudentModuleView = function(section, viewId) {
  if (!section || !viewId) return;
  const cleanSection = section.replace(/&amp;/g, '&');

  if (!studentState.moduleViews) {
    studentState.moduleViews = {};
  }
  studentState.moduleViews[cleanSection] = viewId;
  studentModuleViews[cleanSection] = viewId;

  if (cleanSection === 'Requirements & Documents' || cleanSection === 'Documents') {
    studentState.moduleViews['Requirements & Documents'] = viewId;
    studentState.moduleViews['Documents'] = viewId;
    studentModuleViews['Requirements & Documents'] = viewId;
    studentModuleViews['Documents'] = viewId;
  }

  if (cleanSection === 'Daily Learning Journal' || cleanSection === 'Accomplishment Report' || cleanSection === 'Reports') {
    studentJournalView = viewId;
    studentState.journalView = viewId;
    studentState.moduleViews['Daily Learning Journal'] = viewId;
    studentModuleViews['Daily Learning Journal'] = viewId;
    studentState.moduleViews['Accomplishment Report'] = viewId;
    studentState.moduleViews['Reports'] = viewId;
    if (viewId === 'add') {
      studentJournalEditId = null;
      studentJournalDraft = null;
      studentState.journalEditId = null;
      studentState.journalDraft = null;
      studentState.activeJournalEntry = null;
    } else if (viewId === 'management') {
      studentJournalEditId = null;
      studentJournalDraft = null;
      studentState.journalEditId = null;
      studentState.journalDraft = null;
      studentState.activeJournalEntry = null;
    }
  }

  const currentSec = window.currentSection || 'Dashboard';
  if (currentSec !== cleanSection && typeof window.navigateToSection === 'function') {
    window.navigateToSection(cleanSection);
  } else {
    renderWorkspace();
  }
};

window.viewStudentOfflineQueueModal = async function() {
  const [attQueue, jnlQueue] = await Promise.all([
    getQueue(STORES.ATTENDANCE_QUEUE).catch(() => []),
    getQueue(STORES.JOURNAL_QUEUE).catch(() => [])
  ]);

  const total = (attQueue.length || 0) + (jnlQueue.length || 0);

  let contentHtml = '';
  if (total === 0) {
    contentHtml = `
      <div style="text-align:center;padding:28px 16px;">
        <i class="fa-solid fa-circle-check" style="font-size:36px;color:#16a34a;margin-bottom:12px;display:block;"></i>
        <h4 style="margin:0 0 6px 0;">All Records Synchronized</h4>
        <p style="color:var(--text-muted, #64748b);font-size:14.5px;margin:0;">There are no offline records pending synchronization.</p>
      </div>
    `;
  } else {
    contentHtml = `
      <div class="space-y-4" style="max-height:420px;overflow-y:auto;padding:4px;">
        ${attQueue.length ? `
          <h5 style="margin:0 0 8px 0;color:#1e293b;font-size:14.5px;font-weight:700;"><i class="fa-solid fa-camera" style="color:#2563eb;margin-right:6px;"></i>Offline Attendance Records (${attQueue.length})</h5>
          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
            ${attQueue.map((item) => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div style="display:flex;align-items:center;gap:12px;">
                  ${item.photoData ? `
                    <img src="${item.photoData}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;border:1px solid #cbd5e1;" />
                  ` : `
                    <div style="width:48px;height:48px;border-radius:8px;background:#e2e8f0;display:flex;align-items:center;justify-content:center;color:#64748b;"><i class="fa-solid fa-user"></i></div>
                  `}
                  <div>
                    <strong style="font-size:14.5px;color:#0f172a;display:block;">${sanitizeHTML(item.date || '—')} (${sanitizeHTML(item.timeIn || '—')})</strong>
                    <span style="font-size:13.5px;color:#64748b;">${sanitizeHTML(item.studentName || 'Student')} &bull; Status: ${sanitizeHTML(item.status || 'Present')}</span>
                  </div>
                </div>
                <div>
                  <span class="student-badge ${item.syncStatus === 'synced' ? 'student-badge-success' : item.syncStatus === 'failed' ? 'student-badge-warning' : 'student-badge-info'}" style="font-size:13px;">
                    ${sanitizeHTML(item.syncStatus || 'Pending')}
                  </span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${jnlQueue.length ? `
          <h5 style="margin:0 0 8px 0;color:#1e293b;font-size:14.5px;font-weight:700;"><i class="fa-solid fa-book" style="color:#10b981;margin-right:6px;"></i>Offline Journals & Reflections (${jnlQueue.length})</h5>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${jnlQueue.map((item) => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div>
                  <strong style="font-size:14.5px;color:#0f172a;display:block;">${sanitizeHTML(item.date || '—')} — ${sanitizeHTML(item.tasksCompleted || 'Journal Entry')}</strong>
                  <p style="font-size:13.5px;color:#475569;margin:2px 0 0 0;line-height:1.3;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Reflection: ${sanitizeHTML(item.reflection || 'None')}</p>
                </div>
                <div>
                  <span class="student-badge ${item.syncStatus === 'synced' ? 'student-badge-success' : 'student-badge-info'}" style="font-size:13px;">
                    ${sanitizeHTML(item.syncStatus || 'Pending')}
                  </span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  openModal('Offline Records & Pending Synchronization', `
    <div class="space-y-4" style="max-width:540px;padding:4px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:14px;color:#1e40af;font-weight:600;"><i class="fa-solid fa-cloud-arrow-up" style="margin-right:6px;"></i>Storage: Persistent IndexedDB</span>
        <button type="button" class="btn btn-primary btn-small" onclick="window.triggerSync().then(() => { window.viewStudentOfflineQueueModal(); })">
          <i class="fa-solid fa-rotate"></i> Sync Now
        </button>
      </div>

      ${contentHtml}

      <div style="display:flex;justify-content:flex-end;margin-top:14px;border-top:1px solid #f1f5f9;padding-top:10px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.changeStudentJournalPage = function(page) {
  studentJournalPage = page;
  studentState.journalPage = page;
  renderWorkspace();
};

window.handleStudentJournalDraft = function() {
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;
  const form = document.getElementById('studentJournalForm');
  if (!form) return;
  const editId = studentState.journalEditId ?? studentJournalEditId;
  const date = document.getElementById('journalDate')?.value || '';
  const activitySummary = document.getElementById('journalActivity')?.value.trim() || '';
  if (!date || !activitySummary) {
    showToast('Please enter the date and daily activity before saving a draft.', 'warning');
    return;
  }

  const liveAttendance = (Array.isArray(studentState.attendanceRecords) && studentState.attendanceRecords.length)
    ? studentState.attendanceRecords
    : (Array.isArray(studentAttendanceRecords) ? studentAttendanceRecords : []);
  const openAtt = studentState.openAttendance !== undefined ? studentState.openAttendance : studentOpenAttendance;
  const shiftInfo = resolveAttendanceShiftInfo(liveAttendance, openAtt, date);
  const tInVal = shiftInfo.timeIn || '';
  const tOutVal = shiftInfo.isShiftFinished ? (shiftInfo.timeOut || '') : '';
  const computedHours = shiftInfo.isShiftFinished ? (Number(shiftInfo.hoursRendered) || 0) : 0;

  const draft = {
    id: editId || null,
    date,
    timeIn: tInVal,
    timeOut: tOutVal,
    timeInAutofilled: true,
    timeOutAutofilled: true,
    hoursRendered: computedHours,
    company: document.getElementById('journalCompany')?.value || currentUser.config?.sections?.Profile?.company || '',
    activitySummary,
    dailyActivity: activitySummary,
    skillsLearned: document.getElementById('journalSkills')?.value.trim() || '',
    problemsEncountered: document.getElementById('journalProblems')?.value.trim() || '',
    solutionsApplied: document.getElementById('journalSolutions')?.value.trim() || '',
    reflection: document.getElementById('journalReflection')?.value.trim() || '',
    supervisorRemarks: document.getElementById('journalSupervisorRemarks')?.value.trim() || '',
    attachments: Array.from(document.getElementById('journalAttachments')?.files || []).map((file) => file.name),
    status: 'draft',
    remarks: 'Draft saved locally. Submit when ready.'
  };

  studentJournalDraft = draft;
  studentState.journalDraft = draft;
  saveStudentState();
  showToast(
    shiftInfo.isShiftFinished
      ? 'Draft saved locally. Click Submit Journal when ready.'
      : 'Draft notes saved locally. Complete Time In and Time Out to submit your journal.',
    shiftInfo.isShiftFinished ? 'success' : 'info'
  );
};

window.handleStudentJournalSubmit = async function(event) {
  event.preventDefault();
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;

  const date = document.getElementById('journalDate')?.value;
  if (!date) {
    showToast('Please select a journal date.', 'warning');
    return;
  }

  const liveAttendance = (Array.isArray(studentState.attendanceRecords) && studentState.attendanceRecords.length)
    ? studentState.attendanceRecords
    : (Array.isArray(studentAttendanceRecords) ? studentAttendanceRecords : []);
  const openAtt = studentState.openAttendance !== undefined ? studentState.openAttendance : studentOpenAttendance;
  const shiftInfo = resolveAttendanceShiftInfo(liveAttendance, openAtt, date);

  if (!shiftInfo.isShiftFinished || !shiftInfo.timeIn || !shiftInfo.timeOut) {
    showToast(
      shiftInfo.isClockedIn
        ? 'You must complete Time Out for this date before submitting a journal entry.'
        : 'You must Time In and Time Out for this date before submitting a journal entry.',
      'warning'
    );
    return;
  }

  const timeIn = shiftInfo.timeIn;
  const timeOut = shiftInfo.timeOut;
  const hoursRendered = Number(shiftInfo.hoursRendered) || 0;
  const activitySummary = document.getElementById('journalActivity')?.value.trim();
  const reflection = document.getElementById('journalReflection')?.value.trim() || '';

  if (!activitySummary) {
    showToast('Please fill in your Daily Activity before submission.', 'warning');
    return;
  }
  if (!reflection) {
    showToast('Please enter your daily learning reflection.', 'warning');
    return;
  }
  const liveReports = Array.isArray(studentState.reports) ? studentState.reports : (Array.isArray(studentReports) ? studentReports : []);
  const editId = studentState.journalEditId ?? studentJournalEditId;
  const targetDateOnly = String(date || '').trim().slice(0, 10);
  const existingEntry = liveReports.find((entry) => entry && String(entry.id) !== String(editId) && String(entry.date || entry.journal_date || '').trim().slice(0, 10) === targetDateOnly);
  if (existingEntry) {
    showToast('A journal entry for this date already exists. Please edit it instead of creating a duplicate.', 'warning');
    return;
  }

  const editingTarget = editId ? findJournalById(liveReports, editId) : null;
  const resolvedDayNumber = resolveJournalDayNumber(
    { date, dayNumber: editingTarget?.dayNumber || editingTarget?.day_number },
    liveAttendance,
    liveReports,
    typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1
  );

  const skillsLearned = document.getElementById('journalSkills')?.value.trim() || '';
  const entry = {
    id: editId || `journal-${Date.now()}`,
    date,
    dayNumber: resolvedDayNumber,
    day_number: resolvedDayNumber,
    timeIn,
    timeOut,
    hoursRendered,
    company: document.getElementById('journalCompany')?.value || currentUser.config.sections?.Profile?.company || '',
    activitySummary,
    tasksCompleted: activitySummary,
    skillsLearned,
    skillsApplied: skillsLearned,
    problemsEncountered: document.getElementById('journalProblems')?.value.trim() || '',
    solutionsApplied: document.getElementById('journalSolutions')?.value.trim() || '',
    reflection,
    supervisorRemarks: document.getElementById('journalSupervisorRemarks')?.value.trim() || '',
    attachments: Array.from(document.getElementById('journalAttachments')?.files || []).map((file) => file.name),
    status: 'submitted',
    remarks: 'Submitted',
    type: 'journal'
  };

  const payload = {
    actorUsername: currentUser.username,
    actorRole: 'student',
    actorId: currentUser.id || currentUser.dbId || null,
    studentName: currentUser.displayName || currentUser.fullName || currentUser.username || '',
    username: currentUser.username,
    companyName: entry.company || currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || '',
    date: entry.date,
    dayNumber: resolvedDayNumber,
    timeIn: entry.timeIn,
    timeOut: entry.timeOut,
    hoursRendered: entry.hoursRendered,
    tasksCompleted: entry.activitySummary,
    skillsApplied: entry.skillsLearned,
    problemsEncountered: entry.problemsEncountered,
    solutionsApplied: entry.solutionsApplied,
    reflection: entry.reflection,
    photoAttachments: entry.attachments
  };

  const commitSubmittedEntry = () => {
    studentReports = liveReports.filter((item) => item && String(item.id) !== String(entry.id) && String(item.date || item.journal_date || '').trim().slice(0, 10) !== targetDateOnly);
    studentReports.unshift(entry);
    studentJournalEditId = null;
    studentJournalDraft = null;
    studentJournalView = 'management';
    studentJournalSearch = '';
    studentJournalDateFilter = '';
    studentJournalPage = 1;
    studentState.reports = studentReports;
    if (typeof window !== 'undefined') window.studentReports = studentReports;
    studentState.journalEditId = null;
    studentState.journalDraft = null;
    studentState.activeJournalEntry = null;
    studentState.journalSearch = '';
    studentState.journalDateFilter = '';
    studentState.journalPage = 1;
    studentState.journalView = 'management';
    if (!studentState.moduleViews) studentState.moduleViews = {};
    studentState.moduleViews['Daily Learning Journal'] = 'management';
    studentModuleViews['Daily Learning Journal'] = 'management';
    studentState.moduleViews['Accomplishment Report'] = 'management';
    studentModuleViews['Accomplishment Report'] = 'management';
    studentState.moduleViews['Reports'] = 'management';
    studentModuleViews['Reports'] = 'management';
    if (window.__studentPortfolioData?.accomplishments) {
      const existingAcc = Array.isArray(window.__studentPortfolioData.accomplishments.reports)
        ? window.__studentPortfolioData.accomplishments.reports
        : [];
      window.__studentPortfolioData.accomplishments.reports = [
        {
          id: entry.id,
          date: entry.date,
          dayNumber: resolvedDayNumber,
          timeIn: entry.timeIn,
          timeOut: entry.timeOut,
          hoursRendered: entry.hoursRendered,
          tasksCompleted: entry.activitySummary,
          skillsLearned: entry.skillsLearned,
          problemsEncountered: entry.problemsEncountered,
          solutionsApplied: entry.solutionsApplied,
          reflection: entry.reflection,
          photoAttachments: entry.attachments,
          supervisorRemarks: entry.supervisorRemarks,
          teacherRemarks: '',
          status: 'submitted'
        },
        ...existingAcc.filter(item => item && String(item.date || '').slice(0, 10) !== String(entry.date || '').slice(0, 10))
      ];
    }
    saveStudentState();
    logAction('Submit Journal Entry', currentUser, 'journal', null, `Submitted accomplishment journal for ${date}`).catch(() => {});
  };

  if (!isOnline()) {
    try {
      const localId = 'jnl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      await saveToQueue(STORES.JOURNAL_QUEUE, {
        localId,
        ...payload
      });
      commitSubmittedEntry();
      showToast('You are offline. Journal & reflection saved locally and queued for automatic sync.', 'info');
    } catch (e) {
      console.warn('[Journal] Failed to queue offline journal:', e);
      return;
    }
  } else {
    try {
      const resp = await fetch('api/reports.php', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        if (resp.status >= 400 && resp.status < 500) {
          showToast(resJson?.error || 'Unable to submit journal.', 'error');
          return;
        }
        throw new Error(resJson?.error || ('Server returned ' + resp.status));
      }
      if (resJson?.data?.id) {
        entry.id = resJson.data.id;
        entry.dbId = resJson.data.id;
      }
      commitSubmittedEntry();
      if (typeof window.loadStudentPortfolioData === 'function') {
        window.loadStudentPortfolioData(true).catch(() => {});
      }
      showToast('Journal with reflection submitted successfully.', 'success');
    } catch (netErr) {
      // Fallback to offline queue if server error or network dropout
      try {
        const localId = 'jnl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
        await saveToQueue(STORES.JOURNAL_QUEUE, { localId, ...payload });
        commitSubmittedEntry();
        showToast('Network error: Journal saved locally. Will sync automatically once online.', 'info');
      } catch (e) {
        return;
      }
    }
  }

  // — Bridge: notify teacher and supervisor that student submitted a journal —
  emitBridgeEvent(BRIDGE_EVENTS.JOURNAL_SUBMITTED, {
    studentName: currentUser.displayName || 'Student',
    username: currentUser.username,
    companyName: entry.company,
    date: entry.date,
    dayNumber: resolvedDayNumber,
    activitySummary: entry.activitySummary
  }, currentUser);

  renderWorkspace();
};


function resolveStudentJournalEntry(user, reportId, fallbackDate = '', fallbackDay = 0) {
  const candidates = [];
  const pushList = (arr) => {
    if (!Array.isArray(arr)) return;
    arr.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const norm = normalizeStudentJournalEntry(item, idx);
      if (norm) candidates.push(norm);
    });
  };
  pushList(studentState.reports);
  if (window.studentState && window.studentState !== studentState) pushList(window.studentState.reports);
  pushList(window.__studentPortfolioData?.accomplishments?.reports);
  pushList(window.studentReports);
  pushList(studentReports);
  if (user?.username) {
    try {
      const cached = JSON.parse(localStorage.getItem(getStudentStorageKey(user.username, 'reports')) || '[]');
      pushList(cached);
    } catch (e) {}
  }

  let found = findJournalById(candidates, reportId);
  if (!found && fallbackDate) {
    const targetDate = String(fallbackDate).trim().slice(0, 10);
    if (targetDate) {
      found = candidates.find((item) => String(item.date || item.journal_date || '').trim().slice(0, 10) === targetDate) || null;
    }
  }
  if (!found && Number(fallbackDay) > 0) {
    const dayNum = Number(fallbackDay);
    found = candidates.find((item) => Number(item.dayNumber || item.day_number) === dayNum) || null;
  }
  return found;
}

async function fetchStudentJournalEntryOnDemand(user, reportId, fallbackDate = '', fallbackDay = 0) {
  if (!user || !user.username) return null;
  try {
    const actorQs = `username=${encodeURIComponent(user.username)}&student_id=${encodeURIComponent(user.id || '')}&actorUsername=${encodeURIComponent(user.username)}&actorId=${encodeURIComponent(user.id || '')}&actorRole=student&_t=${Date.now()}`;
    const url = typeof getApiEndpoint === 'function' ? getApiEndpoint(`api/reports.php?${actorQs}`) : `api/reports.php?${actorQs}`;
    const resp = await fetch(url);
    const json = resp.ok ? await resp.json().catch(() => null) : null;
    if (json?.success && Array.isArray(json.data)) {
      const normalized = json.data.map((r, idx) => normalizeStudentJournalEntry(r, idx)).filter(Boolean);
      studentState.reports = normalized;
      studentReports = normalized;
      window.studentReports = normalized;
      saveStudentState(user);
    }
  } catch (e) {}
  return resolveStudentJournalEntry(user, reportId, fallbackDate, fallbackDay);
}

window.viewStudentReport = async function(reportId, fallbackDate = '', fallbackDay = 0) {
  const user = getUser();
  if (!user || user.role !== 'student') return;
  let report = resolveStudentJournalEntry(user, reportId, fallbackDate, fallbackDay);
  if (!report) {
    report = await fetchStudentJournalEntryOnDemand(user, reportId, fallbackDate, fallbackDay);
  }
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  if (!Array.isArray(studentState.reports)) studentState.reports = [];
  if (!findJournalById(studentState.reports, report.id)) {
    studentState.reports = [report, ...studentState.reports];
  }
  studentReports = studentState.reports;
  window.studentReports = studentState.reports;
  studentState.activeJournalEntry = report;
  studentJournalEditId = report.id;
  studentJournalView = 'view';
  studentState.journalEditId = report.id;
  studentState.journalView = 'view';
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Daily Learning Journal'] = 'view';
  studentModuleViews['Daily Learning Journal'] = 'view';
  studentState.moduleViews['Accomplishment Report'] = 'view';
  studentModuleViews['Accomplishment Report'] = 'view';
  studentState.moduleViews['Reports'] = 'view';
  studentModuleViews['Reports'] = 'view';
  if (!['Daily Learning Journal', 'Accomplishment Report', 'Reports'].includes(window.currentSection)) {
    window.currentSection = 'Daily Learning Journal';
  }
  saveStudentState(user);
  renderWorkspace();
};

window.changeStudentDocumentPage = function(page) {
  studentDocumentPage = page;
  studentState.documentPage = page;
  renderWorkspace();
};

window.changeStudentAttendancePage = function(page) {
  studentAttendancePage = page;
  studentState.attendancePage = page;
  renderWorkspace();
};

window.editStudentReport = async function(reportId, fallbackDate = '', fallbackDay = 0) {
  const user = getUser();
  if (!user || user.role !== 'student') return;
  let report = resolveStudentJournalEntry(user, reportId, fallbackDate, fallbackDay);
  if (!report) {
    report = await fetchStudentJournalEntryOnDemand(user, reportId, fallbackDate, fallbackDay);
  }
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  if (!Array.isArray(studentState.reports)) studentState.reports = [];
  if (!findJournalById(studentState.reports, report.id)) {
    studentState.reports = [report, ...studentState.reports];
  }
  studentReports = studentState.reports;
  window.studentReports = studentState.reports;
  studentState.activeJournalEntry = report;
  studentJournalEditId = report.id;
  studentJournalDraft = report;
  studentJournalView = 'add';
  studentState.journalEditId = report.id;
  studentState.journalDraft = report;
  studentState.journalView = 'add';
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Daily Learning Journal'] = 'add';
  studentModuleViews['Daily Learning Journal'] = 'add';
  studentState.moduleViews['Accomplishment Report'] = 'add';
  studentModuleViews['Accomplishment Report'] = 'add';
  studentState.moduleViews['Reports'] = 'add';
  studentModuleViews['Reports'] = 'add';
  saveStudentState(user);
  renderWorkspace();
};

window.printStudentJournal = async function(reportId, fallbackDate = '', fallbackDay = 0) {
  const user = getUser();
  let report = resolveStudentJournalEntry(user, reportId, fallbackDate, fallbackDay);
  if (!report && user?.role === 'student') {
    report = await fetchStudentJournalEntryOnDemand(user, reportId, fallbackDate, fallbackDay);
  }
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  printWindow.document.write(`<html><body><h2>Daily Learning Journal</h2><p>Date: ${report.date}</p><p>Hours: ${report.hoursRendered || 0}h</p><p>${(report.activitySummary || report.tasksCompleted || report.dailyActivity || '').replace(/\n/g, '<br>')}</p></body></html>`);
  printWindow.document.close();
  printWindow.print();
};

window.downloadCertificate = function() {
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;

  // DepEd Eligibility Guard: Certificate is only available when all requirements & evaluations are completed
  const files = window.studentFiles || [];
  const attendanceRecords = (Array.isArray(studentState?.attendanceRecords) && studentState.attendanceRecords.length) ? studentState.attendanceRecords : (window.studentAttendanceRecords || []);
  const reports = (Array.isArray(studentState?.reports) && studentState.reports.length) ? studentState.reports : (window.studentReports || []);
  const progress = typeof getStudentProgressMetrics === 'function' ? getStudentProgressMetrics(files, attendanceRecords, reports) : {};
  const compHours = Number(progress?.completedHours || 0);
  const reqHours = Number(progress?.requiredHours || 80);
  const docs = typeof getDocumentSummary === 'function' ? getDocumentSummary(files) : [];
  const totalDocs = docs.length || 7;
  const approvedDocs = docs.filter(d => d.status === 'approved').length;
  const verifiedJournals = reports.filter(r => String(r.status || '').toLowerCase() === 'approved').length;
  const liveEval = window.studentLiveEvaluation || {};
  const teacherScore = liveEval.teacherScore !== undefined && liveEval.teacherScore !== null && liveEval.teacherScore !== '' ? Number(liveEval.teacherScore) : null;
  const supervisorScore = liveEval.supervisorScore !== undefined && liveEval.supervisorScore !== null && liveEval.supervisorScore !== '' ? Number(liveEval.supervisorScore) : null;
  const hasBothEvals = teacherScore !== null && supervisorScore !== null && teacherScore > 0 && supervisorScore > 0;
  const computedFinalGrade = liveEval.finalGrade !== undefined && liveEval.finalGrade !== null && Number(liveEval.finalGrade) > 0
    ? Number(liveEval.finalGrade)
    : (hasBothEvals ? (supervisorScore * 0.60) + (teacherScore * 0.40) : null);
  const isPassed = computedFinalGrade !== null && computedFinalGrade >= 75;

  if (compHours < reqHours || compHours === 0 || approvedDocs < totalDocs || verifiedJournals < 10 || !hasBothEvals || !isPassed) {
    showToast('Certificate Locked: You must complete 80 immersion hours, all required documents, 10 journals, and receive passing evaluations before downloading.', 'warning');
    return;
  }

  const profileInfo = currentUser.config?.sections?.Profile || {};
  const studentName = profileInfo.fullName || currentUser.displayName || '';
  const lrn = profileInfo.lrn || 'N/A';
  const strand = profileInfo.strand || profileInfo.track || 'N/A';
  const company = profileInfo.company || 'Not Assigned';
  const coordinator = profileInfo.coordinator || 'Not Assigned';
  const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    showToast('Please allow popups to print/download your certificate.', 'warning');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Certificate of Completion - ${sanitizeHTML(studentName)}</title>
      <style>
        @page { size: landscape; margin: 15mm; }
        body {
          font-family: 'Times New Roman', Times, serif;
          margin: 0;
          padding: 24px;
          background: #f8fafc;
          color: #1e293b;
          display: flex;
          justify-content: center;
          align-items: center;
          min-height: 90vh;
        }
        .cert-container {
          background: #ffffff;
          border: 12px double #1e3a8a;
          padding: 40px 48px;
          width: 860px;
          text-align: center;
          box-shadow: 0 10px 25px rgba(0,0,0,0.1);
          position: relative;
        }
        .cert-header {
          font-size: 15.5px;
          letter-spacing: 2px;
          text-transform: uppercase;
          color: #475569;
          margin-bottom: 6px;
        }
        .cert-school {
          font-size: 22px;
          font-weight: bold;
          color: #1e3a8a;
          letter-spacing: 1px;
          margin: 0 0 16px 0;
        }
        .cert-title {
          font-family: 'Georgia', serif;
          font-size: 34px;
          font-weight: bold;
          color: #0f172a;
          text-transform: uppercase;
          letter-spacing: 3px;
          border-bottom: 2px solid #cbd5e1;
          padding-bottom: 12px;
          margin: 16px auto;
          width: 80%;
        }
        .cert-body {
          font-size: 16px;
          line-height: 1.7;
          color: #334155;
          margin: 20px 0;
        }
        .student-name {
          font-family: 'Georgia', serif;
          font-size: 30px;
          font-weight: bold;
          color: #1e3a8a;
          text-decoration: underline;
          margin: 12px 0;
        }
        .cert-details {
          font-size: 16px;
          color: #475569;
          margin-bottom: 36px;
        }
        .signatures {
          display: flex;
          justify-content: space-around;
          margin-top: 48px;
        }
        .sig-block {
          text-align: center;
          width: 240px;
        }
        .sig-line {
          border-top: 1.5px solid #1e293b;
          margin-top: 36px;
          padding-top: 6px;
          font-weight: bold;
          font-size: 15.5px;
        }
        .sig-title {
          font-size: 13.5px;
          color: #64748b;
        }
        @media print {
          body { background: transparent; padding: 0; }
          .cert-container { box-shadow: none; width: 100%; border-width: 8px; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="cert-container">
        <div class="cert-header">Republic of the Philippines &bull; Department of Education &bull; Region X</div>
        <div class="cert-school">TAGOLOAN SENIOR HIGH SCHOOL</div>
        <div style="font-size: 14.5px; color: #64748b; margin-top: -12px; margin-bottom: 16px;">Senior High School Work Immersion Program</div>
        
        <div class="cert-title">Certificate of Completion</div>
        
        <div class="cert-body">
          This is to certify that
          <div class="student-name">${sanitizeHTML(studentName)}</div>
          <div style="font-size: 15.5px; color: #64748b;">LRN: ${sanitizeHTML(lrn)} &bull; Strand: ${sanitizeHTML(strand)}</div>
          <p style="margin: 18px 0;">
            has satisfactorily completed <strong>80 Hours</strong> of mandatory Senior High School Work Immersion training at <strong>${sanitizeHTML(company)}</strong>, fulfilling all academic competencies and requirements prescribed by the Department of Education.
          </p>
        </div>
        
        <div class="cert-details">
          Given this ${sanitizeHTML(todayStr)} at Tagoloan, Misamis Oriental, Philippines.
        </div>
        
        <div class="signatures">
          <div class="sig-block">
            <div class="sig-line">${sanitizeHTML(coordinator)}</div>
            <div class="sig-title">Work Immersion Teacher Coordinator</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">Industry Supervisor</div>
            <div class="sig-title">${sanitizeHTML(company)}</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">School Principal</div>
            <div class="sig-title">Tagoloan Senior High School</div>
          </div>
        </div>
      </div>
      <script>
        window.onload = function() {
          window.print();
        };
      <\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
  showToast('Certificate generated for printing / saving as PDF.', 'success');
};

window.previewDocument = function(targetKey) {
  if (!targetKey) {
    showToast('Invalid requirement identifier.', 'error');
    return;
  }

  const requirementNames = {
    'app-letter': 'Application Letter',
    'application-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'mayor-s-clearance': "Mayor's Clearance",
    "mayor's clearance": "Mayor's Clearance",
    "mayors clearance": "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'medical-certificate': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'certificate-of-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition',
    'certificate-of-recognition': 'Certificate of Recognition'
  };

  const rawKey = String(targetKey || '').trim();
  const normTarget = rawKey.toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const cleanKey = slugify(rawKey);
  const cleanKeyNoApos = slugify(rawKey.replace(/'/g, ''));
  const docName = requirementNames[cleanKey] || requirementNames[cleanKeyNoApos] || requirementNames[rawDocLower(rawKey)] || (normTarget === 'mayorsclearance' ? "Mayor's Clearance" : rawKey);
  function rawDocLower(s) { return String(s || '').toLowerCase(); }

  const files = window.studentFiles || [];
  const matchingFiles = files.filter(item => {
    const name = String(item.document_name || item.documentName || item.name || '');
    const normItem = name.toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
    return name.toLowerCase() === String(docName).toLowerCase() || 
           normItem === normTarget || 
           (item.id && String(item.id) === rawKey);
  });
  if (matchingFiles.length > 1) {
    matchingFiles.sort((a, b) => ((Number(b.version) || 0) - (Number(a.version) || 0)) || ((Number(b.id) || 0) - (Number(a.id) || 0)));
  }
  const file = matchingFiles[0];
  
  if (!file) {
    showToast('File details not found for ' + docName, 'error');
    return;
  }

  const resolvedTitle = file.document_name || file.documentName || docName;
  openModal('Document Details - ' + resolvedTitle, buildStudentDocumentPreviewModalHtml({ file, docName }));
};

window.replaceStudentDocumentFile = async function(inputEl, docName, oldFileId) {
  if (!inputEl || !inputEl.files || !inputEl.files.length) return;
  const file = inputEl.files[0];

  if (!currentUser || currentUser.role !== 'student') {
    showToast('Only student users can replace documents.', 'error');
    inputEl.value = '';
    return;
  }

  const existingFile = (window.studentFiles || []).find(f => 
    (f.id && Number(f.id) === Number(oldFileId)) || 
    (String(f.documentName || f.document_name || '').toLowerCase() === String(docName).toLowerCase())
  );
  if (existingFile && String(existingFile.status || '').toLowerCase() === 'approved') {
    showToast('This document has already been approved and cannot be replaced.', 'warning');
    inputEl.value = '';
    return;
  }

  // File size validation (10MB limit)
  if (file.size > 10 * 1024 * 1024) {
    showToast('File "' + file.name + '" exceeds the 10MB size limit.', 'warning');
    inputEl.value = '';
    return;
  }

  // Extension validation
  const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
  const ext = String(file.name.split('.').pop() || '').toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    showToast('Unsupported file type. Please upload a PDF, Word document, Excel sheet, or image.', 'warning');
    inputEl.value = '';
    return;
  }

  try {
    showToast(`Uploading replacement: ${file.name}...`, 'info');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', currentUser.username || currentUser.userId || '');
    formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
    formData.append('category', 'Requirements');
    formData.append('documentName', docName);
    if (oldFileId) {
      formData.append('replaceFileId', oldFileId);
    }

    const res = await fetch('api/files.php', {
      method: 'POST',
      body: formData
    });
    const json = await res.json();

    if (json.success) {
      if (json.data) {
        if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
        const dName = String(json.data.documentName || json.data.document_name || docName).toLowerCase();
        window.studentFiles = window.studentFiles.filter(f => 
          (!oldFileId || Number(f.id) !== Number(oldFileId)) &&
          (String(f.documentName || f.document_name || '').toLowerCase() !== dName)
        );
        window.studentFiles.unshift(json.data);
      }
      closeModal();
      showToast(`"${docName}" replaced successfully with ${file.name}!`, 'success');
      if (typeof renderStudentWorkspace === 'function') {
        renderStudentWorkspace(true);
      } else if (typeof window.refreshStudentDocuments === 'function') {
        window.refreshStudentDocuments();
      }
    } else {
      showToast(json.error || 'Failed to replace file.', 'error');
    }
  } catch (err) {
    console.error('File replacement error:', err);
    showToast('Replacement failed: ' + (err.message || 'Network error'), 'error');
  } finally {
    inputEl.value = '';
  }
};

window.openStudentAnnouncementDetail = async function(id) {
  const announcements = window.__studentInboxAnnouncements || getAnnouncementsForRole('student') || [];
  const ann = announcements.find(a => String(a.id) === String(id));
  if (!ann) return;

  // Mark as read in backend and update UI
  try {
    await markAnnouncementAsRead(id, currentUser);
    ann.isRead = true;
    ann.is_read = true;
  } catch (e) {}

  const meta = typeof getAnnouncementPriorityMeta === 'function'
    ? getAnnouncementPriorityMeta(ann.priority)
    : { accent: '#2563eb', className: 'announcement-priority-general', label: ann.priority || 'General Notice' };

  openModal(`Announcement: ${sanitizeHTML(ann.title)}`, `
    <div class="space-y-4" style="padding:8px;">
      <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0; border-left:5px solid ${meta.accent}; display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
        <div>
          <h4 style="margin:0 0 4px 0; font-size:16px; color:#0f172a;">${sanitizeHTML(ann.title)}</h4>
          <p style="margin:0 0 2px 0; font-size:14px; color:#64748b;">From: <strong>${sanitizeHTML(ann.authorName || ann.createdBy || 'Teacher Coordinator')}</strong></p>
          <p style="margin:0; font-size:13.5px; color:#94a3b8;"><i class="fa-regular fa-clock"></i> ${ann.createdAt ? new Date(ann.createdAt).toLocaleString() : 'Recent'}</p>
        </div>
        <span class="announcement-type ${meta.className}"><span class="announcement-priority-dot"></span>${sanitizeHTML(meta.label)}</span>
      </div>
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:16px; font-size:15.5px; line-height:1.6; color:#1e293b; white-space:pre-wrap;">
        ${sanitizeHTML(ann.message || '')}
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal(); if(window.renderWorkspace) window.renderWorkspace();">Close</button>
      </div>
    </div>
  `);
};

window.unsubmitDocument = function(fileId, docName) {
  if (!fileId) {
    showToast('Cannot unsubmit this document: file ID missing.', 'error');
    return;
  }
  const file = (window.studentFiles || []).find(f => Number(f.id) === Number(fileId));
  if (file && String(file.status || '').toLowerCase() === 'approved') {
    showToast('This document has already been approved and cannot be unsubmitted.', 'warning');
    return;
  }
  confirmAction({
    title: 'Unsubmit Document',
    message: `Are you sure you want to unsubmit "${docName}"? This will remove your submission so you can upload a new file.`,
    confirmLabel: 'Unsubmit',
    onConfirm: async () => {
      try {
        const res = await fetch(`api/files.php?id=${encodeURIComponent(fileId)}`, {
          method: 'DELETE'
        });
        const json = await res.json();
        if (json.success) {
          if (Array.isArray(window.studentFiles)) {
            window.studentFiles = window.studentFiles.filter(f => Number(f.id) !== Number(fileId) && String(f.document_name || f.documentName || '').toLowerCase() !== String(docName).toLowerCase());
          }
          closeModal();
          showToast(`"${docName}" has been unsubmitted.`, 'info');
          renderStudentWorkspace();
        } else {
          showToast(json.error || 'Failed to unsubmit document.', 'error');
        }
      } catch (err) {
        showToast('Error unsubmitting document: ' + err.message, 'error');
      }
    }
  });
};

window.handleStudentPasswordSubmit = async function(event) {
  event.preventDefault();
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;

  const currentPassword = document.getElementById('currentPassword')?.value.trim();
  const newPassword = document.getElementById('newPassword')?.value.trim();
  const confirmPassword = document.getElementById('confirmPassword')?.value.trim();

  if (!currentPassword || !newPassword || !confirmPassword) {
    showToast('Please enter all password fields.', 'warning');
    return;
  }
  if (newPassword !== confirmPassword) {
    showToast('New password and confirmation do not match.', 'warning');
    return;
  }
  const pwErr = validateComplexPassword(newPassword);
  if (pwErr) {
    showToast(pwErr, 'warning');
    return;
  }

  try {
    const qs = new URLSearchParams();
    if (currentUser.id) qs.set('id', String(currentUser.id));
    else qs.set('username', currentUser.username);
    qs.set('actorUsername', currentUser.username);
    qs.set('actorRole', currentUser.role || 'student');
    if (currentUser.id) qs.set('actorId', String(currentUser.id));

    const json = await apiRequest(`api/users.php?${qs.toString()}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Actor-Username': currentUser.username || '',
        'X-Actor-Role': currentUser.role || 'student'
      },
      body: JSON.stringify({
        username: currentUser.username,
        actorUsername: currentUser.username,
        actorRole: currentUser.role || 'student',
        actorId: currentUser.id,
        password: newPassword,
        currentPassword: currentPassword
      })
    });
    if (json && json.success) {
      delete currentUser.password;
      setSession('user', currentUser);
      showToast('Password updated successfully in database.', 'success');
      const form = document.getElementById('studentPasswordForm');
      if (form) form.reset();
    } else {
      showToast(json.error || 'Unable to update password.', 'error');
    }
  } catch (error) {
    showToast(error.message || 'Unable to update password.', 'error');
  }
};

window.uploadRequirement = function(requirementId) {
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;
  const requirementNames = {
    'app-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition'
  };
  const docName = requirementNames[requirementId] || requirementId;

  openModal('Upload Requirement - ' + docName, `
    <div class="admin-modal-body">
      <h4>Upload ${sanitizeHTML(docName)}</h4>
      <p class="muted">Select the file you want to upload for this requirement.</p>
      <form id="uploadRequirementForm" class="admin-form" novalidate>
        <div class="form-group">
          <label>Select File (PDF, DOC, JPG, PNG)</label>
          <input type="file" id="requirementFile" class="form-input" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
        </div>
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="submit">Upload</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
        </div>
      </form>
    </div>
  `, () => {
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
    document.getElementById('uploadRequirementForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('requirementFile');
      if (!fileInput || !fileInput.files.length) {
        showToast('Please select a file to upload.', 'warning');
        return;
      }
      const file = fileInput.files[0];
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('userId', currentUser.username);
        formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
        formData.append('category', 'Requirements');
        formData.append('documentName', docName);

        const res = await fetch('api/files.php', { method: 'POST', body: formData });
        const json = await res.json();
        if (json.success) {
          if (json.data) {
            if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
            const dName = (json.data.documentName || json.data.document_name || '').toLowerCase();
            const idx = window.studentFiles.findIndex(f => 
              (f.id && f.id === json.data.id) || 
              ((f.documentName || f.document_name || '').toLowerCase() === dName)
            );
            if (idx >= 0) {
              window.studentFiles[idx] = json.data;
            } else {
              window.studentFiles.unshift(json.data);
            }
          }

          // — Bridge: notify teacher and admin that requirement was uploaded —
          emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_UPLOADED, {
            studentName: currentUser.displayName || currentUser.username,
            username: currentUser.username,
            actorUsername: currentUser.username,
            actorRole: currentUser.role || 'student',
            documentName: docName,
            fileName: file.name
          }, currentUser);

          showToast(`Document "${file.name}" uploaded successfully.`, 'success');
          closeModal();
          renderStudentWorkspace(true);
        } else {
          showToast(json.error || 'Upload failed.', 'error');
        }
      } catch (err) {
        showToast('Upload failed: ' + err.message, 'error');
      }
    });
  });
};


window.resubmitRequirement = function(requirementId) {
  currentUser = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  if (!currentUser || currentUser.role !== 'student') return;
  const requirementNames = {
    'app-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition'
  };
  const docName = requirementNames[requirementId] || requirementId;

  openModal('Resubmit Requirement - ' + docName, `
    <div class="admin-modal-body">
      <h4>Resubmit ${sanitizeHTML(docName)}</h4>
      <p class="muted">Upload the revised document. Previous feedback will be reviewed by the coordinator.</p>
      <form id="resubmitRequirementForm" class="admin-form" novalidate>
        <div class="form-group">
          <label>Select Revised File</label>
          <input type="file" id="resubmitFile" class="form-input" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
        </div>
        <div class="form-group">
          <label>Remarks (Optional)</label>
          <textarea id="resubmitRemarks" class="form-input" rows="3" placeholder="Add any notes for the coordinator..."></textarea>
        </div>
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="submit">Resubmit</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
        </div>
      </form>
    </div>
  `, () => {
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
    document.getElementById('resubmitRequirementForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('resubmitFile');
      if (!fileInput || !fileInput.files.length) {
        showToast('Please select a file to resubmit.', 'warning');
        return;
      }
      const file = fileInput.files[0];
      const remarks = document.getElementById('resubmitRemarks')?.value.trim();
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('userId', currentUser.username);
        formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
        formData.append('category', 'Requirements');
        formData.append('documentName', docName);
        if (remarks) formData.append('remarks', remarks);

        const res = await fetch('api/files.php', { method: 'POST', body: formData });
        const json = await res.json();
        if (json.success) {
          if (json.data) {
            if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
            const dName = (json.data.documentName || json.data.document_name || '').toLowerCase();
            const idx = window.studentFiles.findIndex(f => 
              (f.id && f.id === json.data.id) || 
              ((f.documentName || f.document_name || '').toLowerCase() === dName)
            );
            if (idx >= 0) {
              window.studentFiles[idx] = json.data;
            } else {
              window.studentFiles.unshift(json.data);
            }
          }

          // — Bridge: notify teacher and admin that requirement was resubmitted —
          emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_UPLOADED, {
            studentName: currentUser.displayName || currentUser.username,
            username: currentUser.username,
            actorUsername: currentUser.username,
            actorRole: currentUser.role || 'student',
            documentName: docName,
            fileName: file.name,
            resubmission: true
          }, currentUser);

          showToast(`Document "${file.name}" resubmitted successfully.`, 'success');
          closeModal();
          renderStudentWorkspace(true);
        } else {
          showToast(json.error || 'Resubmission failed.', 'error');
        }
      } catch (err) {
        showToast('Resubmission failed: ' + err.message, 'error');
      }
    });
  });
};


export async function exportDigitalPortfolio() {
  const user = (typeof getUser === 'function' ? getUser() : null) ||
               window.currentUser ||
               (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('user') ? JSON.parse(sessionStorage.getItem('user')) : null) ||
               (typeof localStorage !== 'undefined' && localStorage.getItem('currentUser') ? JSON.parse(localStorage.getItem('currentUser')) : null);

  if (!user || user.role !== 'student') {
    showToast('Please sign in as a student to print/export your digital portfolio.', 'warning');
    return;
  }

  // Pre-open blank tab synchronously in user gesture call-stack to bypass popup blockers
  let printWindow = null;
  try {
    printWindow = window.open('about:blank', '_blank');
    if (printWindow && printWindow.document) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>Preparing Official DepEd Portfolio Record...</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              height: 100vh;
              margin: 0;
              background: #0f172a;
              color: #f8fafc;
            }
            .loader {
              text-align: center;
              max-width: 460px;
              padding: 32px;
              background: #1e293b;
              border-radius: 12px;
              box-shadow: 0 10px 25px rgba(0,0,0,0.5);
              border: 1px solid #334155;
            }
            .spinner {
              width: 44px;
              height: 44px;
              border: 4px solid #334155;
              border-top-color: #3b82f6;
              border-radius: 50%;
              animation: spin 0.8s linear infinite;
              margin: 0 auto 16px;
            }
            @keyframes spin { to { transform: rotate(360deg); } }
            h2 { margin: 0 0 8px; font-size: 19px; color: #fff; font-weight: 700; }
            p { color: #94a3b8; font-size: 15px; line-height: 1.5; margin: 0; }
          </style>
        </head>
        <body>
          <div class="loader">
            <div class="spinner"></div>
            <h2>Preparing DepEd Portfolio Record</h2>
            <p>Compiling all 45 pages according to official DepEd Order No. 30, s. 2017 format. Loading print preview...</p>
          </div>
        </body>
        </html>
      `);
    }
  } catch (e) {
    printWindow = null;
  }

  showToast('Preparing 45-page DepEd Portfolio record...', 'info');
  const username = user.username || (window.__studentPortfolioData?.profile?.username) || 'student';

  let portfolioData = window.__studentPortfolioData || {};
  try {
    const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(username)}`);
    const json = await res.json();
    if (json && json.success && json.data) {
      portfolioData = json.data;
      window.__studentPortfolioData = json.data;
    }
  } catch (e) {
    console.warn('Could not refresh portfolio data from server, using local cache', e);
  }

  {
    const missing = [];
    if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
      missing.push('Compliance Documents (7/7 approved)');
    }
    const hrs = Number(portfolioData?.attendance?.totalHours ?? portfolioData?.summary?.hoursCompleted ?? 0) || 0;
    if (hrs < 80) missing.push(`Attendance & 80h Target (${Math.round(hrs * 10) / 10}/80h)`);
    const jCount = Math.max(
      Number(portfolioData?.accomplishments?.daysRecorded || 0),
      Array.isArray(portfolioData?.accomplishments?.reports) ? portfolioData.accomplishments.reports.length : 0,
      Array.isArray(window.studentReports) ? window.studentReports.filter(r => !['returned', 'draft'].includes(String(r.status || '').toLowerCase().trim())).length : 0
    );
    if (jCount < 10) missing.push(`Daily Learning Journals (${jCount}/10 entries)`);
    const fg = Number(portfolioData?.finalGrade?.final_grade ?? window.studentLiveEvaluation?.finalGrade ?? 0) || 0;
    const eg = String(portfolioData?.summary?.evaluationGrade || '').trim().toLowerCase();
    if (!(fg > 0 || (eg !== '' && eg !== 'pending'))) missing.push('Performance Evaluation');

    if (missing.length > 0) {
      if (printWindow && !printWindow.closed) printWindow.close();
      showToast(`Portfolio export is locked until all requirements are completed: ${missing.join(', ')}.`, 'warning');
      return;
    }
  }

  const htmlGen = typeof generateOfficialPortfolioHtml === 'function'
    ? generateOfficialPortfolioHtml
    : (typeof window.generateOfficialPortfolioHtml === 'function' ? window.generateOfficialPortfolioHtml : null);

  if (!htmlGen) {
    if (printWindow && !printWindow.closed) printWindow.close();
    showToast('Portfolio generator component is loading. Please try again.', 'warning');
    return;
  }

  const html = htmlGen(portfolioData, user);

  // If popup window is opened, render directly into it
  if (printWindow && !printWindow.closed) {
    try {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      showToast('DepEd Portfolio preview ready. You can print or save as PDF.', 'success');
      return;
    } catch (err) {
      console.warn('Error writing to printWindow, trying fallback iframe:', err);
    }
  }

  // Fallback: If popup was blocked or failed, inject invisible iframe into current DOM to trigger print
  try {
    let iframe = document.getElementById('portfolioPrintFrame');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'portfolioPrintFrame';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
    }
    iframe.contentWindow.document.open();
    iframe.contentWindow.document.write(html);
    iframe.contentWindow.document.close();
    showToast('Opening print dialog for official DepEd Portfolio...', 'info');
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {
        window.print();
      }
    }, 700);
  } catch (e) {
    window.print();
  }
}
window.exportDigitalPortfolio = exportDigitalPortfolio;

window.openFaceRegistrationModal = openFaceRegistrationModal;

window.studentEnrollFacialBiometrics = function() {
  const activeUser = currentUser || window.currentUser;
  if (!activeUser) return;
  const uname = String(activeUser.username || activeUser.email || '').trim().toLowerCase();
  const studentName = activeUser.displayName || activeUser.fullName || activeUser.username || 'Student';
  const lrn = activeUser.config?.sections?.Profile?.lrn || activeUser.lrn || '';
  const email = activeUser.email || '';

  const sId = Number(activeUser.config?.sections?.Profile?.id || activeUser.studentProfileId || activeUser.studentId || (typeof window !== 'undefined' && window.__studentLiveProfile?.id) || 0);

  openFaceRegistrationModal({
    student: { id: sId, studentId: sId, fullName: studentName, studentName, lrn, email, username: uname },
    currentUser: activeUser,
    registeredBy: 'student',
    onRegistered: () => {
      showToast('Face registered successfully! You can now use Face Capture for attendance time in.', 'success');
      if (typeof window.renderStudentWorkspace === 'function') {
        window.renderStudentWorkspace(false);
      } else if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    }
  });
};

window.showStudentChangePhotoModal = function() {
  const activeUser = currentUser || window.currentUser;
  if (!activeUser) return;
  const profile = activeUser.config?.sections?.Profile || {};
  const uname = String(activeUser.username || activeUser.email || '').trim().toLowerCase();
  let currentPhoto = profile.photo || activeUser.photo || activeUser.facePhoto || activeUser.face_photo || window.__studentLiveProfile?.face_photo || '';
  const defaultPhotoUri = avatarDataUri(profile.fullName || activeUser.displayName, 140);
  if (currentPhoto && (!currentPhoto.startsWith('data:image/') && !currentPhoto.startsWith('uploads/') && !currentPhoto.startsWith('http')) || (currentPhoto && currentPhoto.length < 50)) {
    currentPhoto = '';
  }

  const isFaceRegistered = Boolean(
    window.__studentFaceInfoCache?.[uname]?.registered ||
    window.__studentLiveProfile?.has_face_registered ||
    window.__studentLiveProfile?.face_descriptor ||
    (typeof localStorage !== 'undefined' && localStorage.getItem(`capstone_student_face_registered_${uname}`) === 'true')
  );

  const content = `
    <div style="padding:16px 20px; text-align:center;">
      <div style="margin-bottom:18px;">
        <div style="position:relative; width:112px; height:112px; margin:0 auto 14px auto; border-radius:50%; overflow:hidden; border:3px solid #4338ca; box-shadow:0 6px 16px rgba(67,56,202,0.22); cursor:pointer; background:#f1f5f9;" onclick="if (typeof closeModal === 'function') closeModal(); if (window.studentEnrollFacialBiometrics) { window.studentEnrollFacialBiometrics(); } else if (window.openFaceRegistrationModal) { window.openFaceRegistrationModal(); }" title="Click to scan or register face">
          <img id="studentPhotoModalPreview" src="${sanitizeHTML(currentPhoto || defaultPhotoUri)}" alt="Profile Preview" style="width:100%; height:100%; object-fit:cover;" onerror="this.onerror=null;this.src='${defaultPhotoUri}';" />
          <div style="position:absolute; inset:0; background:rgba(15,23,42,0.55); display:flex; flex-direction:column; align-items:center; justify-content:center; color:#fff; opacity:0; transition:opacity 0.2s ease;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0'">
            <i class="fa-solid fa-camera" style="font-size:24px;"></i>
            <span style="font-size:13px; margin-top:4px; font-weight:600;">Scan Face</span>
          </div>
        </div>
        <h4 style="margin:0 0 4px 0; font-size:17px; font-weight:700; color:#1e293b;">${sanitizeHTML(profile.fullName || activeUser.displayName)}</h4>
        <p style="margin:0; font-size:14.5px; color:#64748b;">${sanitizeHTML(profile.track || 'TVL-ICT')} &bull; ${sanitizeHTML(profile.section || 'Grade 12')}</p>
        <div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:4px 12px; border-radius:20px; font-size:13.5px; font-weight:600; background:${isFaceRegistered ? '#ecfdf5' : '#fffbeb'}; color:${isFaceRegistered ? '#059669' : '#d97706'}; border:1px solid ${isFaceRegistered ? '#a7f3d0' : '#fde68a'};">
          <i class="fa-solid ${isFaceRegistered ? 'fa-circle-check' : 'fa-triangle-exclamation'}"></i>
          <span>${isFaceRegistered ? 'Face Registered for Attendance (80%–100% Match)' : 'Face Not Yet Registered'}</span>
        </div>
        <p style="margin:12px auto 0 auto; max-width:380px; font-size:14px; color:#64748b; line-height:1.5;">Profile photo is captured directly through face recognition for attendance verification (80%–100% match required).</p>
      </div>

      <div style="display:flex; justify-content:center; gap:10px; margin-bottom:18px;">
        <button type="button" class="btn btn-primary" onclick="if (typeof closeModal === 'function') closeModal(); if (window.studentEnrollFacialBiometrics) { window.studentEnrollFacialBiometrics(); } else if (window.openFaceRegistrationModal) { window.openFaceRegistrationModal(); }" style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; padding:9px 20px; font-weight:600; background:#4338ca; border-color:#4338ca; border-radius:8px; color:#ffffff; box-shadow:0 3px 10px rgba(67,56,202,0.25);" title="Register facial biometrics for Attendance Time In">
          <i class="fa-solid fa-camera"></i> ${isFaceRegistered ? 'Re-scan / Update Registered Face' : 'Register Face for Attendance'}
        </button>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal('Change Profile Picture', content);
};

window.showStudentEditProfileModal = function() {
  window.__upfEditMode = true;
  if (typeof window.navigateToSection === 'function') {
    window.navigateToSection('Profile');
  }
  setTimeout(() => {
    document.getElementById('upfEditProfileCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
};

window.studentFiles = window.studentFiles || [];
window.studentReports = (Array.isArray(studentState.reports) && studentState.reports.length)
  ? studentState.reports
  : (window.studentReports || studentReports || []);
window.studentAttendanceRecords = (Array.isArray(studentState.attendanceRecords) && studentState.attendanceRecords.length)
  ? studentState.attendanceRecords
  : (window.studentAttendanceRecords || studentAttendanceRecords || []);

window.toggleCheck = function(idx) {
  const data = currentUser.config.sections[currentSection];
  if (data && data.checklist && data.checklist[idx]) {
    data.checklist[idx].done = !data.checklist[idx].done;
    renderWorkspace();
  }
};

let teacherDataUpdateTimer = null;
if (typeof window.addEventListener === 'function') {
  window.addEventListener('teacher-data-updated', () => {
    if (currentUser?.role === 'teacher') {
      clearTimeout(teacherDataUpdateTimer);
      teacherDataUpdateTimer = setTimeout(() => {
        if (typeof renderWorkspace === 'function') {
          renderWorkspace();
        }
      }, 400);
    }
  });

  window.addEventListener('admin:refresh-workspace', () => {
    if (currentUser?.role === 'admin') {
      renderDashboard();
    }
  });

  window.addEventListener('admin:navigate-section', (event) => {
    const sectionName = event?.detail?.section;
    if (sectionName && currentUser?.role === 'admin') {
      currentSection = sectionName;
      updateNavActiveState();
      renderDashboard();
    }
  });
}

window.uploadNewDocument = async function(inputEl, docKeyOrName) {
  if (!inputEl || !inputEl.files || !inputEl.files.length) return;
  const file = inputEl.files[0];
  const user = window.currentUser || currentUser;
  if (!user) {
    showToast('Please log in to upload documents.', 'error');
    inputEl.value = '';
    return;
  }

  const rawDoc = docKeyOrName || inputEl.getAttribute('data-doc-name') || inputEl.dataset?.docName || inputEl.getAttribute('data-doc-key') || '';
  const decodedDoc = String(rawDoc)
    .replace(/&#x27;|&#39;|&apos;|'|'|`/g, "'")
    .replace(/&amp;/g, '&')
    .trim();

  // Resolve official document name
  const requirementNames = {
    'application-letter': 'Application Letter',
    'application letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'barangay clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'police clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'mayor-s-clearance': "Mayor's Clearance",
    "mayor's clearance": "Mayor's Clearance",
    "mayors clearance": "Mayor's Clearance",
    'medical-certificate': 'Medical Certificate',
    'medical certificate': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'parent consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'industry assignment': 'Industry Assignment',
    'certificate-of-completion': 'Certificate of Completion',
    'certificate of completion': 'Certificate of Completion',
    'certificate-of-recognition': 'Certificate of Recognition',
    'certificate of recognition': 'Certificate of Recognition'
  };

  const cleanKey = slugify(decodedDoc);
  const cleanKeyNoApos = slugify(String(decodedDoc).replace(/'/g, ''));
  const normVal = String(decodedDoc).toLowerCase().replace(/[^a-z0-9]/g, '');

  let docName = requirementNames[cleanKey] || requirementNames[cleanKeyNoApos] || requirementNames[String(decodedDoc).toLowerCase()];
  if (!docName) {
    if (normVal === 'mayorsclearance') {
      docName = "Mayor's Clearance";
    } else {
      const match = (STUDENT_DOCUMENTS || []).find(d => 
        slugify(d) === cleanKey || 
        slugify(String(d).replace(/'/g, '')) === cleanKeyNoApos || 
        String(d).toLowerCase().replace(/[^a-z0-9]/g, '') === normVal
      );
      docName = match || decodedDoc;
    }
  }

  if (file.size > 10 * 1024 * 1024) {
    showToast(`File "${file.name}" exceeds the 10MB limit.`, 'warning');
    inputEl.value = '';
    return;
  }

  const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
  const ext = String(file.name.split('.').pop() || '').toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    showToast('Please upload a PDF, Word document, Excel file, or Image (JPG, PNG).', 'warning');
    inputEl.value = '';
    return;
  }

  try {
    showToast(`Uploading ${docName} (${file.name})...`, 'info');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', user.username || '');
    formData.append('studentDbId', user.id || user.dbId || '');
    if (user.studentProfileId || window.__studentLiveProfile?.id) {
      formData.append('studentProfileId', String(user.studentProfileId || window.__studentLiveProfile?.id));
    }
    formData.append('category', 'Requirements');
    formData.append('documentName', docName);

    const res = await fetch('api/files.php', { method: 'POST', body: formData });
    const json = await res.json();

    if (json && json.success) {
      if (json.data) {
        if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
        const normName = String(json.data.document_name || json.data.documentName || docName).toLowerCase();
        window.studentFiles = window.studentFiles.filter(f => 
          String(f.document_name || f.documentName || f.name || '').toLowerCase() !== normName
        );
        window.studentFiles.unshift(json.data);

        try {
          if (user.username) {
            localStorage.setItem(`student_${user.username}_files`, JSON.stringify(window.studentFiles));
          }
          const raw = localStorage.getItem('capstone_files');
          let localArr = raw ? JSON.parse(raw) : [];
          if (Array.isArray(localArr)) {
            localArr = localArr.filter(f => String(f.document_name || f.documentName || f.name || '').toLowerCase() !== normName);
            localArr.unshift(json.data);
            localStorage.setItem('capstone_files', JSON.stringify(localArr));
          }
        } catch (e) {}
      }
      showToast(`${docName} uploaded successfully!`, 'success');
      if (typeof window.renderNav === 'function') {
        window.renderNav();
      }
      if (typeof window.renderStudentWorkspace === 'function') {
        window.renderStudentWorkspace(true);
      } else if (typeof renderWorkspace === 'function') {
        renderWorkspace();
      }
    } else {
      showToast(json?.error || 'Failed to upload document.', 'error');
    }
  } catch (err) {
    console.error('File upload error:', err);
    showToast('Upload failed: ' + (err.message || 'Network error'), 'error');
  } finally {
    inputEl.value = '';
  }
};

window.replaceStudentDocumentFile = window.uploadNewDocument;

export { checkStudentLateStatus };

