import { logAction } from '../../../storage/auditStorage.js';
import { studentState, saveStudentState, loadStudentState } from '../studentState.js?v=20261208_v14';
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
  getHoursFromRange,
  resolveJournalDayNumber
} from '../studentHelpers.js?v=20261209_v2';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261208_v1';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead } from '../../../storage/announcementStorage.js?v=20261208_v14';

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
let studentAttendancePage = studentState.attendancePage;
let studentModuleViews = studentState.moduleViews;

window.openStudentJournalEditor = function() {
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    if (typeof showToast === 'function') showToast('Access Restricted: All pre-immersion documents must be approved before adding journals.', 'warning');
    if (typeof window.navigateStudentSection === 'function') window.navigateStudentSection('Requirements & Documents');
    return;
  }
  studentJournalView = 'add';
  studentJournalEditId = null;
  studentJournalDraft = null;
  renderWorkspace();
};

window.openStudentJournalManagement = function() {
  studentJournalView = 'management';
  studentJournalEditId = null;
  studentJournalDraft = null;
  renderWorkspace();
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
  renderWorkspace();
};

window.handleStudentJournalDraft = function() {
  if (!currentUser || currentUser.role !== 'student') return;
  const form = document.getElementById('studentJournalForm');
  if (!form) return;
  const tInVal = document.getElementById('journalTimeIn')?.value || '';
  const tOutVal = document.getElementById('journalTimeOut')?.value || '';
  const hoursEl = document.getElementById('journalHoursRendered');
  const computedHours = (hoursEl?.dataset.autofilled === '1' && Number(hoursEl.value) > 0)
    ? Number(hoursEl.value)
    : getHoursFromRange(tInVal, tOutVal);
  const draft = {
    id: studentJournalEditId || `journal-${Date.now()}`,
    date: document.getElementById('journalDate')?.value || '',
    timeIn: tInVal,
    timeOut: tOutVal,
    hoursRendered: computedHours,
    company: document.getElementById('journalCompany')?.value || currentUser.config.sections?.Profile?.company || '',
    activitySummary: document.getElementById('journalActivity')?.value.trim() || '',
    skillsLearned: document.getElementById('journalSkills')?.value.trim() || '',
    problemsEncountered: document.getElementById('journalProblems')?.value.trim() || '',
    solutionsApplied: document.getElementById('journalSolutions')?.value.trim() || '',
    reflection: document.getElementById('journalReflection')?.value.trim() || '',
    supervisorRemarks: document.getElementById('journalSupervisorRemarks')?.value.trim() || '',
    attachments: Array.from(document.getElementById('journalAttachments')?.files || []).map((file) => file.name),
    status: 'pending',
    remarks: 'Draft saved locally. Submit when ready.'
  };

  if (!draft.date || !draft.timeIn || !draft.timeOut || !draft.activitySummary) {
    showToast('Please complete the required fields before saving a draft.', 'warning');
    return;
  }

  if (draft.timeOut <= draft.timeIn) {
    showToast('Time Out must be later than Time In.', 'warning');
    return;
  }

  studentJournalDraft = draft;
  if (studentJournalEditId) {
    studentReports = Array.isArray(studentReports) ? studentReports.map((entry) => entry.id === studentJournalEditId ? { ...entry, ...draft } : entry) : [];
  } else {
    studentReports = Array.isArray(studentReports) ? [draft, ...studentReports] : [draft];
  }
  saveStudentState();
  renderWorkspace();
  showToast('Draft saved successfully.', 'success');
};

