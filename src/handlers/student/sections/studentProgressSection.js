import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261209_v1';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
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
  getStudentRenderedHours,
  resolveJournalDayNumber
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal, openAppConfirm } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import '../actions/studentPortfolioActions.js?v=20261209_v39';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261209_v39';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261205_v5';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20261205_v5';

if (typeof window !== 'undefined' && !window.formatDate) {
  window.formatDate = formatDate;
}

export function renderStudentProgress(ctx = {}) {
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
      const files = window.studentFiles || [];
      const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
      const hdrDocSummary = getDocumentSummary(files);
      const hdrApprovedDocs = hdrDocSummary.filter(d => d.status === 'approved').length;
      const hdrTotalDocs = hdrDocSummary.length || 8;
      const hdrLivePortfolio = window.__studentPortfolioData || {};
      const hdrHours = Math.max(
        Number(progress.completedHours || 0),
        Number(hdrLivePortfolio?.attendance?.totalHours || 0),
        Number(hdrLivePortfolio?.summary?.hoursCompleted || 0)
      );
      const hdrJournals = Math.max(
        studentReports.filter(r => !['returned', 'draft'].includes(String(r.status || '').toLowerCase().trim())).length,
        Number(hdrLivePortfolio?.accomplishments?.daysRecorded || 0)
      );
      const hdrEvalGrade = window.studentLiveEvaluation?.finalGrade ?? hdrLivePortfolio?.finalGrade?.final_grade ?? null;
      const hdrHasEval = hdrEvalGrade !== null && hdrEvalGrade !== undefined && Number(hdrEvalGrade) > 0;
      const hdrRefText = String(window.__studentReflectionDraft || window.__studentReflectionText || hdrLivePortfolio?.reflection?.text || '').trim();
      const hdrPortfolioUnlocked = hdrApprovedDocs >= hdrTotalDocs && hdrTotalDocs > 0 && hdrHours >= 80 && hdrJournals >= 10 && hdrHasEval && hdrRefText.length >= 50;
      html += `
        <div class="module-shell">
          <section class="module-page-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
            <div>
              <p class="eyebrow">Digital Portfolio</p>
              <h3>My Work Immersion Digital Portfolio</h3>
              <p class="muted">Your official DepEd Senior High School portfolio showcasing pre-immersion compliance, attendance, journals, evaluations, and reflection.</p>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              <button id="headerBtnDownloadOfficialPortfolio" class="btn ${hdrPortfolioUnlocked ? 'btn-primary' : 'btn-secondary'}" type="button" ${hdrPortfolioUnlocked ? 'onclick="window.downloadOfficialPortfolioPdf(this)"' : 'disabled aria-disabled="true" title="Complete all 5 portfolio requirements to unlock download"'} style="padding:9px 18px; font-size:14.5px; font-weight:700; display:inline-flex; align-items:center; gap:7px; box-shadow:0 2px 6px rgba(0,0,0,0.12); ${hdrPortfolioUnlocked ? '' : 'opacity:0.6; cursor:not-allowed;'}">
                  <i class="fa-solid ${hdrPortfolioUnlocked ? 'fa-file-arrow-down' : 'fa-lock'}"></i> ${hdrPortfolioUnlocked ? 'Download Official DepEd Portfolio (PDF)' : 'Portfolio Locked'}
                </button>
            </div>
          </section>

          <!-- 7-TAB NAVIGATION BAR -->
          <nav class="portfolio-tabs-nav" style="display:flex; gap:8px; overflow-x:auto; padding-bottom:6px; margin-bottom:16px; scrollbar-width:thin;" role="tablist">
            ${[
              { id: 'overview', label: 'Portfolio Overview', icon: 'fa-table-cells-large' },
              { id: 'activities', label: 'Activities 1�24', icon: 'fa-list-check' },
              { id: 'dtr', label: 'Appendix A (DTR)', icon: 'fa-calendar-days' },
              { id: 'accomplishments', label: 'Appendix I (Accomplishments)', icon: 'fa-clipboard-list' },
              { id: 'reflection', label: 'My Reflection', icon: 'fa-book-open' },
              { id: 'checklist', label: 'Readiness Checklist', icon: 'fa-circle-check' },
              { id: 'generate', label: 'Download Portfolio (PDF)', icon: 'fa-file-pdf' }
            ].map(t => {
              const isActive = t.id === portfolioView;
              return `
                <button type="button" 
                        role="tab" 
                        aria-selected="${isActive ? 'true' : 'false'}"
                        onclick="window.changeStudentModuleView('Digital Portfolio', '${t.id}')"
                        style="padding:8px 16px; border-radius:9999px; font-size:14px; font-weight:${isActive ? '700' : '600'}; white-space:nowrap; transition:all 0.15s ease; cursor:pointer; display:inline-flex; align-items:center; gap:6px; border:${isActive ? '1px solid #1e3a5f' : '1px solid #cbd5e1'}; background:${isActive ? '#1e3a5f' : '#ffffff'}; color:${isActive ? '#ffffff' : '#334155'}; box-shadow:${isActive ? '0 2px 6px rgba(30,58,95,0.2)' : 'none'};">
                  <i class="fa-solid ${t.icon}"></i> ${t.label}
                </button>
              `;
            }).join('')}
          </nav>
          <div class="progress-cards-grid">
          <div class="progress-card">
            <div class="section-heading-row">
              <h4>Completion Percentage</h4>
              <span class="student-badge student-badge-primary">Overall</span>
            </div>
            <p class="progress-stat">${sanitizeHTML(String(Math.round((progress.documentComplete + progress.accomplishmentComplete + Math.round((progress.completedHours / progress.requiredHours) * 100)) / 3)))}%</p>
          </div>
          <div class="progress-card">
            <div class="section-heading-row">
              <h4>Attendance Progress</h4>
              <span class="student-badge student-badge-success">Attendance</span>
            </div>
            <p class="progress-stat">${sanitizeHTML(String(round((progress.completedHours / progress.requiredHours) * 100)))}%</p>
          </div>
          <div class="progress-card">
            <div class="section-heading-row">
              <h4>Document Completion</h4>
              <span class="student-badge student-badge-info">Docs</span>
            </div>
            <p class="progress-stat">${sanitizeHTML(String(progress.documentComplete))}%</p>
          </div>
          <div class="progress-card">
            <div class="section-heading-row">
              <h4>Accomplishment Completion</h4>
              <span class="student-badge student-badge-warning">Reports</span>
            </div>
            <p class="progress-stat">${sanitizeHTML(String(progress.accomplishmentComplete))}%</p>
          </div>
        </div>
        <section class="progress-chart-card">
          <div class="section-heading-row">
            <h4>Hours Progress</h4>
            <span class="student-badge student-badge-primary">Milestones</span>
          </div>
          ${renderProgressBar('Total Hours Rendered', round((progress.completedHours / progress.requiredHours) * 100), '#2563eb')}
          ${renderProgressBar('Document Completion', progress.documentComplete, '#10b981')}
          ${renderProgressBar('Reports Submitted', progress.accomplishmentComplete, '#f59e0b')}
        </section>
        </div>
      `;
  return html;
}

export const DEPED_ACTIVITIES_MAP = {
  1: 'The Worker',
  2: 'Barangay Clearance Process',
  3: 'Police Clearance Process',
  4: "Mayor's Clearance Process",
  5: 'Mock Job Interview',
  6: 'Written Narrative of Industry Profile',
  7: 'Industry Policy',
  8: 'Industry Organizational Structure',
  9: 'Conflict Resolution',
  10: 'Confidentiality in the Workplace',
  11: 'Day 1 Journal',
  12: 'Day 2 Journal',
  13: 'Day 3 Journal',
  14: 'Day 4 Journal',
  15: 'Day 5 Journal',
  16: 'Day 6 Journal',
  17: 'Day 7 Journal',
  18: 'Day 8 Journal',
  19: 'Day 9 Journal',
  20: 'Day 10 Journal',
  21: "Parents' Consent Form",
  22: 'Collage of Work Immersion Experience',
  23: 'Collage of Senior High School Experience',
  24: 'The Best Me'
};

export const DEPED_ACTIVITY_INSTRUCTIONS = {
  1: 'Work is on your way. Are you prepared to work? Do you have the potential, character, talents, and skills to take up the vigor of being a worker? What should you possess to become a good worker? How will you prepare for work immersion?',
  2: 'Discuss below the process you went through in order for you to secure your barangay clearance.',
  3: 'Discuss below the process you went through in order for you to secure your police clearance.',
  4: "Discuss below the process you went through in order for you to secure your mayor's clearance.",
  5: 'Narrate what was your experience in the mock job interview either in school or in your assigned industry. Describe how you answered panel questions and the constructive feedback received.',
  6: 'Provide a comprehensive written narrative of your assigned partner industry profile: company history, core operations, services or products offered, and community role.',
  7: "After the pre-immersion orientation, list the specific Do's and Don'ts employed in the workplace you are assigned. Describe your personal understanding of following company rules.",
  8: "Detail the company organizational structure and hierarchy. Paste or upload the company's organizational chart showing leadership, divisions, and your intern placement.",
  9: 'Share an instance during your Work Immersion where you needed to settle a conflict between you and your supervisor or fellow students, or how you would handle such a situation if it arose.',
  10: 'Elaborate this quote: "Confidentiality is the essence of being trusted." � Billy Graham. Explain why safeguarding company data and workplace privacy is critical.',
  11: 'Day 1 Journal: Document the activities and tasks performed, challenges encountered, hours rendered, and lessons learned during your first day of immersion.',
  12: 'Day 2 Journal: Document your assigned workstation tasks, procedural guidelines, technical learnings, and solutions applied to daily duties.',
  13: 'Day 3 Journal: Detail your activities and duties, technical tools or software utilized, difficulties faced, and skills strengthened.',
  14: 'Day 4 Journal: Record your hands-on shift duties, collaboration with workplace colleagues, problem solving, and learnings.',
  15: 'Day 5 Journal: Summarize your tasks accomplished, weekly performance review with supervisor, and reflections on your first week of immersion.',
  16: 'Day 6 Journal: Detail your advanced duties, operational workflows, customer or administrative interactions, and lessons learned.',
  17: 'Day 7 Journal: Document technical tasks, record management, troubleshooting processes, and workplace competencies demonstrated.',
  18: 'Day 8 Journal: Record duties performed, team coordination, challenges overcome, and practical insights gained.',
  19: 'Day 9 Journal: Detail your daily activities, pre-audit of required documents, and supervisor feedback.',
  20: 'Day 10 Journal: Document the completion of your 80-hour immersion, exit debriefing with supervisor, accomplishments, and realizations.',
  21: "Parents' Consent Form: Complete the required parent/guardian information, emergency contact details, medical background/allergies undertaking, and attach the signed consent document.",
  22: 'Collage of Work Immersion Experience: Create and upload a photo collage documenting your hands-on workplace training, tasks performed, and industry environment.',
  23: 'Collage of Senior High School Experience: Create and upload a photo collage capturing your memorable Senior High School journey, classroom activities, and school milestones.',
  24: 'The Best Me: Upload side-by-side whole body shots wearing your official School Uniform and Work Immersion Uniform, along with your reflection on becoming your best self.'
};

