import { studentState, saveStudentState, loadStudentState } from '../studentState.js?v=20261209_v1';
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
  getStudentRenderedHours
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261205_v5';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20261205_v5';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { generatePortfolioPdf, generateDtrPdf, getPortfolioData, generateOfficialPortfolioHtml } from '../../../storage/portfolioStorage.js?v=20261208_v3';
import { buildOfficialDepEdPortfolioPdf } from '../../../utils/officialPortfolioPdfBuilder.js?v=20261205_v4';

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

function getStudentPortfolioExportLockMissing(portfolioData = {}, user = null) {
  const missing = [];
  const files = window.studentFiles || [];
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(files)) {
    missing.push('Compliance Documents (8/8 approved)');
  }
  const totalHours = Number(portfolioData?.attendance?.totalHours ?? portfolioData?.summary?.hoursCompleted ?? 0) || 0;
  if (totalHours < 80) {
    missing.push(`Attendance & 80h Target (${Math.round(totalHours * 10) / 10}/80h)`);
  }
  const journalCount = Math.max(
    Number(portfolioData?.accomplishments?.daysRecorded || 0),
    Array.isArray(portfolioData?.accomplishments?.reports) ? portfolioData.accomplishments.reports.length : 0,
    Array.isArray(window.studentReports) ? window.studentReports.filter(r => !['returned', 'draft'].includes(String(r.status || '').toLowerCase().trim())).length : 0
  );
  if (journalCount < 10) {
    missing.push(`Daily Learning Journals (${journalCount}/10 entries)`);
  }
  const finalGradeNum = Number(portfolioData?.finalGrade?.final_grade ?? window.studentLiveEvaluation?.finalGrade ?? 0) || 0;
  const evalGradeLabel = String(portfolioData?.summary?.evaluationGrade || '').trim().toLowerCase();
  const hasEval = finalGradeNum > 0 || (evalGradeLabel !== '' && evalGradeLabel !== 'pending');
  if (!hasEval) {
    missing.push('Performance Evaluation (Supervisor & Teacher grade)');
  }
  const refText = String(portfolioData?.reflection?.text || window.__studentReflectionDraft || window.__studentReflectionText || '').trim();
  if (refText.length < 50) {
    missing.push('Student Reflection Essay');
  }
  return missing;
}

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

  const missingReqs = getStudentPortfolioExportLockMissing(portfolioData, user);
  if (missingReqs.length > 0) {
    if (printWindow && !printWindow.closed) printWindow.close();
    showToast(`Portfolio export is locked until all requirements are completed: ${missingReqs.join(', ')}.`, 'warning');
    return;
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
window.studentFiles = window.studentFiles || [];
window.studentReports = studentReports || [];
window.studentAttendanceRecords = studentAttendanceRecords || [];

window.toggleCheck = function(idx) {
  const data = currentUser?.config?.sections?.['Digital Portfolio'];
  if (data && data.checklist && data.checklist[idx]) {
    data.checklist[idx].done = !data.checklist[idx].done;
    renderWorkspace();
  }
};

window.__studentPortfolioActivities = window.__studentPortfolioActivities || [];

window.loadStudentPortfolioActivities = async function(force = false) {
  if (window.__studentPortfolioActivities && window.__studentPortfolioActivities.length > 0 && !force) {
    return window.__studentPortfolioActivities;
  }
  try {
    const user = getUser();
    const username = user?.username || 'student';
    const res = await fetch(`api/portfolio-activities.php?username=${encodeURIComponent(username)}`);
    const json = await res.json();
    if (json && json.success && Array.isArray(json.activities)) {
      window.__studentPortfolioActivities = json.activities;
      return json.activities;
    }
  } catch (err) {
    console.warn('[Portfolio] Error loading activities:', err);
  }
  return window.__studentPortfolioActivities || [];
};

window.saveStudentInlineReflection = async function(event) {
  if (event) event.preventDefault();
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    if (typeof showToast === 'function') showToast('Access Restricted: All pre-immersion documents must be approved before saving reflections.', 'warning');
    return;
  }
  const user = (typeof getUser === 'function' ? getUser() : null) || window.currentUser;
  const comp = String(user?.companyAssignment || user?.company || user?.config?.sections?.Profile?.company || user?.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  const isUndeployed = !comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase());
  if (isUndeployed) {
    if (typeof showToast === 'function') showToast('Access Restricted: You must be assigned and deployed to an accredited partner company before saving reflections.', 'warning');
    return;
  }
  const textEl = document.getElementById('studentInlineReflectionText');
  const renderedHours = getStudentRenderedHours(studentState?.attendanceRecords || [], window.__studentPortfolioData);
  if (renderedHours < 80) {
    showToast(`My Reflection is locked until you have rendered at least 80 immersion hours (${renderedHours} / 80h completed).`, 'warning');
    return;
  }
  const text = textEl ? textEl.value.trim() : '';
  if (!text) {
    showToast('Please write your reflection essay before saving.', 'warning');
    return;
  }
  try {
    const res = await fetch('api/reflection.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reflectionText: text,
        username: user?.username || 'student'
      })
    });
    const json = await res.json();
    if (json && json.success) {
      window.__studentReflectionText = text;
      showToast('Reflection essay saved successfully to your digital portfolio!', 'success');
      renderWorkspace();
    } else {
      showToast(json?.error || 'Failed to save reflection essay.', 'error');
    }
  } catch (err) {
    console.error('Error saving reflection:', err);
    showToast('Error saving reflection essay.', 'error');
  }
};

