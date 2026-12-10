import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261210_v60';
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
  getHoursFromRange,
  areAllRequirementsApproved
} from '../studentHelpers.js?v=20261210_v60';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements, getAnnouncementPriorityMeta } from '../../../storage/announcementStorage.js?v=20261210_v56';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261210_v60';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

/**
 * Determine immersion status based on student data.
 */
function getImmersionStatus(progress, files, studentAttendanceRecords, studentReports, infoSheetComplete) {
  if (!infoSheetComplete) return { label: 'Onboarding', cls: 'student-badge-info', color: '#2563eb' };
  const docs = getDocumentSummary(files);
  const totalDocs = docs.length || 7;
  const approvedDocs = docs.filter(d => d.status === 'approved').length;
  const hasAttendance = studentAttendanceRecords.length > 0;
  const compHours = Number(progress?.completedHours) || 0;
  const reqHours = Number(progress?.requiredHours) || 80;
  const evaluationData = window.studentLiveEvaluation || {};
  const hasBothEvals = evaluationData && Number(evaluationData.teacherScore) > 0 && Number(evaluationData.supervisorScore) > 0;
  const passedGrade = evaluationData && Number(evaluationData.finalGrade) >= 75;

  if (compHours >= reqHours && compHours > 0 && hasBothEvals && passedGrade && approvedDocs >= totalDocs) {
    return { label: 'Completed', cls: 'student-badge-success', color: '#10b981' };
  }
  if (compHours >= reqHours && compHours > 0) {
    return { label: 'Pending Evaluation', cls: 'student-badge-warning', color: '#f59e0b' };
  }
  if (compHours > 0 || hasAttendance) return { label: 'Ongoing', cls: 'student-badge-warning', color: '#f59e0b' };
  if (approvedDocs < totalDocs) return { label: 'Pending Approval', cls: 'student-badge-warning', color: '#f59e0b' };
  return { label: 'Ready to Start', cls: 'student-badge-info', color: '#2563eb' };
}

/**
 * Render horizontal progress stepper showing the student immersion journey.
 */