export async function loadStudentPortfolioData(force = false) {
  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  const username = user?.username || '';
  if (window.__studentPortfolioData && (!window.__studentPortfolioLoadedForUser || window.__studentPortfolioLoadedForUser === username) && !force) {
    return window.__studentPortfolioData;
  }
  if (window.__studentPortfolioPromise && !force) {
    return window.__studentPortfolioPromise;
  }
  window.__studentPortfolioLoading = true;
  const fetchPromise = (async () => {
    try {
      const stuProfileId = user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || '';
      const ts = Date.now();
      const query = username
        ? `?username=${encodeURIComponent(username)}&actorUsername=${encodeURIComponent(username)}&actorRole=student&actorId=${encodeURIComponent(user?.id || '')}&student_id=${encodeURIComponent(stuProfileId)}&_t=${ts}`
        : `?_t=${ts}`;
      const res = await fetch(`api/portfolio.php${query}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });
      const json = await res.json();
      if (json && json.success && json.data) {
        window.__studentPortfolioData = json.data;
        window.__studentPortfolioLoadedForUser = username;
        window.__studentPortfolioFailedForUser = null;
        return json.data;
      }
      window.__studentPortfolioFailedForUser = username;
      return null;
    } catch (err) {
      console.warn('[StudentPortfolio] Failed to fetch portfolio data:', err);
      window.__studentPortfolioFailedForUser = username;
      return null;
    } finally {
      window.__studentPortfolioLoading = false;
      window.__studentPortfolioPromise = null;
    }
  })();
  window.__studentPortfolioPromise = fetchPromise;
  return fetchPromise;
}
window.loadStudentPortfolioData = loadStudentPortfolioData;

window.switchStudentPortfolioTab = function(tabId) {
  if (typeof window.changeStudentModuleView === 'function') {
    window.changeStudentModuleView('Digital Portfolio', tabId);
  }
};

window.viewPortfolioAccomplishmentEntry = function(dayNum) {
  const rec = window.__portfolioAccomplishmentByDay?.[Number(dayNum)] || null;
  if (!rec) {
    if (typeof showToast === 'function') showToast(`No daily accomplishment journal found for Day ${dayNum}.`, 'info');
    return;
  }
  const tasks = rec.tasksCompleted || rec.activitySummary || rec.dailyActivity || 'No tasks recorded.';
  const skills = rec.skillsLearned || rec.skillsApplied || 'None listed.';
  const problems = rec.problemsEncountered || 'None listed.';
  const solutions = rec.solutionsApplied || 'None listed.';
  const reflection = rec.reflection || 'No daily reflection recorded.';
  const remarks = rec.teacherRemarks || rec.supervisorRemarks || rec.remarks || 'No remarks yet.';
  const attachments = Array.isArray(rec.attachments)
    ? rec.attachments
    : (Array.isArray(rec.photoAttachments) ? rec.photoAttachments : []);
  const statusRaw = String(rec.status || 'submitted').toLowerCase();
  const statusLabel = typeof getJournalStatusLabel === 'function' ? getJournalStatusLabel(statusRaw) : statusRaw.toUpperCase();

  openModal(`Day ${dayNum} Accomplishment Report (View Only)`, `
    <div style="display:flex; flex-direction:column; gap:14px; max-width:680px;">
      <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:10px 14px; font-size:14px; color:#1e40af; display:flex; align-items:center; gap:8px;">
        <i class="fa-solid fa-eye"></i>
        <span><strong>View Only:</strong> Synced automatically from your Daily Accomplishment Journal. This record cannot be edited in Digital Portfolio.</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div>
          <strong style="font-size:16px; color:#0f172a;">${rec.date ? sanitizeHTML(formatDate(rec.date)) : `Day ${dayNum} of 10`}</strong>
          <div style="font-size:13.5px; color:#64748b; margin-top:2px;">
            ${rec.timeIn ? `Time In: <strong>${sanitizeHTML(formatTime(rec.timeIn))}</strong>` : ''}
            ${rec.timeOut ? ` &bull; Time Out: <strong>${sanitizeHTML(formatTime(rec.timeOut))}</strong>` : ''}
            ${rec.hoursRendered !== undefined && rec.hoursRendered !== null ? ` &bull; Hours: <strong>${sanitizeHTML(String(rec.hoursRendered))}h</strong>` : ''}
          </div>
        </div>
        <span class="student-badge ${typeof getJournalStatusBadge === 'function' ? getJournalStatusBadge(statusRaw) : 'student-badge-info'}">${sanitizeHTML(statusLabel)}</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; font-size:14.5px;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
          <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Daily Tasks &amp; Accomplishment</strong>
          <p style="margin:0; color:#0f172a; white-space:pre-wrap; line-height:1.5;">${sanitizeHTML(tasks)}</p>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
          <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Skills &amp; Competencies Learned</strong>
          <p style="margin:0; color:#0f172a; white-space:pre-wrap;">${sanitizeHTML(skills)}</p>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
            <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Problems Encountered</strong>
            <p style="margin:0; color:#475569; white-space:pre-wrap;">${sanitizeHTML(problems)}</p>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
            <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Solutions Applied</strong>
            <p style="margin:0; color:#475569; white-space:pre-wrap;">${sanitizeHTML(solutions)}</p>
          </div>
        </div>
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:10px 12px;">
          <strong style="display:block; color:#15803d; font-size:13.5px; margin-bottom:4px;">Daily Learning Reflection</strong>
          <p style="margin:0; color:#166534; white-space:pre-wrap; line-height:1.5;">${sanitizeHTML(reflection)}</p>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
          <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Supervisor / Teacher Remarks</strong>
          <p style="margin:0; color:#475569; white-space:pre-wrap;">${sanitizeHTML(remarks)}</p>
        </div>
        ${attachments.length > 0 ? `
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
            <strong style="display:block; color:#334155; font-size:13.5px; margin-bottom:4px;">Attachments</strong>
            <p style="margin:0; color:#475569;">${sanitizeHTML(attachments.join(', '))}</p>
          </div>
        ` : ''}
      </div>
      <div style="display:flex; justify-content:flex-end; padding-top:8px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.openStudentLogDtrModal = function(shiftId = null) {
  if (typeof window.openStudentDtrModal === 'function') {
    window.openStudentDtrModal();
  }
};

function buildPortfolioActivitiesHtml(data = {}) {
  const teacherActs = Array.isArray(data.teacherActivities) ? data.teacherActivities : [];

  if (teacherActs.length === 0) {
    return `
      <section class="student-summary-card" style="text-align:center; padding:40px 24px; color:#64748b; border:1px dashed #cbd5e1;">
        <i class="fa-solid fa-layer-group fa-2x" style="margin-bottom:10px; opacity:0.6; display:block;"></i>
        <h4 style="margin:0 0 6px 0; font-size:15.5px; color:#1e293b;">No Activities Yet</h4>
        <p style="margin:0; font-size:14.5px; color:#64748b;">Your teacher has not uploaded any activities in the Activity Bank yet. Uploaded activities will appear here.</p>
      </section>
    `;
  }

  const approvedCount = teacherActs.filter(t => (t.submission_status || '').toLowerCase() === 'approved').length;
  const submittedCount = teacherActs.filter(t => ['submitted', 'reviewed'].includes((t.submission_status || '').toLowerCase())).length;
  const completedCount = approvedCount + submittedCount;
  const totalCount = teacherActs.length;

  let counterBadgeText = `${completedCount} OF ${totalCount} COMPLETED`;
  if (approvedCount > 0 && submittedCount > 0) {
    counterBadgeText = `${completedCount} OF ${totalCount} COMPLETED (${approvedCount} APPROVED)`;
  } else if (submittedCount > 0 && approvedCount === 0) {
    counterBadgeText = `${completedCount} OF ${totalCount} COMPLETED (IN REVIEW)`;
  }

  let html = `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h4 style="margin:0; font-size:16px; font-weight:600; color:#1e293b;">Work Immersion Activities</h4>
          <p class="muted" style="margin:2px 0 0 0; font-size:14.5px;">Complete and submit tasks uploaded by your teacher in the Activity Bank.</p>
        </div>
        <div>
          <span class="student-badge ${completedCount === totalCount && totalCount > 0 ? 'student-badge-success' : 'student-badge-info'}" style="font-size:13.5px; padding:4px 10px;">
            ${counterBadgeText}
          </span>
        </div>
      </div>

      <div class="dashboard-grid">
  `;

  // Teacher Activity Bank Activities only
  const getFormatLabel = (rt) => {
    const map = {
      long_text: 'Long Text Essay',
      two_lists: 'Two Lists',
      choice_plus_text: 'Choice + Explanation',
      choice_text: 'Choice + Explanation',
      photo_only: 'Photo Evidence Only'
    };
    return map[String(rt || 'long_text').toLowerCase()] || 'Long Text Essay';
  };

  teacherActs.forEach((tact, idx) => {
    const rawStatus = (tact.submission_status || 'not_started').toLowerCase();
    let badgeClass = 'student-badge-secondary';
    let statusLabel = 'NOT STARTED';
    let btnLabel = 'Start Activity';
    let btnIcon = 'fa-pen';

    if (rawStatus === 'approved') {
      badgeClass = 'student-badge-success';
      statusLabel = 'APPROVED';
      btnLabel = 'View Output';
      btnIcon = 'fa-check';
    } else if (rawStatus === 'submitted' || rawStatus === 'reviewed') {
      badgeClass = 'student-badge-primary';
      statusLabel = 'SUBMITTED';
      btnLabel = 'View / Unsubmit';
      btnIcon = 'fa-eye';
    } else if (rawStatus === 'draft') {
      badgeClass = 'student-badge-info';
      statusLabel = 'DRAFT';
      btnLabel = 'Continue Draft';
      btnIcon = 'fa-floppy-disk';
    } else if (rawStatus === 'returned' || rawStatus === 'needs_revision') {
      badgeClass = 'student-badge-danger';
      statusLabel = 'RETURNED';
      btnLabel = 'Revise & Resubmit';
      btnIcon = 'fa-arrow-rotate-left';
    }

    const title = tact.title || 'Teacher Activity';
    const dueDate = tact.due_at ? formatDate(tact.due_at) : 'No deadline';
    const desc = tact.description || 'Teacher assigned activity.';
    const preview = sanitizeHTML(desc.substring(0, 115)) + (desc.length > 115 ? '...' : '');
    const allowsPhotos = Number(tact.allow_images) === 1 || tact.response_type === 'photo_only';
    const photoLimit = Math.max(1, Number(tact.image_limit) || (tact.response_type === 'photo_only' ? 5 : 3));
    const attachedCount = Array.isArray(tact.attachments) ? tact.attachments.length : 0;
    const isRequired = Number(tact.required_for_clearance) === 1;
    const maxWords = Number(tact.max_words) > 0 ? Number(tact.max_words) : 0;
    const formatLabel = getFormatLabel(tact.response_type);

    html += `
      <section class="student-summary-card" style="display:flex; flex-direction:column; justify-content:space-between; border:1px solid #e2e8f0; border-radius:12px; padding:18px; background:#ffffff; box-shadow:0 1px 4px rgba(15,23,42,0.04);">
        <div>
          <div class="section-heading-row" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="font-size:13px; font-weight:700; color:#1e3a8a; text-transform:uppercase; letter-spacing:0.5px;">Activity #${idx + 1}</span>
            <span class="student-badge ${badgeClass}" style="font-size:12.5px; padding:2px 8px;">${statusLabel}</span>
          </div>
          <h4 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:#0f172a; line-height:1.35;">${sanitizeHTML(title)}</h4>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
            <span class="student-badge student-badge-warning" style="font-size:12px; padding:2px 7px;">Activity Bank</span>
            <span class="student-badge student-badge-info" style="font-size:12px; padding:2px 7px;">${sanitizeHTML(formatLabel)}</span>
            ${allowsPhotos ? `<span class="student-badge" style="background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; font-size:12px; padding:2px 7px;"><i class="fa-solid fa-camera" style="margin-right:3px;"></i>Photos (${attachedCount}/${photoLimit})</span>` : ''}
            ${maxWords ? `<span class="student-badge student-badge-secondary" style="font-size:12px; padding:2px 7px;">Max ${maxWords}w</span>` : ''}
            ${isRequired ? `<span class="student-badge student-badge-danger" style="font-size:12px; padding:2px 7px;">Required</span>` : ''}
          </div>
          <div style="font-size:13.5px; color:#64748b; margin-bottom:10px;">
            <i class="fa-regular fa-clock" style="margin-right:4px;"></i> Due: ${sanitizeHTML(dueDate)}
          </div>
          <p class="muted" style="font-size:14px; color:#475569; line-height:1.5; margin:0 0 12px 0;">${preview}</p>
          ${rawStatus === 'returned' && tact.teacher_feedback ? `
            <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:7px 10px; margin-bottom:12px; font-size:13.5px; color:#991b1b;">
              <strong>Feedback:</strong> ${sanitizeHTML(tact.teacher_feedback)}
            </div>
          ` : ''}
        </div>
        <div style="margin-top:auto; padding-top:12px; border-top:1px solid #f1f5f9;">
          <button type="button" class="btn ${rawStatus === 'approved' || rawStatus === 'submitted' ? 'btn-outline' : 'btn-primary'} btn-small" onclick="window.openStudentActivityModal(${tact.id}, 'teacher')" style="width:100%; justify-content:center; padding:8px 12px; font-weight:600;">
            <i class="fa-solid ${btnIcon} mr-1"></i> ${btnLabel}
          </button>
        </div>
      </section>
    `;
  });

  html += `
      </div>
    </div>
  `;

  return html;
}

window.initPortfolioActivities = async function() {
  const container = document.getElementById('portfolio-activities-container');
  if (!container) return;

  if (!window.__studentPortfolioData) {
    try {
      await loadStudentPortfolioData();
    } catch (_) {}
  }

  const freshContainer = document.getElementById('portfolio-activities-container');
  if (!freshContainer) return;
  freshContainer.innerHTML = buildPortfolioActivitiesHtml(window.__studentPortfolioData || {});
};

function buildStudentActivityPhotosHtml(act, isLocked) {
  const attachments = Array.isArray(act?.attachments) ? act.attachments : [];
  const imageLimit = Math.max(1, Number(act?.image_limit) || (act?.response_type === 'photo_only' ? 5 : 3));
  const canUploadMore = !isLocked && attachments.length < imageLimit;

  const thumbsHtml = attachments.map(att => {
    const src = sanitizeHTML(getApiEndpoint(att.file_path || att.url || ''));
    const name = sanitizeHTML(att.original_name || 'Uploaded Photo');
    return `
      <div style="position:relative; border:1px solid #cbd5e1; border-radius:8px; overflow:hidden; background:#f8fafc; width:126px;">
        <a href="${src}" target="_blank" rel="noopener" title="View full photo: ${name}" style="display:block; width:126px; height:96px; overflow:hidden;">
          <img src="${src}" alt="${name}" style="width:100%; height:100%; object-fit:cover; display:block;" />
        </a>
        <div style="padding:5px 6px; display:flex; align-items:center; justify-content:space-between; gap:4px; border-top:1px solid #e2e8f0; background:#ffffff;">
          <span style="font-size:12.5px; color:#334155; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:1;" title="${name}">${name}</span>
          ${!isLocked ? `
            <button type="button" onclick="window.deleteStudentModalActivityPhoto(${Number(act.id)}, ${Number(att.id)})" title="Remove photo" style="background:#fee2e2; color:#b91c1c; border:none; border-radius:4px; width:20px; height:20px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; font-size:13px; flex-shrink:0;">
              <i class="fa-solid fa-trash"></i>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div id="studentModalActPhotosSection" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <div style="font-size:14.5px; font-weight:700; color:#0f172a; display:flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-camera" style="color:#2563eb;"></i>
          <span>Photo Evidence Attachments ${act?.response_type === 'photo_only' ? '<span style="color:#dc2626;">*</span>' : ''}</span>
        </div>
        <span id="studentModalActPhotoCount" class="student-badge ${attachments.length > 0 ? 'student-badge-success' : 'student-badge-secondary'}" style="font-size:13px;">
          ${attachments.length} / ${imageLimit} uploaded
        </span>
      </div>
      <p style="margin:0 0 10px 0; font-size:13.5px; color:#64748b;">
        Upload JPG, PNG, GIF, or WEBP photos (max 5 MB each, up to ${imageLimit} photo${imageLimit > 1 ? 's' : ''}).
      </p>

      ${canUploadMore ? `
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:12px;">
          <input type="file" id="studentModalActFile" accept="image/jpeg,image/png,image/gif,image/webp" multiple style="flex:1; min-width:200px; font-size:13.5px; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#ffffff;" />
          <button type="button" id="studentModalActUploadBtn" class="btn btn-secondary btn-small" onclick="window.uploadStudentModalActivityPhotos(${Number(act.id)})" style="background:#1e3a5f; color:#ffffff; border-color:#1e3a5f; padding:7px 14px; font-weight:600; font-size:13.5px; display:inline-flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-cloud-arrow-up"></i> Upload Photo(s)
          </button>
        </div>
      ` : (!isLocked ? `<div style="font-size:13.5px; color:#b45309; font-weight:600; margin-bottom:10px;">Maximum limit of ${imageLimit} photos reached. Remove one to replace.</div>` : '')}

      <div id="studentModalActPhotosGrid" style="display:flex; flex-wrap:wrap; gap:10px;">
        ${thumbsHtml || '<span style="font-size:13.5px; color:#94a3b8; font-style:italic;">No photos uploaded yet.</span>'}
      </div>
    </div>
  `;
}

window.uploadStudentModalActivityPhotos = async function(actId) {
  const input = document.getElementById('studentModalActFile');
  const btn = document.getElementById('studentModalActUploadBtn');
  const files = input ? Array.from(input.files || []) : [];
  if (!files.length) {
    showToast('Please select one or more image files first.', 'warning');
    return;
  }

  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  const data = window.__studentPortfolioData || {};
  const act = (data.teacherActivities || []).find(a => Number(a.id) === Number(actId));
  const curSubStatus = String(act?.submission_status || '').toLowerCase();
  if (['approved', 'submitted', 'reviewed'].includes(curSubStatus)) {
    showToast('This activity is locked while submitted/approved. Click Unsubmit first before uploading photos.', 'warning');
    return;
  }
  const imageLimit = Math.max(1, Number(act?.image_limit) || (act?.response_type === 'photo_only' ? 5 : 3));
  const existingCount = Array.isArray(act?.attachments) ? act.attachments.length : 0;

  if (existingCount + files.length > imageLimit) {
    showToast(`You can upload at most ${imageLimit} photo(s) for this activity (${existingCount} already uploaded).`, 'warning');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
  }

  let uploadedCount = 0;
  try {
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        showToast(`${file.name} exceeds the 5 MB limit.`, 'warning');
        continue;
      }
      const fd = new FormData();
      fd.append('activity_id', String(actId));
      fd.append('attachment', file);
      if (user?.username) fd.append('actorUsername', user.username);
      if (user?.role) fd.append('actorRole', user.role);
      if (user?.id) fd.append('actorId', String(user.id));

      const res = await fetch('api/activity-attachments.php', { method: 'POST', body: fd });
      const json = await res.json();
      if (json && json.success) {
        uploadedCount++;
      } else {
        showToast(json?.error || `Failed to upload ${file.name}`, 'error');
      }
    }

    if (uploadedCount > 0) {
      showToast(`${uploadedCount} photo${uploadedCount > 1 ? 's' : ''} uploaded successfully!`, 'success');
      const fresh = await loadStudentPortfolioData(true);
      const updatedAct = (fresh?.teacherActivities || []).find(a => Number(a.id) === Number(actId)) || act;
      const sectionEl = document.getElementById('studentModalActPhotosSection');
      if (sectionEl && updatedAct) {
        sectionEl.outerHTML = buildStudentActivityPhotosHtml(updatedAct, false);
      }
      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
    }
  } catch (err) {
    showToast('Network error uploading photo.', 'error');
  } finally {
    const newBtn = document.getElementById('studentModalActUploadBtn');
    if (newBtn) {
      newBtn.disabled = false;
      newBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Upload Photo(s)';
    }
  }
};

window.deleteStudentModalActivityPhoto = async function(actId, attachId) {
  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  const data = window.__studentPortfolioData || {};
  const act = (data.teacherActivities || []).find(a => Number(a.id) === Number(actId));
  const curSubStatus = String(act?.submission_status || '').toLowerCase();
  if (['approved', 'submitted', 'reviewed'].includes(curSubStatus)) {
    showToast('This activity is locked while submitted/approved. Click Unsubmit first before removing photos.', 'warning');
    return;
  }
  const qs = new URLSearchParams({ id: String(attachId) });
  if (user?.username) qs.set('actorUsername', user.username);
  if (user?.role) qs.set('actorRole', user.role);
  if (user?.id) qs.set('actorId', String(user.id));

  try {
    const res = await fetch(`api/activity-attachments.php?${qs.toString()}`, { method: 'DELETE' });
    const json = await res.json();
    if (json && json.success) {
      showToast('Photo removed.', 'info');
      const fresh = await loadStudentPortfolioData(true);
      const updatedAct = (fresh?.teacherActivities || []).find(a => Number(a.id) === Number(actId));
      const sectionEl = document.getElementById('studentModalActPhotosSection');
      if (sectionEl && updatedAct) {
        sectionEl.outerHTML = buildStudentActivityPhotosHtml(updatedAct, false);
      }
      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
    } else {
      showToast(json?.error || 'Failed to remove photo.', 'error');
    }
  } catch (e) {
    showToast('Network error removing photo.', 'error');
  }
};

function getModalActivityAnswerPayload(act) {
  const rt = String(act?.response_type || 'long_text').toLowerCase();
  if (rt === 'two_lists') {
    const l1 = document.getElementById('studentModalActList1')?.value || '';
    const l2 = document.getElementById('studentModalActList2')?.value || '';
    return JSON.stringify([l1, l2]);
  }
  if (rt === 'choice_plus_text' || rt === 'choice_text') {
    const choice = document.getElementById('studentModalActChoice')?.value || '';
    const text = document.getElementById('studentModalActivityAnswer')?.value || '';
    return JSON.stringify({ choice, text });
  }
  if (rt === 'photo_only') {
    const caption = (document.getElementById('studentModalActivityAnswer')?.value || '').trim();
    const checked = Boolean(document.getElementById('studentModalActPhotoCheck')?.checked);
    return caption || (checked ? 'completed' : '');
  }
  return (document.getElementById('studentModalActivityAnswer')?.value || '').trim();
}

window.openStudentActivityModal = async function(actId, source = 'teacher') {
  if (!window.__studentPortfolioData) {
    try {
      await loadStudentPortfolioData();
    } catch (_) {}
  }
  const data = window.__studentPortfolioData || {};
  let act = null;
  let isDepEd = (source === 'deped');

  if (isDepEd) {
    const actNum = Number(actId);
    if (actNum >= 11 && actNum <= 20) {
      window.viewPortfolioAccomplishmentEntry(actNum - 10);
      return;
    }
    act = (data.activities || []).find(a => Number(a.activityNumber) === actNum) || {
      activityNumber: actNum,
      activityTitle: DEPED_ACTIVITIES_MAP[actNum] || `Activity ${actNum}`,
      content: '',
      status: 'not_started',
      teacherRemarks: ''
    };
  } else {
    act = (data.teacherActivities || []).find(a => Number(a.id) === Number(actId)) || {
      id: actId,
      title: 'Teacher Activity',
      description: '',
      response_type: 'long_text',
      answer_box_size: 'medium',
      allow_images: 1,
      image_limit: 3,
      submission_status: 'not_started',
      answer_text: '',
      attachments: []
    };
  }

  const actNum = Number(act.activityNumber || act.id);
  const title = act.activityTitle || act.title || `Activity ${actNum}`;
  const rawSubStatus = isDepEd
    ? (act.status || 'not_started')
    : (act.submission_status || (act.status && String(act.status).toLowerCase() !== 'active' ? act.status : 'not_started'));
  const status = String(rawSubStatus).toLowerCase();
  const remarks = act.teacherRemarks || act.teacher_feedback || '';
  const instructions = (isDepEd ? DEPED_ACTIVITY_INSTRUCTIONS[actNum] : act.description) || act.description || 'Complete the assigned work immersion activity guidelines.';
  const answerText = act.content || act.answer_text || '';
  const wordLimit = act.max_words ? parseInt(act.max_words, 10) : 0;
  const responseType = String(act.response_type || 'long_text').toLowerCase();
  const boxSize = String(act.answer_box_size || 'medium').toLowerCase();
  const textareaRows = boxSize === 'small' ? 4 : (boxSize === 'large' ? 12 : 7);
  const allowsImages = !isDepEd && (Number(act.allow_images) === 1 || responseType === 'photo_only');
  const isApproved = status === 'approved';
  const isSubmitted = status === 'submitted' || status === 'reviewed';
  const isLocked = isApproved || isSubmitted;
  const dueDateLabel = act.due_at ? formatDate(act.due_at) : 'No deadline';
  const isRequired = Number(act.required_for_clearance) === 1;

  const formatLabels = {
    long_text: 'Long Text Essay',
    two_lists: 'Two Lists',
    choice_plus_text: 'Choice + Explanation',
    choice_text: 'Choice + Explanation',
    photo_only: 'Photo Evidence Only'
  };
  const formatLabel = formatLabels[responseType] || 'Long Text Essay';

  const wordCountHelperScript = wordLimit > 0
    ? `const wc = this.value.trim().split(/\\s+/).filter(Boolean).length; const el = document.getElementById('studentModalActivityWordCount'); if(el) { el.textContent = wc + ' / ${wordLimit} words'; el.style.color = wc > ${wordLimit} ? '#dc2626' : '#64748b'; el.style.fontWeight = wc > ${wordLimit} ? '700' : '500'; }`
    : `const wc = this.value.trim().split(/\\s+/).filter(Boolean).length; const el = document.getElementById('studentModalActivityWordCount'); if(el) el.textContent = wc + ' words';`;

  let inputFieldHtml = '';
  if (responseType === 'two_lists') {
    let l1 = '', l2 = '';
    try {
      const parsed = JSON.parse(answerText);
      if (Array.isArray(parsed)) { l1 = parsed[0] || ''; l2 = parsed[1] || ''; } else { l1 = answerText; }
    } catch (e) { l1 = answerText; }
    inputFieldHtml = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
        <div>
          <label for="studentModalActList1" style="display:block; font-size:14px; font-weight:700; color:#1e293b; margin-bottom:5px;">List A (e.g. Pros / Before)</label>
          <textarea id="studentModalActList1" rows="${textareaRows}" class="form-input" ${isLocked ? 'readonly disabled' : ''} placeholder="Enter items for first list..." style="width:100%; padding:10px 12px; font-size:14.5px; line-height:1.5; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; ${isLocked ? 'background:#f8fafc; color:#64748b;' : ''}">${sanitizeHTML(l1)}</textarea>
        </div>
        <div>
          <label for="studentModalActList2" style="display:block; font-size:14px; font-weight:700; color:#1e293b; margin-bottom:5px;">List B (e.g. Cons / After)</label>
          <textarea id="studentModalActList2" rows="${textareaRows}" class="form-input" ${isLocked ? 'readonly disabled' : ''} placeholder="Enter items for second list..." style="width:100%; padding:10px 12px; font-size:14.5px; line-height:1.5; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; ${isLocked ? 'background:#f8fafc; color:#64748b;' : ''}">${sanitizeHTML(l2)}</textarea>
        </div>
      </div>
    `;
  } else if (responseType === 'choice_plus_text' || responseType === 'choice_text') {
    let choice = '', text = '';
    try {
      const parsed = JSON.parse(answerText);
      if (parsed && typeof parsed === 'object') { choice = parsed.choice || ''; text = parsed.text || ''; } else { text = answerText; }
    } catch (e) { text = answerText; }
    const initWc = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
    inputFieldHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div>
          <label for="studentModalActChoice" style="display:block; font-size:14px; font-weight:700; color:#1e293b; margin-bottom:5px;">Your Choice / Stance <span style="color:#dc2626;">*</span></label>
          <select id="studentModalActChoice" class="form-input" ${isLocked ? 'disabled' : ''} style="width:100%; max-width:280px; padding:9px 12px; font-size:14.5px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff;">
            <option value="">-- Select choice --</option>
            <option value="Yes / Agree" ${choice === 'Yes / Agree' || choice === 'Yes' ? 'selected' : ''}>Yes / Agree</option>
            <option value="No / Disagree" ${choice === 'No / Disagree' || choice === 'No' ? 'selected' : ''}>No / Disagree</option>
            <option value="Partially / Conditional" ${choice === 'Partially / Conditional' || choice === 'Partially' ? 'selected' : ''}>Partially / Conditional</option>
          </select>
        </div>
        <div>
          <label for="studentModalActivityAnswer" style="display:block; font-size:14px; font-weight:700; color:#1e293b; margin-bottom:5px;">Explanation / Justification <span style="color:#dc2626;">*</span></label>
          <textarea id="studentModalActivityAnswer" rows="${textareaRows}" class="form-input" ${isLocked ? 'readonly disabled' : ''} placeholder="Explain your choice in detail..." oninput="${wordCountHelperScript}" style="width:100%; padding:12px; font-size:15px; line-height:1.5; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; ${isLocked ? 'background:#f8fafc; color:#64748b;' : ''}">${sanitizeHTML(text)}</textarea>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
            <span id="studentModalActivityWordCount" style="font-size:13.5px; color:${wordLimit && initWc > wordLimit ? '#dc2626' : '#64748b'};">${initWc}${wordLimit ? ` / ${wordLimit}` : ''} words</span>
            ${wordLimit ? `<span style="font-size:13px; color:#94a3b8;">Max limit: ${wordLimit} words</span>` : ''}
          </div>
        </div>
      </div>
    `;
  } else if (responseType === 'photo_only') {
    const captionVal = answerText === 'completed' ? '' : answerText;
    const isChecked = Boolean(answerText === 'completed' || answerText || (Array.isArray(act.attachments) && act.attachments.length > 0));
    inputFieldHtml = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <label style="display:flex; align-items:center; gap:10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:11px 14px; font-size:14.5px; font-weight:600; color:#1e3a8a; cursor:pointer;">
          <input type="checkbox" id="studentModalActPhotoCheck" ${isChecked ? 'checked' : ''} ${isLocked ? 'disabled' : ''} style="width:18px; height:18px;" />
          <span>I confirm that the uploaded photo evidence satisfies this activity's requirements.</span>
        </label>
        <div>
          <label for="studentModalActivityAnswer" style="display:block; font-size:14px; font-weight:600; color:#334155; margin-bottom:4px;">Optional Caption / Notes</label>
          <textarea id="studentModalActivityAnswer" rows="2" class="form-input" ${isLocked ? 'readonly disabled' : ''} placeholder="Optional caption for your photo evidence..." style="width:100%; padding:9px 12px; font-size:14.5px; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit;">${sanitizeHTML(captionVal)}</textarea>
        </div>
      </div>
    `;
  } else {
    const initWc = answerText.trim() ? answerText.trim().split(/\s+/).filter(Boolean).length : 0;
    inputFieldHtml = `
      <div>
        <label for="studentModalActivityAnswer" style="display:block; font-size:14.5px; font-weight:700; color:#1e293b; margin-bottom:6px;">
          Your Written Response <span style="color:#dc2626;">*</span>
        </label>
        <textarea id="studentModalActivityAnswer" 
                  rows="${textareaRows}" 
                  class="form-input" 
                  ${isLocked ? 'readonly disabled' : ''}
                  style="width:100%; padding:12px; font-size:15px; line-height:1.5; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; ${isLocked ? 'background:#f8fafc; color:#64748b; cursor:not-allowed;' : ''}" 
                  placeholder="Type your response here..."
                  oninput="${wordCountHelperScript}">${sanitizeHTML(answerText)}</textarea>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
          <span id="studentModalActivityWordCount" style="font-size:13.5px; color:${wordLimit && initWc > wordLimit ? '#dc2626' : '#64748b'};">
            ${initWc}${wordLimit ? ` / ${wordLimit}` : ''} words
          </span>
          ${wordLimit ? `<span style="font-size:13px; color:#94a3b8;">Max limit: ${wordLimit} words</span>` : ''}
        </div>
      </div>
    `;
  }

  let modalHtml = `
    <div style="display:flex; flex-direction:column; gap:15px; max-width:680px;">
      
      <!-- Activity Header Row -->
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; border-bottom:1px solid #e2e8f0; padding-bottom:12px;">
        <div>
          <span style="font-size:13px; font-weight:700; color:#1e40af; text-transform:uppercase; letter-spacing:0.4px;">
            ${isDepEd ? `DepEd Activity #${actNum}` : `Activity Bank Task #${actNum}`}
          </span>
          <h3 style="margin:4px 0 6px 0; font-size:18px; font-weight:700; color:#0f172a;">${sanitizeHTML(title)}</h3>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span class="student-badge student-badge-info" style="font-size:12.5px;">${sanitizeHTML(formatLabel)}</span>
            ${isRequired ? '<span class="student-badge student-badge-danger" style="font-size:12.5px;">Required for Clearance</span>' : ''}
            <span style="font-size:13.5px; color:#64748b;"><i class="fa-regular fa-clock" style="margin-right:4px;"></i>Due: ${sanitizeHTML(dueDateLabel)}</span>
          </div>
        </div>
        <div>
          <span class="student-badge ${status === 'approved' ? 'student-badge-success' : status === 'submitted' ? 'student-badge-primary' : status === 'draft' ? 'student-badge-info' : status === 'returned' || status === 'needs_revision' ? 'student-badge-danger' : 'student-badge-secondary'}" style="font-size:13.5px; padding:4px 10px;">
            ${status.toUpperCase()}
          </span>
        </div>
      </div>

      <!-- Teacher Feedback Callout (if returned or approved) -->
      ${(status === 'returned' || status === 'needs_revision') && remarks ? `
        <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:12px 14px; color:#991b1b;">
          <strong style="display:block; font-size:14px; margin-bottom:3px;">
            <i class="fa-solid fa-triangle-exclamation mr-1 text-red-600"></i> Teacher Revision Remarks:
          </strong>
          <p style="margin:0; font-size:14px; line-height:1.4;">${sanitizeHTML(remarks)}</p>
        </div>
      ` : ''}

      ${status === 'approved' && remarks ? `
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px 14px; color:#166534;">
          <strong style="display:block; font-size:14px; margin-bottom:2px;">
            <i class="fa-solid fa-circle-check mr-1 text-green-600"></i> Teacher Remarks:
          </strong>
          <p style="margin:0; font-size:14px;">${sanitizeHTML(remarks)}</p>
        </div>
      ` : ''}

      ${isSubmitted ? `
        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:11px 14px; color:#1e40af; font-size:13.5px; display:flex; align-items:center; gap:9px;">
          <i class="fa-solid fa-paper-plane" style="flex-shrink:0;"></i>
          <span><strong>Submitted for Review:</strong> Editing and re-submission are locked. Click <strong>Unsubmit</strong> below if you need to change your response or photos.</span>
        </div>
      ` : ''}

      <!-- Instructions Box -->
      <div style="background:#f8fafc; border-left:4px solid #1e3a5f; border-radius:0 8px 8px 0; padding:12px 16px;">
        <span style="font-size:13px; font-weight:700; text-transform:uppercase; color:#64748b; display:block; margin-bottom:3px;">Task Instructions &amp; Requirements</span>
        <div style="font-size:14.5px; color:#334155; line-height:1.55; white-space:pre-wrap;">${sanitizeHTML(instructions)}</div>
      </div>

      <!-- Dynamic Response Field matching Teacher's Response Type & Size -->
      ${inputFieldHtml}

      <!-- Photo Upload Section (shown when Teacher enabled photos or selected Photo Evidence Only) -->
      ${allowsImages ? buildStudentActivityPhotosHtml(act, isLocked) : ''}

      <!-- Action Buttons -->
      <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; margin-top:6px; border-top:1px solid #e2e8f0; padding-top:14px;">
        <button type="button" class="btn btn-outline" onclick="closeModal()">
          Close
        </button>
        ${!isLocked ? `
          <button type="button" class="btn btn-outline" onclick="window.saveStudentActivityDraft(${actNum}, '${isDepEd ? 'deped' : 'teacher'}')">
            <i class="fa-solid fa-floppy-disk mr-1"></i> Save Draft
          </button>
          <button type="button" class="btn btn-primary" onclick="window.submitStudentActivity(${actNum}, '${isDepEd ? 'deped' : 'teacher'}')" style="background:#1e3a5f; border-color:#1e3a5f;">
            <i class="fa-solid fa-paper-plane mr-1"></i> Submit for Review
          </button>
        ` : (isSubmitted ? `
          <button type="button" id="btnModalUnsubmitActivity" class="btn btn-primary" onclick="window.unsubmitStudentActivity(${actNum}, '${isDepEd ? 'deped' : 'teacher'}')" style="background:#b45309; border-color:#b45309; color:#ffffff;">
            <i class="fa-solid fa-rotate-left mr-1"></i> Unsubmit
          </button>
        ` : `
          <span class="student-badge student-badge-success" style="padding:6px 14px; font-size:13.5px;">
            <i class="fa-solid fa-lock mr-1"></i> Approved &amp; Sealed
          </span>
        `)}
      </div>

    </div>
  `;

  openModal(`Activity: ${title}`, modalHtml);
};

window.saveStudentActivityDraft = async function(actNum, source = 'teacher') {
  const isTeacher = (source === 'teacher' || Number(actNum) > 24);
  const data = window.__studentPortfolioData || {};
  const act = isTeacher
    ? (data.teacherActivities || []).find(a => Number(a.id) === Number(actNum))
    : (data.activities || []).find(a => Number(a.activityNumber) === Number(actNum));
  const curSubStatus = String(isTeacher ? (act?.submission_status || '') : (act?.status || '')).toLowerCase();
  if (['approved', 'submitted', 'reviewed'].includes(curSubStatus)) {
    showToast('This activity is locked while submitted/approved. Click Unsubmit first before editing.', 'warning');
    return;
  }
  const answerText = isTeacher ? getModalActivityAnswerPayload(act) : ((document.getElementById('studentModalActivityAnswer')?.value || '').trim());
  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);

  try {
    let res;
    if (isTeacher) {
      res = await fetch('api/activity-submissions.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_id: actNum,
          answer_text: answerText,
          draft: true,
          username: user?.username || 'student',
          actorUsername: user?.username || 'student',
          actorRole: user?.role || 'student',
          actorId: user?.id || '',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || 20
        })
      });
    } else {
      res = await fetch('api/portfolio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_activity_draft',
          activityNumber: actNum,
          content: answerText,
          username: user?.username || 'student',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || null,
          studentName: user?.displayName || user?.fullName || user?.username || ''
        })
      });
    }
    const json = await res.json();
    if (json && (json.success || json.status === 'draft')) {
      showToast(`Activity #${actNum} draft saved.`, 'info');
      closeModal();
      
      if (!window.__studentPortfolioData) {
        window.__studentPortfolioData = { activities: [], teacherActivities: [] };
      }
      if (isTeacher) {
        if (!Array.isArray(window.__studentPortfolioData.teacherActivities)) {
          window.__studentPortfolioData.teacherActivities = [];
        }
        const tMatch = window.__studentPortfolioData.teacherActivities.find(a => Number(a.id) === Number(actNum));
        if (tMatch) {
          tMatch.submission_status = 'draft';
          tMatch.answer_text = answerText;
        }
      } else {
        if (!Array.isArray(window.__studentPortfolioData.activities)) {
          window.__studentPortfolioData.activities = [];
        }
        const existing = window.__studentPortfolioData.activities.find(a => Number(a.activityNumber) === Number(actNum));
        if (existing) {
          existing.status = 'draft';
          existing.content = answerText;
        } else {
          window.__studentPortfolioData.activities.push({
            id: Number(actNum),
            activityNumber: Number(actNum),
            activityTitle: DEPED_ACTIVITIES_MAP[actNum] || `Activity ${actNum}`,
            content: answerText,
            status: 'draft'
          });
        }
      }

      // If Activity 11 to 20, update accomplishment reports in memory & state
      if (Number(actNum) >= 11 && Number(actNum) <= 20) {
        const dayNum = Number(actNum) - 10;
        if (!window.__studentPortfolioData.accomplishments) {
          window.__studentPortfolioData.accomplishments = { reports: [] };
        }
        if (!Array.isArray(window.__studentPortfolioData.accomplishments.reports)) {
          window.__studentPortfolioData.accomplishments.reports = [];
        }
        const accRep = window.__studentPortfolioData.accomplishments.reports.find(r => Number(r.dayNumber || r.day_number) === dayNum);
        if (accRep) {
          accRep.tasksCompleted = answerText;
        } else {
          window.__studentPortfolioData.accomplishments.reports.push({
            dayNumber: dayNum,
            tasksCompleted: answerText,
            status: 'draft',
            date: new Date().toISOString().split('T')[0]
          });
        }
        if (window.studentState) {
          if (!Array.isArray(window.studentState.reports)) {
            window.studentState.reports = [];
          }
          const sRep = window.studentState.reports.find(r => Number(r.dayNumber || r.day_number) === dayNum);
          if (sRep) {
            sRep.tasksCompleted = answerText;
            sRep.activitySummary = answerText;
          } else {
            window.studentState.reports.push({
              id: `journal-day-${dayNum}`,
              dayNumber: dayNum,
              tasksCompleted: answerText,
              activitySummary: answerText,
              status: 'draft',
              date: new Date().toISOString().split('T')[0]
            });
          }
          if (typeof saveStudentState === 'function') {
            saveStudentState(user);
          }
        }
      }

      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      if (window.currentSection === 'Digital Portfolio') {
        const curSub = window.studentState?.moduleViews?.['Digital Portfolio'] || 'overview';
        if (curSub !== 'activities') {
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
          } else if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        }
      }

      await loadStudentPortfolioData(true);

      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      if (window.currentSection === 'Digital Portfolio') {
        const curSub = window.studentState?.moduleViews?.['Digital Portfolio'] || 'overview';
        if (curSub !== 'activities') {
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
          } else if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        }
      }
    } else {
      showToast(json?.error || 'Failed to save draft.', 'error');
    }
  } catch (e) {
    showToast('Network error saving draft.', 'error');
  }
};

window.submitStudentActivity = async function(actNum, source = 'teacher') {
  const isTeacher = (source === 'teacher' || Number(actNum) > 24);
  const data = window.__studentPortfolioData || {};
  const act = isTeacher
    ? (data.teacherActivities || []).find(a => Number(a.id) === Number(actNum))
    : (data.activities || []).find(a => Number(a.activityNumber) === Number(actNum));
  const curSubStatus = String(isTeacher ? (act?.submission_status || '') : (act?.status || '')).toLowerCase();
  if (['approved', 'submitted', 'reviewed'].includes(curSubStatus)) {
    showToast('This activity is already submitted. Click Unsubmit first before submitting again.', 'warning');
    return;
  }
  const answerText = isTeacher ? getModalActivityAnswerPayload(act) : ((document.getElementById('studentModalActivityAnswer')?.value || '').trim());
  const rt = String(act?.response_type || 'long_text').toLowerCase();

  if (isTeacher && act) {
    if (rt === 'photo_only') {
      const attCount = Array.isArray(act.attachments) ? act.attachments.length : 0;
      if (attCount === 0) {
        showToast('Please upload at least one photo before submitting.', 'warning');
        return;
      }
      if (!answerText) {
        showToast('Please confirm completion or add a caption.', 'warning');
        return;
      }
    } else if (rt === 'two_lists') {
      try {
        const parsed = JSON.parse(answerText);
        if (!String(parsed[0] || '').trim() && !String(parsed[1] || '').trim()) {
          showToast('Please fill out your lists before submitting.', 'warning');
          return;
        }
      } catch (e) {}
    } else if (rt === 'choice_plus_text' || rt === 'choice_text') {
      try {
        const parsed = JSON.parse(answerText);
        if (!String(parsed.choice || '').trim() || !String(parsed.text || '').trim()) {
          showToast('Please select a choice and provide your explanation before submitting.', 'warning');
          return;
        }
        const limit = Number(act.max_words) > 0 ? Number(act.max_words) : 0;
        const wc = String(parsed.text).trim().split(/\s+/).filter(Boolean).length;
        if (limit > 0 && wc > limit) {
          showToast(`Word limit exceeded (${wc} / ${limit} words). Please shorten your explanation.`, 'warning');
          return;
        }
      } catch (e) {}
    } else {
      if (!answerText) {
        showToast('Please type your response before submitting.', 'warning');
        return;
      }
      const limit = Number(act.max_words) > 0 ? Number(act.max_words) : 0;
      const wc = answerText.trim().split(/\s+/).filter(Boolean).length;
      if (limit > 0 && wc > limit) {
        showToast(`Word limit exceeded (${wc} / ${limit} words). Please shorten your response.`, 'warning');
        return;
      }
    }
  } else if (!answerText) {
    showToast('Please type your response before submitting.', 'warning');
    return;
  }

  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);

  try {
    let res;
    if (isTeacher) {
      res = await fetch('api/activity-submissions.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_id: actNum,
          answer_text: answerText,
          draft: false,
          username: user?.username || 'student',
          actorUsername: user?.username || 'student',
          actorRole: user?.role || 'student',
          actorId: user?.id || '',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || 20
        })
      });
    } else {
      res = await fetch('api/portfolio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_activity',
          activityNumber: actNum,
          content: answerText,
          username: user?.username || 'student',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || null,
          studentName: user?.displayName || user?.fullName || user?.username || ''
        })
      });
    }
    const json = await res.json();
    if (json && (json.success || json.status === 'submitted')) {
      showToast(`Activity #${actNum} submitted for review!`, 'success');
      closeModal();

      if (!window.__studentPortfolioData) {
        window.__studentPortfolioData = { activities: [], teacherActivities: [] };
      }
      if (isTeacher) {
        if (!Array.isArray(window.__studentPortfolioData.teacherActivities)) {
          window.__studentPortfolioData.teacherActivities = [];
        }
        const tMatch = window.__studentPortfolioData.teacherActivities.find(a => Number(a.id) === Number(actNum));
        if (tMatch) {
          tMatch.submission_status = 'submitted';
          tMatch.answer_text = answerText;
          tMatch.submitted_at = new Date().toISOString();
        }
      } else {
        if (!Array.isArray(window.__studentPortfolioData.activities)) {
          window.__studentPortfolioData.activities = [];
        }
        const existing = window.__studentPortfolioData.activities.find(a => Number(a.activityNumber) === Number(actNum));
        if (existing) {
          existing.status = 'submitted';
          existing.content = answerText;
          existing.submittedAt = new Date().toISOString();
        } else {
          window.__studentPortfolioData.activities.push({
            id: Number(actNum),
            activityNumber: Number(actNum),
            activityTitle: DEPED_ACTIVITIES_MAP[actNum] || `Activity ${actNum}`,
            content: answerText,
            status: 'submitted',
            submittedAt: new Date().toISOString()
          });
        }
      }

      // If Activity 11 to 20, sync immediately with accomplishment journals & studentState.reports
      if (Number(actNum) >= 11 && Number(actNum) <= 20) {
        const dayNum = Number(actNum) - 10;
        if (!window.__studentPortfolioData.accomplishments) {
          window.__studentPortfolioData.accomplishments = { reports: [] };
        }
        if (!Array.isArray(window.__studentPortfolioData.accomplishments.reports)) {
          window.__studentPortfolioData.accomplishments.reports = [];
        }
        const accRep = window.__studentPortfolioData.accomplishments.reports.find(r => Number(r.dayNumber || r.day_number) === dayNum);
        if (accRep) {
          accRep.tasksCompleted = answerText;
          accRep.status = 'submitted';
        } else {
          window.__studentPortfolioData.accomplishments.reports.push({
            dayNumber: dayNum,
            tasksCompleted: answerText,
            status: 'submitted',
            date: new Date().toISOString().split('T')[0]
          });
        }

        if (window.studentState) {
          if (!Array.isArray(window.studentState.reports)) {
            window.studentState.reports = [];
          }
          const sRep = window.studentState.reports.find(r => Number(r.dayNumber || r.day_number) === dayNum);
          if (sRep) {
            sRep.tasksCompleted = answerText;
            sRep.activitySummary = answerText;
            sRep.status = 'submitted';
          } else {
            window.studentState.reports.push({
              id: `journal-day-${dayNum}`,
              dayNumber: dayNum,
              tasksCompleted: answerText,
              activitySummary: answerText,
              status: 'submitted',
              date: new Date().toISOString().split('T')[0]
            });
          }
          if (typeof saveStudentState === 'function') {
            saveStudentState(user);
          }
        }
      }

      // Re-render UI immediately
      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      if (window.currentSection === 'Digital Portfolio') {
        const curSub = window.studentState?.moduleViews?.['Digital Portfolio'] || 'overview';
        if (curSub !== 'activities') {
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
          } else if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        }
      }

      await loadStudentPortfolioData(true);

      // Re-sync UI with verified server state
      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      if (window.currentSection === 'Digital Portfolio') {
        const curSub = window.studentState?.moduleViews?.['Digital Portfolio'] || 'overview';
        if (curSub !== 'activities') {
          if (typeof window.renderStudentWorkspace === 'function') {
            window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
          } else if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        }
      }
    } else {
      showToast(json?.error || 'Failed to submit activity.', 'error');
    }
  } catch (e) {
    showToast('Network error submitting activity.', 'error');
  }
};

