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
  getHoursFromRange
} from '../studentHelpers.js?v=20261210_v60';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261210_v56';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261210_v60';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

export function renderStudentEvaluations(ctx = {}) {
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
  const profileInfo = currentUser.config?.sections?.Profile || {};
  const evalSection = currentUser.config?.sections?.Evaluations || currentUser.config?.sections?.Evaluation || {};
  const liveEval = window.studentLiveEvaluation || {};
  const evalView = studentModuleViews['Evaluations'] || studentModuleViews['Evaluation'] || 'all';

  // Teacher score (40%)
  let teacherScoreVal = null;
  if (liveEval.teacherScore !== undefined && liveEval.teacherScore !== null && liveEval.teacherScore !== '' && !isNaN(Number(liveEval.teacherScore))) {
    const ts = Number(liveEval.teacherScore);
    if (ts > 0) teacherScoreVal = ts;
  }
  if (teacherScoreVal === null && evalSection.teacher?.score && evalSection.teacher.score !== '�') {
    const rawScore = parseFloat(String(evalSection.teacher.score).replace(/[^0-9.]/g, ''));
    if (!isNaN(rawScore) && rawScore > 0) teacherScoreVal = rawScore;
  }

  // Supervisor score (60%)
  let supervisorScoreVal = null;
  if (liveEval.supervisorScore !== undefined && liveEval.supervisorScore !== null && liveEval.supervisorScore !== '' && !isNaN(Number(liveEval.supervisorScore))) {
    const ss = Number(liveEval.supervisorScore);
    if (ss > 0) supervisorScoreVal = ss;
  }
  if (supervisorScoreVal === null && evalSection.supervisor?.score && evalSection.supervisor.score !== '�') {
    const rawScore = parseFloat(String(evalSection.supervisor.score).replace(/[^0-9.]/g, ''));
    if (!isNaN(rawScore) && rawScore > 0) supervisorScoreVal = rawScore;
  }

  const remarks = liveEval.remarks || evalSection.teacher?.comments || 'Evaluation remarks will be shown once finalized by your teacher coordinator.';

  const files = window.studentFiles || [];
  const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
  const hoursComplete = progress.completedHours >= progress.requiredHours;
  const bothEvalsComplete = teacherScoreVal !== null && supervisorScoreVal !== null;
  const canShowFinalGrade = bothEvalsComplete && hoursComplete;

  // Compute final grade only when eligible
  let computedFinalGrade = null;
  if (liveEval.finalGrade !== undefined && liveEval.finalGrade !== null && Number(liveEval.finalGrade) > 0) {
    computedFinalGrade = Number(liveEval.finalGrade);
  } else if (bothEvalsComplete && teacherScoreVal !== null && supervisorScoreVal !== null) {
    computedFinalGrade = (supervisorScoreVal * 0.60) + (teacherScoreVal * 0.40);
  }

  const displayFinalGrade = canShowFinalGrade && computedFinalGrade !== null
    ? `${computedFinalGrade.toFixed(2)}%`
    : 'Pending';

  html += `
    <div class="module-shell">
      <section class="module-page-header">
        <div>
          <p class="eyebrow">Evaluations</p>
          <h3>Performance Evaluation</h3>
          <p class="muted">Official DepEd Work Immersion grading: 60% Industry Supervisor evaluation and 40% Teacher evaluation.</p>
        </div>
      </section>

      <div class="evaluation-grid">
        <!-- Teacher Academic Evaluation (40%) -->
        <article class="evaluation-card" style="border-top: 4px solid #3b82f6;">
          <div class="section-heading-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h4 style="margin:0; font-size:16px; color:#1e3a8a;"><i class="fa-solid fa-chalkboard-user" style="margin-right:6px; color:#3b82f6;"></i> Teacher Academic Evaluation</h4>
            <span class="student-badge student-badge-primary">Weight: 40%</span>
          </div>
          <p class="muted" style="font-size:14.5px; margin-bottom:14px;">Evaluation by your Academic Teacher Adviser across compliance, portfolio, and attendance domains.</p>
          <div class="details-list" style="display:flex; flex-direction:column; gap:10px;">
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Teacher Adviser</dt>
              <dd style="font-weight:600; color:#334155; font-size:14.5px;">${sanitizeHTML(profileInfo.teacherAdviser || profileInfo.coordinator || 'Not Assigned')}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Teacher Score (40% Weight)</dt>
              <dd style="font-weight:700; color:#1e293b; font-size:15.5px;">${teacherScoreVal !== null ? `${teacherScoreVal.toFixed(2)}%` : '<span style="color:#94a3b8;font-weight:500;">Pending</span>'}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Adviser Remarks</dt>
              <dd style="color:#475569; font-size:14.5px; max-width:60%; text-align:right;">${sanitizeHTML(remarks)}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0;">
              <dt style="color:#64748b; font-size:14.5px;">Evaluation Status</dt>
              <dd><span class="badge ${teacherScoreVal !== null ? 'badge-success' : 'badge-warning'}" style="font-size:13px; padding:3px 8px;">${teacherScoreVal !== null ? 'Completed &amp; Graded' : 'Pending Teacher Scoring'}</span></dd>
            </div>
          </div>
        </article>

        <!-- Industry Supervisor Evaluation (60%) -->
        <article class="evaluation-card" style="border-top: 4px solid #10b981;">
          <div class="section-heading-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h4 style="margin:0; font-size:16px; color:#065f46;"><i class="fa-solid fa-building-user" style="margin-right:6px; color:#10b981;"></i> Industry Supervisor Evaluation</h4>
            <span class="student-badge student-badge-success">Weight: 60%</span>
          </div>
          <p class="muted" style="font-size:14.5px; margin-bottom:14px;">Evaluation by your Host Partner Supervisor across 12 core workplace competencies and punctuality.</p>

          ${supervisorScoreVal === null ? `
          <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:8px; padding:12px 14px; margin-bottom:14px; display:flex; align-items:flex-start; gap:10px;">
            <i class="fa-solid fa-hourglass-half" style="color:#059669; margin-top:2px;"></i>
            <div>
              <strong style="color:#065f46; font-size:15px;">Pending from Industry Supervisor</strong>
              <p style="margin:2px 0 0 0; font-size:13.5px; color:#047857;">Your host company supervisor has not yet submitted their evaluation. This is completed directly by your supervisor through the company portal.</p>
            </div>
          </div>
          ` : ''}

          <div class="details-list" style="display:flex; flex-direction:column; gap:10px;">
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Host Partner Company</dt>
              <dd style="font-weight:600; color:#334155; font-size:14.5px;">${sanitizeHTML(profileInfo.company || 'Not Assigned')}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Industry Supervisor</dt>
              <dd style="font-weight:600; color:#334155; font-size:14.5px;">${sanitizeHTML(profileInfo.workplaceSupervisor || 'Not Assigned')}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Supervisor Score (60% Weight)</dt>
              <dd style="font-weight:700; color:#1e293b; font-size:15.5px;">${supervisorScoreVal !== null ? `${supervisorScoreVal.toFixed(2)}%` : '<span style="color:#94a3b8;font-weight:500;">Pending</span>'}</dd>
            </div>
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0;">
              <dt style="color:#64748b; font-size:14.5px;">Evaluation Status</dt>
              <dd><span class="badge ${supervisorScoreVal !== null ? 'badge-success' : 'badge-warning'}" style="font-size:13px; padding:3px 8px;">${supervisorScoreVal !== null ? 'Sealed &amp; Verified' : 'Pending Supervisor Evaluation'}</span></dd>
            </div>
          </div>
        </article>

        <!-- Final Grade Card � DepEd Final Immersion Grade -->
        <article class="evaluation-card" style="border-top: 4px solid #f59e0b; grid-column: 1 / -1; background: linear-gradient(135deg, #fffbeb 0%, #ffffff 100%);">
          <div class="section-heading-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <div>
              <h4 style="margin:0; font-size:17px; color:#92400e;"><i class="fa-solid fa-award" style="margin-right:6px; color:#f59e0b;"></i> DepEd Final Immersion Grade</h4>
              <p class="muted" style="margin:2px 0 0 0; font-size:14px;">Formula: (Supervisor Score &times; 60%) + (Teacher Score &times; 40%)</p>
            </div>
            <div style="text-align:right;">
              <span style="font-size:${canShowFinalGrade ? '26px' : '18px'}; font-weight:800; color:${canShowFinalGrade && computedFinalGrade !== null ? (computedFinalGrade >= 75 ? '#059669' : '#dc2626') : '#64748b'};">
                ${displayFinalGrade}
              </span>
              ${canShowFinalGrade ? '<div style="font-size:13px; color:#78350f; font-weight:600;">Passing Threshold: 75.00%</div>' : ''}
            </div>
          </div>

          ${!canShowFinalGrade ? `
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; font-size:14.5px; color:#64748b;">
            <i class="fa-solid fa-lock" style="margin-right:6px;"></i>
            Final grade will be released once both evaluations are submitted <strong>and</strong> the required ${progress.requiredHours} immersion hours are completed.
            ${!hoursComplete ? `<div style="margin-top:6px; color:#ef4444; font-size:13.5px;"><i class="fa-solid fa-clock" style="margin-right:4px;"></i>Hours: ${progress.completedHours}/${progress.requiredHours}h completed</div>` : ''}
            ${!bothEvalsComplete ? `<div style="margin-top:4px; color:#f59e0b; font-size:13.5px;"><i class="fa-solid fa-star" style="margin-right:4px;"></i>Evaluations: ${(teacherScoreVal !== null ? 1 : 0) + (supervisorScoreVal !== null ? 1 : 0)} of 2 submitted</div>` : ''}
          </div>
          ` : `
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-top:14px; background:#fff; padding:14px; border-radius:8px; border:1px solid #fde68a;">
            <div>
              <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Supervisor Share (60%)</span>
              <strong style="display:block; font-size:16px; color:#10b981; margin-top:2px;">${supervisorScoreVal !== null ? `${(supervisorScoreVal * 0.60).toFixed(2)} pts` : '�'}</strong>
            </div>
            <div>
              <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Teacher Share (40%)</span>
              <strong style="display:block; font-size:16px; color:#3b82f6; margin-top:2px;">${teacherScoreVal !== null ? `${(teacherScoreVal * 0.40).toFixed(2)} pts` : '�'}</strong>
            </div>
            <div>
              <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:600;">Overall Status</span>
              <strong style="display:block; font-size:16px; color:${computedFinalGrade !== null && computedFinalGrade >= 75 ? '#059669' : '#d97706'}; margin-top:2px;">
                ${computedFinalGrade !== null ? (computedFinalGrade >= 75 ? 'PASSED IMMERSION' : 'REVISION REQUIRED') : 'PENDING EVALUATION'}
              </strong>
            </div>
          </div>
          `}
        </article>
      </div>
    </div>
  `;
  return html;
}