window.handleStudentJournalSubmit = async function(event) {
  event.preventDefault();
  if (!currentUser || currentUser.role !== 'student') return;

  const date = document.getElementById('journalDate')?.value;
  const timeIn = document.getElementById('journalTimeIn')?.value;
  const timeOut = document.getElementById('journalTimeOut')?.value;
  const activitySummary = document.getElementById('journalActivity')?.value.trim();
  const reflection = document.getElementById('journalReflection')?.value.trim() || '';
  const hoursEl = document.getElementById('journalHoursRendered');
  const hoursRendered = (hoursEl?.dataset.autofilled === '1' && Number(hoursEl.value) > 0)
    ? Number(hoursEl.value)
    : getHoursFromRange(timeIn, timeOut);

  if (!date || !timeIn || !timeOut || !activitySummary) {
    showToast('Please fill in the required journal fields before submission.', 'warning');
    return;
  }
  if (!reflection) {
    showToast('Please enter your daily learning reflection.', 'warning');
    return;
  }
  if (timeOut <= timeIn) {
    showToast('Time Out must be later than Time In.', 'warning');
    return;
  }
  const existingEntry = (studentReports || []).find((entry) => entry.id !== studentJournalEditId && entry.date === date);
  if (existingEntry) {
    showToast('A journal entry for this date already exists. Please edit it instead of creating a duplicate.', 'warning');
    return;
  }

  const editingTarget = studentJournalEditId
    ? (studentReports || []).find((item) => item.id === studentJournalEditId)
    : null;
  const curDayNumber = resolveJournalDayNumber(
    { date, dayNumber: editingTarget?.dayNumber || editingTarget?.day_number },
    studentState?.attendanceRecords || [],
    studentReports,
    typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1
  );
  const entry = {
    id: studentJournalEditId || `journal-${Date.now()}`,
    date,
    dayNumber: curDayNumber,
    day_number: curDayNumber,
    timeIn,
    timeOut,
    hoursRendered,
    company: document.getElementById('journalCompany')?.value || currentUser.config.sections?.Profile?.company || '',
    activitySummary,
    skillsLearned: document.getElementById('journalSkills')?.value.trim() || '',
    problemsEncountered: document.getElementById('journalProblems')?.value.trim() || '',
    solutionsApplied: document.getElementById('journalSolutions')?.value.trim() || '',
    reflection,
    supervisorRemarks: document.getElementById('journalSupervisorRemarks')?.value.trim() || '',
    attachments: Array.from(document.getElementById('journalAttachments')?.files || []).map((file) => file.name),
    status: 'submitted',
    remarks: 'Submitted for review.',
    type: 'journal'
  };

  studentReports = Array.isArray(studentReports) ? studentReports.filter((item) => item.id !== entry.id) : [];
  studentReports.unshift(entry);
  studentJournalEditId = null;
  studentJournalDraft = null;
  studentJournalView = 'management';
  saveStudentState();
  logAction('Submit Journal Entry', currentUser, 'journal', null, `Submitted accomplishment journal for ${date}`).catch(() => {});

  const payload = {
    actorUsername: currentUser.username,
    actorRole: 'student',
    actorId: currentUser.id || currentUser.dbId || null,
    studentName: currentUser.displayName || currentUser.fullName || currentUser.username || '',
    username: currentUser.username,
    companyName: entry.company || currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || '',
    date: entry.date,
    dayNumber: curDayNumber,
    day_number: curDayNumber,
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

  if (!isOnline()) {
    try {
      const localId = 'jnl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      await saveToQueue(STORES.JOURNAL_QUEUE, {
        localId,
        ...payload
      });
      showToast('You are offline. Journal & reflection saved locally and queued for automatic sync.', 'info');
    } catch (e) {
      console.warn('[Journal] Failed to queue offline journal:', e);
    }
  } else {
    try {
      const resp = await fetch('api/reports.php', {
        method: 'POST',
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
        saveStudentState();
      }
      if (typeof window.loadStudentPortfolioData === 'function') {
        window.loadStudentPortfolioData(true).catch(() => {});
      }
      showToast('Journal with reflection submitted successfully.', 'success');
    } catch (netErr) {
      
      try {
        const localId = 'jnl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
        await saveToQueue(STORES.JOURNAL_QUEUE, { localId, ...payload });
        showToast('Network error: Journal saved locally. Will sync automatically once online.', 'info');
      } catch (e) {}
    }
  }

  renderWorkspace();
};

window.viewStudentReport = function(reportId) {
  if (!currentUser || currentUser.role !== 'student') return;
  const liveReports = Array.isArray(studentState.reports) ? studentState.reports : (Array.isArray(studentReports) ? studentReports : []);
  const report = liveReports.find((item) => item && String(item.id) === String(reportId));
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  studentJournalEditId = report.id;
  studentJournalView = 'view';
  studentState.journalEditId = report.id;
  studentState.journalView = 'view';
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Accomplishment Report'] = 'view';
  studentModuleViews['Accomplishment Report'] = 'view';
  studentState.moduleViews['Reports'] = 'view';
  studentModuleViews['Reports'] = 'view';
  renderWorkspace();
};
window.editStudentReport = function(reportId) {
  if (!currentUser || currentUser.role !== 'student') return;
  const liveReports = Array.isArray(studentState.reports) ? studentState.reports : (Array.isArray(studentReports) ? studentReports : []);
  const report = liveReports.find((item) => item && String(item.id) === String(reportId));
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  studentJournalEditId = report.id;
  studentJournalDraft = report;
  studentJournalView = 'add';
  studentState.journalEditId = report.id;
  studentState.journalDraft = report;
  studentState.journalView = 'add';
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews['Accomplishment Report'] = 'add';
  studentModuleViews['Accomplishment Report'] = 'add';
  studentState.moduleViews['Reports'] = 'add';
  studentModuleViews['Reports'] = 'add';
  renderWorkspace();
};

window.printStudentJournal = function(reportId) {
  const liveReports = Array.isArray(studentState.reports) ? studentState.reports : (Array.isArray(studentReports) ? studentReports : []);
  const report = liveReports.find((item) => item && String(item.id) === String(reportId));
  if (!report) {
    showToast('Journal entry not found.', 'error');
    return;
  }
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  printWindow.document.write(`<html><body><h2>Journal Entry</h2><p>Date: ${report.date}</p><p>Hours: ${report.hoursRendered || 0}h</p><p>${(report.activitySummary || report.dailyActivity || '').replace(/\n/g, '<br>')}</p></body></html>`);
  printWindow.document.close();
  printWindow.print();
};

window.saveStudentNarrativeReport = async function() {
  const textarea = document.getElementById('narrativeReflectionTextarea');
  if (!textarea) return;
  const text = textarea.value.trim();
  const user = window.currentUser || {};
  if (!user.username) {
    showToast('User session expired. Please re-login.', 'error');
    return;
  }
  window.__studentReflectionText = text;
  localStorage.setItem(`capstone_student_reflection_${user.username}`, text);
  try {
    const res = await fetch('api/reflection.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: user.username,
        reflectionText: text,
        wordCount: text ? text.split(/\s+/).length : 0
      })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast('Narrative report and reflection saved successfully!', 'success');
    } else {
      showToast('Reflection saved locally.', 'info');
    }
  } catch (err) {
    showToast('Reflection saved locally.', 'info');
  }
  if (typeof renderWorkspace === 'function') renderWorkspace();
};

export function initStudentJournalActions() {
  currentUser = getUser();
}