window.unsubmitStudentActivity = async function(actNum, source = 'teacher') {
  const isTeacher = (source === 'teacher' || Number(actNum) > 24);
  const user = window.currentUser || (typeof getUser === 'function' ? getUser() : null);
  const btn = document.getElementById('btnModalUnsubmitActivity');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Unsubmitting...';
  }

  try {
    let res;
    if (isTeacher) {
      res = await fetch('api/activity-submissions.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_id: actNum,
          action: 'unsubmit',
          unsubmit: true,
          username: user?.username || 'student',
          actorUsername: user?.username || 'student',
          actorRole: user?.role || 'student',
          actorId: user?.id || '',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || 20
        })
      });
    } else {
      res = await fetch('api/portfolio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unsubmit_activity',
          activityNumber: actNum,
          username: user?.username || 'student',
          student_id: user?.studentProfileId || window.__studentLiveProfile?.id || user?.id || null,
          studentName: user?.displayName || user?.fullName || user?.username || ''
        })
      });
    }

    const json = await res.json();
    if (json && (json.success || json.status === 'draft')) {
      if (!window.__studentPortfolioData) {
        window.__studentPortfolioData = { activities: [], teacherActivities: [] };
      }
      if (isTeacher) {
        const tMatch = (window.__studentPortfolioData.teacherActivities || []).find(a => Number(a.id) === Number(actNum));
        if (tMatch) {
          tMatch.submission_status = 'draft';
          tMatch.submitted_at = null;
        }
      } else {
        const existing = (window.__studentPortfolioData.activities || []).find(a => Number(a.activityNumber) === Number(actNum));
        if (existing) {
          existing.status = 'draft';
          existing.submittedAt = null;
        }
        if (Number(actNum) >= 11 && Number(actNum) <= 20) {
          const dayNum = Number(actNum) - 10;
          const accRep = (window.__studentPortfolioData.accomplishments?.reports || []).find(r => Number(r.dayNumber || r.day_number) === dayNum);
          if (accRep && String(accRep.status || '').toLowerCase() !== 'approved') accRep.status = 'draft';
          const sRep = (window.studentState?.reports || []).find(r => Number(r.dayNumber || r.day_number) === dayNum);
          if (sRep && String(sRep.status || '').toLowerCase() !== 'approved') {
            sRep.status = 'draft';
            if (typeof saveStudentState === 'function') saveStudentState(user);
          }
        }
      }

      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      await loadStudentPortfolioData(true);
      if (typeof window.initPortfolioActivities === 'function') {
        window.initPortfolioActivities();
      }
      showToast('Activity unsubmitted. You can now edit and submit again.', 'info');
      await window.openStudentActivityModal(actNum, isTeacher ? 'teacher' : 'deped');
    } else {
      showToast(json?.error || 'Failed to unsubmit activity.', 'error');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-rotate-left mr-1"></i> Unsubmit';
      }
    }
  } catch (e) {
    showToast('Network error unsubmitting activity.', 'error');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-rotate-left mr-1"></i> Unsubmit';
    }
  }
};