export function renderStudentCertificate(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const currentSection = ctx.currentSection || window.currentSection || 'Dashboard';
  const section = currentSection;
  const sectionInfo = ctx.sectionInfo || currentUser?.config?.sections?.[section] || {};
  const studentAttendanceRecords = ctx.studentAttendanceRecords || studentState.attendanceRecords || [];
  const studentReports = ctx.studentReports || studentState.reports || [];
  const files = window.studentFiles || [];
  const progress = getStudentProgressMetrics(files, studentAttendanceRecords, studentReports);
  const compHours = Number(progress?.completedHours) || 0;
  const reqHours = Number(progress?.requiredHours) || 80;
  const docs = getDocumentSummary(files);
  const totalDocs = docs.length || 7;
  const approvedDocs = docs.filter(d => d.status === 'approved').length;
  const verifiedJournals = studentReports.filter(r => String(r.status || '').toLowerCase() === 'approved').length;
  const liveEval = window.studentLiveEvaluation || {};

  let teacherScoreVal = null;
  if (liveEval.teacherScore !== undefined && liveEval.teacherScore !== null && liveEval.teacherScore !== '' && !isNaN(Number(liveEval.teacherScore))) {
    const ts = Number(liveEval.teacherScore);
    if (ts > 0) teacherScoreVal = ts;
  }
  let supervisorScoreVal = null;
  if (liveEval.supervisorScore !== undefined && liveEval.supervisorScore !== null && liveEval.supervisorScore !== '' && !isNaN(Number(liveEval.supervisorScore))) {
    const ss = Number(liveEval.supervisorScore);
    if (ss > 0) supervisorScoreVal = ss;
  }
  const bothEvalsComplete = teacherScoreVal !== null && supervisorScoreVal !== null;
  let computedFinalGrade = null;
  if (liveEval.finalGrade !== undefined && liveEval.finalGrade !== null && Number(liveEval.finalGrade) > 0) {
    computedFinalGrade = Number(liveEval.finalGrade);
  } else if (bothEvalsComplete) {
    computedFinalGrade = (supervisorScoreVal * 0.60) + (teacherScoreVal * 0.40);
  }
  const isPassed = computedFinalGrade !== null && computedFinalGrade >= 75;
  const isEligible = compHours >= reqHours && compHours > 0 && approvedDocs >= totalDocs && verifiedJournals >= 10 && bothEvalsComplete && isPassed;

  let html = '';
  if (isEligible) {
    html += `
      <div class="module-shell">
        <section class="module-page-header">
          <div>
            <p class="eyebrow">Certificate</p>
            <h3>Completion Certificate</h3>
            <p class="muted">Access your verified certificate once your requirements are complete.</p>
          </div>
        </section>
        <section class="certificate-card">
          <div class="section-heading-row">
            <span class="student-badge student-badge-success">Certificate ready</span>
            <span class="student-badge student-badge-primary">Verified</span>
          </div>
          <div>
            <p class="eyebrow">Certificate of Completion</p>
            <h4>Work Immersion Program</h4>
            <p class="muted">Congratulations ${sanitizeHTML(currentUser.displayName)}! Review your certificate and download it for your records.</p>
          </div>
          <div class="certificate-actions">
            <button class="btn btn-primary" onclick="window.downloadCertificate()"><i class="fa-solid fa-download"></i> Download Certificate</button>
          </div>
        </section>
      </div>
    `;
  } else {
    html += `
      <div class="module-shell">
        <section class="module-page-header">
          <div>
            <p class="eyebrow">Certificate</p>
            <h3>Completion Certificate</h3>
            <p class="muted">The official DepEd Certificate of Completion is awarded only upon completing all immersion requirements and passing evaluations.</p>
          </div>
        </section>
        <section class="certificate-card" style="border-left: 4px solid #f59e0b; background: #fff;">
          <div class="section-heading-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <span class="student-badge student-badge-warning"><i class="fa-solid fa-lock" style="margin-right:4px;"></i> Certificate Locked</span>
            <span class="student-badge student-badge-secondary">Pending Immersion Completion</span>
          </div>
          <div>
            <p class="eyebrow" style="color:#d97706;">Program Requirements In Progress</p>
            <h4 style="margin:4px 0 8px 0; color:#0f172a;">Work Immersion Certificate of Completion</h4>
            <p class="muted" style="font-size:15px; line-height:1.5;">
              Your official Certificate of Completion will be unlocked once all program pillars are fulfilled:
            </p>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin:16px 0;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Work Immersion Hours</span>
                <i class="fa-solid ${compHours >= reqHours && compHours > 0 ? 'fa-circle-check' : 'fa-circle-xmark'}" style="color:${compHours >= reqHours && compHours > 0 ? '#10b981' : '#ef4444'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${compHours} / ${reqHours} hrs</strong>
              <small style="color:${compHours >= reqHours && compHours > 0 ? '#059669' : '#dc2626'}; font-weight:600;">${compHours >= reqHours && compHours > 0 ? 'Completed' : 'Hours remaining'}</small>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Mandatory Documents</span>
                <i class="fa-solid ${approvedDocs >= totalDocs ? 'fa-circle-check' : 'fa-circle-xmark'}" style="color:${approvedDocs >= totalDocs ? '#10b981' : '#ef4444'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${approvedDocs} / ${totalDocs} Approved</strong>
              <small style="color:${approvedDocs >= totalDocs ? '#059669' : '#dc2626'}; font-weight:600;">${approvedDocs >= totalDocs ? 'Fully Approved' : 'Uploads pending'}</small>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Verified Journals</span>
                <i class="fa-solid ${verifiedJournals >= 10 ? 'fa-circle-check' : 'fa-circle-xmark'}" style="color:${verifiedJournals >= 10 ? '#10b981' : '#ef4444'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${verifiedJournals} / 10 Approved</strong>
              <small style="color:${verifiedJournals >= 10 ? '#059669' : '#dc2626'}; font-weight:600;">${verifiedJournals >= 10 ? 'Requirement met' : 'Entries needed'}</small>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Supervisor 60% Evaluation</span>
                <i class="fa-solid ${supervisorScoreVal !== null ? 'fa-circle-check' : 'fa-clock'}" style="color:${supervisorScoreVal !== null ? '#10b981' : '#f59e0b'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${supervisorScoreVal !== null ? `${supervisorScoreVal.toFixed(2)}%` : 'Pending'}</strong>
              <small style="color:${supervisorScoreVal !== null ? '#059669' : '#d97706'}; font-weight:600;">${supervisorScoreVal !== null ? 'Evaluated & Sealed' : 'Waiting for host supervisor'}</small>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Teacher 40% Evaluation</span>
                <i class="fa-solid ${teacherScoreVal !== null ? 'fa-circle-check' : 'fa-clock'}" style="color:${teacherScoreVal !== null ? '#10b981' : '#f59e0b'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${teacherScoreVal !== null ? `${teacherScoreVal.toFixed(2)}%` : 'Pending'}</strong>
              <small style="color:${teacherScoreVal !== null ? '#059669' : '#d97706'}; font-weight:600;">${teacherScoreVal !== null ? 'Graded by teacher' : 'Waiting for teacher adviser'}</small>
            </div>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:13.5px; color:#64748b; font-weight:600;">Final Passing Grade</span>
                <i class="fa-solid ${isPassed ? 'fa-circle-check' : 'fa-lock'}" style="color:${isPassed ? '#10b981' : '#64748b'};"></i>
              </div>
              <strong style="display:block; font-size:16px; color:#1e293b; margin-top:4px;">${computedFinalGrade !== null ? `${computedFinalGrade.toFixed(2)}%` : 'Locked (Min 75%)'}</strong>
              <small style="color:${isPassed ? '#059669' : '#64748b'}; font-weight:600;">${isPassed ? 'Passed' : 'Pending both evaluations'}</small>
            </div>
          </div>

          <div class="certificate-actions" style="margin-top:16px;">
            <button class="btn btn-secondary" type="button" disabled style="opacity:0.65; cursor:not-allowed; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-lock"></i> Certificate Locked � Complete Immersion Requirements First
            </button>
          </div>
        </section>
      </div>
    `;
  }
  return html;
}