function renderImmersionStepper(progress, files, studentAttendanceRecords, studentReports, infoSheetComplete) {
  const docs = getDocumentSummary(files);
  const approvedDocs = docs.filter(d => d.status === 'approved').length;
  const totalDocs = docs.length || 7;
  const hasJournals = studentReports.length > 0;
  const evaluationData = window.studentLiveEvaluation || {};
  const hasEvals = !!(evaluationData && Number(evaluationData.teacherScore) > 0 && Number(evaluationData.supervisorScore) > 0);
  const passedGrade = evaluationData && Number(evaluationData.finalGrade) >= 75;
  const portfolioData = window.__studentPortfolioData;
  const portfolioReady = portfolioData && (portfolioData.completeness?.percent || 0) >= 80;
  const compHours = Number(progress?.completedHours) || 0;
  const reqHours = Number(progress?.requiredHours) || 80;
  const isAllComplete = compHours >= reqHours && compHours > 0 && hasEvals && passedGrade && approvedDocs >= totalDocs && !!portfolioReady;

  const steps = [
    { id: 1, label: 'Student Information Sheet', icon: 'fa-id-card', done: !!infoSheetComplete, active: !infoSheetComplete },
    { id: 2, label: 'Pre-Immersion Documents', icon: 'fa-folder-open', done: approvedDocs >= totalDocs, active: infoSheetComplete && approvedDocs < totalDocs },
    { id: 3, label: 'Attendance Started', icon: 'fa-clock', done: studentAttendanceRecords.length > 0, active: approvedDocs >= totalDocs && studentAttendanceRecords.length === 0 },
    { id: 4, label: 'Daily Journals', icon: 'fa-book-open', done: hasJournals, active: studentAttendanceRecords.length > 0 && !hasJournals },
    { id: 5, label: 'Adviser Verification', icon: 'fa-user-check', done: hasEvals, active: hasJournals && !hasEvals },
    { id: 6, label: 'Digital Portfolio', icon: 'fa-id-card', done: !!portfolioReady, active: hasEvals && !portfolioReady },
    { id: 7, label: 'Certificate Ready', icon: 'fa-award', done: isAllComplete, active: portfolioReady && !isAllComplete }
  ];

  return `
    <section class="student-stepper-card" style="grid-column: span 12; padding:20px 24px; border-radius:12px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
        <h4 style="margin:0; font-size:15.5px; font-weight:700; color:#0f172a;">Immersion Journey</h4>
        <span style="font-size:13.5px; color:#64748b;">${steps.filter(s => s.done).length} of ${steps.length} stages completed</span>
      </div>
      <div style="display:flex; align-items:flex-start; gap:0; overflow-x:auto; padding-bottom:4px;">
        ${steps.map((step, idx) => {
          const isDone = step.done;
          const isActive = step.active;
          const stepColor = isDone ? '#10b981' : isActive ? '#2563eb' : '#cbd5e1';
          const bgColor = isDone ? '#ecfdf5' : isActive ? '#eff6ff' : '#f8fafc';
          const textColor = isDone ? '#065f46' : isActive ? '#1e40af' : '#94a3b8';
          return `
            <div style="display:flex; flex-direction:column; align-items:center; flex:1; min-width:80px; position:relative;">
              ${idx < steps.length - 1 ? `<div style="position:absolute; top:16px; left:50%; width:100%; height:2px; background:${isDone ? '#10b981' : '#e2e8f0'}; z-index:0;"></div>` : ''}
              <div style="width:32px; height:32px; border-radius:50%; background:${bgColor}; border:2px solid ${stepColor}; display:flex; align-items:center; justify-content:center; font-size:14.5px; color:${stepColor}; z-index:1; flex-shrink:0; margin-bottom:6px;">
                <i class="fa-solid ${isDone ? 'fa-check' : step.icon}" style="font-size:13.5px;"></i>
              </div>
              <span style="font-size:12.5px; color:${textColor}; text-align:center; font-weight:${isActive ? '700' : isDone ? '600' : '500'}; line-height:1.3; max-width:80px;">${step.label}</span>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

export function renderStudentDashboard(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const currentSection = ctx.currentSection || window.currentSection || 'Dashboard';
  const section = currentSection;
  const sectionInfo = ctx.sectionInfo || currentUser?.config?.sections?.[section] || {};
  const studentAttendanceRecords = ctx.studentAttendanceRecords || studentState.attendanceRecords || [];
  const studentReports = ctx.studentReports || studentState.reports || [];
  const studentOpenAttendance = ctx.studentOpenAttendance !== undefined ? ctx.studentOpenAttendance : studentState.openAttendance;
  const studentModuleViews = ctx.studentModuleViews || studentState.moduleViews || {};
  const studentJournalView = ctx.studentJournalView || studentState.journalView || 'management';
  const studentJournalDraft = ctx.studentJournalDraft || studentState.journalDraft || null;
  const studentJournalEditId = ctx.studentJournalEditId || studentState.journalEditId || null;
  const studentJournalSearch = ctx.studentJournalSearch || studentState.journalSearch || '';
  const studentJournalStatusFilter = ctx.studentJournalStatusFilter || studentState.journalStatusFilter || 'all';
  const studentJournalDateFilter = ctx.studentJournalDateFilter || studentState.journalDateFilter || '';
  const studentJournalSort = ctx.studentJournalSort || studentState.journalSort || 'newest';
  const studentJournalPage = ctx.studentJournalPage || studentState.journalPage || 1;
  const studentDocumentQuery = ctx.studentDocumentQuery || studentState.documentQuery || '';
  const studentDocumentStatusFilter = ctx.studentDocumentStatusFilter || studentState.documentStatusFilter || 'all';
  const studentDocumentSort = ctx.studentDocumentSort || studentState.documentSort || 'name';
  const studentDocumentPage = ctx.studentDocumentPage || studentState.documentPage || 1;
  const studentAttendanceQuery = ctx.studentAttendanceQuery || studentState.attendanceQuery || '';
  const studentAttendanceStatusFilter = ctx.studentAttendanceStatusFilter || studentState.attendanceStatusFilter || 'all';
  const studentAttendanceSort = ctx.studentAttendanceSort || studentState.attendanceSort || 'newest';
  const studentAttendancePage = ctx.studentAttendancePage || studentState.attendancePage || 1;
  let html = '';
  let files = ctx.files || window.studentFiles;
  if (!Array.isArray(files) || !files.length) {
    try {
      const raw = localStorage.getItem(`student_${currentUser?.username}_files`);
      if (raw) files = JSON.parse(raw);
    } catch (e) {}
  }
  if (!Array.isArray(files)) files = [];
  const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
  const studentKpis = getStudentKpis(files, studentAttendanceRecords, studentReports);
  const profileInfo = currentUser.config.sections.Profile || {};
  const pendingDocs = getDocumentSummary(files).filter(doc => !doc.uploaded);
  const partnerCompany = profileInfo.company || sectionInfo.assignedIndustry || '';
  const partnerAddress = profileInfo.companyAddress || '';
  const workplaceSupervisor = profileInfo.workplaceSupervisor || '';
  const supervisorContact = profileInfo.supervisorContact || '';
  const teacherCoordinator = profileInfo.coordinator || profileInfo.teacherAdviser || sectionInfo.assignedCoordinator || '';
  const infoSheetComplete = !!window.__studentInfoSheetComplete;
  const immersionStatus = getImmersionStatus(progress, files, studentAttendanceRecords, studentReports, infoSheetComplete);
  const hasLoggedHours = progress.completedHours > 0;

  const docs = getDocumentSummary(files);
  const allReqsApproved = areAllRequirementsApproved(files);
  const hasApprovedDocs = docs.length > 0 && docs.every(d => d.status === 'approved');
  const isFinished = allReqsApproved && hasApprovedDocs;

  if (!isFinished) {
    return `
      <div class="dashboard-grid">
        ${renderImmersionStepper(progress, files, studentAttendanceRecords, studentReports, infoSheetComplete)}
        <section class="student-summary-card" style="grid-column: span 12; text-align: center; padding: 40px 24px; background: #ffffff; border: 1.5px dashed #cbd5e1; border-radius: 12px; margin-top: 8px;">
          <div style="width: 52px; height: 52px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 22px; margin-bottom: 14px;">
            <i class="fa-solid fa-folder-open"></i>
          </div>
          <h4 style="margin: 0 0 6px 0; font-size: 17px; font-weight: 700; color: #0f172a;">Pre-Immersion Clearance in Progress</h4>
          <p class="muted" style="max-width: 540px; margin: 0 auto 18px auto; font-size: 15px; line-height: 1.5;">
            Welcome to your Work Immersion Portal! Please complete your Student Information Sheet and submit your required pre-immersion documents. Once approved by your Teacher Coordinator, your full dashboard, shift tracking, and immersion tools will automatically be unlocked.
          </p>
          <button type="button" class="btn btn-primary" onclick="window.navigateStudentSection ? window.navigateStudentSection('Requirements &amp; Documents') : window.navigateToSection('Requirements &amp; Documents')" style="font-size: 14.5px; font-weight: 600; padding: 10px 22px; display: inline-flex; align-items: center; gap: 8px;">
            <i class="fa-solid fa-file-arrow-up"></i> Go to Requirements &amp; Documents
          </button>
        </section>
      </div>
    `;
  }

  const activityItems = [
    ...studentAttendanceRecords.slice(-4).reverse().map(record => ({
      label: `${record.timeOut ? (formatTime(record.timeOut) || 'Recent') : (formatTime(record.timeIn) || 'Recent')} \u2014 ${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}`,
      detail: `${record.timeOut ? 'Timed Out' : 'Timed In'} (Facial Recognition) \u2022 ${formatDate(record.date || record.shiftDate)}`
    })),
    ...studentReports.slice(0, 3).map(report => ({
      label: `Journal: ${sanitizeHTML(report.activitySummary || 'Daily Log')} (${formatDate(report.date)})`,
      detail: report.status === 'approved' ? 'Approved by Coordinator' : report.status === 'rejected' ? 'Needs revision' : 'Pending review'
    }))
  ].slice(0, 5);

  html += `
    <div class="dashboard-grid student-dashboard-home">
      <section class="hero-card student-hero-card">
        <div style="display:flex; align-items:center; gap:16px;">
          <div style="width:58px; height:58px; border-radius:50%; overflow:hidden; border:2px solid rgba(255,255,255,0.45); flex-shrink:0; background:rgba(255,255,255,0.12);">
            <img id="studentDashboardHeroAvatar" src="${sanitizeHTML(window.__studentLiveProfile?.photo || profileInfo.photo || currentUser.photo || avatarDataUri(profileInfo.fullName || currentUser.displayName, 120))}" alt="${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}" style="width:100%; height:100%; object-fit:cover; display:block;" onerror="this.onerror=null;this.src='${avatarDataUri(profileInfo.fullName || currentUser.displayName, 120)}'" />
          </div>
          <div>
            <h3>${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}</h3>
            <p>Track your work immersion progress, requirements, and upcoming tasks below.</p>
          </div>
        </div>
        <div class="hero-highlight">
          <div><strong>${progress.completedHours}h</strong><span>hours rendered</span></div>
          <div><strong>${progress.documentComplete}%</strong><span>documents done</span></div>
        </div>
      </section>

      <div class="student-dashboard-subhead" style="display: flex; align-items: center; justify-content: space-between; grid-column: span 12; margin: 4px 0 0 0;">
        <h2 style="font-size: 20px; font-weight: 700; color: #1e293b; margin: 0; letter-spacing: -0.01em;">Dashboard</h2>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="badge" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:13.5px; font-weight:700; padding:4px 12px; border-radius:999px; display:inline-flex; align-items:center; gap:5px;">
            <i class="fa-solid fa-calendar-day" style="font-size:13px;"></i>
            Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} of 10
          </span>
          <span class="badge ${immersionStatus.cls}" style="font-size: 13.5px; font-weight: 700; padding: 4px 12px; border-radius: 999px; display: inline-flex; align-items: center; gap: 5px;">
            <i class="fa-solid fa-circle" style="font-size: 7px;"></i>
            ${immersionStatus.label}
          </span>
        </div>
      </div>

      ${renderImmersionStepper(progress, files, studentAttendanceRecords, studentReports, infoSheetComplete)}

      <div class="kpi-grid student-kpi-grid" style="grid-column: span 12; margin-bottom: 0;">
        ${studentKpis.map(kpi => `
          <div class="kpi-card">
            <p class="kpi-label">${sanitizeHTML(kpi.label)}</p>
            <p class="kpi-value">${sanitizeHTML(kpi.value)}</p>
          </div>
        `).join('')}
      </div>

      <section class="student-summary-card">
        <div class="section-heading-row"><h4>Student Information</h4></div>
        <div class="details-list">
          <div class="detail-item"><dt>Name</dt><dd>${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}</dd></div>
          <div class="detail-item"><dt>Track / Strand</dt><dd>${sanitizeHTML(profileInfo.track || 'ICT')}</dd></div>
          <div class="detail-item"><dt>LRN</dt><dd>${sanitizeHTML(profileInfo.lrn || 'N/A')}</dd></div>
          <div class="detail-item"><dt>Section</dt><dd>${sanitizeHTML(profileInfo.section || 'ICT-1')}</dd></div>
        </div>
      </section>

      <section class="student-summary-card" style="border-left: 3px solid #2563eb;">
        <div class="section-heading-row">
          <h4>Assigned Partner Company</h4>
          ${partnerCompany ? '<span class="student-badge student-badge-success">Active Placement</span>' : '<span class="student-badge student-badge-warning">Not Assigned</span>'}
        </div>
        ${partnerCompany ? `
        <div class="details-list">
          <div class="detail-item"><dt>Company</dt><dd><strong>${sanitizeHTML(partnerCompany)}</strong></dd></div>
          ${partnerAddress ? `<div class="detail-item"><dt>Address</dt><dd>${sanitizeHTML(partnerAddress)}</dd></div>` : ''}
          ${workplaceSupervisor ? `<div class="detail-item"><dt>Supervisor</dt><dd>${sanitizeHTML(workplaceSupervisor)}</dd></div>` : ''}
          ${supervisorContact ? `<div class="detail-item"><dt>Supervisor Contact</dt><dd>${sanitizeHTML(supervisorContact)}</dd></div>` : ''}
          ${teacherCoordinator ? `<div class="detail-item"><dt>WI Coordinator</dt><dd>${sanitizeHTML(teacherCoordinator)}</dd></div>` : ''}
        </div>
        ` : '<p class="muted" style="margin:0;">No partner company assigned yet. Please wait for your coordinator to assign you.</p>'}
      </section>

      ${hasLoggedHours ? `
      <section class="student-summary-card">
        <div class="section-heading-row"><h4>Hours Summary</h4></div>
        <div class="student-dashboard-scroll">
          <div class="summary-row"><span>Total Required Hours</span><strong>${progress.requiredHours}h</strong></div>
          <div class="summary-row"><span>Hours Completed</span><strong>${progress.completedHours}h</strong></div>
          <div class="summary-row"><span>Remaining Hours</span><strong>${progress.remainingHours}h</strong></div>
          <div class="summary-row"><span>Attendance Status</span><strong>${sanitizeHTML(progress.attendanceStatus)}</strong></div>
        </div>
      </section>

      <section class="overview-card">
        <div class="section-heading-row"><h4>Overall Progress</h4></div>
        <div class="student-dashboard-scroll">
          ${renderProgressBar('Document Completion', progress.documentComplete, '#2563eb')}
          ${renderProgressBar('Attendance Progress', progress.attendanceProgress, '#10b981')}
          ${renderProgressBar('Report Submission Progress', progress.accomplishmentComplete, '#f59e0b')}
        </div>
      </section>
      ` : ''}

      <section class="attendance-card">
        <div class="section-heading-row">
          <h4>Attendance Summary</h4>
          <span class="student-badge ${studentOpenAttendance ? 'student-badge-warning' : 'student-badge-success'}">${studentOpenAttendance ? 'Active' : 'Ready'}</span>
        </div>
        <div class="student-dashboard-scroll">
          <div class="summary-row"><span>Active Day</span><strong>Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} of 10</strong></div>
          <div class="summary-row"><span>Sessions logged</span><strong>${studentAttendanceRecords.length}</strong></div>
          <div class="summary-row"><span>Hours recorded</span><strong>${progress.completedHours}h</strong></div>
          <div class="summary-row"><span>Pending session</span><strong>${studentOpenAttendance ? 'Yes' : 'No'}</strong></div>
        </div>
      </section>

      ${pendingDocs.length > 0 ? `
      <section class="documents-card">
        <div class="section-heading-row">
          <h4>Pending Documents</h4>
          <span class="student-badge student-badge-warning">${pendingDocs.length}</span>
        </div>
        <ul class="activity-list">
          ${pendingDocs.map(doc => `
            <li>
              <strong>${sanitizeHTML(doc.name)}</strong>
              <p class="muted">Status: Pending upload</p>
            </li>
          `).join('')}
        </ul>
      </section>
      ` : ''}

      <section class="announcement-card">
        <div class="section-heading-row"><h4>Recent Announcements</h4></div>
        <div class="notification-list">
          ${(() => {
            const liveStudentAnns = getAnnouncementsForRole('student');
            if (!liveStudentAnns.length) {
              return '<p class="muted" style="padding: 12px 0; margin: 0; font-size: 14.5px;">No announcements for student interns right now.</p>';
            }
            const seenKeys = new Set();
            const uniqueAnns = liveStudentAnns.filter(item => {
              const key = `${item.title}|${item.message}`;
              if (seenKeys.has(key)) return false;
              seenKeys.add(key);
              return true;
            });
            return uniqueAnns.slice(0, 15).map(item => {
              const meta = typeof getAnnouncementPriorityMeta === 'function'
                ? getAnnouncementPriorityMeta(item.priority)
                : { accent: '#2563eb', className: 'announcement-priority-general', label: item.priority || 'General Notice' };
              const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';
              return `
              <article class="notification-item" style="border-left:3px solid ${meta.accent}; padding-left:10px; cursor:pointer;" onclick="window.openAnnouncementPopoutModal ? window.openAnnouncementPopoutModal(${Number(item.id)}) : (window.openStudentAnnouncementDetail && window.openStudentAnnouncementDetail(${Number(item.id)}))">
                <span class="notification-type ${meta.className}"><span class="announcement-priority-dot"></span>${sanitizeHTML(meta.label)}</span>
                <h5>${sanitizeHTML(item.title)}</h5>
                <p>${sanitizeHTML(item.message)}</p>
                ${safeImg ? `<img src="${safeImg}" alt="Announcement image" style="margin:6px 0; max-width:100%; max-height:150px; border-radius:8px; border:1px solid #e2e8f0; object-fit:cover; display:block;" />` : ''}
                <small>${item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recent'}</small>
              </article>
            `;
            }).join('');
          })()}
        </div>
      </section>

      ${activityItems.length > 0 ? `
      <section class="activity-card">
        <div class="section-heading-row"><h4>Recent Activity</h4></div>
        <ul class="activity-list">
          ${activityItems.map(activity => `
            <li>
              <strong>${sanitizeHTML(activity.label)}</strong>
              <p class="muted">${sanitizeHTML(activity.detail)}</p>
            </li>
          `).join('')}
        </ul>
      </section>
      ` : ''}
    </div>
  `;
  return html;
}

export function renderStudentExecutiveOverview(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const currentSection = ctx.currentSection || window.currentSection || 'Dashboard';
  const section = currentSection;
  const sectionInfo = ctx.sectionInfo || currentUser?.config?.sections?.[section] || {};
  const studentAttendanceRecords = ctx.studentAttendanceRecords || studentState.attendanceRecords || [];
  const studentReports = ctx.studentReports || studentState.reports || [];
  const studentOpenAttendance = ctx.studentOpenAttendance !== undefined ? ctx.studentOpenAttendance : studentState.openAttendance;
  const studentModuleViews = ctx.studentModuleViews || studentState.moduleViews || {};
  const studentJournalView = ctx.studentJournalView || studentState.journalView || 'management';
  const studentJournalDraft = ctx.studentJournalDraft || studentState.journalDraft || null;
  const studentJournalEditId = ctx.studentJournalEditId || studentState.journalEditId || null;
  const studentJournalSearch = ctx.studentJournalSearch || studentState.journalSearch || '';
  const studentJournalStatusFilter = ctx.studentJournalStatusFilter || studentState.journalStatusFilter || 'all';
  const studentJournalDateFilter = ctx.studentJournalDateFilter || studentState.journalDateFilter || '';
  const studentJournalSort = ctx.studentJournalSort || studentState.journalSort || 'newest';
  const studentJournalPage = ctx.studentJournalPage || studentState.journalPage || 1;
  const studentDocumentQuery = ctx.studentDocumentQuery || studentState.documentQuery || '';
  const studentDocumentStatusFilter = ctx.studentDocumentStatusFilter || studentState.documentStatusFilter || 'all';
  const studentDocumentSort = ctx.studentDocumentSort || studentState.documentSort || 'name';
  const studentDocumentPage = ctx.studentDocumentPage || studentState.documentPage || 1;
  const studentAttendanceQuery = ctx.studentAttendanceQuery || studentState.attendanceQuery || '';
  const studentAttendanceStatusFilter = ctx.studentAttendanceStatusFilter || studentState.attendanceStatusFilter || 'all';
  const studentAttendanceSort = ctx.studentAttendanceSort || studentState.attendanceSort || 'newest';
  const studentAttendancePage = ctx.studentAttendancePage || studentState.attendancePage || 1;
  let html = '';
  let files = ctx.files || window.studentFiles;
  if (!Array.isArray(files) || !files.length) {
    try {
      const raw = localStorage.getItem(`student_${currentUser?.username}_files`);
      if (raw) files = JSON.parse(raw);
    } catch (e) {}
  }
  if (!Array.isArray(files)) files = [];
  const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
  const profileInfo = currentUser.config.sections.Profile || {};
  const docSummary = getDocumentSummary(files);
  const pendingDocs = docSummary.filter(doc => !doc.uploaded);
  const totalRequirements = docSummary.length || 7;
  const approvedRequirements = docSummary.filter(d => d.status === 'approved').length;
  const verifiedJournals = studentReports.filter(r => String(r.status || '').toLowerCase() === 'approved').length;
  const compHours = Number(progress.completedHours) || 0;
  const reqHours = Number(progress.requiredHours) || 80;
  const overallReadiness = reqHours > 0 ? Math.round((compHours / reqHours) * 100) : 0;
  const evaluationData = window.studentLiveEvaluation || {};
  const hasBothEvals = evaluationData && Number(evaluationData.teacherScore) > 0 && Number(evaluationData.supervisorScore) > 0;
  const passedGrade = evaluationData && Number(evaluationData.finalGrade) >= 75;
  const isComplete = compHours >= reqHours && compHours > 0 && hasBothEvals && passedGrade && approvedRequirements >= totalRequirements && verifiedJournals >= 10;

  let comp = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  if (!comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase())) {
    try {
      const sUser = JSON.parse(sessionStorage.getItem('user') || '{}');
      const sComp = String(sUser.companyAssignment || sUser.company || window.__studentLiveProfile?.company_assignment || '').trim();
      if (sComp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(sComp.toLowerCase())) {
        comp = sComp;
      }
    } catch (e) {}
  }
  const hasCompany = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
  const isUndeployed = !hasCompany;
  const isPortfolioLocked = approvedRequirements < totalRequirements || isUndeployed;

  html += `
    <div class="module-shell">
      <section class="module-page-header">
        <div>
          <p class="eyebrow">Executive Overview</p>
          <h3>Command Center</h3>
          <p class="muted">Monitor your immersion progress, requirements, and upcoming tasks at a glance.</p>
        </div>
      </section>

      <div class="dashboard-grid">
        <section class="hero-card student-hero-card">
          <div>
            <h3>${sanitizeHTML(currentUser.displayName)}</h3>
            <p>Track your work immersion progress, requirements, and upcoming tasks in one place.</p>
          </div>
          <div class="hero-highlight">
            <div><strong>${compHours}h</strong><span>hours rendered</span></div>
            <div><strong>${progress.documentComplete}%</strong><span>documents done</span></div>
          </div>
        </section>

        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>Immersion Rendered Hours</h4>
            <span class="student-badge ${compHours >= reqHours && compHours > 0 ? 'student-badge-success' : 'student-badge-warning'}">${overallReadiness}%</span>
          </div>
          <p class="progress-stat">${compHours} / ${reqHours} Hours</p>
          <div class="progress-group">
            <div class="progress-track">
              <div class="progress-fill" style="width: ${Math.min((progress.completedHours / progress.requiredHours) * 100, 100)}%; background: #2563eb;"></div>
            </div>
          </div>
        </section>

        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>Mandatory Requirements Compliance</h4>
            <span class="student-badge ${approvedRequirements >= totalRequirements ? 'student-badge-success' : 'student-badge-warning'}">${approvedRequirements}/${totalRequirements}</span>
          </div>
          <p class="progress-stat">${approvedRequirements} of ${totalRequirements} approved</p>
          <div class="progress-group">
            <div class="progress-track">
              <div class="progress-fill" style="width: ${(approvedRequirements / totalRequirements) * 100}%; background: #10b981;"></div>
            </div>
          </div>
        </section>

        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>Submitted Learning Journals</h4>
            <span class="student-badge student-badge-info">${verifiedJournals}</span>
          </div>
          <p class="progress-stat">${verifiedJournals} submitted entries</p>
          <p class="muted">Keep submitting daily journals to track your learning progress.</p>
        </section>

        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>Digital Portfolio Readiness</h4>
            <span class="student-badge ${isPortfolioLocked ? 'student-badge-secondary' : isComplete ? 'student-badge-success' : 'student-badge-warning'}">${isPortfolioLocked ? '<i class="fa-solid fa-lock mr-1"></i> Locked' : isComplete ? 'Ready' : 'In Progress'}</span>
          </div>
          <p class="progress-stat">${isPortfolioLocked ? '<span style="color:#64748b; font-size:18px;">Locked</span>' : `${overallReadiness}% Complete`}</p>
          <p class="muted">${isPortfolioLocked ? (approvedRequirements < totalRequirements ? `Pre-immersion clearance required (${approvedRequirements}/${totalRequirements} approved)` : 'Partner company deployment required to unlock') : 'Complete all pillars to unlock your certificate.'}</p>
        </section>

        ${isComplete ? `
        <section class="student-summary-card" style="grid-column: 1 / -1; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #fff; border-color: #10b981;">
          <div class="section-heading-row" style="justify-content: space-between; align-items: center;">
            <div>
              <h4 style="color: #fff; font-size: 18px;">&#127891; Congratulations! All Requirements Complete</h4>
              <p style="color: rgba(255,255,255,0.9); margin-top: 4px;">You have fulfilled all immersion requirements. Your certificate is now available.</p>
            </div>
            <button class="btn btn-accent" type="button" onclick="window.downloadCertificate()" style="background: #fff; color: #10b981; border-color: #fff;">
              <i class="fa-solid fa-download" aria-hidden="true"></i> Download Official Certificate
            </button>
          </div>
        </section>
        ` : ''}

        ${pendingDocs.length > 0 ? `
        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>Required Action Items</h4>
            <span class="student-badge student-badge-danger">${pendingDocs.length}</span>
          </div>
          <ul class="activity-list">
            ${pendingDocs.map(doc => `
              <li>
                <strong>${sanitizeHTML(doc.name)}</strong>
                <p class="muted">Status: Pending upload</p>
                <button class="btn btn-primary btn-small" type="button" onclick="window.navigateStudentSection('Requirements &amp; Documents')">Submit Document</button>
              </li>
            `).join('')}
          </ul>
        </section>
        ` : ''}

        <section class="student-summary-card">
          <div class="section-heading-row">
            <h4>DTR Shift Clock</h4>
            <span class="student-badge ${studentOpenAttendance ? 'student-badge-warning' : ((window.__studentIsLate || window.__studentLateReasonRequired) ? 'student-badge-warning' : 'student-badge-success')}">${studentOpenAttendance ? 'Clocked In' : ((window.__studentIsLate || window.__studentLateReasonRequired) ? 'Late' : 'Clocked Out')}</span>
          </div>
          <p class="muted">Record your work hours with biometric Face Capture verification (80%–100% match).</p>
          <div class="attendance-actions" style="margin-top: 12px; display:flex; gap:10px; flex-wrap:wrap;">
            ${(() => {
              const phNow = (typeof window.getPhilippinesTime === 'function') ? window.getPhilippinesTime() : new Date();
              if (studentOpenAttendance) {
                const currentHour = phNow.getHours();
                const currentMinute = phNow.getMinutes();
                const isShiftCompletedTime = (currentHour > 17) || (currentHour === 17 && currentMinute >= 0);
                if (isShiftCompletedTime) {
                  return `
                    <button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;">
                      <i class="fa-solid fa-check mr-1"></i> Shift Complete
                    </button>
                    <button class="btn btn-primary" type="button" onclick="window.handleStudentTimeOut()" style="background:#ea580c;border-color:#ea580c;color:#fff;font-weight:700;">
                      <i class="fa-solid fa-camera mr-1"></i> Timed Out
                    </button>
                  `;
                }
                return `
                  <button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;">
                    <i class="fa-solid fa-clock mr-1"></i> Shift Ends 5 PM
                  </button>
                  <button class="btn btn-warning" type="button" onclick="window.handleStudentEarlyLeave()" style="background:#f59e0b;border-color:#f59e0b;color:#fff;font-weight:700;">
                    <i class="fa-solid fa-person-walking-arrow-right mr-1"></i> Early Leave
                  </button>
                `;
              }

              const dayOfWeek = phNow.getDay();
              const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
              const currentTimeSec = (phNow.getHours() * 3600) + (phNow.getMinutes() * 60) + phNow.getSeconds();
              const shiftEndTimeStr = currentUser.shiftEndTime || currentUser.config?.sections?.Profile?.shiftEndTime || '17:00:00';
              const shiftStartTimeStr = currentUser.shiftStartTime || currentUser.config?.sections?.Profile?.shiftStartTime || '08:00:00';
              const startParts = shiftStartTimeStr.split(':').map(Number);
              const shiftStartSec = (startParts[0] || 8) * 3600 + (startParts[1] || 0) * 60;
              const endParts = shiftEndTimeStr.split(':').map(Number);
              const shiftEndSec = (endParts[0] || 17) * 3600 + (endParts[1] || 0) * 60;
              const isBeforeShift = currentTimeSec < shiftStartSec;
              const isPastShiftEnd = currentTimeSec >= shiftEndSec;

              const todayStr = (typeof window.getPhilippinesDateString === 'function') ? window.getPhilippinesDateString(phNow) : phNow.toISOString().split('T')[0];
              const alreadyCompletedToday = (studentAttendanceRecords || []).some(r => 
                (r.date === todayStr || String(r.timeIn || '').startsWith(todayStr)) && !!r.timeOut
              );
              const comp = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
              const hasCompany = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
              const isUndeployed = !hasCompany;

              const absentTodayRec = (studentAttendanceRecords || []).find(r =>
                (r.date === todayStr || r.shiftDate === todayStr || String(r.timeIn || '').startsWith(todayStr)) &&
                String(r.status || '').trim().toLowerCase() === 'absent'
              );
              const allReqsApproved = areAllRequirementsApproved(files);
              let clockInBtn = `<button class="btn btn-primary" type="button" onclick="window.handleStudentTimeIn()"><i class="fa-solid fa-camera mr-1"></i> Clock In Shift</button>`;
              
              if (!allReqsApproved) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="All pre-immersion documents must be approved before clocking in"><i class="fa-solid fa-lock mr-1"></i> Locked (Pre-Immersion Clearance Required)</button>`;
              } else if (isUndeployed) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="Deployment required before clock in"><i class="fa-solid fa-lock mr-1"></i> Locked (Undeployed)</button>`;
              } else if (alreadyCompletedToday) {
                const todayRec = (studentAttendanceRecords || []).find(r => (r.date === todayStr || String(r.timeIn || '').startsWith(todayStr)));
                const isAutoTimedOutToday = todayRec && (todayRec.isAutoTimedOut || todayRec.needsTimeoutReason || (typeof todayRec.remarks === 'string' && todayRec.remarks.includes('Auto-timed out')));
                const hasTimeoutReason = todayRec && Boolean(todayRec.timeoutReason || todayRec.timeout_reason);
                if (isAutoTimedOutToday && !hasTimeoutReason) {
                  clockInBtn = `<button class="btn btn-warning" type="button" onclick="window.openForgotTimeoutModal(${todayRec.id || 0}, '${todayStr}')" style="background:#f59e0b;color:#fff;border:none;font-weight:700;"><i class="fa-solid fa-triangle-exclamation mr-1"></i> Auto-Timed Out: Submit Reason</button>`;
                } else if (todayRec && (todayRec.status === 'Absent' || todayRec.status === 'absent')) {
                  clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#fee2e2;color:#991b1b;border:1px solid #fecaca;cursor:not-allowed;" title="Marked Absent for today's shift"><i class="fa-solid fa-user-xmark mr-1"></i> Marked Absent</button>`;
                } else if (todayRec && (todayRec.earlyLeave || todayRec.early_leave || todayRec.earlyLeaveReason || /\bearly leave\b/i.test(String(todayRec.remarks || '')))) {
                  const earlyVer = Boolean(todayRec.verified || String(todayRec.teacherStatus || '').toLowerCase() === 'verified' || String(todayRec.supervisorStatus || '').toLowerCase() === 'approved' || String(todayRec.status || '').toLowerCase() === 'approved');
                  clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:${earlyVer ? '#dcfce7' : '#fef3c7'};color:${earlyVer ? '#166534' : '#92400e'};border:1px solid ${earlyVer ? '#86efac' : '#fde68a'};cursor:not-allowed;" title="Early leave closed for today"><i class="fa-solid fa-person-walking-arrow-right mr-1"></i> Early Leave (${earlyVer ? 'Verified' : 'Pending Verification'})</button>`;
                } else {
                  clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="Shift already completed today"><i class="fa-solid fa-lock mr-1"></i> Completed Today</button>`;
                }
              } else if (absentTodayRec) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#fee2e2;color:#991b1b;border:1px solid #fecaca;cursor:not-allowed;" title="Marked Absent for today's shift"><i class="fa-solid fa-user-xmark mr-1"></i> Marked Absent</button>`;
              } else if (isWeekend) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="Immersion shifts are Monday to Friday only"><i class="fa-solid fa-lock mr-1"></i> Shift Closed (Weekend)</button>`;
              } else if (isPastShiftEnd) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="Scheduled shift hours ended at 5:00 PM"><i class="fa-solid fa-lock mr-1"></i> Shift Closed (Ended 5 PM)</button>`;
              } else if (isBeforeShift) {
                clockInBtn = `<button class="btn btn-secondary" type="button" disabled style="background:#cbd5e1;color:#475569;cursor:not-allowed;" title="Shift begins at 8:00 AM"><i class="fa-solid fa-lock mr-1"></i> Shift Closed (Starts 8 AM)</button>`;
              } else if (window.__studentLateReasonRequired) {
                clockInBtn = `<button class="btn btn-warning" type="button" onclick="window.openLateReasonModal()" style="background:#f59e0b;color:#fff;border:none;font-weight:700;"><i class="fa-solid fa-clock mr-1"></i> Late: Specify Reason &amp; Time In</button>`;
              } else if (window.__studentSubmittedLateReason) {
                clockInBtn = `<button class="btn btn-warning" type="button" onclick="window.handleStudentTimeIn()" style="background:#f59e0b;color:#fff;border:none;font-weight:700;"><i class="fa-solid fa-camera mr-1"></i> Time In (Late)</button>`;
              }

              return `
                ${clockInBtn}
                <button class="btn btn-secondary" type="button" disabled style="cursor:not-allowed;opacity:0.6;">Clock Out Shift</button>
              `;
            })()}
          </div>
          ${studentOpenAttendance ? `
          <div class="attendance-preview" style="margin-top: 12px; padding: 12px; background: #fafbfc; border-radius: 6px;">
            <p><strong>Current Session:</strong></p>
            <p>In: ${formatTime(studentOpenAttendance.timeIn)}</p>
            <p>Location: ${sanitizeHTML(studentOpenAttendance.locationIn || 'Not tracked')}</p>
          </div>
          ` : ''}
        </section>

        ${studentAttendanceRecords.length > 0 ? `
        <section class="student-summary-card">
          <div class="section-heading-row"><h4>Recent Shift History</h4></div>
          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="table-header">Date</th>
                  <th class="table-header">Time In</th>
                  <th class="table-header">Time Out</th>
                  <th class="table-header">Hours</th>
                  <th class="table-header">Status</th>
                </tr>
              </thead>
              <tbody>
                ${studentAttendanceRecords.slice(-3).reverse().map(record => `
                  <tr class="table-row">
                    <td class="table-cell">${sanitizeHTML(formatDate(record.date))}</td>
                    <td class="table-cell">${sanitizeHTML(formatTime(record.timeIn))}</td>
                    <td class="table-cell">${sanitizeHTML(record.timeOut ? formatTime(record.timeOut) : '\u2014')}</td>
                    <td class="table-cell">${sanitizeHTML(String(getHoursFromRecord(record)))}h</td>
                    <td class="table-cell"><span class="student-badge student-badge-success">Verified</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
        ` : ''}

        <section class="student-summary-card">
          <div class="section-heading-row"><h4>Immersion Placement Dossier</h4></div>
          <div class="details-list">
            <div class="detail-item"><dt>Partner Company</dt><dd>${sanitizeHTML(profileInfo.company || 'N/A')}</dd></div>
            <div class="detail-item"><dt>Address</dt><dd>${sanitizeHTML(profileInfo.companyAddress || 'N/A')}</dd></div>
            <div class="detail-item"><dt>Teacher Adviser</dt><dd>${sanitizeHTML(profileInfo.teacherAdviser || 'N/A')}</dd></div>
            <div class="detail-item"><dt>Teacher Email</dt><dd>${sanitizeHTML(profileInfo.teacherEmail || 'N/A')}</dd></div>
            <div class="detail-item"><dt>Workplace Supervisor</dt><dd>${sanitizeHTML(profileInfo.workplaceSupervisor || 'N/A')}</dd></div>
            <div class="detail-item"><dt>Supervisor Contact</dt><dd>${sanitizeHTML(profileInfo.supervisorContact || 'N/A')}</dd></div>
          </div>
        </section>
      </div>
    </div>
  `;
  return html;
}