window.openStudentActivityModal = async function(activityNumber) {
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    if (typeof showToast === 'function') showToast('Access Restricted: All pre-immersion documents must be approved before accessing portfolio activities.', 'warning');
    if (typeof window.navigateStudentSection === 'function') window.navigateStudentSection('Requirements & Documents');
    return;
  }
  const user = (typeof getUser === 'function' ? getUser() : null) || window.currentUser;
  const comp = String(user?.companyAssignment || user?.company || user?.config?.sections?.Profile?.company || user?.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  const isUndeployed = !comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase());
  if (isUndeployed) {
    if (typeof showToast === 'function') showToast('Access Restricted: You must be assigned and deployed to an accredited partner company before accessing portfolio activities.', 'warning');
    if (typeof window.navigateStudentSection === 'function') window.navigateStudentSection('Requirements & Documents');
    return;
  }
  const activities = await window.loadStudentPortfolioActivities();
  const act = activities.find(a => Number(a.activity_number) === Number(activityNumber));
  if (!act) {
    showToast(`Activity ${activityNumber} not found.`, 'error');
    return;
  }

  const rec = act.db_record || {};
  const status = rec.status || 'draft';
  const rawContent = rec.content || '';
  let parsedContent = {};
  try {
    if (rawContent.startsWith('{') && rawContent.endsWith('}')) {
      parsedContent = JSON.parse(rawContent);
    } else {
      parsedContent = { narrative: rawContent };
    }
  } catch (e) {
    parsedContent = { narrative: rawContent };
  }

  const mediaUrls = Array.isArray(rec.media_urls) ? rec.media_urls : (typeof rec.media_urls === 'string' ? JSON.parse(rec.media_urls || '[]') : []);
  const isApproved = status === 'approved';
  const isSubmitted = status === 'submitted';

  let customFieldsHTML = '';

  if ([2, 3, 4].includes(Number(activityNumber))) {
    const clearanceName = Number(activityNumber) === 2 ? 'Barangay' : (Number(activityNumber) === 3 ? 'Police' : "Mayor's");
    customFieldsHTML = `
      <div>
        <label style="font-weight:600; font-size:14px; color:#1e293b;">Clearance Application Process Narrative</label>
        <p style="font-size:13.5px; color:#64748b; margin:2px 0 6px 0;">Discuss below the process you went through in order for you to secure your ${clearanceName.toLowerCase()} clearance.</p>
        <textarea id="actFieldNarrative" rows="6" class="form-input" style="width:100%;" placeholder="Discuss the process you went through in order for you to secure your ${clearanceName.toLowerCase()} clearance..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.narrative || rawContent)}</textarea>
      </div>
    `;
  } else if (Number(activityNumber) === 7) {
    customFieldsHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px;">
          <label style="font-weight:700; font-size:14px; color:#166534;"><i class="fa-solid fa-check-circle mr-1"></i> Workplace Do's (Accepted Behaviors)</label>
          <p style="font-size:13px; color:#15803d; margin:2px 0 6px 0;">List company standards, dress codes, punctuality, and positive protocols.</p>
          <textarea id="actFieldDos" rows="6" class="form-input" style="width:100%;" placeholder="1. Always wear proper uniform&#10;2. Clock in 15 minutes before shift&#10;3. Respect supervisors and colleagues..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.dos || '')}</textarea>
        </div>
        <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:12px;">
          <label style="font-weight:700; font-size:14px; color:#991b1b;"><i class="fa-solid fa-times-circle mr-1"></i> Workplace Don'ts (Prohibited Actions)</label>
          <p style="font-size:13px; color:#b91c1c; margin:2px 0 6px 0;">List forbidden actions, safety violations, confidentiality breaches, and offenses.</p>
          <textarea id="actFieldDonts" rows="6" class="form-input" style="width:100%;" placeholder="1. No unauthorized cellphone use during duty&#10;2. Do not disclose confidential company records&#10;3. No horseplay or safety violations..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.donts || '')}</textarea>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14px; color:#1e293b;">Personal Understanding of Industry Policies</label>
        <textarea id="actFieldNarrative" rows="3" class="form-input" style="width:100%;" placeholder="Why are these rules essential for workplace harmony and product quality?" ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.narrative || '')}</textarea>
      </div>
    `;
  } else if (Number(activityNumber) >= 11 && Number(activityNumber) <= 20) {
    const dayNumber = Number(activityNumber) - 10;
    customFieldsHTML = `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:14px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
          <span class="badge badge-primary">Day ${dayNumber} Shift Entry</span>
          <span style="font-size:13.5px; color:#64748b;">Syncs to Daily Accomplishment Journals</span>
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Shift Date</label>
            <input type="date" id="actFieldJournalDate" class="form-input" value="${sanitizeHTML(parsedContent.journalDate || new Date().toISOString().split('T')[0])}" ${isApproved ? 'disabled' : ''} />
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Hours Rendered</label>
            <input type="number" id="actFieldHours" class="form-input" step="0.5" min="1" max="10" placeholder="8.0" value="${sanitizeHTML(parsedContent.hoursRendered || '8.0')}" ${isApproved ? 'disabled' : ''} />
          </div>
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="font-weight:600; font-size:14px; color:#1e293b;">1. Duties &amp; Tasks Performed</label>
          <textarea id="actFieldTasks" rows="3" class="form-input" style="width:100%;" placeholder="Describe the specific assignments, machines operated, or software used..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.tasks || parsedContent.narrative || '')}</textarea>
        </div>
        <div>
          <label style="font-weight:600; font-size:14px; color:#1e293b;">2. Challenges Encountered &amp; Resolutions</label>
          <textarea id="actFieldChallenges" rows="2" class="form-input" style="width:100%;" placeholder="What hurdles did you face and how did you resolve them?" ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.challenges || '')}</textarea>
        </div>
        <div>
          <label style="font-weight:600; font-size:14px; color:#1e293b;">3. What Was Learned / Technical Competencies Mastered</label>
          <textarea id="actFieldLearnings" rows="2" class="form-input" style="width:100%;" placeholder="What knowledge or professional habits did you acquire today?" ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.learnings || '')}</textarea>
        </div>
      </div>
    `;
  } else if (Number(activityNumber) === 21) {
    customFieldsHTML = `
      <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:14px; margin-bottom:14px;">
        <h5 style="margin:0 0 6px 0; font-size:14.5px; color:#1e3a8a;"><i class="fa-solid fa-file-contract mr-1"></i> Parent / Guardian Written Consent &amp; Undertaking</h5>
        <p style="font-size:13.5px; color:#3b82f6; margin:0 0 10px 0;">Official DepEd parent consent waiver for Work Immersion deployment.</p>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Parent / Guardian Full Name</label>
            <input type="text" id="actFieldParentName" class="form-input" placeholder="e.g., Maria Santos Variacion" value="${sanitizeHTML(parsedContent.parentName || '')}" ${isApproved ? 'disabled' : ''} />
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Parent / Guardian Contact Number</label>
            <input type="text" id="actFieldParentContact" class="form-input" placeholder="0917-123-4567" value="${sanitizeHTML(parsedContent.parentContact || '')}" ${isApproved ? 'disabled' : ''} />
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Home Address</label>
            <input type="text" id="actFieldParentAddress" class="form-input" placeholder="Zone 3, Tagoloan, Misamis Oriental" value="${sanitizeHTML(parsedContent.parentAddress || '')}" ${isApproved ? 'disabled' : ''} />
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#475569;">Known Medical Conditions or Allergies</label>
            <input type="text" id="actFieldMedical" class="form-input" placeholder="None / Asthma / Allergies..." value="${sanitizeHTML(parsedContent.medical || 'None')}" ${isApproved ? 'disabled' : ''} />
          </div>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14px; color:#1e293b;">Parent Undertaking &amp; Student Commitment</label>
        <textarea id="actFieldNarrative" rows="3" class="form-input" style="width:100%;" placeholder="State parent agreement and learner commitment to abide by school and industry regulations..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.narrative || 'We hereby grant full permission for our son/daughter to undergo the 80-hour Work Immersion Program at the assigned partner industry...')}</textarea>
      </div>
    `;
  } else if (Number(activityNumber) === 24) {
    customFieldsHTML = `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:14px; margin-bottom:14px;">
        <h5 style="margin:0 0 6px 0; font-size:14.5px; color:#1e3a8a;"><i class="fa-solid fa-user-tie mr-1"></i> Professional Presentation: The Best Me</h5>
        <p style="font-size:13.5px; color:#64748b; margin:0 0 10px 0;">Present yourself in complete grooming: (1) School Uniform and (2) Work Immersion Attire.</p>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#334155;">Photo 1: Complete School Uniform (URL/File)</label>
            <input type="text" id="actFieldPhotoSchool" class="form-input" placeholder="Image URL or upload filename" value="${sanitizeHTML(parsedContent.photoSchool || mediaUrls[0] || '')}" ${isApproved ? 'disabled' : ''} />
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#334155;">Photo 2: Work Immersion Uniform / Professional Attire</label>
            <input type="text" id="actFieldPhotoWork" class="form-input" placeholder="Image URL or upload filename" value="${sanitizeHTML(parsedContent.photoWork || mediaUrls[1] || '')}" ${isApproved ? 'disabled' : ''} />
          </div>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14px; color:#1e293b;">Self-Evaluation &amp; Personal Growth Reflection</label>
        <textarea id="actFieldNarrative" rows="5" class="form-input" style="width:100%;" placeholder="Reflect on your personal grooming, confidence, and readiness to join the workforce as a senior high school graduate..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.narrative || '')}</textarea>
      </div>
    `;
  } else {
    customFieldsHTML = `
      <div>
        <label style="font-weight:600; font-size:14px; color:#1e293b;">Activity Output &amp; Narrative Reflection</label>
        <p style="font-size:13.5px; color:#64748b; margin:2px 0 6px 0;">Respond comprehensively based on your authentic Work Immersion experiences.</p>
        <textarea id="actFieldNarrative" rows="8" class="form-input" style="width:100%; line-height:1.5;" placeholder="Write your comprehensive response here..." ${isApproved ? 'disabled' : ''}>${sanitizeHTML(parsedContent.narrative || rawContent)}</textarea>
      </div>
      ${[6, 8, 22, 23].includes(Number(activityNumber)) ? `
        <div style="margin-top:12px;">
          <label style="font-weight:600; font-size:13.5px; color:#475569;">Attached Image / Chart URLs (comma separated or single link)</label>
          <input type="text" id="actFieldAttachments" class="form-input" placeholder="e.g., uploads/org_chart.jpg or image link" value="${sanitizeHTML(mediaUrls.join(', '))}" ${isApproved ? 'disabled' : ''} />
        </div>
      ` : ''}
    `;
  }

  const modalBody = `
    <div style="max-width:700px; padding:6px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; border-bottom:1px solid #e2e8f0; padding-bottom:10px; flex-wrap:wrap; gap:8px;">
        <div>
          <span class="badge ${isApproved ? 'badge-success' : isSubmitted ? 'badge-primary' : status === 'returned' ? 'badge-danger' : 'badge-warning'}">
            ${status.toUpperCase()}
          </span>
          <h4 style="margin:4px 0 2px 0; font-size:16px; color:#0f172a;">Activity ${act.activity_number}: ${sanitizeHTML(act.activity_title)}</h4>
          <span style="font-size:13.5px; color:#64748b;">${sanitizeHTML(act.description || '')}</span>
        </div>
      </div>

      <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:10px 14px; border-radius:4px; margin-bottom:14px; font-size:14px; color:#1e40af; line-height:1.5;">
        <strong><i class="fa-solid fa-circle-info mr-1"></i> DepEd Activity Guide:</strong>
        <p style="margin:4px 0 0 0;">${sanitizeHTML(act.instructions || act.description || '')}</p>
      </div>

      ${rec.teacher_remarks ? `
        <div style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:6px; padding:10px 14px; margin-bottom:14px;">
          <div style="font-size:13.5px; font-weight:700; color:#991b1b;"><i class="fa-solid fa-comment-dots mr-1"></i> Teacher Remarks:</div>
          <p style="margin:4px 0 0 0; font-size:14.5px; color:#b91c1c;">${sanitizeHTML(rec.teacher_remarks)}</p>
          ${rec.reviewed_at ? `<span style="font-size:13px; color:#7f1d1d; display:block; margin-top:4px;">Reviewed on: ${sanitizeHTML(formatDate(rec.reviewed_at))}</span>` : ''}
        </div>
      ` : ''}

      <form id="studentActivityModalForm" onsubmit="event.preventDefault();">
        ${customFieldsHTML}

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:20px; border-top:1px solid #e2e8f0; padding-top:14px; flex-wrap:wrap; gap:10px;">
          <div>
            <button type="button" class="btn btn-outline btn-small" onclick="window.printSingleActivity(${act.activity_number})">
              <i class="fa-solid fa-print mr-1"></i> Print Activity
            </button>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
            ${!isApproved ? `
              <button type="button" class="btn btn-outline" onclick="window.saveStudentActivity(${act.activity_number}, 'draft')">
                <i class="fa-solid fa-floppy-disk mr-1"></i> Save Draft
              </button>
              <button type="button" class="btn btn-primary" onclick="window.saveStudentActivity(${act.activity_number}, 'submitted')">
                <i class="fa-solid fa-paper-plane mr-1"></i> Submit to Teacher
              </button>
            ` : `
              <span class="badge badge-success" style="padding:8px 12px; font-size:14px;">
                <i class="fa-solid fa-check mr-1"></i> Approved by Teacher Coordinator
              </span>
            `}
          </div>
        </div>
      </form>
    </div>
  `;

  openModal(`DepEd Activity ${act.activity_number}`, modalBody);
};

window.saveStudentActivity = async function(activityNumber, submitStatus = 'draft') {
  if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
    if (typeof showToast === 'function') showToast('Access Restricted: All pre-immersion documents must be approved before saving portfolio activities.', 'warning');
    return;
  }
  const user = (typeof getUser === 'function' ? getUser() : null) || window.currentUser;
  const comp = String(user?.companyAssignment || user?.company || user?.config?.sections?.Profile?.company || user?.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  const isUndeployed = !comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase());
  if (isUndeployed) {
    if (typeof showToast === 'function') showToast('Access Restricted: You must be assigned and deployed to an accredited partner company before saving portfolio activities.', 'warning');
    return;
  }
  const activities = window.__studentPortfolioActivities || [];
  const act = activities.find(a => Number(a.activity_number) === Number(activityNumber));
  const title = act?.activity_title || `Activity ${activityNumber}`;

  let contentObj = {};
  let mediaUrls = [];

  const narrative = document.getElementById('actFieldNarrative')?.value || '';
  contentObj.narrative = narrative;

  if (document.getElementById('actFieldDos')) {
    contentObj.dos = document.getElementById('actFieldDos').value.trim();
    contentObj.donts = document.getElementById('actFieldDonts').value.trim();
  }

  if (document.getElementById('actFieldJournalDate')) {
    contentObj.journalDate = document.getElementById('actFieldJournalDate').value;
    contentObj.hoursRendered = document.getElementById('actFieldHours').value;
    contentObj.tasks = document.getElementById('actFieldTasks')?.value.trim() || '';
    contentObj.challenges = document.getElementById('actFieldChallenges')?.value.trim() || '';
    contentObj.learnings = document.getElementById('actFieldLearnings')?.value.trim() || '';
  }

  if (document.getElementById('actFieldParentName')) {
    contentObj.parentName = document.getElementById('actFieldParentName').value.trim();
    contentObj.parentContact = document.getElementById('actFieldParentContact').value.trim();
    contentObj.parentAddress = document.getElementById('actFieldParentAddress').value.trim();
    contentObj.medical = document.getElementById('actFieldMedical').value.trim();
  }

  if (document.getElementById('actFieldPhotoSchool')) {
    contentObj.photoSchool = document.getElementById('actFieldPhotoSchool').value.trim();
    contentObj.photoWork = document.getElementById('actFieldPhotoWork').value.trim();
    if (contentObj.photoSchool) mediaUrls.push(contentObj.photoSchool);
    if (contentObj.photoWork) mediaUrls.push(contentObj.photoWork);
  }

  if (document.getElementById('actFieldAttachments')) {
    const rawAtts = document.getElementById('actFieldAttachments').value.trim();
    if (rawAtts) {
      rawAtts.split(',').map(s => s.trim()).filter(Boolean).forEach(u => mediaUrls.push(u));
    }
  }

  const payload = {
    activity_number: activityNumber,
    activity_title: title,
    student_id: user?.id || null,
    student_name: user?.displayName || user?.fullName || 'Student Intern',
    username: user?.username || 'student',
    content: JSON.stringify(contentObj),
    media_urls: mediaUrls,
    status: submitStatus
  };

  try {
    const res = await fetch('api/portfolio-activities.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json && json.success) {
      showToast(submitStatus === 'submitted' ? `Activity ${activityNumber} submitted to teacher!` : `Activity ${activityNumber} draft saved.`, 'success');
      closeModal();
      await window.loadStudentPortfolioActivities(true);
      renderWorkspace();
    } else {
      showToast(json?.error || 'Failed to save activity.', 'error');
    }
  } catch (e) {
    console.error('Failed to post activity:', e);
    showToast('Failed to save activity to server.', 'error');
  }
};

window.printSingleActivity = function(activityNumber) {
  const activities = window.__studentPortfolioActivities || [];
  const act = activities.find(a => Number(a.activity_number) === Number(activityNumber));
  if (!act) return;

  const rec = act.db_record || {};
  let content = rec.content || '';
  try {
    if (content.startsWith('{')) {
      const obj = JSON.parse(content);
      content = Object.entries(obj).map(([k, v]) => `<strong>${k}:</strong> ${v}`).join('<br>');
    }
  } catch(e) {}

  const pWin = window.open('', '_blank');
  if (!pWin) return;
  pWin.document.write(`
    <html>
      <head>
        <title>Activity ${act.activity_number}: ${sanitizeHTML(act.activity_title)}</title>
        <style>body { font-family: Arial; padding: 24px; color: #1e293b; line-height: 1.6; }</style>
      </head>
      <body>
        <div style="text-align:center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 20px;">
          <h3>TAGOLOAN SENIOR HIGH SCHOOL</h3>
          <h4>Work Immersion Portfolio — Activity ${act.activity_number}</h4>
          <p><strong>${sanitizeHTML(act.activity_title)}</strong></p>
        </div>
        <div style="margin-bottom: 20px;">
          <p><strong>Instructions / Competency:</strong> ${sanitizeHTML(act.instructions || act.description || '')}</p>
        </div>
        <div style="border: 1px solid #cbd5e1; padding: 16px; border-radius: 8px;">
          <p><strong>Student Output / Content:</strong></p>
          <div>${content || 'No output recorded.'}</div>
        </div>
        ${rec.teacher_remarks ? `
          <div style="margin-top: 16px; border: 1px solid #ef4444; padding: 12px; border-radius: 6px;">
            <strong>Teacher Remarks:</strong> ${sanitizeHTML(rec.teacher_remarks)}
          </div>
        ` : ''}
      </body>
    </html>
  `);
  pWin.document.close();
  pWin.print();
};

window.openStudentDtrModal = function(dateStr) {
  const targetDate = dateStr || new Date().toISOString().split('T')[0];
  const records = studentState.attendanceRecords || [];
  const existing = records.find(r => r.date === targetDate) || {};

  const modalBody = `
    <form id="studentDtrDayForm" onsubmit="window.saveStudentDtrEntry(event)" style="max-width:500px; padding:6px;">
      <div style="background:#eff6ff; padding:12px; border-radius:8px; margin-bottom:14px; font-size:14px; color:#1e40af;">
        <i class="fa-solid fa-clock mr-1"></i> Log or verify your AM and PM shift intervals for Appendix A DTR.
      </div>
      <div style="margin-bottom:12px;">
        <label style="font-weight:600; font-size:14px;">Shift Date</label>
        <input type="date" id="dtrModalDate" class="form-input" value="${targetDate}" required />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
        <div>
          <label style="font-weight:600; font-size:13.5px;">AM Arrival (Time In)</label>
          <input type="time" id="dtrModalAmIn" class="form-input" value="${existing.amTimeIn || existing.timeIn || '08:00'}" />
        </div>
        <div>
          <label style="font-weight:600; font-size:13.5px;">AM Departure (Time Out)</label>
          <input type="time" id="dtrModalAmOut" class="form-input" value="${existing.amTimeOut || '12:00'}" />
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
        <div>
          <label style="font-weight:600; font-size:13.5px;">PM Arrival (Time In)</label>
          <input type="time" id="dtrModalPmIn" class="form-input" value="${existing.pmTimeIn || '13:00'}" />
        </div>
        <div>
          <label style="font-weight:600; font-size:13.5px;">PM Departure (Time Out)</label>
          <input type="time" id="dtrModalPmOut" class="form-input" value="${existing.pmTimeOut || existing.timeOut || '17:00'}" />
        </div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary"><i class="fa-solid fa-save mr-1"></i> Save DTR Day</button>
      </div>
    </form>
  `;
  openModal('Log Appendix A DTR Entry', modalBody);
};

window.saveStudentDtrEntry = async function(event) {
  if (event) event.preventDefault();
  const date = document.getElementById('dtrModalDate')?.value;
  const amIn = document.getElementById('dtrModalAmIn')?.value || null;
  const amOut = document.getElementById('dtrModalAmOut')?.value || null;
  const pmIn = document.getElementById('dtrModalPmIn')?.value || null;
  const pmOut = document.getElementById('dtrModalPmOut')?.value || null;

  if (!date) {
    showToast('Please select a date.', 'warning');
    return;
  }

  const user = getUser();
  try {
    const res = await fetch('api/dtr.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'log_dtr_entry',
        username: user?.username || 'student',
        studentName: user?.displayName || user?.fullName || 'Student Intern',
        date,
        amTimeIn: amIn,
        amTimeOut: amOut,
        pmTimeIn: pmIn,
        pmTimeOut: pmOut
      })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast('DTR entry logged successfully!', 'success');
      closeModal();
      if (typeof window.syncStudentState === 'function') {
        await window.syncStudentState();
      }
      renderWorkspace();
    } else {
      showToast(json?.error || 'Failed to record DTR entry.', 'error');
    }
  } catch (err) {
    console.error('Error logging DTR:', err);
    showToast('Error saving DTR to server.', 'error');
  }
};

window.downloadOfficialPortfolioPdf = async function(triggerBtn = null) {
  if (window.__portfolioPdfGenerating) {
    showToast('Official DepEd Portfolio PDF is currently being compiled. Please wait...', 'info');
    return;
  }

  const user = (typeof getUser === 'function' ? getUser() : null) || window.currentUser;
  if (!user) {
    showToast('Please sign in to download your official DepEd Portfolio PDF.', 'warning');
    return;
  }
  const username = user?.username || 'student';
  const role = String(user?.role || '').toLowerCase();

  if (role === 'student') {
    if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
      showToast('Access Restricted: All mandatory pre-immersion documents must be approved before downloading the digital portfolio.', 'warning');
      return;
    }
    const comp = String(user?.companyAssignment || user?.company || user?.config?.sections?.Profile?.company || user?.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
    const isUndeployed = !comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase());
    if (isUndeployed) {
      showToast('Access Restricted: You must be assigned and deployed to an accredited partner company before downloading the digital portfolio.', 'warning');
      return;
    }
  }

  const btn = triggerBtn instanceof HTMLElement ? triggerBtn : document.getElementById('btnDownloadOfficialPortfolioPdf');
  const origBtnHtml = btn ? btn.innerHTML : null;

  window.__portfolioPdfGenerating = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking Immersion Records...';
  }

  try {
    const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(username)}&_t=${Date.now()}`, {
      credentials: 'include'
    });
    const json = await res.json();
    if (!json || !json.success || !json.data) {
      throw new Error(json?.error || 'Unable to load student portfolio records from the server.');
    }

    const portfolioData = json.data;
    window.__studentPortfolioData = portfolioData;

    if (role === 'student') {
      const missingReqs = getStudentPortfolioExportLockMissing(portfolioData, user);
      if (missingReqs.length > 0) {
        showToast(`Official DepEd Portfolio PDF is locked until all requirements are completed: ${missingReqs.join(', ')}.`, 'warning');
        return;
      }
    }

    showToast('Generating Official Tagoloan SHS DepEd Portfolio PDF & embedding uploaded documents...', 'info');

    const result = await buildOfficialDepEdPortfolioPdf(portfolioData, user, (statusMsg) => {
      if (btn) {
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${sanitizeHTML(statusMsg)}`;
      }
    });

    const blob = new Blob([result.bytes], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = result.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try { URL.revokeObjectURL(blobUrl); } catch (e) {}
    }, 30000);

    const docsNote = result.mergedDocsCount > 0
      ? ` with ${result.mergedDocsCount} uploaded document${result.mergedDocsCount === 1 ? '' : 's'} embedded`
      : '';
    showToast(`Official DepEd Portfolio PDF downloaded (${result.pageCount} pages${docsNote})!`, 'success');
  } catch (err) {
    console.error('[Portfolio] Error generating official DepEd PDF:', err);
    showToast(err?.message || 'Failed to generate Official DepEd Portfolio PDF.', 'error');
  } finally {
    window.__portfolioPdfGenerating = false;
    if (btn && origBtnHtml !== null) {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  }
};
window.__downloadOfficialPortfolioPdfAction = window.downloadOfficialPortfolioPdf;

window.downloadDtrPdf = async function() {
  const user = getUser();
  showToast('Generating Appendix A DTR PDF...', 'info');
  try {
    const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(user?.username || 'student')}`);
    const json = await res.json();
    if (json && json.success && json.data) {
      const records = json.data.dtrRecords || studentState.attendanceRecords || [];
      const info = {
        fullName: json.data.profile?.fullName || user?.displayName,
        lrn: json.data.profile?.lrn,
        schoolYear: json.data.profile?.schoolYear,
        company: json.data.assignment?.partnerName,
        teacher: json.data.profile?.teacherName
      };
      generateDtrPdf(records, info);
      showToast('Appendix A DTR PDF downloaded successfully!', 'success');
    } else {
      showToast('Unable to load DTR records for PDF export.', 'error');
    }
  } catch (err) {
    console.error('Error generating DTR PDF:', err);
    showToast('Failed to generate DTR PDF.', 'error');
  }
};

export function initStudentPortfolioActions() {
  currentUser = getUser();
  if (typeof window.loadStudentPortfolioActivities === 'function') {
    window.loadStudentPortfolioActivities();
  }
}