if (!window.initPortfolioActivities) {
  window.__studentActivitiesData = null;
  window.__studentSubmissionsData = null;
  window.__studentCurrentActivityId = null;

  window.initPortfolioActivities = function() {
      window.loadPortfolioActivities();
  };

  window.loadPortfolioActivities = async function() {
      try {
          const actRes = await fetch('api/teacher-activities.php');
          const subRes = await fetch('api/activity-submissions.php?my=1');
          
          const activities = await actRes.json();
          const submissions = await subRes.json();
          
          const rawActs = activities.data || activities || [];
          window.__studentActivitiesData = Array.isArray(rawActs) ? rawActs : Object.values(rawActs);
          
          const rawSubs = submissions.data || submissions || [];
          window.__studentSubmissionsData = Array.isArray(rawSubs) ? rawSubs : Object.values(rawSubs);
          
          window.renderPortfolioActivitiesUI();
      } catch (e) {
          console.error("Failed to load portfolio activities", e);
          const container = document.getElementById('portfolio-activities-container');
          if (container) container.innerHTML = '<div style="background:#fee2e2; border:1px solid #f87171; color:#b91c1c; padding:16px; border-radius:8px;"><i class="fa-solid fa-triangle-exclamation mr-1"></i> Failed to load activities. Please check your network and refresh.</div>';
      }
  };

  window.getStudentSubmissionForActivity = function(actId) {
      const subs = window.__studentSubmissionsData || [];
      const list = Array.isArray(subs) ? subs : Object.values(subs);
      return list.find(s => Number(s.activity_id) === Number(actId)) || null;
  };

  window.renderPortfolioActivitiesUI = function() {
      const container = document.getElementById('portfolio-activities-container');
      if (!container) return;
      
      if (!window.__studentCurrentActivityId) {
        try {
          const savedActId = sessionStorage.getItem('capstone_student_current_activity_id');
          if (savedActId) window.__studentCurrentActivityId = parseInt(savedActId, 10) || null;
        } catch(e) {}
      }
      
      if (window.__studentCurrentActivityId) {
         container.innerHTML = window.getPortfolioActivityDetailHTML(window.__studentCurrentActivityId);
         setTimeout(() => {
           const act = (window.__studentActivitiesData || []).find(a => Number(a.id) === Number(window.__studentCurrentActivityId));
           if (act && act.max_words) {
             window.updateActivityWordCount(act.id, act.max_words);
           }
         }, 20);
      } else {
         container.innerHTML = window.getPortfolioActivitiesListHTML();
      }
  };

  window.getPortfolioActivitiesListHTML = function() {
      const activities = window.__studentActivitiesData || [];
      
      if (activities.length === 0) {
          return `
            <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:36px 20px; text-align:center; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
              <i class="fa-solid fa-clipboard-check fa-3x text-blue-500 mb-3" style="display:block; opacity:0.5;"></i>
              <h4 style="margin:0 0 6px 0; font-size:16px; color:#0f172a;">No Activities Assigned Yet</h4>
              <p style="margin:0; font-size:14.5px; color:#64748b;">Your Work Immersion Coordinator has not posted any custom activities at this time. Check back soon!</p>
            </div>
          `;
      }

      const cardsHtml = activities.map(act => {
          const actId = Number(act.id || act.activity_id);
          const sub = window.getStudentSubmissionForActivity(actId) || {};
          const status = (sub.status || 'not_started').toLowerCase();
          
          let badgeClass = 'student-badge-warning';
          let statusLabel = 'Not Started';
          let actionLabel = 'Start Activity';
          let actionIcon = 'fa-pen';

          if (status === 'approved') {
              badgeClass = 'student-badge-success';
              statusLabel = 'Approved';
              actionLabel = 'View Completed';
              actionIcon = 'fa-check';
          } else if (status === 'submitted') {
              badgeClass = 'student-badge-primary';
              statusLabel = 'Submitted';
              actionLabel = 'View Submission';
              actionIcon = 'fa-eye';
          } else if (status === 'draft') {
              badgeClass = 'student-badge-info';
              statusLabel = 'Draft Saved';
              actionLabel = 'Continue Draft';
              actionIcon = 'fa-floppy-disk';
          } else if (status === 'needs_revision') {
              badgeClass = 'student-badge-danger';
              statusLabel = 'Needs Revision';
              actionLabel = 'Revise & Resubmit';
              actionIcon = 'fa-triangle-exclamation';
          }

          const dueHtml = act.due_at 
              ? `<span style="font-size:13.5px; color:#64748b;"><i class="fa-regular fa-clock mr-1"></i> Due: ${window.formatDate ? window.formatDate(act.due_at) : act.due_at}</span>`
              : `<span style="font-size:13.5px; color:#94a3b8;"><i class="fa-solid fa-infinity mr-1"></i> No deadline</span>`;
              
          const imgAllowedHtml = act.allow_images == 1
              ? `<span class="student-badge student-badge-secondary" style="font-size:12.5px;"><i class="fa-solid fa-camera mr-1"></i>Images allowed</span>`
              : '';
              
          const reqClearHtml = act.required_for_clearance == 1
              ? `<span class="student-badge student-badge-danger" style="font-size:12.5px;"><i class="fa-solid fa-certificate mr-1"></i>Clearance</span>`
              : '';

          const descPreview = act.description 
              ? sanitizeHTML(String(act.description).substring(0, 140)) + (act.description.length > 140 ? '...' : '')
              : 'No additional instructions provided.';

          const currentImmersionDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
          const dayMatch = (String(act.title || '') + ' ' + String(act.description || '')).match(/\bDay\s*(\d+)\b/i);
          const actDay = dayMatch ? parseInt(dayMatch[1], 10) : null;
          const isLockedByDay = actDay !== null && actDay > currentImmersionDay;

          if (isLockedByDay) {
              badgeClass = 'student-badge-secondary';
              statusLabel = `Locked (Day ${actDay})`;
              actionLabel = `Available on Day ${actDay}`;
              actionIcon = 'fa-lock';
          }

          return `
            <div class="activity-card" style="border:1px solid ${isLockedByDay ? '#cbd5e1' : '#e2e8f0'}; border-radius:12px; padding:18px; background:${isLockedByDay ? '#fafbfc' : '#fff'}; display:flex; flex-direction:column; justify-content:space-between; transition:transform 0.18s, box-shadow 0.18s; box-shadow:0 1px 4px rgba(0,0,0,0.03); opacity:${isLockedByDay ? '0.75' : '1'};" onmouseover="if(!${isLockedByDay}){this.style.boxShadow='0 6px 16px rgba(0,0,0,0.08)'; this.style.transform='translateY(-2px)'}" onmouseout="this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'; this.style.transform='none'">
               <div>
                 <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
                   <span style="font-size:13px; font-weight:700; color:${isLockedByDay ? '#64748b' : '#1e3a8a'}; text-transform:uppercase; letter-spacing:0.5px;">Activity #${actId}${actDay ? ' &bull; Day ' + actDay : ''}</span>
                   <span class="student-badge ${badgeClass}" style="font-size:13px; padding:3px 9px;">
                     ${isLockedByDay ? `<i class="fa-solid fa-lock" style="font-size:12px; color:#94a3b8; margin-right:4px;"></i>` : ''}${statusLabel}
                   </span>
                 </div>
                 
                 <h4 style="margin:0 0 6px 0; font-size:16px; color:#0f172a; font-weight:700; line-height:1.3;">${sanitizeHTML(act.title || '')}</h4>
                 <div style="font-size:13.5px; color:#475569; margin-bottom:10px;">
                   <i class="fa-solid fa-chalkboard-user mr-1 text-blue-600"></i> ${sanitizeHTML(act.teacher_username || 'Teacher')}
                 </div>
                 
                 <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
                    ${dueHtml}
                    ${reqClearHtml}
                    ${imgAllowedHtml}
                 </div>
                 
                 <p style="font-size:14px; color:#475569; line-height:1.5; margin:0 0 16px 0; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;">
                   ${descPreview}
                 </p>
               </div>
               
               ${isLockedByDay ? `
                 <button type="button" class="btn btn-secondary" disabled style="width:100%; justify-content:center; font-size:13.5px; font-weight:600; padding:8px 14px; opacity:0.65; cursor:not-allowed;">
                   <i class="fa-solid fa-lock mr-1" style="color:#94a3b8;"></i> Unlocks on Day ${actDay} (Currently Day ${currentImmersionDay})
                 </button>
               ` : `
                 <button type="button" class="btn ${status === 'approved' ? 'btn-outline' : 'btn-primary'}" onclick="window.openActivityDetail(${actId})" style="width:100%; justify-content:center; font-size:14.5px; font-weight:600; padding:8px 14px;">
                   <i class="fa-solid ${actionIcon} mr-1"></i> ${actionLabel}
                 </button>
               `}
            </div>
          `;
      }).join('');

      return `
        <div style="display:flex; flex-direction:column; gap:20px;">
          <div style="background: linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%); color:#fff; border-radius:12px; padding:22px 26px; box-shadow:0 4px 12px rgba(15,23,42,0.12); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
             <div>
               <h3 style="margin:0; font-size:20px; font-weight:700;"><i class="fa-solid fa-list-check mr-2 text-blue-300"></i> Portfolio Activities</h3>
               <p style="margin:4px 0 0 0; font-size:14.5px; opacity:0.85;">Complete your assigned tasks, write reflections, and attach evidence for teacher review.</p>
             </div>
             <div style="background:rgba(255,255,255,0.15); border:1px solid rgba(255,255,255,0.3); padding:6px 14px; border-radius:20px; font-size:13.5px; font-weight:600;">
               Total Assigned: ${activities.length}
             </div>
          </div>
          <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap:16px;">
             ${cardsHtml}
          </div>
        </div>
      `;
  };

  window.getPortfolioActivityDetailHTML = function(actId) {
      const act = (window.__studentActivitiesData || []).find(a => Number(a.id) === Number(actId));
      if (!act) return '<div style="padding:20px;"><p>Activity not found.</p><button class="btn btn-outline" onclick="window.closeActivityDetail()">Back</button></div>';
      
      const sub = window.getStudentSubmissionForActivity(actId) || {};
      const rawStatus = (sub.status || 'not_started').toLowerCase();
      let statusLabel = 'Not Started';
      let badgeClass = 'student-badge-warning';
      if (rawStatus === 'approved') {
          badgeClass = 'student-badge-success';
          statusLabel = 'Approved by Teacher';
      } else if (rawStatus === 'submitted') {
          badgeClass = 'student-badge-primary';
          statusLabel = 'Submitted - Awaiting Review';
      } else if (rawStatus === 'draft') {
          badgeClass = 'student-badge-info';
          statusLabel = 'Draft Saved';
      } else if (rawStatus === 'needs_revision') {
          badgeClass = 'student-badge-danger';
          statusLabel = 'Needs Revision';
      }

      const answerText = sub.answer_text || '';
      
      let feedbackHtml = '';
      if (rawStatus === 'needs_revision' && sub.teacher_feedback) {
          feedbackHtml = `
              <div style="background:#fef2f2; border:1px solid #f87171; color:#991b1b; padding:16px 20px; border-radius:10px; margin-bottom:20px; box-shadow:0 2px 6px rgba(239,68,68,0.06);">
                 <div style="font-weight:700; font-size:15.5px; display:flex; align-items:center; gap:8px; margin-bottom:6px;">
                   <i class="fa-solid fa-triangle-exclamation text-red-600"></i> Teacher Feedback &amp; Revision Instructions:
                 </div>
                 <div style="font-size:15px; line-height:1.5; padding-left:24px;">${sanitizeHTML(sub.teacher_feedback)}</div>
              </div>
          `;
      } else if (rawStatus === 'approved' && sub.teacher_feedback) {
          feedbackHtml = `
              <div style="background:#f0fdf4; border:1px solid #86efac; color:#166534; padding:14px 18px; border-radius:10px; margin-bottom:20px;">
                 <div style="font-weight:700; font-size:15px; display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                   <i class="fa-solid fa-circle-check text-green-600"></i> Teacher Remark:
                 </div>
                 <div style="font-size:14.5px; line-height:1.5; padding-left:24px;">${sanitizeHTML(sub.teacher_feedback)}</div>
              </div>
          `;
      }
  
      let responseArea = '';
      const wordLimit = act.max_words ? parseInt(act.max_words) : 0;
      const safeAnswer = sanitizeHTML(answerText);
      const isApproved = rawStatus === 'approved';
      const isSubmitted = rawStatus === 'submitted' || rawStatus === 'reviewed';
      const isLocked = isApproved || isSubmitted;
      const readOnlyAttr = isLocked ? 'readonly' : '';
      const disabledAttr = isLocked ? 'disabled' : '';
      
      if (act.response_type === 'long_text') {
          responseArea = `
             <textarea id="act-response-${act.id}" rows="8" class="form-input" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:14px; font-family:inherit; font-size:15px; line-height:1.6;" placeholder="Type your detailed answer or reflection here..." ${readOnlyAttr} oninput="window.updateActivityWordCount(${act.id}, ${wordLimit})">${safeAnswer}</textarea>
             <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
               <div id="act-wc-${act.id}" style="font-size:14px; color:#64748b; font-weight:500;">0 / ${wordLimit || 'unlimited'} words</div>
               ${wordLimit ? `<span style="font-size:13.5px; color:#94a3b8;">Max limit: ${wordLimit} words</span>` : ''}
             </div>
          `;
      } else if (act.response_type === 'two_lists') {
          let list1 = '', list2 = '';
          try { const parsed = JSON.parse(answerText); list1 = parsed[0] || ''; list2 = parsed[1] || ''; } catch(e) { list1 = answerText; }
          responseArea = `
             <div style="display:flex; gap:16px; flex-wrap:wrap;">
                <div style="flex:1; min-width:260px;">
                  <label style="font-weight:700; font-size:14px; color:#334155; display:block; margin-bottom:6px;">${sanitizeHTML(act.list1_name || 'First List')}</label>
                  <textarea id="act-response-${act.id}-1" rows="6" class="form-input" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:12px; font-size:14.5px;" placeholder="Enter items..." ${readOnlyAttr}>${sanitizeHTML(list1)}</textarea>
                </div>
                <div style="flex:1; min-width:260px;">
                  <label style="font-weight:700; font-size:14px; color:#334155; display:block; margin-bottom:6px;">${sanitizeHTML(act.list2_name || 'Second List')}</label>
                  <textarea id="act-response-${act.id}-2" rows="6" class="form-input" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:12px; font-size:14.5px;" placeholder="Enter items..." ${readOnlyAttr}>${sanitizeHTML(list2)}</textarea>
                </div>
             </div>
          `;
      } else if (act.response_type === 'choice_plus_text' || act.response_type === 'choice_text') {
          let choice = '', text = '';
          try { const parsed = JSON.parse(answerText); choice = parsed.choice || ''; text = parsed.text || ''; } catch(e) { text = answerText; }
          responseArea = `
             <div style="margin-bottom:12px;">
               <label style="font-weight:700; font-size:14px; color:#334155; display:block; margin-bottom:6px;">Your Choice / Stance</label>
               <select id="act-response-${act.id}-choice" class="form-input" style="width:100%; max-width:240px; border:1px solid #cbd5e1; border-radius:8px; padding:10px; font-size:14.5px;" ${disabledAttr}>
                   <option value="">Select option...</option>
                   <option value="Yes" ${choice === 'Yes' ? 'selected' : ''}>Yes / Agree</option>
                   <option value="No" ${choice === 'No' ? 'selected' : ''}>No / Disagree</option>
                   <option value="Partially" ${choice === 'Partially' ? 'selected' : ''}>Partially / Conditional</option>
               </select>
             </div>
             <div>
               <label style="font-weight:700; font-size:14px; color:#334155; display:block; margin-bottom:6px;">Explanation / Justification</label>
               <textarea id="act-response-${act.id}" rows="6" class="form-input" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:12px; font-size:15px;" placeholder="Explain the rationale behind your choice..." ${readOnlyAttr} oninput="window.updateActivityWordCount(${act.id}, ${wordLimit})">${sanitizeHTML(text)}</textarea>
               <div id="act-wc-${act.id}" style="font-size:14px; color:#64748b; margin-top:6px;">0 / ${wordLimit || 'unlimited'} words</div>
             </div>
          `;
      } else if (act.response_type === 'photo_only') {
          let completed = answerText === 'completed';
          responseArea = `
             <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:18px;">
               <label style="display:flex; align-items:center; gap:10px; font-weight:700; font-size:15.5px; color:#0f172a; cursor:pointer;">
                  <input type="checkbox" id="act-response-${act.id}-check" ${completed ? 'checked' : ''} ${disabledAttr} style="width:20px; height:20px; cursor:pointer;">
                  <span>I confirm that I have completed this activity and satisfied all requirements.</span>
               </label>
             </div>
          `;
      } else {
          responseArea = `
             <textarea id="act-response-${act.id}" rows="8" class="form-input" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:14px; font-size:15px;" placeholder="Type your answer here..." ${readOnlyAttr}>${safeAnswer}</textarea>
          `;
      }
      
      let imagesHtml = '';
      if (act.allow_images == 1) {
          const attachmentsList = (sub.attachments || []).map(att => {
              const src = getApiEndpoint(att.file_path || att.url || '');
              return `
                <div style="position:relative; width:110px; height:110px; border:1px solid #cbd5e1; border-radius:8px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                   <img src="${sanitizeHTML(src)}" style="width:100%; height:100%; object-fit:cover;">
                </div>
              `;
          }).join('');

          imagesHtml = `
              <div style="margin-top:24px; padding-top:20px; border-top:1px solid #e2e8f0;">
                 <h5 style="margin:0 0 8px 0; font-size:15.5px; color:#0f172a; font-weight:700;"><i class="fa-solid fa-camera mr-1 text-blue-600"></i> Evidence &amp; Photo Attachments</h5>
                 <p style="margin:0 0 12px 0; font-size:14px; color:#64748b;">Upload photographic proof or scanned documentation (JPG, PNG, GIF, WEBP up to 5MB).</p>
                 
                 ${!isLocked ? `
                 <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:12px;">
                   <input type="file" id="act-file-${act.id}" accept="image/jpeg,image/png,image/gif,image/webp" class="form-input" style="font-size:13.5px;">
                   <button type="button" class="btn btn-secondary btn-small" onclick="window.uploadActivityImages(${act.id})" style="padding:6px 14px;">
                     <i class="fa-solid fa-upload mr-1"></i> Upload Image
                   </button>
                 </div>
                 ` : ''}
                 
                 <div id="act-images-${act.id}" style="display:flex; gap:12px; margin-top:10px; flex-wrap:wrap;">
                     ${attachmentsList || '<span style="font-size:13.5px; color:#94a3b8; font-style:italic;">No images uploaded yet.</span>'}
                 </div>
              </div>
          `;
      }
  
      return `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:28px; box-shadow:0 2px 8px rgba(0,0,0,0.04);">
           <button type="button" class="btn btn-outline btn-small" onclick="window.closeActivityDetail()" style="margin-bottom:20px;">
              <i class="fa-solid fa-arrow-left mr-1"></i> Back to Activities List
           </button>
           
           <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:14px; margin-bottom:24px; border-bottom:1px solid #e2e8f0; padding-bottom:18px;">
              <div>
                 <div style="font-size:13.5px; font-weight:700; color:#1e3a8a; text-transform:uppercase; margin-bottom:4px;">Activity #${act.id}</div>
                 <h2 style="margin:0 0 8px 0; font-size:24px; color:#0f172a; font-weight:700;">${sanitizeHTML(act.title || '')}</h2>
                 <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:14.5px; color:#64748b;">
                   <span><i class="fa-solid fa-chalkboard-user mr-1 text-blue-600"></i> Teacher: <strong>${sanitizeHTML(act.teacher_username || 'Teacher')}</strong></span>
                   <span><i class="fa-regular fa-calendar mr-1"></i> Posted: ${act.created_at ? (window.formatDate ? window.formatDate(act.created_at) : act.created_at) : 'N/A'}</span>
                   <span><i class="fa-regular fa-clock mr-1"></i> Due: ${act.due_at ? (window.formatDate ? window.formatDate(act.due_at) : act.due_at) : 'No deadline'}</span>
                 </div>
              </div>
              <div style="text-align:right; display:flex; flex-direction:column; gap:8px; align-items:flex-end;">
                 <span id="act-detail-status-badge-${act.id}" class="student-badge ${badgeClass}" style="font-size:14px; padding:6px 14px;">${statusLabel}</span>
                 ${act.required_for_clearance == 1 ? '<span class="student-badge student-badge-danger" style="font-size:13px;"><i class="fa-solid fa-certificate mr-1"></i> Required for Clearance</span>' : ''}
              </div>
           </div>
  
           ${feedbackHtml}
  
           <div style="background:#f8fafc; border-left:4px solid #1e3a8a; border-radius:0 8px 8px 0; padding:18px 22px; margin-bottom:26px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; color:#1e293b; font-weight:700;"><i class="fa-solid fa-circle-info mr-1 text-blue-600"></i> Instructions &amp; Prompts</h5>
              <div style="white-space:pre-wrap; font-size:15px; color:#334155; line-height:1.6;">${sanitizeHTML(act.description || '')}</div>
           </div>
  
           <div style="margin-bottom:24px;">
              <h5 style="margin:0 0 10px 0; font-size:16px; color:#0f172a; font-weight:700;"><i class="fa-solid fa-pen mr-1 text-blue-600"></i> Your Submission</h5>
              ${responseArea}
           </div>
  
           ${imagesHtml}
  
           <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; margin-top:32px; padding-top:20px; border-top:1px solid #e2e8f0; flex-wrap:wrap;">
              <button type="button" class="btn btn-outline" onclick="window.closeActivityDetail()">
                <i class="fa-solid fa-arrow-left mr-1"></i> Return to List
              </button>
              
              <div style="display:flex; gap:10px;">
                ${!isLocked ? `
                  <button type="button" id="btn-save-draft-${act.id}" class="btn btn-outline" onclick="window.saveActivityDraft(${act.id})">
                    <i class="fa-solid fa-floppy-disk mr-1"></i> Save Draft
                  </button>
                  <button type="button" id="btn-submit-act-${act.id}" class="btn btn-primary" onclick="window.submitActivity(${act.id})">
                    <i class="fa-solid fa-paper-plane mr-1"></i> Submit Activity
                  </button>
                ` : (isSubmitted ? `
                  <button type="button" id="btn-unsubmit-act-${act.id}" class="btn btn-primary" onclick="window.unsubmitActivity(${act.id})" style="background:#b45309; border-color:#b45309; color:#ffffff;">
                    <i class="fa-solid fa-rotate-left mr-1"></i> Unsubmit
                  </button>
                ` : `
                  <span class="badge badge-success" style="font-size:14.5px; padding:8px 16px;">
                    <i class="fa-solid fa-lock mr-1"></i> Approved &amp; Sealed
                  </span>
                `)}
              </div>
           </div>
        </div>
      `;
  };

  window.updateActivityWordCount = function(actId, limit) {
      const textarea = document.getElementById('act-response-' + actId);
      if (!textarea) return;
      
      const text = textarea.value.trim();
      const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
      
      const wcEl = document.getElementById('act-wc-' + actId);
      if (wcEl) {
          if (limit) {
              wcEl.textContent = words + ' / ' + limit + ' words';
              if (words > limit) {
                  wcEl.style.color = '#ef4444';
                  wcEl.style.fontWeight = 'bold';
              } else {
                  wcEl.style.color = '#64748b';
                  wcEl.style.fontWeight = 'normal';
              }
          } else {
              wcEl.textContent = words + ' words';
          }
      }
  };

  window.getActivityAnswerText = function(act) {
      if (act.response_type === 'long_text') {
          const ta = document.getElementById('act-response-' + act.id);
          return ta ? ta.value : '';
      } else if (act.response_type === 'two_lists') {
          const i1 = document.getElementById('act-response-' + act.id + '-1');
          const i2 = document.getElementById('act-response-' + act.id + '-2');
          return JSON.stringify([i1 ? i1.value : '', i2 ? i2.value : '']);
      } else if (act.response_type === 'choice_plus_text' || act.response_type === 'choice_text') {
          const s = document.getElementById('act-response-' + act.id + '-choice');
          const ta = document.getElementById('act-response-' + act.id);
          return JSON.stringify({
              choice: s ? s.value : '',
              text: ta ? ta.value : ''
          });
      } else if (act.response_type === 'photo_only') {
          const cb = document.getElementById('act-response-' + act.id + '-check');
          return (cb && cb.checked) ? 'completed' : '';
      }
      
      const ta = document.getElementById('act-response-' + act.id);
      return ta ? ta.value : '';
  };

  window.validateActivityWordCount = function(act, textStr) {
      if (!act.max_words) return true;
      const limit = parseInt(act.max_words);
      if (!limit) return true;
      
      let textToCount = textStr;
      if (act.response_type === 'choice_plus_text' || act.response_type === 'choice_text') {
          try { textToCount = JSON.parse(textStr).text; } catch(e) {}
      }
      
      const words = (textToCount || '').trim().split(/\s+/).filter(Boolean).length;
      return words <= limit;
  };

  window.saveActivityDraft = async function(actId) {
      const act = (window.__studentActivitiesData || []).find(a => Number(a.id) === Number(actId));
      if (!act) return;
      
      const btn = document.getElementById('btn-save-draft-' + actId);
      const originalHtml = btn ? btn.innerHTML : 'Save Draft';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Saving...';
      }

      const answerText = window.getActivityAnswerText(act);
      
      try {
          const res = await fetch('api/activity-submissions.php', {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                  activity_id: actId,
                  answer_text: answerText,
                  draft: true
              })
          });
          const data = await res.json();
          if (data.success || data.status === 'success') {
              // Update local state
              if (!Array.isArray(window.__studentSubmissionsData)) window.__studentSubmissionsData = [];
              const idx = window.__studentSubmissionsData.findIndex(s => Number(s.activity_id) === Number(actId));
              const updatedSub = {
                activity_id: actId,
                answer_text: answerText,
                status: 'draft',
                updated_at: new Date().toISOString()
              };
              if (idx >= 0) {
                window.__studentSubmissionsData[idx] = {...window.__studentSubmissionsData[idx], ...updatedSub};
              } else {
                window.__studentSubmissionsData.push(updatedSub);
              }

              // Update status badge on page without losing cursor
              const badge = document.getElementById('act-detail-status-badge-' + actId);
              if (badge) {
                badge.className = 'student-badge student-badge-info';
                badge.textContent = 'Draft Saved';
              }

              showToast('Draft saved successfully!', 'success');
          } else {
              const msg = data.error || data.message || 'Failed to save draft.';
              showToast(msg, 'error');
          }
      } catch (e) {
          console.error(e);
          showToast('Network error saving draft.', 'error');
      } finally {
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
          }
      }
  };

  window.unsubmitActivity = async function(actId) {
      const btn = document.getElementById('btn-unsubmit-act-' + actId);
      const originalHtml = btn ? btn.innerHTML : 'Unsubmit';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Unsubmitting...';
      }
      try {
          const res = await fetch('api/activity-submissions.php', {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                  activity_id: actId,
                  action: 'unsubmit',
                  unsubmit: true
              })
          });
          const data = await res.json();
          if (data.success || data.status === 'draft') {
              showToast('Activity unsubmitted. You can now edit and submit again.', 'info');
              await window.loadPortfolioActivities();
          } else {
              showToast(data.error || data.message || 'Failed to unsubmit activity.', 'error');
          }
      } catch (e) {
          showToast('Network error unsubmitting activity.', 'error');
      } finally {
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
          }
      }
  };

  window.submitActivity = async function(actId) {
      const act = (window.__studentActivitiesData || []).find(a => Number(a.id) === Number(actId));
      if (!act) return;
      
      const sub = window.getStudentSubmissionForActivity(actId) || {};
      const curSt = String(sub.status || '').toLowerCase();
      if (['approved', 'submitted', 'reviewed'].includes(curSt)) {
          showToast('This activity is already submitted. Click Unsubmit first before submitting again.', 'warning');
          return;
      }
      
      const answerText = window.getActivityAnswerText(act);
      
      if (!window.validateActivityWordCount(act, answerText)) {
          const limit = parseInt(act.max_words);
          const err = `Word limit exceeded (${limit} words max). Please shorten your answer.`;
          showToast(err, 'error');
          return;
      }
      
      const btn = document.getElementById('btn-submit-act-' + actId);
      const originalHtml = btn ? btn.innerHTML : 'Submit Activity';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Submitting...';
      }

      try {
          const res = await fetch('api/activity-submissions.php', {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                  activity_id: actId,
                  answer_text: answerText,
                  draft: false
              })
          });
          const data = await res.json();
          if (data.success || data.status === 'success') {
              showToast('Activity submitted to teacher successfully!', 'success');
              
              await window.loadPortfolioActivities();
              window.closeActivityDetail();
          } else {
              const msg = data.error || data.message || 'Failed to submit activity.';
              showToast(msg, 'error');
          }
      } catch (e) {
          console.error(e);
          showToast('Network error submitting activity.', 'error');
      } finally {
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
          }
      }
  };

  window.openActivityDetail = function(actId) {
      window.__studentCurrentActivityId = actId;
      try {
        sessionStorage.setItem('capstone_student_current_activity_id', actId);
      } catch(e) {}
      window.renderPortfolioActivitiesUI();
      
      fetch('api/activity-submissions.php?my=1&activity_id=' + encodeURIComponent(actId))
         .then(res => res.json())
         .then(data => {
             const sub = data.data || data;
             if (sub && sub.activity_id) {
                 if (!Array.isArray(window.__studentSubmissionsData)) window.__studentSubmissionsData = [];
                 const idx = window.__studentSubmissionsData.findIndex(s => Number(s.activity_id) === Number(actId));
                 if (idx >= 0) window.__studentSubmissionsData[idx] = sub;
                 else window.__studentSubmissionsData.push(sub);
                 
                 if (window.__studentCurrentActivityId == actId) {
                     window.renderPortfolioActivitiesUI();
                 }
             }
         })
         .catch(e => console.error(e));
  };

  window.closeActivityDetail = function() {
      window.__studentCurrentActivityId = null;
      try {
        sessionStorage.removeItem('capstone_student_current_activity_id');
      } catch(e) {}
      window.renderPortfolioActivitiesUI();
  };

  window.uploadActivityImages = async function(actId) {
      const fileInput = document.getElementById('act-file-' + actId);
      if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
          showToast('Please select an image file first.', 'error');
          return;
      }
      
      const formData = new FormData();
      formData.append('activity_id', actId);
      formData.append('attachment', fileInput.files[0]);
      
      try {
          const res = await fetch('api/activity-attachments.php', {
              method: 'POST',
              body: formData
          });
          const data = await res.json();
          if (data.success) {
              showToast('Image uploaded successfully!', 'success');
              
              // Reload submission to refresh attachment thumbnails
              const subRes = await fetch('api/activity-submissions.php?my=1&activity_id=' + encodeURIComponent(actId));
              const subJson = await subRes.json();
              const sub = subJson.data || subJson;
              if (sub && sub.activity_id) {
                 if (!Array.isArray(window.__studentSubmissionsData)) window.__studentSubmissionsData = [];
                 const idx = window.__studentSubmissionsData.findIndex(s => Number(s.activity_id) === Number(actId));
                 if (idx >= 0) window.__studentSubmissionsData[idx] = sub;
                 else window.__studentSubmissionsData.push(sub);
                 
                 window.renderPortfolioActivitiesUI();
              }
          } else {
              const msg = data.error || data.message || 'Image upload rejected.';
              showToast(msg, 'error');
          }
      } catch (e) {
          console.error(e);
          showToast('Network error uploading image.', 'error');
      }
  };
}

export function renderStudentDigitalPortfolio(ctx = {}) {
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
      const files = window.studentFiles || [];
      const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
      const docSummary = getDocumentSummary(files);
      const approvedRequirements = docSummary.filter(d => d.status === 'approved').length;
      const totalRequirements = docSummary.length || 8;
      const isDocsApproved = approvedRequirements >= totalRequirements && totalRequirements > 0;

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

      if (!isDocsApproved || isUndeployed) {
        return `
          <div class="module-shell">
            <section style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:32px 28px; box-shadow:0 4px 16px rgba(15,23,42,0.06); max-width:850px; margin:20px auto; border-top:5px solid ${!isDocsApproved ? '#64748b' : '#d97706'};">
              <div style="display:flex; align-items:center; gap:16px; margin-bottom:20px;">
                <div style="width:56px; height:56px; border-radius:12px; background:${!isDocsApproved ? '#f8fafc' : '#fffbeb'}; color:${!isDocsApproved ? '#64748b' : '#d97706'}; display:flex; align-items:center; justify-content:center; font-size:26px; border:2px solid ${!isDocsApproved ? '#cbd5e1' : '#fde68a'}; flex-shrink:0;">
                  <i class="fa-solid fa-lock"></i>
                </div>
                <div>
                  <span class="student-badge student-badge-secondary" style="font-size:13.5px; font-weight:700; text-transform:uppercase; background:${!isDocsApproved ? '#f1f5f9' : '#fffbeb'}; color:${!isDocsApproved ? '#475569' : '#92400e'}; border:1px solid ${!isDocsApproved ? '#cbd5e1' : '#fde68a'};">
                    ${!isDocsApproved ? 'Pre-Immersion Clearance Required' : 'Company Deployment Required'}
                  </span>
                  <h3 style="margin:4px 0 2px 0; font-size:20px; font-weight:800; color:#0f172a;">Digital Portfolio Locked</h3>
                  <p style="margin:0; font-size:15px; color:#64748b;">
                    Per DepEd Work Immersion guidelines, your Digital Portfolio is locked until you submit all mandatory pre-immersion documents, receive teacher approval, and are deployed to an accredited partner company.
                  </p>
                </div>
              </div>

              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px 20px; margin-bottom:24px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                  <strong style="color:#1e3a5f; font-size:15.5px;">Pre-Immersion Approval Progress</strong>
                  <span style="font-weight:700; color:#475569; font-size:16px;">${approvedRequirements} of ${totalRequirements} Approved</span>
                </div>
                <div style="background:#e2e8f0; height:8px; border-radius:999px; overflow:hidden; margin-bottom:12px;">
                  <div style="background:${approvedRequirements >= totalRequirements ? '#10b981' : '#64748b'}; height:100%; width:${Math.min(Math.round((approvedRequirements / totalRequirements) * 100), 100)}%;"></div>
                </div>
                <div style="font-size:14.5px; color:${hasCompany ? '#10b981' : '#d97706'}; font-weight:600; display:flex; align-items:center; gap:6px;">
                  <i class="fa-solid ${hasCompany ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i>
                  ${hasCompany ? 'Assigned Host Partner: ' + sanitizeHTML(comp) : 'Deployment Status: Pending Company Assignment'}
                </div>
              </div>

              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; border-top:1px solid #e2e8f0; padding-top:20px;">
                <div style="display:flex; align-items:center; gap:10px;">
                  <button class="btn btn-primary" type="button" onclick="window.navigateStudentSection('Requirements &amp; Documents')" style="background:#1e3a5f; padding:10px 20px; font-weight:700; font-size:14.5px; display:inline-flex; align-items:center; gap:8px;">
                    <i class="fa-solid fa-folder-open"></i> Go to Requirements &amp; Documents
                  </button>
                  <button class="btn btn-secondary" type="button" onclick="window.navigateStudentSection('Dashboard')" style="padding:10px 18px; font-weight:600; font-size:14.5px; display:inline-flex; align-items:center; gap:6px;">
                    <i class="fa-solid fa-gauge"></i> Return to Dashboard
                  </button>
                </div>
                <span style="font-size:14px; color:#64748b;">
                  <i class="fa-solid fa-circle-info" style="margin-right:4px;"></i> Digital Portfolio unlocks automatically once requirements are approved and deployment is assigned.
                </span>
              </div>
            </section>
          </div>
        `;
      }

      const livePortfolioTop = window.__studentPortfolioData || {};
      const verifiedJournals = Math.max(
        studentReports.filter(r => !['returned', 'draft'].includes(String(r.status || '').toLowerCase().trim())).length,
        Number(livePortfolioTop?.accomplishments?.daysRecorded || 0)
      );
      const profileInfo = currentUser.config?.sections?.Profile || {};
      const portfolioView = studentModuleViews['Digital Portfolio'] || 'overview';
      const liveEval = {
        ...(window.studentLiveEvaluation || {}),
        ...((window.studentLiveEvaluation?.finalGrade == null && livePortfolioTop?.finalGrade?.final_grade != null)
          ? { finalGrade: Number(livePortfolioTop.finalGrade.final_grade) }
          : {})
      };
      const reflectionText = window.__studentReflectionDraft || window.__studentReflectionText || livePortfolioTop?.reflection?.text || '';

      const portfolioUserKey = currentUser?.username || '';
      const hasCachedPortfolio = Boolean(
        window.__studentPortfolioData &&
        (!window.__studentPortfolioLoadedForUser || window.__studentPortfolioLoadedForUser === portfolioUserKey)
      );

      // Auto-fetch portfolio data once if not loaded yet (never loop on failure)
      if (!hasCachedPortfolio && !window.__studentPortfolioLoading && !window.__studentPortfolioPromise && window.__studentPortfolioFailedForUser !== portfolioUserKey) {
        window.__studentPortfolioLoading = true;
        setTimeout(async () => {
          try {
            const loaded = await loadStudentPortfolioData(true);
            if (window.currentSection === 'Digital Portfolio') {
              const currentSubView = studentState?.moduleViews?.['Digital Portfolio'] || 'overview';
              const activitiesContainer = typeof document !== 'undefined' ? document.getElementById('portfolio-activities-container') : null;
              if (loaded && currentSubView === 'activities' && activitiesContainer) {
                activitiesContainer.innerHTML = buildPortfolioActivitiesHtml(loaded);
              } else if (loaded) {
                if (typeof window.renderStudentWorkspace === 'function') {
                  window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
                } else if (typeof window.renderWorkspace === 'function') {
                  window.renderWorkspace();
                }
              } else if (currentSubView === 'activities' && activitiesContainer) {
                activitiesContainer.innerHTML = buildPortfolioActivitiesHtml({});
              }
            }
          } finally {
            window.__studentPortfolioLoading = false;
          }
        }, 10);
      }

      const effectiveRenderedHours = Math.max(
        Number(progress.completedHours || 0),
        Number(livePortfolioTop?.attendance?.totalHours || 0),
        Number(livePortfolioTop?.summary?.hoursCompleted || 0)
      );
      const isDocsComplete = approvedRequirements >= totalRequirements && totalRequirements > 0;
      const isAttendanceComplete = effectiveRenderedHours >= 80;
      const isJournalsComplete = verifiedJournals >= 10;
      const isEvalComplete = liveEval.finalGrade !== undefined && liveEval.finalGrade !== null && Number(liveEval.finalGrade) > 0;
      const isReflectionComplete = !!reflectionText && reflectionText.trim().length >= 50;

      const completedPillarsCount = (isDocsComplete ? 1 : 0) + (isAttendanceComplete ? 1 : 0) + (isJournalsComplete ? 1 : 0) + (isEvalComplete ? 1 : 0) + (isReflectionComplete ? 1 : 0);
      const readinessPct = Math.round((completedPillarsCount / 5) * 100);
      const isPortfolioFullyComplete = completedPillarsCount === 5;
      const missingPortfolioRequirements = [];
      if (!isDocsComplete) missingPortfolioRequirements.push(`Compliance Documents (${approvedRequirements}/${totalRequirements} Approved)`);
      if (!isAttendanceComplete) missingPortfolioRequirements.push(`Attendance & 80h Target (${effectiveRenderedHours}/80 Hours)`);
      if (!isJournalsComplete) missingPortfolioRequirements.push(`Daily Learning Journals (${verifiedJournals}/10 Entries)`);
      if (!isEvalComplete) missingPortfolioRequirements.push('Performance Evaluation (Supervisor 60% & Teacher 40% Grade Pending)');
      if (!isReflectionComplete) missingPortfolioRequirements.push('Student Reflection Essay (Minimum 50 characters required after 80h)');

      const workplacePhotos = studentReports
        .filter(r => r.attachments && r.attachments.length > 0)
        .map(r => ({
          date: r.date,
          title: r.activitySummary || r.dailyActivity || 'Journal Entry',
          attachments: r.attachments
        }));

      html += `
        <div class="module-shell">
          <section class="module-page-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
            <div>
              <p class="eyebrow">Digital Portfolio</p>
              <h3>My Work Immersion Digital Portfolio</h3>
              <p class="muted">Your official DepEd Senior High School portfolio showcasing pre-immersion compliance, attendance, journals, evaluations, and reflection.</p>
            </div>
          </section>

          ${portfolioView === 'overview' ? `
            <!-- SUBVIEW: OVERVIEW -->
            <div class="dashboard-grid">
              <!-- Official DepEd 80-Hour Completion Banner -->
              <section class="student-summary-card" style="grid-column: 1 / -1; background:${isAttendanceComplete ? 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 100%)' : 'linear-gradient(135deg, #fffbeb 0%, #ffffff 100%)'}; border:1.5px solid ${isAttendanceComplete ? '#86efac' : '#fde68a'}; padding:20px; border-radius:12px; box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                  <div style="display:flex; align-items:center; gap:14px;">
                    <div style="width:48px; height:48px; border-radius:12px; background:${isAttendanceComplete ? '#dcfce7' : '#fef3c7'}; display:flex; align-items:center; justify-content:center; color:${isAttendanceComplete ? '#16a34a' : '#d97706'}; font-size:22px;">
                      <i class="fa-solid ${isAttendanceComplete ? 'fa-award' : 'fa-clock'}"></i>
                    </div>
                    <div>
                      <h4 style="margin:0 0 4px 0; font-size:16px; color:#0f172a; font-weight:700;">
                        ${isAttendanceComplete ? '80-Hour Work Immersion Completed!' : 'Work Immersion In Progress'}
                      </h4>
                      <p style="margin:0; font-size:14.5px; color:#64748b;">
                        ${isPortfolioFullyComplete
                          ? 'All 5 core immersion pillars are complete. Your official DepEd Work Immersion Portfolio is ready for download.'
                          : `Complete all 5 core immersion pillars (${completedPillarsCount}/5 completed) to unlock your Official DepEd Portfolio download.`}
                      </p>
                    </div>
                  </div>
                  <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button class="btn ${isPortfolioFullyComplete ? 'btn-primary' : 'btn-secondary'}" type="button" ${isPortfolioFullyComplete ? 'onclick="window.downloadOfficialPortfolioPdf(this)"' : 'disabled aria-disabled="true" title="Complete all 5 core immersion pillars to unlock download"'} style="padding:9px 18px; font-size:14.5px; font-weight:700; display:inline-flex; align-items:center; gap:7px; ${isPortfolioFullyComplete ? '' : 'opacity:0.6; cursor:not-allowed;'}">
                      <i class="fa-solid ${isPortfolioFullyComplete ? 'fa-file-arrow-down' : 'fa-lock'}"></i> ${isPortfolioFullyComplete ? 'Download Official DepEd Portfolio (PDF)' : 'Download Official DepEd Portfolio (Locked)'}
                    </button>
                    <button class="btn btn-outline" type="button" onclick="window.changeStudentModuleView('Digital Portfolio', 'generate')" style="padding:9px 16px; font-size:14.5px; font-weight:600;">
                      <i class="fa-solid fa-gear mr-1"></i> Compilation Details
                    </button>
                  </div>
                </div>
              </section>
              <div class="portfolio-pillars-grid">
                <section class="portfolio-pillar-card" onclick="window.changeStudentModuleView('Requirements &amp; Documents', 'uploads')" title="Click to view Pre-Immersion Documents">
                  <div class="portfolio-pillar-head">
                    <div class="portfolio-pillar-title-wrap">
                      <span class="portfolio-pillar-icon is-docs"><i class="fa-solid fa-file-circle-check"></i></span>
                      <h4 class="portfolio-pillar-title">Pillar I &mdash; Pre-Immersion Compliance</h4>
                    </div>
                    <span class="student-badge ${approvedRequirements >= totalRequirements ? 'student-badge-success' : 'student-badge-warning'}">${approvedRequirements}/${totalRequirements}</span>
                  </div>
                  <div class="portfolio-pillar-stat-row">
                    <p class="portfolio-pillar-stat">${approvedRequirements} of ${totalRequirements} approved</p>
                  </div>
                  <div class="portfolio-pillar-bar">
                    <div class="portfolio-pillar-bar-fill" style="width:${Math.min(100, Math.round((approvedRequirements / Math.max(1, totalRequirements)) * 100))}%; background:#10b981;"></div>
                  </div>
                  <p class="portfolio-pillar-desc">Mandatory pre-immersion credentials &amp; DepEd compliance forms.</p>
                </section>

                <section class="portfolio-pillar-card" onclick="window.changeStudentModuleView('Digital Portfolio', 'dtr')" title="Click to view Appendix A DTR">
                  <div class="portfolio-pillar-head">
                    <div class="portfolio-pillar-title-wrap">
                      <span class="portfolio-pillar-icon is-attendance"><i class="fa-solid fa-clock"></i></span>
                      <h4 class="portfolio-pillar-title">Pillar II &mdash; Attendance &amp; Timekeeping</h4>
                    </div>
                    <span class="student-badge ${effectiveRenderedHours >= 80 ? 'student-badge-success' : 'student-badge-warning'}">${effectiveRenderedHours}h</span>
                  </div>
                  <div class="portfolio-pillar-stat-row">
                    <p class="portfolio-pillar-stat">${effectiveRenderedHours} / ${progress.requiredHours} Hours</p>
                  </div>
                  <div class="portfolio-pillar-bar">
                    <div class="portfolio-pillar-bar-fill" style="width:${Math.min(100, Math.round((effectiveRenderedHours / Math.max(1, progress.requiredHours || 80)) * 100))}%; background:${effectiveRenderedHours >= 80 ? '#10b981' : '#f59e0b'};"></div>
                  </div>
                  <p class="portfolio-pillar-desc">Verified DTR shift logs and GPS geolocation timestamps.</p>
                </section>

                <section class="portfolio-pillar-card" onclick="window.changeStudentModuleView('Digital Portfolio', 'accomplishments')" title="Click to view Daily Learning Journals">
                  <div class="portfolio-pillar-head">
                    <div class="portfolio-pillar-title-wrap">
                      <span class="portfolio-pillar-icon is-journals"><i class="fa-solid fa-book-open"></i></span>
                      <h4 class="portfolio-pillar-title">Pillar III &mdash; Daily Learning Journals</h4>
                    </div>
                    <span class="student-badge ${verifiedJournals >= 10 ? 'student-badge-success' : 'student-badge-info'}">${verifiedJournals}/10</span>
                  </div>
                  <div class="portfolio-pillar-stat-row">
                    <p class="portfolio-pillar-stat">${verifiedJournals} submitted ${verifiedJournals === 1 ? 'entry' : 'entries'}</p>
                  </div>
                  <div class="portfolio-pillar-bar">
                    <div class="portfolio-pillar-bar-fill" style="width:${Math.min(100, Math.round((verifiedJournals / 10) * 100))}%; background:${verifiedJournals >= 10 ? '#10b981' : '#3b82f6'};"></div>
                  </div>
                  <p class="portfolio-pillar-desc">Daily learning journal logs and skills application records.</p>
                </section>

                <section class="portfolio-pillar-card" onclick="window.changeStudentModuleView('Digital Portfolio', 'checklist')" title="Click to view Performance Evaluation status">
                  <div class="portfolio-pillar-head">
                    <div class="portfolio-pillar-title-wrap">
                      <span class="portfolio-pillar-icon is-eval"><i class="fa-solid fa-award"></i></span>
                      <h4 class="portfolio-pillar-title">Pillar IV &mdash; Performance Evaluation</h4>
                    </div>
                    <span class="student-badge ${isEvalComplete ? 'student-badge-success' : 'student-badge-warning'}">${isEvalComplete ? `${Number(liveEval.finalGrade).toFixed(2)}%` : 'Pending'}</span>
                  </div>
                  <div class="portfolio-pillar-stat-row">
                    <p class="portfolio-pillar-stat">${isEvalComplete ? `${Number(liveEval.finalGrade).toFixed(2)}% Final Grade` : 'Awaiting Release'}</p>
                  </div>
                  <div class="portfolio-pillar-bar">
                    <div class="portfolio-pillar-bar-fill" style="width:${isEvalComplete ? 100 : 0}%; background:#8b5cf6;"></div>
                  </div>
                  <p class="portfolio-pillar-desc">Official DepEd 60% Supervisor and 40% Teacher evaluation.</p>
                </section>
              </div>

              ${workplacePhotos.length > 0 ? `
              <section class="student-summary-card" style="grid-column: 1 / -1;">
                <div class="section-heading-row">
                  <h4>Workplace Photo Exhibit</h4>
                  <span class="student-badge student-badge-info">${workplacePhotos.length} Artifacts</span>
                </div>
                <p class="muted" style="margin-bottom: 16px;">Photos and documents captured during your on-site immersion duties.</p>
                <div class="announcement-grid">
                  ${workplacePhotos.map(photo => `
                    <div class="announcement-card">
                      <h5>${sanitizeHTML(formatDate(photo.date))}</h5>
                      <p class="muted">${sanitizeHTML(photo.title)}</p>
                      ${photo.attachments.map(att => `<p class="muted"><i class="fa-solid fa-paperclip" style="margin-right:4px;"></i> ${sanitizeHTML(att)}</p>`).join('')}
                    </div>
                  `).join('')}
                </div>
              </section>
              ` : ''}

            </div>
          ` : ''}

          ${portfolioView === 'activities' ? `
            <div id="portfolio-activities-container">
              ${hasCachedPortfolio ? buildPortfolioActivitiesHtml(window.__studentPortfolioData) : (window.__studentPortfolioFailedForUser === portfolioUserKey ? buildPortfolioActivitiesHtml({}) : `
              <div style="text-align: center; padding: 40px;">
                <i class="fa-solid fa-spinner fa-spin fa-2x text-blue-500"></i>
                <p class="mt-2 text-muted" style="color: #64748b; font-size: 15.5px; margin-top: 12px;">Loading activities...</p>
              </div>
              `)}
            </div>
          ` : ''}

          ${portfolioView === 'dtr' ? (() => {
            const cleanTime = (val) => {
              const s = String(val || '').trim();
              if (!s || s === '00:00:00' || s === '00:00' || s === '--' || s === '—' || s.toLowerCase() === 'null') return '—';
              return formatTime(s) || s;
            };
            const records = [...(studentAttendanceRecords || studentState?.attendanceRecords || [])]
              .filter(Boolean)
              .sort((a, b) => new Date(a.date || a.shiftDate || a.shift_date || 0) - new Date(b.date || b.shiftDate || b.shift_date || 0));
            const rendered = Math.round(records.reduce((sum, r) => sum + Number(r.hoursRendered ?? r.hours ?? getHoursFromRecord(r) ?? 0), 0) * 100) / 100;
            const required = progress.requiredHours || 80;
            const dtrRows = records.map((r, idx) => {
              const stLower = String(r.status || '').trim().toLowerCase();
              const isAbs = ['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(stLower);
              const amIn = isAbs ? '—' : cleanTime(r.amTimeIn || r.am_time_in || r.timeIn || r.time_in);
              const amOut = isAbs ? '—' : cleanTime(r.amTimeOut || r.am_time_out);
              const pmIn = isAbs ? '—' : cleanTime(r.pmTimeIn || r.pm_time_in);
              const pmOut = isAbs ? '—' : cleanTime(r.pmTimeOut || r.pm_time_out || r.timeOut || r.time_out);
              const hrs = Number(r.hoursRendered ?? r.hours ?? getHoursFromRecord(r) ?? 0);
              const isVerified = Boolean(r.verified || r.verificationStatus === 'Approved' || String(r.teacherStatus || '').toLowerCase() === 'verified' || String(r.supervisorStatus || '').toLowerCase() === 'approved' || ['approved', 'excused', 'make-up completed'].includes(stLower));
              const badgeCls = (stLower === 'absent' || stLower === 'unexcused') ? 'badge-danger' : (isVerified ? 'badge-success' : 'badge-warning');
              const badgeLabel = (stLower === 'absent' || stLower === 'unexcused')
                ? (isVerified ? 'Absent (Verified)' : 'Absent')
                : (stLower === 'make-up duty' ? 'Make-up Duty' : (stLower === 'excused' ? 'Excused' : (isVerified ? 'Verified' : 'Pending')));
              return `
                <tr>
                  <td style="padding:10px; border:1px solid #e2e8f0; font-weight:700; color:#1e293b;">Day ${idx + 1}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0;">${sanitizeHTML(formatDate(r.date || r.shiftDate || r.shift_date))}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; color:#2563eb;">${sanitizeHTML(amIn)}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; color:#2563eb;">${sanitizeHTML(amOut)}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; color:#059669;">${sanitizeHTML(pmIn)}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; color:#059669;">${sanitizeHTML(pmOut)}</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; font-weight:700; text-align:center;">${hrs}h</td>
                  <td style="padding:10px; border:1px solid #e2e8f0; text-align:center;">
                    <span class="badge ${badgeCls}" style="font-size:13px;">
                      <i class="fa-solid ${isVerified ? 'fa-check' : 'fa-clock'} mr-1"></i> ${sanitizeHTML(badgeLabel)}
                    </span>
                  </td>
                </tr>
              `;
            }).join('');

            return `
              <div style="display:flex; flex-direction:column; gap:16px;">
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 2px 6px rgba(0,0,0,0.04);">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                    <div>
                      <h4 style="margin:0; font-size:16px; color:#1e293b; font-weight:600;"><i class="fa-solid fa-clipboard-user mr-1 text-blue-600"></i> Appendix A ? Daily Time Record (DTR)</h4>
                      <p class="muted" style="margin:4px 0 0 0; font-size:14.5px;">Official DepEd 10-day timekeeping record with morning &amp; afternoon shifts, verified by host company supervisor.</p>
                    </div>
                    <div style="display:flex; gap:8px;">
                      <button type="button" class="btn btn-outline" onclick="window.downloadDtrPdf()">
                        <i class="fa-solid fa-file-pdf mr-1"></i> Download DTR PDF
                      </button>
                    </div>
                  </div>

                  <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:20px;">
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
                      <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:600;">Total Rendered</span>
                      <strong style="display:block; font-size:18px; color:#2563eb; margin-top:2px;">${rendered} / ${required} Hours</strong>
                    </div>
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
                      <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:600;">Completion Rate</span>
                      <strong style="display:block; font-size:18px; color:${rendered >= required ? '#059669' : '#d97706'}; margin-top:2px;">${Math.round((rendered / required) * 100)}%</strong>
                    </div>
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
                      <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:600;">Days Logged</span>
                      <strong style="display:block; font-size:18px; color:#475569; margin-top:2px;">${records.length} of 10 Shifts</strong>
                    </div>
                  </div>

                  <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:14.5px;">
                      <thead>
                        <tr style="background:#f1f5f9; text-align:left;">
                          <th style="padding:10px; border:1px solid #cbd5e1;">Day</th>
                          <th style="padding:10px; border:1px solid #cbd5e1;">Date</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; color:#1e40af;">AM Arrival</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; color:#1e40af;">AM Departure</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; color:#065f46;">PM Arrival</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; color:#065f46;">PM Departure</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; text-align:center;">Rendered</th>
                          <th style="padding:10px; border:1px solid #cbd5e1; text-align:center;">Supervisor Sign-Off</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${dtrRows || '<tr><td colspan="8" style="text-align:center; padding:16px; color:#64748b; border:1px solid #e2e8f0;">No DTR records found. Shifts will be automatically recorded upon shift completion.</td></tr>'}
                      </tbody>
                    </table>
                  </div>

                  <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:16px; margin-top:24px; padding-top:20px; border-top:1px dashed #cbd5e1;">
                    <div style="text-align:center; padding:12px; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc;">
                      <p style="font-size:14px; font-weight:700; color:#1e293b; margin:0 0 20px 0;">Learner Trainee</p>
                      <p style="border-top:1px solid #94a3b8; padding-top:4px; font-size:13.5px; color:#3b82f6; font-weight:600; margin:0;">${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}</p>
                    </div>
                    <div style="text-align:center; padding:12px; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc;">
                      <p style="font-size:14px; font-weight:700; color:#1e293b; margin:0 0 20px 0;">Immersion Coordinator</p>
                      <p style="border-top:1px solid #94a3b8; padding-top:4px; font-size:13.5px; color:#475569; font-weight:600; margin:0;">${sanitizeHTML(profileInfo.coordinator || 'Not Assigned')}</p>
                    </div>
                    <div style="text-align:center; padding:12px; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc;">
                      <p style="font-size:14px; font-weight:700; color:#1e293b; margin:0 0 20px 0;">Industry Supervisor</p>
                      <p style="border-top:1px solid #94a3b8; padding-top:4px; font-size:13.5px; color:#475569; font-weight:600; margin:0;">${sanitizeHTML(profileInfo.workplaceSupervisor || 'Not Assigned')}</p>
                    </div>
                  </div>
                </div>
              </div>
            `;
          })() : ''}

          ${portfolioView === 'accomplishments' ? (() => {
            const serverAccReports = (window.__studentPortfolioData?.accomplishments?.reports && Array.isArray(window.__studentPortfolioData.accomplishments.reports))
              ? window.__studentPortfolioData.accomplishments.reports
              : [];
            const stateReports = (window.studentState?.reports && Array.isArray(window.studentState.reports))
              ? window.studentState.reports
              : [];
            const localReports = Array.isArray(studentReports) ? studentReports : [];

            const combinedReports = [];
            const seenReportKeys = new Set();
            [...localReports, ...stateReports, ...serverAccReports].forEach(item => {
              if (!item) return;
              const dateKey = String(item.date || item.journal_date || '').trim().slice(0, 10);
              const explicitDay = Number(item.dayNumber || item.day_number);
              const dedupeKey = dateKey ? `date:${dateKey}` : (Number.isFinite(explicitDay) && explicitDay >= 1 ? `day:${explicitDay}` : `id:${item.id}`);
              if (seenReportKeys.has(dedupeKey)) return;
              seenReportKeys.add(dedupeKey);
              combinedReports.push(item);
            });

            const currentDay = typeof window.__studentCurrentDay === 'number'
              ? window.__studentCurrentDay
              : (typeof window.getCurrentImmersionDay === 'function' ? window.getCurrentImmersionDay(studentAttendanceRecords, combinedReports) : 1);

            const reportsByDay = new Map();
            const unplacedReports = [];
            combinedReports.forEach(item => {
              const resolvedDay = resolveJournalDayNumber(item, studentAttendanceRecords, combinedReports, 0);
              const explicitOrDateDay = (Number(item.dayNumber || item.day_number) >= 1 && Number(item.dayNumber || item.day_number) <= 10)
                ? Number(item.dayNumber || item.day_number)
                : (item.date ? resolvedDay : 0);
              if (explicitOrDateDay >= 1 && explicitOrDateDay <= 10 && !reportsByDay.has(explicitOrDateDay)) {
                reportsByDay.set(explicitOrDateDay, item);
              } else {
                unplacedReports.push(item);
              }
            });
            unplacedReports.forEach(item => {
              for (let d = 1; d <= 10; d++) {
                if (!reportsByDay.has(d)) {
                  reportsByDay.set(d, item);
                  break;
                }
              }
            });

            window.__portfolioAccomplishmentByDay = {};
            const isValidJournalItem = (r) => Boolean(
              r && (
                r.tasksCompleted ||
                r.activitySummary ||
                r.dailyActivity ||
                ['submitted', 'approved', 'pending', 'reviewed', 'returned', 'draft'].includes(String(r.status || '').toLowerCase())
              )
            );
            const recordedCount = Array.from({ length: 10 }, (_, idx) => idx + 1)
              .filter(d => isValidJournalItem(reportsByDay.get(d)))
              .length;

            const dayCards = Array.from({ length: 10 }, (_, i) => {
              const dayNum = i + 1;
              const isCurrent = dayNum === currentDay;
              const r = reportsByDay.get(dayNum) || null;
              const isRecorded = isValidJournalItem(r);
              const isDraft = Boolean(isRecorded && String(r?.status || '').toLowerCase() === 'draft');
              const isUnlocked = dayNum <= currentDay || isRecorded;
              const isPastMissed = dayNum < currentDay && !isRecorded;

              if (!isUnlocked) {
                return `
                  <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; padding:16px; opacity:0.78; display:flex; flex-direction:column; justify-content:space-between;">
                    <div>
                      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <strong style="color:#64748b; font-size:15.5px;"><i class="fa-solid fa-lock mr-1" style="font-size:13px;"></i> Day ${dayNum} Accomplishment</strong>
                        <span class="student-badge student-badge-secondary" style="font-size:12px;">LOCKED</span>
                      </div>
                      <p style="font-size:13.5px; color:#94a3b8; margin:0 0 8px 0;">
                        <i class="fa-regular fa-clock mr-1"></i> Shift Day ${dayNum} of 10
                      </p>
                      <p style="font-size:14px; color:#94a3b8; margin:0 0 6px 0; line-height:1.4;">
                        Locked until you reach Day ${dayNum} and submit your Daily Journal.
                      </p>
                    </div>
                    <div style="margin-top:12px; border-top:1px dashed #e2e8f0; padding-top:10px;">
                      <button type="button" class="btn btn-secondary btn-small" disabled style="width:100%; font-size:13.5px; justify-content:center; cursor:not-allowed; opacity:0.65;">
                        <i class="fa-solid fa-lock mr-1"></i> Locked (View Only)
                      </button>
                    </div>
                  </div>
                `;
              }

              if (!isRecorded) {
                return `
                  <div style="background:${isPastMissed ? '#fffdf5' : '#f8fafc'}; border:1px solid ${isPastMissed ? '#f59e0b' : '#cbd5e1'}; border-radius:10px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; ${isCurrent ? 'box-shadow:0 0 0 2px #bfdbfe;' : ''}">
                    <div>
                      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:6px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:6px;">
                          <i class="fa-solid ${isPastMissed ? 'fa-circle-exclamation text-amber-500' : 'fa-lock text-slate-400'}" style="font-size:13.5px;"></i>
                          <strong style="color:${isPastMissed ? '#92400e' : '#334155'}; font-size:15.5px;">Day ${dayNum} Accomplishment</strong>
                          ${isCurrent ? '<span class="student-badge student-badge-info" style="font-size:9px; padding:1px 5px;">CURRENT</span>' : ''}
                        </div>
                        <span class="student-badge ${isPastMissed ? 'student-badge-warning' : 'student-badge-secondary'}" style="${isPastMissed ? 'background:#fef3c7; color:#92400e; border:1px solid #fde68a;' : ''}">
                          ${isPastMissed ? 'NO JOURNAL LOGGED' : 'VIEW ONLY'}
                        </span>
                      </div>
                      <p style="font-size:13.5px; color:#64748b; margin:0 0 8px 0;">
                        <i class="fa-solid fa-calendar mr-1"></i> Day ${dayNum} of 10
                      </p>
                      <p style="font-size:14px; color:#64748b; margin:0 0 6px 0; line-height:1.4;">
                        ${isPastMissed
                          ? 'No daily journal was logged for this past shift. Digital Portfolio accomplishments are view-only.'
                          : 'Synced automatically once you submit a Daily Accomplishment Journal for this day.'}
                      </p>
                    </div>
                    <div style="margin-top:12px; border-top:1px solid #e2e8f0; padding-top:10px;">
                      <button type="button" class="btn btn-secondary btn-small" disabled style="width:100%; font-size:13.5px; justify-content:center; cursor:not-allowed; opacity:0.7;">
                        <i class="fa-solid fa-lock mr-1"></i> Locked (Log via Daily Journal)
                      </button>
                    </div>
                  </div>
                `;
              }

              window.__portfolioAccomplishmentByDay[dayNum] = r;
              const taskContent = (r && (r.tasksCompleted || r.activitySummary || r.dailyActivity)) || 'Daily journal recorded.';
              const skillsContent = r?.skillsLearned || r?.skillsApplied || '';
              const statusRaw = String(r?.status || 'submitted').toLowerCase();
              const statusText = statusRaw === 'approved' ? 'Approved' : (statusRaw === 'draft' ? 'Draft' : (statusRaw === 'returned' ? 'Returned' : 'Submitted'));

              return `
                <div style="background:#fff; border:1px solid #bbf7d0; border-radius:10px; padding:16px; box-shadow:0 1px 3px rgba(0,0,0,0.04); display:flex; flex-direction:column; justify-content:space-between; ${isCurrent ? 'box-shadow:0 0 0 2px #3b82f6;' : ''}">
                  <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:6px; flex-wrap:wrap;">
                      <div style="display:flex; align-items:center; gap:6px;">
                        <strong style="color:#1e3a8a; font-size:15.5px;">Day ${dayNum} Accomplishment</strong>
                        ${isCurrent ? '<span class="student-badge student-badge-info" style="font-size:9px; padding:1px 5px;">CURRENT</span>' : ''}
                      </div>
                      <div style="display:flex; align-items:center; gap:4px;">
                        <span class="student-badge ${isDraft ? 'student-badge-warning' : 'student-badge-success'}">${statusText}</span>
                        <span class="student-badge student-badge-secondary" style="font-size:11.5px;"><i class="fa-solid fa-eye mr-1"></i>View Only</span>
                      </div>
                    </div>
                    <p style="font-size:13.5px; color:#64748b; margin:0 0 8px 0;">
                      <i class="fa-solid fa-calendar mr-1"></i> ${r?.date ? sanitizeHTML(formatDate(r.date)) : `Day ${dayNum} of 10`}
                      ${r?.hoursRendered !== undefined && r?.hoursRendered !== null ? ` &bull; <strong>${sanitizeHTML(String(r.hoursRendered))}h</strong>` : ''}
                    </p>
                    <p style="font-size:14px; color:#334155; margin:0 0 6px 0; line-height:1.4;">
                      <strong>Tasks:</strong> ${sanitizeHTML(taskContent)}
                    </p>
                    ${skillsContent ? `
                      <p style="font-size:13.5px; color:#059669; margin:0 0 6px 0;">
                        <strong>Competencies:</strong> ${sanitizeHTML(skillsContent)}
                      </p>
                    ` : ''}
                  </div>
                  <div style="margin-top:12px; border-top:1px solid #f1f5f9; padding-top:10px;">
                    <button type="button" class="btn btn-outline btn-small" onclick="window.viewPortfolioAccomplishmentEntry(${dayNum})" style="width:100%; font-size:13.5px; justify-content:center;">
                      <i class="fa-solid fa-eye mr-1"></i> View Report (Read-Only)
                    </button>
                  </div>
                </div>
              `;
            }).join('');

            return `
              <div style="display:flex; flex-direction:column; gap:16px;">
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 2px 6px rgba(0,0,0,0.04);">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                    <div>
                      <h4 style="margin:0; font-size:16px; color:#1e293b; font-weight:600;"><i class="fa-solid fa-list-check mr-1 text-blue-600"></i> Day 1 to 10 Accomplishment Reports</h4>
                      <p class="muted" style="margin:4px 0 0 0; font-size:14.5px;">View-only record automatically populated from your Daily Accomplishment Journals. Each day is locked until reached and cannot be edited here.</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <span class="student-badge student-badge-secondary" style="font-size:13.5px; padding:5px 10px;">
                        <i class="fa-solid fa-lock mr-1"></i> View Only
                      </span>
                      <span class="badge badge-primary" style="font-size:13.5px; padding:6px 12px;">
                        ${recordedCount} of 10 Days Recorded
                      </span>
                    </div>
                  </div>

                  <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
                    ${dayCards}
                  </div>
                </div>
              </div>
            `;
          })() : ''}

          ${portfolioView === 'reflection' ? (() => {
            const reflectionRenderedHours = getStudentRenderedHours(studentAttendanceRecords, window.__studentPortfolioData);
            const isReflectionUnlocked = reflectionRenderedHours >= 80;
            const remainingReflectionHours = Math.max(0, Math.round((80 - reflectionRenderedHours) * 10) / 10);
            const reflectionHoursPct = Math.min(100, Math.round((reflectionRenderedHours / 80) * 100));
            return `
            <!-- SUBVIEW: MY REFLECTION -->
            <div style="display:flex; flex-direction:column; gap:16px;">
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px 20px;">
                <h4 style="margin:0 0 6px 0; font-size:16px; font-weight:600; color:#1e3a8a;"><i class="fa-solid fa-feather-pointed mr-1 text-blue-600"></i> Work Immersion Reflection Prompt (PORTFOLIO-2025)</h4>
                <p style="margin:0 0 8px 0; font-size:15.5px; font-weight:600; color:#1e293b; line-height:1.5;">
                  "How did the experience change me as a person, and how will it help me in the future?"
                </p>
                <p style="margin:0; font-size:14.5px; color:#475569; line-height:1.5;">
                  Address your technical competence, workplace challenges, values &amp; ethics, and career alignment in your synthesis:
                </p>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px; margin-top:12px;">
                  <div style="background:#fff; border:1px solid #e2e8f0; padding:10px 12px; border-radius:6px; font-size:14px; color:#334155;">
                    <strong style="color:#2563eb; display:block; margin-bottom:2px;">1. Technical Skills</strong>
                    What specialized tools, equipment, or workflows did you master at your host company?
                  </div>
                  <div style="background:#fff; border:1px solid #e2e8f0; padding:10px 12px; border-radius:6px; font-size:14px; color:#334155;">
                    <strong style="color:#10b981; display:block; margin-bottom:2px;">2. Workplace Challenges</strong>
                    What difficulties did you encounter and how did you resolve them collaboratively?
                  </div>
                  <div style="background:#fff; border:1px solid #e2e8f0; padding:10px 12px; border-radius:6px; font-size:14px; color:#334155;">
                    <strong style="color:#f59e0b; display:block; margin-bottom:2px;">3. Values &amp; Ethics</strong>
                    How did this immersion shape your punctuality, teamwork, and professional conduct?
                  </div>
                  <div style="background:#fff; border:1px solid #e2e8f0; padding:10px 12px; border-radius:6px; font-size:14px; color:#334155;">
                    <strong style="color:#8b5cf6; display:block; margin-bottom:2px;">4. Career Alignment</strong>
                    How has this practical training prepared you for your chosen career track or college degree?
                  </div>
                </div>
              </div>

              ${!isReflectionUnlocked ? `
                <div style="background:#fffbeb; border:1.5px solid #fde68a; border-radius:10px; padding:14px 18px; display:flex; flex-direction:column; gap:10px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                      <span style="width:34px; height:34px; border-radius:8px; background:#fef3c7; color:#b45309; display:inline-flex; align-items:center; justify-content:center; font-size:16px;">
                        <i class="fa-solid fa-lock"></i>
                      </span>
                      <div>
                        <strong style="display:block; font-size:15.5px; color:#92400e;">My Reflection is Locked (80 Hours Required)</strong>
                        <span style="font-size:14px; color:#b45309;">You can only edit and submit your reflection essay once you have rendered at least 80 immersion hours.</span>
                      </div>
                    </div>
                    <span class="student-badge student-badge-warning" style="font-size:13.5px; font-weight:700;">
                      ${reflectionRenderedHours} / 80 Hours (${remainingReflectionHours}h remaining)
                    </span>
                  </div>
                  <div style="background:#fde68a; height:8px; border-radius:999px; overflow:hidden;">
                    <div style="background:#d97706; height:100%; width:${reflectionHoursPct}%; transition:width 0.3s ease;"></div>
                  </div>
                </div>
              ` : `
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                  <div style="display:flex; align-items:center; gap:8px; color:#15803d; font-size:14.5px; font-weight:600;">
                    <i class="fa-solid fa-unlock-keyhole"></i>
                    <span>Unlocked: You have rendered ${reflectionRenderedHours} immersion hours (80-hour requirement met).</span>
                  </div>
                  <span class="student-badge student-badge-success">Editable</span>
                </div>
              `}

              <form id="studentInlineReflectionForm" onsubmit="window.saveStudentInlineReflection(event)" style="background:${isReflectionUnlocked ? '#fff' : '#f8fafc'}; border:1px solid #cbd5e1; border-radius:10px; padding:20px; box-shadow:0 2px 6px rgba(0,0,0,0.04);">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
                  <label for="studentInlineReflectionText" style="font-weight:600; font-size:15.5px; color:#1e293b; display:flex; align-items:center; gap:8px;">
                    <i class="fa-solid ${isReflectionUnlocked ? 'fa-pen-nib text-blue-600' : 'fa-lock text-amber-600'} mr-1"></i> My Reflection Essay
                  </label>
                  <span id="reflectionWordCount" style="font-size:13.5px; color:#64748b;">
                    ${reflectionText ? `${reflectionText.trim().split(/\s+/).filter(Boolean).length} words` : '0 words'}
                  </span>
                </div>

                <div style="position:relative;">
                  <textarea id="studentInlineReflectionText" rows="12" class="form-input"
                    ${!isReflectionUnlocked ? 'disabled readonly' : ''}
                    style="width:100%; padding:14px; font-size:15px; line-height:1.6; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; resize:vertical; ${!isReflectionUnlocked ? 'background:#f1f5f9; color:#64748b; cursor:not-allowed;' : ''}"
                    placeholder="${isReflectionUnlocked ? 'Write your comprehensive Work Immersion reflection essay here...' : `Locked until you complete 80 hours of Work Immersion (${reflectionRenderedHours}/80 hours rendered).`}"
                    oninput="const wc = this.value.trim().split(/\\s+/).filter(Boolean).length; document.getElementById('reflectionWordCount').textContent = wc + ' words';">${sanitizeHTML(reflectionText)}</textarea>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; flex-wrap:wrap; gap:10px;">
                  <span style="font-size:13.5px; color:#94a3b8;">
                    <i class="fa-solid fa-database mr-1"></i> Saved directly to your student portfolio database record.
                  </span>
                  <div style="display:flex; gap:10px;">
                    <button id="btnSaveStudentReflection" type="submit" class="btn ${isReflectionUnlocked ? 'btn-primary' : 'btn-secondary'}" ${!isReflectionUnlocked ? 'disabled' : ''} style="display:flex; align-items:center; gap:6px; ${!isReflectionUnlocked ? 'cursor:not-allowed; opacity:0.65;' : ''}">
                      <i class="fa-solid ${isReflectionUnlocked ? 'fa-floppy-disk' : 'fa-lock'}"></i>
                      ${isReflectionUnlocked ? 'Save Reflection Essay' : `Locked (${reflectionRenderedHours}/80h)`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          `;
          })() : ''}

          ${portfolioView === 'checklist' ? `
            <!-- SUBVIEW: COMPLETENESS CHECK -->
            <div style="display:flex; flex-direction:column; gap:16px;">
              <div style="background: linear-gradient(135deg, #1e3a8a 0%, #1e293b 100%); color: #fff; padding: 20px 24px; border-radius: 12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
                  <div>
                    <h4 style="margin:0; font-size:18px; font-weight:700;">Portfolio Completeness Audit</h4>
                    <p style="margin:4px 0 0 0; font-size:14.5px; color:#93c5fd;">${completedPillarsCount} of 5 core immersion pillars completed</p>
                  </div>
                  <div style="font-size:32px; font-weight:800; color:#60a5fa;">${readinessPct}%</div>
                </div>
                <div style="background:rgba(255,255,255,0.2); border-radius:999px; height:10px; margin-top:14px; overflow:hidden;">
                  <div style="background:${readinessPct >= 100 ? '#10b981' : readinessPct >= 60 ? '#3b82f6' : '#f59e0b'}; height:100%; width:${readinessPct}%; transition:width 0.4s ease;"></div>
                </div>
              </div>

              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap:14px;">
                <!-- Pillar I -->
                <div style="border:1px solid ${isDocsComplete ? '#bbf7d0' : '#fed7aa'}; background:${isDocsComplete ? '#f0fdf4' : '#fffbeb'}; border-radius:10px; padding:16px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <i class="fa-solid ${isDocsComplete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:18px;"></i>
                      <strong style="color:#1e293b; font-size:15.5px;">1. Compliance Documents</strong>
                    </div>
                    <span class="badge ${isDocsComplete ? 'badge-success' : 'badge-warning'}">${approvedRequirements}/${totalRequirements} Approved</span>
                  </div>
                  <p style="font-size:14px; color:#475569; margin:0 0 10px 0;">All ${totalRequirements} mandatory pre-immersion documents approved by teacher coordinator.</p>
                  ${!isDocsComplete ? `<button class="btn btn-secondary btn-small" type="button" onclick="window.changeStudentModuleView('Requirements &amp; Documents', 'uploads')" style="font-size:13.5px; padding:4px 10px;">Upload Pending Docs</button>` : `<span style="font-size:13.5px; color:#059669; font-weight:600;"><i class="fa-solid fa-check mr-1"></i> All ${totalRequirements} Verified</span>`}
                </div>

                <!-- Pillar II -->
                <div style="border:1px solid ${isAttendanceComplete ? '#bbf7d0' : '#fed7aa'}; background:${isAttendanceComplete ? '#f0fdf4' : '#fffbeb'}; border-radius:10px; padding:16px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <i class="fa-solid ${isAttendanceComplete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:18px;"></i>
                      <strong style="color:#1e293b; font-size:15.5px;">2. Attendance &amp; 80h Target</strong>
                    </div>
                    <span class="badge ${isAttendanceComplete ? 'badge-success' : 'badge-warning'}">${progress.completedHours}/80 Hours</span>
                  </div>
                  <p style="font-size:14px; color:#475569; margin:0 0 10px 0;">Minimum 80 hours rendered and verified via GPS shift timekeeping.</p>
                  ${!isAttendanceComplete ? `<button class="btn btn-secondary btn-small" type="button" onclick="window.changeStudentModuleView('Attendance', 'log')" style="font-size:13.5px; padding:4px 10px;">View DTR Hours</button>` : '<span style="font-size:13.5px; color:#059669; font-weight:600;"><i class="fa-solid fa-check mr-1"></i> Requirement Met</span>'}
                </div>

                <!-- Pillar III -->
                <div style="border:1px solid ${isJournalsComplete ? '#bbf7d0' : '#fed7aa'}; background:${isJournalsComplete ? '#f0fdf4' : '#fffbeb'}; border-radius:10px; padding:16px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <i class="fa-solid ${isJournalsComplete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:18px;"></i>
                      <strong style="color:#1e293b; font-size:15.5px;">3. Accomplishment Journals</strong>
                    </div>
                    <span class="badge ${isJournalsComplete ? 'badge-success' : 'badge-warning'}">${verifiedJournals} Submitted</span>
                  </div>
                  <p style="font-size:14px; color:#475569; margin:0 0 10px 0;">Daily learning journal entries submitted by student.</p>
                  ${!isJournalsComplete ? `<button class="btn btn-secondary btn-small" type="button" onclick="window.changeStudentModuleView('Daily Learning Journal', 'add')" style="font-size:13.5px; padding:4px 10px;">Submit Journal</button>` : '<span style="font-size:13.5px; color:#059669; font-weight:600;"><i class="fa-solid fa-check mr-1"></i> Complete</span>'}
                </div>

                <!-- Pillar IV -->
                <div style="border:1px solid ${isEvalComplete ? '#bbf7d0' : '#fed7aa'}; background:${isEvalComplete ? '#f0fdf4' : '#fffbeb'}; border-radius:10px; padding:16px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <i class="fa-solid ${isEvalComplete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:18px;"></i>
                      <strong style="color:#1e293b; font-size:15.5px;">4. Performance Evaluation</strong>
                    </div>
                    <span class="badge ${isEvalComplete ? 'badge-success' : 'badge-warning'}">${isEvalComplete ? `${Number(liveEval.finalGrade).toFixed(2)}%` : 'Pending'}</span>
                  </div>
                  <p style="font-size:14px; color:#475569; margin:0 0 10px 0;">Supervisor 60% Evaluation and Teacher 40% Evaluation recorded.</p>
                  ${isEvalComplete
                    ? '<span style="font-size:13.5px; color:#059669; font-weight:600;"><i class="fa-solid fa-check mr-1"></i> Evaluation Recorded</span>'
                    : '<span style="font-size:13.5px; color:#b45309; font-weight:600;"><i class="fa-regular fa-clock mr-1"></i> Awaiting Evaluation</span>'}
                </div>

                <!-- Pillar V -->
                <div style="border:1px solid ${isReflectionComplete ? '#bbf7d0' : '#fed7aa'}; background:${isReflectionComplete ? '#f0fdf4' : '#fffbeb'}; border-radius:10px; padding:16px; grid-column: 1 / -1;">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <i class="fa-solid ${isReflectionComplete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:18px;"></i>
                      <strong style="color:#1e293b; font-size:15.5px;">5. Student Reflection Essay</strong>
                    </div>
                    <span class="badge ${isReflectionComplete ? 'badge-success' : 'badge-warning'}">${isReflectionComplete ? 'Ready' : 'Draft / Missing'}</span>
                  </div>
                  <p style="font-size:14px; color:#475569; margin:0 0 10px 0;">Comprehensive reflective summary of technical skills, workplace challenges, and career aspirations (unlocks at 80 rendered hours).</p>
                  ${(() => {
                    const chkHours = getStudentRenderedHours(studentAttendanceRecords, window.__studentPortfolioData);
                    return chkHours >= 80
                      ? `<button class="btn btn-secondary btn-small" type="button" onclick="window.changeStudentModuleView('Digital Portfolio', 'reflection')" style="font-size:13.5px; padding:4px 10px;">Edit Reflection</button>`
                      : `<button class="btn btn-secondary btn-small" type="button" onclick="window.changeStudentModuleView('Digital Portfolio', 'reflection')" style="font-size:13.5px; padding:4px 10px;"><i class="fa-solid fa-lock mr-1"></i> Locked (${chkHours}/80h)</button>`;
                  })()}
                </div>
              </div>
            </div>
          ` : ''}

          ${portfolioView === 'generate' ? (() => {
            const livePortfolio = window.__studentPortfolioData || {};
            const liveRenderedHours = Math.max(
              Number(progress.completedHours || 0),
              Number(livePortfolio?.attendance?.totalHours || 0),
              Number(livePortfolio?.summary?.hoursCompleted || 0)
            );
            const is80HoursCompleted = liveRenderedHours >= 80;
            return `
            <!-- SUBVIEW: GENERATE & DOWNLOAD -->
            <div style="display:flex; flex-direction:column; gap:16px;">
              <div style="background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:24px; box-shadow:0 4px 12px rgba(0,0,0,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:18px;">
                  <div>
                    <span class="badge badge-primary" style="font-size:13px; margin-bottom:6px; display:inline-block;">Official DepEd Compilation</span>
                    <h4 style="margin:0 0 4px 0; font-size:20px; color:#0f172a;">${sanitizeHTML(profileInfo.fullName || currentUser.displayName)}</h4>
                    <p style="margin:0; font-size:15px; color:#64748b;">
                      LRN: <strong>${sanitizeHTML(profileInfo.lrn || 'N/A')}</strong> &bull; ${sanitizeHTML(profileInfo.strand || profileInfo.track || 'N/A')}${profileInfo.section ? ` - ${sanitizeHTML(profileInfo.section)}` : ''}
                    </p>
                  </div>
                  <div style="text-align:right;">
                    <div style="font-size:13.5px; color:#64748b;">Host Partner Industry:</div>
                    <strong style="font-size:16px; color:#1e3a8a;">${sanitizeHTML(profileInfo.company || 'Not Assigned')}</strong>
                  </div>
                </div>

                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:24px;">
                  <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
                    <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Total Rendered Hours</span>
                    <strong style="display:block; font-size:16px; color:${is80HoursCompleted ? '#10b981' : '#2563eb'}; margin-top:2px;">${liveRenderedHours} / 80 Hours</strong>
                  </div>
                  <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
                    <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Compliance Documents</span>
                    <strong style="display:block; font-size:16px; color:#10b981; margin-top:2px;">${approvedRequirements} / ${totalRequirements} Approved</strong>
                  </div>
                  <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
                    <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Learning Journals</span>
                    <strong style="display:block; font-size:16px; color:#f59e0b; margin-top:2px;">${verifiedJournals} Entries</strong>
                  </div>
                  <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
                    <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">DepEd Final Grade</span>
                    <strong style="display:block; font-size:16px; color:#8b5cf6; margin-top:2px;">${liveEval.finalGrade ? `${Number(liveEval.finalGrade).toFixed(2)}%` : 'Pending'}</strong>
                  </div>
                </div>

                ${!isPortfolioFullyComplete ? `
                  <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:16px 18px; margin-bottom:18px;">
                    <div style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14.5px; color:#92400e; margin-bottom:6px;">
                      <i class="fa-solid fa-lock"></i> Portfolio Export Locked (${completedPillarsCount} of 5 Pillars Completed &bull; ${readinessPct}%)
                    </div>
                    <p style="margin:0 0 8px 0; font-size:13.5px; color:#78350f;">
                      Complete all work immersion requirements below to unlock <strong>Download Official DepEd Portfolio (PDF)</strong> and <strong>Print / Export Full Portfolio Record</strong>:
                    </p>
                    <ul style="margin:0; padding-left:20px; font-size:13.5px; color:#92400e; line-height:1.55;">
                      ${missingPortfolioRequirements.map(item => `<li><strong>${sanitizeHTML(item)}</strong></li>`).join('')}
                    </ul>
                  </div>
                ` : `
                  <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:14px 18px; margin-bottom:18px;">
                    <div style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14.5px; color:#166534;">
                      <i class="fa-solid fa-circle-check"></i> All 5 Core Immersion Pillars Completed (100%)
                    </div>
                    <p style="margin:4px 0 0 0; font-size:13.5px; color:#15803d;">
                      Your Official DepEd Portfolio PDF and Printable Record are now unlocked and ready for export.
                    </p>
                  </div>
                `}

                <div style="display:flex; gap:12px; flex-wrap:wrap;">
                  <button id="btnDownloadOfficialPortfolioPdf" class="btn ${isPortfolioFullyComplete ? 'btn-primary' : 'btn-secondary'}" type="button" ${isPortfolioFullyComplete ? 'onclick="window.downloadOfficialPortfolioPdf(this)"' : 'disabled aria-disabled="true" title="Complete all 5 core immersion pillars to unlock"'} style="padding:10px 20px; font-size:15.5px; font-weight:600; display:flex; align-items:center; gap:8px; ${isPortfolioFullyComplete ? '' : 'opacity:0.6; cursor:not-allowed;'}">
                    <i class="fa-solid ${isPortfolioFullyComplete ? 'fa-file-arrow-down' : 'fa-lock'}"></i> Download Official DepEd Portfolio (PDF)
                  </button>
                  <button id="btnPrintExportFullPortfolio" class="btn btn-secondary" type="button" ${isPortfolioFullyComplete ? 'onclick="window.exportDigitalPortfolio()"' : 'disabled aria-disabled="true" title="Complete all 5 core immersion pillars to unlock"'} style="padding:10px 20px; font-size:15.5px; font-weight:600; display:flex; align-items:center; gap:8px; ${isPortfolioFullyComplete ? '' : 'opacity:0.6; cursor:not-allowed;'}">
                    <i class="fa-solid ${isPortfolioFullyComplete ? 'fa-print' : 'fa-lock'}"></i> Print / Export Full Portfolio Record
                  </button>
                </div>
              </div>
            </div>
          `;
          })() : ''}
        </div>
      `;
  return html;
}
