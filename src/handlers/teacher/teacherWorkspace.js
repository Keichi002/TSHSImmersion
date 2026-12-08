import { openModal, closeModal, sanitizeHTML, showToast, confirmAction, generateComplexPassword, validateComplexPassword, openAppConfirm, openAppPrompt } from '../../utils/security.js?v=20261208_v1';
import { studentProfiles } from '../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../storage/userStorage.js?v=20261205_v11';
import { validateTeacherStudentPayload } from '../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20261205_v9';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements, prepareAnnouncementImageFile } from '../../storage/announcementStorage.js?v=20261208_v14';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../storage/offlineDB.js?v=20260921_v2';
import {
  getTeacherFiles,
  isDummyStudent,
  formatCoordinateLocation,
  formatAttendanceDate,
  formatAttendanceTime,
  getDocumentTypes,
  saveDocumentType,
  getStudentEvaluations,
  saveStudentEvaluation,
  getTransferRequests,
  saveTransferRequest,
  getAttendanceRecords,
  saveAttendanceRecord,
  getTeacherJournals,
  saveTeacherJournal,
  getTeacherAccomplishments,
  saveTeacherAccomplishment,
  getTeacherNotificationPreferences,
  getTeacherReadNotificationIds,
  setTeacherNotificationReadState,
  getTeacherLiveNotifications,
  syncTeacherDataFromDatabase,
  getTeacherAdvisoryStudentNames,
  hasStudentAccount,
  getTeacherAdvisoryStudentsWithAccounts,
  hasStudentCompletedDocs,
  isStudentClearedForImmersion,
  getTeacherAdvisoryClearedInterns,
  getTeacherMonitoringStudentNames,
  isStudentAssignedToOtherMonitor,
  getTeacherStudentRenderedHours
} from './teacherData.js?v=20261208_v18';
import { renderTeacherPortfolioSection, renderTeacherActivityBankSection } from './teacherPortfolio.js?v=20261208_v18';
import { getAllPartners, createPartner, updatePartner, normalizeMoaStatusCode, isPartnerMoaExpired, computeAutoMoaStatus } from '../../storage/partnerStorage.js?v=20261208_v14';
import { getMoaSubmissions, sendMoaSubmission } from '../../storage/moaStorage.js';
import { renderUnifiedProfilePage } from '../../components/profileEditor.js?v=20261209_v1';
import {
  BRIDGE_EVENTS,
  emitBridgeEvent,
  notifyTeacherEvalSubmitted
} from '../../storage/connectivityBridge.js';
import {
  collectCheckedStudents,
  toggleStudentCheckboxGroup,
  updateStudentSelectionUI,
  openTeacherBulkDeleteStudentsModal
} from './actions/teacherStudentBulkDelete.js?v=20261208_v18';
import { showBulkCreateStudentAccountsModal, cacheImportedRosterStudents } from './actions/teacherStudentBulkCreate.js?v=20261208_v18';
import { showBulkDeployStudentsModal } from './actions/teacherStudentBulkDeploy.js?v=20261208_v18';
import {
  collectSchoolYearOptions,
  resolveRecordSchoolYear,
  matchesYearFilter,
  renderYearOptionsHtml
} from '../../utils/yearFilter.js?v=20261207_v24';

if (typeof window !== 'undefined') {
  window.showBulkCreateStudentAccountsModal = showBulkCreateStudentAccountsModal;
  window.showBulkDeployStudentsModal = showBulkDeployStudentsModal;
}


const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

function getTeacherSavedYear(scopeKey, fallback = 'all') {
  if (typeof window === 'undefined') return fallback;
  window.__teacherYearFilters = window.__teacherYearFilters || {};
  return String(window.__teacherYearFilters[scopeKey] || fallback);
}

function setTeacherSavedYear(scopeKey, value) {
  if (typeof window === 'undefined') return;
  window.__teacherYearFilters = window.__teacherYearFilters || {};
  window.__teacherYearFilters[scopeKey] = String(value || 'all').trim() || 'all';
}

function resolveTeacherStudentSy(name, matchedUser = null, prof = null, extraDates = []) {
  const spProf = prof || studentProfiles[name]?.profile || {};
  return resolveRecordSchoolYear(
    matchedUser?.schoolYear,
    matchedUser?.school_year,
    spProf?.schoolYear,
    spProf?.school_year,
    ...(Array.isArray(extraDates) ? extraDates : [extraDates]),
    '2026-2027'
  );
}

function renderTeacherYearSelect({ id, scopeKey, items = [], extractCandidates = null, onChange = '', fallback = 'all', extraStyle = '' }) {
  const saved = getTeacherSavedYear(scopeKey, fallback);
  const years = collectSchoolYearOptions(items, extractCandidates);
  const optionsHtml = renderYearOptionsHtml(years, saved, { allLabel: 'All Years', prefix: 'SY ' });
  return `<select id="${id}" class="form-input" onchange="${onChange}" title="Filter by School Year" style="height:38px; min-width:145px; font-size:14px; font-weight:600; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#334155; cursor:pointer; ${extraStyle}">${optionsHtml}</select>`;
}

function renderSectionShell(title, intro, content) {
  return `
    <div class="teacher-shell">
      ${intro ? `<p class="section-intro">${sanitizeHTML(intro)}</p>` : ''}
      ${content}
    </div>
  `;
}

function renderMetricCard(metric) {
  return `
    <article class="teacher-metric ${sanitizeHTML(metric.tone || 'default')}">
      <div class="teacher-metric-header">
        <span class="teacher-metric-label">${sanitizeHTML(metric.label)}</span>
        <div class="teacher-metric-icon">${faIcon(metric.icon || 'gauge')}</div>
      </div>
      <div class="teacher-metric-body">
        <h4>${sanitizeHTML(metric.value)}</h4>
        <p class="teacher-metric-detail">${sanitizeHTML(metric.detail || '')}</p>
      </div>
    </article>
  `;
}

// -------------------------------------------------------------
// Advisory Student Resolution Helper (Real enrolled students only)
// -------------------------------------------------------------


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

function getTeacherEvaluationLockState(studentName, serverStudentOverride = null) {
  const p = studentProfiles[studentName] || {};
  const prof = p.profile || {};
  const serverEligible = serverStudentOverride?.evaluationEligible !== undefined
    ? Boolean(serverStudentOverride.evaluationEligible)
    : prof.evaluationEligible;
  const serverMissing = Array.isArray(serverStudentOverride?.evaluationMissing)
    ? serverStudentOverride.evaluationMissing
    : (Array.isArray(prof.evaluationMissing) ? prof.evaluationMissing : []);
  const serverChecklist = serverStudentOverride?.evaluationChecklist || prof.evaluationChecklist || null;

  if (serverChecklist || serverEligible !== undefined) {
    const missing = !serverEligible
      ? (serverMissing.length ? serverMissing : ['Student has not completed all immersion requirements'])
      : [];
    return {
      locked: !serverEligible || missing.length > 0,
      missing,
      checklist: serverChecklist
    };
  }

  const missing = [];
  const company = String(prof.company || prof.companyAssignment || '').trim();
  if (!company || ['not assigned', 'unassigned', 'none', 'n/a', 'pending'].includes(company.toLowerCase())) {
    missing.push('Host Company deployment pending');
  }
  if (!isStudentClearedForImmersion(studentName)) {
    missing.push('Pre-Immersion Documents (8/8 approved)');
  }
  const targetLower = String(studentName || '').trim().toLowerCase();
  const hrs = (getAttendanceRecords() || [])
    .filter(r => String(r.studentName || '').trim().toLowerCase() === targetLower && String(r.status || '').trim().toLowerCase() !== 'absent')
    .reduce((sum, r) => sum + (Number(r.hoursRendered ?? r.hours_rendered ?? 0) || 0), 0);
  if (hrs < 80) {
    missing.push(`Immersion Hours (${Math.round(hrs * 10) / 10}/80 hrs)`);
  }
  const jCount = (getTeacherJournals() || [])
    .filter(j => String(j.studentName || '').trim().toLowerCase() === targetLower && !['returned', 'draft'].includes(String(j.status || '').trim().toLowerCase()))
    .length;
  if (jCount < 10) {
    missing.push(`Daily Learning Journals (${jCount}/10 completed)`);
  }
  if (missing.length === 0) {
    missing.push('Portfolio Reflection & clearance verification pending');
  }
  return { locked: true, missing, checklist: null };
}

function renderTeacherLockedEvaluationModalHtml(studentName, lockState) {
  const missing = lockState?.missing?.length ? lockState.missing : ['All immersion requirements must be completed first.'];
  return `
    <div style="padding: 8px 4px; display: flex; flex-direction: column; gap: 14px;">
      <div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;">
        <span style="width: 36px; height: 36px; border-radius: 10px; background: #fef3c7; color: #b45309; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 16px;">
          <i class="fa-solid fa-lock"></i>
        </span>
        <div>
          <strong style="display: block; color: #92400e; font-size: 15px; margin-bottom: 4px;">Evaluation Locked Until Completion</strong>
          <p style="margin: 0; color: #78350f; font-size: 13.5px; line-height: 1.5;">
            <strong>${sanitizeHTML(studentName)}</strong> must finish all required Work Immersion deliverables before the DepEd 40% Teacher Evaluation can be conducted or submitted.
          </p>
        </div>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
        <strong style="display: block; font-size: 13.5px; color: #334155; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.04em;">Remaining Requirements</strong>
        <ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; color: #b91c1c; font-size: 13.5px; font-weight: 600;">
          ${missing.map(item => `<li>${sanitizeHTML(item)}</li>`).join('')}
        </ul>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid #e2e8f0;">
        <button class="btn btn-secondary" type="button" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;
}

function isMonitorUser(u) {
  const role = String(u?.role || '').toLowerCase().trim();
  const sub = String(u?.sub_role || u?.subRole || '').toLowerCase().trim();
  return role === 'monitor' || role === 'teacher_monitor' || role === 'teacher monitor' || sub === 'monitor';
}

export function renderTeacherWorkspace(currentUser, currentSection) {
  const sectionData = currentUser?.config?.sections?.[currentSection] || {};
  window.__teacherActiveUser = currentUser;
  window.__teacherActiveSection = currentSection;

  switch (currentSection) {
    case 'Executive Overview': {
      const allStudentNames = getTeacherAdvisoryStudentNames();
      const totalStudents = allStudentNames.length;
      const unassigned = allStudentNames.filter(name => !studentProfiles[name]?.profile?.company).length;
      const activeInIndustry = totalStudents - unassigned;
      const attendance = getAttendanceRecords();
      const evaluations = getStudentEvaluations();

      const completedHours = allStudentNames.filter(name => {
        const studentHours = getTeacherStudentRenderedHours(name, attendance);
        return studentHours >= 80;
      }).length;

      const pendingDocs = 1;
      const dtrAlerts = attendance.filter(a => a.status === 'Absent' || a.teacherStatus === 'flagged' || (!a.verified && a.teacherStatus === 'pending')).length;
      const pendingEvals = allStudentNames.filter(name => !evaluations[name]).length;
      const portfolioReady = allStudentNames.filter(name => {
        const eval_ = evaluations[name];
        return eval_ && getTeacherStudentRenderedHours(name, attendance) >= 80;
      }).length;

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Assigned Interns', value: totalStudents.toString(), detail: 'Enrolled in advisory', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Not Yet Deployed', value: unassigned.toString(), detail: 'Need company matching', icon: 'location-dot', tone: 'warning' })}
            ${renderMetricCard({ label: 'Active In Industry', value: activeInIndustry.toString(), detail: 'Currently rendering', icon: 'checkmark-circle-outline', tone: 'success' })}
            ${renderMetricCard({ label: 'Completed Hours', value: completedHours.toString(), detail: '80+ hours target', icon: 'clock', tone: 'info' })}
            ${renderMetricCard({ label: 'Pending Docs Queue', value: pendingDocs.toString(), detail: 'Awaiting review', icon: 'document-text-outline', tone: 'warning' })}
            ${renderMetricCard({ label: 'Attendance Alerts', value: String(Math.max(1, dtrAlerts)), detail: 'Review needed', icon: 'triangle-exclamation', tone: 'danger' })}
            ${renderMetricCard({ label: 'Pending Evaluations', value: pendingEvals.toString(), detail: 'Awaiting 10-core grading', icon: 'star', tone: 'info' })}
            ${renderMetricCard({ label: 'Portfolio Readiness', value: `${portfolioReady}/${totalStudents}`, detail: 'Clearance ready', icon: 'school-outline', tone: 'success' })}
          </div>

          <article class="teacher-card col-6">
            <div class="teacher-card-header">
              <h4>Advisory Quick Actions</h4>
            </div>
            <div class="teacher-actions-grid" style="display:flex; flex-wrap:wrap; gap:10px;">
              <button class="btn btn-primary" type="button" onclick="window.showTeacherCreateStudent()">
                <i class="fa-solid fa-user-plus" aria-hidden="true"></i> Add Student to Roster
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateToSection('Document Compliance & Review')">
                <i class="fa-solid fa-file-lines" aria-hidden="true"></i> Review Documents
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateToSection('Monitoring')">
                <i class="fa-solid fa-star" aria-hidden="true"></i> Record Evaluations
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateToSection('DTR & Attendance Monitoring')">
                <i class="fa-solid fa-calendar-check" aria-hidden="true"></i> Monitor Shift Logs
              </button>
            </div>
          </article>

          <article class="teacher-card col-6">
            <div class="teacher-card-header">
              <h4>Immersion Attention Items</h4>
            </div>
            <div class="teacher-attention-list" style="display:flex; flex-direction:column; gap:10px;">
              ${unassigned > 0 ? `
                <div class="teacher-attention-item warning" style="padding:12px; border-left:4px solid #f59e0b; background:#fefce8; border-radius:6px;">
                  <strong>Unassigned Students (${unassigned})</strong>
                  <p style="margin:4px 0 8px 0; font-size:14.5px; color:#713f12;">Students need host industry matching.</p>
                  <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('Student Management')">View Roster</button>
                </div>
              ` : ''}
              <div class="teacher-attention-item danger" style="padding:12px; border-left:4px solid #ef4444; background:#fef2f2; border-radius:6px;">
                <strong>Shift Attendance & Absence Alerts (${Math.max(1, dtrAlerts)})</strong>
                <p style="margin:4px 0 8px 0; font-size:14.5px; color:#991b1b;">Pending attendance verifications and unverified absences require review.</p>
                <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('DTR & Attendance Monitoring')">Review Attendance</button>
              </div>
              ${pendingEvals > 0 ? `
                <div class="teacher-attention-item info" style="padding:12px; border-left:4px solid #3b82f6; background:#eff6ff; border-radius:6px;">
                  <strong>Pending Immersion Evaluations (${pendingEvals})</strong>
                  <p style="margin:4px 0 8px 0; font-size:14.5px; color:#1e40af;">Students require official DepEd 10-competency Teacher grading.</p>
                  <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('Monitoring')">Record Evaluations</button>
                </div>
              ` : ''}
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('Executive Overview', sectionData.intro || '', content);
    }

    case 'Dashboard': {
      const welcome = sectionData.welcome || {};
      const attendance = getAttendanceRecords(currentUser);
      const journals = getTeacherJournals(currentUser);
      const submittedFiles = getTeacherFiles(currentUser) || [];
      const allStudentNames = getTeacherAdvisoryStudentNames(currentUser);
      const totalStudents = allStudentNames.length;

      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
      const activeClockedIn = attendance.filter(a => (a.date && a.date.includes(todayStr) && a.timeIn && !a.timeOut) || (!a.timeOut && a.timeIn)).length;

      const pendingDocs = submittedFiles.filter(f => f.status === 'pending' || !f.status).length;
      const pendingJournals = journals.filter(j => j.status === 'pending' || !j.status).length;
      const totalPendingReviews = pendingDocs + pendingJournals;

      // Identify students needing attention (Absences, Incomplete Documents < 11 approved, or Low Hours < 40h)
      const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
      const attentionStudents = allStudentNames.filter(name => {
        const comp = calcStudentDocsCompliance(name, submittedFiles);
        const approvedCount = comp.approvedDocs;
        const studentShifts = attendance.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase());
        const totalHours = studentShifts.reduce((sum, r) => sum + Number(r.hoursRendered || r.hours || 0), 0);
        const hasAbsence = studentShifts.some(r => r.status === 'Absent' || (!r.verified && r.teacherStatus === 'flagged'));
        return hasAbsence || approvedCount < 8 || totalHours < 40;
      });

      let teacherPhoto = '';
      let teacherTrack = currentUser.track || currentUser.strand || 'ICT';
      let teacherSection = currentUser.sectionAssignment || currentUser.section || currentUser.advisorySection || '';
      try {
        const raw = localStorage.getItem(`capstone_teacher_profile_${currentUser.username}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.photo) teacherPhoto = parsed.photo;
          if (!teacherTrack && parsed.track) teacherTrack = parsed.track;
          if (!teacherSection && parsed.section) teacherSection = parsed.section;
        }
      } catch (e) {}
      if (!teacherSection) teacherSection = 'Sakay';

      const teacherAvatar = teacherPhoto || avatarDataUri(currentUser.displayName || welcome.name || 'Teacher', 120);

      let liveUsers = [];
      try {
        liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {
        liveUsers = [];
      }

      // Build live recent activity feed
      const recentActivities = [];

      // 1. Attendance events (Only for cleared interns)
      attendance.slice(-15).forEach(r => {
        const student = r.studentName || 'Student';
        if (!isStudentClearedForImmersion(student, liveUsers, submittedFiles)) return;
        const dateStr = r.date || 'Recent';
        if (r.timeOut) {
          recentActivities.push({
            type: 'Time-out',
            badgeClass: 'badge-secondary',
            badgeBg: '#f1f5f9',
            badgeColor: '#475569',
            icon: 'fa-arrow-right-from-bracket',
            iconColor: '#64748b',
            iconBg: 'rgba(100, 116, 139, 0.12)',
            student,
            time: r.timeOut ? formatAttendanceTime(r.timeOut) : '',
            date: dateStr,
            detail: `Clocked out shift (${r.hoursRendered || r.hours || 0} hrs rendered) &bull; ${sanitizeHTML(r.companyName || 'Host Industry')}`,
            rawTime: new Date(`${dateStr} ${r.timeOut || '17:00'}`).getTime() || 0
          });
        }
        if (r.timeIn) {
          recentActivities.push({
            type: 'Time-in',
            badgeClass: 'badge-success',
            badgeBg: '#ecfdf5',
            badgeColor: '#059669',
            icon: 'fa-clock',
            iconColor: '#10b981',
            iconBg: 'rgba(16, 185, 129, 0.12)',
            student,
            time: r.timeIn ? formatAttendanceTime(r.timeIn) : '',
            date: dateStr,
            detail: `Clocked in shift with Biometric Face ID &bull; ${sanitizeHTML(r.companyName || 'Host Industry')}`,
            rawTime: new Date(`${dateStr} ${r.timeIn || '08:00'}`).getTime() || 0
          });
        }
      });

      // 2. Journal events (Only for cleared interns)
      journals.slice(-10).forEach(j => {
        const student = j.studentName || 'Student';
        if (!isStudentClearedForImmersion(student, liveUsers, submittedFiles)) return;
        const dateStr = j.date || 'Recent';
        recentActivities.push({
          type: 'Journal Submitted',
          badgeClass: 'badge-info',
          badgeBg: '#eff6ff',
          badgeColor: '#2563eb',
          icon: 'fa-book-open',
          iconColor: '#3b82f6',
          iconBg: 'rgba(59, 130, 246, 0.12)',
          student,
          time: '',
          date: dateStr,
          detail: `Daily Journal submitted: "${sanitizeHTML((j.tasksCompleted || j.reflection || 'Daily Shift Entry').slice(0, 60))}..."`,
          rawTime: new Date(dateStr).getTime() || 0
        });
      });

      // 3. Document events
      submittedFiles.slice(-10).forEach(f => {
        const student = f.studentName || f.student_name || 'Student';
        const docName = f.documentName || f.document_name || 'Document';
        const verStr = f.version ? `v${f.version}` : 'v1';
        const uploadDate = f.uploadedAt || f.uploaded_at || todayStr;
        recentActivities.push({
          type: 'Document Uploaded',
          badgeClass: 'badge-warning',
          badgeBg: '#fffbeb',
          badgeColor: '#d97706',
          icon: 'fa-file-arrow-up',
          iconColor: '#f59e0b',
          iconBg: 'rgba(245, 158, 11, 0.12)',
          student,
          time: '',
          date: new Date(uploadDate).toLocaleDateString(),
          detail: `Uploaded <strong>${sanitizeHTML(docName)}</strong> (${verStr}) &bull; Status: ${sanitizeHTML(f.status || 'pending')}`,
          rawTime: new Date(uploadDate).getTime() || 0
        });
      });

      recentActivities.sort((a, b) => b.rawTime - a.rawTime);
      const displayActivities = recentActivities.slice(0, 15);

      const content = `
        <section class="teacher-grid teacher-dashboard-grid" style="gap: 16px;">
          <!-- 1. Hero Welcome Card -->
          <article class="teacher-card full-width teacher-welcome-card" style="padding: 0; overflow: hidden; border-radius: 14px; grid-column: span 12;">
            <div class="teacher-welcome-inner" style="padding: 26px 30px; position: relative;">
              <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 20px;">
                <div style="display: flex; align-items: center; gap: 20px;">
                  <div class="teacher-avatar-ring" style="width: 72px; height: 72px; border-radius: 50%; padding: 3px; flex-shrink: 0; display:flex; align-items:center; justify-content:center;">
                    <img src="${sanitizeHTML(teacherAvatar)}" alt="Teacher Avatar" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%; display:block;" />
                  </div>
                  <div>
                    <h3 class="teacher-welcome-title" style="margin: 0 0 4px 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em;">
                      Welcome back, ${sanitizeHTML(currentUser.displayName || welcome.name || 'Coordinator')}!
                    </h3>
                    <p class="teacher-welcome-sub" style="margin: 0; font-size: 15px;">
                      Work Immersion Coordinator &bull; Tagoloan Senior High School &bull; ${sanitizeHTML(teacherSection)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </article>

          <!-- 2. Dashboard Section Title placed below Welcome Back -->
          <div class="teacher-dashboard-subhead" style="display: flex; align-items: center; justify-content: space-between; grid-column: span 12; margin: 4px 0 0 0;">
            <h2 style="font-size: 20px; font-weight: 700; color: #1e293b; margin: 0; letter-spacing: -0.01em;">Dashboard</h2>
            <span class="badge badge-primary" style="text-transform: uppercase; font-size: 13px; font-weight: 700; letter-spacing: 0.05em; padding: 4px 12px; border-radius: 999px;">Teacher / Coordinator</span>
          </div>

          <!-- 3. Four Actionable Summary Cards -->
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Assigned Interns', value: String(totalStudents), detail: 'Enrolled in advisory roster', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Currently Clocked In', value: String(activeClockedIn), detail: activeClockedIn > 0 ? 'Active on-site shifts' : 'No active shifts today', icon: 'clock', tone: activeClockedIn > 0 ? 'success' : 'default' })}
            ${renderMetricCard({ label: 'Pending Reviews', value: String(totalPendingReviews), detail: `${pendingDocs} Docs &bull; ${pendingJournals} Journals`, icon: 'file-signature', tone: totalPendingReviews > 0 ? 'warning' : 'success' })}
            ${renderMetricCard({ label: 'Students Needing Attention', value: String(attentionStudents.length), detail: 'Absences / Missing Docs / Low Hrs', icon: 'triangle-exclamation', tone: attentionStudents.length > 0 ? 'danger' : 'success' })}
          </div>

          <!-- 4. Dual Columns: Recent Activity & Announcements -->
          <!-- Left: Recent Activity with Action Badges -->
          <article class="teacher-card col-6" style="border-radius: 14px; padding: 22px;">
            <div class="teacher-activity-header">
              <h4>Recent Activity</h4>
              <span class="teacher-activity-subtitle">Real-time Immersion Feed</span>
            </div>

            <ul class="teacher-list teacher-activity-list teacher-dashboard-scroll">
              ${displayActivities.length > 0 ? displayActivities.map(act => `
                <li class="teacher-activity-item">
                  <div class="teacher-activity-icon" style="background: ${act.iconBg}; color: ${act.iconColor};">
                    <i class="fa-solid ${act.icon}"></i>
                  </div>
                  <div class="teacher-activity-body">
                    <div class="teacher-activity-top">
                      <div class="teacher-activity-title-wrap">
                        <strong class="teacher-activity-student">${sanitizeHTML(act.student)}</strong>
                        <span class="teacher-activity-badge" style="background: ${act.badgeBg}; color: ${act.badgeColor};">
                          ${sanitizeHTML(act.type)}
                        </span>
                      </div>
                      <span class="teacher-activity-date">${sanitizeHTML(act.date)}${act.time ? ` &bull; ${sanitizeHTML(act.time)}` : ''}</span>
                    </div>
                    <p class="teacher-activity-detail">${act.detail}</p>
                  </div>
                </li>
              `).join('') : `
                <li class="teacher-activity-empty">No recent immersion activity recorded yet.</li>
              `}
            </ul>
          </article>

          <!-- Right: Announcements -->
          <article class="teacher-card col-6" style="border-radius: 14px; padding: 22px;">
            <div class="teacher-activity-header">
              <h4>Announcements</h4>
            </div>

            <div class="teacher-dashboard-scroll" style="display: flex; flex-direction: column; gap: 10px;">
              ${(() => {
                const announcements = getAnnouncementsForRole('teacher');
                if (!announcements.length) {
                  return `
                    <div style="padding: 16px; text-align: center; color: #94a3b8; font-size: 14.5px;">
                      <i class="fa-solid fa-bullhorn" style="font-size: 20px; color: #cbd5e1; margin-bottom: 6px; display: block;"></i>
                      No announcements for teacher coordinators.
                    </div>
                  `;
                }
                return announcements.slice(0, 15).map(item => `
                  <div style="padding: 12px 14px; background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                      <strong style="font-size: 15px; color: #1e293b;">${sanitizeHTML(item.title || 'Announcement')}</strong>
                      <span style="font-size: 13px; color: #182f4c; background: rgba(24, 47, 76, 0.08); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                        ${sanitizeHTML(item.audience || 'Everyone')}
                      </span>
                    </div>
                    <p style="margin: 0; font-size: 13.5px; color: #64748b; line-height: 1.4;">${sanitizeHTML(item.message || item.detail || '')}</p>
                  </div>
                `).join('');
              })()}
            </div>
          </article>
        </section>
      `;
      if (currentUser.config?.sections?.Dashboard) {
        currentUser.config.sections.Dashboard.intro = '';
      }
      return renderSectionShell('Dashboard', '', content);
    }

    case 'Profile': {
      return renderSectionShell(
        'Profile',
        sectionData.intro || 'Manage your personal profile, credentials, and workspace appearance.',
        renderUnifiedProfilePage(currentUser, { includeThemeCard: true })
      );
    }

    case 'Student Management': {
      if (typeof window.closeTeacherStudentActionMenu === 'function') {
        window.closeTeacherStudentActionMenu();
      }
      const allStudentNames = getTeacherAdvisoryStudentNames(currentUser);
      const submittedFiles = getTeacherFiles(currentUser) || [];
      const attendance = getAttendanceRecords(currentUser);
      const journals = getTeacherJournals(currentUser);
      const evaluations = getStudentEvaluations();

      const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

      let liveUsers = [];
      try {
        liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {
        liveUsers = [];
      }

      const students = allStudentNames.map(name => {
        const sNorm = norm(name);
        const data = studentProfiles[name] || {};
        const prof = data.profile || {};
        const matchedUser = liveUsers.find(u =>
          norm(u.fullName || u.full_name) === sNorm ||
          norm(u.username) === sNorm
        );

        // 1. Documents compliance
        const docComp = calcStudentDocsCompliance(name, submittedFiles, matchedUser, prof);
        const approvedDocs = docComp.approvedDocs;
        const totalDocsSubmitted = docComp.totalDocsSubmitted;

        // 2. Hours calculation
        const studentShifts = attendance.filter(r => norm(r.studentName) === sNorm);
        let hours = getTeacherStudentRenderedHours(name, studentShifts, data);
        hours = Math.round(hours * 10) / 10;

        // 3. Journal calculation
        const studentJournals = journals.filter(j => norm(j.studentName) === sNorm);
        const approvedJournals = studentJournals.filter(j => j.status === 'approved').length;
        const pendingJournals = studentJournals.filter(j => j.status === 'pending' || !j.status).length;

        // 4. Evaluation status
        const eval_ = evaluations[name];
        const hasSupervisorScore = !!eval_ && Number(eval_.supervisorScore) > 0;
        const hasTeacherScore = !!eval_ && Number(eval_.teacherScore) > 0;
        const hasBothEvals = hasSupervisorScore && hasTeacherScore;
        const finalGrade = hasBothEvals ? ((Number(eval_.supervisorScore) * 0.6) + (Number(eval_.teacherScore) * 0.4)).toFixed(1) : null;

        // Categorize for Quick Status Filters
        const isIncompleteDocs = approvedDocs < 8;
        const isLowHours = hours < 40;
        const isReadyForEval = hours >= 80 && approvedDocs >= 8 && !hasBothEvals;
        const isCompleted = hours >= 80 && approvedDocs >= 8 && hasBothEvals;

        const rawCompany = String(matchedUser?.companyAssignment || matchedUser?.company || prof.company || '').trim();
        const normCompany = rawCompany.toLowerCase();
        const hasRealCompany = normCompany !== '' && 
                               normCompany !== 'not assigned' && 
                               normCompany !== 'unassigned' && 
                               normCompany !== 'none' && 
                               normCompany !== 'null' && 
                               normCompany !== '—' && 
                               normCompany !== '-';
        const isDeployed = hasRealCompany;
        const company = hasRealCompany ? rawCompany : 'Not assigned';
        const hasAccount = Boolean(
          matchedUser ||
          (data.portalAccount && data.portalAccount.active) ||
          prof.hasAccount ||
          prof.userId
        );

        return {
          name,
          username: matchedUser?.username || data.portalAccount?.username || prof.username || '',
          userId: matchedUser?.id || prof.userId || '',
          profileId: prof.id || data.id || '',
          hasAccount,
          photo: prof.photo || matchedUser?.photo || '',
          lrn: matchedUser?.lrn || prof.lrn || '—',
          track: matchedUser?.track || prof.track || 'TVL-ICT',
          section: matchedUser?.section || prof.section || 'A',
          schoolYear: resolveTeacherStudentSy(name, matchedUser, prof),
          company,
          isDeployed,
          hours,
          approvedDocs,
          totalDocsSubmitted,
          studentDocsCount: totalDocsSubmitted,
          studentJournalsCount: studentJournals.length,
          approvedJournals,
          pendingJournals,
          hasSupervisorScore,
          hasTeacherScore,
          hasBothEvals,
          finalGrade,
          isIncompleteDocs,
          isLowHours,
          isReadyForEval,
          isCompleted
        };
      });

      const totalCount = students.length;
      const incompleteDocsCount = students.filter(s => s.isIncompleteDocs).length;
      const lowHoursCount = students.filter(s => s.isLowHours).length;
      const readyEvalCount = students.filter(s => s.isReadyForEval).length;
      const completedCount = students.filter(s => s.isCompleted).length;
      const noAccountCount = students.filter(s => !s.hasAccount).length;
      const undeployedWithAccountCount = students.filter(s => s.hasAccount && !s.isDeployed).length;

      const content = `
        <section class="teacher-grid" style="gap:16px;">
          <!-- Top Header & Primary Actions -->
          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
              <div>
                <h4 style="margin:0; font-size:17px; font-weight:700; color:#1e293b;">Work Immersion Master Roster</h4>
                <p style="margin:3px 0 0 0; font-size:14px; color:#64748b;">
                  Complete DepEd advisory record of student interns, placement tracking, compliance hours, and evaluation statuses.
                </p>
              </div>
              <div class="teacher-actions-inline" style="display:flex; flex-wrap:wrap; gap:8px;">
                <button class="btn btn-primary" type="button" onclick="window.showTeacherCreateStudent()" style="display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-user-plus" aria-hidden="true"></i> Add Student
                </button>
                <button class="btn btn-primary" type="button" id="btnTeacherBulkCreateAccounts" onclick="window.showBulkCreateStudentAccountsModal()" style="display:inline-flex; align-items:center; gap:6px; background:#10b981; border-color:#10b981; color:#ffffff;">
                  <i class="fa-solid fa-users-gear" aria-hidden="true"></i> Bulk Create Accounts${noAccountCount > 0 ? ` (${noAccountCount})` : ''}
                </button>
                <button class="btn btn-primary" type="button" id="btnTeacherBulkDeploy" onclick="window.showBulkDeployStudentsModal()" style="display:inline-flex; align-items:center; gap:6px; background:#0284c7; border-color:#0284c7; color:#ffffff;">
                  <i class="fa-solid fa-building-circle-arrow-right" aria-hidden="true"></i> Bulk Deploy${undeployedWithAccountCount > 0 ? ` (${undeployedWithAccountCount})` : ''}
                </button>
                <button type="button" class="btn btn-danger" id="btnTeacherMasterDeleteSelected" onclick="window.handleTeacherMasterBulkDeleteClick()" disabled style="display:inline-flex; align-items:center; gap:6px; background:#dc2626; color:#ffffff; border-color:#dc2626; opacity:0.5; cursor:not-allowed;">
                  <i class="fa-solid fa-trash-can" aria-hidden="true"></i> Delete Selected (<span id="btnTeacherMasterDeleteCount">0</span>)
                </button>
                <button class="btn btn-secondary" type="button" onclick="window.showTeacherBulkImport()" style="display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-file-excel" style="color:#10b981;"></i> Upload Excel
                </button>
                <button class="btn btn-secondary" type="button" onclick="window.exportTeacherStudentList()" style="display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-download"></i> Download Template
                </button>
              </div>
            </div>

            <!-- Toolbar: Search Bar & Year Filter -->
              <div style="margin-bottom:16px; background:#f8fafc; padding:14px 16px; border-radius:10px; border:1px solid #e2e8f0; display:flex; align-items:center; gap:10px; flex-wrap:wrap;" class="teacher-toolbar">
              <!-- Search Bar -->
              <div style="position:relative; flex:1; min-width:240px; display:flex; align-items:center;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:14px; color:#94a3b8; font-size:15.5px; pointer-events:none;"></i>
                <input id="teacherMasterRosterSearch" class="form-input" type="text" placeholder="Search learner intern by name, LRN, section, strand, or host company..." style="width:100%; padding-left:38px; padding-right:36px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; height:40px;" oninput="window.filterTeacherMasterRoster()" />
                <button type="button" id="teacherMasterRosterSearchClear" onclick="document.getElementById('teacherMasterRosterSearch').value=''; window.filterTeacherMasterRoster();" style="position:absolute; right:10px; background:transparent; border:none; color:#94a3b8; cursor:pointer; display:none; padding:4px;" title="Clear search">
                  <i class="fa-solid fa-circle-xmark"></i>
                </button>
              </div>
              ${renderTeacherYearSelect({
                id: 'teacherMasterRosterYearFilter',
                scopeKey: 'master_roster',
                items: students,
                extractCandidates: s => [s.schoolYear],
                onChange: 'window.filterTeacherMasterRoster()',
                extraStyle: 'height:40px;'
              })}

            </div>

            <!-- Bulk Selection Bar -->
            <div class="teacher-bulk-bar" id="teacherMasterBulkBar" style="display:none; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:8px 14px; margin-bottom:12px;">
              <div style="display:flex; align-items:center; gap:10px; font-size:14px; font-weight:600; color:#991b1b;">
                <span id="teacherMasterSelectedCounter">0 student(s) selected</span>
                <button type="button" id="btnTeacherMasterClearSelection" onclick="window.clearTeacherMasterStudentSelection()" style="display:none; background:transparent; border:none; color:#2563eb; font-size:13.5px; font-weight:600; cursor:pointer; text-decoration:underline; padding:0;">Clear</button>
              </div>
            </div>

            <!-- Master Roster Table -->
            <div class="teacher-table-wrap" style="border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
              <!-- Quick Status Filter Pills (top-left corner of the table) -->
              <div id="teacherMasterQuickFilters" class="teacher-quick-filters-bar" style="display:flex; align-items:center; justify-content:flex-start; gap:8px; flex-wrap:wrap; width:100%; font-size:14px; padding:10px 14px; background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <span style="color:#64748b; font-weight:600;"><i class="fa-solid fa-filter" style="margin-right:4px;"></i> Quick Filters:</span>
                <button type="button" class="teacher-filter-pill active" id="rosterFilterAll" onclick="window.setTeacherRosterFilter('all')" style="border:1.5px solid #2563eb; background:#eff6ff; color:#1d4ed8; padding:4px 12px; border-radius:20px; font-weight:600; cursor:pointer;">
                  All (${totalCount})
                </button>
                <button type="button" class="teacher-filter-pill" id="rosterFilterNoAccount" onclick="window.setTeacherRosterFilter('no_account')" style="border:1.5px solid #cbd5e1; background:#ffffff; color:#b45309; padding:4px 12px; border-radius:20px; font-weight:500; cursor:pointer;">
                  No Account (${noAccountCount})
                </button>
                <button type="button" class="teacher-filter-pill" id="rosterFilterIncompleteDocs" onclick="window.setTeacherRosterFilter('incomplete_docs')" style="border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; padding:4px 12px; border-radius:20px; font-weight:500; cursor:pointer;">
                  Incomplete Documents (${incompleteDocsCount})
                </button>
                <button type="button" class="teacher-filter-pill" id="rosterFilterLowHours" onclick="window.setTeacherRosterFilter('low_hours')" style="border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; padding:4px 12px; border-radius:20px; font-weight:500; cursor:pointer;">
                  Low Hours (${lowHoursCount})
                </button>
                <button type="button" class="teacher-filter-pill" id="rosterFilterReadyEval" onclick="window.setTeacherRosterFilter('ready_eval')" style="border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; padding:4px 12px; border-radius:20px; font-weight:500; cursor:pointer;">
                  Ready for Evaluation (${readyEvalCount})
                </button>
                <button type="button" class="teacher-filter-pill" id="rosterFilterCompleted" onclick="window.setTeacherRosterFilter('completed')" style="border:1.5px solid #cbd5e1; background:#ffffff; color:#475569; padding:4px 12px; border-radius:20px; font-weight:500; cursor:pointer;">
                  Completed (${completedCount})
                </button>
              </div>
              <div style="overflow-x:auto; width:100%;">
              <table class="teacher-table" id="teacherMasterRosterTable" style="width:100%; font-size:14px;">
                <thead>
                  <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0; text-align:left; font-size:13.5px;">
                    <th style="width:36px; text-align:center; padding:8px 6px;">
                      <input type="checkbox" id="teacherMasterSelectAllStudents" title="Select all visible students" onchange="window.toggleTeacherMasterSelectAllStudents(this)" style="width:15px; height:15px; cursor:pointer;" />
                    </th>
                    <th style="padding:8px 8px;">Student Intern</th>
                    <th style="padding:8px 6px;">Section / Strand</th>
                    <th style="padding:8px 6px;">Host Company</th>
                    <th style="padding:8px 4px; text-align:center;">Account</th>
                    <th style="padding:8px 4px; text-align:center;">Hours</th>
                    <th style="padding:8px 4px; text-align:center;">Documents</th>
                    <th style="padding:8px 4px; text-align:center;">Journals</th>
                    <th style="padding:8px 4px; text-align:center;">Evaluation</th>
                    <th style="padding:8px 6px; text-align:center;">ACTIONS</th>
                  </tr>
                </thead>
                <tbody id="teacherMasterRosterTableBody">
                  ${students.length > 0 ? students.map(student => {
                    const safeName = sanitizeHTML(student.name).replace(/'/g, "\\'");
                    const sNorm = norm(student.name);
                    const hoursPct = Math.min(100, Math.round((student.hours / 80) * 100));
                    const savedMasterYear = getTeacherSavedYear('master_roster');
                    const rowVisibleByYear = matchesYearFilter(savedMasterYear, student.schoolYear);

                    return `
                      <tr class="master-roster-row" id="master_roster_row_${sNorm}"
                        data-display-name="${sanitizeHTML(student.name)}"
                        data-name="${sanitizeHTML(student.name).toLowerCase()}"
                        data-lrn="${sanitizeHTML(student.lrn).toLowerCase()}"
                        data-section="${sanitizeHTML(student.section).toLowerCase()}"
                        data-strand="${sanitizeHTML(student.track).toLowerCase()}"
                        data-company="${sanitizeHTML(student.company).toLowerCase()}"
                        data-year="${sanitizeHTML(student.schoolYear).toLowerCase()}"
                        data-has-account="${student.hasAccount}"
                        data-incomplete-docs="${student.isIncompleteDocs}"
                        data-low-hours="${student.isLowHours}"
                        data-ready-eval="${student.isReadyForEval}"
                        data-completed="${student.isCompleted}"
                        data-has-both-evals="${student.hasBothEvals}"
                        style="border-bottom:1px solid #f1f5f9;${rowVisibleByYear ? '' : ' display:none;'}">
                        
                        <td style="padding:8px 6px; text-align:center;">
                          <input type="checkbox"
                                 class="teacher-master-student-cb"
                                 data-student-name="${sanitizeHTML(student.name)}"
                                 data-lrn="${sanitizeHTML(student.lrn === '— ' || student.lrn === '—' ? '' : student.lrn)}"
                                 data-username="${sanitizeHTML(student.username || '')}"
                                 data-user-id="${sanitizeHTML(String(student.userId || ''))}"
                                 data-profile-id="${sanitizeHTML(String(student.profileId || ''))}"
                                 onchange="window.updateTeacherMasterStudentSelection()"
                                 style="width:15px; height:15px; cursor:pointer;" />
                        </td>

                        <!-- 1. Student -->
                        <td style="padding:8px 8px; font-weight:600; color:#0f172a;">
                          <div style="display:flex; align-items:center; gap:8px;">
                            <div class="teacher-student-avatar-container"
                                 title="Click to inspect profile"
                                 onclick="window.openTeacherStudentDossier('${safeName}')"
                                 style="position:relative; width:36px; height:36px; min-width:36px; border-radius:50%; overflow:hidden; border:2px solid #2563eb; background:#f8fafc; cursor:pointer; flex-shrink:0; box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                              <img src="${sanitizeHTML(student.photo || avatarDataUri(student.name, 36))}"
                                   alt="${sanitizeHTML(student.name)}"
                                   style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block;"
                                   onerror="this.onerror=null;this.src='${avatarDataUri(student.name, 36)}'" />
                            </div>
                            <div>
                              <div class="master-roster-student-name" style="font-size:14px; color:#0f172a; cursor:pointer;" onclick="window.openTeacherStudentDossier('${safeName}')">${sanitizeHTML(student.name)}</div>
                              <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(student.lrn || '—')}</span></div>
                            </div>
                          </div>
                        </td>

                        <!-- 3. Section / Strand -->
                        <td style="padding:8px 6px; color:#475569; font-size:13.5px;">
                          <strong>${sanitizeHTML(student.section)}</strong>
                          <div style="color:#64748b;">${sanitizeHTML(student.track)}</div>
                        </td>

                        <!-- 4. Host Company -->
                        <td style="padding:8px 6px;">
                          ${student.isDeployed 
                            ? `<strong style="color:#1e293b;">${sanitizeHTML(student.company)}</strong>`
                            : '<span class="teacher-badge warning" style="font-weight:600;">Not assigned</span>'}
                        </td>

                        <!-- 4b. Portal Account Status -->
                        <td style="padding:8px 4px; text-align:center;">
                          ${student.hasAccount 
                            ? '<span class="teacher-badge success" style="font-weight:600; display:inline-flex; align-items:center; gap:4px; font-size:13px;"><i class="fa-solid fa-circle-check"></i> Active</span>'
                            : '<span class="teacher-badge warning" style="font-weight:600; display:inline-flex; align-items:center; gap:4px; font-size:13px; background:#fef3c7; color:#b45309;"><i class="fa-solid fa-user-clock"></i> No Account</span>'}
                        </td>

                        <!-- 5. Hours -->
                        <td style="padding:8px 4px; text-align:center;">
                          <div style="font-weight:700; color:${hoursPct >= 100 ? '#10b981' : '#2563eb'}; font-size:14px;">
                            ${student.hours} / 80h
                          </div>
                          <div style="font-size:12.5px; color:#64748b;">${hoursPct}%</div>
                        </td>

                        <!-- 6. Documents Status -->
                        <td id="doc_status_cell_${sNorm}" style="padding:8px 4px; text-align:center;">
                          ${student.approvedDocs >= 8 
                            ? '<span class="teacher-badge success" style="font-weight:700; font-size:13px;"><i class="fa-solid fa-check"></i> 8/8 Approved</span>'
                            : student.totalDocsSubmitted === 0
                            ? '<span class="teacher-badge" style="background:#f1f5f9; color:#94a3b8; font-size:13px;">0/9 Submitted</span>'
                            : `<span class="teacher-badge warning" style="font-weight:700; font-size:13px;">${student.approvedDocs}/8 Approved</span>`}
                        </td>

                        <!-- 7. Journal Status -->
                        <td style="padding:8px 4px; text-align:center;">
                          ${student.approvedJournals > 0
                            ? `<span class="teacher-badge success" style="font-weight:600; font-size:13px;">${student.approvedJournals} Approved</span>`
                            : student.pendingJournals > 0
                            ? `<span class="teacher-badge warning" style="font-weight:600; font-size:13px;">${student.pendingJournals} Pending</span>`
                            : '<span style="color:#94a3b8; font-size:13px;">0 Entries</span>'}
                        </td>

                        <!-- 8. Evaluation Status -->
                        <td style="padding:8px 4px; text-align:center;">
                          ${student.hasBothEvals
                            ? `<span class="teacher-badge success" style="font-weight:700; font-size:13px;">Grade: ${student.finalGrade}%</span>`
                            : student.hasSupervisorScore
                            ? '<span class="teacher-badge info" style="font-weight:600; font-size:12.5px;">Need Teacher (40%)</span>'
                            : student.hasTeacherScore
                            ? '<span class="teacher-badge info" style="font-weight:600; font-size:12.5px;">Need Sup (60%)</span>'
                            : '<span class="teacher-badge" style="background:#f1f5f9; color:#94a3b8; font-size:13px;">Pending</span>'}
                        </td>

                        <!-- 9. Actions Kebab Dropdown -->
                        <td style="padding:8px 6px; text-align:center;">
                          <button type="button"
                                  class="teacher-kebab-btn"
                                  data-student-name="${safeName}"
                                  data-has-account="${student.hasAccount}"
                                  data-is-deployed="${student.isDeployed}"
                                  data-company="${sanitizeHTML(student.company || '')}"
                                  onclick="window.toggleTeacherStudentActionMenu(event, this)"
                                  title="Actions"
                                  aria-label="Actions for ${safeName}"
                                  aria-haspopup="true"
                                  aria-expanded="false">
                            <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('') : `
                    <tr><td colspan="10" style="text-align:center; padding:30px; color:#94a3b8;">
                      <i class="fa-solid fa-users" style="font-size:32px; color:#cbd5e1; margin-bottom:8px; display:block;"></i>
                      No students enrolled in your advisory roster. Click "Add Student" or "Upload Excel" to register interns.
                    </td></tr>
                  `}
                </tbody>
              </table>
              </div>
            </div>
          </article>
        </section>
      `;

      // Define Roster filter and search handlers
      // Student Management Actions Kebab Dropdown Menu Handlers
      window.toggleTeacherStudentActionMenu = function(event, btn) {
        if (event) {
          event.stopPropagation();
          event.preventDefault();
        }
        if (!btn) return;
        if (window.__activeTeacherKebabBtn === btn && window.__teacherKebabMenuIsOpen) {
          window.closeTeacherStudentActionMenu();
          return;
        }
        window.openTeacherStudentActionMenu(btn);
      };

      window.openTeacherStudentActionMenu = function(btn) {
        if (!btn) return;
        window.closeTeacherStudentActionMenu();

        const studentName = btn.getAttribute('data-student-name') || '';
        const hasAccount = btn.getAttribute('data-has-account') === 'true';
        const isDeployedAttr = btn.getAttribute('data-is-deployed') === 'true';
        const companyAttr = String(btn.getAttribute('data-company') || '').trim().toLowerCase();
        const isCompanyAssigned = companyAttr !== '' && 
                                  companyAttr !== 'not assigned' && 
                                  companyAttr !== 'unassigned' && 
                                  companyAttr !== 'none' && 
                                  companyAttr !== 'null' && 
                                  companyAttr !== '—' && 
                                  companyAttr !== '-';
        const reallyDeployed = isDeployedAttr && isCompanyAssigned;

        let menu = document.getElementById('teacherStudentFloatingMenu');
        if (!menu) {
          menu = document.createElement('div');
          menu.id = 'teacherStudentFloatingMenu';
          menu.className = 'teacher-action-floating-menu';
          menu.setAttribute('role', 'menu');
          menu.setAttribute('aria-orientation', 'vertical');
          document.body.appendChild(menu);

          menu.addEventListener('click', function(e) {
            const item = e.target.closest('.teacher-dropdown-item');
            if (!item) return;
            e.stopPropagation();
            e.preventDefault();
            const action = item.getAttribute('data-action');
            const targetName = menu.getAttribute('data-student-name');
            window.closeTeacherStudentActionMenu();
            if (action && targetName) {
              window.handleTeacherStudentMenuAction(action, targetName);
            }
          });
        }

        menu.setAttribute('data-student-name', studentName);

        let menuHtml = `
          <button type="button" class="teacher-dropdown-item" data-action="profile" role="menuitem">
            <i class="fa-regular fa-user teacher-dropdown-icon" aria-hidden="true"></i>
            <span>View Profile</span>
          </button>
          <button type="button" class="teacher-dropdown-item" data-action="docs" role="menuitem">
            <i class="fa-regular fa-file-lines teacher-dropdown-icon" aria-hidden="true"></i>
            <span>View Documents</span>
          </button>
          <button type="button" class="teacher-dropdown-item" data-action="attendance" role="menuitem">
            <i class="fa-regular fa-clock teacher-dropdown-icon" aria-hidden="true"></i>
            <span>View DTR & Attendance</span>
          </button>
          <button type="button" class="teacher-dropdown-item" data-action="evaluation" role="menuitem">
            <i class="fa-solid fa-award teacher-dropdown-icon" aria-hidden="true"></i>
            <span>View Evaluation</span>
          </button>
        `;

        if (!hasAccount) {
          // Initial roster state: only Add Account first, NO deploy
          menuHtml += `
            <button type="button" class="teacher-dropdown-item" data-action="account" role="menuitem">
              <i class="fa-solid fa-user-plus teacher-dropdown-icon" aria-hidden="true"></i>
              <span>Create Account</span>
            </button>
          `;
        } else if (!reallyDeployed) {
          // Once account is created/sent: replaced with Deploy Student
          menuHtml += `
            <button type="button" class="teacher-dropdown-item" data-action="deploy" role="menuitem">
              <i class="fa-solid fa-building teacher-dropdown-icon" aria-hidden="true"></i>
              <span>Deploy Student</span>
            </button>
          `;
        }
        // Once deployed (reallyDeployed === true): both Add Account and Deploy Student disappear from the menu

        menuHtml += `
          <div class="teacher-dropdown-divider" role="separator"></div>
          <button type="button" class="teacher-dropdown-item danger" data-action="delete" role="menuitem">
            <i class="fa-regular fa-trash-can teacher-dropdown-icon" aria-hidden="true"></i>
            <span>Remove from Roster</span>
          </button>
        `;

        menu.innerHTML = menuHtml;

        // Position menu offscreen to measure
        menu.style.display = 'block';
        menu.style.visibility = 'hidden';
        menu.style.left = '0px';
        menu.style.top = '0px';
        menu.style.right = 'auto';
        menu.style.bottom = 'auto';

        const rect = btn.getBoundingClientRect();
        const menuWidth = menu.offsetWidth || 210;
        const menuHeight = menu.offsetHeight || 220;

        let right = window.innerWidth - rect.right;
        let left = 'auto';

        if (rect.right - menuWidth < 10) {
          left = '10px';
          right = 'auto';
        } else if (right < 10) {
          right = '10px';
        }

        let top = rect.bottom + 6;
        if (top + menuHeight > window.innerHeight - 10) {
          const flippedTop = rect.top - menuHeight - 6;
          if (flippedTop >= 10) {
            top = flippedTop;
          }
        }

        menu.style.top = `${Math.round(top)}px`;
        if (right !== 'auto') {
          menu.style.right = `${Math.round(right)}px`;
          menu.style.left = 'auto';
        } else {
          menu.style.left = `${left}`;
          menu.style.right = 'auto';
        }

        menu.style.visibility = 'visible';
        menu.classList.add('open');

        btn.setAttribute('aria-expanded', 'true');
        btn.classList.add('active');
        window.__activeTeacherKebabBtn = btn;
        window.__teacherKebabMenuIsOpen = true;
      };

      window.closeTeacherStudentActionMenu = function() {
        const menu = document.getElementById('teacherStudentFloatingMenu');
        if (menu) {
          menu.classList.remove('open');
          menu.style.display = 'none';
          menu.removeAttribute('data-student-name');
        }
        if (window.__activeTeacherKebabBtn) {
          window.__activeTeacherKebabBtn.setAttribute('aria-expanded', 'false');
          window.__activeTeacherKebabBtn.classList.remove('active');
          window.__activeTeacherKebabBtn = null;
        }
        window.__teacherKebabMenuIsOpen = false;
      };

      window.handleTeacherStudentMenuAction = function(action, studentName) {
        window.closeTeacherStudentActionMenu();
        if (!studentName) return;

        switch (action) {
          case 'profile':
            if (typeof window.openTeacherStudentDossier === 'function') {
              window.openTeacherStudentDossier(studentName);
            }
            break;
          case 'docs':
            if (typeof window.openTeacherStudentDocs === 'function') {
              window.openTeacherStudentDocs(studentName);
            }
            break;
          case 'attendance':
            if (typeof window.openStudentAttendanceModal === 'function') {
              window.openStudentAttendanceModal(studentName);
            }
            break;
          case 'evaluation':
            if (typeof window.openTeacherEvaluationModal === 'function') {
              window.openTeacherEvaluationModal(studentName);
            }
            break;
          case 'deploy':
            if (typeof window.openTeacherAssignCompanyModal === 'function') {
              window.openTeacherAssignCompanyModal(studentName);
            }
            break;
          case 'account':
            if (typeof window.createStudentAccount === 'function') {
              window.createStudentAccount(studentName);
            }
            break;
          case 'delete':
            if (typeof window.confirmDeleteStudentAccount === 'function') {
              window.confirmDeleteStudentAccount(studentName);
            }
            break;
        }
      };

      if (!window.__teacherKebabGlobalListenersAttached) {
        window.__teacherKebabGlobalListenersAttached = true;

        document.addEventListener('click', function(e) {
          if (!window.__teacherKebabMenuIsOpen) return;
          const menu = document.getElementById('teacherStudentFloatingMenu');
          if (menu && menu.contains(e.target)) return;
          if (window.__activeTeacherKebabBtn && window.__activeTeacherKebabBtn.contains(e.target)) return;
          window.closeTeacherStudentActionMenu();
        });

        document.addEventListener('keydown', function(e) {
          if ((e.key === 'Escape' || e.key === 'Esc') && window.__teacherKebabMenuIsOpen) {
            window.closeTeacherStudentActionMenu();
          }
        });

        window.addEventListener('scroll', function() {
          if (window.__teacherKebabMenuIsOpen) {
            window.closeTeacherStudentActionMenu();
          }
        }, true);

        window.addEventListener('resize', function() {
          if (window.__teacherKebabMenuIsOpen) {
            window.closeTeacherStudentActionMenu();
          }
        });
      }

      window.__activeRosterFilter = window.__activeRosterFilter || 'all';
      window.setTeacherRosterFilter = function(filterKey) {
        window.__activeRosterFilter = filterKey;
        const pills = ['all', 'no_account', 'incomplete_docs', 'low_hours', 'ready_eval', 'completed'];
        const idMap = {
          'all': 'rosterFilterAll',
          'no_account': 'rosterFilterNoAccount',
          'incomplete_docs': 'rosterFilterIncompleteDocs',
          'low_hours': 'rosterFilterLowHours',
          'ready_eval': 'rosterFilterReadyEval',
          'completed': 'rosterFilterCompleted'
        };
        pills.forEach(k => {
          const btn = document.getElementById(idMap[k]);
          if (!btn) return;
          if (k === filterKey) {
            btn.style.borderColor = '#2563eb';
            btn.style.background = '#eff6ff';
            btn.style.color = '#1d4ed8';
            btn.style.fontWeight = '700';
          } else {
            btn.style.borderColor = '#cbd5e1';
            btn.style.background = '#ffffff';
            btn.style.color = '#475569';
            btn.style.fontWeight = '500';
          }
        });
        window.filterTeacherMasterRoster();
      };

      window.filterTeacherMasterRoster = function() {
        if (typeof window.closeTeacherStudentActionMenu === 'function') {
          window.closeTeacherStudentActionMenu();
        }
        const query = (document.getElementById('teacherMasterRosterSearch')?.value || '').toLowerCase().trim();
        const clearBtn = document.getElementById('teacherMasterRosterSearchClear');
        if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

        const yearEl = document.getElementById('teacherMasterRosterYearFilter');
        const yearFilter = (yearEl?.value || getTeacherSavedYear('master_roster')).toLowerCase().trim();
        if (yearEl) setTeacherSavedYear('master_roster', yearEl.value);

        const filterKey = window.__activeRosterFilter || 'all';
        const rows = document.querySelectorAll('.master-roster-row');
        rows.forEach(row => {
          const name = row.getAttribute('data-name') || '';
          const lrn = row.getAttribute('data-lrn') || '';
          const section = row.getAttribute('data-section') || '';
          const strand = row.getAttribute('data-strand') || '';
          const comp = row.getAttribute('data-company') || '';
          const rowYear = row.getAttribute('data-year') || '';

          const matchesQuery = !query || name.includes(query) || lrn.includes(query) || section.includes(query) || strand.includes(query) || comp.includes(query);
          const matchesYear = matchesYearFilter(yearFilter, rowYear);

          let matchesFilter = true;
          if (filterKey === 'no_account') matchesFilter = row.getAttribute('data-has-account') === 'false';
          else if (filterKey === 'incomplete_docs') matchesFilter = row.getAttribute('data-incomplete-docs') === 'true';
          else if (filterKey === 'low_hours') matchesFilter = row.getAttribute('data-low-hours') === 'true';
          else if (filterKey === 'ready_eval') matchesFilter = row.getAttribute('data-ready-eval') === 'true';
          else if (filterKey === 'completed') matchesFilter = row.getAttribute('data-completed') === 'true';

          const visible = matchesQuery && matchesFilter && matchesYear;
          row.style.display = visible ? '' : 'none';
          if (!visible) {
            const cb = row.querySelector('.teacher-master-student-cb');
            if (cb) cb.checked = false;
          }
        });
        if (typeof window.updateTeacherMasterStudentSelection === 'function') {
          window.updateTeacherMasterStudentSelection();
        }
      };

      window.filterTeacherDocCompliance = function() {
        const query = (document.getElementById('teacherDocSearch')?.value || '').toLowerCase().trim();
        const yearEl = document.getElementById('teacherDocYearFilter');
        const yearVal = (yearEl?.value || getTeacherSavedYear('doc_compliance')).toLowerCase().trim();
        if (yearEl) setTeacherSavedYear('doc_compliance', yearEl.value);
        const statusVal = (document.getElementById('teacherDocStatusFilter')?.value || 'all').toLowerCase().trim();

        const rows = document.querySelectorAll('#teacherDocComplianceTableBody tr.teacher-doc-row');
        rows.forEach(row => {
          const rSearch = (row.getAttribute('data-search') || row.textContent || '').toLowerCase();
          const rYear = (row.getAttribute('data-year') || '').toLowerCase();
          const rStatus = (row.getAttribute('data-status') || '').toLowerCase();
          const ok = (!query || rSearch.includes(query)) && matchesYearFilter(yearVal, rYear) && (statusVal === 'all' || rStatus === statusVal);
          row.style.display = ok ? '' : 'none';
        });
      };

      window.updateTeacherMasterStudentSelection = function() {
        updateStudentSelectionUI({
          tbodySelector: '#teacherMasterRosterTableBody',
          checkboxSelector: '.teacher-master-student-cb',
          masterCheckboxId: 'teacherMasterSelectAllStudents',
          deleteButtonId: 'btnTeacherMasterDeleteSelected',
          counterTextId: 'teacherMasterSelectedCounter',
          buttonCountId: 'btnTeacherMasterDeleteCount',
          clearButtonId: 'btnTeacherMasterClearSelection',
          bulkBarId: 'teacherMasterBulkBar',
          counterFormatter: (n) => `${n} student(s) selected`
        });
      };

      window.toggleTeacherMasterSelectAllStudents = function(masterCb) {
        toggleStudentCheckboxGroup(
          '#teacherMasterRosterTableBody',
          '.teacher-master-student-cb',
          masterCb,
          window.updateTeacherMasterStudentSelection
        );
      };

      window.clearTeacherMasterStudentSelection = function() {
        const masterCb = document.getElementById('teacherMasterSelectAllStudents');
        if (masterCb) masterCb.checked = false;
        toggleStudentCheckboxGroup(
          '#teacherMasterRosterTableBody',
          '.teacher-master-student-cb',
          { checked: false },
          window.updateTeacherMasterStudentSelection
        );
      };

      window.handleTeacherMasterBulkDeleteClick = function() {
        const list = collectCheckedStudents('#teacherMasterRosterTableBody .teacher-master-student-cb:checked');
        if (list.length === 0) {
          showToast('Please select at least one student account to delete.', 'warning');
          return;
        }
        window.confirmDeleteSelectedStudents(list);
      };

      const teacherUser = currentUser?.username || window.__teacherActiveUser?.username || 'teacher1';
      const teacherId = currentUser?.id || window.__teacherActiveUser?.id || 55;

      window.refreshTeacherRosterDocBadges = function(latestFiles) {
        const files = latestFiles || window.__teacherLiveFiles || getTeacherFiles() || [];
        if (!Array.isArray(files) || files.length === 0) return;
        
        const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
        let incompleteCount = 0;
        let readyEvalCount = 0;
        let completedCount = 0;

        const rows = document.querySelectorAll('.master-roster-row');
        rows.forEach(row => {
          const rawName = row.getAttribute('data-display-name') || row.querySelector('.master-roster-student-name')?.textContent?.trim() || '';
          if (!rawName) return;
          const sNorm = norm(rawName);
          const cell = document.getElementById(`doc_status_cell_${sNorm}`);
          const comp = calcStudentDocsCompliance(rawName, files);
          
          if (cell) {
            if (comp.approvedDocs >= 8) {
              cell.innerHTML = '<span class="teacher-badge success" style="font-weight:700;"><i class="fa-solid fa-check"></i> 8/8 Approved</span>';
            } else if (comp.totalDocsSubmitted === 0) {
              cell.innerHTML = '<span class="teacher-badge" style="background:#f1f5f9; color:#94a3b8;">0/9 Submitted</span>';
            } else {
              cell.innerHTML = `<span class="teacher-badge warning" style="font-weight:700;">${comp.approvedDocs}/8 Approved</span>`;
            }
          }

          const isIncomplete = comp.approvedDocs < 8;
          row.setAttribute('data-incomplete-docs', String(isIncomplete));
          if (isIncomplete) incompleteCount++;

          const isLowHours = row.getAttribute('data-low-hours') === 'true';
          const hasBothEvals = row.getAttribute('data-has-both-evals') === 'true';
          const isReady = !isLowHours && !isIncomplete && !hasBothEvals;
          const isComp = !isLowHours && !isIncomplete && hasBothEvals;
          row.setAttribute('data-ready-eval', String(isReady));
          row.setAttribute('data-completed', String(isComp));
          if (isReady) readyEvalCount++;
          if (isComp) completedCount++;
        });

        const incPill = document.getElementById('rosterFilterIncompleteDocs');
        if (incPill) incPill.innerHTML = `Incomplete Documents (${incompleteCount})`;
        const readyPill = document.getElementById('rosterFilterReadyEval');
        if (readyPill) readyPill.innerHTML = `Ready for Evaluation (${readyEvalCount})`;
        const compPill = document.getElementById('rosterFilterCompleted');
        if (compPill) compPill.innerHTML = `Completed (${completedCount})`;
      };

      // Auto-sync files in background to guarantee table freshness even without manual refresh
      setTimeout(() => {
        fetch(`api/files.php?teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(teacherId)}`)
          .then(r => r.json())
          .then(res => {
            if (res.success && Array.isArray(res.data) && res.data.length > 0) {
              window.__teacherLiveFiles = res.data;
              try {
                localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(res.data));
              } catch (e) {}
              if (typeof window.refreshTeacherRosterDocBadges === 'function') {
                window.refreshTeacherRosterDocBadges(res.data);
              }
            }
          }).catch(() => {});
      }, 50);

      return renderSectionShell('Student Management', sectionData.intro || '', content);
    }

    case 'Document Compliance & Review': {
      const teacherUser = currentUser?.username || window.__teacherActiveUser?.username || 'teacher1';
      const teacherId = currentUser?.id || window.__teacherActiveUser?.id || 9;
      const allStudentNames = getTeacherAdvisoryStudentsWithAccounts(currentUser);
      const submittedFiles = getTeacherFiles(currentUser) || [];

      // Auto-sync files in background to guarantee freshness of compliance roster
      setTimeout(() => {
        fetch(`api/files.php?teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(teacherId)}`)
          .then(r => r.json())
          .then(res => {
            if (res.success && Array.isArray(res.data) && res.data.length > 0) {
              const oldLen = Array.isArray(window.__teacherLiveFiles) ? window.__teacherLiveFiles.length : 0;
              window.__teacherLiveFiles = res.data;
              try {
                localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(res.data));
              } catch (e) {}
              if (oldLen !== res.data.length && typeof window.renderWorkspace === 'function') {
                window.renderWorkspace();
              }
            }
          }).catch(() => {});
      }, 50);

      const studentGroups = allStudentNames.map(name => {
        const data = studentProfiles[name] || {};
        const prof = data.profile || {};
        const comp = calcStudentDocsCompliance(name, submittedFiles, data?.portalAccount, prof);
        const totalRequired = 8;
        const totalSubmitted = comp.totalDocsSubmitted;
        const approved = comp.approvedDocs;
        const pending = comp.pendingDocs;
        const returned = comp.returnedDocs;
        const percent = Math.min(100, Math.round((approved / totalRequired) * 100));
        const pendingIds = comp.activeDocs.filter(d => {
          const st = String(d.status || '').toLowerCase();
          return st === 'pending' || st === 'uploaded' || !st;
        }).map(d => d.id).filter(Boolean);
        const deniableIds = comp.activeDocs.filter(d => {
          const st = String(d.status || '').toLowerCase();
          return d.id && st !== 'rejected' && st !== 'returned' && st !== 'revision';
        }).map(d => d.id).filter(Boolean);
        const activeDocs = comp.activeDocs;

        const ev_ = (typeof getStudentEvaluations === 'function' ? getStudentEvaluations() : {})[name] || data.evaluation || {};
        const gpa = ev_.finalGrade || ((ev_.supervisorScore && ev_.teacherScore) ? ((Number(ev_.supervisorScore) * 0.6) + (Number(ev_.teacherScore) * 0.4)).toFixed(1) : null);

        return {
          name,
          photo: prof.photo || '',
          lrn: prof.lrn || '— ',
          track: prof.track || 'TVL-ICT',
          section: prof.section || 'A',
          schoolYear: resolveTeacherStudentSy(name, null, prof, activeDocs.map(d => d.uploadedAt || d.uploaded_at || d.createdAt)),
          company: prof.company || 'Not assigned',
          docs: activeDocs,
          totalSubmitted,
          approved,
          pending,
          returned,
          totalRequired,
          percent,
          pendingIds,
          deniableIds,
          isFullyCompliant: approved >= totalRequired
        };
      });

      const totalStudents = studentGroups.length;
      const fullyCompliant = studentGroups.filter(g => g.isFullyCompliant).length;
      const totalPendingReviews = studentGroups.reduce((acc, g) => acc + g.pending, 0);
      const needingDocs = studentGroups.filter(g => g.approved < 8).length;

      const content = `
        <section class="teacher-grid" style="gap:16px;">
          <!-- Summary Metric Cards -->
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Assigned Interns', value: String(totalStudents), detail: 'Enrolled learners', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Fully Compliant', value: `${fullyCompliant} / ${totalStudents}`, detail: 'All 8 docs approved', icon: 'circle-check', tone: 'success' })}
            ${renderMetricCard({ label: 'Pending Review Queue', value: String(totalPendingReviews), detail: 'Awaiting teacher sign-off', icon: 'clock', tone: totalPendingReviews > 0 ? 'warning' : 'default' })}
            ${renderMetricCard({ label: 'Incomplete Requirements', value: String(needingDocs), detail: 'Need document follow-up', icon: 'triangle-exclamation', tone: needingDocs > 0 ? 'danger' : 'default' })}
          </div>

          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <h4 style="margin:0; font-size:16px; font-weight:700; color:#1e293b;">Mandatory Pre-Immersion Compliance Roster</h4>
                <p style="margin:2px 0 0 0; font-size:14px; color:#64748b;">
                  Track DepEd standard compliance documents per student. Click "View Documents" to inspect versions, provide feedback remarks, and approve or return files.
                </p>
              </div>
            </div>

            <div class="teacher-toolbar" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 14px 0; background:#f8fafc; padding:12px 14px; border-radius:10px; border:1px solid #e2e8f0;">
              <div style="position:relative; flex:1; min-width:220px; display:flex; align-items:center;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:12px; color:#94a3b8; font-size:14.5px; pointer-events:none;"></i>
                <input id="teacherDocSearch" class="form-input" type="text" placeholder="Search learner name, LRN, strand, section, or company..." oninput="window.filterTeacherDocCompliance()" style="width:100%; height:38px; padding-left:34px; padding-right:12px; border-radius:8px; border:1px solid #cbd5e1; font-size:14px; background:#fff;" />
              </div>
              ${renderTeacherYearSelect({
                id: 'teacherDocYearFilter',
                scopeKey: 'doc_compliance',
                items: studentGroups,
                extractCandidates: g => [g.schoolYear],
                onChange: 'window.filterTeacherDocCompliance()'
              })}
              <select id="teacherDocStatusFilter" class="form-input" onchange="window.filterTeacherDocCompliance()" style="height:38px; min-width:155px; font-size:14px; font-weight:600; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#334155;">
                <option value="all">All Statuses</option>
                <option value="compliant">Compliant</option>
                <option value="in_review">In Review</option>
                <option value="incomplete">Incomplete / 0 Submitted</option>
              </select>
            </div>

            <div class="teacher-table-wrap" style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
              <table class="teacher-table" style="width:100%; font-size:13.5px; table-layout:auto;">
                <thead>
                  <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0; text-align:left; font-size:13.5px;">
                    <th style="padding:8px 8px;">Student Learner</th>
                    <th style="padding:8px 6px;">Strand &amp; Section</th>
                    <th style="padding:8px 6px;">Host Company</th>
                    <th style="padding:8px 4px; text-align:center;">Submissions</th>
                    <th style="padding:8px 6px;">Compliance Progress</th>
                    <th style="padding:8px 4px; text-align:center;">Pending</th>
                    <th style="padding:8px 4px; text-align:center;">Returned</th>
                    <th style="padding:8px 6px; text-align:center;">Status</th>
                    <th style="padding:8px 6px; text-align:center;">Actions</th>
                  </tr>
                </thead>
                <tbody id="teacherDocComplianceTableBody">
                  ${studentGroups.length > 0 ? studentGroups.map(g => {
                    const safeName = sanitizeHTML(g.name).replace(/'/g, "\\'");
                    const docStatusKey = g.isFullyCompliant ? 'compliant' : (g.pending > 0 ? 'in_review' : 'incomplete');
                    const docSearchStr = `${g.name} ${g.lrn} ${g.track} ${g.section} ${g.company}`.toLowerCase();
                    const savedDocYear = getTeacherSavedYear('doc_compliance');
                    const docVisible = matchesYearFilter(savedDocYear, g.schoolYear);
                    return `
                      <tr class="teacher-doc-row" data-year="${sanitizeHTML(g.schoolYear).toLowerCase()}" data-status="${docStatusKey}" data-search="${sanitizeHTML(docSearchStr)}" style="border-bottom:1px solid #f1f5f9;${docVisible ? '' : ' display:none;'}">
                        <td style="padding:8px 8px; font-weight:600; color:#0f172a;">
                          <div style="display:flex; align-items:center; gap:8px;">
                            <div class="teacher-student-avatar-container"
                                 title="Click to view profile"
                                 onclick="window.openTeacherStudentDossier('${safeName}')"
                                 style="position:relative; width:36px; height:36px; min-width:36px; border-radius:50%; overflow:hidden; border:2px solid #2563eb; background:#f8fafc; cursor:pointer; flex-shrink:0; box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                              <img src="${sanitizeHTML(g.photo || avatarDataUri(g.name, 36))}"
                                   alt="${sanitizeHTML(g.name)}"
                                   style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block;"
                                   onerror="this.onerror=null;this.src='${avatarDataUri(g.name, 36)}'" />
                            </div>
                            <div>
                              <div style="font-size:14px; color:#0f172a; cursor:pointer;" onclick="window.openTeacherStudentDossier('${safeName}')">${sanitizeHTML(g.name)}</div>
                              <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(g.lrn || '—')}</span></div>
                            </div>
                          </div>
                        </td>
                        <td style="padding:8px 6px; color:#64748b; font-size:13.5px;">
                          <strong>${sanitizeHTML(g.track)}</strong> &bull; <span>${sanitizeHTML(g.section)}</span>
                        </td>
                        <td style="padding:8px 6px; font-size:13.5px;">
                          <strong>${sanitizeHTML(g.company)}</strong>
                        </td>
                        <td style="padding:8px 4px; text-align:center;">
                          <span style="font-weight:700; color:${g.totalSubmitted > 0 ? '#1e293b' : '#94a3b8'};">${g.totalSubmitted} / ${g.totalRequired}</span>
                        </td>
                        <td style="padding:8px 6px;">
                          <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:3px;">
                            <span style="font-weight:600; color:${g.isFullyCompliant ? '#15803d' : '#2563eb'};">${g.approved} / ${g.totalRequired} Approved</span>
                            <span style="font-weight:700; color:#64748b;">${g.percent}%</span>
                          </div>
                          <div style="height:6px; background:#f1f5f9; border-radius:99px; overflow:hidden;">
                            <div style="height:100%; width:${g.percent}%; background:${g.isFullyCompliant ? '#10b981' : '#2563eb'}; border-radius:99px; transition:width 0.3s;"></div>
                          </div>
                        </td>
                        <td style="padding:8px 4px; text-align:center;">
                          ${g.pending > 0 ? `<span class="teacher-badge warning" style="font-weight:700; font-size:13px;">${g.pending}</span>` : '<span style="color:#cbd5e1;">0</span>'}
                        </td>
                        <td style="padding:8px 4px; text-align:center;">
                          ${g.returned > 0 ? `<span class="teacher-badge danger" style="font-weight:700; font-size:13px;">${g.returned}</span>` : '<span style="color:#cbd5e1;">0</span>'}
                        </td>
                        <td style="padding:8px 6px; text-align:center;">
                          ${g.isFullyCompliant ? '<span class="teacher-badge success" style="font-weight:700; font-size:13px;"><i class="fa-solid fa-check"></i> Compliant</span>' :
                            g.totalSubmitted === 0 ? '<span class="teacher-badge" style="background:#f1f5f9; color:#94a3b8; font-size:13px;">0 Submitted</span>' :
                            g.pending > 0 ? '<span class="teacher-badge warning" style="font-weight:700; font-size:13px;">In Review</span>' :
                            '<span class="teacher-badge danger" style="font-weight:700; font-size:13px;">Incomplete</span>'}
                        </td>
                        <td style="padding:8px 6px; text-align:center;">
                          <div style="display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:center;">
                            <button class="btn btn-primary btn-small" type="button"
                              onclick="window.openTeacherStudentDocs('${safeName}')"
                              style="display:inline-flex; align-items:center; gap:5px; font-size:13.5px; padding:4px 10px;">
                              <i class="fa-solid fa-folder-open"></i> View Documents
                            </button>
                            ${g.pending > 0 ? `
                              <button class="btn btn-secondary btn-small" type="button"
                                onclick="window.approveAllStudentDocsInDb(${JSON.stringify(g.pendingIds).replace(/"/g, '&quot;')}, '${safeName}', false)"
                                style="font-size:13px; padding:4px 8px; background:#10b981; border-color:#10b981; color:#fff;"
                                title="Approve all ${g.pending} pending document(s)">
                                <i class="fa-solid fa-check"></i> Approve All
                              </button>
                            ` : ''}
                            ${g.deniableIds && g.deniableIds.length > 0 ? `
                              <button class="btn btn-secondary btn-small" type="button"
                                onclick="window.returnAllStudentDocsInDb(${JSON.stringify(g.deniableIds).replace(/"/g, '&quot;')}, '${safeName}', false)"
                                style="font-size:13px; padding:4px 8px; background:#fef2f2; border-color:#fecaca; color:#ef4444;"
                                title="Deny / Return all ${g.deniableIds.length} submitted document(s)">
                                <i class="fa-solid fa-rotate-left"></i> Deny All
                              </button>
                            ` : ''}
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `
                    <tr><td colspan="8" style="text-align:center; padding:30px; color:#94a3b8;">
                      <i class="fa-solid fa-folder-open" style="font-size:32px; color:#cbd5e1; margin-bottom:8px; display:block;"></i>
                      No assigned students in your advisory roster.
                    </td></tr>
                  `}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('Document Compliance & Review', sectionData.intro || '', content);
    }

    case 'DTR & Attendance Monitoring': {
      let liveUsers = [];
      try {
        liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {
        liveUsers = [];
      }

      const advisoryStudentNames = isMonitorUser(currentUser)
        ? getTeacherMonitoringStudentNames(currentUser)
        : getTeacherAdvisoryStudentsWithAccounts(currentUser);
      const advisoryNameSet = new Set(advisoryStudentNames.map(n => String(n).toLowerCase().trim()));
      const advisoryUsernameSet = new Set();
      advisoryStudentNames.forEach(n => {
        const uName = studentProfiles[n]?.portalAccount?.username || studentProfiles[n]?.profile?.portalUsername || '';
        if (uName) advisoryUsernameSet.add(String(uName).toLowerCase().trim());
      });
      const isAdvisoryStudent = (name, uname = '') => {
        if (isDummyStudent(uname || null, name)) return false;
        if (advisoryNameSet.size === 0 && advisoryUsernameSet.size === 0) return true;
        const nNorm = String(name || '').toLowerCase().trim();
        const uNorm = String(uname || '').toLowerCase().trim();
        return Boolean((nNorm && advisoryNameSet.has(nNorm)) || (uNorm && advisoryUsernameSet.has(uNorm)));
      };

      const attendanceRecords = getAttendanceRecords(currentUser).filter(r => isAdvisoryStudent(r.studentName, r.username));
      const hasValidTimeIn = (r) => {
        const t = String(r?.timeIn || r?.time_in || '').trim();
        return Boolean(t && t !== '00:00:00' && t !== '00:00' && t !== '--' && t !== '—' && t.toLowerCase() !== 'null');
      };
      const isAbsenceRecord = (r) => {
        const st = String(r.status || '').trim().toLowerCase();
        if (st === 'absent' || st === 'unexcused') return true;
        if (st === 'excused' || st === 'make-up duty' || st === 'make-up completed' || Boolean(r.makeUpLocation)) {
          return !hasValidTimeIn(r);
        }
        if (st === 'late' || hasValidTimeIn(r)) return false;
        return false;
      };
      const absenceRecords = attendanceRecords.filter(r => isAbsenceRecord(r) && !isDummyStudent(r.username, r.studentName));
      const shiftLogs = attendanceRecords.filter(r => !isAbsenceRecord(r) && !isDummyStudent(r.username, r.studentName));
      const isVerifiedRecord = (r) => Boolean(
        r.verified ||
        String(r.teacherStatus || '').toLowerCase() === 'verified' ||
        ['approved', 'excused', 'make-up completed'].includes(String(r.status || '').trim().toLowerCase())
      );
      // Late arrivals are NOT absences: they clocked in. They are listed for review only so the
      // teacher can verify the late reason; once verified they count as Present.
      const isLateArrival = (r) => Boolean(r.timeIn) && (String(r.status || '').trim().toLowerCase() === 'late' || Boolean(r.lateReason));
      const extractEarlyLeaveReason = (r) => {
        const direct = String(r?.earlyLeaveReason || r?.early_leave_reason || '').trim();
        if (direct) return direct;
        const m = String(r?.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i);
        return m ? m[1].trim() : '';
      };
      const isEarlyLeaveRecord = (r) => Boolean(r && r.timeIn && (r.earlyLeave || r.early_leave || r.earlyLeaveReason || /\bEarly Leave\b/i.test(String(r.remarks || ''))));
      const reviewRecords = attendanceRecords
        .filter(r => (isAbsenceRecord(r) || isLateArrival(r) || isEarlyLeaveRecord(r)) && !isDummyStudent(r.username, r.studentName))
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

      const uniqueStudentsMap = new Map();
      advisoryStudentNames.forEach(n => {
        const clean = String(n || '').trim();
        if (clean && !isDummyStudent(null, clean)) {
          uniqueStudentsMap.set(clean.toLowerCase(), clean);
        }
      });
      attendanceRecords.forEach(r => {
        const clean = String(r.studentName || '').trim();
        const unameLower = String(r.username || '').toLowerCase().trim();
        const alreadyByUname = unameLower && advisoryStudentNames.some(n =>
          String(studentProfiles[n]?.portalAccount?.username || studentProfiles[n]?.profile?.portalUsername || '').toLowerCase().trim() === unameLower
        );
        if (clean && !alreadyByUname && !uniqueStudentsMap.has(clean.toLowerCase())) {
          uniqueStudentsMap.set(clean.toLowerCase(), clean);
        }
      });
      const uniqueStudents = Array.from(uniqueStudentsMap.values()).sort((a, b) => a.localeCompare(b));

      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

      const renderTodayBadge = (status) => {
        if (status === 'active') {
          return `<span class="teacher-badge warning" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:3px 9px;">
            <span style="width:7px; height:7px; border-radius:50%; background:#f59e0b; display:inline-block; box-shadow:0 0 0 2px rgba(245,158,11,0.3);"></span> Active Shift
          </span>`;
        }
        if (status === 'present_today') {
          return `<span class="teacher-badge success" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:3px 9px;">
            <i class="fa-solid fa-check" style="font-size:12px;"></i> Present Today
          </span>`;
        }
        if (status === 'late_today') {
          return `<span class="teacher-badge warning" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:3px 9px;">
            <i class="fa-solid fa-clock" style="font-size:12px;"></i> Late Today
          </span>`;
        }
        if (status === 'absent_today') {
          return `<span class="teacher-badge danger" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:3px 9px;">
            <i class="fa-solid fa-xmark" style="font-size:12px;"></i> Absent Today
          </span>`;
        }
        return `<span style="font-size:13.5px; color:#64748b; background:#f1f5f9; padding:3px 8px; border-radius:6px; font-weight:500; display:inline-flex; align-items:center; gap:4px;">
          <i class="fa-regular fa-clock" style="font-size:12px; color:#94a3b8;"></i> Off Shift
        </span>`;
      };

      const studentList = uniqueStudents.map(name => {
        const nameLower = name.toLowerCase().trim();
        const stuUsernameLower = String(studentProfiles[name]?.portalAccount?.username || studentProfiles[name]?.profile?.portalUsername || '').toLowerCase().trim();
        const matchesStudentRec = (r) => {
          const rName = String(r.studentName || '').toLowerCase().trim();
          const rUser = String(r.username || '').toLowerCase().trim();
          return rName === nameLower || (stuUsernameLower && rUser && rUser === stuUsernameLower);
        };
        const studentShifts = shiftLogs.filter(matchesStudentRec)
          .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
        const studentAbsences = absenceRecords.filter(matchesStudentRec);

        const data = studentProfiles[name] || {};
        const profile = data.profile || {};
        const matchedUser = liveUsers.find(u =>
          (u.fullName || u.full_name || '').toLowerCase() === name.toLowerCase() ||
          (u.username || '').toLowerCase() === name.toLowerCase().replace(/\s+/g, '.')
        );

        const lrn = matchedUser?.lrn || profile.lrn || '123456789011';
        const track = matchedUser?.track || profile.track || 'TVL-ICT';
        const section = matchedUser?.section || profile.section || 'A';
        const company = studentShifts[0]?.companyName || matchedUser?.companyAssignment || matchedUser?.company || profile.company || 'Not assigned';

        let totalHours = [...studentShifts, ...studentAbsences]
          .filter(r => String(r.status || '').trim().toLowerCase() !== 'absent')
          .reduce((sum, r) => sum + Number(r.hoursRendered ?? r.hours ?? 0), 0);
        if (totalHours === 0) {
          totalHours = getTeacherStudentRenderedHours(name, attendanceRecords, data);
        }

        const isRecVerified = (r) => Boolean(
          r.verified ||
          String(r.teacherStatus || '').toLowerCase() === 'verified' ||
          ['approved', 'excused', 'make-up duty', 'make-up completed'].includes(String(r.status || '').trim().toLowerCase())
        );
        const todayShift = studentShifts.find(r => r.date && r.date.includes(todayStr));
        const isActive = todayShift && !todayShift.timeOut;
        const hasActiveAnywhere = studentShifts.some(r => !r.timeOut);
        const isLateToday = todayShift && (todayShift.status === 'Late' || todayShift.lateReason) && !isRecVerified(todayShift);
        const isAbsentToday = studentAbsences.some(r => r.date && r.date.includes(todayStr) && String(r.status || '').trim().toLowerCase() === 'absent');

        let todayStatus = 'off_shift';
        if (isActive || hasActiveAnywhere) todayStatus = 'active';
        else if (isLateToday) todayStatus = 'late_today';
        else if (todayShift) todayStatus = 'present_today';
        else if (isAbsentToday) todayStatus = 'absent_today';

        const presentCount = studentShifts.filter(r => !isAbsenceRecord(r) && (hasValidTimeIn(r) || String(r.status || '').trim().toLowerCase() === 'present' || isRecVerified(r))).length;
        const lateCount = studentShifts.filter(r => (r.status === 'Late' || r.lateReason) && !isRecVerified(r)).length;
        const earlyLeaveCount = studentShifts.filter(r => isEarlyLeaveRecord(r) && !isRecVerified(r)).length;
        const absentCount = studentAbsences.filter(r => ['absent', 'unexcused'].includes(String(r.status || '').trim().toLowerCase())).length;

        return {
          name,
          photo: studentProfiles[name]?.profile?.photo || '',
          lrn,
          track,
          section,
          schoolYear: resolveTeacherStudentSy(name, matchedUser, profile, studentShifts.map(r => r.schoolYear || r.date)),
          company,
          totalHours: Math.round(totalHours * 10) / 10,
          shiftCount: studentShifts.length,
          todayStatus,
          presentCount,
          lateCount,
          earlyLeaveCount,
          absentCount,
          shifts: studentShifts,
          absences: studentAbsences
        };
      });

      const activeCount = studentList.filter(s => s.todayStatus === 'active' || s.todayStatus === 'present_today' || s.todayStatus === 'late_today').length;
      const presentDisplay = String(activeCount);
      const totalHoursSum = studentList.reduce((acc, s) => acc + s.totalHours, 0);
      const totalFlags = absenceRecords.length + shiftLogs.filter(r => (r.status === 'Late' || r.lateReason || isEarlyLeaveRecord(r)) && !isVerifiedRecord(r)).length;

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Enrolled Interns', value: String(studentList.length), detail: 'Assigned learners', icon: 'users', tone: 'info' })}
            ${renderMetricCard({ label: 'Active Today', value: presentDisplay, detail: 'On-site / rendered shift', icon: 'checkmark-circle-outline', tone: 'success' })}
            ${renderMetricCard({ label: 'Hours Rendered', value: `${Math.round(totalHoursSum)}h`, detail: 'Across all interns', icon: 'clock', tone: 'default' })}
            ${renderMetricCard({ label: 'Absence / Late Flags', value: String(totalFlags), detail: 'Requires monitoring', icon: 'triangle-exclamation', tone: totalFlags > 0 ? 'warning' : 'default' })}
          </div>

          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <h4>Student Shift Attendance & DTR Monitoring</h4>
                <p class="teacher-muted" style="margin:2px 0 0 0; font-size:14.5px;">Organized learner attendance roster — click "View Attendance" to inspect full shift logs, GPS tags, and daily time records per student.</p>
              </div>
              <div class="teacher-actions-inline" style="display:flex; align-items:center; gap:8px;">
                <button class="btn btn-secondary" type="button" onclick="window.runTeacherAbsenceDetection()" style="display:flex; align-items:center; gap:6px; font-weight:600;" title="Check today's shift windows and mark unexcused absences">
                  <i class="fa-solid fa-clock-rotate-left"></i> Run Absence Check
                </button>
                <button class="btn btn-primary" type="button" onclick="window.exportTeacherShiftAttendance()" style="display:flex; align-items:center; gap:6px; font-weight:600;">
                  <i class="fa-solid fa-file-excel"></i> Export Excel
                </button>
              </div>
            </div>

            <!-- Toolbar: Search Bar + Filter Pills -->
            <div class="teacher-toolbar" style="display:flex; flex-direction:column; gap:10px; margin-bottom:16px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
              <div style="display:flex; align-items:center; gap:10px; width:100%; flex-wrap:wrap;">
                <div style="position:relative; flex:1; min-width:240px; display:flex; align-items:center;">
                  <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:14px; color:#94a3b8; font-size:15.5px; pointer-events:none;"></i>
                  <input id="teacherAttendanceSearch" class="form-input" type="text" placeholder="Search by student name, LRN, company, track, or section..." style="width:100%; padding-left:38px; padding-right:36px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; height:40px;" oninput="window.filterTeacherAttendanceTable()" onkeydown="if(event.key==='Enter'){event.preventDefault(); window.filterTeacherAttendanceTable();}" />
                  <button type="button" id="teacherAttendanceSearchClear" onclick="document.getElementById('teacherAttendanceSearch').value=''; window.filterTeacherAttendanceTable();" style="position:absolute; right:10px; background:transparent; border:none; color:#94a3b8; cursor:pointer; display:none; padding:4px;" title="Clear search">
                    <i class="fa-solid fa-circle-xmark"></i>
                  </button>
                </div>
                ${renderTeacherYearSelect({
                  id: 'teacherAttendanceYearFilter',
                  scopeKey: 'attendance',
                  items: studentList,
                  extractCandidates: s => [s.schoolYear],
                  onChange: 'window.filterTeacherAttendanceTable()',
                  extraStyle: 'height:40px;'
                })}
              </div>
              <!-- Quick Filter Pills -->
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:14px;">
                <span style="color:#64748b; font-weight:500;"><i class="fa-solid fa-filter" style="margin-right:4px;"></i> Filter:</span>
                <button type="button" class="teacher-filter-pill active" id="filterPillAll" onclick="window.setTeacherAttendanceFilter('all')" style="border:1px solid #2563eb; background:#eff6ff; color:#1d4ed8; padding:3px 10px; border-radius:20px; font-weight:600; cursor:pointer;">All Students (${studentList.length})</button>
                <button type="button" class="teacher-filter-pill" id="filterPillActive" onclick="window.setTeacherAttendanceFilter('active')" style="border:1px solid #cbd5e1; background:#ffffff; color:#475569; padding:3px 10px; border-radius:20px; font-weight:500; cursor:pointer;">Active / Present Today (${studentList.filter(s => s.todayStatus === 'active' || s.todayStatus === 'present_today' || s.todayStatus === 'late_today').length})</button>
                <button type="button" class="teacher-filter-pill" id="filterPillCompleted" onclick="window.setTeacherAttendanceFilter('completed')" style="border:1px solid #cbd5e1; background:#ffffff; color:#475569; padding:3px 10px; border-radius:20px; font-weight:500; cursor:pointer;">Completed 80h (${studentList.filter(s => s.totalHours >= 80).length})</button>
                <button type="button" class="teacher-filter-pill" id="filterPillFlags" onclick="window.setTeacherAttendanceFilter('flags')" style="border:1px solid #cbd5e1; background:#ffffff; color:#475569; padding:3px 10px; border-radius:20px; font-weight:500; cursor:pointer;">Has Absences / Lates / Early Leaves (${studentList.filter(s => s.absentCount > 0 || s.lateCount > 0 || s.earlyLeaveCount > 0).length})</button>
              </div>
            </div>

            <div class="teacher-table-wrap" style="max-height:520px; overflow-y:auto; overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
              <table class="teacher-table" id="teacherAttendanceTable" style="margin-bottom:0;">
                <thead style="position:sticky; top:0; background:#f8fafc; z-index:2; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
                  <tr>
                    <th style="background:#f8fafc; padding:8px 8px;">Student Learner</th>
                    <th style="background:#f8fafc; padding:8px 8px;">Host Company</th>
                    <th style="background:#f8fafc; padding:8px 8px;">Immersion Hours</th>
                    <th style="background:#f8fafc; padding:8px 8px; text-align:center;">Shifts</th>
                    <th style="background:#f8fafc; padding:8px 8px; text-align:center;">Today's Shift</th>
                    <th style="background:#f8fafc; padding:8px 8px; text-align:center;">Attendance Log</th>
                    <th style="background:#f8fafc; padding:8px 8px; text-align:center;">Action</th>
                  </tr>
                </thead>
                <tbody id="teacherAttendanceTableBody">
                  ${studentList.length > 0 ? studentList.map(s => {
                    const safeName = sanitizeHTML(s.name).replace(/'/g, "\\'");
                    const initials = s.name.split(' ').map(n => n[0]).slice(0, 2).join('');
                    const pct = Math.min(100, Math.round((s.totalHours / 80) * 100));
                    const isCompleted = s.totalHours >= 80;
                    const hasFlags = s.absentCount > 0 || s.lateCount > 0 || s.earlyLeaveCount > 0;
                    const isActive = s.todayStatus === 'active' || s.todayStatus === 'present_today' || s.todayStatus === 'late_today';
                    const savedAttYear = getTeacherSavedYear('attendance');
                    const attVisible = matchesYearFilter(savedAttYear, s.schoolYear);

                    return `
                      <tr class="attendance-row" 
                          data-student-name="${sanitizeHTML(s.name)}" 
                          data-company="${sanitizeHTML(s.company)}" 
                          data-track="${sanitizeHTML(s.track)}" 
                          data-section="${sanitizeHTML(s.section)}" 
                          data-lrn="${sanitizeHTML(s.lrn)}"
                          data-year="${sanitizeHTML(s.schoolYear).toLowerCase()}"
                          data-is-active="${isActive ? '1' : '0'}"
                          data-is-completed="${isCompleted ? '1' : '0'}"
                          data-has-flags="${hasFlags ? '1' : '0'}"
                          ${attVisible ? '' : 'style="display:none;"'}>
                        <td>
                          <div style="display:flex; align-items:center; gap:12px;">
                            <div class="teacher-student-avatar-container"
                                 title="Click to view enlarged profile photo"
                                 onclick="window.previewTeacherStudentPhoto('${safeName}')"
                                 style="position:relative; width:40px; height:40px; min-width:40px; border-radius:50%; overflow:hidden; border:3px solid rgba(37, 99, 235, 0.35); background:transparent; box-shadow:0 3px 10px rgba(0,0,0,0.08); cursor:pointer; transition:transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease; display:flex; align-items:center; justify-content:center; flex-shrink:0;"
                                 onmouseover="this.style.transform='scale(1.06)';this.style.borderColor='#2563eb';"
                                 onmouseout="this.style.transform='scale(1)';this.style.borderColor='rgba(37, 99, 235, 0.35)';">
                              <img src="${sanitizeHTML(s.photo || avatarDataUri(s.name, 88))}"
                                   alt="${sanitizeHTML(s.name)}"
                                   style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block; background:transparent;"
                                   onerror="this.onerror=null;this.src='${avatarDataUri(s.name, 88)}'" />
                              <div style="position:absolute; inset:0; border-radius:50%; background:transparent; transition:background 0.2s ease, opacity 0.2s ease; display:flex; align-items:center; justify-content:center; color:#ffffff; font-size:16px; opacity:0;"
                                   onmouseover="this.style.opacity='1';this.style.background='rgba(15,23,42,0.45)';"
                                   onmouseout="this.style.opacity='0';this.style.background='transparent';">
                                <i class="fa-solid fa-magnifying-glass-plus"></i>
                              </div>
                            </div>
                            <div>
                              <strong style="font-size:15px; color:#1e293b; display:block;">${sanitizeHTML(s.name)}</strong>
                              <span style="font-size:13.5px; color:#64748b;">LRN: ${sanitizeHTML(s.lrn)} &bull; ${sanitizeHTML(s.track)}-${sanitizeHTML(s.section)}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong style="font-size:14.5px; color:#334155;">${sanitizeHTML(s.company)}</strong>
                        </td>
                        <td>
                          <div style="display:flex; flex-direction:column; gap:4px;">
                            <div style="display:flex; justify-content:space-between; font-size:13.5px;">
                              <span style="font-weight:600; color:${isCompleted ? '#16a34a' : '#2563eb'};">${s.totalHours}h</span>
                              <span style="color:#64748b; font-size:13px;">${pct}% of 80h</span>
                            </div>
                            <div style="background:#e2e8f0; border-radius:999px; height:6px; overflow:hidden;">
                              <div style="background:${isCompleted ? '#10b981' : '#3b82f6'}; width:${pct}%; height:100%; border-radius:999px;"></div>
                            </div>
                          </div>
                        </td>
                        <td style="text-align:center;">
                          <span class="teacher-badge info" style="font-size:13px; padding:2px 7px;">${s.shiftCount} shift${s.shiftCount === 1 ? '' : 's'}</span>
                        </td>
                        <td style="text-align:center;">
                          ${renderTodayBadge(s.todayStatus)}
                        </td>
                        <td style="text-align:center;">
                          <div style="display:inline-flex; gap:3px; flex-wrap:wrap; justify-content:center;">
                            <span class="teacher-badge success" style="font-size:12.5px; padding:2px 6px;" title="Present Shifts">${s.presentCount} Present</span>
                            ${s.lateCount > 0 ? `<span class="teacher-badge warning" style="font-size:12.5px; padding:2px 6px;" title="Late Shifts">${s.lateCount} Late</span>` : ''}
                            ${s.earlyLeaveCount > 0 ? `<span class="teacher-badge info" style="font-size:12.5px; padding:2px 6px; background:#fef3c7; color:#b45309;" title="Early Leaves Pending Verification">${s.earlyLeaveCount} Early Leave</span>` : ''}
                            ${s.absentCount > 0 ? `<span class="teacher-badge danger" style="font-size:12.5px; padding:2px 6px;" title="Unexcused Absences">${s.absentCount} Absent</span>` : ''}
                          </div>
                        </td>
                        <td style="text-align:center;">
                          <button class="btn btn-primary btn-small" type="button" onclick="window.openStudentAttendanceModal('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; padding:6px 12px; border-radius:6px; box-shadow:0 1px 2px rgba(37,99,235,0.2);">
                            <i class="fa-solid fa-calendar-check"></i> View Attendance
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('') : '<tr><td colspan="7" class="text-center text-slate-500" style="padding:22px;">No students have logged attendance yet.</td></tr>'}
                </tbody>
              </table>
            </div>
          </article>

          <article class="teacher-card full-width" style="margin-top:16px;">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <h4>Absence, Late, Early Leave &amp; Make-Up Review</h4>
                <p class="teacher-muted" style="margin:2px 0 0 0; font-size:14px;">Absences with make-up duties, late arrivals, and early leaves awaiting your verification.</p>
              </div>
              <span class="teacher-badge ${reviewRecords.some(r => !isVerifiedRecord(r)) ? 'warning' : 'success'}" style="font-size:13.5px;">
                ${reviewRecords.length} Record${reviewRecords.length === 1 ? '' : 's'}
              </span>
            </div>
            <div class="teacher-table-wrap">
              <table class="teacher-table">
                <thead>
                  <tr><th>Date</th><th>Student</th><th>Type</th><th>Reason</th><th>Make-up / Time Out</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody id="teacherAbsenceReviewTbody">
                  ${reviewRecords.length > 0 ? reviewRecords.map(record => {
                    const safeStudent = sanitizeHTML(record.studentName || 'Unknown').replace(/'/g, "\\'");
                    const isVerified = isVerifiedRecord(record);
                    const isLate = isLateArrival(record);
                    const isEarly = isEarlyLeaveRecord(record);
                    const earlyReason = extractEarlyLeaveReason(record);
                    const lateReason = String(record.lateReason || (!isEarly ? (record.reason || '') : '')).trim();
                    const recHours = Number(record.hoursRendered ?? record.hours ?? 0);
                    const recStatusLower = String(record.status || '').trim().toLowerCase();
                    const isMakeUpOrExcused = ['excused', 'make-up duty', 'make-up completed'].includes(recStatusLower);
                    const recYear = resolveTeacherStudentSy(record.studentName, null, null, [record.schoolYear, record.date]);
                    const savedAttYear = getTeacherSavedYear('attendance');
                    const recVisible = matchesYearFilter(savedAttYear, recYear);
                    const typeBadges = [];
                    if (isLate) typeBadges.push('<span class="teacher-badge warning">Late</span>');
                    if (isEarly) typeBadges.push('<span class="teacher-badge info" style="background:#fef3c7;color:#b45309;border:1px solid #fde68a;">Early Leave</span>');
                    if (!isLate && !isEarly) {
                      if (recStatusLower === 'make-up duty' || recStatusLower === 'make-up completed') {
                        typeBadges.push('<span class="teacher-badge info">Make-up Duty</span>');
                      } else if (recStatusLower === 'excused') {
                        typeBadges.push('<span class="teacher-badge success">Excused</span>');
                      } else {
                        typeBadges.push('<span class="teacher-badge danger">Absent</span>');
                      }
                    }
                    const typeBadge = `<div style="display:flex;gap:4px;flex-wrap:wrap;">${typeBadges.join('')}</div>`;

                    const reasonParts = [];
                    if (isLate) reasonParts.push(`Late: ${lateReason || 'Late arrival'}`);
                    if (isEarly) reasonParts.push(`Early Leave: ${earlyReason || 'Left before shift end'}`);
                    const displayReason = reasonParts.length ? reasonParts.join(' | ') : (record.absenceReason || record.reason || 'Medical / Personal');

                    const statusBadge = isVerified
                      ? `<span class="teacher-badge success">${isEarly ? 'Early Leave (Verified)' : (isLate ? 'Present (Verified)' : (isMakeUpOrExcused && recHours > 0 ? `${sanitizeHTML(record.status || 'Verified')} (${recHours}h Credited)` : 'Verified & Credited'))}</span>`
                      : `<span class="teacher-badge warning">${isEarly && isLate ? 'Late & Early Leave – Pending' : (isEarly ? 'Early Leave – Pending' : (isLate ? 'Late – Pending' : (record.status || 'Pending')))}</span>`;
                    const thirdCol = (isLate || isEarly)
                      ? (record.timeOut ? `Out: ${sanitizeHTML(formatAttendanceTime(record.timeOut))}` : '—')
                      : `${sanitizeHTML(record.makeUpLocation || 'School Campus')}${recHours > 0 ? ` <span style="font-weight:700; color:#2563eb;">(${recHours}h)</span>` : ''}`;
                    return `
                      <tr class="absence-review-row" data-year="${sanitizeHTML(recYear).toLowerCase()}" data-student-name="${sanitizeHTML(record.studentName || '').toLowerCase()}" ${recVisible ? '' : 'style="display:none;"'}>
                        <td>${sanitizeHTML(formatAttendanceDate(record.date))}</td>
                        <td>
                          <button type="button" onclick="window.openStudentAttendanceModal('${safeStudent}')" style="background:none; border:none; color:#2563eb; font-weight:600; cursor:pointer; text-decoration:underline; font-size:14.5px; padding:0; text-align:left;">
                            ${sanitizeHTML(record.studentName || 'Unknown')}
                          </button>
                        </td>
                        <td>${typeBadge}</td>
                        <td>${sanitizeHTML(displayReason)}</td>
                        <td>${thirdCol}</td>
                        <td>${statusBadge}</td>
                        <td>
                          ${!isVerified ? `<button class="btn btn-primary btn-small" type="button" onclick="window.verifyMakeUp('${record.id}')">${isEarly ? 'Verify Early Leave' : 'Verify'}</button>` : '<span class="text-xs text-green-600 font-semibold"><i class="fa-solid fa-circle-check"></i> Verified</span>'}
                        </td>
                      </tr>
                    `;
                  }).join('') : `
                    <tr><td colspan="7" class="text-center text-slate-500" style="padding:18px;">No absences, late arrivals, early leaves, or make-up requests to review.</td></tr>
                  `}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('DTR & Attendance Monitoring', sectionData.intro || '', content);
    }

    case 'Daily Learning Journals': {
      const curTeacherId = Number(currentUser?.id || currentUser?.userId || currentUser?.dbId || 0);
      const curTeacherUserLower = String(currentUser?.username || '').toLowerCase().trim();
      const allAdvisoryStudentNames = getTeacherAdvisoryStudentsWithAccounts(currentUser).filter(name => {
        const p = studentProfiles[name]?.profile || {};
        const pTId = Number(p.teacherId || p.teacher_id || 0);
        const pTUser = String(p.teacherUsername || p.teacher_username || '').toLowerCase().trim();
        if (pTUser && curTeacherUserLower && pTUser !== curTeacherUserLower) return false;
        if (pTId > 0 && curTeacherId > 0 && pTId !== curTeacherId && !pTUser) return false;
        return true;
      });
      const advisoryNameSet = new Set(allAdvisoryStudentNames.map(n => String(n).toLowerCase().trim()));
      const advisoryUserSet = new Set();
      allAdvisoryStudentNames.forEach(name => {
        const p = studentProfiles[name]?.profile || {};
        if (p.username) advisoryUserSet.add(String(p.username).toLowerCase().trim());
        const paUser = studentProfiles[name]?.portalAccount?.username;
        if (paUser) advisoryUserSet.add(String(paUser).toLowerCase().trim());
      });
      const journals = getTeacherJournals(currentUser).filter(j => {
        const sName = String(j.studentName || '').toLowerCase().trim();
        const uName = String(j.username || '').toLowerCase().trim();
        if (isDummyStudent(j.username, j.studentName)) return false;
        if (sName && advisoryNameSet.has(sName)) return true;
        if (uName && advisoryUserSet.has(uName)) return true;
        return false;
      });

      const totalJournals = journals.length;
      const pendingJournals = journals.filter(j => j.status !== 'approved').length;
      const approvedJournals = journals.filter(j => j.status === 'approved').length;

      // Group journals by student
      const journalsByStudent = {};
      journals.forEach((j, originalIdx) => {
        const sName = j.studentName || 'Unknown Student';
        if (!journalsByStudent[sName]) {
          journalsByStudent[sName] = [];
        }
        journalsByStudent[sName].push({ ...j, originalIdx });
      });

      const studentsWithJournals = Object.keys(journalsByStudent);
      // Sort: students with pending submissions first, then alphabetically
      studentsWithJournals.sort((a, b) => {
        const aPending = journalsByStudent[a].filter(j => j.status !== 'approved').length;
        const bPending = journalsByStudent[b].filter(j => j.status !== 'approved').length;
        if (aPending !== bPending) return bPending - aPending;
        return a.localeCompare(b);
      });

      // Students who haven't submitted any journals yet
      const studentsWithoutJournals = allAdvisoryStudentNames.filter(name => !journalsByStudent[name]);

      const metrics = [
        { label: 'Total Submitted', value: String(totalJournals), detail: 'Across all advisory students', icon: 'book', tone: 'primary' },
        { label: 'Needs Feedback', value: String(pendingJournals), detail: pendingJournals > 0 ? 'Pending teacher review' : 'All caught up!', icon: 'clock', tone: pendingJournals > 0 ? 'warning' : 'success' },
        { label: 'Validated & Approved', value: String(approvedJournals), detail: 'Officially verified', icon: 'check-circle', tone: 'success' },
        { label: 'Learners Submitting', value: `${studentsWithJournals.length} / ${allAdvisoryStudentNames.length || studentsWithJournals.length}`, detail: 'Advisory roster participation', icon: 'users', tone: 'default' }
      ];

      const content = `
        <div class="teacher-dashboard-metrics">
          ${metrics.map(renderMetricCard).join('')}
        </div>

        <!-- Organization Toolbar -->
        <div class="teacher-journal-toolbar" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 18px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; box-shadow:0 1px 3px rgba(15,23,42,0.04);">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px; flex:1; min-width:280px;">
            <div style="position:relative; flex:1; min-width:220px; max-width:380px;">
              <input type="text" id="teacherJournalSearch" placeholder="Search student, tasks, skills, reflection..." oninput="window.filterTeacherJournals()" style="width:100%; padding:8px 12px 8px 34px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; outline:none; transition:border-color 0.15s;" />
              <span style="position:absolute; left:11px; top:50%; transform:translateY(-50%); color:#94a3b8; pointer-events:none; font-size:14.5px;">${faIcon('search')}</span>
            </div>

            <select id="teacherJournalStudentFilter" onchange="window.filterTeacherJournals()" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; background:#ffffff; color:#334155; cursor:pointer;">
              <option value="all">All Students (${studentsWithJournals.length})</option>
              ${studentsWithJournals.map(s => `<option value="${sanitizeHTML(s)}">${sanitizeHTML(s)} (${journalsByStudent[s].length})</option>`).join('')}
            </select>

            <select id="teacherJournalStatusFilter" onchange="window.filterTeacherJournals()" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; background:#ffffff; color:#334155; cursor:pointer;">
              <option value="all">All Statuses</option>
              <option value="pending">Needs Review (${pendingJournals})</option>
              <option value="approved">Approved (${approvedJournals})</option>
            </select>

            ${renderTeacherYearSelect({
              id: 'teacherJournalYearFilter',
              scopeKey: 'journals',
              items: journals,
              extractCandidates: j => [j.schoolYear, j.date, studentProfiles[j.studentName]?.profile?.schoolYear],
              onChange: 'window.filterTeacherJournals()',
              extraStyle: 'height:36px;'
            })}
          </div>

          <div style="display:flex; align-items:center; gap:8px;">
            <!-- View Mode Switcher -->
            <div style="display:inline-flex; border:1px solid #e2e8f0; border-radius:8px; padding:3px; background:#f8fafc; gap:2px;">
              <button id="btnTeacherJournalViewGrouped" type="button" class="btn btn-small" onclick="window.setTeacherJournalViewMode('grouped')" style="background:#182f4c; color:#ffffff; font-weight:600; border-radius:6px; border:none; padding:5px 12px; font-size:13.5px; display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                ${faIcon('folder')} By Student
              </button>
              <button id="btnTeacherJournalViewTable" type="button" class="btn btn-small" onclick="window.setTeacherJournalViewMode('table')" style="background:transparent; color:#64748b; font-weight:600; border-radius:6px; border:none; padding:5px 12px; font-size:13.5px; display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
                ${faIcon('table')} All Entries
              </button>
            </div>

            <!-- Group expand/collapse buttons -->
            <button type="button" id="btnJournalExpandAll" class="btn btn-secondary btn-small" onclick="window.expandAllStudentJournalGroups()" title="Expand all student sections" style="font-size:13.5px; height:34px; border-radius:6px;">Expand All</button>
            <button type="button" id="btnJournalCollapseAll" class="btn btn-secondary btn-small" onclick="window.collapseAllStudentJournalGroups()" title="Collapse all student sections" style="font-size:13.5px; height:34px; border-radius:6px;">Collapse All</button>
          </div>
        </div>

        <!-- Grouped by Student View -->
        <div id="teacherJournalGroupedContainer">
          ${studentsWithJournals.length === 0 ? `
            <div style="background:#ffffff; border:1px dashed #cbd5e1; border-radius:10px; padding:40px 20px; text-align:center; color:#64748b;">
              <p style="margin:0; font-size:16px; font-weight:500;">No daily learning journals submitted yet.</p>
            </div>
          ` : studentsWithJournals.map(studentName => {
            const studentJournals = journalsByStudent[studentName];
            const prof = studentProfiles[studentName]?.profile
              || Object.values(studentProfiles).find(spEntry => String(spEntry?.profile?.fullName || '').toLowerCase().trim() === String(studentName).toLowerCase().trim())?.profile
              || {};
            const strand = prof.strand || prof.track || 'TVL-ICT';
            const section = prof.section || 'A';
            const company = prof.company || prof.companyAssignment || studentJournals[0]?.companyName || 'Host Company';
            const pendingCount = studentJournals.filter(j => j.status !== 'approved').length;
            const approvedCount = studentJournals.filter(j => j.status === 'approved').length;
            const safeStudentId = encodeURIComponent(studentName).replace(/[^a-zA-Z0-9]/g, '_');
            const avatarSrc = prof.photo || avatarDataUri(studentName, 42);

            return `
              <article class="student-journal-card" data-student="${sanitizeHTML(studentName)}" data-pending="${pendingCount}" data-total="${studentJournals.length}">
                <div class="student-journal-card-header" onclick="window.toggleStudentJournalGroup('${safeStudentId}')">
                  <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:260px;">
                    <img src="${sanitizeHTML(avatarSrc)}" alt="${sanitizeHTML(studentName)}" title="Click to view dossier" onclick="event.stopPropagation(); window.openTeacherStudentDossier('${sanitizeHTML(studentName).replace(/'/g, "\\'")}')" style="width:42px; height:42px; border-radius:50%; object-fit:cover; border:2px solid #2563eb; flex-shrink:0; cursor:pointer;" onerror="this.onerror=null;this.src='${avatarDataUri(studentName, 42)}'" />
                    <div>
                      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">${sanitizeHTML(studentName)}</h4>
                        <span style="font-size:13.5px; color:#64748b; font-weight:500;">${sanitizeHTML(strand)} - ${sanitizeHTML(section)}</span>
                      </div>
                      <div style="font-size:13.5px; color:#64748b; margin-top:2px;">
                        <span>${faIcon('building')} ${sanitizeHTML(company)}</span>
                      </div>
                    </div>
                  </div>

                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span class="teacher-badge info" style="font-size:13px;">${studentJournals.length} ${studentJournals.length === 1 ? 'Entry' : 'Entries'}</span>
                    ${pendingCount > 0 ? `<span class="teacher-badge warning" style="font-size:13px; font-weight:700;">${pendingCount} Needs Review</span>` : ''}
                    ${approvedCount > 0 ? `<span class="teacher-badge success" style="font-size:13px;">${approvedCount} Approved</span>` : ''}

                    ${pendingCount > 0 ? `
                      <button type="button" class="btn btn-primary btn-small" onclick="event.stopPropagation(); window.quickApproveAllStudentJournals('${sanitizeHTML(studentName)}')" style="font-size:13px; padding:4px 10px; margin-left:6px; display:inline-flex; align-items:center; gap:4px;">
                        ${faIcon('check')} Approve All (${pendingCount})
                      </button>
                    ` : ''}

                    <button type="button" class="btn btn-secondary btn-small" style="padding:4px 8px; border-radius:6px; border:none; background:transparent;" aria-label="Toggle group">
                      <span id="journal-chevron-${safeStudentId}" style="display:inline-block; transition:transform 0.2s ease; transform:rotate(-90deg);">${faIcon('chevron-down')}</span>
                    </button>
                  </div>
                </div>

                <div class="student-journal-card-body" id="student-journal-body-${safeStudentId}" style="display:none;">
                  <div class="teacher-table-wrap" style="border:none; border-radius:0;">
                    <table class="teacher-table" style="margin:0;">
                      <thead>
                        <tr style="background:#f8fafc; font-size:13.5px;">
                          <th style="width:110px;">Date</th>
                          <th>Tasks Completed</th>
                          <th>Skills Applied</th>
                          <th>Reflection</th>
                          <th>Supervisor Remarks</th>
                          <th>Teacher Remarks</th>
                          <th style="width:100px;">Status</th>
                          <th style="width:170px;">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${studentJournals.map(journal => {
                          const jYear = resolveTeacherStudentSy(journal.studentName, null, null, [journal.schoolYear, journal.date]);
                          return `
                          <tr class="teacher-journal-row" data-student="${sanitizeHTML(journal.studentName)}" data-status="${sanitizeHTML(journal.status || 'pending')}" data-year="${sanitizeHTML(jYear).toLowerCase()}" data-search="${sanitizeHTML(((journal.studentName || '') + ' ' + (journal.tasksCompleted || '') + ' ' + (journal.skillsApplied || '') + ' ' + (journal.reflection || '')).toLowerCase())}">
                            <td><strong>${sanitizeHTML(journal.date || '2026-08-15')}</strong></td>
                            <td style="max-width:220px;" title="${sanitizeHTML(journal.tasksCompleted || '')}">${sanitizeHTML((journal.tasksCompleted || 'Tasks performed').substring(0, 70))}${journal.tasksCompleted?.length > 70 ? '...' : ''}</td>
                            <td style="max-width:160px;" title="${sanitizeHTML(journal.skillsApplied || '')}">${sanitizeHTML((journal.skillsApplied || 'Technical').substring(0, 40))}${journal.skillsApplied?.length > 40 ? '...' : ''}</td>
                            <td style="max-width:200px;" title="${sanitizeHTML(journal.reflection || '')}">${sanitizeHTML((journal.reflection || 'Reflection').substring(0, 50))}${journal.reflection?.length > 50 ? '...' : ''}</td>
                            <td style="font-size:13.5px; color:#475569;">${sanitizeHTML(journal.supervisorRemarks || 'Pending review')}</td>
                            <td style="font-size:13.5px; color:#475569;">${sanitizeHTML(journal.teacherRemarks || 'Not yet reviewed')}</td>
                            <td><span class="teacher-badge ${journal.status === 'approved' ? 'success' : journal.status === 'returned' ? 'warning' : 'info'}">${sanitizeHTML(journal.status === 'approved' ? 'Approved' : 'Pending')}</span></td>
                            <td>
                              <div class="teacher-actions-inline">
                                <button class="btn btn-secondary btn-small" type="button" onclick="window.viewTeacherJournalDetails('${sanitizeHTML(journal.studentName)}', ${journal.originalIdx}, '${journal.id}')" title="View Details">View</button>
                                ${journal.status !== 'approved' ? `
                                  <button class="btn btn-primary btn-small" type="button" onclick="window.approveTeacherJournal('${sanitizeHTML(journal.studentName)}', ${journal.originalIdx}, '${journal.id}')" title="Quick Approve">Approve</button>
                                ` : ''}
                              </div>
                            </td>
                          </tr>
                        `; }).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              </article>
            `;
          }).join('')}

          ${studentsWithoutJournals.length > 0 ? `
            <article class="student-journal-card" style="border:1px dashed #cbd5e1; background:#f8fafc; margin-top:20px;">
              <div class="student-journal-card-header" onclick="window.toggleNoSubmissionList()" style="background:#f1f5f9;">
                <div style="display:flex; align-items:center; gap:10px;">
                  <span style="color:#f59e0b; font-size:16px;">${faIcon('exclamation-triangle')}</span>
                  <h4 style="margin:0; font-size:15.5px; font-weight:700; color:#334155;">Learners Without Journal Submissions (${studentsWithoutJournals.length})</h4>
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <span class="teacher-badge warning" style="font-size:13px;">Awaiting First Journal</span>
                  <span id="journal-no-sub-chevron" style="display:inline-block; transition:transform 0.2s ease;">${faIcon('chevron-down')}</span>
                </div>
              </div>
              <div id="journal-no-sub-body" style="display:none; padding:16px;">
                <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:12px;">
                  ${studentsWithoutJournals.map(name => {
                    const prof = studentProfiles[name]?.profile || {};
                    const strand = prof.strand || prof.track || 'TVL-ICT';
                    const company = prof.company || prof.companyAssignment || 'Unassigned';
                    return `
                      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; display:flex; align-items:center; gap:10px;">
                        <img src="${sanitizeHTML(prof.photo || avatarDataUri(name, 36))}" alt="${sanitizeHTML(name)}" title="Click to view dossier" onclick="window.openTeacherStudentDossier('${sanitizeHTML(name).replace(/'/g, "\\'")}')" style="width:36px; height:36px; border-radius:50%; object-fit:cover; flex-shrink:0; cursor:pointer; border:1.5px solid #2563eb;" onerror="this.onerror=null;this.src='${avatarDataUri(name, 36)}'" />
                        <div style="overflow:hidden;">
                          <div style="font-weight:600; font-size:14.5px; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer;" onclick="window.openTeacherStudentDossier('${sanitizeHTML(name).replace(/'/g, "\\'")}')">${sanitizeHTML(name)}</div>
                          <div style="font-size:13px; color:#64748b;">${sanitizeHTML(strand)} &bull; ${sanitizeHTML(company)}</div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </article>
          ` : ''}
        </div>

        <!-- Master Table View (All Entries with Pagination) -->
        <div id="teacherJournalTableContainer" style="display:none;">
          <section class="teacher-card" style="margin-bottom:0;">
            <div class="teacher-table-wrap">
              <table class="teacher-table" id="teacherJournalMasterTable">
                <thead>
                  <tr>
                    <th style="width:180px;">Student</th>
                    <th style="width:110px;">Date</th>
                    <th>Tasks Completed</th>
                    <th>Skills Applied</th>
                    <th>Reflection</th>
                    <th>Supervisor Remarks</th>
                    <th>Teacher Remarks</th>
                    <th style="width:100px;">Status</th>
                    <th style="width:170px;">Actions</th>
                  </tr>
                </thead>
                <tbody id="teacherJournalMasterTbody">
                  ${journals.map((journal, idx) => {
                    const jmYear = resolveTeacherStudentSy(journal.studentName, null, null, [journal.schoolYear, journal.date]);
                    return `
                    <tr class="teacher-journal-master-row" data-student="${sanitizeHTML(journal.studentName)}" data-status="${sanitizeHTML(journal.status || 'pending')}" data-year="${sanitizeHTML(jmYear).toLowerCase()}" data-search="${sanitizeHTML(((journal.studentName || '') + ' ' + (journal.tasksCompleted || '') + ' ' + (journal.skillsApplied || '') + ' ' + (journal.reflection || '')).toLowerCase())}">
                      <td>
                        <div style="display:flex; align-items:center; gap:8px;">
                          <img src="${sanitizeHTML(studentProfiles[journal.studentName]?.profile?.photo || avatarDataUri(journal.studentName, 28))}" alt="${sanitizeHTML(journal.studentName)}" style="width:28px; height:28px; border-radius:50%; object-fit:cover; flex-shrink:0;" onerror="this.onerror=null;this.src='${avatarDataUri(journal.studentName, 28)}'" />
                          <strong>${sanitizeHTML(journal.studentName)}</strong>
                        </div>
                      </td>
                      <td>${sanitizeHTML(journal.date || '2026-08-15')}</td>
                      <td style="max-width:220px;" title="${sanitizeHTML(journal.tasksCompleted || '')}">${sanitizeHTML((journal.tasksCompleted || 'Tasks performed').substring(0, 60))}${journal.tasksCompleted?.length > 60 ? '...' : ''}</td>
                      <td style="max-width:160px;" title="${sanitizeHTML(journal.skillsApplied || '')}">${sanitizeHTML((journal.skillsApplied || 'Technical').substring(0, 30))}${journal.skillsApplied?.length > 30 ? '...' : ''}</td>
                      <td style="max-width:200px;" title="${sanitizeHTML(journal.reflection || '')}">${sanitizeHTML((journal.reflection || 'Reflection').substring(0, 40))}${journal.reflection?.length > 40 ? '...' : ''}</td>
                      <td style="font-size:13.5px; color:#475569;">${sanitizeHTML(journal.supervisorRemarks || 'Pending review')}</td>
                      <td style="font-size:13.5px; color:#475569;">${sanitizeHTML(journal.teacherRemarks || 'Not yet reviewed')}</td>
                      <td><span class="teacher-badge ${journal.status === 'approved' ? 'success' : journal.status === 'returned' ? 'warning' : 'info'}">${sanitizeHTML(journal.status === 'approved' ? 'Approved' : 'Pending')}</span></td>
                      <td>
                        <div class="teacher-actions-inline">
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.viewTeacherJournalDetails('${sanitizeHTML(journal.studentName)}', ${idx}, '${journal.id}')">View</button>
                          ${journal.status !== 'approved' ? `
                            <button class="btn btn-primary btn-small" type="button" onclick="window.approveTeacherJournal('${sanitizeHTML(journal.studentName)}', ${idx}, '${journal.id}')">Approve</button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>
                  `; }).join('')}
                </tbody>
              </table>
            </div>
            <div id="teacherJournalTablePagination" style="display:flex; justify-content:space-between; align-items:center; padding:12px 18px; border-top:1px solid #e2e8f0; font-size:14.5px; color:#64748b; background:#f8fafc; border-bottom-left-radius:10px; border-bottom-right-radius:10px;">
              <span id="teacherJournalPaginationInfo">Showing 1 to ${Math.min(10, journals.length)} of ${journals.length} entries</span>
              <div id="teacherJournalPaginationControls" style="display:flex; gap:6px;"></div>
            </div>
          </section>
        </div>
      `;
      return renderSectionShell('Daily Learning Journals', sectionData.intro || '', content);
    }

    case 'Submitted Accomplishment report':
    case 'Submitted Accomplishment Reports': {
      const advisoryStudentNames = isMonitorUser(currentUser)
        ? getTeacherMonitoringStudentNames(currentUser)
        : getTeacherAdvisoryStudentsWithAccounts(currentUser).filter(name => !isStudentAssignedToOtherMonitor(studentProfiles[name]?.profile || {}, currentUser));
      const advisoryNameSet = new Set(advisoryStudentNames.map(n => String(n).toLowerCase().trim()));
      const isAdvisoryStudent = (name) => Boolean(name && !isDummyStudent(null, name) && advisoryNameSet.has(String(name).toLowerCase().trim()));

      const storedReports = getTeacherAccomplishments().filter(r => isAdvisoryStudent(r.studentName));
      const journalReports = getTeacherJournals()
        .filter(j => isAdvisoryStudent(j.studentName))
        .map(j => {
          const prof = studentProfiles[j.studentName]?.profile || {};
          const dayLabel = j.dayNumber ? `Day ${j.dayNumber}` : '';
          const dateLabel = j.date ? formatAttendanceDate(j.date) : '';
          const period = [dayLabel, dateLabel].filter(Boolean).join(' — ') || 'Daily Report';
          return {
            id: `journal-${j.id}`,
            journalId: j.id,
            fromJournal: true,
            studentName: j.studentName,
            lrn: prof.lrn || '—',
            period,
            tasks: j.tasksCompleted || j.reflection || '—',
            skillsApplied: j.skillsApplied || '',
            reflection: j.reflection || '',
            version: 'v1',
            status: j.status || 'pending',
            schoolYear: resolveTeacherStudentSy(j.studentName, null, prof, [j.schoolYear, j.date]),
            remarks: j.teacherRemarks || j.supervisorRemarks || ''
          };
        });
      const reports = storedReports.length > 0 ? storedReports : journalReports;
      window.__teacherDisplayedAccomplishments = reports;
      if (typeof window !== 'undefined') {
        window.filterTeacherAccomplishments = function() {
          const yearEl = document.getElementById('teacherAccompYearFilter');
          const yVal = (yearEl?.value || getTeacherSavedYear('accomplishments')).toLowerCase().trim();
          if (yearEl) setTeacherSavedYear('accomplishments', yearEl.value);
          const q = (document.getElementById('teacherAccompSearch')?.value || '').toLowerCase().trim();
          document.querySelectorAll('#teacherAccompTableBody tr.teacher-accomp-row').forEach(tr => {
            const ry = (tr.getAttribute('data-year') || '').toLowerCase();
            const rt = (tr.textContent || '').toLowerCase();
            tr.style.display = ((!q || rt.includes(q)) && matchesYearFilter(yVal, ry)) ? '' : 'none';
          });
        };
      }
      const savedAccompYear = getTeacherSavedYear('accomplishments');
      const content = `
        <section class="teacher-card">
          <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <h4>Periodic Accomplishment Reports</h4>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <input id="teacherAccompSearch" class="form-input" type="text" placeholder="Search student or report..." oninput="window.filterTeacherAccomplishments()" style="height:36px; min-width:200px; font-size:14px;" />
              ${renderTeacherYearSelect({
                id: 'teacherAccompYearFilter',
                scopeKey: 'accomplishments',
                items: reports,
                extractCandidates: r => [r.schoolYear, r.date, r.period, studentProfiles[r.studentName]?.profile?.schoolYear],
                onChange: 'window.filterTeacherAccomplishments()',
                extraStyle: 'height:36px;'
              })}
            </div>
          </div>
          <div class="teacher-table-wrap" style="overflow-x:auto;">
            <table class="teacher-table" style="width:100%; border-collapse:collapse;">
              <thead>
                <tr>
                  <th style="white-space:nowrap;">Student</th>
                  <th style="white-space:nowrap;">Reporting Period</th>
                  <th style="min-width:220px;">Tasks Accomplished</th>
                  <th style="white-space:nowrap;">Version</th>
                  <th style="white-space:nowrap;">Status</th>
                  <th style="white-space:nowrap;">Actions</th>
                </tr>
              </thead>
              <tbody id="teacherAccompTableBody">
                ${reports.length > 0 ? reports.map(report => {
                  const rYear = resolveTeacherStudentSy(report.studentName, null, null, [report.schoolYear, report.date, report.period]);
                  const rVisible = matchesYearFilter(savedAccompYear, rYear);
                  const safeReportId = sanitizeHTML(String(report.id));
                  return `
                  <tr class="teacher-accomp-row" data-year="${sanitizeHTML(rYear).toLowerCase()}" ${rVisible ? '' : 'style="display:none;"'}>
                    <td style="white-space:nowrap;">
                      <strong>${sanitizeHTML(report.studentName)}</strong>
                      <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(report.lrn || '—')}</span></div>
                    </td>
                    <td style="white-space:nowrap;">${sanitizeHTML(report.period)}</td>
                    <td style="max-width:360px; white-space:normal; word-break:break-word; line-height:1.45;">${sanitizeHTML(report.tasks)}</td>
                    <td style="white-space:nowrap;">${sanitizeHTML(report.version || 'v1')}</td>
                    <td style="white-space:nowrap;"><span class="teacher-badge ${report.status === 'approved' ? 'success' : report.status === 'returned' ? 'danger' : 'warning'}">${sanitizeHTML(report.status === 'approved' ? 'Approved' : report.status === 'returned' ? 'Needs Revision' : 'Pending')}</span></td>
                    <td style="white-space:nowrap;">
                      <div class="teacher-actions-inline" style="display:inline-flex; align-items:center; gap:6px; flex-wrap:nowrap;">
                        <button class="btn btn-secondary btn-small" type="button" onclick="window.viewAccomplishmentReport('${safeReportId}')">View</button>
                        ${report.status !== 'approved' ? `
                          <button class="btn btn-primary btn-small" type="button" onclick="window.approveAccomplishmentReport('${safeReportId}')">Approve</button>
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.reviseAccomplishmentReport('${safeReportId}')">Revise</button>
                        ` : '<span style="font-size:12.5px; color:#16a34a; font-weight:600; display:inline-flex; align-items:center; gap:4px;"><i class="fa-solid fa-check"></i> Signed</span>'}
                      </div>
                    </td>
                  </tr>
                `; }).join('') : `
                  <tr>
                    <td colspan="6" style="text-align:center; padding:28px; color:#94a3b8;">No accomplishment reports submitted yet.</td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </section>
      `;
      return renderSectionShell(currentSection || 'Submitted Accomplishment report', sectionData.intro || '', content);
    }

    case 'Evaluation and Feedback':
    case 'Evaluation & Feedback':
    case 'Immersion Evaluation & Grading':
    case 'DepEd Final Immersion Evaluation & Grading':
    case 'Evaluation & Grading': {
      const evaluations = getStudentEvaluations();
      const allStudentNames = getTeacherMonitoringStudentNames(currentUser);
      const students = allStudentNames.map(name => {
        const data = studentProfiles[name] || {};
        const eval_ = evaluations[name];
        const hasSupervisorScore = !!eval_ && Number(eval_.supervisorScore) > 0;
        const hasTeacherScore = !!eval_ && Number(eval_.teacherScore) > 0;
        const supervisorScoreVal = hasSupervisorScore ? Number(eval_.supervisorScore) : 0;
        const teacherScoreVal = hasTeacherScore ? Number(eval_.teacherScore) : 0;
        const hasBoth = hasSupervisorScore && hasTeacherScore;
        const finalGradeVal = hasBoth ? ((supervisorScoreVal * 0.6) + (teacherScoreVal * 0.4)) : 0;

        return {
          name,
          photo: data.profile?.photo || '',
          company: data.profile?.company || data.profile?.company_assignment || 'Not assigned',
          schoolYear: resolveTeacherStudentSy(name, null, data.profile, [eval_?.schoolYear, eval_?.updatedAt]),
          supervisorScore: hasSupervisorScore ? supervisorScoreVal.toFixed(2) : null,
          teacherScore: hasTeacherScore ? teacherScoreVal.toFixed(2) : null,
          finalGrade: hasBoth ? finalGradeVal.toFixed(2) : null,
          hasSupervisorScore,
          hasTeacherScore,
          hasBoth,
          hasEvaluation: hasBoth
        };
      });

      const evaluatedCount = students.filter(s => s.hasBoth).length;
      if (typeof window !== 'undefined') {
        window.filterTeacherEvaluations = function() {
          const yearEl = document.getElementById('teacherEvalYearFilter');
          const yVal = (yearEl?.value || getTeacherSavedYear('evaluations')).toLowerCase().trim();
          if (yearEl) setTeacherSavedYear('evaluations', yearEl.value);
          const q = (document.getElementById('teacherEvalSearch')?.value || '').toLowerCase().trim();
          document.querySelectorAll('#teacherEvalTableBody tr.teacher-eval-row').forEach(tr => {
            const ry = (tr.getAttribute('data-year') || '').toLowerCase();
            const rt = (tr.textContent || '').toLowerCase();
            tr.style.display = ((!q || rt.includes(q)) && matchesYearFilter(yVal, ry)) ? '' : 'none';
          });
        };
      }
      const savedEvalYear = getTeacherSavedYear('evaluations');

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Total Assigned Interns', value: students.length.toString(), detail: 'In roster', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Evaluated Interns', value: evaluatedCount.toString(), detail: 'Completed', icon: 'checkmark-circle-outline', tone: 'success' })}
            ${renderMetricCard({ label: 'Pending Evaluation', value: (students.length - evaluatedCount).toString(), detail: 'Need grading', icon: 'clock', tone: 'warning' })}
          </div>

          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <h4>DepEd Master Immersion Evaluation Roster</h4>
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <input id="teacherEvalSearch" class="form-input" type="text" placeholder="Search intern or company..." oninput="window.filterTeacherEvaluations()" style="height:36px; min-width:200px; font-size:14px;" />
                ${renderTeacherYearSelect({
                  id: 'teacherEvalYearFilter',
                  scopeKey: 'evaluations',
                  items: students,
                  extractCandidates: s => [s.schoolYear],
                  onChange: 'window.filterTeacherEvaluations()',
                  extraStyle: 'height:36px;'
                })}
              </div>
            </div>
            <div class="teacher-table-wrap">
              <table class="teacher-table">
                <thead>
                  <tr>
                    <th>Student Intern</th>
                    <th>Host Company</th>
                    <th>Supervisor Score (60%)</th>
                    <th>Teacher Score (40%)</th>
                    <th>Final Grade</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody id="teacherEvalTableBody">
                  ${students.map(student => `
                    <tr class="teacher-eval-row" data-year="${sanitizeHTML(student.schoolYear).toLowerCase()}" ${matchesYearFilter(savedEvalYear, student.schoolYear) ? '' : 'style="display:none;"'}>
                      <td>
                        <div style="display:flex; align-items:center; gap:10px;">
                          <div class="teacher-student-avatar-container"
                               title="Click to view dossier"
                               onclick="window.openTeacherStudentDossier('${sanitizeHTML(student.name).replace(/'/g, "\\'")}')"
                               style="position:relative; width:36px; height:36px; min-width:36px; border-radius:50%; overflow:hidden; border:2px solid #2563eb; background:#f8fafc; cursor:pointer; flex-shrink:0; box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                            <img src="${sanitizeHTML(student.photo || avatarDataUri(student.name, 36))}"
                                 alt="${sanitizeHTML(student.name)}"
                                 style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block;"
                                 onerror="this.onerror=null;this.src='${avatarDataUri(student.name, 36)}'" />
                          </div>
                          <div>
                            <strong style="cursor:pointer;" onclick="window.openTeacherStudentDossier('${sanitizeHTML(student.name).replace(/'/g, "\\'")}')">${sanitizeHTML(student.name)}</strong>
                          </div>
                        </div>
                      </td>
                      <td>${sanitizeHTML(student.company)}</td>
                      <td>${student.hasSupervisorScore ? student.supervisorScore + '%' : 'Pending'}</td>
                      <td>${student.hasTeacherScore ? student.teacherScore + '%' : 'Pending'}</td>
                      <td><strong>${student.hasBoth ? student.finalGrade + '%' : 'Pending'}</strong></td>
                      <td>
                        ${(() => {
                          const lockState = getTeacherEvaluationLockState(student.name);
                          const safeName = sanitizeHTML(student.name).replace(/'/g, "\\'");
                          if (lockState.locked) {
                            return `
                              <button class="btn btn-secondary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="${sanitizeHTML('Locked: ' + lockState.missing.join(', '))}" style="display:inline-flex; align-items:center; gap:6px; opacity:0.78;">
                                <i class="fa-solid fa-lock"></i> Locked
                              </button>
                            `;
                          }
                          return `
                            <button class="btn btn-primary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="Evaluate &amp; Give Feedback to Learner" style="display:inline-flex; align-items:center; gap:6px;">
                              <i class="fa-solid fa-clipboard-check"></i> ${student.hasTeacherScore ? 'Update Evaluation &amp; Feedback' : 'Evaluate &amp; Feedback'}
                            </button>
                          `;
                        })()}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('DepEd Final Immersion Evaluation & Grading', sectionData.intro || '', content);
    }

    case 'Digital Portfolio Progress & Clearance': {
      return renderTeacherPortfolioSection(currentUser, sectionData);
    }

    case 'Activity Bank': {
      return renderTeacherActivityBankSection(currentUser, sectionData);
    }

    case 'MOA': {
      const isMoaMonitor = currentUser?.role === 'monitor' || currentUser?.sub_role === 'monitor' || currentUser?.subRole === 'monitor';
      const curUsername = String(currentUser?.username || '');
      const curRole = String(currentUser?.role || '');

      let partners = [];
      try {
        const raw = localStorage.getItem('capstone_partners');
        if (raw) partners = JSON.parse(raw);
      } catch (e) {
        partners = [];
      }

      const syncKey = `${curUsername}:${curRole}`;
      const nowMs = Date.now();
      if (
        typeof window !== 'undefined' &&
        (!partners.length || window.__teacherMoaPartnersSyncKey !== syncKey || !window.__teacherMoaPartnersSyncedAt || (nowMs - window.__teacherMoaPartnersSyncedAt) > 10000)
      ) {
        window.__teacherMoaPartnersSyncKey = syncKey;
        window.__teacherMoaPartnersSyncedAt = nowMs;
        getAllPartners(currentUser).then((data) => {
          if (Array.isArray(data)) {
            localStorage.setItem('capstone_partners', JSON.stringify(data));
            if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
          }
        }).catch(() => {});
      }

      if (
        typeof window !== 'undefined' &&
        (!window.__teacherMoaState ||
          window.__teacherMoaState.username !== curUsername ||
          window.__teacherMoaState.role !== curRole ||
          (!window.__teacherMoaState.loading &&
            (!window.__teacherMoaState.syncedAt || (nowMs - window.__teacherMoaState.syncedAt) > 10000)))
      ) {
        const isFirstLoad = !window.__teacherMoaState ||
          window.__teacherMoaState.username !== curUsername ||
          window.__teacherMoaState.role !== curRole;
        const prevState = isFirstLoad ? null : window.__teacherMoaState;
        window.__teacherMoaState = prevState
          ? { ...prevState, loading: true }
          : {
              username: curUsername,
              role: curRole,
              loading: true,
              loaded: false,
              syncedAt: 0,
              submissions: [],
              availableCompanies: [],
              assignedCompanies: [],
              monitorMeta: {
                isMonitor: isMoaMonitor,
                isTeacher: !isMoaMonitor,
                canSend: false,
                sentCount: 0,
                assignedCount: 0,
                maxAllowed: 0,
                sentPartnerIds: [],
                assignedCompany: null,
                assignedCompanyNames: []
              }
            };
        getMoaSubmissions(currentUser)
          .then((data) => {
            window.__teacherMoaState = {
              username: curUsername,
              role: curRole,
              loading: false,
              loaded: true,
              syncedAt: Date.now(),
              submissions: Array.isArray(data?.submissions) ? data.submissions : [],
              availableCompanies: Array.isArray(data?.availableCompanies) ? data.availableCompanies : [],
              assignedCompanies: Array.isArray(data?.assignedCompanies) ? data.assignedCompanies : [],
              monitorMeta: data?.monitorMeta || {
                isMonitor: isMoaMonitor,
                isTeacher: !isMoaMonitor,
                canSend: false,
                sentCount: 0,
                assignedCount: 0,
                maxAllowed: 0,
                sentPartnerIds: []
              }
            };
            if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
          })
          .catch(() => {
            if (typeof window !== 'undefined' && window.__teacherMoaState) {
              window.__teacherMoaState.loading = false;
              window.__teacherMoaState.loaded = true;
              window.__teacherMoaState.syncedAt = Date.now();
            }
            if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
          });
      }

      const moaState = (typeof window !== 'undefined' && window.__teacherMoaState) || {
        loading: false,
        loaded: false,
        submissions: [],
        availableCompanies: [],
        assignedCompanies: [],
        monitorMeta: { isMonitor: isMoaMonitor, isTeacher: !isMoaMonitor, canSend: false, sentCount: 0, assignedCount: 0, maxAllowed: 0, sentPartnerIds: [] }
      };

      const submissions = Array.isArray(moaState.submissions) ? moaState.submissions : [];
      const assignedCompaniesFromApi = Array.isArray(moaState.assignedCompanies) ? moaState.assignedCompanies : [];
      const localAssignedNames = (() => {
        if (Array.isArray(currentUser?.companyAssignments) && currentUser.companyAssignments.length > 0) {
          return currentUser.companyAssignments.map(c => String(c || '').trim()).filter(Boolean);
        }
        const rawComp = String(currentUser?.companyAssignment || currentUser?.company || '').trim();
        if (!rawComp) return [];
        if (rawComp.startsWith('[')) {
          try {
            const parsed = JSON.parse(rawComp);
            if (Array.isArray(parsed)) return parsed.map(c => String(c || '').trim()).filter(Boolean);
          } catch (e) {}
        }
        return [rawComp];
      })();

      const assignedCompanies = moaState.loaded
        ? assignedCompaniesFromApi
        : (assignedCompaniesFromApi.length > 0
            ? assignedCompaniesFromApi
            : partners.filter((p) => {
                const pName = String(p.companyName || p.name || '').trim().toLowerCase();
                return pName && localAssignedNames.some(a => a.toLowerCase() === pName);
              }));

      const availableCompanies = assignedCompanies;
      const monitorMeta = moaState.monitorMeta || {};
      const sentPartnerIdSet = new Set(
        (Array.isArray(monitorMeta.sentPartnerIds) ? monitorMeta.sentPartnerIds : [])
          .map(id => Number(id))
          .filter(id => id > 0)
      );
      submissions.forEach((s) => {
        if (String(s.senderUsername || '').toLowerCase() === curUsername.toLowerCase() && Number(s.partnerId) > 0) {
          sentPartnerIdSet.add(Number(s.partnerId));
        }
      });

      const assignedCompanyNames = assignedCompanies
        .map(c => String(c.companyName || c.name || '').trim())
        .filter(Boolean);
      const assignedCompanyName = assignedCompanyNames.join(', ');
      const assignedCount = assignedCompanies.length;
      const monitorSentCount = Number(monitorMeta.sentCount ?? sentPartnerIdSet.size);
      const remainingUnsentCount = assignedCompanies.filter(c => !sentPartnerIdSet.has(Number(c.id))).length;
      const canSendMoa = assignedCount > 0 && remainingUnsentCount > 0;

      const receivedCount = submissions.filter(s => String(s.status || '').toLowerCase() === 'received').length;
      const pendingReceiptCount = submissions.filter(s => String(s.status || '').toLowerCase() !== 'received').length;

      const freshMoaCompanies = [...availableCompanies, ...assignedCompanies];
      const mergedPartnersMap = new Map();
      partners.forEach((p) => {
        if (!p) return;
        const key = Number(p.id) > 0 ? `id:${p.id}` : `name:${String(p.companyName || p.name || '').trim().toLowerCase()}`;
        mergedPartnersMap.set(key, p);
      });
      freshMoaCompanies.forEach((fc) => {
        if (!fc) return;
        const key = Number(fc.id) > 0 ? `id:${fc.id}` : `name:${String(fc.companyName || fc.name || '').trim().toLowerCase()}`;
        const prev = mergedPartnersMap.get(key) || {};
        mergedPartnersMap.set(key, { ...prev, ...fc });
      });
      const resolvedPartners = mergedPartnersMap.size > 0 ? Array.from(mergedPartnersMap.values()) : partners;

      const displayedPartners = assignedCompanies.map((ac) => {
        const match = resolvedPartners.find(p =>
          (Number(ac.id) > 0 && Number(ac.id) === Number(p.id)) ||
          String(p.companyName || p.name || '').trim().toLowerCase() === String(ac.companyName || ac.name || '').trim().toLowerCase()
        );
        return match ? { ...match, ...ac } : ac;
      });

      let liveStudents = [];
      try {
        liveStudents = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {
        liveStudents = [];
      }

      const totalPartners = displayedPartners.length;
      const activePartners = displayedPartners.filter(p => !isPartnerMoaExpired(p.expirationDate)).length;
      const pendingPartners = 0;
      const expiredPartners = displayedPartners.filter(p => isPartnerMoaExpired(p.expirationDate)).length;

      const totalSlots = displayedPartners.reduce((sum, p) => sum + (Number(p.slotsAvailable || p.slots) || 0), 0);
      const totalDeployed = liveStudents.filter(s => s.companyAssignment && s.companyAssignment !== 'Unassigned').length;

      const roleLabelText = isMoaMonitor ? 'Teacher Monitor' : 'Teacher';
      const monitorBannerHtml = assignedCount === 0
        ? `<div style="margin-bottom:14px; padding:12px 14px; border-radius:8px; background:#fefce8; border:1px solid #fde047; color:#854d0e; font-size:14.5px; display:flex; align-items:center; gap:10px;">
             <i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i>
             <div><strong>No Assigned Company Yet:</strong> Only companies assigned to your account appear on your MOA tab. Contact your administrator to assign host company/companies for MOA monitoring (1 MOA per assigned company).</div>
           </div>`
        : (remainingUnsentCount === 0
            ? `<div style="margin-bottom:14px; padding:12px 14px; border-radius:8px; background:#eff6ff; border:1px solid #93c5fd; color:#1e3a8a; font-size:14.5px; display:flex; align-items:center; gap:10px;">
                 <i class="fa-solid fa-circle-check" style="color:#2563eb;"></i>
                 <div><strong>MOA Limit Reached (${monitorSentCount} / ${assignedCount} Sent):</strong> You have already sent 1 MOA for each assigned host company (<strong>${sanitizeHTML(assignedCompanyName)}</strong>).</div>
               </div>`
            : `<div style="margin-bottom:14px; padding:12px 14px; border-radius:8px; background:#f0fdf4; border:1px solid #86efac; color:#14532d; font-size:14.5px; display:flex; align-items:center; gap:10px;">
                 <i class="fa-solid fa-building-circle-check" style="color:#16a34a;"></i>
                 <div><strong>Assigned ${assignedCount > 1 ? 'Companies' : 'Company'}: ${sanitizeHTML(assignedCompanyName)}</strong> &bull; You can send <strong>1 MOA per assigned company</strong> (${monitorSentCount} / ${assignedCount} sent) directly to the company supervisor.</div>
               </div>`);

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: assignedCount === 1 ? 'Assigned Company' : 'Assigned Companies', value: String(assignedCount), detail: assignedCompanyName || 'Awaiting company assignment', icon: 'building', tone: 'primary' })}
            ${renderMetricCard({ label: 'MOA Send Quota', value: `${monitorSentCount} / ${assignedCount}`, detail: assignedCount === 0 ? 'Assign company to send' : (remainingUnsentCount === 0 ? '1 MOA per company reached' : `${remainingUnsentCount} remaining (1 per company)`), icon: 'paper-plane', tone: remainingUnsentCount === 0 && assignedCount > 0 ? 'info' : 'success' })}
            ${renderMetricCard({ label: 'MOAs Sent', value: submissions.length.toString(), detail: `${pendingReceiptCount} awaiting receipt`, icon: 'file-contract', tone: 'warning' })}
            ${renderMetricCard({ label: 'Received by Supervisor', value: receivedCount.toString(), detail: 'Confirmed company receipts', icon: 'circle-check', tone: 'success' })}
          </div>

          <!-- Send MOA & Sent MOA Records -->
          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
              <div>
                <h4 style="margin:0; font-size:17px; font-weight:700; color:#182f4c; display:flex; align-items:center; gap:8px;">
                  <i class="fa-solid fa-paper-plane" style="color:#0d9488;"></i> Send MOA to Company Supervisor
                </h4>
                <p class="teacher-muted" style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                  Send 1 MOA per assigned host company (${roleLabelText}) and track supervisor receipt confirmation.
                </p>
              </div>
              <div class="teacher-actions-group" style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
                ${renderTeacherYearSelect({
                  id: 'teacherMoaSubYearFilter',
                  scopeKey: 'moa_submissions',
                  items: submissions,
                  extractCandidates: sub => [sub.schoolYear, sub.createdAt],
                  onChange: 'window.teacherFilterMoaSubmissions()',
                  extraStyle: 'height:36px;'
                })}
                <button
                  class="btn btn-primary btn-small"
                  type="button"
                  onclick="window.openTeacherSendMoaModal()"
                  ${canSendMoa ? '' : 'disabled'}
                  title="${assignedCount === 0 ? 'You must be assigned to a company first' : (remainingUnsentCount === 0 ? 'You can only send 1 MOA per assigned company' : 'Send MOA to an assigned partner company supervisor')}"
                  style="background:${canSendMoa ? '#2563eb' : '#94a3b8'}; border-color:${canSendMoa ? '#2563eb' : '#94a3b8'}; color:#ffffff; font-weight:700; padding:8px 14px; border-radius:6px; display:inline-flex; align-items:center; gap:6px; cursor:${canSendMoa ? 'pointer' : 'not-allowed'};">
                  <i class="fa-solid fa-paper-plane"></i> Send MOA
                </button>
                <button class="btn btn-secondary btn-small" type="button" onclick="window.refreshTeacherMoaData()" title="Refresh MOA Records" style="background:#ffffff; color:#1e293b; border:1px solid #cbd5e1; border-radius:6px; font-weight:600; padding:7px 12px; font-size:14px; display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-rotate" style="color:#2563eb;"></i> Refresh
                </button>
              </div>
            </div>

            ${monitorBannerHtml}

            <div class="teacher-table-wrap">
              <table class="teacher-table" id="teacherMoaSubmissionsTable">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>MOA Title &amp; File</th>
                    <th>Sent By</th>
                    <th>Date Sent</th>
                    <th>Supervisor Receipt Status</th>
                  </tr>
                </thead>
                <tbody id="teacherMoaSubmissionsTbody">
                  ${submissions.map(sub => {
                    const isReceived = String(sub.status || '').toLowerCase() === 'received';
                    const sentDate = sub.createdAt ? new Date(sub.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
                    const recDate = sub.receivedAt ? new Date(sub.receivedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
                    const fileLink = sub.fileUrl ? getApiEndpoint(sub.fileUrl) : '';
                    const subYear = resolveRecordSchoolYear(sub.schoolYear, sub.createdAt);
                    const subVisible = matchesYearFilter(getTeacherSavedYear('moa_submissions'), subYear);
                    return `
                      <tr data-moa-sub-row data-year="${sanitizeHTML(subYear).toLowerCase()}" ${subVisible ? '' : 'style="display:none;"'}>
                        <td>
                          <strong style="color:#0f172a; font-size:15px; display:block;">${sanitizeHTML(sub.companyName || '')}</strong>
                        </td>
                        <td>
                          <strong style="color:#1e293b; font-size:14.5px; display:block;">${sanitizeHTML(sub.title || 'Memorandum of Agreement (MOA)')}</strong>
                          ${sub.notes ? `<div style="font-size:13.5px; color:#64748b; margin-top:2px;">${sanitizeHTML(sub.notes)}</div>` : ''}
                          ${sub.fileName && fileLink ? `
                            <a href="${sanitizeHTML(fileLink)}" target="_blank" rel="noopener" style="display:inline-flex; align-items:center; gap:5px; margin-top:4px; font-size:13.5px; font-weight:600; color:#2563eb; text-decoration:none;">
                              <i class="fa-solid fa-file-arrow-down"></i> ${sanitizeHTML(sub.fileName)}
                            </a>
                          ` : '<span style="font-size:13.5px; color:#94a3b8; display:block; margin-top:2px;">No file attached</span>'}
                        </td>
                        <td>
                          <strong style="font-size:14px; color:#1e293b; display:block;">${sanitizeHTML(sub.senderName || sub.senderUsername || '')}</strong>
                          <span style="font-size:13.5px; color:#64748b; text-transform:capitalize;">${sanitizeHTML(sub.senderRole === 'monitor' ? 'Teacher Monitor' : (sub.senderRole || 'Teacher'))}</span>
                        </td>
                        <td style="font-size:14px; color:#475569; white-space:nowrap;">${sanitizeHTML(sentDate)}</td>
                        <td>
                          ${isReceived ? `
                            <div>
                              <span class="teacher-badge success"><i class="fa-solid fa-circle-check"></i> Received</span>
                              <div style="font-size:13.5px; color:#475569; margin-top:4px;">
                                By: <strong>${sanitizeHTML(sub.receivedByName || sub.receivedByUsername || 'Supervisor')}</strong>${recDate ? ` &bull; ${sanitizeHTML(recDate)}` : ''}
                              </div>
                              ${sub.supervisorRemarks ? `<div style="font-size:13.5px; color:#0f766e; margin-top:2px;">Remarks: ${sanitizeHTML(sub.supervisorRemarks)}</div>` : ''}
                            </div>
                          ` : `
                            <span class="teacher-badge warning"><i class="fa-solid fa-clock"></i> Sent / Pending Receipt</span>
                          `}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                  ${submissions.length === 0 ? `
                    <tr>
                      <td colspan="5" style="text-align:center; padding:26px; color:#64748b;">
                        ${moaState.loading
                          ? 'Loading sent MOA records...'
                          : (isMoaMonitor
                              ? 'No MOA sent yet. Click <strong>Send MOA</strong> above once assigned to a company.'
                              : 'No MOAs sent yet. Click <strong>Send MOA</strong> above to send an MOA to an available company.')}
                      </td>
                    </tr>
                  ` : ''}
                </tbody>
              </table>
            </div>
          </article>

          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
              <div>
                <h4 style="margin:0; font-size:17px; font-weight:700; color:#182f4c; display:flex; align-items:center; gap:8px;">
                  <i class="fa-solid fa-file-contract" style="color:#0d9488;"></i> Assigned Company MOA Directory
                </h4>
                <p class="teacher-muted" style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                  Partner details and MOA validity status strictly for the host company/companies assigned to your account.
                </p>
              </div>

              <div class="teacher-actions-group" style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
                <button class="btn btn-secondary btn-small" type="button" onclick="window.exportTeacherMoaCSV()" title="Export Assigned MOA Directory to CSV" style="background:#ffffff; color:#1e293b; border:1px solid #cbd5e1; border-radius:6px; font-weight:600; padding:7px 12px; font-size:14px; display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-file-csv" style="color:#475569;"></i> Export Directory
                </button>
              </div>
            </div>

            <!-- Search and Filter Bar -->
            <div class="teacher-toolbar" style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px; padding:10px 14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;">
              <div style="flex:1; min-width:220px; position:relative;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:12px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:14.5px;"></i>
                <input type="text" id="teacherMoaSearchInput" placeholder="Search partner company, sector, address, or contact..." oninput="window.teacherFilterMoa()" style="width:100%; padding:8px 12px 8px 34px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px; background:#fff; outline:none;" />
              </div>
              ${renderTeacherYearSelect({
                id: 'teacherMoaYearFilter',
                scopeKey: 'moa_directory',
                items: displayedPartners,
                extractCandidates: p => [p.schoolYear, p.dateSigned, p.createdAt],
                onChange: 'window.teacherFilterMoa()'
              })}
              <div style="min-width:180px;">
                <select id="teacherMoaStatusFilter" onchange="window.teacherFilterMoa()" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px; font-weight:600; color:#1e293b; background:#fff; outline:none;">
                  <option value="all">All MOA Statuses</option>
                  <option value="active">Active Agreements</option>
                  <option value="expired">Expired MOAs</option>
                </select>
              </div>
            </div>

            <!-- MOA Table -->
            <div class="teacher-table-wrap">
              <table class="teacher-table" id="teacherMoaTable">
                <thead>
                  <tr>
                    <th>Partner Host Company</th>
                    <th>Industry Sector</th>
                    <th>Contact Person &amp; Details</th>
                    <th>Intern Capacity</th>
                    <th>Date Signed</th>
                    <th>Expiration Date</th>
                    <th>MOA Status</th>
                    <th style="text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody id="teacherMoaTableBody">
                  ${displayedPartners.map(p => {
                    const compName = p.companyName || p.name || 'Unnamed Partner';
                    const sector = p.industrySector || p.industryType || 'General Enterprise';
                    const addr = p.address || 'Tagoloan, Misamis Oriental';
                    const contact = p.contactPerson || 'N/A';
                    const phone = p.contactNumber || p.phone || '';
                    const email = p.email || '';
                    const avail = Number(p.slotsAvailable || p.slots) || 0;
                    const assigned = liveStudents.filter(s => (s.companyAssignment || '').toLowerCase() === compName.toLowerCase()).length;
                    const pct = avail > 0 ? Math.min(100, Math.round((assigned / avail) * 100)) : 0;
                    const isExp = isPartnerMoaExpired(p.expirationDate);
                    const moaStatusLabel = isExp ? 'Expired' : 'Active';
                    const badgeClass = isExp ? 'danger' : 'success';
                    const dateSignedStr = p.dateSigned ? new Date(p.dateSigned).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
                    const dateExpStr = p.expirationDate ? new Date(p.expirationDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
                    const moaYear = resolveRecordSchoolYear(p.schoolYear, p.dateSigned, p.createdAt);
                    const moaVisible = matchesYearFilter(getTeacherSavedYear('moa_directory'), moaYear);

                    return `
                      <tr data-moa-row data-status="${moaStatusLabel.toLowerCase().replace(/\s+/g, '-')}" data-company="${sanitizeHTML(compName.toLowerCase())}" data-year="${sanitizeHTML(moaYear).toLowerCase()}" ${moaVisible ? '' : 'style="display:none;"'}>
                        <td>
                          <div style="display:flex; align-items:center; gap:10px;">
                            <div style="width:36px; height:36px; border-radius:8px; background:linear-gradient(135deg, #0d9488 0%, #115e59 100%); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:15.5px; font-weight:700; flex-shrink:0;">
                              <i class="fa-solid fa-building"></i>
                            </div>
                            <div>
                              <strong style="color:#0f172a; font-size:15px; display:block;">${sanitizeHTML(compName)}</strong>
                              <span style="font-size:13.5px; color:#64748b; display:block;"><i class="fa-solid fa-location-dot" style="font-size:12px; color:#94a3b8;"></i> ${sanitizeHTML(addr)}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span style="display:inline-block; padding:3px 8px; border-radius:6px; background:#f1f5f9; color:#334155; font-size:13.5px; font-weight:600;">
                            ${sanitizeHTML(sector)}
                          </span>
                        </td>
                        <td>
                          <div>
                            <strong style="font-size:14px; color:#1e293b; display:block;">${sanitizeHTML(contact)}</strong>
                            ${phone ? `<span style="font-size:13.5px; color:#64748b; display:block;"><i class="fa-solid fa-phone" style="font-size:12px;"></i> ${sanitizeHTML(phone)}</span>` : ''}
                            ${email ? `<span style="font-size:13.5px; color:#64748b; display:block;"><i class="fa-solid fa-envelope" style="font-size:12px;"></i> ${sanitizeHTML(email)}</span>` : ''}
                          </div>
                        </td>
                        <td>
                          <div style="min-width:130px;">
                            <div style="display:flex; justify-content:space-between; font-size:13.5px; margin-bottom:3px; font-weight:600; color:#334155;">
                              <span>${assigned} deployed</span>
                              <span>${avail} max</span>
                            </div>
                            <div style="height:6px; width:100%; background:#e2e8f0; border-radius:3px; overflow:hidden;">
                              <div style="height:100%; width:${pct}%; background:${pct >= 100 ? '#ef4444' : (pct >= 80 ? '#f59e0b' : '#10b981')};"></div>
                            </div>
                          </div>
                        </td>
                        <td style="font-size:14px; color:#475569; white-space:nowrap;">
                          ${dateSignedStr}
                        </td>
                        <td style="font-size:14px; color:${isExp ? '#ef4444' : '#475569'}; font-weight:${isExp ? '700' : '500'}; white-space:nowrap;">
                          ${dateExpStr}
                        </td>
                        <td>
                          <span class="teacher-badge ${badgeClass}">${sanitizeHTML(moaStatusLabel)}</span>
                        </td>
                        <td style="text-align:right;">
                          <div style="display:inline-flex; align-items:center; gap:6px;">
                            <button class="btn btn-secondary btn-small" type="button" onclick="(window.teacherViewMoaModal || window.adminViewMoaModal)('${p.id}', '${sanitizeHTML(compName).replace(/'/g, "\\'")}')" title="View MOA Agreement Details" style="font-size:13.5px; padding:5px 10px; display:inline-flex; align-items:center; gap:5px;">
                              <i class="fa-solid fa-file-contract" style="color:#2563eb;"></i> MOA
                            </button>
                            <button class="btn btn-secondary btn-small" type="button" onclick="window.teacherViewMoaInterns('${sanitizeHTML(compName).replace(/'/g, "\\'")}')" title="View Assigned Student Interns" style="font-size:13.5px; padding:5px 10px; display:inline-flex; align-items:center; gap:5px;">
                              <i class="fa-solid fa-users" style="color:#0f766e;"></i> Interns (${assigned})
                            </button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                  ${displayedPartners.length === 0 ? `
                    <tr>
                      <td colspan="8" style="text-align:center; padding:32px; color:#64748b;">
                        <i class="fa-solid fa-file-contract" style="font-size:32px; color:#cbd5e1; margin-bottom:8px; display:block;"></i>
                        No assigned host company found for your account yet. Ask an administrator to assign partner company/companies to your account.
                      </td>
                    </tr>
                  ` : ''}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;

      return renderSectionShell('MOA', sectionData.intro || '', content);
    }

    case 'Monitoring': {
      const isMonitor = isMonitorUser(currentUser);
      const monitorFiles = getTeacherFiles(currentUser);
      const allStudentNames = getTeacherMonitoringStudentNames(currentUser, monitorFiles);
      const attendance = getAttendanceRecords(currentUser);
      const evaluations = getStudentEvaluations();
      const teacherUser = currentUser?.username || window.__teacherActiveUser?.username || 'teacher1';
      const teacherName = currentUser?.displayName || currentUser?.fullName || 'Teacher';

      const students = allStudentNames.map(name => {
        const data = studentProfiles[name] || {};
        const prof = data.profile || {};
        const hours = getTeacherStudentRenderedHours(name, attendance, data);
        const company = prof.company || prof.companyAssignment || 'Not assigned';
        const lrn = prof.lrn || 'N/A';
        const strand = prof.track || prof.strand || 'TVL-ICT';
        const section = prof.section || 'A';
        const targetHours = 80;
        const pct = Math.min(100, Math.round((hours / targetHours) * 100));

        const studentAtt = attendance.filter(a => a.studentName === name || a.name === name);
        const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
        const isClockedInToday = studentAtt.some(a => {
          const st = String(a.status || '').trim().toLowerCase();
          if (['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(st)) return false;
          const tIn = String(a.timeIn || a.time_in || '').trim();
          const hasRealIn = Boolean(tIn && tIn !== '00:00:00' && tIn !== '00:00' && tIn !== '--' && tIn !== '—');
          const isToday = String(a.shiftDate || a.date || '').includes(todayIso);
          return isToday && hasRealIn && !a.timeOut;
        });

        const evMon = (typeof getStudentEvaluations === 'function' ? getStudentEvaluations() : {})[name] || data.evaluation || {};
        const supScoreMon = evMon.supervisorScore ? Number(evMon.supervisorScore) : null;
        const teachScoreMon = evMon.teacherScore ? Number(evMon.teacherScore) : null;
        const gpaMon = evMon.finalGrade || ((supScoreMon !== null && teachScoreMon !== null) ? ((supScoreMon * 0.6) + (teachScoreMon * 0.4)).toFixed(1) : null);

        return {
          name,
          photo: prof.photo || '',
          lrn,
          strand,
          section,
          schoolYear: resolveTeacherStudentSy(name, null, prof, studentAtt.map(a => a.schoolYear || a.shiftDate || a.date)),
          company,
          hours,
          targetHours,
          pct,
          isClockedInToday,
          status: hours >= 80 ? 'Completed' : (company && company !== 'Unassigned' ? (isClockedInToday ? 'On Duty' : 'Active Placement') : 'Pending Placement')
        };
      });

      const totalStudents = students.length;
      const onDutyCount = students.filter(s => s.isClockedInToday).length;
      const completedCount = students.filter(s => s.hours >= 80).length;
      const placedCount = students.filter(s => s.company && s.company !== 'Unassigned').length;
      const emptyMonitoringMsg = 'No learners assigned to you for monitoring yet.';

      let initialViewMode = 'table';
      try {
        initialViewMode = (typeof localStorage !== 'undefined' ? localStorage.getItem('teacher_monitoring_view_mode') : '') === 'cards' ? 'cards' : 'table';
      } catch (e) {}

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Assigned Monitoring Interns', value: totalStudents.toString(), detail: 'Learners assigned to you', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Active in Host Companies', value: `${placedCount}/${totalStudents}`, detail: 'Industry deployed', icon: 'briefcase', tone: 'info' })}
            ${renderMetricCard({ label: 'Currently On-Site / On Duty', value: onDutyCount.toString(), detail: 'Clocked-in today', icon: 'clock', tone: 'warning' })}
            ${renderMetricCard({ label: '80-Hour Requirement Met', value: `${completedCount}/${totalStudents}`, detail: 'Immersion completed', icon: 'checkmark-circle-outline', tone: 'success' })}
          </div>

          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
              <div>
                <h4 style="margin:0; font-size:17px; font-weight:700; color:#182f4c; display:flex; align-items:center; gap:8px;">
                  <i class="fa-solid fa-location-dot" style="color:#2563eb;"></i> Learner Workplace &amp; Placement Monitoring
                </h4>
                <p class="teacher-muted" style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                  Real-time monitoring of host company deployment, hours progress, and on-site attendance logs for your advisory section.
                </p>
              </div>

              <!-- Top Action Buttons (Matches UI theme) -->
              <div class="teacher-actions-group" style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
                ${!isMonitor ? `
                <button class="btn btn-secondary btn-small" type="button" id="teacherMonitoringAccomplishmentBtn" onclick="window.openTeacherMonitoringAccomplishmentModal()" title="View Accomplishment Reports of Teacher Monitor-Handled Students" style="background:#ffffff; color:#1e293b; border:1px solid #cbd5e1; border-radius:6px; font-weight:600; padding:7px 12px; font-size:14px; display:inline-flex; align-items:center; gap:6px; box-shadow:0 1px 2px rgba(0,0,0,0.04); transition:all 0.2s ease;">
                  <i class="fa-solid fa-award" style="color:#2563eb;"></i> Accomplishment
                </button>
                ` : ''}
                <button class="btn btn-secondary btn-small" type="button" onclick="window.exportTeacherMonitoringRoster()" title="Export Learner Placement Table to CSV" style="background:#ffffff; color:#1e293b; border:1px solid #cbd5e1; border-radius:6px; font-weight:600; padding:7px 12px; font-size:14px; display:inline-flex; align-items:center; gap:6px; box-shadow:0 1px 2px rgba(0,0,0,0.04); transition:all 0.2s ease;">
                  <i class="fa-solid fa-file-csv" style="color:#475569;"></i> Export Roster
                </button>
              </div>
            </div>

            <!-- Toolbar Filters -->
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin:0 0 16px 0; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
              <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:280px; flex-wrap:wrap;">
                <div style="position:relative; flex:1; min-width:220px; display:flex; align-items:center;">
                  <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:12px; color:#94a3b8; font-size:14.5px; pointer-events:none;"></i>
                  <input type="text" id="teacherMonitoringSearch" class="form-input" placeholder="Search learner name or LRN..." oninput="window.filterTeacherMonitoringTable()" style="height:38px; padding-left:34px; padding-right:32px; font-size:14.5px; border-radius:6px; border:1px solid #cbd5e1; width:100%; background:#ffffff;" />
                  <button type="button" id="teacherMonitoringSearchClear" onclick="document.getElementById('teacherMonitoringSearch').value=''; window.filterTeacherMonitoringTable(); this.style.display='none';" style="position:absolute; right:10px; background:transparent; border:none; color:#94a3b8; cursor:pointer; display:none; padding:2px;" title="Clear search">
                    <i class="fa-solid fa-circle-xmark"></i>
                  </button>
                </div>
                <div style="min-width:180px;">
                  <select id="teacherMonitoringCompanyFilter" class="form-input" onchange="window.filterTeacherMonitoringTable()" style="height:38px; font-size:14.5px; border-radius:6px; border:1px solid #cbd5e1; width:100%; background:#ffffff; color:#334155; font-weight:500;">
                    <option value="all">All Partner Companies</option>
                    ${Array.from(new Set(students.map(s => s.company).filter(Boolean))).map(c => `<option value="${sanitizeHTML(c)}">${sanitizeHTML(c)}</option>`).join('')}
                  </select>
                </div>
                <div style="min-width:180px;">
                  <select id="teacherMonitoringStatusFilter" class="form-input" onchange="window.filterTeacherMonitoringTable()" style="height:38px; font-size:14.5px; border-radius:6px; border:1px solid #cbd5e1; width:100%; background:#ffffff; color:#334155; font-weight:500;">
                    <option value="all">All Placement Statuses</option>
                    <option value="On Duty">Currently On Duty</option>
                    <option value="Active Placement">Active Placement</option>
                    <option value="Completed">Completed (80h)</option>
                    <option value="Pending Placement">Pending Placement</option>
                  </select>
                </div>
                <div>
                  ${renderTeacherYearSelect({
                    id: 'teacherMonitoringYearFilter',
                    scopeKey: 'monitoring',
                    items: students,
                    extractCandidates: s => [s.schoolYear],
                    onChange: 'window.filterTeacherMonitoringTable()'
                  })}
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <div style="font-size:13.5px; font-weight:600; color:#64748b; background:#ffffff; padding:6px 12px; border-radius:20px; border:1px solid #e2e8f0; display:inline-flex; align-items:center; gap:5px;">
                  <i class="fa-solid fa-users" style="color:#2563eb;"></i>
                  <span id="teacherMonitoringVisibleCount">${students.length} student${students.length === 1 ? '' : 's'}</span>
                </div>

                <!-- View Mode Switcher -->
                <div class="teacher-view-switcher" style="display:inline-flex; background:#e2e8f0; padding:2px; border-radius:8px; border:1px solid #cbd5e1;">
                  <button type="button" id="btnMonitoringViewTable" onclick="window.setTeacherMonitoringViewMode('table')" title="Switch to Table View" style="border:none; background:${initialViewMode === 'table' ? '#182f4c' : 'transparent'}; color:${initialViewMode === 'table' ? '#ffffff' : '#64748b'}; padding:5px 12px; border-radius:6px; font-size:13.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.15s ease;">
                    <i class="fa-solid fa-table-list"></i> Table
                  </button>
                  <button type="button" id="btnMonitoringViewCards" onclick="window.setTeacherMonitoringViewMode('cards')" title="Switch to Card View" style="border:none; background:${initialViewMode === 'cards' ? '#182f4c' : 'transparent'}; color:${initialViewMode === 'cards' ? '#ffffff' : '#64748b'}; padding:5px 12px; border-radius:6px; font-size:13.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.15s ease;">
                    <i class="fa-solid fa-grip"></i> Cards
                  </button>
                </div>
              </div>
            </div>

            <!-- Table View -->
            <div class="teacher-table-wrap" id="teacherMonitoringTableWrap" style="border:1px solid #e2e8f0; border-radius:10px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,0.04); background:#ffffff; display:${initialViewMode === 'table' ? 'block' : 'none'};">
              <table class="teacher-table" id="teacherMonitoringTable" style="width:100%; border-collapse:collapse; margin-bottom:0;">
                <thead>
                  <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0; text-align:left;">
                    <th style="padding:12px 16px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px;">Learner Intern</th>
                    <th style="padding:12px 14px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px;">Strand &amp; Section</th>
                    <th style="padding:12px 14px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px;">Host Partner Company</th>
                    <th style="padding:12px 14px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px; padding:8px 10px;">Hours Rendered</th>
                    <th style="padding:12px 14px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px; text-align:center;">Placement Status</th>
                    <th style="padding:12px 16px; font-size:13.5px; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.5px; text-align:center;">Action</th>
                  </tr>
                </thead>
                <tbody id="teacherMonitoringTbody">
                  ${!students.length ? `
                    <tr><td colspan="6" style="text-align:center; padding:32px 16px; color:#94a3b8; font-size:15px;"><i class="fa-solid fa-users-slash" style="font-size:24px; margin-bottom:8px; display:block; color:#cbd5e1;"></i>${emptyMonitoringMsg}</td></tr>
                  ` : students.map(s => {
                    const safeName = sanitizeHTML(s.name).replace(/'/g, "\\'");
                    const monVis = matchesYearFilter(getTeacherSavedYear('monitoring'), s.schoolYear);
                    return `
                    <tr data-year="${sanitizeHTML(s.schoolYear).toLowerCase()}" style="border-bottom:1px solid #f1f5f9; transition:background 0.15s ease;${monVis ? '' : ' display:none;'}" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
                      <td style="padding:10px 16px;">
                        <div style="display:flex; align-items:center; gap:12px;">
                          <div class="teacher-student-avatar-container"
                               title="Click to view enlarged profile photo"
                               onclick="window.previewTeacherStudentPhoto('${safeName}')"
                               style="position:relative; width:52px; height:52px; min-width:52px; border-radius:50%; overflow:hidden; border:2px solid rgba(24, 47, 76, 0.18); background:transparent; box-shadow:0 2px 6px rgba(0,0,0,0.06); cursor:pointer; transition:all 0.2s ease; display:flex; align-items:center; justify-content:center; flex-shrink:0;"
                               onmouseover="this.style.transform='scale(1.08)';this.style.borderColor='#182f4c';this.style.boxShadow='0 4px 12px rgba(24,47,76,0.2)';"
                               onmouseout="this.style.transform='scale(1)';this.style.borderColor='rgba(24, 47, 76, 0.18)';this.style.boxShadow='0 2px 6px rgba(0,0,0,0.06)';">
                            <img src="${sanitizeHTML(s.photo || avatarDataUri(s.name, 52))}"
                                 alt="${sanitizeHTML(s.name)}"
                                 style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block; background:transparent; image-rendering:-webkit-optimize-contrast;"
                                 onerror="this.onerror=null;this.src='${avatarDataUri(s.name, 52)}'" />
                            <div style="position:absolute; inset:0; border-radius:50%; background:transparent; transition:background 0.2s ease, opacity 0.2s ease; display:flex; align-items:center; justify-content:center; color:#ffffff; font-size:14.5px; opacity:0;"
                                 onmouseover="this.style.opacity='1';this.style.background='rgba(24,47,76,0.5)';"
                                 onmouseout="this.style.opacity='0';this.style.background='transparent';">
                              <i class="fa-solid fa-magnifying-glass-plus"></i>
                            </div>
                          </div>
                          <div>
                            <span class="monitoring-student-name" style="display:block; font-size:15px; font-weight:700; color:#182f4c; line-height:1.3; cursor:pointer;" onclick="window.openTeacherStudentDossier('${safeName}')" title="Inspect ${safeName}'s dossier">${sanitizeHTML(s.name)}</span>
                            <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(s.lrn || '—')}</span></div>
                          </div>
                        </div>
                      </td>
                      <td style="padding:10px 14px;">
                        <strong style="display:block; color:#1e293b; font-size:14px;">${sanitizeHTML(s.strand)}</strong>
                        <span style="font-size:13px; color:#64748b;">Section ${sanitizeHTML(s.section)}</span>
                      </td>
                      <td style="padding:10px 14px;">
                        <div style="display:flex; align-items:center; gap:6px;">
                          <i class="fa-solid fa-building" style="color:#64748b; font-size:13.5px;"></i>
                          <strong style="color:#1e293b; font-size:14.5px;">${sanitizeHTML(s.company)}</strong>
                        </div>
                      </td>
                      <td style="padding:10px 14px;">
                        <div style="min-width:130px;">
                          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-size:13.5px;">
                            <span style="font-weight:700; color:${s.pct >= 100 ? '#10b981' : '#182f4c'};">${s.hours} / 80h</span>
                            <span style="font-size:13px; font-weight:600; color:#64748b;">${s.pct}%</span>
                          </div>
                          <div style="background:#e2e8f0; border-radius:999px; height:7px; overflow:hidden;">
                            <div style="width:${s.pct}%; background:${s.pct >= 100 ? '#10b981' : '#182f4c'}; height:100%; border-radius:999px; transition:width 0.3s ease;"></div>
                          </div>
                        </div>
                      </td>
                      <td style="padding:10px 14px; text-align:center;">
                        <span class="teacher-badge ${s.status === 'On Duty' ? 'info' : (s.status === 'Completed' ? 'success' : (s.status === 'Pending Placement' ? 'danger' : 'warning'))}" style="display:inline-flex; align-items:center; gap:5px; font-size:13px; font-weight:700; padding:4px 9px; border-radius:20px; text-transform:uppercase; letter-spacing:0.3px;">
                          ${s.status === 'On Duty' ? '<span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#0284c7;"></span>' : ''}
                          ${sanitizeHTML(s.status)}
                        </span>
                      </td>
                      <td style="padding:10px 16px; text-align:center;">
                        <div style="display:inline-flex; align-items:center; gap:6px;">
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.openStudentAttendanceModal('${safeName}', { skipClearanceCheck: true })" title="View Shifts &amp; Daily Time Records" style="padding:4px 8px; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:4px; border-color:#cbd5e1;">
                            <i class="fa-solid fa-clock" style="color:#2563eb;"></i> Shifts
                          </button>
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.openTeacherStudentDossier('${safeName}')" title="Inspect Full Dossier" style="padding:4px 8px; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:4px; border-color:#cbd5e1;">
                            <i class="fa-solid fa-id-card" style="color:#182f4c;"></i> Dossier
                          </button>
                          ${!isMonitor ? (() => {
                            const monLock = getTeacherEvaluationLockState(s.name);
                            if (monLock.locked) {
                              return `
                                <button class="btn btn-secondary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="${sanitizeHTML('Locked: ' + monLock.missing.join(', '))}" style="padding:4px 8px; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:4px; opacity:0.78;">
                                  <i class="fa-solid fa-lock"></i> Locked
                                </button>
                              `;
                            }
                            return `
                              <button class="btn btn-primary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="Evaluate &amp; Give Feedback to Learner" style="padding:4px 8px; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:4px; background:#059669; border-color:#059669; color:#fff;">
                                <i class="fa-solid fa-clipboard-check"></i> Evaluate &amp; Feedback
                              </button>
                            `;
                          })() : ''}
                        </div>
                      </td>
                    </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Card View Grid Container -->
            <div id="teacherMonitoringCardsGrid" style="display:${initialViewMode === 'cards' ? 'grid' : 'none'}; grid-template-columns:repeat(auto-fill, minmax(330px, 1fr)); gap:16px;">
              ${!students.length ? `
                <div style="grid-column:1/-1; text-align:center; padding:48px 16px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; color:#94a3b8; font-size:15.5px;">
                  <i class="fa-solid fa-users-slash" style="font-size:32px; margin-bottom:10px; display:block; color:#cbd5e1;"></i>
                  ${emptyMonitoringMsg}
                </div>
              ` : students.map(s => {
                const safeName = sanitizeHTML(s.name).replace(/'/g, "\\'");
                const monCardVis = matchesYearFilter(getTeacherSavedYear('monitoring'), s.schoolYear);
                return `
                <div class="teacher-monitoring-card" 
                     data-student-name="${sanitizeHTML(s.name)}" 
                     data-company="${sanitizeHTML(s.company)}" 
                     data-status="${sanitizeHTML(s.status)}"
                     data-year="${sanitizeHTML(s.schoolYear).toLowerCase()}"
                     style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px; box-shadow:0 2px 6px rgba(0,0,0,0.04); transition:transform 0.2s ease, box-shadow 0.2s ease; display:${monCardVis ? 'flex' : 'none'}; flex-direction:column; justify-content:space-between;"
                     onmouseover="this.style.transform='translateY(-3px)';this.style.boxShadow='0 10px 24px -4px rgba(24,47,76,0.12)';"
                     onmouseout="this.style.transform='translateY(0)';this.style.boxShadow='0 2px 6px rgba(0,0,0,0.04)';">
                  <div>
                    <!-- Top row: Avatar + Name + Placement badge -->
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:14px;">
                      <div style="display:flex; align-items:center; gap:12px;">
                        <div class="teacher-student-avatar-container"
                             title="Click to view full photo of ${sanitizeHTML(s.name)}"
                             onclick="window.previewTeacherStudentPhoto('${safeName}')"
                             style="position:relative; width:64px; height:64px; min-width:64px; border-radius:50%; overflow:hidden; border:2.5px solid rgba(24, 47, 76, 0.2); background:transparent; box-shadow:0 3px 8px rgba(0,0,0,0.08); cursor:pointer; transition:all 0.2s ease; display:flex; align-items:center; justify-content:center; flex-shrink:0;"
                             onmouseover="this.style.transform='scale(1.08)';this.style.borderColor='#182f4c';this.style.boxShadow='0 6px 16px rgba(24,47,76,0.25)';"
                             onmouseout="this.style.transform='scale(1)';this.style.borderColor='rgba(24, 47, 76, 0.2)';this.style.boxShadow='0 3px 8px rgba(0,0,0,0.08)';">
                          <img src="${sanitizeHTML(s.photo || avatarDataUri(s.name, 64))}"
                               alt="${sanitizeHTML(s.name)}"
                               style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block; background:transparent; image-rendering:-webkit-optimize-contrast;"
                               onerror="this.onerror=null;this.src='${avatarDataUri(s.name, 64)}'" />
                          <div style="position:absolute; inset:0; border-radius:50%; background:transparent; transition:background 0.2s ease, opacity 0.2s ease; display:flex; align-items:center; justify-content:center; color:#ffffff; font-size:15.5px; opacity:0;"
                               onmouseover="this.style.opacity='1';this.style.background='rgba(24,47,76,0.5)';"
                               onmouseout="this.style.opacity='0';this.style.background='transparent';">
                            <i class="fa-solid fa-magnifying-glass-plus"></i>
                          </div>
                        </div>
                        <div>
                          <span class="monitoring-card-student-name" style="display:block; font-size:16px; font-weight:700; color:#182f4c; line-height:1.3; cursor:pointer;" onclick="window.openTeacherStudentDossier('${safeName}')" title="Inspect dossier">${sanitizeHTML(s.name)}</span>
                          <div style="margin-top:2px;">
                            <code style="font-size:13px; font-weight:600; color:#182f4c; background:rgba(24,47,76,0.06); padding:2px 6px; border-radius:4px; border:1px solid rgba(24,47,76,0.12); font-family:monospace;">${sanitizeHTML(s.lrn)}</code>
                          </div>
                          <div style="font-size:13.5px; color:#64748b; margin-top:3px;">
                            ${sanitizeHTML(s.strand)} &bull; Sec. ${sanitizeHTML(s.section)}
                          </div>
                        </div>
                      </div>
                      <span class="teacher-badge ${s.status === 'On Duty' ? 'info' : (s.status === 'Completed' ? 'success' : (s.status === 'Pending Placement' ? 'danger' : 'warning'))}" style="font-size:12.5px; font-weight:700; padding:3px 8px; border-radius:20px; text-transform:uppercase; letter-spacing:0.3px; white-space:nowrap;">
                        ${s.status === 'On Duty' ? '<span style="display:inline-block; width:5px; height:5px; border-radius:50%; background:#0284c7; margin-right:3px;"></span>' : ''}
                        ${sanitizeHTML(s.status)}
                      </span>
                    </div>

                    <!-- Middle section: Host Partner + Today status -->
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; margin-bottom:12px;">
                      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-size:14px;">
                        <span style="color:#64748b; font-weight:500;"><i class="fa-solid fa-building" style="margin-right:5px; color:#2563eb;"></i>Host Partner:</span>
                        <strong style="color:#1e293b; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${sanitizeHTML(s.company)}</strong>
                      </div>
                      <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px;">
                        <span style="color:#64748b; font-weight:500;"><i class="fa-solid fa-calendar-day" style="margin-right:5px; color:#2563eb;"></i>Today's Shift:</span>
                        <span>
                          ${s.isClockedInToday
                            ? '<span style="color:#059669; font-weight:600;"><i class="fa-solid fa-circle" style="font-size:7px; margin-right:3px;"></i>On Duty Today</span>'
                            : '<span style="color:#94a3b8;"><i class="fa-regular fa-circle" style="font-size:7px; margin-right:3px;"></i>Off Duty</span>'}
                        </span>
                      </div>
                    </div>

                    <!-- Hours Rendered Progress -->
                    <div style="margin-bottom:16px;">
                      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; font-size:13.5px;">
                        <span style="color:#64748b; font-weight:600;"><i class="fa-solid fa-clock" style="margin-right:4px; color:#182f4c;"></i>Hours Rendered</span>
                        <span style="font-weight:700; color:${s.pct >= 100 ? '#10b981' : '#182f4c'};">${s.hours} / 80h <span style="font-size:13px; font-weight:500; color:#64748b;">(${s.pct}%)</span></span>
                      </div>
                      <div style="background:#e2e8f0; border-radius:999px; height:8px; overflow:hidden;">
                        <div style="width:${s.pct}%; background:${s.pct >= 100 ? 'linear-gradient(90deg, #10b981, #059669)' : 'linear-gradient(90deg, #182f4c, #2563eb)'}; height:100%; border-radius:999px; transition:width 0.3s ease;"></div>
                      </div>
                    </div>
                  </div>

                  <!-- Footer Buttons -->
                  <div style="display:flex; gap:8px; border-top:1px solid #f1f5f9; padding-top:12px;">
                    <button class="btn btn-secondary btn-small" type="button" onclick="window.openStudentAttendanceModal('${safeName}', { skipClearanceCheck: true })" title="View Shifts &amp; Attendance" style="flex:1; justify-content:center; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:5px; padding:6px 8px; border-color:#cbd5e1;">
                      <i class="fa-solid fa-clock" style="color:#2563eb;"></i> Shifts
                    </button>
                    <button class="btn btn-secondary btn-small" type="button" onclick="window.openTeacherStudentDossier('${safeName}')" title="Inspect Full Dossier" style="flex:1; justify-content:center; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:5px; padding:6px 8px; border-color:#cbd5e1;">
                      <i class="fa-solid fa-id-card" style="color:#182f4c;"></i> Dossier
                    </button>
                    ${!isMonitor ? (() => {
                      const cardLock = getTeacherEvaluationLockState(s.name);
                      if (cardLock.locked) {
                        return `
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="${sanitizeHTML('Locked: ' + cardLock.missing.join(', '))}" style="flex:1.2; justify-content:center; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:5px; padding:6px 8px; opacity:0.78;">
                            <i class="fa-solid fa-lock"></i> Locked
                          </button>
                        `;
                      }
                      return `
                        <button class="btn btn-primary btn-small" type="button" onclick="window.openTeacherEvaluationModal('${safeName}')" title="Evaluate &amp; Give Feedback to Learner" style="flex:1.2; justify-content:center; font-size:13.5px; font-weight:600; display:inline-flex; align-items:center; gap:5px; padding:6px 8px; background:#059669; border-color:#059669; color:#fff;">
                          <i class="fa-solid fa-clipboard-check"></i> Evaluate &amp; Feedback
                        </button>
                      `;
                    })() : ''}
                  </div>
                </div>
                `;
              }).join('')}
            </div>
          </article>
        </section>
      `;

      return renderSectionShell('Monitoring', sectionData.intro || '', content);
    }

    case 'Student Portal Accounts': {
      const allStudentNames = getTeacherAdvisoryStudentNames();
      let liveUsers = [];
      try {
        liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {}

      const students = allStudentNames.map(name => {
        const data = studentProfiles[name] || {};
        const matched = liveUsers.find(u => (u.fullName || u.full_name) === name);
        const hasAccount = !!matched || !!data.portalAccount;
        return {
          name,
          lrn: matched?.lrn || data.profile?.lrn || '123456789011',
          track: matched?.track || data.profile?.track || 'TVL-ICT',
          section: matched?.section || data.profile?.section || 'A',
          schoolYear: resolveTeacherStudentSy(name, matched, data.profile),
          email: matched?.email || data.profile?.email || `${name.toLowerCase().replace(/\s+/g, '.')}@tshs.edu.ph`,
          hasAccount,
          accountStatus: hasAccount ? 'Active' : 'No Account'
        };
      });

      const totalStudents = students.length;
      const haveAccount = students.filter(s => s.hasAccount).length;
      const noAccount = totalStudents - haveAccount;
      if (typeof window !== 'undefined') {
        window.filterTeacherPortalAccounts = function() {
          const yearEl = document.getElementById('teacherAccountYearFilter');
          const yVal = (yearEl?.value || getTeacherSavedYear('portal_accounts')).toLowerCase().trim();
          if (yearEl) setTeacherSavedYear('portal_accounts', yearEl.value);
          const q = (document.getElementById('teacherAccountSearch')?.value || '').toLowerCase().trim();
          document.querySelectorAll('#teacherPortalAccountsTbody tr.teacher-account-row').forEach(tr => {
            const ry = (tr.getAttribute('data-year') || '').toLowerCase();
            const rt = (tr.textContent || '').toLowerCase();
            tr.style.display = ((!q || rt.includes(q)) && matchesYearFilter(yVal, ry)) ? '' : 'none';
          });
        };
      }
      const savedAccountYear = getTeacherSavedYear('portal_accounts');

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Total Students', value: totalStudents.toString(), detail: 'In advisory', icon: 'users', tone: 'primary' })}
            ${renderMetricCard({ label: 'Have Account', value: haveAccount.toString(), detail: 'Active access', icon: 'checkmark-circle-outline', tone: 'success' })}
            ${renderMetricCard({ label: 'No Account Yet', value: noAccount.toString(), detail: 'Need creation', icon: 'user', tone: 'warning' })}
          </div>

          <article class="teacher-card">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <h4>Student Security Accounts</h4>
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <input id="teacherAccountSearch" class="form-input" type="text" placeholder="Search account..." oninput="window.filterTeacherPortalAccounts()" style="height:36px; min-width:190px; font-size:14px;" />
                ${renderTeacherYearSelect({
                  id: 'teacherAccountYearFilter',
                  scopeKey: 'portal_accounts',
                  items: students,
                  extractCandidates: s => [s.schoolYear],
                  onChange: 'window.filterTeacherPortalAccounts()',
                  extraStyle: 'height:36px;'
                })}
              </div>
            </div>
            <div class="teacher-table-wrap">
              <table class="teacher-table">
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>Track</th>
                    <th>Section</th>
                    <th>Email</th>
                    <th>Portal Access</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody id="teacherPortalAccountsTbody">
                  ${students.map(student => `
                    <tr class="teacher-account-row" data-year="${sanitizeHTML(student.schoolYear).toLowerCase()}" ${matchesYearFilter(savedAccountYear, student.schoolYear) ? '' : 'style="display:none;"'}>
                      <td>
                        <strong>${sanitizeHTML(student.name)}</strong>
                        <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(student.lrn || '—')}</span></div>
                      </td>
                      <td>${sanitizeHTML(student.track)}</td>
                      <td>${sanitizeHTML(student.section)}</td>
                      <td>${sanitizeHTML(student.email)}</td>
                      <td><span class="teacher-badge ${student.accountStatus === 'Active' ? 'success' : 'danger'}">${sanitizeHTML(student.accountStatus)}</span></td>
                      <td>
                        <div class="teacher-actions-inline">
                          ${!student.hasAccount ? `
                            <button class="btn btn-primary btn-small" type="button" onclick="window.createStudentAccount('${sanitizeHTML(student.name)}')">Create Account</button>
                          ` : `
                            <button class="btn btn-secondary btn-small" type="button" onclick="window.resetStudentPassword('${sanitizeHTML(student.name)}')">Reset Password</button>
                          `}
                          <button class="btn btn-danger btn-small" type="button" onclick="window.confirmDeleteStudentAccount('${sanitizeHTML(student.name)}')" title="Delete Student & Account" style="background:#dc2626; color:#ffffff; border-color:#dc2626;">
                            <i class="fa-solid fa-trash-can"></i> Delete Account
                          </button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('Student Portal Accounts', sectionData.intro || '', content);
    }

    case 'Company Change Requests': {
      let liveUsers = [];
      try {
        liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
          String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
        );
      } catch (e) {
        liveUsers = [];
      }
      const transferRequests = getTransferRequests().filter(r => hasStudentAccount(r.studentName, liveUsers));
      const pending = transferRequests.filter(r => r.status === 'Pending').length;
      const approved = transferRequests.filter(r => r.status === 'Approved').length;
      const rejected = transferRequests.filter(r => r.status === 'Rejected').length;
      if (typeof window !== 'undefined') {
        window.filterTeacherTransfers = function() {
          const yearEl = document.getElementById('teacherTransferYearFilter');
          const yVal = (yearEl?.value || getTeacherSavedYear('transfers')).toLowerCase().trim();
          if (yearEl) setTeacherSavedYear('transfers', yearEl.value);
          const q = (document.getElementById('teacherTransferSearch')?.value || '').toLowerCase().trim();
          document.querySelectorAll('#teacherTransferQueueTbody tr.teacher-transfer-row').forEach(tr => {
            const ry = (tr.getAttribute('data-year') || '').toLowerCase();
            const rt = (tr.textContent || '').toLowerCase();
            tr.style.display = ((!q || rt.includes(q)) && matchesYearFilter(yVal, ry)) ? '' : 'none';
          });
        };
      }
      const savedTransferYear = getTeacherSavedYear('transfers');

      const content = `
        <section class="teacher-grid">
          <div class="teacher-dashboard-metrics">
            ${renderMetricCard({ label: 'Total Pending', value: pending.toString(), detail: 'Awaiting review', icon: 'clock', tone: 'warning' })}
            ${renderMetricCard({ label: 'Approved', value: approved.toString(), detail: 'Transfers completed', icon: 'checkmark-circle-outline', tone: 'success' })}
            ${renderMetricCard({ label: 'Rejected', value: rejected.toString(), detail: 'Denied requests', icon: 'circle-xmark', tone: 'danger' })}
          </div>

          <article class="teacher-card">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <h4>Transfer Request Queue</h4>
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <input id="teacherTransferSearch" class="form-input" type="text" placeholder="Search transfer..." oninput="window.filterTeacherTransfers()" style="height:36px; min-width:190px; font-size:14px;" />
                ${renderTeacherYearSelect({
                  id: 'teacherTransferYearFilter',
                  scopeKey: 'transfers',
                  items: transferRequests,
                  extractCandidates: req => [req.schoolYear, req.createdAt, studentProfiles[req.studentName]?.profile?.schoolYear],
                  onChange: 'window.filterTeacherTransfers()',
                  extraStyle: 'height:36px;'
                })}
              </div>
            </div>
            <div class="teacher-table-wrap">
              <table class="teacher-table">
                <thead>
                  <tr>
                    <th>Student Intern</th>
                    <th>Current Company</th>
                    <th>Requested Company</th>
                    <th>Reason</th>
                    <th>Justification</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody id="teacherTransferQueueTbody">
                  ${transferRequests.length > 0 ? transferRequests.slice().reverse().map(req => {
                    const trYear = resolveTeacherStudentSy(req.studentName, null, null, [req.schoolYear, req.createdAt]);
                    const trVisible = matchesYearFilter(savedTransferYear, trYear);
                    return `
                    <tr class="teacher-transfer-row" data-year="${sanitizeHTML(trYear).toLowerCase()}" ${trVisible ? '' : 'style="display:none;"'}>
                      <td><strong>${sanitizeHTML(req.studentName || 'Unknown')}</strong></td>
                      <td>${sanitizeHTML(req.currentCompany || 'N/A')}</td>
                      <td><strong>${sanitizeHTML(req.newCompany || 'N/A')}</strong></td>
                      <td>${sanitizeHTML(req.reason || 'Location')}</td>
                      <td>${sanitizeHTML((req.justification || 'Commute').substring(0, 40))}...</td>
                      <td><span class="teacher-badge ${req.status === 'Approved' ? 'success' : req.status === 'Rejected' ? 'danger' : 'warning'}">${sanitizeHTML(req.status)}</span></td>
                      <td>
                        <div class="teacher-actions-inline">
                          ${req.status === 'Pending' ? `
                            <button class="btn btn-primary btn-small" type="button" onclick="window.approveTransferRequest('${req.id}')">Approve</button>
                            <button class="btn btn-secondary btn-small" type="button" onclick="window.rejectTransferRequest('${req.id}')">Reject</button>
                          ` : '<span class="text-xs text-slate-500">Processed</span>'}
                        </div>
                      </td>
                    </tr>
                  `; }).join('') : '<tr><td colspan="7" class="text-center text-slate-500" style="padding:18px;">No transfer requests yet</td></tr>'}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('Company Change Requests', sectionData.intro || '', content);
    }

    case 'Announcements': {
      const posts = getAnnouncementsForRole('teacher');
      const sentPosts = Array.isArray(window.__teacherSentAnnouncements) ? window.__teacherSentAnnouncements : [];
      const urgentCount = posts.filter(p => String(p.priority || '').toLowerCase().includes('urgent')).length;

      const content = `
        <div class="teacher-announcements-hub">
          <article class="tah-hero-card">
            <div class="tah-hero-left">
              <div class="tah-hero-icon" aria-hidden="true">
                <i class="fa-solid fa-bullhorn"></i>
              </div>
              <div>
                <h4 class="tah-hero-title">Broadcast &amp; Announcements Hub</h4>
                <p class="tah-hero-sub">Publish targeted advisories to your designated immersion students with real-time delivery and read tracking.</p>
                <div class="tah-hero-stats">
                  <span class="tah-mini-pill"><i class="fa-solid fa-paper-plane" style="color:var(--c-info, #2563eb);"></i> ${sentPosts.length} Sent</span>
                  <span class="tah-mini-pill"><i class="fa-solid fa-inbox" style="color:var(--c-success, #16a34a);"></i> ${posts.length} System Notices</span>
                  ${urgentCount > 0 ? `<span class="tah-mini-pill" style="color:var(--c-danger-text, #dc2626); background:var(--c-danger-bg, #fef2f2); border-color:var(--c-danger-border, #fecaca);"><i class="fa-solid fa-triangle-exclamation"></i> ${urgentCount} Urgent</span>` : ''}
                </div>
              </div>
            </div>
            <button class="btn btn-primary" type="button" onclick="window.showTeacherAnnouncementComposer()" style="display:inline-flex; align-items:center; gap:7px; padding:10px 18px; border-radius:9px; font-weight:700; flex-shrink:0;">
              <i class="fa-solid fa-plus"></i> Create Announcement
            </button>
          </article>

          <!-- Announcements Sent by Teacher -->
          <article class="tah-card">
            <div class="tah-card-header">
              <h4 class="tah-card-title">
                <i class="fa-solid fa-paper-plane" style="color:var(--c-info, #2563eb);"></i>
                Announcements Sent by You
              </h4>
              <span class="tah-count-pill">${sentPosts.length}</span>
            </div>
            ${!sentPosts.length ? `
              <div class="tah-empty-state">
                <div class="tah-empty-icon"><i class="fa-solid fa-bullhorn"></i></div>
                <h5 class="tah-empty-title">No announcements published yet</h5>
                <p class="tah-empty-sub">Share important reminders, orientation schedules, or company updates with your immersion learners.</p>
                <button class="btn btn-secondary btn-small" type="button" onclick="window.showTeacherAnnouncementComposer()" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                  <i class="fa-solid fa-plus"></i> Create Announcement
                </button>
              </div>
            ` : `
              <div class="teacher-table-wrap">
                <table class="teacher-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Target Audience</th>
                      <th>Priority</th>
                      <th>Date Sent</th>
                      <th>Read Progress</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${sentPosts.map(sp => {
                      const totalRec = Number(sp.totalRecipients || sp.total_recipients || 0);
                      const readRec = Number(sp.readCount || sp.read_count || 0);
                      const pct = totalRec > 0 ? Math.round((readRec / totalRec) * 100) : 100;
                      const dateStr = sp.createdAt ? new Date(sp.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent';
                      const safeImg = sp.imageData && String(sp.imageData).startsWith('data:image/') ? sp.imageData : '';
                      return `
                        <tr style="cursor:pointer;" onclick="window.openAnnouncementPopoutModal && window.openAnnouncementPopoutModal(${Number(sp.id)})">
                          <td>
                            <div style="display:flex; align-items:flex-start; gap:10px;">
                              ${safeImg ? `<img src="${safeImg}" alt="Attachment" style="width:46px; height:46px; object-fit:cover; border-radius:6px; border:1px solid var(--c-border, #cbd5e1); flex-shrink:0;" />` : ''}
                              <div>
                                <strong>${sanitizeHTML(sp.title)}</strong>
                                ${safeImg ? `<span class="teacher-badge info" style="font-size:11.5px; margin-left:6px;"><i class="fa-regular fa-image"></i> Image</span>` : ''}
                                <br><span style="font-size:13.5px; color:var(--c-text-muted, #64748b);">${sanitizeHTML((sp.message || '').substring(0, 60))}${sp.message && sp.message.length > 60 ? '...' : ''}</span>
                              </div>
                            </div>
                          </td>
                          <td><span class="teacher-badge info" style="font-size:13px;">${sanitizeHTML(sp.audience || 'Designated Students')}</span></td>
                          <td><span class="teacher-badge ${sp.priority === 'Urgent Alert' ? 'danger' : sp.priority === 'Important Reminder' ? 'warning' : 'info'}" style="font-size:13px;">${sanitizeHTML(sp.priority || 'General Notice')}</span></td>
                          <td style="font-size:14px; color:var(--c-text-muted, #64748b);">${dateStr}</td>
                          <td>
                            <div style="display:flex; align-items:center; gap:8px;">
                              <div style="flex:1; background:var(--c-border, #e2e8f0); border-radius:4px; height:8px; min-width:60px; overflow:hidden;">
                                <div style="width:${pct}%; background:#10b981; height:100%;"></div>
                              </div>
                              <span style="font-size:13.5px; font-weight:600; color:var(--c-text-body, #334155);">${readRec}/${totalRec} (${pct}%)</span>
                            </div>
                          </td>
                          <td><span class="teacher-badge success" style="font-size:13px;">${sanitizeHTML(sp.status || 'Published')}</span></td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </article>

          <!-- System / Admin Announcements Received -->
          <article class="tah-card">
            <div class="tah-card-header">
              <h4 class="tah-card-title">
                <i class="fa-solid fa-inbox" style="color:var(--c-text-muted, #64748b);"></i>
                System Notices &amp; School Updates
              </h4>
              <span class="tah-count-pill">${posts.length}</span>
            </div>
            ${!posts.length ? `
              <div class="tah-empty-state">
                <div class="tah-empty-icon"><i class="fa-solid fa-inbox"></i></div>
                <h5 class="tah-empty-title">No system announcements yet</h5>
                <p class="tah-empty-sub">School-wide updates and notices for teachers will appear here when published.</p>
              </div>
            ` : `
              <div class="tah-notice-list">
                ${posts.map((item) => {
                  const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';
                  const prioLower = String(item.priority || 'General Notice').toLowerCase();
                  const prioClass = prioLower.includes('urgent') ? 'is-urgent' : prioLower.includes('important') ? 'is-important' : '';
                  const badgeTone = prioLower.includes('urgent') ? 'danger' : prioLower.includes('important') ? 'warning' : 'info';
                  const dateLabel = item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent';
                  return `
                    <div class="tah-notice-item ${prioClass}" onclick="window.openAnnouncementPopoutModal && window.openAnnouncementPopoutModal(${Number(item.id)})">
                      <div class="tah-notice-top">
                        <h5 class="tah-notice-title">${sanitizeHTML(item.title)}</h5>
                        <span class="teacher-badge ${badgeTone}" style="font-size:12.5px; padding:3px 10px;">${sanitizeHTML(item.priority || 'General Notice')}</span>
                      </div>
                      <p class="tah-notice-body">${sanitizeHTML(item.message || item.detail || '')}</p>
                      ${safeImg ? `<div style="margin:0 0 12px 0;"><img src="${safeImg}" alt="Announcement image" style="max-width:280px; max-height:160px; border-radius:8px; border:1px solid var(--c-border, #e2e8f0); object-fit:cover; display:block;" /></div>` : ''}
                      <div class="tah-notice-footer">
                        <div class="tah-notice-meta-group">
                          <span><i class="fa-regular fa-calendar" style="margin-right:4px;"></i>${sanitizeHTML(dateLabel)}</span>
                          <span>&bull;</span>
                          <span><i class="fa-solid fa-users" style="margin-right:4px;"></i>Target: <strong>${sanitizeHTML(item.audience || 'Everyone')}</strong></span>
                        </div>
                        <span class="tah-notice-cta">View Notice <i class="fa-solid fa-chevron-right" style="font-size:11px;"></i></span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </article>
        </div>
      `;
      return renderSectionShell('Announcements', sectionData.intro || '', content);
    }


    case 'Notifications': {
      const items = getTeacherLiveNotifications();
      const unreadCount = items.filter(i => i.unread).length;

      const content = `
        <section class="teacher-grid">
          <article class="teacher-card full-width">
            <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <h4>Live Advisory & System Notifications</h4>
                <p class="teacher-muted" style="margin:2px 0 0 0; font-size:14.5px;">Review and manage real-time immersion alerts.</p>
              </div>
              <div class="teacher-actions-inline" style="display:flex; gap:8px;">
                <button class="btn btn-primary" type="button" onclick="window.openAllNotificationsModal()">
                  <i class="fa-solid fa-window-restore"></i> Open Full Notification Center
                </button>
                <button class="btn btn-secondary" type="button" onclick="window.markAllNotifsReadFromModal(); if(window.renderWorkspace) window.renderWorkspace();">
                  <i class="fa-solid fa-check-double"></i> Mark All as Read
                </button>
              </div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; padding:12px 16px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:14px; flex-wrap:wrap; gap:10px;">
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:600; font-size:15px; margin:0; user-select:none;">
                <input type="checkbox" id="teacherPageSelectAllNotifs" onchange="document.querySelectorAll('.teacher-notif-page-checkbox').forEach(cb => cb.checked = this.checked); const count = document.querySelectorAll('.teacher-notif-page-checkbox:checked').length; document.getElementById('teacherPageSelectedCount').textContent = count; document.getElementById('teacherPageMarkReadBtn').disabled = count === 0;" style="width:17px; height:17px; cursor:pointer;" />
                <span>Select All (<span id="teacherPageSelectedCount">0</span> selected)</span>
              </label>
              <button type="button" class="btn btn-primary btn-small" id="teacherPageMarkReadBtn" disabled onclick="
                const checked = Array.from(document.querySelectorAll('.teacher-notif-page-checkbox:checked'));
                const ids = checked.map(cb => cb.dataset.id).filter(Boolean);
                if (ids.length && window.setTeacherNotificationReadState) {
                  window.setTeacherNotificationReadState(ids, true);
                  showToast('Marked ' + ids.length + ' notification(s) as read.', 'success');
                  if (window.renderWorkspace) window.renderWorkspace();
                }
              " style="display:flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-envelope-open"></i> Mark Selected as Read
              </button>
            </div>

            <div class="teacher-notifs-stack" style="display:flex; flex-direction:column; gap:12px;">
              ${items.length > 0 ? items.map((item) => `
                <article class="teacher-card teacher-notification-card ${sanitizeHTML(item.type || 'info')}" style="display:flex; align-items:flex-start; gap:14px; padding:16px; border-left:4px solid ${item.type === 'warning' ? '#f59e0b' : item.type === 'success' ? '#10b981' : '#3b82f6'}; background:${item.unread ? '#ffffff' : '#f8fafc'};">
                  <div style="padding-top:2px;">
                    <input type="checkbox" class="teacher-notif-page-checkbox" data-id="${item.id}" onchange="
                      const count = document.querySelectorAll('.teacher-notif-page-checkbox:checked').length;
                      const all = document.querySelectorAll('.teacher-notif-page-checkbox').length;
                      document.getElementById('teacherPageSelectedCount').textContent = count;
                      document.getElementById('teacherPageMarkReadBtn').disabled = count === 0;
                      const sa = document.getElementById('teacherPageSelectAllNotifs');
                      if (sa) { sa.checked = count > 0 && count === all; sa.indeterminate = count > 0 && count < all; }
                    " style="width:17px; height:17px; cursor:pointer;" />
                  </div>
                  <div style="flex:1;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:4px;">
                      <div style="display:flex; align-items:center; gap:8px;">
                        <h4 style="margin:0; font-size:16px;">${sanitizeHTML(item.title)}</h4>
                        <span class="teacher-badge ${item.tone || 'info'}" style="font-size:13px; text-transform:capitalize; padding:1px 8px;">${sanitizeHTML(item.category || 'alert')}</span>
                      </div>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:13.5px; color:#94a3b8;"><i class="fa-regular fa-clock"></i> ${sanitizeHTML(item.time || 'Today')}</span>
                        <span class="teacher-badge ${item.unread ? 'warning' : 'success'}">${item.unread ? 'Unread' : 'Read'}</span>
                      </div>
                    </div>
                    <p style="margin:4px 0 10px 0; font-size:15px; color:#475569;">${sanitizeHTML(item.detail || item.description || '')}</p>
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      ${item.category ? `
                        <button class="btn btn-secondary btn-small" type="button" onclick="window.handleNotificationItemClick('${item.category}')">
                          <i class="fa-solid fa-arrow-up-right-from-square"></i> Open Section
                        </button>
                      ` : '<span></span>'}
                      ${item.unread ? `
                        <button class="btn btn-secondary btn-small" type="button" onclick="
                          if (window.setTeacherNotificationReadState) {
                            window.setTeacherNotificationReadState(['${item.id}'], true);
                            showToast('Notification marked as read.', 'success');
                            if (window.renderWorkspace) window.renderWorkspace();
                          }
                        ">
                          <i class="fa-solid fa-check"></i> Mark Read
                        </button>
                      ` : '<span style="color:#10b981; font-weight:600; font-size:13.5px;"><i class="fa-solid fa-circle-check"></i> Read</span>'}
                    </div>
                  </div>
                </article>
              `).join('') : `
                <article class="teacher-card full-width" style="text-align:center; padding:32px;">
                  <i class="fa-solid fa-bell-slash" style="font-size:36px; color:#94a3b8; margin-bottom:12px;"></i>
                  <p style="font-weight:600; margin:0;">No Active Notifications</p>
                  <p class="teacher-muted" style="margin:4px 0 16px 0;">All notification categories have been disabled in your Settings.</p>
                  <button class="btn btn-primary btn-small" onclick="window.navigateToSection('Settings')">Manage Preferences</button>
                </article>
              `}
            </div>
          </article>
        </section>
      `;
      return renderSectionShell('Notifications', sectionData.intro || '', content);
    }

    case 'Settings': {
      const prefs = getTeacherNotificationPreferences();

      const content = `
        <section class="teacher-grid">
          ${renderThemeSettingsCard({ cardClass: 'teacher-card' })}
          <article class="teacher-card">
            <h4>Change Account Password</h4>
            <form id="teacherPasswordForm" class="teacher-form space-y-3">
              <div>
                <label style="font-size:14.5px; font-weight:600;">Current Password</label>
                <input id="teacherCurrentPassword" type="password" class="form-input" placeholder="Enter current password" required />
              </div>
              <div>
                <label style="font-size:14.5px; font-weight:600;">New Password (Min 8 chars)</label>
                <input id="teacherNewPassword" type="password" class="form-input" minlength="8" placeholder="Minimum 8 characters" required />
              </div>
              <div>
                <label style="font-size:14.5px; font-weight:600;">Confirm New Password</label>
                <input id="teacherConfirmPassword" type="password" class="form-input" minlength="8" placeholder="Confirm new password" required />
              </div>
              <button class="btn btn-primary" type="submit"><i class="fa-solid fa-key"></i> Update Password in Database</button>
            </form>
          </article>
          <article class="teacher-card">
            <h4>Notification Preferences</h4>
            <p class="teacher-muted" style="margin:0 0 12px 0; font-size:14.5px;">Toggle notification types to dynamically control the top right notification bell badge and system alerts.</p>
            <ul class="teacher-list">
              <li style="display:flex; justify-content:space-between; align-items:center; padding:12px 14px; border-bottom:1px solid #f1f5f9; border-radius:8px; background:#f8fafc; margin-bottom:8px;">
                <div>
                  <strong>Document Upload Alerts</strong>
                  <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">Receive instant alerts when students upload compliance files</p>
                </div>
                <input type="checkbox" id="prefDoc" ${prefs.documents !== false ? 'checked' : ''} onchange="window.saveTeacherPreferences(true)" style="width:20px; height:20px; cursor:pointer; accent-color:#2563eb;" />
              </li>
              <li style="display:flex; justify-content:space-between; align-items:center; padding:12px 14px; border-bottom:1px solid #f1f5f9; border-radius:8px; background:#f8fafc; margin-bottom:8px;">
                <div>
                  <strong>Daily Shift Attendance Alerts</strong>
                  <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">Receive alerts for active student clock-ins and absences</p>
                </div>
                <input type="checkbox" id="prefAtt" ${prefs.attendance !== false ? 'checked' : ''} onchange="window.saveTeacherPreferences(true)" style="width:20px; height:20px; cursor:pointer; accent-color:#2563eb;" />
              </li>
              <li style="display:flex; justify-content:space-between; align-items:center; padding:12px 14px; border-bottom:1px solid #f1f5f9; border-radius:8px; background:#f8fafc; margin-bottom:8px;">
                <div>
                  <strong>Evaluation Reminders</strong>
                  <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">Reminders for grading deadlines and clearance completion</p>
                </div>
                <input type="checkbox" id="prefEval" ${prefs.evaluations !== false ? 'checked' : ''} onchange="window.saveTeacherPreferences(true)" style="width:20px; height:20px; cursor:pointer; accent-color:#2563eb;" />
              </li>
            </ul>
            <button class="btn btn-secondary" type="button" onclick="window.saveTeacherPreferences(false)" style="margin-top:12px;"><i class="fa-solid fa-floppy-disk"></i> Save Notification Preferences</button>
          </article>
        </section>
      `;

      setTimeout(() => {
        const form = document.getElementById('teacherPasswordForm');
        if (form) {
          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const cur = document.getElementById('teacherCurrentPassword')?.value?.trim();
            const n1 = document.getElementById('teacherNewPassword')?.value?.trim();
            const n2 = document.getElementById('teacherConfirmPassword')?.value?.trim();

            if (!cur || !n1 || !n2) {
              showToast('Please fill in all password fields.', 'warning');
              return;
            }
            if (n1 !== n2) {
              showToast('New password and confirmation do not match.', 'danger');
              return;
            }
            const pwErr = validateComplexPassword(n1); if (pwErr) {
              showToast(pwErr, 'warning');
              return;
            }

            try {
              const res = await fetch(`api/users.php?username=${encodeURIComponent(currentUser.username || 'teacher1')}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: n1, currentPassword: cur })
              });
              const json = await res.json();
              if (json.success) {
                showToast('Password updated in MySQL database successfully!', 'success');
                form.reset();
              } else {
                showToast(json.error || 'Failed to update password.', 'danger');
              }
            } catch (err) {
              showToast('Unable to update password. Please check your connection.', 'danger');
              form.reset();
            }
          });
        }
      }, 100);

      return renderSectionShell('Settings', sectionData.intro || '', content);
    }

    case 'Class Record': {
      const content = `
        <section class="teacher-card" style="padding:20px;">
          <div class="teacher-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
            <div>
              <h4 style="margin:0; font-size:17px; font-weight:700; color:#1e293b;">
                <i class="fa-solid fa-graduation-cap" style="color:#2563eb; margin-right:6px;"></i> Official Immersion Class Record (60% Supervisor / 40% Teacher)
              </h4>
              <p style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                Section-filtered final grades consolidated from official DepEd workplace evaluations and teacher evaluations.
              </p>
            </div>
            <div style="display:flex; gap:8px;">
              <button class="btn btn-secondary" type="button" onclick="window.exportClassRecordCsv()" style="display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV
              </button>
              <button class="btn btn-primary" type="button" onclick="window.print()" style="display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-print"></i> Print Class Record
              </button>
            </div>
          </div>

          <!-- Filters -->
          <div style="display:flex; gap:10px; margin-bottom:16px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0; flex-wrap:wrap;">
            <div style="flex:1; min-width:200px;">
              <input type="text" id="classRecordSearch" class="form-input" placeholder="Search learner name or LRN..." oninput="window.filterClassRecordTable()" style="height:38px; font-size:14.5px;" />
            </div>
            <select id="classRecordSyFilter" class="form-input" onchange="window.filterClassRecordTable();" style="height:38px; font-size:14.5px; min-width:145px; font-weight:600;">
              ${renderYearOptionsHtml([], getTeacherSavedYear('class_record', 'all'), { allLabel: 'All Years', prefix: 'SY ' })}
            </select>
            <select id="classRecordSectionFilter" class="form-input" onchange="window.filterClassRecordTable()" style="height:38px; font-size:14.5px; min-width:140px;">
              <option value="all">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
            </select>
            <select id="classRecordStrandFilter" class="form-input" onchange="window.filterClassRecordTable()" style="height:38px; font-size:14.5px; min-width:140px;">
              <option value="all">All Strands</option>
              <option value="TVL-ICT">TVL-ICT</option>
              <option value="TVL-HE">TVL-HE</option>
              <option value="STEM">STEM</option>
              <option value="ABM">ABM</option>
              <option value="HUMSS">HUMSS</option>
            </select>
          </div>

          <!-- Grades Table -->
          <div class="teacher-table-wrap" style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
            <table class="teacher-table" id="classRecordTable" style="width:100%; min-width:100%; font-size:14.5px;">
              <thead>
                <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                  <th>Learner Intern</th>
                  <th>Strand &amp; Section</th>
                  <th>Host Company</th>
                  <th style="text-align:center;">Supervisor (60%)</th>
                  <th style="text-align:center;">Teacher (40%)</th>
                  <th style="text-align:center;">Final Grade</th>
                  <th style="text-align:center;">Status</th>
                </tr>
              </thead>
              <tbody id="classRecordTbody">
                <tr><td colspan="7" style="text-align:center; padding:24px; color:#94a3b8;">Loading official class record from database...</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      `;

      setTimeout(() => {
        if (typeof window.loadTeacherClassRecordData === 'function') {
          window.loadTeacherClassRecordData();
        }
      }, 50);

      return renderSectionShell('Class Record', sectionData.intro || '', content);
    }

    case 'Reports': {
      if (typeof window !== 'undefined') {
        window.onTeacherReportSyChange = function() {
          const syEl = document.getElementById('teacherReportSyFilter');
          setTeacherSavedYear('reports', syEl?.value || 'all');
          if (window.__currentTeacherReport?.type && document.getElementById('teacherReportOutput')?.innerHTML?.trim()) {
            window.generateTeacherReport(window.__currentTeacherReport.type);
          }
        };
      }
      const content = `
        <section class="teacher-card" style="padding:20px;">
          <div class="teacher-card-header" style="margin-bottom:16px; display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
            <div>
              <h4 style="margin:0; font-size:17px; font-weight:700; color:#1e293b;">
                <i class="fa-solid fa-chart-pie" style="color:#2563eb; margin-right:6px;"></i> Work Immersion Reports &amp; Analytics
              </h4>
              <p style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                Generate and export official DepEd compliance summaries, rosters, attendance logs, and evaluation reports.
              </p>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <label for="teacherReportSyFilter" style="font-size:13.5px; font-weight:600; color:#475569;">School Year:</label>
              ${renderTeacherYearSelect({
                id: 'teacherReportSyFilter',
                scopeKey: 'reports',
                items: [],
                onChange: 'window.onTeacherReportSyChange()',
                extraStyle: 'height:36px;'
              })}
            </div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-bottom:20px;">
            <div style="padding:16px; border:1px solid #e2e8f0; border-radius:10px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <div style="width:36px; height:36px; border-radius:8px; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:16px;">
                  <i class="fa-solid fa-users"></i>
                </div>
                <h5 style="margin:0; font-size:15.5px; font-weight:700;">Student Deployment Roster</h5>
              </div>
              <p style="margin:0 0 12px 0; font-size:13.5px; color:#64748b;">List of all assigned learners, host companies, designated teachers, and placement status.</p>
              <button class="btn btn-secondary btn-small" type="button" onclick="window.generateTeacherReport('student_assignment')">View &amp; Export</button>
            </div>

            <div style="padding:16px; border:1px solid #e2e8f0; border-radius:10px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <div style="width:36px; height:36px; border-radius:8px; background:#f0fdf4; color:#10b981; display:flex; align-items:center; justify-content:center; font-size:16px;">
                  <i class="fa-solid fa-clock"></i>
                </div>
                <h5 style="margin:0; font-size:15.5px; font-weight:700;">Attendance &amp; Hours Log</h5>
              </div>
              <p style="margin:0 0 12px 0; font-size:13.5px; color:#64748b;">Comprehensive DTR shift logs, total hours rendered, and absence breakdown.</p>
              <button class="btn btn-secondary btn-small" type="button" onclick="window.generateTeacherReport('attendance')">View &amp; Export</button>
            </div>

            <div style="padding:16px; border:1px solid #e2e8f0; border-radius:10px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <div style="width:36px; height:36px; border-radius:8px; background:#fefce8; color:#ca8a04; display:flex; align-items:center; justify-content:center; font-size:16px;">
                  <i class="fa-solid fa-file-circle-check"></i>
                </div>
                <h5 style="margin:0; font-size:15.5px; font-weight:700;">Document Compliance</h5>
              </div>
              <p style="margin:0 0 12px 0; font-size:13.5px; color:#64748b;">Pre-immersion document approvals, clearance status, and missing requirements.</p>
              <button class="btn btn-secondary btn-small" type="button" onclick="window.generateTeacherReport('document_compliance')">View &amp; Export</button>
            </div>

            <div style="padding:16px; border:1px solid #e2e8f0; border-radius:10px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <div style="width:36px; height:36px; border-radius:8px; background:#faf5ff; color:#9333ea; display:flex; align-items:center; justify-content:center; font-size:16px;">
                  <i class="fa-solid fa-award"></i>
                </div>
                <h5 style="margin:0; font-size:15.5px; font-weight:700;">Evaluation &amp; Final Grades</h5>
              </div>
              <p style="margin:0 0 12px 0; font-size:13.5px; color:#64748b;">Consolidated 60/40 grades summary across all sections and advisory classes.</p>
              <button class="btn btn-secondary btn-small" type="button" onclick="window.generateTeacherReport('evaluation_grade')">View &amp; Export</button>
            </div>
          </div>

          <div id="teacherReportOutput"></div>
        </section>
      `;
      return renderSectionShell('Reports', sectionData.intro || '', content);
    }

    default:
      return renderSectionShell(currentSection, sectionData.intro || '', '<p class="teacher-muted">Select a section from the navigation.</p>');
  }
}

// -------------------------------------------------------------
// Interactive Window Actions (All 16 Sections)
// -------------------------------------------------------------

window.loadTeacherClassRecordData = async function() {
  const tbody = document.getElementById('classRecordTbody');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;"><i class="fa-solid fa-spinner fa-spin" style="margin-right:6px; color:#2563eb;"></i> Loading official class record from database...</td></tr>`;

  try {
    const activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
    const tUser = activeTeacher.username || '';
    const tId = activeTeacher.id || '';
    const allStudentNames = getTeacherAdvisoryStudentsWithAccounts(activeTeacher);
    const advisoryNameSet = new Set(allStudentNames.map(n => String(n).toLowerCase().trim()));

    let apiRecords = [];
    try {
      const query = tUser || tId
        ? `&actorUsername=${encodeURIComponent(tUser)}&actorId=${encodeURIComponent(tId)}&teacher_username=${encodeURIComponent(tUser)}&teacher_id=${encodeURIComponent(tId)}`
        : '';
      const headers = {};
      if (tUser) headers['X-Actor-Username'] = tUser;
      if (tId) headers['X-Actor-Id'] = String(tId);
      const res = await fetch(getApiEndpoint(`api/reports.php?type=evaluation_grade${query}`), {
        headers,
        credentials: 'same-origin'
      });
      const json = await res.json();
      const rawRows = Array.isArray(json?.data)
        ? json.data
        : (Array.isArray(json?.data?.data) ? json.data.data : []);
      if (json && json.success && rawRows.length > 0) {
        apiRecords = rawRows.filter(r => {
          const sName = String(r.full_name || r.fullName || r.student_name || r.studentName || '').toLowerCase().trim();
          return sName && (advisoryNameSet.size === 0 || advisoryNameSet.has(sName));
        });
      }
    } catch (e) {}

    const evaluations = getStudentEvaluations() || {};
    const apiByName = new Map();
    apiRecords.forEach(r => {
      const sName = String(r.full_name || r.fullName || r.student_name || r.studentName || '').toLowerCase().trim();
      if (sName) apiByName.set(sName, r);
    });

    let records = allStudentNames.map(name => {
      const key = String(name).toLowerCase().trim();
      const apiRow = apiByName.get(key) || null;
      const p = studentProfiles[name] || {};
      const prof = p.profile || {};
      const ev = evaluations[name] || {};
      const supScore = apiRow?.supervisor_score !== undefined && apiRow?.supervisor_score !== null
        ? Number(apiRow.supervisor_score)
        : (ev.supervisorScore ? Number(ev.supervisorScore) : null);
      const teachScore = apiRow?.teacher_score !== undefined && apiRow?.teacher_score !== null
        ? Number(apiRow.teacher_score)
        : (ev.teacherScore ? Number(ev.teacherScore) : null);
      const finalGrade = apiRow?.final_grade !== undefined && apiRow?.final_grade !== null
        ? Number(apiRow.final_grade)
        : ((supScore !== null && teachScore !== null) ? Number(((supScore * 0.6) + (teachScore * 0.4)).toFixed(2)) : null);
      return {
        ...(apiRow || {}),
        full_name: name,
        photo: apiRow?.photo || prof.photo || '',
        lrn: apiRow?.lrn || prof.lrn || '',
        strand: apiRow?.strand || apiRow?.track || prof.track || prof.strand || 'TVL-ICT',
        section: apiRow?.section || prof.section || 'A',
        school_year: apiRow?.school_year || prof.schoolYear || '2026-2027',
        company_assignment: apiRow?.company_assignment || prof.company || 'Not assigned',
        supervisor_score: supScore,
        teacher_score: teachScore,
        final_grade: finalGrade,
        status: finalGrade !== null ? 'completed' : 'in_progress'
      };
    });

    if (!records.length && apiRecords.length > 0) {
      records = apiRecords.map(r => {
        const sName = r.full_name || r.student_name || '';
        const p = studentProfiles[sName] || {};
        const prof = p.profile || {};
        return {
          ...r,
          photo: r.photo || prof.photo || ''
        };
      });
    }

    window.__classRecordRawData = records;

    if (!records.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#94a3b8;">No student records found in advisory class.</td></tr>`;
      return;
    }

    const sySelect = document.getElementById('classRecordSyFilter');
    if (sySelect) {
      const curVal = sySelect.value || getTeacherSavedYear('class_record', 'all');
      setTeacherSavedYear('class_record', curVal);
      const discYears = collectSchoolYearOptions(records, r => [r.school_year, r.schoolYear]);
      sySelect.innerHTML = renderYearOptionsHtml(discYears, curVal, { allLabel: 'All Years', prefix: 'SY ' });
    }

    window.renderClassRecordRows(records);
    if (typeof window.filterClassRecordTable === 'function') {
      window.filterClassRecordTable();
    }
  } catch (err) {
    console.error('loadTeacherClassRecordData error:', err);
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#ef4444;">Unable to load class record.</td></tr>`;
  }
};

window.renderClassRecordRows = function(records) {
  const tbody = document.getElementById('classRecordTbody');
  if (!tbody) return;

  tbody.innerHTML = records.map(r => {
    const sName = r.full_name || r.student_name || 'Student';
    const lrn = r.lrn || '—';
    const strand = r.strand || r.track || 'TVL-ICT';
    const section = r.section || 'A';
    const company = r.company_assignment || r.company_name || r.partner_name || 'Unassigned';
    const photo = r.photo || studentProfiles[sName]?.profile?.photo || '';
    
    const supVal = r.supervisor_score !== null && r.supervisor_score !== undefined ? Number(r.supervisor_score) : (r.rating_60pct !== null && r.rating_60pct !== undefined ? Number(r.rating_60pct) : null);
    const teachVal = r.teacher_score !== null && r.teacher_score !== undefined ? Number(r.teacher_score) : (r.rating_40pct !== null && r.rating_40pct !== undefined ? Number(r.rating_40pct) : null);
    const finalGradeVal = r.final_grade !== null && r.final_grade !== undefined ? Number(r.final_grade) : ((supVal !== null && teachVal !== null) ? ((supVal * 0.6) + (teachVal * 0.4)) : null);

    const supDisplay = supVal !== null ? `${supVal.toFixed(1)}%` : '<span style="color:#94a3b8;">Pending</span>';
    const teachDisplay = teachVal !== null ? `${teachVal.toFixed(1)}%` : '<span style="color:#94a3b8;">Pending</span>';
    const finalDisplay = finalGradeVal !== null ? `<strong>${finalGradeVal.toFixed(2)}</strong>` : '<span style="color:#94a3b8;">Pending</span>';

    const isGraded = finalGradeVal !== null;
    const isPassed = finalGradeVal !== null && finalGradeVal >= 75;

    const safeName = sanitizeHTML(sName).replace(/'/g, "\\'");

    return `
      <tr class="class-record-row"
        data-name="${sanitizeHTML(sName).toLowerCase()}"
        data-lrn="${sanitizeHTML(lrn).toLowerCase()}"
        data-section="${sanitizeHTML(section).toLowerCase()}"
        data-strand="${sanitizeHTML(strand).toLowerCase()}"
        data-sy="${sanitizeHTML(r.school_year || '2026-2027').toLowerCase()}"
        style="border-bottom:1px solid #f1f5f9; font-size:14.5px;">
        
        <td style="padding:10px 12px; font-weight:600; color:#0f172a;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="teacher-student-avatar-container"
                 title="Click to view dossier"
                 onclick="window.openTeacherStudentDossier('${safeName}')"
                 style="position:relative; width:36px; height:36px; min-width:36px; border-radius:50%; overflow:hidden; border:2px solid #2563eb; background:#f8fafc; cursor:pointer; flex-shrink:0; box-shadow:0 1px 3px rgba(0,0,0,0.06);">
              <img src="${sanitizeHTML(photo || avatarDataUri(sName, 36))}"
                   alt="${sanitizeHTML(sName)}"
                   style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block;"
                   onerror="this.onerror=null;this.src='${avatarDataUri(sName, 36)}'" />
            </div>
            <div>
              <div style="font-size:14.5px; color:#0f172a; cursor:pointer;" onclick="window.openTeacherStudentDossier('${safeName}')">${sanitizeHTML(sName)}</div>
              <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(lrn || '—')}</span></div>
            </div>
          </div>
        </td>
        <td style="padding:10px 12px; color:#475569;">
          <strong>${sanitizeHTML(section)}</strong> &bull; <span style="font-size:13.5px; color:#64748b;">${sanitizeHTML(strand)}</span>
        </td>
        <td style="padding:10px 12px; color:#1e293b;">
          ${sanitizeHTML(company)}
        </td>
        <td style="padding:10px 12px; text-align:center; font-weight:600; color:#0284c7;">
          ${supDisplay}
        </td>
        <td style="padding:10px 12px; text-align:center; font-weight:600; color:#7c3aed;">
          ${teachDisplay}
        </td>
        <td style="padding:10px 12px; text-align:center; font-size:15px; color:${isPassed ? '#15803d' : '#0f172a'};">
          ${finalDisplay}
        </td>
        <td style="padding:10px 12px; text-align:center;">
          ${isGraded ? '<span class="teacher-badge success" style="font-weight:700;"><i class="fa-solid fa-check"></i> Graded</span>' : '<span class="teacher-badge warning" style="font-weight:600;">In Progress</span>'}
        </td>
        
      </tr>
    `;
  }).join('');
};

window.filterClassRecordTable = function() {
  const query = (document.getElementById('classRecordSearch')?.value || '').toLowerCase().trim();
  const syEl = document.getElementById('classRecordSyFilter');
  const syFilter = (syEl?.value || 'all').toLowerCase();
  if (syEl) setTeacherSavedYear('class_record', syEl.value);
  const sectionFilter = (document.getElementById('classRecordSectionFilter')?.value || 'all').toLowerCase();
  const strandFilter = (document.getElementById('classRecordStrandFilter')?.value || 'all').toLowerCase();

  const rows = document.querySelectorAll('#classRecordTbody .class-record-row');
  rows.forEach(row => {
    const name = row.getAttribute('data-name') || '';
    const lrn = row.getAttribute('data-lrn') || '';
    const sec = row.getAttribute('data-section') || '';
    const str = row.getAttribute('data-strand') || '';
    const sy = row.getAttribute('data-sy') || '';

    const matchesSearch = !query || name.includes(query) || lrn.includes(query);
    const matchesSy = matchesYearFilter(syFilter, sy);
    const matchesSec = sectionFilter === 'all' || sec.includes(sectionFilter);
    const matchesStr = strandFilter === 'all' || str.includes(strandFilter);

    row.style.display = (matchesSearch && matchesSy && matchesSec && matchesStr) ? '' : 'none';
  });
};

window.exportClassRecordCsv = function() {
  const table = document.getElementById('classRecordTable');
  if (!table) return;

  const visibleRows = Array.from(table.querySelectorAll('tbody tr.class-record-row')).filter(tr => tr.style.display !== 'none');
  if (!visibleRows.length) {
    showToast('No class record rows to export.', 'warning');
    return;
  }

  const headers = ['Learner Intern', 'Strand & Section', 'Host Company', 'Supervisor (60%)', 'Teacher (40%)', 'Final Grade', 'Status'];
  const rows = visibleRows.map(tr => {
    const tds = Array.from(tr.querySelectorAll('td'));
    return tds.slice(0, 7).map(td => `"${td.textContent.trim().replace(/\s+/g, ' ').replace(/"/g, '""')}"`).join(',');
  });

  const csv = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_Official_Class_Record_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Class Record exported to CSV.', 'success');
};

window.openStudentDocumentReview = function(studentName) {
  if (typeof window.openTeacherStudentDocs === 'function') {
    window.openTeacherStudentDocs(studentName);
  }
};

window.generateTeacherReport = async function(type) {
  const container = document.getElementById('teacherReportOutput');
  if (!container) return;

  const titles = {
    'student_assignment': 'Student Deployment Roster',
    'attendance': 'Attendance & Hours Log',
    'document_compliance': 'Mandatory Document Compliance Report',
    'evaluation_grade': 'Evaluation & Final Grades Summary'
  };
  const title = titles[type] || 'Work Immersion Report';

  container.innerHTML = `
    <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:20px; box-shadow:0 2px 8px rgba(0,0,0,0.06); margin-top:10px;">
      <div style="display:flex; justify-content:center; align-items:center; padding:30px; color:#64748b; font-size:15.5px; gap:10px;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:#2563eb;"></i> Loading official ${sanitizeHTML(title)} from database...
      </div>
    </div>
  `;

  try {
    let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || null;
    if (!activeTeacher || !activeTeacher.username) {
      try {
        activeTeacher = JSON.parse(sessionStorage.getItem('user') || 'null');
      } catch (e) {}
    }
    const tUser = String(activeTeacher?.username || '').trim();
    const tId = activeTeacher?.id || '';
    const tRole = String(activeTeacher?.role || 'teacher').trim().toLowerCase();
    const reportSy = String(document.getElementById('teacherReportSyFilter')?.value || getTeacherSavedYear('reports', 'all')).trim();
    setTeacherSavedYear('reports', reportSy);
    const syParam = (reportSy && reportSy.toLowerCase() !== 'all') ? `&school_year=${encodeURIComponent(reportSy)}` : '';
    const authParams = (tUser || tId)
      ? `&actorUsername=${encodeURIComponent(tUser)}&actorRole=${encodeURIComponent(tRole)}&actorId=${encodeURIComponent(tId)}&teacher_username=${encodeURIComponent(tUser)}&teacher_id=${encodeURIComponent(tId)}${syParam}`
      : syParam;
    const fetchHeaders = {};
    if (tUser) fetchHeaders['X-Actor-Username'] = tUser;
    if (tRole) fetchHeaders['X-Actor-Role'] = tRole;
    if (tId) fetchHeaders['X-Actor-Id'] = String(tId);

    const res = await fetch(getApiEndpoint(`api/reports.php?type=${encodeURIComponent(type)}${authParams}`), {
      headers: fetchHeaders,
      credentials: 'include'
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || !json.success) {
      throw new Error(json?.error || `Failed to load report data from server (HTTP ${res.status}).`);
    }
    let data = Array.isArray(json.data)
      ? json.data
      : (Array.isArray(json.data?.data) ? json.data.data : []);

    // For Attendance & Hours Log, enrich any missing/0-hour completed shifts from synced DTR records
    if (type === 'attendance') {
      const syncedDtr = (getAttendanceRecords(activeTeacher) || []).filter(r =>
        !isDummyStudent(r.username, r.studentName) &&
        matchesYearFilter(reportSy, r.schoolYear, r.date, studentProfiles[r.studentName]?.profile?.schoolYear)
      );
      const byId = new Map();
      const byStuDate = new Map();
      const normStu = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

      data.forEach((row) => {
        if (row.id) byId.set(String(row.id), row);
        const key = `${normStu(row.student_name || row.studentName)}|${String(row.shift_date || row.date || '').slice(0, 10)}`;
        if (key !== '|') byStuDate.set(key, row);
      });

      syncedDtr.forEach((loc) => {
        const locDate = String(loc.date || loc.shiftDate || '').slice(0, 10);
        const key = `${normStu(loc.studentName || loc.username)}|${locDate}`;
        const existing = (loc.id && byId.get(String(loc.id))) || byStuDate.get(key);
        const locHrs = Number(loc.hoursRendered ?? loc.hours ?? 0);
        if (existing) {
          if (Number(existing.hours_rendered ?? existing.hoursRendered ?? 0) <= 0 && locHrs > 0) {
            existing.hours_rendered = locHrs.toFixed(2);
            existing.hoursRendered = locHrs;
          }
          if (!existing.time_in && loc.timeIn) existing.time_in = loc.timeIn;
          if (!existing.time_out && loc.timeOut) existing.time_out = loc.timeOut;
          if (!existing.total_duration && loc.totalDuration) existing.total_duration = loc.totalDuration;
        } else {
          const prof = studentProfiles[loc.studentName]?.profile || {};
          data.push({
            id: loc.id,
            student_name: loc.studentName || loc.username || 'Student',
            username: loc.username || '',
            section: prof.section || '—',
            company_name: loc.companyName || prof.company || '—',
            shift_date: locDate,
            time_in: loc.timeIn || null,
            time_out: loc.timeOut || null,
            total_duration: loc.totalDuration || null,
            hours_rendered: locHrs.toFixed(2),
            hoursRendered: locHrs,
            status: loc.status || 'Present'
          });
        }
      });

      data.sort((a, b) => String(b.shift_date || '').localeCompare(String(a.shift_date || '')));
    }

    window.__currentTeacherReport = { type, title, data };

    if (!data.length) {
      container.innerHTML = `
        <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:24px; margin-top:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; border-bottom:1.5px solid #f1f5f9; padding-bottom:12px; flex-wrap:wrap; gap:10px;">
            <div>
              <h4 style="margin:0; font-size:16px; font-weight:700; color:#1e293b;">${sanitizeHTML(title)}</h4>
              <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">Live official DepEd report data</p>
            </div>
            <button type="button" class="btn btn-secondary btn-small" onclick="document.getElementById('teacherReportOutput').innerHTML=''"><i class="fa-solid fa-xmark"></i> Close</button>
          </div>
          <div style="text-align:center; padding:30px; color:#94a3b8; font-size:15px;">
            <i class="fa-solid fa-folder-open" style="font-size:32px; color:#cbd5e1; margin-bottom:8px; display:block;"></i>
            No records found for this report category.
          </div>
        </div>
      `;
      return;
    }

    let columns = [];
    let rowsHtml = '';

    let attendanceTotalHours = 0;
    if (type === 'student_assignment') {
      columns = ['Learner Name', 'Strand / Track', 'Section', 'Host Partner Company', 'Coordinator / Teacher', 'Status'];
      rowsHtml = data.map((r, i) => {
        const compRaw = String(r.company_assignment || r.partner_name || '').trim();
        const isAssigned = compRaw !== '' && !/^(not assigned|unassigned|none|n\/a)$/i.test(compRaw);
        const compDisplay = isAssigned ? compRaw : 'Unassigned';
        const statusLabel = isAssigned ? (r.assignment_status || 'Assigned') : 'Pending';
        return `
        <tr style="border-bottom:1px solid #f1f5f9; background:${i % 2 === 1 ? '#f8fafc' : '#fff'}; font-size:14px;">
          <td style="padding:10px 12px; font-weight:600; color:#0f172a;">
            <div>${sanitizeHTML(r.full_name || '—')}</div>
            <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(r.lrn || '—')}</span></div>
          </td>
          <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.strand || r.track || '—')}</td>
          <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.section || '—')}</td>
          <td style="padding:10px 12px; font-weight:500; color:#1e293b;">${sanitizeHTML(compDisplay)}</td>
          <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.teacher_full_name || r.teacher_name || '—')}</td>
          <td style="padding:10px 12px;"><span class="badge ${isAssigned ? 'badge-success' : 'badge-warning'}">${sanitizeHTML(statusLabel)}</span></td>
        </tr>
      `;
      }).join('');
    } else if (type === 'attendance') {
      const parseDurationHours = (durText) => {
        const m = String(durText || '').match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/i);
        if (!m) return 0;
        return Math.round((Number(m[1] || 0) + Number(m[2] || 0) / 60) * 100) / 100;
      };
      const computeRowHours = (r) => {
        let hrs = Number(r.hours_rendered ?? r.hoursRendered ?? r.hours ?? 0);
        if ((!isFinite(hrs) || hrs <= 0) && r.total_duration) {
          hrs = parseDurationHours(r.total_duration);
        }
        if ((!isFinite(hrs) || hrs <= 0) && r.time_in && r.time_out && r.shift_date) {
          const st = new Date(`${String(r.shift_date).slice(0, 10)}T${r.time_in}`);
          const et = new Date(`${String(r.shift_date).slice(0, 10)}T${r.time_out}`);
          if (!isNaN(st.getTime()) && !isNaN(et.getTime()) && et > st) {
            let secs = (et.getTime() - st.getTime()) / 1000;
            const dStr = String(r.shift_date).slice(0, 10);
            const lStart = new Date(`${dStr}T12:00:00`);
            const lEnd = new Date(`${dStr}T13:00:00`);
            if (st < lStart && et >= lEnd) secs = Math.max(0, secs - 3600);
            hrs = Math.min(8, Math.round((secs / 3600) * 100) / 100);
          }
        }
        return isFinite(hrs) && hrs > 0 ? hrs : 0;
      };

      columns = ['Date', 'Learner Name', 'Section', 'Host Company', 'Time In', 'Time Out', 'Hours Rendered', 'Status'];
      rowsHtml = data.map((r, i) => {
        const isAbsent = String(r.status || '').toLowerCase().includes('absent');
        const tIn = (!r.time_in || (isAbsent && r.time_in === '00:00:00')) ? '—' : formatAttendanceTime(r.time_in);
        const tOut = (!r.time_out || (isAbsent && Number(r.hours_rendered || 0) === 0)) ? '—' : formatAttendanceTime(r.time_out);
        const hrsVal = computeRowHours(r);
        r.hours_rendered = hrsVal.toFixed(2);
        attendanceTotalHours += hrsVal;
        const hrsDisplay = (!isAbsent && r.time_in && !r.time_out && hrsVal === 0)
          ? '<span style="color:var(--c-warning, #d97706); font-weight:600;">In Progress</span>'
          : `${hrsVal.toFixed(2)} hrs`;
        const statusLower = String(r.status || '').toLowerCase();
        const badgeCls = statusLower.includes('present') || statusLower.includes('approved')
          ? 'badge-success'
          : statusLower.includes('late')
            ? 'badge-warning'
            : 'badge-danger';
        return `
        <tr style="border-bottom:1px solid var(--c-border-subtle, #f1f5f9); font-size:14px;">
          <td style="padding:10px 12px; color:var(--c-text-muted, #475569); white-space:nowrap;">${sanitizeHTML(r.shift_date || '—')}</td>
          <td style="padding:10px 12px; font-weight:600; color:var(--c-text, #0f172a);">${sanitizeHTML(r.student_name || '—')}</td>
          <td style="padding:10px 12px; color:var(--c-text-muted, #475569);">${sanitizeHTML(r.section || '—')}</td>
          <td style="padding:10px 12px; color:var(--c-text-muted, #475569);">${sanitizeHTML(r.company_name || '—')}</td>
          <td style="padding:10px 12px; color:#059669; font-weight:600; white-space:nowrap;">${sanitizeHTML(tIn)}</td>
          <td style="padding:10px 12px; color:#d97706; font-weight:600; white-space:nowrap;">${sanitizeHTML(tOut)}</td>
          <td style="padding:10px 12px; font-weight:700; color:var(--c-text, #1e293b); white-space:nowrap;">${hrsDisplay}</td>
          <td style="padding:10px 12px;"><span class="badge ${badgeCls}">${sanitizeHTML(r.status || 'Present')}</span></td>
        </tr>
      `;
      }).join('');
    } else if (type === 'document_compliance') {
      columns = ['Learner Name', 'Section', 'Host Company', 'All Required Docs', 'Missing Count', 'Status'];
      rowsHtml = data.map((r, i) => {
        const docsList = Array.isArray(r.documents) ? r.documents : [];
        const totalReq = docsList.length || 8;
        const appCnt = typeof r.approvedCount === 'number' ? r.approvedCount : docsList.filter(d => d.status === 'approved').length;
        const pendCnt = typeof r.pendingCount === 'number' ? r.pendingCount : docsList.filter(d => d.status === 'pending' || d.status === 'uploaded').length;
        const retCnt = typeof r.returnedCount === 'number' ? r.returnedCount : docsList.filter(d => ['rejected', 'returned', 'deficient'].includes(d.status)).length;
        const missCnt = typeof r.missingCount === 'number' ? r.missingCount : docsList.filter(d => d.status === 'missing').length;
        const extraParts = [];
        if (pendCnt > 0) extraParts.push(`${pendCnt} pending`);
        if (retCnt > 0) extraParts.push(`${retCnt} returned`);
        const summaryText = `${appCnt} / ${totalReq} approved${extraParts.length ? ` (${extraParts.join(', ')})` : ''}`;
        return `
        <tr style="border-bottom:1px solid #f1f5f9; background:${i % 2 === 1 ? '#f8fafc' : '#fff'}; font-size:14px;">
          <td style="padding:10px 12px; font-weight:600; color:#0f172a;">
            <div>${sanitizeHTML(r.studentName || '—')}</div>
            <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(r.lrn || '—')}</span></div>
          </td>
          <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.section || '—')}</td>
          <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.company || 'Unassigned')}</td>
          <td style="padding:10px 12px; color:#475569; font-weight:600;">${sanitizeHTML(summaryText)}</td>
          <td style="padding:10px 12px; font-weight:600; color:${missCnt > 0 ? '#dc2626' : '#16a34a'};">${missCnt} missing</td>
          <td style="padding:10px 12px;"><span class="badge ${r.allApproved ? 'badge-success' : 'badge-warning'}">${r.allApproved ? 'Complete' : 'Incomplete'}</span></td>
        </tr>
      `;
      }).join('');
    } else if (type === 'evaluation_grade') {
      columns = ['Learner Name', 'Section', 'Supervisor (60%)', 'Teacher (40%)', 'Final Immersion Grade', 'Status'];
      rowsHtml = data.map((r, i) => {
        const supVal = (r.rating_60pct !== null && r.rating_60pct !== undefined)
          ? Number(r.rating_60pct)
          : ((r.supervisor_score !== null && r.supervisor_score !== undefined) ? Number(r.supervisor_score) * 0.6 : null);
        const teachVal = (r.rating_40pct !== null && r.rating_40pct !== undefined)
          ? Number(r.rating_40pct)
          : ((r.teacher_score !== null && r.teacher_score !== undefined) ? Number(r.teacher_score) * 0.4 : null);
        const finalVal = (r.final_grade !== null && r.final_grade !== undefined)
          ? Number(r.final_grade)
          : ((supVal !== null && teachVal !== null) ? (supVal + teachVal) : null);
        const sup = supVal !== null ? supVal.toFixed(2) + '%' : 'Pending';
        const teach = teachVal !== null ? teachVal.toFixed(2) + '%' : 'Pending';
        const finalG = finalVal !== null ? finalVal.toFixed(2) : 'Pending';
        return `
          <tr style="border-bottom:1px solid #f1f5f9; background:${i % 2 === 1 ? '#f8fafc' : '#fff'}; font-size:14px;">
            <td style="padding:10px 12px; font-weight:600; color:#0f172a;">
            <div>${sanitizeHTML(r.full_name || '—')}</div>
            <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(r.lrn || '—')}</span></div>
          </td>
            <td style="padding:10px 12px; color:#475569;">${sanitizeHTML(r.section || '—')}</td>
            <td style="padding:10px 12px; font-weight:600; color:#0284c7;">${sup}</td>
            <td style="padding:10px 12px; font-weight:600; color:#7c3aed;">${teach}</td>
            <td style="padding:10px 12px; font-weight:700; font-size:15px; color:${finalVal !== null && finalVal >= 75 ? '#15803d' : '#475569'};">${finalG}</td>
            <td style="padding:10px 12px;"><span class="badge ${finalVal !== null ? 'badge-success' : 'badge-warning'}">${finalVal !== null ? 'Graded' : 'In Progress'}</span></td>
          </tr>
        `;
      }).join('');
    }

    container.innerHTML = `
      <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:20px; box-shadow:0 2px 8px rgba(0,0,0,0.06); margin-top:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; border-bottom:1.5px solid #f1f5f9; padding-bottom:12px; flex-wrap:wrap; gap:10px;">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h4 style="margin:0; font-size:16px; font-weight:700; color:var(--c-text, #1e293b);">${sanitizeHTML(title)}</h4>
              <span class="badge badge-primary">${data.length} records</span>
              ${type === 'attendance' ? `<span class="badge badge-success">${attendanceTotalHours.toFixed(2)} hrs total</span>` : ''}
            </div>
            <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">Official DepEd Work Immersion Portal Live Record</p>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <input type="text" id="teacherReportFilterInput" placeholder="Filter this report..." oninput="window.filterTeacherGeneratedReportTable()" style="height:34px; font-size:14px; padding:4px 10px; border:1px solid #cbd5e1; border-radius:6px; min-width:180px;" />
            <button type="button" class="btn btn-secondary btn-small" onclick="window.exportTeacherGeneratedReportCSV()"><i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV</button>
            <button type="button" class="btn btn-primary btn-small" onclick="window.printTeacherGeneratedReport()"><i class="fa-solid fa-print"></i> Print</button>
            <button type="button" class="btn btn-secondary btn-small" onclick="document.getElementById('teacherReportOutput').innerHTML=''"><i class="fa-solid fa-xmark"></i> Close</button>
          </div>
        </div>

        <div style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
          <table class="table" id="teacherGeneratedReportTable" style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:#f1f5f9; color:#334155; font-size:13.5px; font-weight:700; text-align:left;">
                ${columns.map(col => `<th style="padding:9px 12px; border-bottom:2px solid #cbd5e1;">${col}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    `;
    if (typeof container.scrollIntoView === 'function') {
      container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  } catch (err) {
    console.error('[generateTeacherReport Error]', err);
    container.innerHTML = `
      <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:10px; padding:16px; margin-top:10px; color:#991b1b; font-size:14.5px;">
        <strong>Error loading report:</strong> ${sanitizeHTML(err.message || 'Unable to connect to server.')}
      </div>
    `;
  }
};

window.filterTeacherGeneratedReportTable = function() {
  const query = (document.getElementById('teacherReportFilterInput')?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll('#teacherGeneratedReportTable tbody tr');
  rows.forEach(tr => {
    const text = tr.textContent.toLowerCase();
    tr.style.display = !query || text.includes(query) ? '' : 'none';
  });
};

window.exportTeacherGeneratedReportCSV = function() {
  const report = window.__currentTeacherReport;
  if (!report || !Array.isArray(report.data) || !report.data.length) {
    showToast('No report records to export.', 'warning');
    return;
  }
  const table = document.getElementById('teacherGeneratedReportTable');
  if (!table) return;

  const headers = Array.from(table.querySelectorAll('thead th')).map(th => `"${th.textContent.trim().replace(/"/g, '""')}"`);
  const rows = Array.from(table.querySelectorAll('tbody tr'))
    .filter(tr => tr.style.display !== 'none')
    .map(tr => Array.from(tr.querySelectorAll('td')).map(td => `"${td.textContent.trim().replace(/"/g, '""')}"`).join(','));

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_${report.type || 'report'}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast(`Exported ${rows.length} records to CSV.`, 'success');
};

window.printTeacherGeneratedReport = function() {
  const table = document.getElementById('teacherGeneratedReportTable');
  const report = window.__currentTeacherReport;
  if (!table || !report) return;

  const printArea = document.createElement('div');
  printArea.innerHTML = `
    <div style="text-align:center; margin-bottom:16px; border-bottom:2px solid #182f4c; padding-bottom:12px;">
      <p style="margin:0; font-size:13px; text-transform:uppercase; letter-spacing:1px; color:#64748b;">Republic of the Philippines &bull; Department of Education</p>
      <h3 style="margin:4px 0; font-size:16px; font-weight:700; color:#182f4c;">TAGOLOAN SENIOR HIGH SCHOOL</h3>
      <h4 style="margin:0; font-size:14.5px; font-weight:600; color:#0284c7;">Work Immersion Official Report: ${sanitizeHTML(report.title)}</h4>
      <p style="margin:4px 0 0 0; font-size:13px; color:#64748b;">Date Generated: ${new Date().toLocaleString()}</p>
    </div>
    ${table.outerHTML}
  `;
  const original = document.body.innerHTML;
  document.body.appendChild(printArea);
  window.print();
  printArea.remove();
};

window.filterTeacherStudents = function() {
  const query = (document.getElementById('teacherStudentSearch')?.value || '').toLowerCase().trim();
  const clearBtn = document.getElementById('teacherStudentSearchClear');
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const rows = document.querySelectorAll('#teacherStudentTableBody tr');
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(query) ? '' : 'none';
  });
};

window.filterTeacherAttendanceTable = function() {
  const searchInput = document.getElementById('teacherAttendanceSearch');
  const clearBtn = document.getElementById('teacherAttendanceSearchClear');
  const tbody = document.getElementById('teacherAttendanceTableBody');
  const yearEl = document.getElementById('teacherAttendanceYearFilter');
  const yearFilter = (yearEl?.value || getTeacherSavedYear('attendance')).toLowerCase().trim();
  if (yearEl) setTeacherSavedYear('attendance', yearEl.value);
  const pillType = window.__teacherAttPillFilter || 'all';
  if (!tbody) return;

  const query = (searchInput?.value || '').toLowerCase().trim();
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const rows = Array.from(tbody.querySelectorAll('tr.attendance-row'));
  let visibleCount = 0;

  rows.forEach(row => {
    const rowText = row.textContent.toLowerCase();
    const studentName = (row.dataset.studentName || '').toLowerCase();
    const company = (row.dataset.company || '').toLowerCase();
    const lrn = (row.dataset.lrn || '').toLowerCase();
    const track = (row.dataset.track || '').toLowerCase();
    const section = (row.dataset.section || '').toLowerCase();
    const rowYear = (row.dataset.year || '').toLowerCase();

    const matchesQuery = !query || rowText.includes(query) || studentName.includes(query) || company.includes(query) || lrn.includes(query) || track.includes(query) || section.includes(query);
    const matchesYear = matchesYearFilter(yearFilter, rowYear);
    let matchesPill = true;
    if (pillType === 'active') matchesPill = row.dataset.isActive === '1';
    else if (pillType === 'completed') matchesPill = row.dataset.isCompleted === '1';
    else if (pillType === 'flags') matchesPill = row.dataset.hasFlags === '1';

    if (matchesQuery && matchesYear && matchesPill) {
      row.style.display = '';
      visibleCount++;
    } else {
      row.style.display = 'none';
    }
  });

  // Also filter Absence, Late & Make-Up Review rows by search & year
  const reviewRows = Array.from(document.querySelectorAll('#teacherAbsenceReviewTbody tr.absence-review-row'));
  reviewRows.forEach(row => {
    const rowText = (row.textContent || '').toLowerCase();
    const rowYear = (row.dataset.year || '').toLowerCase();
    const ok = (!query || rowText.includes(query)) && matchesYearFilter(yearFilter, rowYear);
    row.style.display = ok ? '' : 'none';
  });

  // Handle empty state row
  let emptyRow = tbody.querySelector('.attendance-empty-row');
  if (rows.length > 0) {
    if (visibleCount === 0) {
      if (!emptyRow) {
        emptyRow = document.createElement('tr');
        emptyRow.className = 'attendance-empty-row';
        tbody.appendChild(emptyRow);
      }
      emptyRow.style.display = '';
      emptyRow.innerHTML = `<td colspan="7" class="text-center text-slate-500" style="padding:24px; font-style:italic;"><i class="fa-solid fa-magnifying-glass" style="margin-right:6px; color:#94a3b8;"></i> No students found matching the selected filters.</td>`;
    } else if (emptyRow) {
      emptyRow.style.display = 'none';
    }
  }
};

window.setTeacherAttendanceFilter = function(filterType) {
  window.__teacherAttPillFilter = filterType || 'all';
  const pills = document.querySelectorAll('.teacher-filter-pill');
  pills.forEach(p => {
    p.style.background = '#ffffff';
    p.style.color = '#475569';
    p.style.borderColor = '#cbd5e1';
    p.style.fontWeight = '500';
  });

  const activePill = document.getElementById(`filterPill${filterType.charAt(0).toUpperCase() + filterType.slice(1)}`);
  if (activePill) {
    activePill.style.background = '#eff6ff';
    activePill.style.color = '#1d4ed8';
    activePill.style.borderColor = '#2563eb';
    activePill.style.fontWeight = '600';
  }

  window.filterTeacherAttendanceTable();
};

window.filterTeacherMonitoringTable = function() {
  const query = (document.getElementById('teacherMonitoringSearch')?.value || '').toLowerCase().trim();
  const company = (document.getElementById('teacherMonitoringCompanyFilter')?.value || 'all').toLowerCase().trim();
  const status = (document.getElementById('teacherMonitoringStatusFilter')?.value || 'all').toLowerCase().trim();
  const yearEl = document.getElementById('teacherMonitoringYearFilter');
  const yearFilter = (yearEl?.value || getTeacherSavedYear('monitoring')).toLowerCase().trim();
  if (yearEl) setTeacherSavedYear('monitoring', yearEl.value);

  const clearBtn = document.getElementById('teacherMonitoringSearchClear');
  if (clearBtn) clearBtn.style.display = query ? '' : 'none';

  // Filter Table Rows
  const rows = document.querySelectorAll('#teacherMonitoringTbody tr');
  let visibleTable = 0;
  rows.forEach(row => {
    if (row.cells.length < 5) return;
    const text = row.textContent.toLowerCase();
    const rowCompany = (row.cells[3]?.textContent || '').toLowerCase().trim();
    const rowStatus = (row.cells[5]?.textContent || '').toLowerCase().trim();
    const rowYear = (row.getAttribute('data-year') || '').toLowerCase();

    const matchesQuery = !query || text.includes(query);
    const matchesCompany = company === 'all' || rowCompany.includes(company);
    const matchesStatus = status === 'all' || rowStatus.includes(status);
    const matchesYear = matchesYearFilter(yearFilter, rowYear);

    const show = matchesQuery && matchesCompany && matchesStatus && matchesYear;
    row.style.display = show ? '' : 'none';
    if (show) visibleTable++;
  });

  // Filter Cards
  const cards = document.querySelectorAll('#teacherMonitoringCardsGrid .teacher-monitoring-card');
  let visibleCards = 0;
  cards.forEach(card => {
    const text = card.textContent.toLowerCase();
    const cardCompany = (card.getAttribute('data-company') || '').toLowerCase().trim();
    const cardStatus = (card.getAttribute('data-status') || '').toLowerCase().trim();
    const cardYear = (card.getAttribute('data-year') || '').toLowerCase();

    const matchesQuery = !query || text.includes(query);
    const matchesCompany = company === 'all' || cardCompany.includes(company);
    const matchesStatus = status === 'all' || cardStatus.includes(status);
    const matchesYear = matchesYearFilter(yearFilter, cardYear);

    const show = matchesQuery && matchesCompany && matchesStatus && matchesYear;
    card.style.display = show ? 'flex' : 'none';
    if (show) visibleCards++;
  });

  const visible = rows.length > 0 ? visibleTable : visibleCards;
  const countBadge = document.getElementById('teacherMonitoringVisibleCount');
  if (countBadge) countBadge.textContent = `${visible} student${visible === 1 ? '' : 's'}`;
};

window.setTeacherMonitoringViewMode = function(mode) {
  const tableWrap = document.getElementById('teacherMonitoringTableWrap');
  const cardsGrid = document.getElementById('teacherMonitoringCardsGrid');
  const btnTable = document.getElementById('btnMonitoringViewTable');
  const btnCards = document.getElementById('btnMonitoringViewCards');

  const activeMode = mode === 'cards' ? 'cards' : 'table';
  try {
    localStorage.setItem('teacher_monitoring_view_mode', activeMode);
  } catch (e) {}

  if (tableWrap) tableWrap.style.display = activeMode === 'table' ? 'block' : 'none';
  if (cardsGrid) cardsGrid.style.display = activeMode === 'cards' ? 'grid' : 'none';

  if (btnTable && btnCards) {
    if (activeMode === 'table') {
      btnTable.style.background = '#182f4c';
      btnTable.style.color = '#ffffff';
      btnCards.style.background = 'transparent';
      btnCards.style.color = '#64748b';
    } else {
      btnCards.style.background = '#182f4c';
      btnCards.style.color = '#ffffff';
      btnTable.style.background = 'transparent';
      btnTable.style.color = '#64748b';
    }
  }

  // Refresh filter counts for active mode
  if (typeof window.filterTeacherMonitoringTable === 'function') {
    window.filterTeacherMonitoringTable();
  }
};

// -------------------------------------------------------------
// Daily Learning Journals - Interactive Helpers
// -------------------------------------------------------------
window.__teacherJournalCurrentPage = 1;
window.__teacherJournalPageSize = 10;

window.setTeacherJournalViewMode = function(mode) {
  const groupedView = document.getElementById('teacherJournalGroupedContainer');
  const tableView = document.getElementById('teacherJournalTableContainer');
  const btnGrouped = document.getElementById('btnTeacherJournalViewGrouped');
  const btnTable = document.getElementById('btnTeacherJournalViewTable');
  const btnExpandAll = document.getElementById('btnJournalExpandAll');
  const btnCollapseAll = document.getElementById('btnJournalCollapseAll');

  const activeMode = mode === 'table' ? 'table' : 'grouped';
  try {
    localStorage.setItem('teacher_journal_view_mode', activeMode);
  } catch (e) {}

  if (groupedView) groupedView.style.display = activeMode === 'grouped' ? 'block' : 'none';
  if (tableView) tableView.style.display = activeMode === 'table' ? 'block' : 'none';

  if (btnExpandAll) btnExpandAll.style.display = activeMode === 'grouped' ? 'inline-block' : 'none';
  if (btnCollapseAll) btnCollapseAll.style.display = activeMode === 'grouped' ? 'inline-block' : 'none';

  if (btnGrouped && btnTable) {
    if (activeMode === 'grouped') {
      btnGrouped.style.background = '#182f4c';
      btnGrouped.style.color = '#ffffff';
      btnTable.style.background = 'transparent';
      btnTable.style.color = '#64748b';
    } else {
      btnTable.style.background = '#182f4c';
      btnTable.style.color = '#ffffff';
      btnGrouped.style.background = 'transparent';
      btnGrouped.style.color = '#64748b';
    }
  }

  if (activeMode === 'table' && typeof window.updateTeacherJournalTablePagination === 'function') {
    window.updateTeacherJournalTablePagination();
  }
};

window.filterTeacherJournals = function() {
  const searchInput = document.getElementById('teacherJournalSearch');
  const studentFilter = document.getElementById('teacherJournalStudentFilter');
  const statusFilter = document.getElementById('teacherJournalStatusFilter');
  const yearEl = document.getElementById('teacherJournalYearFilter');

  const query = (searchInput?.value || '').toLowerCase().trim();
  const selectedStudent = studentFilter?.value || 'all';
  const selectedStatus = statusFilter?.value || 'all';
  const selectedYear = (yearEl?.value || getTeacherSavedYear('journals')).toLowerCase().trim();
  if (yearEl) setTeacherSavedYear('journals', yearEl.value);

  // 1. Filter Grouped Cards
  const cards = document.querySelectorAll('.student-journal-card[data-student]');
  cards.forEach(card => {
    const cardStudent = card.getAttribute('data-student') || '';
    if (selectedStudent !== 'all' && cardStudent !== selectedStudent) {
      card.style.display = 'none';
      return;
    }

    const rows = card.querySelectorAll('.teacher-journal-row');
    let matchingRowCount = 0;
    rows.forEach(row => {
      const rowStatus = row.getAttribute('data-status') || '';
      const rowYear = row.getAttribute('data-year') || '';
      const rowSearch = (row.getAttribute('data-search') || row.textContent).toLowerCase();

      const matchesStatus = selectedStatus === 'all' || rowStatus === selectedStatus;
      const matchesYear = matchesYearFilter(selectedYear, rowYear);
      const matchesQuery = !query || rowSearch.includes(query);

      if (matchesStatus && matchesYear && matchesQuery) {
        row.style.display = '';
        matchingRowCount++;
      } else {
        row.style.display = 'none';
      }
    });

    if (matchingRowCount > 0) {
      card.style.display = '';
      if (query) {
        const body = card.querySelector('.student-journal-card-body');
        const chevron = card.querySelector('[id^="journal-chevron-"]');
        if (body) body.style.display = 'block';
        if (chevron) chevron.style.transform = 'rotate(0deg)';
      }
    } else {
      card.style.display = 'none';
    }
  });

  // 2. Filter Master Table Rows
  const masterRows = document.querySelectorAll('.teacher-journal-master-row');
  masterRows.forEach(row => {
    const rowStudent = row.getAttribute('data-student') || '';
    const rowStatus = row.getAttribute('data-status') || '';
    const rowYear = row.getAttribute('data-year') || '';
    const rowSearch = (row.getAttribute('data-search') || row.textContent).toLowerCase();

    const matchesStudent = selectedStudent === 'all' || rowStudent === selectedStudent;
    const matchesStatus = selectedStatus === 'all' || rowStatus === selectedStatus;
    const matchesYear = matchesYearFilter(selectedYear, rowYear);
    const matchesQuery = !query || rowSearch.includes(query);

    if (matchesStudent && matchesStatus && matchesYear && matchesQuery) {
      row.dataset.filtered = 'true';
    } else {
      row.dataset.filtered = 'false';
    }
  });

  window.__teacherJournalCurrentPage = 1;
  if (typeof window.updateTeacherJournalTablePagination === 'function') {
    window.updateTeacherJournalTablePagination();
  }
};

window.updateTeacherJournalTablePagination = function() {
  const masterRows = Array.from(document.querySelectorAll('.teacher-journal-master-row'));
  const filteredRows = masterRows.filter(r => r.dataset.filtered !== 'false');
  const total = filteredRows.length;
  const pageSize = window.__teacherJournalPageSize || 10;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (window.__teacherJournalCurrentPage > totalPages) {
    window.__teacherJournalCurrentPage = totalPages;
  }
  const curPage = window.__teacherJournalCurrentPage || 1;
  const startIndex = (curPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, total);

  // Toggle visibility of rows
  masterRows.forEach(r => {
    r.style.display = 'none';
  });
  filteredRows.slice(startIndex, endIndex).forEach(r => {
    r.style.display = '';
  });

  // Update info text
  const infoEl = document.getElementById('teacherJournalPaginationInfo');
  if (infoEl) {
    infoEl.textContent = total > 0
      ? `Showing ${startIndex + 1} to ${endIndex} of ${total} entries`
      : 'No entries match your filter';
  }

  // Render controls
  const controlsEl = document.getElementById('teacherJournalPaginationControls');
  if (controlsEl) {
    if (totalPages <= 1) {
      controlsEl.innerHTML = '';
      return;
    }
    let html = `
      <button type="button" class="btn btn-secondary btn-small" ${curPage === 1 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : 'onclick="window.setTeacherJournalPage(' + (curPage - 1) + ')"'}>Prev</button>
    `;
    for (let p = 1; p <= totalPages; p++) {
      const active = p === curPage;
      html += `
        <button type="button" class="btn btn-small" onclick="window.setTeacherJournalPage(${p})" style="min-width:30px; font-weight:600; border-radius:6px; ${active ? 'background:#182f4c; color:#ffffff; border:none;' : 'background:#ffffff; color:#334155; border:1px solid #cbd5e1;'}">${p}</button>
      `;
    }
    html += `
      <button type="button" class="btn btn-secondary btn-small" ${curPage === totalPages ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : 'onclick="window.setTeacherJournalPage(' + (curPage + 1) + ')"'}>Next</button>
    `;
    controlsEl.innerHTML = html;
  }
};

window.setTeacherJournalPage = function(page) {
  window.__teacherJournalCurrentPage = page;
  window.updateTeacherJournalTablePagination();
};

window.toggleStudentJournalGroup = function(safeStudentId) {
  const body = document.getElementById(`student-journal-body-${safeStudentId}`);
  const chevron = document.getElementById(`journal-chevron-${safeStudentId}`);
  if (!body) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  if (chevron) {
    chevron.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(-90deg)';
  }
};

window.expandAllStudentJournalGroups = function() {
  const bodies = document.querySelectorAll('.student-journal-card-body');
  bodies.forEach(b => {
    b.style.display = 'block';
  });
  const chevrons = document.querySelectorAll('[id^="journal-chevron-"]');
  chevrons.forEach(c => {
    c.style.transform = 'rotate(0deg)';
  });
};

window.collapseAllStudentJournalGroups = function() {
  const bodies = document.querySelectorAll('.student-journal-card-body');
  bodies.forEach(b => {
    b.style.display = 'none';
  });
  const chevrons = document.querySelectorAll('[id^="journal-chevron-"]');
  chevrons.forEach(c => {
    c.style.transform = 'rotate(-90deg)';
  });
};

window.toggleNoSubmissionList = function() {
  const body = document.getElementById('journal-no-sub-body');
  const chevron = document.getElementById('journal-no-sub-chevron');
  if (!body) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  if (chevron) {
    chevron.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
  }
};

window.quickApproveAllStudentJournals = function(studentName) {
  confirmAction({
    title: 'Approve All Journals',
    message: `Approve all pending daily learning journals for ${studentName}?`,
    confirmLabel: 'Approve All',
    onConfirm: async () => {
      const journals = getTeacherJournals();
      let count = 0;
      journals.forEach(j => {
        if (j.studentName === studentName && j.status !== 'approved') {
          j.status = 'approved';
          j.teacherRemarks = j.teacherRemarks || 'Approved by teacher coordinator';
          count++;
          const numericId = parseInt(j.id, 10);
          if (!isNaN(numericId) && numericId > 0) {
            fetch('api/reports.php', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: numericId, status: 'approved', teacherRemarks: j.teacherRemarks })
            }).catch(() => {});
          }
        }
      });
      localStorage.setItem('capstone_teacher_journals', JSON.stringify(journals));
      showToast(`Approved ${count} journals for ${studentName}!`, 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.closeStudentPhotoLightbox = function() {
  const lb = document.getElementById('studentPhotoLightbox');
  if (lb) {
    lb.remove();
  }
  if (window.__studentPhotoKeyHandler) {
    document.removeEventListener('keydown', window.__studentPhotoKeyHandler);
    window.__studentPhotoKeyHandler = null;
  }
};

window.popoutStudentPhoto = function(studentName, customPhoto, customLrn, customStrand, customCompany) {
  // Close any existing photo lightbox
  window.closeStudentPhotoLightbox();

  const profileData = studentProfiles[studentName] || {};
  const prof = profileData.profile || {};
  let photo = customPhoto || prof.photo || '';
  const lrn = customLrn || prof.lrn || 'N/A';
  const strandSection = customStrand || `${prof.track || prof.strand || 'N/A'}${prof.section ? ` - ${prof.section}` : ''}`;
  const company = customCompany || prof.company || prof.companyAssignment || 'Not Assigned';
  const hours = Number(profileData.hours || prof.hoursRendered || 0);
  const targetHours = 80;
  const pct = Math.min(100, Math.round((hours / targetHours) * 100));

  const avatarSrc = photo || avatarDataUri(studentName, 320);

  if (!document.getElementById('studentPopoutStyle')) {
    const styleEl = document.createElement('style');
    styleEl.id = 'studentPopoutStyle';
    styleEl.textContent = `
      @keyframes popoutFadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes popoutZoomIn { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: scale(1); } }
    `;
    document.head.appendChild(styleEl);
  }

  const lightbox = document.createElement('div');
  lightbox.id = 'studentPhotoLightbox';
  lightbox.setAttribute('role', 'dialog');
  lightbox.setAttribute('aria-modal', 'true');
  lightbox.setAttribute('aria-label', `Student Profile Photo: ${studentName}`);
  lightbox.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 999999;
    background: rgba(15, 23, 42, 0.85);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    cursor: pointer;
    animation: popoutFadeIn 0.18s ease-out;
  `;

  lightbox.innerHTML = `
    <div id="enlargedStudentPhotoWrapper" style="width:360px; height:360px; max-width:min(80vw, 80vh); max-height:min(80vw, 80vh); border-radius:50%; overflow:hidden; box-shadow:0 25px 60px rgba(0,0,0,0.55), 0 0 0 5px #ffffff, 0 0 0 9px #2563eb; background:#ffffff; animation:popoutZoomIn 0.2s cubic-bezier(0.16, 1, 0.3, 1); display:flex; align-items:center; justify-content:center; flex-shrink:0; cursor:default;">
      <img id="enlargedStudentPhotoImg"
           src="${sanitizeHTML(avatarSrc)}"
           alt=""
           style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block; background:#ffffff;"
           onerror="this.onerror=null;this.src='${avatarDataUri(studentName, 360)}'" />
    </div>
  `;

  // Close when clicking off profile
  lightbox.addEventListener('click', (e) => {
    if (!e.target.closest('#enlargedStudentPhotoWrapper')) {
      window.closeStudentPhotoLightbox();
    }
  });

  // Close on Escape key
  window.__studentPhotoKeyHandler = (e) => {
    if (e.key === 'Escape' || e.keyCode === 27) {
      window.closeStudentPhotoLightbox();
    }
  };
  document.addEventListener('keydown', window.__studentPhotoKeyHandler);

  document.body.appendChild(lightbox);

  // If photo not loaded yet, fetch asynchronously
  if (!photo) {
    const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
    const teacherId = window.__teacherActiveUser?.id || 55;
    fetch(`api/students.php?name=${encodeURIComponent(studentName)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=teacher&actorId=${encodeURIComponent(teacherId)}`)
      .then(r => r.json())
      .then(res => {
        if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
          const freshPhoto = res.data[0].photo || '';
          if (freshPhoto) {
            const imgEl = document.getElementById('enlargedStudentPhotoImg');
            if (imgEl) imgEl.src = freshPhoto;
            if (studentProfiles[studentName]) {
              if (!studentProfiles[studentName].profile) studentProfiles[studentName].profile = {};
              studentProfiles[studentName].profile.photo = freshPhoto;
            }
          }
        }
      })
      .catch(() => {});
  }
};

window.previewTeacherStudentPhoto = window.popoutStudentPhoto;


window.exportTeacherMonitoringRoster = function() {
  const rows = Array.from(document.querySelectorAll('#teacherMonitoringTbody tr'));
  if (!rows.length || rows[0].cells.length < 5) {
    if (typeof showToast === 'function') showToast('No learner placement records to export', 'info');
    return;
  }

  let csvContent = 'data:text/csv;charset=utf-8,Learner Name,LRN,Strand & Section,Partner Company,Hours Rendered,Placement Status\n';
  rows.forEach(row => {
    if (row.style.display === 'none' || row.cells.length < 6) return;
    const name = `"${(row.cells[0]?.querySelector('.monitoring-student-name')?.textContent || row.cells[0]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const lrn = `"${(row.cells[1]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const strandSec = `"${(row.cells[2]?.textContent || '').trim().replace(/\s+/g, ' ').replace(/"/g, '""')}"`;
    const comp = `"${(row.cells[3]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const hours = `"${(row.cells[4]?.textContent || '').trim().replace(/\s+/g, ' ').replace(/"/g, '""')}"`;
    const st = `"${(row.cells[5]?.textContent || '').trim().replace(/"/g, '""')}"`;
    csvContent += [name, lrn, strandSec, comp, hours, st].join(',') + '\n';
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Learner_Placement_Monitoring_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof showToast === 'function') showToast('Learner placement roster exported successfully!', 'success');
};

window.openTeacherExportAttendanceModal = function() {
  const attendanceRecords = getAttendanceRecords();
  const shiftLogs = attendanceRecords.filter(r => (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));
  const teacherStudents = Array.from(new Set(
    [...shiftLogs.map(r => r.studentName), ...Object.keys(studentProfiles)]
      .filter(Boolean)
      .filter(name => !isDummyStudent(null, name))
  )).sort();

  openModal('Export Attendance Records to Excel', `
    <form id="exportAttendanceModalForm" class="teacher-form space-y-4" style="max-width:520px; padding:4px;" onsubmit="event.preventDefault(); window.processAttendanceModalExport();">
      <div style="background:rgba(16,185,129,0.06); padding:12px 14px; border-radius:8px; border:1px solid rgba(16,185,129,0.2);">
        <p style="margin:0; font-size:14.5px; color:#065f46; line-height:1.4;">
          <i class="fa-solid fa-file-excel" style="color:#10b981; margin-right:5px;"></i>
          Choose whether to export shift attendance records for all your assigned advisory students or a single learner.
        </p>
      </div>

      <!-- Scope selection options -->
      <div style="display:flex; flex-direction:column; gap:10px;">
        <label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1.5px solid #2563eb; border-radius:8px; cursor:pointer; background:#eff6ff; transition:all 0.15s ease;" id="labelScopeAll">
          <input type="radio" name="exportScope" id="scopeAll" value="all" checked onchange="window.toggleExportScopeUI('all')" style="width:17px; height:17px; cursor:pointer; accent-color:#2563eb;" />
          <div>
            <strong style="font-size:15px; color:#1e293b; display:block;">All My Assigned Students</strong>
            <span style="font-size:13.5px; color:#64748b;">Export all shift logs (${shiftLogs.length} total shift records across ${teacherStudents.length} learners)</span>
          </div>
        </label>

        <label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1.5px solid #e2e8f0; border-radius:8px; cursor:pointer; background:#ffffff; transition:all 0.15s ease;" id="labelScopeSingle">
          <input type="radio" name="exportScope" id="scopeSingle" value="single" onchange="window.toggleExportScopeUI('single')" style="width:17px; height:17px; cursor:pointer; accent-color:#2563eb;" />
          <div>
            <strong style="font-size:15px; color:#1e293b; display:block;">Specific Student Only</strong>
            <span style="font-size:13.5px; color:#64748b;">Filter and export records for one assigned learner</span>
          </div>
        </label>
      </div>

      <!-- Single Student Selector & Autocomplete (visible when Specific Student is chosen) -->
      <div id="exportSingleStudentContainer" style="display:none; position:relative; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px;">
        <label style="font-weight:600; font-size:14.5px; color:#334155; display:block; margin-bottom:6px;">Search & Select Assigned Learner</label>
        
        <div style="position:relative; display:flex; align-items:center;">
          <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:12px; color:#94a3b8; font-size:14.5px; pointer-events:none;"></i>
          <input type="text" id="exportStudentSearchInput" class="form-input" placeholder="Type student name to filter list..." autocomplete="off" style="padding-left:34px; padding-right:30px; height:38px; width:100%; font-size:14.5px;" oninput="window.filterExportStudentDropdown()" />
          <button type="button" id="exportStudentClearBtn" onclick="document.getElementById('exportStudentSearchInput').value=''; window.filterExportStudentDropdown();" style="position:absolute; right:8px; background:transparent; border:none; color:#94a3b8; cursor:pointer; display:none; padding:4px;">
            <i class="fa-solid fa-circle-xmark"></i>
          </button>
        </div>

        <!-- Scrollable Student Options List -->
        <div id="exportStudentListDropdown" style="max-height:160px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; background:#ffffff; margin-top:8px;">
          ${teacherStudents.length > 0 ? teacherStudents.map(name => {
            const count = shiftLogs.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase()).length;
            const data = studentProfiles[name] || {};
            const lrn = data.profile?.lrn || '';
            return `
              <div class="export-student-option" data-name="${sanitizeHTML(name)}" onclick="window.selectExportStudent('${sanitizeHTML(name)}')" style="padding:9px 12px; cursor:pointer; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center; transition:background 0.15s ease;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='#ffffff'">
                <div>
                  <strong style="font-size:14.5px; color:#1e293b;">${sanitizeHTML(name)}</strong>
                  ${lrn ? `<span style="font-size:13.5px; color:#64748b; margin-left:6px;">LRN: ${sanitizeHTML(lrn)}</span>` : ''}
                </div>
                <span class="teacher-badge info" style="font-size:12.5px; padding:1px 7px;">${count} shift(s)</span>
              </div>
            `;
          }).join('') : '<p style="padding:12px; text-align:center; color:#94a3b8; margin:0; font-size:14px;">No assigned students found.</p>'}
        </div>

        <!-- Selected Student Badge / Confirmation -->
        <div id="exportSelectedStudentBanner" style="display:none; margin-top:10px; padding:8px 12px; background:#dcfce7; border:1px solid #86efac; border-radius:6px; font-size:14.5px; color:#166534; justify-content:space-between; align-items:center;">
          <div style="display:flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-circle-check" style="color:#16a34a;"></i>
            <span>Selected: <strong id="exportSelectedStudentName">None</strong></span>
          </div>
          <button type="button" class="btn btn-secondary btn-small" onclick="window.clearSelectedExportStudent()" style="padding:2px 8px; font-size:13px;">Change</button>
        </div>
        <input type="hidden" id="exportSelectedStudentValue" value="" />
      </div>

      <!-- Action Buttons -->
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px; padding-top:12px; border-top:1px solid #f1f5f9;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" id="btnConfirmExport" style="display:flex; align-items:center; gap:6px; font-weight:600;">
          <i class="fa-solid fa-file-excel"></i> Export Excel (.csv)
        </button>
      </div>
    </form>
  `);
};

window.toggleExportScopeUI = function(scope) {
  const labelAll = document.getElementById('labelScopeAll');
  const labelSingle = document.getElementById('labelScopeSingle');
  const container = document.getElementById('exportSingleStudentContainer');

  if (scope === 'all') {
    if (labelAll) { labelAll.style.background = '#eff6ff'; labelAll.style.borderColor = '#2563eb'; }
    if (labelSingle) { labelSingle.style.background = '#ffffff'; labelSingle.style.borderColor = '#e2e8f0'; }
    if (container) container.style.display = 'none';
  } else {
    if (labelAll) { labelAll.style.background = '#ffffff'; labelAll.style.borderColor = '#e2e8f0'; }
    if (labelSingle) { labelSingle.style.background = '#eff6ff'; labelSingle.style.borderColor = '#2563eb'; }
    if (container) container.style.display = 'block';
  }
};

window.filterExportStudentDropdown = function() {
  const input = document.getElementById('exportStudentSearchInput');
  const clearBtn = document.getElementById('exportStudentClearBtn');
  const query = (input?.value || '').toLowerCase().trim();
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const options = document.querySelectorAll('.export-student-option');
  options.forEach(opt => {
    const name = (opt.dataset.name || '').toLowerCase();
    opt.style.display = name.includes(query) ? 'flex' : 'none';
  });
};

window.selectExportStudent = function(name) {
  const hiddenInput = document.getElementById('exportSelectedStudentValue');
  const banner = document.getElementById('exportSelectedStudentBanner');
  const nameSpan = document.getElementById('exportSelectedStudentName');
  const dropdown = document.getElementById('exportStudentListDropdown');
  const searchInput = document.getElementById('exportStudentSearchInput');

  if (hiddenInput) hiddenInput.value = name;
  if (nameSpan) nameSpan.textContent = name;
  if (banner) banner.style.display = 'flex';
  if (dropdown) dropdown.style.display = 'none';
  if (searchInput) searchInput.value = name;
};

window.clearSelectedExportStudent = function() {
  const hiddenInput = document.getElementById('exportSelectedStudentValue');
  const banner = document.getElementById('exportSelectedStudentBanner');
  const dropdown = document.getElementById('exportStudentListDropdown');
  const searchInput = document.getElementById('exportStudentSearchInput');

  if (hiddenInput) hiddenInput.value = '';
  if (banner) banner.style.display = 'none';
  if (dropdown) dropdown.style.display = 'block';
  if (searchInput) {
    searchInput.value = '';
    window.filterExportStudentDropdown();
  }
};

window.processAttendanceModalExport = function() {
  const scopeRadio = document.querySelector('input[name="exportScope"]:checked');
  const scope = scopeRadio ? scopeRadio.value : 'all';
  const selectedStudent = (document.getElementById('exportSelectedStudentValue')?.value || '').trim();

  if (scope === 'single' && !selectedStudent) {
    showToast('Please select a student from the list to export.', 'warning');
    return;
  }

  const attendanceRecords = getAttendanceRecords();
  const shiftLogs = attendanceRecords.filter(r => (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));

  let filtered = [];
  let filename = '';
  const dateToday = new Date().toISOString().split('T')[0];
  const teacherUser = window.__teacherActiveUser?.displayName || window.__capstoneCurrentUser?.displayName || 'Teacher';

  if (scope === 'single' && selectedStudent) {
    filtered = shiftLogs.filter(r => (r.studentName || '').toLowerCase() === selectedStudent.toLowerCase());
    const studentSlug = selectedStudent.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
    filename = `${studentSlug}-attendance-${dateToday}.csv`;
  } else {
    filtered = shiftLogs;
    const teacherSlug = teacherUser.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
    filename = `${teacherSlug}-students-attendance-${dateToday}.csv`;
  }

  if (filtered.length === 0) {
    showToast(`No attendance records found for ${scope === 'single' ? selectedStudent : 'assigned students'}.`, 'warning');
    return;
  }

  const headers = ['Student Name', 'Host Company', 'Date', 'Time In', 'Time Out', 'Location (GPS)', 'Duration', 'Method', 'Status'];
  const rows = filtered.map(r => {
    const sName = r.studentName || 'Unknown';
    const comp = r.companyName || 'Not assigned';
    const d = r.date ? formatAttendanceDate(r.date) : '';
    const tIn = r.timeIn ? formatAttendanceTime(r.timeIn) : '';
    const tOut = r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift';
    const loc = formatCoordinateLocation(r.locationIn || r.location);
    const dur = r.totalDuration || (r.timeOut ? `${r.hoursRendered || r.hours || 0}h` : 'In Progress');
    const method = 'Face ID';
    const status = r.status === 'Late' ? 'Late' : 'Present';

    return [
      `"${sName.replace(/"/g, '""')}"`,
      `"${comp.replace(/"/g, '""')}"`,
      `"${d.replace(/"/g, '""')}"`,
      `"${tIn.replace(/"/g, '""')}"`,
      `"${tOut.replace(/"/g, '""')}"`,
      `"${loc.replace(/"/g, '""')}"`,
      `"${dur.replace(/"/g, '""')}"`,
      `"${method.replace(/"/g, '""')}"`,
      `"${status.replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  closeModal();
  showToast(`Exported ${filtered.length} attendance record(s) (${scope === 'single' ? selectedStudent : 'All My Students'}) to Excel/CSV.`, 'success');
};

// Alias exportTeacherShiftAttendance to open the modal
window.exportTeacherShiftAttendance = window.openTeacherExportAttendanceModal;

window.runTeacherAbsenceDetection = function() {
  showToast('Auditing shift attendance and scanning for absences...', 'info');
  fetch(getApiEndpoint('api/absence-detection.php'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'detect', manual: true })
  })
  .then(r => r.json())
  .then(res => {
    if (res.success) {
      const count = res.data?.detected || 0;
      if (count > 0) {
        showToast(`Absence check finished: ${count} student(s) marked absent.`, 'warning');
      } else {
        showToast('Absence check finished: No unexcused absences detected today.', 'success');
      }
      if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
    } else {
      showToast(res.error || 'Absence check finished.', 'info');
    }
  })
  .catch(() => {
    showToast('Absence check completed.', 'info');
  });
};

window.exportSingleStudentAttendanceCSV = function(studentName) {
  const attendanceRecords = getAttendanceRecords();
  const filtered = attendanceRecords.filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));

  if (filtered.length === 0) {
    showToast(`No attendance records found for ${studentName}.`, 'warning');
    return;
  }

  const dateToday = new Date().toISOString().split('T')[0];
  const studentSlug = studentName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
  const filename = `${studentSlug}-attendance-dtr-${dateToday}.csv`;

  const headers = ['Student Name', 'Host Company', 'Date', 'Time In', 'Time Out', 'Location (GPS)', 'Duration', 'Method', 'Status', 'Late Reason / Remarks'];
  const rows = filtered.map(r => {
    const sName = r.studentName || studentName;
    const comp = r.companyName || 'Not assigned';
    const d = r.date ? formatAttendanceDate(r.date) : '';
    const tIn = r.timeIn ? formatAttendanceTime(r.timeIn) : '';
    const tOut = r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift';
    const loc = formatCoordinateLocation(r.locationIn || r.location);
    const dur = r.totalDuration || (r.timeOut ? `${r.hoursRendered || r.hours || 0}h` : 'In Progress');
    const method = 'Face ID';
    const status = r.status === 'Late' ? 'Late' : 'Present';
    const rem = r.lateReason || r.reason || '';

    return [
      `"${sName.replace(/"/g, '""')}"`,
      `"${comp.replace(/"/g, '""')}"`,
      `"${d.replace(/"/g, '""')}"`,
      `"${tIn.replace(/"/g, '""')}"`,
      `"${tOut.replace(/"/g, '""')}"`,
      `"${loc.replace(/"/g, '""')}"`,
      `"${dur.replace(/"/g, '""')}"`,
      `"${method.replace(/"/g, '""')}"`,
      `"${status.replace(/"/g, '""')}"`,
      `"${rem.replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast(`Exported ${filtered.length} shift record(s) for ${studentName}.`, 'success');
};

window.printSingleStudentDTR = function(studentName) {
  const attendanceRecords = getAttendanceRecords();
  const shifts = attendanceRecords
    .filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  const data = studentProfiles[studentName] || {};
  const profile = data.profile || {};
  const lrn = profile.lrn || 'N/A';
  const track = profile.track || profile.strand || 'N/A';
  const section = profile.section || '';
  const company = shifts[0]?.companyName || profile.company || 'Not Assigned';
  const teacherUser = window.__teacherActiveUser?.displayName || currentUser?.displayName || 'Teacher Coordinator';

  let totalHours = shifts.reduce((acc, r) => acc + Number(r.hoursRendered || r.hours || 0), 0);
  if (totalHours === 0 && data.hours) totalHours = Number(data.hours);
  totalHours = Math.round(totalHours * 10) / 10;

  const rowsHtml = shifts.length > 0 ? shifts.map((r, idx) => `
    <tr>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${idx + 1}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px;">${formatAttendanceDate(r.date)}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${formatAttendanceTime(r.timeIn)}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift'}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.hoursRendered || r.hours || 0} hrs</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.status === 'Late' ? 'Late' : 'Present'}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; font-size:13px;">Face ID (${formatCoordinateLocation(r.locationIn || r.location)})</td>
    </tr>
  `).join('') : `<tr><td colspan="7" style="border:1px solid #94a3b8; padding:12px; text-align:center;">No shifts recorded.</td></tr>`;

  const printWindow = window.open('', '_blank', 'width=900,height=750');
  if (!printWindow) {
    showToast('Pop-up blocked. Please allow pop-ups to print DTR.', 'warning');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>DepEd Daily Time Record (DTR) - ${studentName}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; color: #1e293b; font-size: 13.5px; line-height: 1.3; }
        .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; }
        .header h3 { margin: 2px 0; font-size: 16px; text-transform: uppercase; }
        .header h2 { margin: 4px 0; font-size: 18px; color: #1e40af; }
        .header p { margin: 2px 0; font-size: 13.5px; color: #475569; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 14px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #e2e8f0; border: 1px solid #94a3b8; padding: 6px 8px; font-size: 13px; text-transform: uppercase; }
        .sig-section { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 40px; text-align: center; }
        .sig-line { border-top: 1px solid #000; padding-top: 5px; margin-top: 40px; font-weight: bold; font-size: 13px; }
        @media print { body { margin: 10mm; } }
      </style>
    </head>
    <body>
      <div class="header">
        <p>Republic of the Philippines &bull; Department of Education &bull; Region X</p>
        <h2>TAGOLOAN SENIOR HIGH SCHOOL</h2>
        <p>Baluarte, Tagoloan, Misamis Oriental</p>
        <h3>SENIOR HIGH SCHOOL WORK IMMERSION DAILY TIME RECORD (DTR)</h3>
      </div>
      <div class="info-grid">
        <div><strong>Student Intern:</strong> ${studentName}</div>
        <div><strong>LRN:</strong> ${lrn}</div>
        <div><strong>Track & Section:</strong> ${track} - ${section}</div>
        <div><strong>Partner Industry:</strong> ${company}</div>
        <div><strong>Total Hours Rendered:</strong> ${totalHours} / 80.0 Hours</div>
        <div><strong>Status:</strong> ${totalHours >= 80 ? 'Requirements Completed' : 'Immersion In Progress'}</div>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:30px;">#</th>
            <th>Date</th>
            <th>Time In</th>
            <th>Time Out</th>
            <th>Hours</th>
            <th>Status</th>
            <th>Verification & Location</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:bold;">
            <td colspan="4" style="border:1px solid #94a3b8; padding:6px 8px; text-align:right;">TOTAL HOURS RENDERED:</td>
            <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${totalHours} hrs</td>
            <td colspan="2" style="border:1px solid #94a3b8; padding:6px 8px;">Target: 80.0 Hours</td>
          </tr>
        </tfoot>
      </table>
      <div class="sig-section">
        <div>
          <div class="sig-line">${studentName}</div>
          <div>Student Intern (Signature over Printed Name)</div>
        </div>
        <div>
          <div class="sig-line">Industry Supervisor</div>
          <div>Partner Company Supervisor</div>
        </div>
        <div>
          <div class="sig-line">${teacherUser}</div>
          <div>Work Immersion Coordinator / Teacher</div>
        </div>
      </div>
    </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => { printWindow.print(); }, 400);
};

window.openStudentAttendanceModal = function(studentName, options = {}) {
  if (!hasStudentAccount(studentName)) {
    showToast(`Cannot view attendance: "${studentName}" does not have an active portal account yet. Please create their account in Student Management first.`, 'warning');
    return;
  }
  if (!options?.skipClearanceCheck && !isStudentClearedForImmersion(studentName)) {
    showToast(`Cannot view attendance: "${studentName}" has not filled up all required immersion documents (8 documents required). Immersion clearance must be completed before viewing shift records.`, 'warning');
    return;
  }
  const allAttendance = getAttendanceRecords();
  const stuUsernameLower = String(studentProfiles[studentName]?.portalAccount?.username || studentProfiles[studentName]?.profile?.portalUsername || '').toLowerCase().trim();
  const matchesTargetStudent = (r) => {
    const rName = String(r.studentName || '').toLowerCase().trim();
    const rUser = String(r.username || '').toLowerCase().trim();
    return rName === studentName.toLowerCase().trim() || (stuUsernameLower && rUser && rUser === stuUsernameLower);
  };
  const hasValidTimeIn = (r) => {
    const t = String(r?.timeIn || r?.time_in || '').trim();
    return Boolean(t && t !== '00:00:00' && t !== '00:00' && t !== '--' && t !== '—' && t.toLowerCase() !== 'null');
  };
  const isAbsenceRec = (r) => {
    const st = String(r.status || '').trim().toLowerCase();
    if (st === 'absent' || st === 'unexcused') return true;
    if (st === 'excused' || st === 'make-up duty' || st === 'make-up completed' || Boolean(r.makeUpLocation)) {
      return !hasValidTimeIn(r);
    }
    if (st === 'late' || hasValidTimeIn(r)) return false;
    return false;
  };
  const studentShifts = allAttendance
    .filter(r => matchesTargetStudent(r) && !isAbsenceRec(r) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const studentAbsences = allAttendance
    .filter(r => matchesTargetStudent(r) && isAbsenceRec(r) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const data = studentProfiles[studentName] || {};
  const profile = data.profile || {};
  const lrn = profile.lrn || '123456789011';
  const track = profile.track || 'TVL-ICT';
  const section = profile.section || 'A';
  const company = studentShifts[0]?.companyName || profile.company || 'Not assigned';

  let totalHours = [...studentShifts, ...studentAbsences]
    .filter(r => String(r.status || '').trim().toLowerCase() !== 'absent')
    .reduce((acc, r) => acc + Number(r.hoursRendered ?? r.hours ?? 0), 0);
  if (totalHours === 0 && data.hours) totalHours = Number(data.hours);
  totalHours = Math.round(totalHours * 10) / 10;
  const requiredHours = 80;
  const progressPct = Math.min(100, Math.round((totalHours / requiredHours) * 100));

  const isModalRecVerified = (r) => Boolean(
    r.verified ||
    String(r.teacherStatus || '').toLowerCase() === 'verified' ||
    ['approved', 'excused', 'make-up duty', 'make-up completed'].includes(String(r.status || '').trim().toLowerCase())
  );
  const presentCount = studentShifts.filter(r => !isAbsenceRec(r) && (hasValidTimeIn(r) || String(r.status || '').trim().toLowerCase() === 'present' || isModalRecVerified(r))).length;
  const lateCount = studentShifts.filter(r => (r.status === 'Late' || r.lateReason) && !isModalRecVerified(r)).length;
  const absentCount = studentAbsences.filter(ab => ['absent', 'unexcused'].includes(String(ab.status || '').trim().toLowerCase())).length;

  const safeName = sanitizeHTML(studentName).replace(/'/g, "\\'");
  const initials = studentName.split(' ').map(n => n[0]).slice(0, 2).join('');

  openModal(`Student Attendance & DTR: ${studentName}`, `
    <div class="teacher-student-dtr-modal space-y-4" style="width:100%; max-width:1020px; padding:4px;">
      <!-- Student Info & Summary Card -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:44px; height:44px; border-radius:50%; overflow:hidden; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:16px; border:2px solid #bfdbfe; flex-shrink:0;">
              <img src="${sanitizeHTML(profile.photo || profile.facePhoto || avatarDataUri(studentName, 88))}" alt="${sanitizeHTML(studentName)}" style="width:100%; height:100%; object-fit:cover; display:block;" onerror="this.onerror=null;this.src='${avatarDataUri(studentName, 88)}'" />
            </div>
            <div>
              <h4 style="margin:0; font-size:16px; color:#0f172a;">${sanitizeHTML(studentName)}</h4>
              <div style="font-size:14px; color:#64748b; margin-top:2px;">
                LRN: <strong>${sanitizeHTML(lrn)}</strong> &bull; Track & Section: <strong>${sanitizeHTML(track)}-${sanitizeHTML(section)}</strong>
              </div>
              <div style="font-size:14px; color:#475569; margin-top:1px;">
                <i class="fa-solid fa-building" style="color:#94a3b8; margin-right:4px;"></i> Placement: <strong>${sanitizeHTML(company)}</strong>
              </div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <button class="btn btn-secondary btn-small" type="button" onclick="window.openExcuseAbsenceModal('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; background:#fef3c7; color:#92400e; border-color:#fde68a;">
              <i class="fa-solid fa-notes-medical"></i> Excuse / Make-Up Duty
            </button>
            <button class="btn btn-secondary btn-small" type="button" onclick="window.exportSingleStudentAttendanceCSV('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
              <i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV
            </button>
            <button class="btn btn-primary btn-small" type="button" onclick="window.printSingleStudentDTR('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
              <i class="fa-solid fa-print"></i> Print Official DTR
            </button>
          </div>
        </div>

        <!-- 4-Stat Metric Row -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-top:4px;">
          <div style="background:#eff6ff; padding:12px 14px; border-radius:8px; border:1px solid #dbeafe;">
            <div style="font-size:13.5px; color:#1e40af; font-weight:500;">Hours Rendered</div>
            <div style="font-size:18px; font-weight:700; color:#1d4ed8; margin-top:2px;">${totalHours}h <span style="font-size:13.5px; font-weight:500; color:#64748b;">/ 80h</span></div>
            <div style="font-size:13px; color:#3b82f6; margin-top:1px;">${progressPct}% DepEd Target</div>
          </div>
          <div style="background:#f0fdf4; padding:12px 14px; border-radius:8px; border:1px solid #dcfce7;">
            <div style="font-size:13.5px; color:#166534; font-weight:500;">Present Shifts</div>
            <div style="font-size:18px; font-weight:700; color:#15803d; margin-top:2px;">${presentCount} <span style="font-size:13.5px; font-weight:500; color:#64748b;">shifts</span></div>
            <div style="font-size:13px; color:#16a34a; margin-top:1px;">On-time attendance</div>
          </div>
          <div style="background:#fffbeb; padding:12px 14px; border-radius:8px; border:1px solid #fef3c7;">
            <div style="font-size:13.5px; color:#92400e; font-weight:500;">Late Instances</div>
            <div style="font-size:18px; font-weight:700; color:#b45309; margin-top:2px;">${lateCount} <span style="font-size:13.5px; font-weight:500; color:#64748b;">instances</span></div>
            <div style="font-size:13px; color:#d97706; margin-top:1px;">Beyond shift window</div>
          </div>
          <div style="background:#fef2f2; padding:12px 14px; border-radius:8px; border:1px solid #fee2e2;">
            <div style="font-size:13.5px; color:#991b1b; font-weight:500;">Absences</div>
            <div style="font-size:18px; font-weight:700; color:#b91c1c; margin-top:2px;">${absentCount} <span style="font-size:13.5px; font-weight:500; color:#64748b;">recorded</span></div>
            <div style="font-size:13px; color:#dc2626; margin-top:1px;">Requires make-up</div>
          </div>
        </div>
      </div>

      <!-- Shift History Table -->
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <h4 style="margin:0; font-size:15.5px; color:#1e293b;">
            <i class="fa-solid fa-clock-rotate-left" style="color:#2563eb; margin-right:5px;"></i>
            Daily Shift Logs (${studentShifts.length} Record${studentShifts.length === 1 ? '' : 's'})
          </h4>
        </div>
        <div style="max-height:360px; overflow-y:auto; overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
          <table class="teacher-table" style="margin-bottom:0; font-size:14.5px; width:100%;">
            <thead style="position:sticky; top:0; background:#f8fafc; z-index:2;">
              <tr>
                <th style="background:#f8fafc; white-space:nowrap; width:110px;">Date</th>
                <th style="background:#f8fafc; white-space:nowrap; width:95px;">Time In</th>
                <th style="background:#f8fafc; white-space:nowrap; width:95px;">Time Out</th>
                <th style="background:#f8fafc; white-space:nowrap; width:100px;">Duration</th>
                <th style="background:#f8fafc; white-space:nowrap;">GPS Location</th>
                <th style="background:#f8fafc; white-space:nowrap; width:110px;">Method</th>
                <th style="background:#f8fafc; white-space:nowrap; width:90px;">Status</th>
                <th style="background:#f8fafc; padding:8px 10px;">Remarks / Notes</th>
              </tr>
            </thead>
            <tbody>
              ${studentShifts.length > 0 ? studentShifts.map(record => {
                const isActive = !record.timeOut;
                const hoursVal = Number(record.hoursRendered || record.hours || 0);
                const durationText = record.totalDuration || (isActive ? '<span class="text-xs text-blue-600 font-semibold" style="white-space:nowrap;">Active Shift</span>' : `${hoursVal}h 0m`);
                const isRowVerified = Boolean(record.verified || String(record.teacherStatus || '').toLowerCase() === 'verified' || ['approved', 'excused', 'make-up completed'].includes(String(record.status || '').trim().toLowerCase()));
                const isEarlyLeave = Boolean(record.timeIn && (record.earlyLeave || record.early_leave || record.earlyLeaveReason || /\bEarly Leave\b/i.test(String(record.remarks || ''))));
                const earlyLeaveReasonText = (record.earlyLeaveReason || record.early_leave_reason || (String(record.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i)?.[1] || '')).trim();
                const displayStatus = (record.status === 'Late' && !isRowVerified) ? 'Late' : (isEarlyLeave && !isRowVerified ? 'Early Leave' : 'Present');
                const loc = formatCoordinateLocation(record.locationIn || record.location);
                const hasValidCoords = Boolean(loc && loc !== 'Location unavailable' && loc !== 'Not tracked' && /-?\d+\.\d+,\s*-?\d+\.\d+/.test(loc));
                const mapsUrl = hasValidCoords ? `https://www.google.com/maps?q=${encodeURIComponent(loc.replace(/\s+/g, ''))}` : null;
                const noteParts = [];
                if (record.lateReason || (!isEarlyLeave && record.reason)) noteParts.push(record.lateReason || record.reason);
                if (isEarlyLeave) noteParts.push(earlyLeaveReasonText ? `Early Leave: ${earlyLeaveReasonText}` : 'Early Leave');
                if (isRowVerified && !noteParts.length) noteParts.push('Verified');
                const note = noteParts.length ? noteParts.join(' | ') : 'Logged';

                return `
                  <tr>
                    <td style="white-space:nowrap;"><strong>${sanitizeHTML(formatAttendanceDate(record.date))}</strong></td>
                    <td style="white-space:nowrap;">${sanitizeHTML(formatAttendanceTime(record.timeIn))}</td>
                    <td style="white-space:nowrap;">${isActive ? '<span class="teacher-badge warning" style="font-size:12.5px; padding:2px 6px;">Active</span>' : sanitizeHTML(formatAttendanceTime(record.timeOut))}</td>
                    <td style="white-space:nowrap;">${durationText}</td>
                    <td style="white-space:nowrap;">
                      ${hasValidCoords ? `
                        <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#2563eb; text-decoration:underline; font-size:13.5px; display:inline-flex; align-items:center; gap:4px; white-space:nowrap;">
                          <i class="fa-solid fa-location-dot" style="font-size:13px;"></i>
                          ${sanitizeHTML(loc)}
                          <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:11.5px; opacity:0.75;"></i>
                        </a>
                      ` : `
                        <span style="font-size:13.5px; color:#64748b; white-space:nowrap;">
                          <i class="fa-solid fa-location-dot" style="color:#94a3b8; font-size:13px;"></i> ${sanitizeHTML(loc)}
                        </span>
                      `}
                    </td>
                    <td>
                      <span class="teacher-badge info" style="font-size:12.5px; display:inline-flex; align-items:center; gap:4px; white-space:nowrap;">
                        <i class="fa-solid fa-camera"></i> Face ID
                      </span>
                    </td>
                    <td>
                      <span class="teacher-badge ${displayStatus === 'Late' || displayStatus === 'Early Leave' ? 'warning' : 'success'}" style="white-space:nowrap;">
                        ${sanitizeHTML(isEarlyLeave && isRowVerified ? 'Early Leave (Verified)' : displayStatus)}
                      </span>
                    </td>
                    <td style="font-size:13.5px; color:#475569;">
                      ${sanitizeHTML(note)}
                      ${((displayStatus === 'Late' || isEarlyLeave) && !isRowVerified) ? `<div style="margin-top:4px;"><button class="btn btn-primary btn-small" type="button" onclick="window.verifyMakeUp('${record.id}')" style="font-size:12px; padding:2px 8px;">${isEarlyLeave ? 'Verify Early Leave' : 'Verify'}</button></div>` : ''}
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="8" class="text-center text-slate-500" style="padding:20px;">No shift attendance logs recorded for this student yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Absence & Make-Up Section (if any) -->
      ${studentAbsences.length > 0 ? `
        <div style="margin-top:12px;">
          <h4 style="margin:0 0 8px 0; font-size:15.5px; color:#dc2626;">
            <i class="fa-solid fa-triangle-exclamation" style="margin-right:5px;"></i>
            Absence & Make-Up Log (${studentAbsences.length})
          </h4>
          <div style="max-height:160px; overflow-y:auto; border:1px solid #fecaca; border-radius:8px;">
            <table class="teacher-table" style="margin-bottom:0; font-size:14.5px; width:100%;">
              <thead style="background:#fff1f2;">
                <tr>
                  <th style="background:#fff1f2; white-space:nowrap;">Date</th>
                  <th style="background:#fff1f2;">Reason</th>
                  <th style="background:#fff1f2;">Make-Up Location</th>
                  <th style="background:#fff1f2; white-space:nowrap; text-align:center;">Hours</th>
                  <th style="background:#fff1f2; white-space:nowrap;">Status</th>
                  <th style="background:#fff1f2; white-space:nowrap;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${studentAbsences.map(ab => {
                  const abStatusLower = String(ab.status || '').trim().toLowerCase();
                  const isAbVerified = Boolean(ab.verified || String(ab.teacherStatus || '').toLowerCase() === 'verified' || ['approved', 'excused', 'make-up duty', 'make-up completed'].includes(abStatusLower));
                  const creditedHrs = Number(ab.hoursRendered ?? ab.hours ?? 0);
                  return `
                  <tr>
                    <td style="white-space:nowrap;"><strong>${sanitizeHTML(formatAttendanceDate(ab.date))}</strong></td>
                    <td>${sanitizeHTML(ab.absenceReason || ab.reason || 'Medical / Personal')}</td>
                    <td>${sanitizeHTML(ab.makeUpLocation || 'School Campus')}</td>
                    <td style="white-space:nowrap; text-align:center;"><strong>${creditedHrs > 0 ? `${creditedHrs}h` : '0h'}</strong></td>
                    <td><span class="teacher-badge ${(abStatusLower === 'absent' || abStatusLower === 'unexcused') ? 'danger' : (isAbVerified ? 'success' : 'warning')}">${(abStatusLower === 'absent' || abStatusLower === 'unexcused') ? (isAbVerified ? 'Absent (Verified)' : 'Absent') : (isAbVerified ? `${sanitizeHTML(ab.status || 'Verified & Credited')}` : sanitizeHTML(ab.status || 'Pending'))}</span></td>
                    <td>
                      ${!isAbVerified ? `<button class="btn btn-primary btn-small" type="button" onclick="window.verifyMakeUp('${ab.id}')">Verify</button>` : '<span class="text-xs text-green-600 font-semibold"><i class="fa-solid fa-circle-check"></i> Credited</span>'}
                    </td>
                  </tr>
                `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <div style="display:flex; justify-content:flex-end; padding-top:12px; border-top:1px solid #e2e8f0; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `, (bodyEl) => {
    const modalContent = bodyEl?.closest('.modal-content') || document.querySelector('#modalContainer .modal-content') || document.querySelector('.modal-content');
    if (modalContent) {
      modalContent.style.maxWidth = '1040px';
      modalContent.style.width = '95vw';
    }
  });
};

// Note: window.showTeacherCreateStudent is canonical and maintained in teacherStudentActions.js
window.exportTeacherStudentList = function() {
  const headers = ['Submission Timestamp', 'Full Name', 'Learner Reference Number (LRN)', 'Contact Email'];
  const bannerRows = [['TAGOLOAN SENIOR HIGH SCHOOL', '', '', ''], ['WORK IMMERSION | STUDENT INFORMATION DATABASE', '', '', ''], ['Official student information collected through the Work Immersion Data Information Collection Form', '', '', ''], ['', '', '', '']];
  const sampleRows = [
    ['2026-11-11 22:31:19', 'Juan Dela Cruz', '123456789001', 'juan.delacruz@gmail.com'],
    ['2026-11-11 22:32:05', 'Maria Santos', '123456789002', 'maria.santos@gmail.com'],
    ['2026-11-11 22:33:12', 'Pedro Penduko', '123456789003', 'pedro.penduko@gmail.com']
  ];

  const csvContent = [...bannerRows, headers, ...sampleRows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_Work_Immersion_Student_Database_Template.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Downloaded Work Immersion Student Information Database template.', 'success');
};

window.showTeacherBulkImport = function() {
  openModal('Import Students from Excel Roster', `
    <div class="space-y-4" style="max-width:650px; padding:8px;">
      <div style="background:rgba(16,185,129,0.06); padding:12px 14px; border-radius:8px; border:1px solid rgba(16,185,129,0.2);">
        <p style="margin:0; font-size:14px; color:#065f46; line-height:1.4;">
          <i class="fa-solid fa-file-excel" style="color:#10b981; margin-right:4px;"></i>
          <strong>Option B — Bulk Excel Import:</strong> Upload your Work Immersion Google Form / Excel workbook (.xlsx) or CSV file (<code>Submission Timestamp</code>, <code>Full Name</code>, <code>Learner Reference Number (LRN)</code>, <code>Contact Email</code>, or standard <code>Full Name, LRN, Gmail</code>).
          Overview and Form Setup sheets are skipped automatically while records are validated and previewed before import.
        </p>
      </div>

      <div style="border:2px dashed #93c5fd; border-radius:12px; padding:26px 16px; text-align:center; background:#f8fafc; transition:all 0.2s ease; cursor:pointer; user-select:none;" id="bulkUploadDropZone">
        <i class="fa-solid fa-cloud-arrow-up" id="bulkUploadIcon" style="font-size:38px; color:#2563eb; margin-bottom:8px; display:inline-block; transition:transform 0.2s ease;"></i>
        <p style="margin:0 0 4px 0; font-weight:700; color:#1e293b; font-size:15.5px;" id="bulkUploadDropTitle">Drag & Drop your Excel or CSV file here</p>
        <p style="margin:0 0 14px 0; font-size:13.5px; color:#64748b;">Supports .xlsx, .xls, and .csv formatted roster files</p>
        
        <div style="display:flex; justify-content:center; align-items:center; margin:4px 0 8px 0;">
          <button type="button" id="btnChooseExcelFile" style="display:inline-flex; align-items:center; justify-content:center; gap:8px; border:1.5px solid #2563eb; background:#ffffff; color:#2563eb; font-weight:600; font-size:14.5px; padding:8px 22px; border-radius:8px; cursor:pointer; box-shadow:0 1px 3px rgba(37,99,235,0.08); transition:all 0.15s ease;">
            <i class="fa-solid fa-folder-open"></i> Choose File
          </button>
        </div>

        <input type="file" id="bulkRosterFile" accept=".xlsx, .csv, .xls" style="display:none;" />

        <div id="bulkRosterSelectedInfo" style="margin-top:10px; font-size:14px; color:#64748b; display:flex; align-items:center; justify-content:center;">
          <span id="bulkRosterFileName">No file chosen</span>
        </div>
      </div>

      <!-- Preview Table Container -->
      <div id="bulkImportPreviewContainer" style="display:none; margin-top:14px;">
        <div id="bulkImportSummaryBadge" style="padding:10px 14px; border-radius:8px; font-size:14.5px; margin-bottom:10px;"></div>
        <div style="max-height:220px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px;">
          <table style="width:100%; border-collapse:collapse; font-size:13.5px; text-align:left;">
            <thead style="background:#f1f5f9; position:sticky; top:0;">
              <tr>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">#</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">Learner Name</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">LRN</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">Email</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1;">Validation Status</th>
              </tr>
            </thead>
            <tbody id="bulkImportPreviewRows"></tbody>
          </table>
        </div>
      </div>

      <div id="bulkUploadResult" style="display:none; padding:12px; border-radius:8px; font-size:14.5px;"></div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:18px; padding-top:12px; border-top:1px solid #f1f5f9;">
        <button type="button" class="btn btn-secondary btn-small" onclick="window.viewTeacherUploadedExcelRoster()" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-file-excel" style="color:#10b981;"></i> View Uploaded Excel
        </button>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="button" class="btn btn-primary" id="btnProcessBulkImport" onclick="window.processBulkStudentImport()">
            <i class="fa-solid fa-magnifying-glass"></i> Preview & Validate Roster
          </button>
        </div>
      </div>
    </div>
  `);

  setTimeout(() => {
    window.__teacherUploadedSelectedFile = null;
    window.__teacherBulkPreviewMode = false;
    const dropZone = document.getElementById('bulkUploadDropZone');
    const fileInput = document.getElementById('bulkRosterFile');
    const chooseBtn = document.getElementById('btnChooseExcelFile');
    const selectedInfo = document.getElementById('bulkRosterSelectedInfo');
    const uploadIcon = document.getElementById('bulkUploadIcon');
    const dropTitle = document.getElementById('bulkUploadDropTitle');

    if (!dropZone || !fileInput) return;

    function handleFile(file) {
      if (!file) return;
      window.__teacherUploadedSelectedFile = file;
      window.__teacherBulkPreviewMode = false;
      const sizeKb = (file.size / 1024).toFixed(1);
      if (selectedInfo) {
        selectedInfo.innerHTML = `
          <div style="display:inline-flex; align-items:center; gap:8px; background:#ecfdf5; border:1px solid #a7f3d0; padding:5px 14px; border-radius:20px; color:#15803d; font-weight:600; font-size:13.5px; max-width:90%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            <i class="fa-solid fa-file-excel" style="color:#16a34a; font-size:15.5px;"></i>
            <span>${sanitizeHTML(file.name)} (${sizeKb} KB)</span>
            <i class="fa-solid fa-circle-check" style="color:#16a34a;"></i>
          </div>
        `;
      }
      if (dropTitle) dropTitle.textContent = 'File selected — ready to preview';
      dropZone.style.borderColor = '#10b981';
      dropZone.style.background = '#f0fdf4';
      if (uploadIcon) {
        uploadIcon.className = 'fa-solid fa-circle-check';
        uploadIcon.style.color = '#10b981';
      }

      const btn = document.getElementById('btnProcessBulkImport');
      if (btn) {
        btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Preview & Validate Roster';
      }
    }

    if (chooseBtn) {
      chooseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
      });
    }

    dropZone.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFile(fileInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.style.borderColor = '#2563eb';
        dropZone.style.background = '#eff6ff';
      });
    });

    ['dragleave', 'dragend'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.__teacherUploadedSelectedFile) {
          dropZone.style.borderColor = '#93c5fd';
          dropZone.style.background = '#f8fafc';
        }
      });
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length > 0) {
        const droppedFile = dt.files[0];
        const ext = droppedFile.name.split('.').pop().toLowerCase();
        if (!['xlsx', 'xls', 'csv'].includes(ext)) {
          showToast('Please drop a valid .xlsx, .xls, or .csv file.', 'warning');
          return;
        }
        try { fileInput.files = dt.files; } catch (err) {}
        handleFile(droppedFile);
      }
    });
  }, 100);
};

window.processBulkStudentImport = async function() {
  const input = document.getElementById('bulkRosterFile');
  const btn = document.getElementById('btnProcessBulkImport');
  const resultDiv = document.getElementById('bulkUploadResult');
  const previewContainer = document.getElementById('bulkImportPreviewContainer');
  const previewRowsTbody = document.getElementById('bulkImportPreviewRows');
  const summaryBadge = document.getElementById('bulkImportSummaryBadge');

  const file = (input && input.files && input.files[0]) || window.__teacherUploadedSelectedFile;
  if (!file) {
    showToast('Please select or drop an Excel (.xlsx) or CSV file to upload.', 'warning');
    return;
  }

  const teacherUser = window.__teacherActiveUser?.username || window.__capstoneCurrentUser?.username || 'teacher1';
  const teacherId = window.__teacherActiveUser?.id || window.__capstoneCurrentUser?.id || 2;
  const teacherName = window.__teacherActiveUser?.displayName || window.__teacherActiveUser?.fullName || window.__capstoneCurrentUser?.displayName || window.__capstoneCurrentUser?.fullName || 'Mrs. Maria dela Cruz';
  const teacherRole = (window.__teacherActiveUser?.role || window.__capstoneCurrentUser?.role || 'teacher').toString().toLowerCase();
  const actorQuery = `actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}&actorId=${encodeURIComponent(teacherId)}`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('teacher_id', teacherId);
  formData.append('teacher_username', teacherUser);
  formData.append('teacher_name', teacherName);
  formData.append('actorUsername', teacherUser);
  formData.append('actorRole', teacherRole);
  formData.append('actorId', teacherId);

  // STEP 1: PREVIEW MODE (if not yet previewed)
  if (!window.__teacherBulkPreviewMode) {
    formData.append('preview', '1');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Validating...';
    }

    try {
      const response = await fetch(getApiEndpoint(`api/roster-import.php?preview=1&${actorQuery}`), {
        method: 'POST',
        body: formData
      });

      const json = await response.json();

      if (json && json.success && json.data) {
        const d = json.data;
        window.__teacherBulkPreviewMode = true;
        window.__teacherBulkPreviewRows = Array.isArray(d.rows) ? d.rows : [];

        if (previewContainer && previewRowsTbody && summaryBadge) {
          previewContainer.style.display = 'block';
          summaryBadge.style.background = '#eff6ff';
          summaryBadge.style.border = '1px solid #bfdbfe';
          summaryBadge.style.color = '#1e40af';
          summaryBadge.innerHTML = `
            <strong>Validation Results:</strong>
            <span style="color:#16a34a;margin-left:8px;"><i class="fa-solid fa-circle-check"></i> ${d.newCount || 0} New</span>
            <span style="color:#2563eb;margin-left:8px;"><i class="fa-solid fa-arrows-rotate"></i> ${d.updateCount || 0} Updates</span>
            <span style="color:#dc2626;margin-left:8px;"><i class="fa-solid fa-circle-exclamation"></i> ${d.invalidCount || 0} Skipped/Duplicate</span>
          `;

          const rows = d.rows || [];
          previewRowsTbody.innerHTML = rows.map((r) => {
            const badgeColor = r.status === 'new' ? '#16a34a' : r.status === 'update' ? '#2563eb' : '#dc2626';
            const badgeBg = r.status === 'new' ? '#dcfce7' : r.status === 'update' ? '#dbeafe' : '#fee2e2';
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:6px 10px;">${r.row}</td>
                <td style="padding:6px 10px;font-weight:600;">${sanitizeHTML(r.name || '—')}</td>
                <td style="padding:6px 10px;">${sanitizeHTML(r.lrn || '—')}</td>
                <td style="padding:6px 10px;">${sanitizeHTML(r.email || '—')}</td>
                <td style="padding:6px 10px;">
                  <span style="background:${badgeBg};color:${badgeColor};padding:2px 8px;border-radius:12px;font-size:13px;font-weight:600;">
                    ${sanitizeHTML(r.reason || r.status)}
                  </span>
                </td>
              </tr>
            `;
          }).join('');
        }

        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fa-solid fa-users-viewfinder"></i> Import All Students Instantly';
          btn.className = 'btn btn-primary';
          btn.style.background = '#16a34a';
          btn.style.borderColor = '#16a34a';
        }
        showToast(`Roster validated: ${d.newCount || 0} new, ${d.updateCount || 0} to update. Click "Import All" to proceed.`, 'info');
        return;
      } else {
        throw new Error(json?.error || 'Validation failed.');
      }
    } catch (valErr) {
      // If offline or network fails, offer offline queueing
      if (!isOnline()) {
        try {
          const queueId = 'import_' + Date.now();
          await saveToQueue(STORES.STUDENT_QUEUE, {
            localId: queueId,
            fileName: file.name,
            teacherId,
            teacherUsername: teacherUser,
            status: 'pending_import',
            createdAt: new Date().toISOString()
          });
          showToast('You are offline. Roster file queued for automatic import when online.', 'info');
          closeModal();
          return;
        } catch (qErr) {}
      }
      showToast(valErr.message || 'Validation error.', 'danger');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Retry Validation';
      }
      return;
    }
  }

  // STEP 2: ACTUAL IMPORT (Import All)
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing all students...';
  }

  try {
    const response = await fetch(getApiEndpoint(`api/roster-import.php?${actorQuery}`), {
      method: 'POST',
      body: formData
    });

    const json = await response.json();

    if (json && json.success) {
      const d = json.data || {};
      const importedList = (Array.isArray(d.importedRows) && d.importedRows.length > 0)
        ? d.importedRows
        : (Array.isArray(window.__teacherBulkPreviewRows) ? window.__teacherBulkPreviewRows : []);
      if (importedList.length > 0) {
        cacheImportedRosterStudents(importedList, teacherUser, { username: teacherUser, id: teacherId, displayName: teacherName }); window.dispatchEvent(new CustomEvent('teacher-data-updated')); if (typeof window.renderWorkspace === 'function') { window.renderWorkspace(); }
      }
      window.__teacherBulkPreviewRows = [];
      const summaryMsg = `Successfully imported: ${d.added || 0} added, ${d.updated || 0} updated, ${d.skipped || 0} skipped.`;
      showToast(summaryMsg, 'success');

      if (resultDiv) {
        resultDiv.style.display = 'block';
        resultDiv.style.background = '#f0fdf4';
        resultDiv.style.border = '1px solid #bbf7d0';
        resultDiv.style.color = '#166534';
        resultDiv.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Import Complete:</strong> ${summaryMsg}`;
      }

      setTimeout(async () => {
        closeModal();
        try {
          await syncTeacherDataFromDatabase(window.__teacherActiveUser || window.__capstoneCurrentUser, true);
        } catch (e) {}
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }, 1400);
    } else {
      const errMsg = json?.error || 'Failed to import roster file.';
      showToast(errMsg, 'danger');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-upload"></i> Try Again';
      }
    }
  } catch (err) {
    const errorDetail = err?.message || 'Network error during roster import.';
    showToast(errorDetail, 'danger');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-upload"></i> Try Again';
    }
  }
};

window.showTeacherOfflineQueueModal = async function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  const [studentQueue, attQueue] = await Promise.all([
    getQueue(STORES.STUDENT_QUEUE).catch(() => []),
    getQueue(STORES.ATTENDANCE_QUEUE).catch(() => [])
  ]);

  const teacherStudents = (studentQueue || []).filter(s => !s.teacherUsername || s.teacherUsername === teacherUser);
  const teacherAtt = (attQueue || []).filter(a => !a.teacherUsername || a.teacherUsername === teacherUser);
  const total = teacherStudents.length + teacherAtt.length;

  let listHtml = '';
  if (total === 0) {
    listHtml = `
      <div style="text-align:center;padding:24px;">
        <i class="fa-solid fa-circle-check" style="font-size:32px;color:#16a34a;margin-bottom:8px;display:block;"></i>
        <p style="color:#64748b;font-size:14.5px;margin:0;">No offline advisory records or imports are currently pending synchronization.</p>
      </div>
    `;
  } else {
    listHtml = `
      <div class="space-y-3" style="max-height:360px;overflow-y:auto;padding:4px;">
        ${teacherStudents.length ? `
          <h5 style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#1e293b;"><i class="fa-solid fa-user-plus" style="color:#2563eb;margin-right:6px;"></i>Queued Student Roster Records (${teacherStudents.length})</h5>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;">
            ${teacherStudents.map(s => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;justify-content:space-between;align-items:center;">
                <div>
                  <strong style="font-size:14.5px;color:#0f172a;display:block;">${sanitizeHTML(s.fullName || s.fileName || 'New Student')}</strong>
                  <span style="font-size:13.5px;color:#64748b;">LRN: ${sanitizeHTML(s.lrn || '—')} &bull; Section: ${sanitizeHTML(s.section || 'A')}</span>
                </div>
                <span class="teacher-badge info" style="font-size:13px;">${sanitizeHTML(s.syncStatus || 'Pending')}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${teacherAtt.length ? `
          <h5 style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#1e293b;"><i class="fa-solid fa-camera" style="color:#10b981;margin-right:6px;"></i>Offline Attendance Sessions (${teacherAtt.length})</h5>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${teacherAtt.map(a => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:10px;">
                  ${a.photoData ? `<img src="${a.photoData}" style="width:38px;height:38px;border-radius:6px;object-fit:cover;" />` : ''}
                  <div>
                    <strong style="font-size:14.5px;color:#0f172a;display:block;">${sanitizeHTML(a.studentName || 'Student')}</strong>
                    <span style="font-size:13.5px;color:#64748b;">${sanitizeHTML(a.date || '—')} (${sanitizeHTML(a.timeIn || '—')})</span>
                  </div>
                </div>
                <span class="teacher-badge success" style="font-size:13px;">${sanitizeHTML(a.syncStatus || 'Pending')}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  openModal('Offline Records & Sync Queue', `
    <div class="space-y-4" style="max-width:540px;padding:4px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:14px;color:#1e40af;font-weight:600;"><i class="fa-solid fa-cloud-arrow-up" style="margin-right:6px;"></i>Storage: Persistent IndexedDB</span>
        <button type="button" class="btn btn-primary btn-small" onclick="window.triggerSync().then(() => { window.showTeacherOfflineQueueModal(); })">
          <i class="fa-solid fa-rotate"></i> Sync All Now
        </button>
      </div>

      ${listHtml}

      <div style="display:flex;justify-content:flex-end;margin-top:14px;border-top:1px solid #f1f5f9;padding-top:10px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.viewTeacherUploadedExcelRoster = async function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';
  const teacherId = currentTeacher.id || 2;

  openModal('Uploaded Advisory Roster (Excel)', `
    <div style="padding: 24px; text-align: center; max-width: 500px;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: #2563eb; margin-bottom: 12px; display: block;"></i>
      <p style="color: #64748b; font-size: 15px; margin: 0;">Loading uploaded Excel roster records...</p>
    </div>
  `);

  try {
    const url = `api/roster-search.php?all=1&teacher_id=${encodeURIComponent(teacherId)}&teacher_username=${encodeURIComponent(teacherUser)}`;
    const resp = await fetch(url);
    const json = await resp.json();

    const payload = (json && json.success) ? json.data : {};
    const records = Array.isArray(payload.records) ? payload.records : (Array.isArray(payload) ? payload : []);
    const fileMeta = payload.fileMeta || null;

    renderTeacherUploadedRosterModal(records, fileMeta);
  } catch (err) {
    openModal('Uploaded Advisory Roster (Excel)', `
      <div style="padding: 16px; text-align: center; max-width: 500px;">
        <p style="color: #ef4444; font-size: 15px; margin-bottom: 12px;">
          <i class="fa-solid fa-circle-exclamation"></i> Failed to retrieve uploaded roster records.
        </p>
        <button type="button" class="btn btn-secondary btn-small" onclick="window.showTeacherBulkImport()">
          <i class="fa-solid fa-arrow-left"></i> Back to Upload
        </button>
      </div>
    `);
  }
};

function renderTeacherUploadedRosterModal(records, fileMeta) {
  const total = records.length;
  const fileName = fileMeta?.fileName || (records.length > 0 ? 'Uploaded_Teacher_Roster.xlsx' : 'No File Uploaded');
  const fileUrl = fileMeta?.fileUrl ? getApiEndpoint(fileMeta.fileUrl) : '';
  const uploadDate = fileMeta?.uploadedAt ? new Date(fileMeta.uploadedAt).toLocaleString() : (records[0]?.createdAt ? new Date(records[0].createdAt).toLocaleString() : 'Recently active');

  const content = `
    <div style="padding: 4px 2px; max-width: 720px;" class="space-y-4">
      <!-- File Metadata Header Card -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="width: 42px; height: 42px; border-radius: 8px; background: #ecfdf5; border: 1px solid #a7f3d0; display: flex; align-items: center; justify-content: center; color: #10b981; font-size: 22px; flex-shrink: 0;">
            <i class="fa-solid fa-file-excel"></i>
          </div>
          <div>
            <strong style="font-size: 15.5px; color: #1e293b; display: block;">${sanitizeHTML(fileName)}</strong>
            <span style="font-size: 13.5px; color: #64748b;">Uploaded: ${sanitizeHTML(uploadDate)} &bull; <strong>${total}</strong> student record(s)</span>
          </div>
        </div>

        <div style="display: flex; gap: 8px; align-items: center;">
          ${fileUrl ? `
            <a href="${fileUrl}" download="${sanitizeHTML(fileName)}" class="btn btn-secondary btn-small" style="display: inline-flex; align-items: center; gap: 6px; text-decoration: none; font-size: 14px;">
              <i class="fa-solid fa-download" style="color: #2563eb;"></i> Download File
            </a>
          ` : ''}
          ${total > 0 ? `
            <button type="button" class="btn btn-danger btn-small" onclick="window.deleteEntireUploadedRoster()" style="display: inline-flex; align-items: center; gap: 6px; background: #dc2626; color: #ffffff; border-color: #dc2626; font-size: 14px;">
              <i class="fa-solid fa-trash-can"></i> Delete All Records
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Search bar when list is long -->
      ${total > 3 ? `
        <div style="position: relative;">
          <input type="text" id="uploadedRosterSearchInput" class="form-input" placeholder="Search uploaded students by name or LRN..." style="padding-left: 32px; font-size: 14.5px;" oninput="window.filterUploadedRosterRows()" />
          <i class="fa-solid fa-magnifying-glass" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 14.5px;"></i>
        </div>
      ` : ''}

      <!-- Table of Students in the Excel File -->
      ${total === 0 ? `
        <div style="text-align: center; padding: 32px 16px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px;">
          <i class="fa-solid fa-file-excel" style="font-size: 36px; color: #94a3b8; margin-bottom: 8px; display: block;"></i>
          <h4 style="margin: 0 0 4px 0; color: #1e293b; font-size: 15.5px;">No Uploaded Excel Roster Found</h4>
          <p style="margin: 0 0 14px 0; font-size: 14px; color: #64748b;">Upload a new Excel (.xlsx) or CSV file to populate student autocomplete.</p>
          <button type="button" class="btn btn-primary btn-small" onclick="window.showTeacherBulkImport()">
            <i class="fa-solid fa-upload"></i> Upload Excel Roster
          </button>
        </div>
      ` : `
        <div style="max-height: 290px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
          <table class="w-full text-sm" style="width: 100%; border-collapse: collapse; text-align: left;">
            <thead style="position: sticky; top: 0; background: #f1f5f9; z-index: 1;">
              <tr style="border-bottom: 1px solid #cbd5e1;">
                <th style="padding: 8px 12px; font-size: 13.5px; color: #475569;">#</th>
                <th style="padding: 8px 12px; font-size: 13.5px; color: #475569;">Learner Full Name</th>
                <th style="padding: 8px 12px; font-size: 13.5px; color: #475569;">Gmail / Email</th>
                <th style="padding: 8px 12px; font-size: 13.5px; color: #475569;">Status</th>
                <th style="padding: 8px 12px; font-size: 13.5px; color: #475569; text-align: center;">Action</th>
              </tr>
            </thead>
            <tbody id="uploadedRosterTableBody">
              ${records.map((r, idx) => `
                <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s ease;" class="uploaded-roster-row" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#ffffff'">
                  <td style="padding: 8px 12px; color: #94a3b8; font-size: 13.5px;">${idx + 1}</td>
                  <td style="padding: 8px 12px; font-weight: 600; color: #1e293b;">
                    <div>${sanitizeHTML(r.fullName)}</div>
                    <div style="font-size: 13px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #2563eb;">${sanitizeHTML(r.lrn || '—')}</span></div>
                  </td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 13.5px;">${sanitizeHTML(r.email || '—')}</td>
                  <td style="padding: 8px 12px;">
                    <span class="teacher-badge ${r.isClaimed ? 'success' : 'warning'}" style="font-size: 13px; padding: 2px 8px;">
                      ${r.isClaimed ? 'Claimed' : 'Unclaimed'}
                    </span>
                  </td>
                  <td style="padding: 8px 12px; text-align: center;">
                    <button type="button" class="btn btn-danger btn-small" onclick="window.deleteUploadedRosterItem(${r.id}, '${sanitizeHTML(r.fullName)}')" title="Delete this student from uploaded Excel" style="padding: 4px 8px; background: #fee2e2; color: #dc2626; border: 1px solid #fca5a5; border-radius: 5px;">
                      <i class="fa-solid fa-trash-can"></i>
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}

      <!-- Modal Footer -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f1f5f9; padding-top: 14px; margin-top: 14px;">
        <button type="button" class="btn btn-secondary btn-small" onclick="window.showTeacherBulkImport()">
          <i class="fa-solid fa-arrow-left"></i> Back to Upload
        </button>
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal('Uploaded Advisory Roster (Excel)', content);
}

window.filterUploadedRosterRows = function() {
  const query = (document.getElementById('uploadedRosterSearchInput')?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll('.uploaded-roster-row');
  rows.forEach(r => {
    const text = r.textContent.toLowerCase();
    r.style.display = text.includes(query) ? '' : 'none';
  });
};

window.deleteUploadedRosterItem = async function(id, name) {
  const confirmed = await openAppConfirm({
    title: 'Delete Roster Record',
    message: `Delete "${name}" from your uploaded Excel roster records?`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!confirmed) {
    return;
  }
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1' };
  try {
    const resp = await fetch(`api/roster-search.php?id=${encodeURIComponent(id)}&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}`, {
      method: 'DELETE'
    });
    const json = await resp.json();
    if (json && json.success) {
      showToast(`Removed "${name}" from uploaded Excel roster.`, 'success');
      window.viewTeacherUploadedExcelRoster();
    } else {
      showToast(json?.error || 'Failed to delete record.', 'error');
    }
  } catch (err) {
    showToast('Error deleting roster record.', 'error');
  }
};

window.deleteEntireUploadedRoster = async function() {
  const confirmed = await openAppConfirm({
    title: 'Clear Uploaded Roster',
    message: 'Are you sure you want to delete all uploaded Excel roster records and file for your account? This will clear all autocomplete entries from this upload.',
    confirmLabel: 'Delete All',
    danger: true
  });
  if (!confirmed) {
    return;
  }
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1' };
  try {
    const resp = await fetch(`api/roster-search.php?action=clear_all&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}&teacher_username=${encodeURIComponent(currentTeacher.username || 'teacher1')}`, {
      method: 'DELETE'
    });
    const json = await resp.json();
    if (json && json.success) {
      showToast(json.data?.message || 'Uploaded Excel roster records deleted successfully.', 'success');
      window.viewTeacherUploadedExcelRoster();
    } else {
      showToast(json?.error || 'Failed to delete uploaded roster.', 'error');
    }
  } catch (err) {
    showToast('Error clearing uploaded roster.', 'error');
  }
};

window.openTeacherStudentDossier = async function(studentName) {
  window.__lastOpenDossierStudent = studentName;
  const safeName = sanitizeHTML(studentName).replace(/'/g, "\\'");
  openModal(`Student Dossier: ${studentName}`, `
    <div style="padding:32px 20px; text-align:center;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size:32px; color:#2563eb;"></i>
      <p style="margin-top:12px; font-size:15.5px; color:#64748b; font-weight:600;">Loading official student profile from database...</p>
    </div>
  `);

  try {
    const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
    const teacherId = window.__teacherActiveUser?.id || 55;
    const [resStudent, resFiles] = await Promise.all([
      fetch(`api/students.php?name=${encodeURIComponent(studentName)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=teacher&actorId=${encodeURIComponent(teacherId)}`).then(r => r.json()).catch(() => ({})),
      fetch(`api/files.php`).then(r => r.json()).catch(() => ({}))
    ]);

    const dbStudent = (resStudent && resStudent.success && Array.isArray(resStudent.data) && resStudent.data.length > 0) ? resStudent.data[0] : null;
    const files = (resFiles && resFiles.success && Array.isArray(resFiles.data)) ? resFiles.data : (window.__teacherLiveFiles || []);

    if (files.length > 0) {
      window.__teacherLiveFiles = files;
      const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
      try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(files)); } catch (e) {}
    }

    if (!studentProfiles[studentName]) {
      studentProfiles[studentName] = { profile: {}, hours: 0, documents: [], portalAccount: null };
    }
    const data = studentProfiles[studentName] || {};
    const prof = data.profile || {};

    if (dbStudent) {
      prof.id = dbStudent.id || prof.id;
      prof.userId = dbStudent.user_id || prof.userId;
      prof.fullName = dbStudent.full_name || studentName;
      prof.lrn = dbStudent.lrn || prof.lrn || '';
      prof.track = dbStudent.strand || dbStudent.track || prof.track || '';
      prof.strand = dbStudent.strand || dbStudent.track || prof.strand || '';
      prof.section = dbStudent.section || prof.section || '';
      prof.schoolYear = dbStudent.school_year || prof.schoolYear || '2026-2027';
      prof.company = dbStudent.company_assignment || prof.company || 'Not assigned';
      const rawContact = dbStudent.contact_number || dbStudent.sis_cellphone || '';
      const existingContact = (prof.contact && !prof.contact.includes('@')) ? prof.contact : '';
      const validContact = (rawContact && !rawContact.includes('@')) ? rawContact : existingContact;
      prof.contact = validContact;
      prof.contactNumber = validContact;
      prof.email = dbStudent.email || (prof.contact && prof.contact.includes('@') ? prof.contact : (prof.email || ''));
      prof.photo = dbStudent.photo || prof.photo || '';
      prof.facePhoto = dbStudent.face_photo || prof.facePhoto || '';
      prof.dob = dbStudent.dob || prof.dob || '';
      prof.gender = dbStudent.gender || prof.gender || '';
      prof.address = dbStudent.address || dbStudent.sis_address || prof.address || '';
      prof.guardian = dbStudent.guardian || dbStudent.sis_guardian || prof.guardian || '';
      prof.guardianContact = dbStudent.guardian_contact || prof.guardianContact || '';
      prof.hasInfoSheet = !!(dbStudent.has_info_sheet || dbStudent.sis_id);
      prof.sisId = dbStudent.sis_id || prof.sisId;
      prof.teacherId = dbStudent.teacher_id || prof.teacherId;
      prof.teacherUsername = dbStudent.teacher_username || prof.teacherUsername;
      prof.teacherName = dbStudent.teacher_name || prof.teacherName;
      studentProfiles[studentName].profile = prof;

      if (dbStudent.user_id || dbStudent.portal_username) {
        studentProfiles[studentName].portalAccount = {
          active: true,
          username: dbStudent.portal_username || (dbStudent.email || studentName).split('@')[0]
        };
      }
    }

    const matchedUser = studentProfiles[studentName]?.portalAccount || (dbStudent ? { username: dbStudent.portal_username || dbStudent.user_id } : null);
    const comp = calcStudentDocsCompliance(studentName, files, matchedUser, prof);
    const approvedDocs = comp.approvedDocs;
    const studentFiles = comp.activeDocs;

    // Calculate actual hours from shifts
    const hours = getTeacherStudentRenderedHours(studentName, getAttendanceRecords(), data);
    const hoursPct = Math.min(100, Math.round((hours / 80) * 100));

    const photoSrc = prof.photo || dbStudent?.photo || avatarDataUri(studentName, 90);
    const hasFaceId = Boolean(prof.facePhoto || dbStudent?.face_registered_at);
    const hasSis = Boolean(prof.hasInfoSheet || dbStudent?.has_info_sheet || dbStudent?.sis_id);
    const studentIdForSis = prof.id || dbStudent?.id || 0;

    window.__lastOpenDossierStudent = studentName;

    openModal(`Student Dossier: ${studentName}`, `
      <div style="display:flex; flex-direction:column; gap:16px; max-width:680px; padding:2px;">
        <!-- Header Banner with Student Photo -->
        <div style="display:flex; align-items:center; gap:16px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px 20px;">
          <div style="display:flex; flex-direction:column; align-items:center; flex-shrink:0;">
            <div class="teacher-student-avatar-container"
                 title="Click to view enlarged profile photo"
                 onclick="window.popoutStudentPhoto('${safeName}', '${sanitizeHTML(photoSrc).replace(/'/g, "\\'")}', '${sanitizeHTML(prof.lrn || '').replace(/'/g, "\\'")}', '${sanitizeHTML(prof.track || prof.strand || 'TVL-ICT')} - ${sanitizeHTML(prof.section || 'A')}', '${sanitizeHTML(prof.company || '').replace(/'/g, "\\'")}')"
                 style="position:relative; width:40px; height:40px; min-width:40px; border-radius:50%; overflow:hidden; border:3px solid #2563eb; background:#ffffff; box-shadow:0 3px 10px rgba(0,0,0,0.08); cursor:pointer; flex-shrink:0; transition:transform 0.15s ease;"
                 onmouseover="this.style.transform='scale(1.05)';"
                 onmouseout="this.style.transform='scale(1)';">
              <img id="dossierStudentPhotoImg"
                   src="${sanitizeHTML(photoSrc)}"
                   alt="${sanitizeHTML(studentName)}"
                   style="width:100%; height:100%; border-radius:50%; object-fit:cover; display:block;"
                   onerror="this.onerror=null;this.src='${avatarDataUri(studentName, 88)}'" />
              <div style="position:absolute; inset:0; border-radius:50%; background:transparent; transition:background 0.2s, opacity 0.2s; display:flex; align-items:center; justify-content:center; color:#ffffff; font-size:15.5px; opacity:0;"
                   onmouseover="this.style.opacity='1';this.style.background='rgba(15,23,42,0.45)';"
                   onmouseout="this.style.opacity='0';this.style.background='transparent';">
                <i class="fa-solid fa-magnifying-glass-plus"></i>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-small" onclick="window.popoutStudentPhoto('${safeName}', '${sanitizeHTML(photoSrc).replace(/'/g, "\\'")}', '${sanitizeHTML(prof.lrn || '').replace(/'/g, "\\'")}', '${sanitizeHTML(prof.track || prof.strand || 'TVL-ICT')} - ${sanitizeHTML(prof.section || 'A')}', '${sanitizeHTML(prof.company || '').replace(/'/g, "\\'")}')" style="margin-top:6px; font-size:13px; padding:2px 8px; border-radius:12px; display:inline-flex; align-items:center; gap:4px; border:1px solid #cbd5e1; background:#ffffff; color:#1e293b; cursor:pointer;" title="Enlarge student photo">
              <i class="fa-solid fa-magnifying-glass-plus"></i> Enlarge
            </button>
          </div>

          <div style="flex:1;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <h3 style="margin:0; font-size:18px; font-weight:700; color:#0f172a;">${sanitizeHTML(studentName)}</h3>
              <span class="teacher-badge success" style="font-size:13px; font-weight:600;"><i class="fa-solid fa-id-card"></i> Official Roster</span>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:6px; font-size:14px; color:#475569;">
              <span><strong>LRN:</strong> <code style="font-family:monospace; background:#f1f5f9; padding:2px 6px; border-radius:4px;">${sanitizeHTML(prof.lrn || 'N/A')}</code></span>
              <span>&bull;</span>
              <span><strong>Strand:</strong> ${sanitizeHTML(prof.track || prof.strand || 'N/A')}</span>
              <span>&bull;</span>
              <span><strong>Section:</strong> ${sanitizeHTML(prof.section || 'N/A')}</span>
            </div>
            <div style="margin-top:6px; font-size:14px; color:#1e293b;">
              <strong>Host Company:</strong> ${prof.company && prof.company !== 'Not assigned' ? `<span style="color:#0284c7; font-weight:600;">${sanitizeHTML(prof.company)}</span>` : '<span class="teacher-badge warning">Not assigned</span>'}
              ${prof.supervisorName || prof.supervisor_name ? `<span style="margin-left:8px;">&bull;</span> <span style="margin-left:8px;"><strong>Supervisor:</strong> <span style="color:#166534; font-weight:600;"><i class="fa-solid fa-user-tie"></i> ${sanitizeHTML(prof.supervisorName || prof.supervisor_name)}</span></span>` : ''}
              ${prof.monitorName || prof.monitor_name ? `<span style="margin-left:8px;">&bull;</span> <span style="margin-left:8px;"><strong>Monitor:</strong> <span style="color:#1d4ed8; font-weight:600;"><i class="fa-solid fa-chalkboard-user"></i> ${sanitizeHTML(prof.monitorName || prof.monitor_name)}</span></span>` : ''}
            </div>
          </div>
        </div>

        <!-- 4 Key Immersion Highlights -->
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; text-align:center;">
          <div style="background:#eff6ff; border:1px solid #dbeafe; padding:10px; border-radius:8px;">
            <p style="font-size:13px; color:#1e40af; margin:0; font-weight:600;">Immersion Hours</p>
            <h4 style="margin:4px 0 0 0; color:#1d4ed8; font-size:16px;">${hours} / 80h</h4>
            <div style="font-size:12.5px; color:#64748b; margin-top:2px;">${hoursPct}% Rendered</div>
          </div>
          <div style="background:#f0fdf4; border:1px solid #dcfce7; padding:10px; border-radius:8px;">
            <p style="font-size:13px; color:#166534; margin:0; font-weight:600;">Compliance Docs</p>
            <h4 style="margin:4px 0 0 0; color:#15803d; font-size:16px;">${approvedDocs}/8 Approved</h4>
            <div style="font-size:12.5px; color:#64748b; margin-top:2px;">${studentFiles.length} Submitted</div>
          </div>
          <div style="background:#faf5ff; border:1px solid #f3e8ff; padding:10px; border-radius:8px;">
            <p style="font-size:13px; color:#6b21a8; margin:0; font-weight:600;">Biometric Face ID</p>
            <h4 style="margin:4px 0 0 0; color:#7e22ce; font-size:15.5px;">${hasFaceId ? '<i class="fa-solid fa-check-circle" style="color:#10b981;"></i> Registered' : '<i class="fa-solid fa-clock" style="color:#f59e0b;"></i> Pending'}</h4>
            <div style="font-size:12.5px; color:#64748b; margin-top:2px;">Facial Verification</div>
          </div>
          <div style="background:#fffbeb; border:1px solid #fef3c7; padding:10px; border-radius:8px;">
            <p style="font-size:13px; color:#92400e; margin:0; font-weight:600;">Information Sheet</p>
            <h4 style="margin:4px 0 0 0; color:#b45309; font-size:15.5px;">${hasSis ? '<i class="fa-solid fa-file-circle-check" style="color:#10b981;"></i> Submitted' : '<i class="fa-solid fa-hourglass-half" style="color:#f59e0b;"></i> Incomplete'}</h4>
            <div style="font-size:12.5px; color:#64748b; margin-top:2px;">DepEd Form SIS</div>
          </div>
        </div>

        <!-- Personal & Academic Information Grid -->
        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
            <h4 style="margin:0; font-size:15px; font-weight:700; color:#1e293b;"><i class="fa-solid fa-user" style="color:#2563eb; margin-right:6px;"></i> Learner Biographical Details</h4>
            <div style="display:flex; gap:6px; align-items:center;">
              <button type="button" class="btn btn-secondary btn-small" onclick="window.openTeacherEditLearnerModal('${safeName}')" style="font-size:13.5px; padding:3px 8px; background:#f8fafc; color:#334155; border-color:#cbd5e1;">
                <i class="fa-solid fa-user-pen"></i> Edit Details
              </button>
              ${hasSis && studentIdForSis ? `
                <button type="button" class="btn btn-secondary btn-small" onclick="window.viewStudentInfoSheet('${sanitizeHTML(String(studentIdForSis))}', '${safeName}', { lrn: '${sanitizeHTML(prof.lrn || '')}', username: '${sanitizeHTML(dbStudent?.portal_username || prof.username || '')}', email: '${sanitizeHTML(prof.email || '')}' })" style="font-size:13.5px; padding:3px 8px; background:#eff6ff; color:#1d4ed8; border-color:#bfdbfe;">
                  <i class="fa-solid fa-id-card"></i> View Full Info Sheet
                </button>
              ` : ''}
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px 16px; font-size:14px;">
            <div><span style="color:#64748b; display:block; font-size:13px;">Email Address</span><strong>${sanitizeHTML(prof.email || 'N/A')}</strong></div>
            <div><span style="color:#64748b; display:block; font-size:13px;">Contact Number</span><strong>${sanitizeHTML((prof.contactNumber && !prof.contactNumber.includes('@')) ? prof.contactNumber : ((prof.contact && !prof.contact.includes('@')) ? prof.contact : 'N/A'))}</strong></div>
            <div><span style="color:#64748b; display:block; font-size:13px;">Permanent Address</span><strong>${sanitizeHTML(prof.address || 'N/A')}</strong></div>
            <div><span style="color:#64748b; display:block; font-size:13px;">Parent / Guardian</span><strong>${sanitizeHTML(prof.guardian || 'N/A')}${prof.guardianContact ? ` (${sanitizeHTML(prof.guardianContact)})` : ''}</strong></div>
            <div><span style="color:#64748b; display:block; font-size:13px;">Date of Birth</span><strong>${sanitizeHTML(prof.dob || 'N/A')}</strong></div>
            <div><span style="color:#64748b; display:block; font-size:13px;">Advisory Teacher</span><strong>${sanitizeHTML(prof.teacherName || 'Not Assigned')}</strong></div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-top:8px; border-top:1px solid #e2e8f0;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-small" type="button" onclick="closeModal(); window.openTeacherAssignCompanyModal('${safeName}');" style="font-size:13.5px;">
              <i class="fa-solid fa-building"></i> Host Company
            </button>
            <button class="btn btn-secondary btn-small" type="button" onclick="closeModal(); window.openTeacherStudentDocs('${safeName}');" style="font-size:13.5px;">
              <i class="fa-solid fa-folder-open"></i> View All Docs
            </button>
            <button class="btn btn-secondary btn-small" type="button" onclick="closeModal(); window.openStudentAttendanceModal('${safeName}');" style="font-size:13.5px;">
              <i class="fa-solid fa-clock"></i> View DTR
            </button>
            ${(() => {
              const dossierLock = getTeacherEvaluationLockState(studentName, dbStudent);
              if (dossierLock.locked) {
                return `
                  <button class="btn btn-secondary btn-small" type="button" onclick="closeModal(); window.openTeacherEvaluationModal('${safeName}');" title="${sanitizeHTML('Locked: ' + dossierLock.missing.join(', '))}" style="font-size:13.5px; opacity:0.78;">
                    <i class="fa-solid fa-lock"></i> Grade Locked
                  </button>
                `;
              }
              return `
                <button class="btn btn-secondary btn-small" type="button" onclick="closeModal(); window.openTeacherEvaluationModal('${safeName}');" style="font-size:13.5px; background:#f0fdf4; color:#15803d; border-color:#bbf7d0;">
                  <i class="fa-solid fa-star"></i> Grade
                </button>
              `;
            })()}
          </div>
          <button type="button" class="btn btn-secondary btn-small" onclick="closeModal(); window.__lastOpenDossierStudent = null;" style="font-size:13.5px;">Close</button>
        </div>
      </div>
    `);
  } catch (err) {
    console.error('openTeacherStudentDossier error:', err);
    openModal(`Student Dossier: ${studentName}`, `<p style="padding:20px; color:#ef4444;">Failed to load live student dossier from database.</p>`);
  }
};
window.__openTeacherStudentDossierOfficial = window.openTeacherStudentDossier;

window.openTeacherEditLearnerModal = function(studentName) {
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const sNorm = norm(studentName);

  let prof = (studentProfiles[studentName] && studentProfiles[studentName].profile) ? studentProfiles[studentName].profile : null;
  if (!prof) {
    const matchedKey = Object.keys(studentProfiles).find(k => norm(k) === sNorm);
    if (matchedKey) {
      prof = studentProfiles[matchedKey].profile || studentProfiles[matchedKey];
    }
  }
  if (!prof) {
    const dbMatch = (window.__teacherLiveStudents || []).find(s => norm(s.full_name || s.name || s.fullName) === sNorm);
    if (dbMatch) {
      prof = {
        id: dbMatch.id,
        fullName: dbMatch.full_name || dbMatch.name || studentName,
        lrn: dbMatch.lrn || '',
        email: dbMatch.email || '',
        contact: dbMatch.contact_number || '',
        track: dbMatch.strand || dbMatch.track || 'TVL-ICT',
        section: dbMatch.section || 'A',
        address: dbMatch.address || '',
        guardian: dbMatch.guardian || '',
        guardianContact: dbMatch.guardian_contact || ''
      };
    } else {
      prof = { fullName: studentName };
    }
  }

  const studentId = prof.id || prof.studentProfileId || prof.student_id || 0;
  const rawContact = prof.contactNumber || prof.contact || '';
  const cleanContact = (!rawContact.includes('@')) ? rawContact : '';
  const cleanEmail = prof.email || (rawContact.includes('@') ? rawContact : '');
  const displayName = prof.fullName || studentName;

  let activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser;
  if (!activeUser) {
    try { activeUser = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
  }
  const teacherUser = activeUser?.username || 'flores';
  const teacherRole = activeUser?.role || 'teacher';
  const teacherSection = activeUser?.sectionAssignment || activeUser?.section || activeUser?.advisorySection || 'Sakay';
  const teacherStrand = activeUser?.track || activeUser?.strand || 'TVL-ICT';

  const studentTrack = prof.track || prof.strand || teacherStrand || 'TVL-ICT';
  const studentSection = prof.section || teacherSection || 'Sakay';

  openModal(`Edit Learner Details \u2014 ${displayName}`, `
    <form id="teacherEditLearnerForm" style="display:flex; flex-direction:column; gap:16px; width:100%; max-width:580px; margin:0 auto; box-sizing:border-box; text-align:left;">
      
      <!-- Informational banner -->
      <div style="display:flex; align-items:flex-start; gap:10px; padding:12px 14px; background:rgba(37,99,235,0.06); border:1px solid rgba(37,99,235,0.2); border-radius:8px; font-size:14px; color:var(--c-text-muted, #475569); line-height:1.45;">
        <i class="fa-solid fa-circle-info" style="color:#2563eb; font-size:16px; margin-top:2px; flex-shrink:0;"></i>
        <div>
          <strong style="color:var(--c-text, #0f172a);">Biographical Profile:</strong> Update learner's official DepEd records. Ensure LRN contains exactly 12 digits and phone number contains numbers only.
        </div>
      </div>

      <!-- Identity Section -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-user" style="color:#2563eb; font-size:13px; width:14px;"></i> Full Name <span style="color:#ef4444;">*</span>
          </label>
          <input type="text" id="tEditLearnerName" class="form-input" value="${sanitizeHTML(displayName)}" required placeholder="e.g. Juan Dela Cruz" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-id-card" style="color:#2563eb; font-size:13px; width:14px;"></i> Learner Ref Number (LRN)
          </label>
          <input type="text" id="tEditLearnerLrn" class="form-input" maxlength="12" value="${sanitizeHTML(prof.lrn || '')}" placeholder="12-digit LRN" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; font-family:monospace; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
      </div>

      <!-- Academic Section (Locked to Teacher Advisory Assignment) -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-graduation-cap" style="color:#64748b; font-size:13px; width:14px;"></i> Track / Strand
            <span style="margin-left:auto; display:inline-flex; align-items:center; gap:4px; font-size:13px; color:#64748b; font-weight:500; background:#f1f5f9; padding:2px 6px; border-radius:4px;"><i class="fa-solid fa-lock" style="font-size:12px;"></i> Locked</span>
          </label>
          <input type="text" id="tEditLearnerTrack" class="form-input" value="${sanitizeHTML(studentTrack)}" readonly tabindex="-1" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; font-weight:500; border:1px solid #cbd5e1; border-radius:7px; background:#f8fafc; color:#64748b; cursor:not-allowed;" title="Official advisory strand cannot be modified by the teacher." />
          <div style="font-size:12.5px; color:#94a3b8; margin-top:3px;"><i class="fa-solid fa-shield-halved" style="font-size:11.5px;"></i> Official advisory assignment (locked)</div>
        </div>
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-users" style="color:#64748b; font-size:13px; width:14px;"></i> Section
            <span style="margin-left:auto; display:inline-flex; align-items:center; gap:4px; font-size:13px; color:#64748b; font-weight:500; background:#f1f5f9; padding:2px 6px; border-radius:4px;"><i class="fa-solid fa-lock" style="font-size:12px;"></i> Locked</span>
          </label>
          <input type="text" id="tEditLearnerSection" class="form-input" value="${sanitizeHTML(studentSection)}" readonly tabindex="-1" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; font-weight:500; border:1px solid #cbd5e1; border-radius:7px; background:#f8fafc; color:#64748b; cursor:not-allowed;" title="Official advisory section cannot be modified by the teacher." />
          <div style="font-size:12.5px; color:#94a3b8; margin-top:3px;"><i class="fa-solid fa-shield-halved" style="font-size:11.5px;"></i> Official advisory assignment (locked)</div>
        </div>
      </div>

      <!-- Contact Section -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-envelope" style="color:#2563eb; font-size:13px; width:14px;"></i> Email Address
          </label>
          <input type="email" id="tEditLearnerEmail" class="form-input" value="${sanitizeHTML(cleanEmail)}" placeholder="student@example.com" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-phone" style="color:#2563eb; font-size:13px; width:14px;"></i> Contact Number (Phone)
          </label>
          <input type="tel" id="tEditLearnerPhone" class="form-input" maxlength="15" value="${sanitizeHTML(cleanContact)}" placeholder="09123456789" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
      </div>

      <!-- Address -->
      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
          <i class="fa-solid fa-location-dot" style="color:#2563eb; font-size:13px; width:14px;"></i> Permanent Home Address
        </label>
        <input type="text" id="tEditLearnerAddress" class="form-input" value="${sanitizeHTML(prof.address || '')}" placeholder="Barangay, Municipality / City, Province" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
      </div>

      <!-- Guardian Section -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-user-shield" style="color:#2563eb; font-size:13px; width:14px;"></i> Parent / Guardian Name
          </label>
          <input type="text" id="tEditLearnerGuardian" class="form-input" value="${sanitizeHTML(prof.guardian || '')}" placeholder="Parent or Guardian's full name" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
        <div class="form-group">
          <label style="display:flex; align-items:center; gap:6px; font-weight:600; font-size:13.5px; margin-bottom:6px; color:var(--c-text, #334155);">
            <i class="fa-solid fa-phone-volume" style="color:#2563eb; font-size:13px; width:14px;"></i> Guardian Contact Number
          </label>
          <input type="tel" id="tEditLearnerGuardianContact" class="form-input" maxlength="15" value="${sanitizeHTML(prof.guardianContact || '')}" placeholder="09123456789" style="width:100%; box-sizing:border-box; height:38px; padding:8px 12px; font-size:14.5px; border:1px solid var(--c-border-strong, #cbd5e1); border-radius:7px; background:var(--c-surface, #ffffff); color:var(--c-text, #0f172a);" />
        </div>
      </div>

      <!-- Action Buttons -->
      <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; margin-top:8px; padding-top:14px; border-top:1px solid var(--c-border, #e2e8f0);">
        <button type="button" class="btn btn-secondary" onclick="closeModal(); if (window.__lastOpenDossierStudent) window.openTeacherStudentDossier(window.__lastOpenDossierStudent);" style="padding:8px 16px; font-size:14.5px; font-weight:600; border-radius:7px; cursor:pointer;">
          Cancel
        </button>
        <button type="submit" class="btn btn-primary" id="tEditLearnerSaveBtn" style="padding:8px 20px; font-size:14.5px; font-weight:600; border-radius:7px; background:#2563eb; color:#ffffff; border:none; display:inline-flex; align-items:center; gap:6px; cursor:pointer; box-shadow:0 1px 3px rgba(37,99,235,0.3);">
          <i class="fa-solid fa-floppy-disk"></i> Save Details
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('teacherEditLearnerForm');
    const nameInput = document.getElementById('tEditLearnerName');
    const lrnInput = document.getElementById('tEditLearnerLrn');
    const emailInput = document.getElementById('tEditLearnerEmail');
    const phoneInput = document.getElementById('tEditLearnerPhone');
    const guardianInput = document.getElementById('tEditLearnerGuardian');
    const guardianContactInput = document.getElementById('tEditLearnerGuardianContact');

    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[0-9]/g, '');
      });
    }
    if (guardianInput) {
      guardianInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[0-9]/g, '');
      });
    }
    if (lrnInput) {
      lrnInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 12);
      });
    }
    if (phoneInput) {
      phoneInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[^0-9+]/g, '').slice(0, 15);
      });
    }
    if (guardianContactInput) {
      guardianContactInput.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/[^0-9+]/g, '').slice(0, 15);
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const updatedName = (nameInput?.value || '').trim();
        const updatedLrn = (lrnInput?.value || '').trim();
        const updatedEmail = (emailInput?.value || '').trim();
        const updatedPhone = (phoneInput?.value || '').trim();
        const updatedTrack = (studentTrack || document.getElementById('tEditLearnerTrack')?.value || '').trim();
        const updatedSection = (studentSection || document.getElementById('tEditLearnerSection')?.value || '').trim();
        const updatedAddress = (document.getElementById('tEditLearnerAddress')?.value || '').trim();
        const updatedGuardian = (guardianInput?.value || '').trim();
        const updatedGuardianContact = (guardianContactInput?.value || '').trim();

        if (!updatedName) {
          showToast('Learner Full Name is required.', 'error');
          return;
        }

        if (updatedPhone && updatedPhone.includes('@')) {
          showToast('Contact number cannot be an email address.', 'error');
          return;
        }

        const saveBtn = document.getElementById('tEditLearnerSaveBtn');
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
        }

        try {
          let activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser;
          if (!activeUser) {
            try { activeUser = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
          }
          const teacherUser = activeUser?.username || 'flores';
          const teacherRole = activeUser?.role || 'teacher';
          const teacherId = activeUser?.id || 9;

          const payload = {
            _method: 'PATCH',
            id: studentId,
            fullName: updatedName,
            lrn: updatedLrn,
            email: updatedEmail,
            contactNumber: updatedPhone,
            contact_number: updatedPhone,
            track: updatedTrack,
            strand: updatedTrack,
            section: updatedSection,
            address: updatedAddress,
            guardian: updatedGuardian,
            guardianContact: updatedGuardianContact,
            actorRole: teacherRole,
            actorUsername: teacherUser,
            actorId: teacherId
          };

          const patchUrl = studentId > 0 ? `api/students.php?id=${encodeURIComponent(studentId)}` : 'api/students.php';
          const resp = await fetch(patchUrl, {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'X-HTTP-Method-Override': 'PATCH'
            },
            body: JSON.stringify(payload)
          });
          const res = await resp.json();

          if (!res || !res.success) {
            throw new Error(res?.error || 'Failed to update student profile.');
          }

          // Update in-memory profile
          if (studentProfiles[studentName]) {
            const p = studentProfiles[studentName].profile || {};
            p.fullName = updatedName;
            p.lrn = updatedLrn;
            p.email = updatedEmail;
            p.contact = updatedPhone;
            p.contactNumber = updatedPhone;
            p.track = updatedTrack;
            p.strand = updatedTrack;
            p.section = updatedSection;
            p.address = updatedAddress;
            p.guardian = updatedGuardian;
            p.guardianContact = updatedGuardianContact;
            studentProfiles[studentName].profile = p;

            if (updatedName !== studentName) {
              studentProfiles[updatedName] = studentProfiles[studentName];
              delete studentProfiles[studentName];
            }
          }

          if (Array.isArray(window.__teacherLiveStudents)) {
            const found = window.__teacherLiveStudents.find(s => (s.id && s.id === studentId) || norm(s.full_name || s.name || s.fullName) === sNorm);
            if (found) {
              found.full_name = updatedName;
              found.name = updatedName;
              found.fullName = updatedName;
              found.lrn = updatedLrn;
              found.email = updatedEmail;
              found.contact_number = updatedPhone;
              found.track = updatedTrack;
              found.strand = updatedTrack;
              found.section = updatedSection;
              found.address = updatedAddress;
              found.guardian = updatedGuardian;
              found.guardian_contact = updatedGuardianContact;
            }
          }

          showToast('Learner details updated successfully!', 'success');
          window.__lastOpenDossierStudent = updatedName;
          window.openTeacherStudentDossier(updatedName);

          if (typeof window.renderTeacherRosterTable === 'function') {
            window.renderTeacherRosterTable();
          }
        } catch (err) {
          console.error('Error updating learner:', err);
          showToast(err.message || 'Error updating learner details.', 'error');
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Details';
          }
        }
      });
    }
  }, 100);
};

window.openTeacherStudentDocs = function(studentName) {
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

  fetch(getApiEndpoint('api/files.php')).then(r => r.json()).then(json => {
    const files = (json.success && Array.isArray(json.data)) ? json.data : [];
    if (files.length > 0) {
      window.__teacherLiveFiles = files;
      const teacherUser = window.__teacherActiveUser?.username || 'teacher1';
      try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(files)); } catch (e) {}
      if (typeof window.refreshTeacherRosterDocBadges === 'function') {
        window.refreshTeacherRosterDocBadges(files);
      }
    }

    const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
    const sNorm = norm(studentName);

    // Match files submitted by this student
    const prof = (window.studentProfiles && window.studentProfiles[studentName]?.profile) || {};
    const targetId = String(prof.id || prof.studentId || prof.student_id || '');
    const uNorm = norm((window.studentProfiles && window.studentProfiles[studentName]?.portalAccount?.username) || '');
    const emailNorm = norm(prof.email || '');

    const studentFiles = files.filter(f => {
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

    const pendingIds = [];
    const submittedIds = [];
    const deniableIds = [];
    const docRows = reqDocs.map(docName => {
      const dNorm = norm(docName);
      // Find latest uploaded matching file
      const matches = studentFiles.filter(f => {
        const fDoc = norm(f.documentName || f.document_name || f.category);
        return fDoc === dNorm || 
          (dNorm === 'mayorsclearance' && fDoc.includes('mayor')) || 
          (dNorm === 'parentconsent' && fDoc.includes('parent')) ||
          (dNorm === 'preimmersionactivities' && (fDoc.includes('preimmersion') || fDoc.includes('activities'))) ||
          (dNorm === 'certificateofcompletion' && fDoc.includes('completion')) ||
          (dNorm === 'certificateofrecognition' && fDoc.includes('recognition')) ||
          (dNorm === 'industryassignment' && (fDoc.includes('industry') || fDoc.includes('assignment')));
      });
      matches.sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0) || (Number(b.id) || 0) - (Number(a.id) || 0));
      const match = matches[0] || null;

      const status = match ? (match.status || 'pending') : 'unsubmitted';
      const fileId = match ? match.id : null;
      const isApproved = status === 'approved';
      const isRejected = status === 'rejected' || status === 'returned';
      const isPending = match && !isApproved && !isRejected;

      if (fileId) {
        submittedIds.push(fileId);
        if (!isRejected) {
          deniableIds.push(fileId);
        }
        if (isPending) {
          pendingIds.push(fileId);
        }
      }

      return { docName, match, status, fileId, isApproved, isRejected, isPending };
    });

    const approvedCount = docRows.filter(r => r.isApproved).length;
    const pendingCount = docRows.filter(r => r.isPending).length;
    const returnedCount = docRows.filter(r => r.isRejected).length;
    const compliancePct = reqDocs.length > 0 ? Math.round((approvedCount / reqDocs.length) * 100) : 0;

    openModal(`Document Compliance & Review: ${sanitizeHTML(studentName)}`, `
      <div class="student-doc-review-modal teacher-doc-compliance-modal modal-wide">
        <div class="tdc-summary-card">
          <div class="tdc-summary-info">
            <h4 class="tdc-summary-name">${sanitizeHTML(studentName)}</h4>
            <p class="tdc-summary-meta">
              <span>DepEd Pre-Immersion Requirements</span>
              <span>&bull;</span>
              <strong>${submittedIds.length} of ${reqDocs.length} Submitted</strong>
              <span>&bull;</span>
              <strong>${approvedCount} of ${reqDocs.length} Approved (${compliancePct}%)</strong>
              ${returnedCount > 0 ? `<span>&bull;</span><span style="color:var(--c-danger, #ef4444); font-weight:700;">${returnedCount} Returned</span>` : ''}
            </p>
            <div class="tdc-progress-track" aria-hidden="true">
              <div class="tdc-progress-fill" style="width:${compliancePct}%;"></div>
            </div>
          </div>
          <div class="tdc-bulk-actions">
            ${pendingCount > 0 ? `
              <button class="btn btn-primary btn-small" type="button" onclick="window.approveAllStudentDocsInDb(${JSON.stringify(pendingIds).replace(/"/g, '&quot;')}, '${studentName.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:6px; background:#10b981; border-color:#059669; font-weight:600; font-size:13px; padding:7px 14px; border-radius:8px;">
                <i class="fa-solid fa-check-double"></i> Approve All Pending (${pendingCount})
              </button>
            ` : ''}
            ${deniableIds.length > 0 ? `
              <button class="btn btn-secondary btn-small" type="button" onclick="window.returnAllStudentDocsInDb(${JSON.stringify(deniableIds).replace(/"/g, '&quot;')}, '${studentName.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:6px; background:var(--c-danger-bg, #fef2f2); border-color:var(--c-danger-border, #fecaca); color:var(--c-danger-text, #ef4444); font-weight:600; font-size:13px; padding:7px 14px; border-radius:8px;" title="Return submitted documents for revision">
                <i class="fa-solid fa-rotate-left"></i> Return / Reject All
              </button>
            ` : ''}
          </div>
        </div>

        <div class="tdc-table-wrap">
          <table class="tdc-table">
            <thead>
              <tr>
                <th style="min-width:210px;">Requirement Document</th>
                <th style="text-align:center; width:90px;">Version</th>
                <th style="text-align:center; width:150px;">Status</th>
                <th style="text-align:right; min-width:220px;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${docRows.map(row => {
                const { docName, match, status, fileId, isApproved, isRejected, isPending } = row;
                const ver = match?.version ? `v${match.version}` : '—';
                const uploadDate = match?.uploadedAt || match?.uploaded_at ? new Date(match.uploadedAt || match.uploaded_at).toLocaleDateString() : '';
                const docSlug = docName.toLowerCase().replace(/[^a-z0-9]/g, '_');

                return `
                  <tr>
                    <td>
                      <span class="tdc-doc-title">${sanitizeHTML(docName)}</span>
                      ${match ? `
                        <div class="tdc-doc-meta">
                          <span><i class="fa-solid fa-paperclip" style="color:var(--c-info, #2563eb);"></i> ${sanitizeHTML(match.fileName || 'document.pdf')}</span>
                          ${uploadDate ? `<span>&bull; ${uploadDate}</span>` : ''}
                        </div>
                        ${match.remarks ? `
                          <div class="tdc-doc-remarks ${isRejected ? 'is-rejected' : ''}">
                            <i class="fa-solid fa-comment-dots" style="margin-top:2px;"></i>
                            <span><strong>Remarks:</strong> ${sanitizeHTML(match.remarks)}</span>
                          </div>
                        ` : ''}
                      ` : '<div class="tdc-doc-missing"><i class="fa-solid fa-circle-exclamation"></i> Not uploaded yet</div>'}
                    </td>
                    <td style="text-align:center;">
                      <span class="tdc-version-pill">${ver}</span>
                    </td>
                    <td style="text-align:center;">
                      ${isApproved ? '<span class="teacher-badge success"><i class="fa-solid fa-circle-check"></i> Approved</span>' :
                        isPending ? '<span class="teacher-badge warning"><i class="fa-solid fa-clock"></i> Pending Review</span>' :
                        isRejected ? '<span class="teacher-badge danger"><i class="fa-solid fa-rotate-left"></i> Returned</span>' :
                        '<span class="teacher-badge" style="background:var(--c-surface-alt, #f1f5f9); color:var(--c-text-muted, #94a3b8); border:1px solid var(--c-border, #e2e8f0);"><i class="fa-solid fa-file-circle-xmark"></i> Missing</span>'}
                    </td>
                    <td style="text-align:right;">
                      <div class="tdc-actions-group">
                        ${fileId ? `
                          <button class="tdc-btn tdc-btn-view" type="button" onclick="window.previewTeacherDocument(${fileId}, '${docName.replace(/'/g, "\\'")}', '${(match.fileName || 'document.pdf').replace(/'/g, "\\'")}', '${studentName.replace(/'/g, "\\'")}', '${(match.fileUrl || ('api/files.php?action=download&id=' + fileId)).replace(/'/g, "\\'")}')" title="Preview and inspect document">
                            <i class="fa-solid fa-eye"></i> View
                          </button>
                          ${isPending ? `
                            <button class="tdc-btn tdc-btn-approve" type="button" onclick="window.approveStudentDocInDb(${fileId}, '${studentName.replace(/'/g, "\\'")}')" title="Approve requirement">
                              <i class="fa-solid fa-check"></i> Approve
                            </button>
                          ` : ''}
                          ${!isRejected ? `
                            <button class="tdc-btn tdc-btn-reject" type="button" onclick="window.returnStudentDocInDb(${fileId}, '${studentName.replace(/'/g, "\\'")}')" title="Reject and return for revision">
                              <i class="fa-solid fa-rotate-left"></i> Reject
                            </button>
                          ` : `
                            <button class="tdc-btn tdc-btn-disabled" type="button" disabled title="Denied documents cannot be approved until the student re-uploads a new version">
                              <i class="fa-solid fa-lock"></i> Denied
                            </button>
                          `}
                        ` : `
                          ${!isApproved ? `
                            <button class="tdc-btn tdc-btn-approve-soft" type="button" onclick="window.approveStudentDocDirect('${studentName.replace(/'/g, "\\'")}', '${docName.replace(/'/g, "\\'")}')" title="Mark physical document verified">
                              <i class="fa-solid fa-check"></i> Mark Approved
                            </button>
                          ` : ''}
                          <button class="tdc-btn tdc-btn-reject" type="button" onclick="window.rejectStudentDocDirect('${studentName.replace(/'/g, "\\'")}', '${docName.replace(/'/g, "\\'")}')" title="Mark requirement deficient">
                            <i class="fa-solid fa-rotate-left"></i> Mark Deficient
                          </button>
                        `}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }).catch(() => {
    openModal(`Document Compliance & Review: ${sanitizeHTML(studentName)}`, `<p>Unable to load documents from database.</p>`);
  });
};

window.previewTeacherDocument = function(fileId, docName, fileName, studentName, fileUrl) {
  const currentUser = window.__teacherActiveUser || window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher', id: 55 };
  const teacherUser = currentUser?.username || 'teacher1';
  const teacherId = currentUser?.id || 55;
  
  const ext = String(fileName || '').split('.').pop().toLowerCase();
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext);
  const isPdf = ext === 'pdf';
  
  const authUrl = getApiEndpoint(`api/files.php?action=download&id=${encodeURIComponent(fileId)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=teacher&actorId=${encodeURIComponent(teacherId)}`);
  const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(fileId));
  const isDocApproved = Boolean(liveMatch && liveMatch.status === 'approved');
  const isDocRejected = Boolean(liveMatch && (liveMatch.status === 'rejected' || liveMatch.status === 'returned'));
  const existingRemarks = liveMatch?.remarks || '';

  openModal(`Preview: ${docName} • ${studentName}`, `
    <div style="padding:4px; max-width:880px; width:100%;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding:10px 14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <i class="fa-solid ${isPdf ? 'fa-file-pdf' : isImage ? 'fa-file-image' : 'fa-file'}" style="font-size:22px; color:${isPdf ? '#ef4444' : isImage ? '#3b82f6' : '#64748b'};"></i>
          <div>
            <strong style="font-size:14.5px; color:#1e293b; display:block;">${sanitizeHTML(fileName)}</strong>
            <span style="font-size:13px; color:#64748b;">${sanitizeHTML(docName)} &bull; Student: ${sanitizeHTML(studentName)}</span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <a href="${authUrl}" target="_blank" class="btn btn-secondary btn-small" style="text-decoration:none; display:inline-flex; align-items:center; gap:5px; font-size:13.5px;">
            <i class="fa-solid fa-arrow-up-right-from-square"></i> Open in New Tab
          </a>
          <a href="${authUrl}" download="${sanitizeHTML(fileName)}" class="btn btn-secondary btn-small" style="text-decoration:none; display:inline-flex; align-items:center; gap:5px; font-size:13.5px;">
            <i class="fa-solid fa-download"></i> Download
          </a>
        </div>
      </div>

      <div style="width:100%; height:520px; background:var(--c-surface-alt, #f8fafc); border-radius:8px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid var(--c-border, #cbd5e1);">
        ${isPdf ? `
          <iframe src="${authUrl}#toolbar=1&navpanes=0" style="width:100%; height:100%; border:none; background:#ffffff;" title="Document Preview"></iframe>
        ` : isImage ? `
          <img src="${authUrl}" alt="${sanitizeHTML(docName)}" style="max-width:100%; max-height:100%; object-fit:contain; border-radius:4px;" />
        ` : `
          <div style="text-align:center; color:var(--c-text, #1e293b); padding:30px;">
            <i class="fa-solid fa-file-lines" style="font-size:48px; margin-bottom:12px; opacity:0.8; color:#64748b;"></i>
            <h4 style="margin:0 0 6px 0; color:var(--c-text, #1e293b);">Inline preview not supported for .${sanitizeHTML(ext)} files</h4>
            <p style="color:var(--c-text-muted, #64748b); font-size:14.5px; margin:0 0 16px 0;">You can download or open this file in your application.</p>
            <a href="${authUrl}" target="_blank" class="btn btn-primary btn-small">Download Document</a>
          </div>
        `}
      </div>

      <div style="margin-top:14px; padding:12px 14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div style="flex:1; min-width:240px;">
          <label style="font-size:13px; font-weight:700; color:#475569; display:block; margin-bottom:4px;">FEEDBACK / REMARKS FOR STUDENT</label>
          <input type="text" id="preview_doc_remarks_${fileId}" class="form-input" placeholder="Feedback or revision instructions..." value="${sanitizeHTML(existingRemarks)}" ${isDocRejected ? 'readonly' : ''} style="height:32px; font-size:13.5px; width:100%; ${isDocRejected ? 'background:#f1f5f9; color:#64748b;' : ''}" />
        </div>
        <div style="display:flex; align-items:flex-end; gap:8px; flex-wrap:wrap;">
          ${!isDocApproved && !isDocRejected ? `
            <button class="btn btn-primary" type="button" onclick="window.approveFromPreview(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="background:#10b981; border-color:#10b981; font-weight:600; font-size:13.5px; padding:6px 14px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-check"></i> Approve
            </button>
          ` : ''}
          ${!isDocRejected ? `
            <button class="btn btn-secondary" type="button" onclick="window.returnFromPreview(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="background:#fef2f2; color:#ef4444; border-color:#fecaca; font-weight:600; font-size:13.5px; padding:6px 14px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-rotate-left"></i> Reject / Return
            </button>
          ` : `
            <span style="font-size:13.5px; font-weight:600; color:#b91c1c; background:#fef2f2; border:1px solid #fecaca; padding:6px 10px; border-radius:6px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-lock"></i> Denied &mdash; Awaiting Re-upload
            </span>
          `}
          <button class="btn btn-secondary" type="button" onclick="closeModal(); if (window.__lastOpenDossierStudent) { const s = window.__lastOpenDossierStudent; setTimeout(() => window.openTeacherStudentDossier(s), 50); }" style="font-size:13.5px; padding:6px 12px;">Close</button>
        </div>
      </div>
    </div>
  `);
};

function isWorkspaceDocRejected(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'rejected' || s === 'returned' || s === 'revision';
}

function openWorkspaceDenyDocFlow({ studentName, docLabel, initialRemarks = '', defaultRemarks = 'Document needs revision / missing signature or page.', confirmButtonLabel = 'Confirm Deny', returnToStudentModal = true, onConfirmed }) {
  const showConfirmStep = (remarks) => {
    openModal('Confirm Document Denial', `
      <div class="teacher-deny-modal">
        <div class="teacher-deny-warning">
          <i class="fa-solid fa-triangle-exclamation teacher-deny-warning-icon"></i>
          <div>
            <strong>Are you sure you want to deny ${sanitizeHTML(docLabel)}?</strong>
            <p>
              Once denied, you will not be able to approve this submission anymore until the student re-uploads a new version.
            </p>
          </div>
        </div>
        <div class="teacher-deny-summary">
          <div><strong>Student:</strong> ${sanitizeHTML(studentName)}</div>
          <div><strong>Target:</strong> ${sanitizeHTML(docLabel)}</div>
          <div><strong>Remarks:</strong> ${sanitizeHTML(remarks)}</div>
        </div>
        <div class="teacher-deny-actions">
          <button type="button" id="btnWorkspaceDenyBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
          <button type="button" id="btnWorkspaceDenyConfirm" class="btn teacher-deny-submit-btn">
            <i class="fa-solid fa-ban"></i> ${sanitizeHTML(confirmButtonLabel)}
          </button>
        </div>
      </div>
    `, () => {
      document.getElementById('btnWorkspaceDenyBack')?.addEventListener('click', () => {
        if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
        else closeModal();
      });
      const confirmBtn = document.getElementById('btnWorkspaceDenyConfirm');
      confirmBtn?.addEventListener('click', () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Denying...';
        if (typeof onConfirmed === 'function') onConfirmed(remarks);
      });
    });
  };

  const trimmedInitial = String(initialRemarks || '').trim();
  if (trimmedInitial) {
    showConfirmStep(trimmedInitial);
    return;
  }

  openModal(`Deny Document — ${sanitizeHTML(studentName)}`, `
    <form id="workspaceDenyReasonForm" class="teacher-deny-modal" novalidate>
      <p class="teacher-deny-intro">
        Provide revision feedback for <strong>${sanitizeHTML(docLabel)}</strong>. You will be asked to confirm before the denial is finalized.
      </p>
      <div class="teacher-deny-field">
        <label for="workspaceDenyReasonInput" class="teacher-deny-label">
          <span>Reason for Denying / Returning</span>
          <span class="required-star">*</span>
        </label>
        <textarea id="workspaceDenyReasonInput" rows="4" class="form-input teacher-deny-textarea" placeholder="${sanitizeHTML(defaultRemarks)}" required>${sanitizeHTML(defaultRemarks)}</textarea>
      </div>
      <div class="teacher-deny-actions">
        <button type="button" id="btnWorkspaceDenyReasonBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
        <button type="submit" class="btn teacher-deny-submit-btn">
          <i class="fa-solid fa-rotate-left"></i> Deny Document
        </button>
      </div>
    </form>
  `, () => {
    document.getElementById('btnWorkspaceDenyReasonBack')?.addEventListener('click', () => {
      if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
      else closeModal();
    });
    const form = document.getElementById('workspaceDenyReasonForm');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = document.getElementById('workspaceDenyReasonInput')?.value?.trim() || '';
      if (!reason) {
        showToast('Please enter a reason for denying this document.', 'warning');
        document.getElementById('workspaceDenyReasonInput')?.focus();
        return;
      }
      showConfirmStep(reason);
    });
  });
}

function openWorkspaceApproveDocFlow({ studentName, docLabel, initialRemarks = '', confirmButtonLabel = 'Confirm Approve', returnToStudentModal = true, onConfirmed }) {
  openModal('Confirm Document Approval', `
    <div class="teacher-deny-modal">
      <div class="teacher-approve-banner">
        <i class="fa-solid fa-circle-check teacher-approve-banner-icon"></i>
        <div>
          <strong>Are you sure you want to approve ${sanitizeHTML(docLabel)}?</strong>
          <p>
            Once approved, this requirement will be marked compliant for the student.
          </p>
        </div>
      </div>
      <div class="teacher-deny-summary">
        <div><strong>Student:</strong> ${sanitizeHTML(studentName)}</div>
        <div><strong>Target:</strong> ${sanitizeHTML(docLabel)}</div>
      </div>
      <div class="teacher-deny-field">
        <label for="workspaceApproveRemarksInput" class="teacher-deny-label">
          <span>Approval Remarks (Optional)</span>
        </label>
        <input type="text" id="workspaceApproveRemarksInput" class="form-input" placeholder="e.g. Verified and complete" value="${sanitizeHTML(initialRemarks)}" />
      </div>
      <div class="teacher-deny-actions">
        <button type="button" id="btnWorkspaceApproveBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
        <button type="button" id="btnWorkspaceApproveConfirm" class="btn teacher-approve-submit-btn">
          <i class="fa-solid fa-check"></i> ${sanitizeHTML(confirmButtonLabel)}
        </button>
      </div>
    </div>
  `, () => {
    document.getElementById('btnWorkspaceApproveBack')?.addEventListener('click', () => {
      if (returnToStudentModal) {
        window.openTeacherStudentDocs(studentName);
      } else {
        closeModal();
      }
    });
    const confirmBtn = document.getElementById('btnWorkspaceApproveConfirm');
    confirmBtn?.addEventListener('click', () => {
      const remarksVal = document.getElementById('workspaceApproveRemarksInput')?.value?.trim() || '';
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Approving...';
      if (typeof onConfirmed === 'function') onConfirmed(remarksVal);
    });
  });
}

window.approveFromPreview = function(fileId, studentName) {
  const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(fileId));
  if (liveMatch && isWorkspaceDocRejected(liveMatch.status)) {
    showToast('Cannot approve a denied document. The student must re-upload a revised version first.', 'error');
    return;
  }
  const previewRemarks = document.getElementById(`preview_doc_remarks_${fileId}`);
  const remarks = previewRemarks ? previewRemarks.value.trim() : '';
  const mainRemarks = document.getElementById(`doc_remarks_${fileId}`);
  if (mainRemarks && remarks) mainRemarks.value = remarks;

  window.approveStudentDocInDb(fileId, studentName, remarks);
};

window.returnFromPreview = function(fileId, studentName) {
  const previewRemarks = document.getElementById(`preview_doc_remarks_${fileId}`);
  const remarks = previewRemarks ? previewRemarks.value.trim() : '';
  const mainRemarks = document.getElementById(`doc_remarks_${fileId}`);
  if (mainRemarks && remarks) mainRemarks.value = remarks;

  window.returnStudentDocInDb(fileId, studentName, remarks || null);
};

window.approveStudentDocInDb = function(fileId, studentName, customRemarks = null) {
  const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(fileId));
  if (liveMatch && isWorkspaceDocRejected(liveMatch.status)) {
    showToast('Cannot approve a denied document. The student must re-upload a revised version first.', 'error');
    return;
  }
  const docLabel = liveMatch?.documentName || liveMatch?.document_name || 'this document';
  const remarksInput = document.getElementById(`doc_remarks_${fileId}`);
  const previewRemarks = document.getElementById(`preview_doc_remarks_${fileId}`);
  const initialRemarks = customRemarks !== null ? String(customRemarks) : (remarksInput ? remarksInput.value.trim() : (previewRemarks ? previewRemarks.value.trim() : ''));

  openWorkspaceApproveDocFlow({
    studentName,
    docLabel,
    initialRemarks,
    confirmButtonLabel: 'Confirm Approve',
    returnToStudentModal: true,
    onConfirmed: (remarks) => {
      let currentUser = window.__teacherActiveUser || window.__capstoneCurrentUser;
      if (!currentUser) {
        try { currentUser = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
      }
      const teacherUser = currentUser?.username || 'flores';
      const teacherId = currentUser?.id || 9;

      fetch(getApiEndpoint('api/files.php'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: fileId, status: 'approved', remarks, actorUsername: teacherUser, actorRole: 'teacher', actorId: teacherId })
      }).then(r => r.json()).then(res => {
        if (res && res.success) {
          showToast('Document approved successfully.', 'success');
          emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_APPROVED, { fileId, studentName, status: 'approved', remarks }, currentUser);
          if (Array.isArray(window.__teacherLiveFiles)) {
            window.__teacherLiveFiles.forEach(f => {
              if (Number(f.id) === Number(fileId)) {
                f.status = 'approved';
                if (remarks) f.remarks = remarks;
              }
            });
            try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
          }
          if (typeof syncTeacherDataFromDatabase === 'function') {
            syncTeacherDataFromDatabase(currentUser, true).finally(() => {
              window.openTeacherStudentDocs(studentName);
              if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
              if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
            });
          } else {
            window.openTeacherStudentDocs(studentName);
            if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
          }
        } else {
          showToast(res.error || 'Failed to approve document.', 'error');
          window.openTeacherStudentDocs(studentName);
        }
      }).catch(() => {
        showToast('Document status updated.', 'success');
        window.openTeacherStudentDocs(studentName);
        if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
      });
    }
  });
};

window.returnStudentDocInDb = function(fileId, studentName, customRemarks = null) {
  const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(fileId));
  const docLabel = liveMatch?.documentName || liveMatch?.document_name || 'this document';
  const remarksInput = document.getElementById(`doc_remarks_${fileId}`);
  const initialRemarks = customRemarks !== null ? String(customRemarks).trim() : (remarksInput ? remarksInput.value.trim() : '');

  openWorkspaceDenyDocFlow({
    studentName,
    docLabel,
    initialRemarks,
    defaultRemarks: 'Document needs revision / missing signature or page.',
    confirmButtonLabel: 'Confirm Deny',
    onConfirmed: (remarks) => {
      const currentUser = window.__teacherActiveUser || window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher', id: 55 };
      const teacherUser = currentUser?.username || 'teacher1';
      const teacherId = currentUser?.id || 55;

      fetch(getApiEndpoint('api/files.php'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: fileId, status: 'rejected', remarks, actorUsername: teacherUser, actorRole: 'teacher', actorId: teacherId })
      }).then(r => r.json()).then(res => {
        if (res && res.success) {
          showToast('Document denied and returned for revision.', 'warning');
          emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_RETURNED, { fileId, studentName, status: 'rejected', remarks }, currentUser);
          if (Array.isArray(window.__teacherLiveFiles)) {
            window.__teacherLiveFiles.forEach(f => {
              if (Number(f.id) === Number(fileId)) {
                f.status = 'rejected';
                f.remarks = remarks;
              }
            });
            try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
          }
          if (typeof syncTeacherDataFromDatabase === 'function') {
            syncTeacherDataFromDatabase(currentUser, true).finally(() => {
              window.openTeacherStudentDocs(studentName);
              if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
              if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
            });
          } else {
            window.openTeacherStudentDocs(studentName);
            if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
          }
        } else {
          showToast(res?.error || 'Failed to return document.', 'error');
          window.openTeacherStudentDocs(studentName);
        }
      }).catch(() => {
        showToast('Document denied and returned for revision.', 'warning');
        if (Array.isArray(window.__teacherLiveFiles)) {
          window.__teacherLiveFiles.forEach(f => {
            if (Number(f.id) === Number(fileId)) {
              f.status = 'rejected';
              f.remarks = remarks;
            }
          });
          try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
        }
        window.openTeacherStudentDocs(studentName);
      });
    }
  });
};

window.approveAllStudentDocsInDb = function(fileIds, studentName, returnToStudentModal = true) {
  if (!Array.isArray(fileIds) || !fileIds.length) {
    showToast('No pending documents to approve.', 'info');
    return;
  }
  const eligibleIds = fileIds.filter(id => {
    const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(id));
    return !(liveMatch && isWorkspaceDocRejected(liveMatch.status));
  });
  if (!eligibleIds.length) {
    showToast('Denied documents cannot be approved until the student re-uploads.', 'warning');
    return;
  }

  openWorkspaceApproveDocFlow({
    studentName,
    docLabel: `${eligibleIds.length} pending document(s)`,
    initialRemarks: '',
    confirmButtonLabel: 'Confirm Approve All',
    returnToStudentModal,
    onConfirmed: (remarks) => {
      let currentUser = window.__teacherActiveUser || window.__capstoneCurrentUser;
      if (!currentUser) {
        try { currentUser = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
      }
      const teacherUser = currentUser?.username || 'flores';
      const teacherId = currentUser?.id || 9;

      showToast(`Approving ${eligibleIds.length} pending document(s)...`, 'info');

      fetch(getApiEndpoint('api/files.php'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: eligibleIds,
          status: 'approved',
          remarks: remarks || '',
          actorUsername: teacherUser,
          actorRole: 'teacher',
          actorId: teacherId
        })
      })
      .then(r => r.json())
      .then(res => {
        if (res && res.success) {
          showToast(`Successfully approved all ${eligibleIds.length} document(s).`, 'success');
          try {
            emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_APPROVED, {
              batch: true,
              fileIds: eligibleIds,
              studentName,
              status: 'approved',
              remarks
            }, currentUser);
            if (Array.isArray(window.__teacherLiveFiles)) {
              window.__teacherLiveFiles.forEach(f => {
                if (eligibleIds.includes(Number(f.id))) {
                  f.status = 'approved';
                  if (remarks) f.remarks = remarks;
                }
              });
              try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
            }
            if (typeof syncTeacherDataFromDatabase === 'function') {
              syncTeacherDataFromDatabase(currentUser, true).finally(() => {
                if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
                else closeModal();
                if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
                if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
              });
            } else {
              if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
              else closeModal();
              if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
            }
          } catch (syncErr) {
            console.warn('Post-approve UI refresh error:', syncErr);
          }
        } else {
          showToast(res?.error || 'Failed to approve documents.', 'error');
          if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
        }
      })
      .catch(err => {
        console.error('approveAllStudentDocsInDb error:', err);
        showToast('Error approving documents.', 'error');
        if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
      });
    }
  });
};

window.returnAllStudentDocsInDb = function(fileIds, studentName, returnToStudentModal = true) {
  if (!Array.isArray(fileIds) || !fileIds.length) {
    showToast('No documents available to deny.', 'info');
    return;
  }

  openWorkspaceDenyDocFlow({
    studentName,
    docLabel: `${fileIds.length} submitted document(s)`,
    initialRemarks: '',
    defaultRemarks: 'Please revise and re-upload according to DepEd guidelines.',
    confirmButtonLabel: 'Confirm Deny All',
    returnToStudentModal,
    onConfirmed: (reason) => {
      const currentUser = window.__teacherActiveUser || window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher', id: 55 };
      const teacherUser = currentUser?.username || 'teacher1';
      const teacherId = currentUser?.id || 55;

      showToast(`Denying ${fileIds.length} document(s)...`, 'info');
      const promises = fileIds.map(id => {
        return fetch(getApiEndpoint('api/files.php'), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status: 'rejected', remarks: reason, actorUsername: teacherUser, actorRole: 'teacher', actorId: teacherId })
        }).then(r => r.json()).catch(() => ({}));
      });

      Promise.all(promises).then(() => {
        if (Array.isArray(window.__teacherLiveFiles)) {
          window.__teacherLiveFiles.forEach(f => {
            if (fileIds.includes(Number(f.id))) {
              f.status = 'rejected';
              f.remarks = reason;
            }
          });
          try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
        }
        emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_RETURNED, {
          batch: true,
          fileIds,
          studentName,
          status: 'rejected',
          remarks: reason
        }, currentUser);
        showToast(`Successfully denied all ${fileIds.length} document(s).`, 'warning');
        if (typeof syncTeacherDataFromDatabase === 'function') {
          syncTeacherDataFromDatabase(currentUser, true).finally(() => {
            if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
            else closeModal();
            if (typeof window.refreshTeacherRosterDocBadges === 'function') window.refreshTeacherRosterDocBadges();
            if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
          });
        } else {
          if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
          else closeModal();
        }
      });
    }
  });
};

window.approveStudentDocDirect = function(studentName, docName) {
  openWorkspaceApproveDocFlow({
    studentName,
    docLabel: docName,
    initialRemarks: '',
    confirmButtonLabel: 'Confirm Approve',
    returnToStudentModal: true,
    onConfirmed: () => {
      showToast(`Marked ${docName} as verified for ${studentName}.`, 'success');
      window.openTeacherStudentDocs(studentName);
    }
  });
};

window.rejectStudentDocDirect = async function(studentName, docName) {
  const remarks = await openAppPrompt({
    title: 'Mark Document Deficient',
    message: `Reason for marking ${docName} deficient for ${studentName}:`,
    defaultValue: 'Missing physical document / incomplete.',
    placeholder: 'Enter reason or remarks',
    confirmLabel: 'Mark Deficient',
    required: true
  });
  if (remarks === null) return;
  showToast(`Marked ${docName} as deficient for ${studentName}.`, 'warning');
  window.openTeacherStudentDocs(studentName);
};

window.createStudentAccount = async function(studentName) {
  const cleanName = String(studentName || '').trim();
  if (!cleanName) return;

  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  // 1. Fetch exact student record from backend database for real LRN and registered email
  let dbStudent = null;
  try {
    const res = await fetch(`api/students.php?name=${encodeURIComponent(cleanName)}`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      dbStudent = json.data[0];
    }
  } catch (e) {}

  const student = studentProfiles[cleanName] || {};
  const profile = student.profile || {};

  // Auto-fill LRN
  let lrn = dbStudent?.lrn || profile.lrn || student.lrn || '';

  // Auto-fill registered Email
  let email = dbStudent?.email || profile.email || student.email || '';
  if (!email || email.includes('@tshs.edu.ph')) {
    try {
      const storedRoster = JSON.parse(localStorage.getItem(`capstone_teacher_roster_${teacherUser}`) || '[]');
      const matchedRoster = storedRoster.find(r => (r.fullName || r.full_name || r.name || '').toLowerCase() === cleanName.toLowerCase());
      if (matchedRoster && (matchedRoster.gmail || matchedRoster.email)) {
        email = matchedRoster.gmail || matchedRoster.email;
      }
    } catch (e) {}
  }
  if (email && !email.includes('@')) {
    email = email + '@gmail.com';
  }

  // Auto-fill Username
  const username = (dbStudent?.portal_username || cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.')).replace(/^\.+|\.+$/g, '');

  // Auto-fill complex password (ready to use)
  const defaultPassword = generateComplexPassword();

  const track = dbStudent?.track || dbStudent?.strand || profile.track || student.track || 'TVL-ICT';
  const section = dbStudent?.section || profile.section || student.section || 'A';
  const company = dbStudent?.company_assignment || profile.company || student.company || 'Not assigned';

  openModal(`Create Portal Account for ${sanitizeHTML(cleanName)}`, `
    <form id="createStudentAccForm" class="teacher-form space-y-4" style="padding:8px;">
      <div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:12px 14px; border-radius:8px; display:flex; align-items:flex-start; gap:10px;">
        <i class="fa-solid fa-envelope-circle-check" style="color:#16a34a; font-size:18px; margin-top:2px;"></i>
        <div>
          <strong style="color:#15803d; font-size:14.5px; display:block;">Gmail Credentials Notification Active</strong>
          <span style="color:#166534; font-size:13.5px; line-height:1.4; display:block; margin-top:2px;">
            When submitted, the student's username and login password will be automatically dispatched to their registered email inbox via secure live SMTP.
          </span>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Learner Reference Number (LRN) <span style="color:#ef4444;">*</span></label>
        <input type="text" id="accLrn" class="form-input" value="${sanitizeHTML(lrn)}" maxlength="12" pattern="[0-9]{12}" title="12-digit Learner Reference Number" placeholder="12-digit LRN" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Login Username <span style="color:#ef4444;">*</span></label>
        <input type="text" id="accUsername" class="form-input" value="${sanitizeHTML(username)}" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Email Address <span style="color:#ef4444;">*</span></label>
        <input type="email" id="accEmail" class="form-input" value="${sanitizeHTML(email)}" placeholder="student@gmail.com or user@deped.gov.ph" required />
        <span style="font-size:13.5px; color:#64748b; margin-top:3px; display:block;">Credentials will be delivered directly to this inbox.</span>
      </div>
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;"><label style="font-weight:600; font-size:14.5px; margin:0;">Assign Password <span style="color:#ef4444;">*</span></label><button type="button" id="btnTeacherGenStudentPass" class="btn btn-secondary btn-small" style="font-size:12px; padding:3px 8px;"><i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Generate</button></div>
        <input type="text" id="accPassword" class="form-input" value="${sanitizeHTML(defaultPassword)}" minlength="8" title="Must be at least 8 characters" required /><span style="font-size:12px; color:#64748b; margin-top:3px; display:block;">Minimum 8 characters.</span>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="createAccSubmitBtn" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-paper-plane"></i> Create &amp; Send Email
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('createStudentAccForm');
    const genBtn = document.getElementById('btnTeacherGenStudentPass');
    const passEl = document.getElementById('accPassword');
    if (genBtn && passEl) {
      genBtn.addEventListener('click', () => {
        passEl.value = generateComplexPassword();
      });
    }
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const uLrn = document.getElementById('accLrn')?.value.trim() || lrn;
        const uName = document.getElementById('accUsername')?.value.trim();
        const uEmail = document.getElementById('accEmail')?.value.trim();
        const uPassword = document.getElementById('accPassword')?.value.trim();
        const submitBtn = document.getElementById('createAccSubmitBtn');

        if (!uEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(uEmail)) {
          showToast('Please enter a valid email address (e.g. name@deped.gov.ph or name@gmail.com).', 'error');
          document.getElementById('accEmail')?.focus();
          return;
        }

        const pwErr = validateComplexPassword(uPassword); if (pwErr) {
          showToast(pwErr, 'error');
          document.getElementById('accPassword')?.focus();
          return;
        }

        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating & Sending to Gmail...';
        }

        try {
          const created = await createUser({
            fullName: cleanName,
            username: uName,
            email: uEmail,
            role: 'student',
            password: uPassword,
            status: 'active',
            lrn: uLrn,
            track: track,
            section: section,
            companyAssignment: company,
            teacherId: currentTeacher.id || 2,
            teacherUsername: currentTeacher.username || 'teacher1',
            teacherName: currentTeacher.name || currentTeacher.fullName || 'Mrs. Maria dela Cruz',
            sendEmail: true,
            actorUsername: currentTeacher.username || 'teacher1',
            actorRole: currentTeacher.role || 'teacher',
            actorId: currentTeacher.id || 2
          }, currentTeacher);

          if (studentProfiles[cleanName]) {
            studentProfiles[cleanName].portalAccount = { active: true, username: uName };
            if (!studentProfiles[cleanName].profile) studentProfiles[cleanName].profile = {};
            studentProfiles[cleanName].profile.email = uEmail;
            studentProfiles[cleanName].profile.lrn = uLrn;
          }

          try {
            const tUser = currentTeacher.username || 'teacher1';
            localStorage.setItem(`capstone_teacher_synced_students_${tUser}`, JSON.stringify(studentProfiles));
          } catch (e) {}

          if (created && created.emailWarning) {
            showToast(`Account created, but email dispatch warning: ${created.emailWarning}`, 'warning');
          } else {
            showToast(`Account created! Login details and password dispatched to ${uEmail}.`, 'success');
          }

          closeModal();
          window.dispatchEvent(new CustomEvent('teacher-data-updated'));
          if (typeof window.syncTeacherDataFromDatabase === 'function') {
            await window.syncTeacherDataFromDatabase(currentTeacher, true);
          }
          if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        } catch (err) {
          showToast(err.message || 'Failed to create student account.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Create & Send to Gmail';
          }
        }
      });
    }
  }, 100);
};

window.resetStudentPassword = function(studentName) {
  const defaultResetPassword = generateComplexPassword(); openModal(`Reset Password for ${studentName}`, `
    <form id="resetPasswordForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;"><label style="font-weight:600; font-size:14.5px; margin:0;">Enter New Password for ${sanitizeHTML(studentName)}</label><button type="button" id="btnGenResetStudentPass" class="btn btn-secondary btn-small" style="font-size:12px; padding:3px 8px;"><i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Generate</button></div>
        <input type="text" id="resetNewPassword" class="form-input" value="${sanitizeHTML(defaultResetPassword)}" minlength="8" required /><span style="font-size:12px; color:#64748b; margin-top:3px; display:block;">Minimum 8 characters.</span>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Reset Password</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('resetPasswordForm');
    const genBtn = document.getElementById('btnGenResetStudentPass');
    const passEl = document.getElementById('resetNewPassword');
    if (genBtn && passEl) {
      genBtn.addEventListener('click', () => {
        passEl.value = generateComplexPassword();
      });
    }
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const password = document.getElementById('resetNewPassword')?.value.trim() || '';
        const pwErr = validateComplexPassword(password);
        if (pwErr) { showToast(pwErr, 'error'); return; }
        const username = studentName.toLowerCase().replace(/[^a-z0-9]/g, '.');

        try {
          await fetch(`api/users.php?username=${encodeURIComponent(username)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
          });
        } catch (err) {}

        showToast(`Password for ${studentName} reset to "${password}" successfully!`, 'success');
        closeModal();
      });
    }
  }, 100);
};

window.confirmDeleteStudentAccount = function(studentName) {
  const cleanName = String(studentName || '').trim();
  if (!cleanName) return;

  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  // Look up student details
  const studentData = studentProfiles[cleanName] || {};
  const profile = studentData.profile || {};
  const lrn = profile.lrn || '';
  const track = profile.track || 'TVL-ICT';
  const section = profile.section || 'A';
  const company = profile.company || profile.company_assignment || 'Not assigned';
  const hasAccount = !!studentData.portalAccount;
  const username = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.');

  if (window.__teacherDeleteCountdownTimer) {
    clearInterval(window.__teacherDeleteCountdownTimer);
    window.__teacherDeleteCountdownTimer = null;
  }

  openModal(`Delete Student Account — ${sanitizeHTML(cleanName)}`, `
    <div style="padding: 4px 2px;">
      <div style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:8px; padding:12px 16px; margin-bottom:14px;">
        <div style="display:flex; gap:12px; align-items:flex-start;">
          <i class="fa-solid fa-triangle-exclamation" style="color:#dc2626; font-size:18px; margin-top:2px; flex-shrink:0;"></i>
          <div>
            <strong style="color:#991b1b; font-size:15px; display:block;">Permanent Deletion Warning</strong>
            <p style="color:#b91c1c; font-size:13.5px; margin:4px 0 0 0; line-height:1.45;">
              Are you sure you want to delete <strong>${sanitizeHTML(cleanName)}</strong>? This will remove the student from your advisory roster and permanently erase their portal account credentials, journals, attendance, and compliance records.
            </p>
          </div>
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; margin-bottom:14px; font-size:14.5px; line-height:1.6;">
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Learner Name:</span>
          <strong>${sanitizeHTML(cleanName)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">LRN:</span>
          <span style="font-family:monospace; font-weight:600; color:#2563eb;">${sanitizeHTML(lrn || 'N/A')}</span>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Track & Section:</span>
          <span>${sanitizeHTML(track)} - ${sanitizeHTML(section)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Host Company:</span>
          <span>${sanitizeHTML(company)}</span>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span style="color:#64748b;">Account Status:</span>
          <span style="font-weight:600; color:${hasAccount ? '#16a34a' : '#dc2626'};">${hasAccount ? 'Active Portal Account' : 'No Account Created'}</span>
        </div>
      </div>

      <div id="teacherDeleteTimerNotice" style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; margin-bottom:16px; display:flex; align-items:center; gap:10px; font-size:14px; color:#92400e; transition:all 0.3s ease;">
        <i class="fa-solid fa-stopwatch" style="color:#d97706; font-size:16px; flex-shrink:0;"></i>
        <span>Safety cooldown active: Please review for <strong id="teacherDeleteSeconds">3</strong> second(s) before deleting.</span>
      </div>

      <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #f1f5f9; padding-top:14px;">
        <button type="button" class="btn btn-secondary" id="btnCancelTeacherDelete" onclick="closeModal()">Cancel</button>
        <button type="button" class="btn btn-danger" id="btnConfirmTeacherDelete" disabled style="background:#ef4444; color:#ffffff; font-weight:700; opacity:0.6; cursor:not-allowed; display:inline-flex; align-items:center; gap:8px; padding:9px 18px; border:none; border-radius:6px; transition:all 0.2s ease;">
          <i class="fa-solid fa-clock"></i> <span id="teacherDeleteBtnText">Delete Account (3s)</span>
        </button>
      </div>
    </div>
  `);

  setTimeout(() => {
    let countdown = 3;
    const btnConfirm = document.getElementById('btnConfirmTeacherDelete');
    const textSpan = document.getElementById('teacherDeleteBtnText');
    const secondsNotice = document.getElementById('teacherDeleteSeconds');
    const timerNotice = document.getElementById('teacherDeleteTimerNotice');
    const cancelBtn = document.getElementById('btnCancelTeacherDelete');

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }
        closeModal();
      });
    }

    window.__teacherDeleteCountdownTimer = setInterval(() => {
      // If modal was closed externally
      if (!document.getElementById('btnConfirmTeacherDelete')) {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;
        return;
      }

      countdown -= 1;
      if (countdown > 0) {
        if (textSpan) textSpan.textContent = `Delete Account (${countdown}s)`;
        if (secondsNotice) secondsNotice.textContent = String(countdown);
      } else {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;

        if (btnConfirm) {
          btnConfirm.disabled = false;
          btnConfirm.style.background = '#dc2626';
          btnConfirm.style.opacity = '1';
          btnConfirm.style.cursor = 'pointer';
          btnConfirm.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.45)';
          btnConfirm.innerHTML = '<i class="fa-solid fa-trash-can"></i> Permanently Delete Account';
        }

        if (timerNotice) {
          timerNotice.style.background = '#fef2f2';
          timerNotice.style.borderColor = '#fecaca';
          timerNotice.style.color = '#991b1b';
          timerNotice.innerHTML = '<i class="fa-solid fa-circle-exclamation" style="color:#dc2626; font-size:16px; flex-shrink:0;"></i> <span>Confirmation unlocked. Click button below to permanently delete this student.</span>';
        }
      }
    }, 1000);

    if (btnConfirm) {
      btnConfirm.addEventListener('click', async () => {
        if (btnConfirm.disabled) return;
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }

        btnConfirm.disabled = true;
        btnConfirm.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Deleting Account & Roster...';

        try {
          // 1. Delete portal user account if exists
          try {
            await deleteUser(username, currentTeacher);
          } catch (e) {}
          try {
            await deleteUser(cleanName, currentTeacher);
          } catch (e) {}

          // 2. Delete from student_profiles table and unclaim imported roster
          try {
            await fetch(getApiEndpoint(`api/students.php?name=${encodeURIComponent(cleanName)}&lrn=${encodeURIComponent(lrn)}&teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}`), {
              method: 'DELETE'
            });
          } catch (e) {}

          // 3. Remove from in-memory profile store (case-insensitive)
          delete studentProfiles[cleanName];
          for (const k of Object.keys(studentProfiles)) {
            if (k.trim().toLowerCase() === cleanName.toLowerCase()) {
              delete studentProfiles[k];
            }
          }

          // 4. Clean from capstone_users in localStorage
          try {
            const rawUsers = localStorage.getItem('capstone_users');
            if (rawUsers) {
              const usersArr = JSON.parse(rawUsers);
              if (Array.isArray(usersArr)) {
                const cName = cleanName.toLowerCase();
                const uName = username.toLowerCase();
                const filtered = usersArr.filter(u => {
                  const fName = (u.fullName || u.full_name || '').toLowerCase().trim();
                  const fUser = (u.username || '').toLowerCase().trim();
                  return fName !== cName && fUser !== uName && fUser !== cName.replace(/[^a-z0-9]/g, '.');
                });
                localStorage.setItem('capstone_users', JSON.stringify(filtered));
              }
            }
          } catch (e) {}

          // 5. Update teacher synced students localStorage cache
          try {
            const rawCache = localStorage.getItem(`capstone_teacher_synced_students_${teacherUser}`);
            if (rawCache) {
              const cached = JSON.parse(rawCache);
              for (const k of Object.keys(cached)) {
                if (k.trim().toLowerCase() === cleanName.toLowerCase()) {
                  delete cached[k];
                }
              }
              localStorage.setItem(`capstone_teacher_synced_students_${teacherUser}`, JSON.stringify(cached));
            } else {
              localStorage.setItem(`capstone_teacher_synced_students_${teacherUser}`, JSON.stringify(studentProfiles));
            }
          } catch (e) {}

          // 6. Also remove from any local teacher roster cache
          try {
            const rawRoster = localStorage.getItem(`capstone_teacher_roster_${teacherUser}`);
            if (rawRoster) {
              const rosterArr = JSON.parse(rawRoster);
              if (Array.isArray(rosterArr)) {
                const filtered = rosterArr.filter(r => (r.fullName || r.full_name || r.name || '').toLowerCase().trim() !== cleanName.toLowerCase());
                localStorage.setItem(`capstone_teacher_roster_${teacherUser}`, JSON.stringify(filtered));
              }
            }
          } catch (e) {}

          closeModal();
          showToast(`Student "${cleanName}" and account successfully deleted.`, 'success');

          // 7. Force sync from database and trigger workspace re-render
          try {
            await syncTeacherDataFromDatabase(currentTeacher, true);
          } catch (e) {}
          window.dispatchEvent(new CustomEvent('teacher-data-updated'));
          if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        } catch (err) {
          closeModal();
          showToast(`Error deleting student: ${err.message || 'Server error'}`, 'error');
        }
      });
    }
  }, 100);
};

// -------------------------------------------------------------
// Teacher Roster Multi-Select & Bulk Deletion Functions
// -------------------------------------------------------------

window.toggleSelectAllTeacherStudents = function(masterCb) {
  const isChecked = !!(masterCb && masterCb.checked);
  const checkboxes = document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb');
  checkboxes.forEach(cb => {
    const row = cb.closest('tr');
    if (!row || row.style.display !== 'none') {
      cb.checked = isChecked;
    }
  });
  window.handleTeacherStudentCbChange();
};

window.handleTeacherStudentCbChange = function() {
  const checkboxes = Array.from(document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb'));
  const selected = checkboxes.filter(cb => cb.checked);
  const bar = document.getElementById('teacherBulkActionBar');
  const countEl = document.getElementById('teacherSelectedCount');
  const btnCountEl = document.getElementById('teacherSelectedBtnCount');
  const masterCb = document.getElementById('selectAllTeacherStudents');

  if (masterCb) {
    masterCb.checked = checkboxes.length > 0 && selected.length === checkboxes.length;
    masterCb.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
  }

  if (bar) {
    if (selected.length > 0) {
      bar.style.display = 'flex';
      if (countEl) countEl.textContent = String(selected.length);
      if (btnCountEl) btnCountEl.textContent = String(selected.length);
    } else {
      bar.style.display = 'none';
    }
  }
};

window.clearTeacherStudentSelection = function() {
  const checkboxes = document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb');
  checkboxes.forEach(cb => { cb.checked = false; });
  const masterCb = document.getElementById('selectAllTeacherStudents');
  if (masterCb) {
    masterCb.checked = false;
    masterCb.indeterminate = false;
  }
  const bar = document.getElementById('teacherBulkActionBar');
  if (bar) bar.style.display = 'none';
};

window.confirmDeleteSelectedStudents = openTeacherBulkDeleteStudentsModal;

// -------------------------------------------------------------
// View All Students Directory Modal
// -------------------------------------------------------------

window.showViewAllStudentsModal = function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', displayName: 'Mrs. Maria dela Cruz' };
  const allNames = getTeacherAdvisoryStudentNames(currentTeacher);

  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {
    liveUsers = [];
  }

  const submittedFiles = getTeacherFiles(currentTeacher) || [];
  const studentList = allNames.map(name => {
    const data = studentProfiles[name] || {};
    const matchedUser = liveUsers.find(u =>
      (u.fullName || u.full_name || '').toLowerCase() === name.toLowerCase() ||
      (u.username || '').toLowerCase() === name.toLowerCase().replace(/\s+/g, '.')
    );
    const comp = calcStudentDocsCompliance(name, submittedFiles, matchedUser, data.profile);
    const approvedDocs = comp.approvedDocs;
    const hours = data.hours || 0;
    const hasAccount = Boolean(matchedUser || (data.portalAccount && data.portalAccount.active) || data.profile?.userId);
    const accountStatus = matchedUser ? (matchedUser.status ? (matchedUser.status.charAt(0).toUpperCase() + matchedUser.status.slice(1)) : 'Active') : (hasAccount ? 'Active' : 'No Account');

    return {
      name,
      username: matchedUser?.username || data.portalAccount?.username || data.profile?.username || '',
      userId: matchedUser?.id || data.profile?.userId || '',
      profileId: data.profile?.id || data.id || '',
      email: matchedUser?.email || data.profile?.email || '',
      lrn: matchedUser?.lrn || data.profile?.lrn || 'N/A',
      track: matchedUser?.track || data.profile?.track || 'N/A',
      section: matchedUser?.section || data.profile?.section || 'N/A',
      company: matchedUser?.companyAssignment || matchedUser?.company || data.profile?.company || 'Not Assigned',
      hours,
      documentCompliance: `${approvedDocs}/8`,
      hasAccount,
      accountStatus
    };
  });

  const totalCount = studentList.length;
  const activeCount = studentList.filter(s => s.hasAccount).length;
  const noAccountCount = totalCount - activeCount;

  openModal(`All Assigned Students (${totalCount})`, `
    <div style="padding: 4px 2px; max-width: 920px;">
      <!-- Summary Chips & Fast Search -->
      <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px;">
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <span style="background:#eff6ff; color:#1d4ed8; font-weight:700; font-size:13.5px; padding:5px 12px; border-radius:20px; border:1px solid #bfdbfe;">
            Total: ${totalCount} Students
          </span>
          <span style="background:#ecfdf5; color:#15803d; font-weight:700; font-size:13.5px; padding:5px 12px; border-radius:20px; border:1px solid #a7f3d0;">
            Active Accounts: ${activeCount}
          </span>
          <span style="background:#fef2f2; color:#b91c1c; font-weight:700; font-size:13.5px; padding:5px 12px; border-radius:20px; border:1px solid #fecaca;">
            No Account: ${noAccountCount}
          </span>
        </div>

        <div style="position: relative; width: 280px;">
          <i class="fa-solid fa-magnifying-glass" style="position: absolute; left: 12px; top: 11px; color: #94a3b8; font-size: 14.5px;"></i>
          <input type="text" id="modalStudentSearchInput" placeholder="Filter by name, LRN, track, company..." oninput="window.filterModalStudentsList()" style="width: 100%; padding: 7px 12px 7px 32px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 14.5px;" />
        </div>
      </div>

      <!-- Action Bar inside Modal -->
      <div style="display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 12px;">
        <label style="display: flex; align-items: center; gap: 8px; font-size: 14.5px; font-weight: 600; color: #334155; cursor: pointer; user-select: none;">
          <input type="checkbox" id="modalSelectAllStudents" onchange="window.toggleModalSelectAllStudents(this)" style="cursor: pointer; width: 16px; height: 16px;" />
          <span>Select All (<span id="modalSelectedCounter">0</span> selected)</span>
        </label>

        <button type="button" class="btn btn-danger btn-small" id="btnModalDeleteSelected" onclick="window.handleModalBulkDeleteClick()" disabled style="background:#dc2626; color:#fff; border-color:#dc2626; opacity:0.5; cursor:not-allowed; display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-trash-can"></i> Delete Selected (<span id="btnModalDeleteCount">0</span>)
        </button>
      </div>

      <!-- Scrollable Students Table inside Modal -->
      <div style="max-height: 440px; overflow-y: auto; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
        <table class="teacher-table" style="width: 100%; border-collapse: collapse; font-size: 14.5px;">
          <thead style="position: sticky; top: 0; z-index: 2; background: #f1f5f9;">
            <tr>
              <th style="width: 40px; text-align: center;"></th>
              <th>Student</th>
              <th>Track & Section</th>
              <th>Company</th>
              <th>Hours</th>
              <th>Docs</th>
              <th>Account</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody id="modalStudentTableBody">
            ${studentList.map(s => `
              <tr class="modal-student-row" data-name="${sanitizeHTML(s.name)}" data-lrn="${sanitizeHTML(s.lrn)}">
                <td style="text-align: center;">
                  <input type="checkbox" class="modal-student-cb" data-student-name="${sanitizeHTML(s.name)}" data-lrn="${sanitizeHTML(s.lrn)}" data-username="${sanitizeHTML(s.username || '')}" data-user-id="${sanitizeHTML(String(s.userId || ''))}" data-profile-id="${sanitizeHTML(String(s.profileId || ''))}" onchange="window.updateModalStudentSelection()" style="cursor: pointer; width: 15px; height: 15px;" />
                </td>
                <td>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: #e0e7ff; color: #3730a3; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px;">
                      ${s.name.charAt(0)}
                    </div>
                    <div>
                      <strong style="color: #0f172a; display: block;">${sanitizeHTML(s.name)}</strong>
                      <div style="font-size: 13px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #2563eb;">${sanitizeHTML(s.lrn || '—')}</span></div>
                    </div>
                  </div>
                </td>
                <td>${sanitizeHTML(s.track)} - ${sanitizeHTML(s.section)}</td>
                <td style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${sanitizeHTML(s.company)}</td>
                <td><strong>${s.hours}h</strong></td>
                <td><span class="teacher-badge ${s.documentCompliance === '9/9' ? 'success' : 'warning'}">${sanitizeHTML(s.documentCompliance)}</span></td>
                <td><span class="teacher-badge ${s.accountStatus === 'Active' ? 'success' : 'danger'}">${sanitizeHTML(s.accountStatus)}</span></td>
                <td style="text-align: right;">
                  <div style="display: inline-flex; gap: 6px; align-items: center;">
                    ${!s.hasAccount ? `
                      <button type="button" class="btn btn-primary btn-small" onclick="closeModal(); window.createStudentAccount('${sanitizeHTML(s.name)}')" title="Create Portal Account" style="font-size:13px; padding:3px 8px; background:#10b981; border-color:#10b981; color:#fff; display:inline-flex; align-items:center; gap:4px; font-weight:700;">
                        <i class="fa-solid fa-user-plus"></i> + Account
                      </button>
                    ` : ''}
                    <button type="button" class="btn btn-secondary btn-small" onclick="closeModal(); window.openTeacherStudentDossier('${sanitizeHTML(s.name)}')" title="View Details" style="display:inline-flex; align-items:center; gap:4px;">
                      <i class="fa-solid fa-eye"></i> View
                    </button>
                    <button type="button" class="btn btn-danger btn-small" onclick="closeModal(); window.confirmDeleteStudentAccount('${sanitizeHTML(s.name)}')" title="Delete Student" style="background:#dc2626; color:#ffffff; border-color:#dc2626;">
                      <i class="fa-solid fa-trash-can"></i>
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 10px; border-top: 1px solid #f1f5f9;">
        <span style="font-size: 13.5px; color: #64748b;">Check students on the left to multi-delete accounts, or click the red trash icon to delete 1 by 1.</span>
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.filterModalStudentsList = function() {
  const query = (document.getElementById('modalStudentSearchInput')?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll('#modalStudentTableBody tr.modal-student-row');
  rows.forEach(r => {
    const text = r.textContent.toLowerCase();
    r.style.display = text.includes(query) ? '' : 'none';
  });
};

window.toggleModalSelectAllStudents = function(masterCb) {
  const isChecked = !!(masterCb && masterCb.checked);
  const checkboxes = document.querySelectorAll('#modalStudentTableBody .modal-student-cb');
  checkboxes.forEach(cb => {
    const row = cb.closest('tr');
    if (!row || row.style.display !== 'none') {
      cb.checked = isChecked;
    }
  });
  window.updateModalStudentSelection();
};

window.updateModalStudentSelection = function() {
  const checkboxes = Array.from(document.querySelectorAll('#modalStudentTableBody .modal-student-cb'));
  const selected = checkboxes.filter(cb => cb.checked);
  const btn = document.getElementById('btnModalDeleteSelected');
  const countEl = document.getElementById('modalSelectedCounter');
  const btnCountEl = document.getElementById('btnModalDeleteCount');
  const masterCb = document.getElementById('modalSelectAllStudents');

  if (masterCb) {
    masterCb.checked = checkboxes.length > 0 && selected.length === checkboxes.length;
    masterCb.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
  }

  if (countEl) countEl.textContent = String(selected.length);
  if (btnCountEl) btnCountEl.textContent = String(selected.length);

  if (btn) {
    if (selected.length > 0) {
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
    } else {
      btn.disabled = true;
      btn.style.opacity = '0.5';
      btn.style.cursor = 'not-allowed';
    }
  }
};

window.handleModalBulkDeleteClick = function() {
  const list = collectCheckedStudents('#modalStudentTableBody .modal-student-cb:checked');

  if (list.length === 0) {
    showToast('Please select at least one student to delete.', 'warning');
    return;
  }

  closeModal();
  setTimeout(() => {
    window.confirmDeleteSelectedStudents(list);
  }, 150);
};

window.viewTeacherDocument = function(studentName, docIndex) {
  const data = studentProfiles[studentName];
  const doc = data?.documents?.[docIndex] || { name: 'Immersion Compliance Document', submitted: '2026-08-14', status: 'approved', remarks: 'Verified' };

  openModal(`View Document - ${doc.name}`, `
    <div class="space-y-4" style="padding:8px;">
      <div style="background:#f8fafc; padding:12px; border-radius:8px;">
        <h4 style="margin:0;">${sanitizeHTML(doc.name)}</h4>
        <p style="margin:4px 0 0 0; font-size:14.5px; color:#64748b;">Learner: <strong>${studentName}</strong> &bull; Submitted: ${doc.submitted || '2026-08-14'}</p>
        <p style="margin:4px 0 0 0; font-size:14.5px; color:#64748b;">Status: <span class="teacher-badge ${doc.status === 'approved' ? 'success' : 'warning'}">${doc.status}</span></p>
      </div>
      <div style="border:2px dashed #cbd5e1; border-radius:8px; padding:32px; text-align:center; background:#f8fafc;">
        <i class="fa-solid fa-file-pdf" style="font-size:42px; color:#ef4444; margin-bottom:8px;"></i>
        <p style="margin:0; font-weight:600;">${doc.name}.pdf</p>
        <p style="margin:4px 0 12px 0; font-size:13.5px; color:#94a3b8;">Document verification & archive view</p>
        <button class="btn btn-secondary btn-small" onclick="showToast('Downloading document copy...', 'info')"><i class="fa-solid fa-download"></i> Download Copy</button>
      </div>
    </div>
  `);
};

window.approveTeacherDocument = function(studentName, docIndex) {
  const existingDoc = studentProfiles[studentName]?.documents?.[docIndex];
  if (existingDoc && isWorkspaceDocRejected(existingDoc.status)) {
    showToast('Cannot approve a denied document. The student must re-upload a revised version first.', 'error');
    return;
  }
  confirmAction({
    title: 'Approve Document',
    message: `Approve this compliance document for ${studentName}?`,
    confirmLabel: 'Approve',
    onConfirm: () => {
      const data = studentProfiles[studentName];
      if (data && data.documents && data.documents[docIndex]) {
        data.documents[docIndex].status = 'approved';
        data.documents[docIndex].remarks = 'Approved by teacher';
      }
      showToast(`Document approved and recorded for ${studentName}.`, 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.rejectTeacherDocument = function(studentName, docIndex) {
  openModal('Request Document Revision', `
    <form id="revisionForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Revision Feedback Remarks</label>
        <textarea id="revisionRemarks" rows="4" class="form-input" placeholder="Explain what revisions the student needs to make..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('revisionForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('revisionRemarks')?.value?.trim() || '';
        const data = studentProfiles[studentName];
        if (data && data.documents && data.documents[docIndex]) {
          data.documents[docIndex].status = 'returned';
          data.documents[docIndex].remarks = remarks;
        }
        showToast(`Revision requested for ${studentName}.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.verifyTeacherAttendance = function(recordId) {
  confirmAction({
    title: 'Verify Attendance',
    message: 'Approve and verify this shift attendance log?',
    confirmLabel: 'Verify',
    onConfirm: () => {
      const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
      const records = getAttendanceRecords(activeUser);
      const record = records.find(r => String(r.id) === String(recordId));
      if (record) {
        record.verified = true;
        record.teacherStatus = 'verified';
        record.status = record.status === 'Absent' ? 'Absent' : 'Approved';
        saveAttendanceRecord(record, activeUser);

        if (record.username) {
          try {
            const studentKey = `student_${record.username}_attendance`;
            const studentLogs = JSON.parse(localStorage.getItem(studentKey) || '[]');
            const sIdx = studentLogs.findIndex(s => String(s.id) === String(recordId) || s.date === record.date);
            if (sIdx >= 0) {
              studentLogs[sIdx].verified = true;
              studentLogs[sIdx].teacherStatus = 'verified';
              studentLogs[sIdx].status = 'Approved';
              localStorage.setItem(studentKey, JSON.stringify(studentLogs));
            }

            const currentKey = `student_${record.username}_currentAttendance`;
            const curRaw = localStorage.getItem(currentKey);
            if (curRaw) {
              const cur = JSON.parse(curRaw);
              if (cur && (String(cur.id) === String(recordId) || cur.date === record.date)) {
                cur.verified = true;
                cur.teacherStatus = 'verified';
                localStorage.setItem(currentKey, JSON.stringify(cur));
              }
            }
          } catch (e) {}
        }

        const numericId = parseInt(recordId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch(getApiEndpoint('api/dtr.php'), {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: numericId,
              teacherStatus: 'verified',
              status: 'approved',
              actorUsername: activeUser.username || '',
              actorRole: activeUser.role || 'teacher',
              actorId: activeUser.id || 0
            })
          }).catch(() => {});
        }

        showToast(`Attendance for ${record.studentName || 'Student'} verified successfully.`, 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      }
    }
  });
};

window.flagTeacherAttendance = function(recordId) {
  openModal('Flag Attendance Record', `
    <form id="flagAttendanceForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Reason for Flagging Shift</label>
        <textarea id="flagReason" rows="3" class="form-input" placeholder="e.g. Unverified overtime, irregular GPS location, discrepancy in time in..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#ef4444; border-color:#ef4444;">Flag Record</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('flagAttendanceForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const reason = document.getElementById('flagReason')?.value?.trim() || '';
        const records = getAttendanceRecords();
        const record = records.find(r => String(r.id) === String(recordId));
        if (record) {
          record.teacherStatus = 'flagged';
          record.status = 'Flagged';
          record.remarks = reason;
          saveAttendanceRecord(record);

          // Dispatch flagged notification event for student and other accounts
          addFlaggedAttendanceNotification({
            recordId: record.id,
            studentName: record.studentName || record.student || '',
            username: record.username || '',
            flaggedBy: currentUser?.username || 'teacher',
            date: record.date || record.shiftDate || new Date().toLocaleDateString(),
            reason: reason,
            timeIn: record.timeIn,
            timeOut: record.timeOut,
            hours: record.hours
          });

          const numericId = parseInt(recordId, 10);
          if (!isNaN(numericId) && numericId > 0) {
            fetch('api/dtr.php', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: numericId, teacherStatus: 'flagged', remarks: reason })
            }).catch(() => {});
          }

          if (typeof window !== 'undefined' && typeof window.syncNotificationBell === 'function') {
            window.syncNotificationBell();
          }

          showToast(`Shift log flagged and student notified.`, 'warning');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        }
      });
    }
  }, 100);
};

window.showRecordAbsence = function() {
  const students = Object.keys(studentProfiles);
  openModal('Record Student Absence', `
    <form id="absenceForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Select Student Intern</label>
        <select id="absenceStudent" class="form-input">
          ${students.map(s => `<option value="${s}">${s}</option>`).join('')}
        </select>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Absence Date</label>
        <input type="date" id="absenceDate" class="form-input" value="${new Date().toISOString().split('T')[0]}" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Reason for Absence</label>
        <input type="text" id="absenceReason" class="form-input" placeholder="e.g. Medical Appointment, Family Emergency" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Assigned Make-Up Duty Location</label>
        <select id="absenceLocation" class="form-input">
          <option value="Host Company Site">Host Company Site</option>
          <option value="School Laboratory">School Laboratory</option>
          <option value="Municipal Office">Municipal Office</option>
        </select>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Record Absence</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('absenceForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const studentName = document.getElementById('absenceStudent')?.value;
        const date = document.getElementById('absenceDate')?.value;
        const reason = document.getElementById('absenceReason')?.value?.trim();
        const location = document.getElementById('absenceLocation')?.value;

        if (!studentName || !date || !reason) {
          showToast('Please fill in all fields.', 'warning');
          return;
        }

        saveAttendanceRecord({
          studentName,
          date,
          reason,
          makeUpLocation: location,
          status: 'Absent',
          verified: false
        });

        showToast(`Absence recorded for ${studentName}.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.verifyMakeUp = function(recordId) {
  const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
  const records = getAttendanceRecords(activeUser);
  const record = records.find(r => String(r.id) === String(recordId)) || {};
  const rawTIn = String(record.timeIn || record.time_in || '').trim();
  const hasRealTimeIn = Boolean(rawTIn && rawTIn !== '00:00:00' && rawTIn !== '00:00' && rawTIn !== '--' && rawTIn !== '—' && rawTIn.toLowerCase() !== 'null');
  const recStatusLower = String(record.status || '').trim().toLowerCase();
  const isAbsenceReview = ['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(recStatusLower) || !hasRealTimeIn;
  const isLateArrival = hasRealTimeIn && !isAbsenceReview && (recStatusLower === 'late' || Boolean(record.lateReason));
  const isEarlyLeave = hasRealTimeIn && !isAbsenceReview && Boolean(record.earlyLeave || record.early_leave || record.earlyLeaveReason || /\bEarly Leave\b/i.test(String(record.remarks || '')));
  const isClockedInReview = hasRealTimeIn && !isAbsenceReview;
  const studentName = record.studentName || record.student_name || 'Student';
  const earlyReasonText = (record.earlyLeaveReason || record.early_leave_reason || (String(record.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i)?.[1] || '')).trim();
  const lateReasonText = (record.lateReason || (!isEarlyLeave ? (record.reason || '') : '')).trim();
  const reasonText = isEarlyLeave && isLateArrival
    ? `Late: ${lateReasonText || 'Late arrival'} | Early Leave: ${earlyReasonText || 'Left before shift end'}`
    : isEarlyLeave
      ? (earlyReasonText || 'Early leave submitted')
      : (lateReasonText || record.reason || record.remarks || (isClockedInReview ? 'Late arrival' : 'Medical / Personal Absence'));
  const makeUpLoc = record.makeUpLocation || 'School Campus';
  const modalTitle = isEarlyLeave && isLateArrival
    ? `Verify Late & Early Leave: ${sanitizeHTML(studentName)}`
    : isEarlyLeave
      ? `Verify Early Leave: ${sanitizeHTML(studentName)}`
      : isClockedInReview
        ? `Verify Late Arrival: ${sanitizeHTML(studentName)}`
        : `Review Absence & Make-Up: ${sanitizeHTML(studentName)}`;
  const reasonLabel = isEarlyLeave && isLateArrival
    ? 'Late & Early Leave Reasons'
    : isEarlyLeave
      ? 'Early Leave Reason'
      : isClockedInReview
        ? 'Late Reason'
        : 'Absence Reason';
  const submitLabel = isEarlyLeave ? 'Verify Early Leave' : (isClockedInReview ? 'Verify as Present' : 'Save Absence Verification');
  const defaultRemarksPlaceholder = isEarlyLeave
    ? 'Early leave reviewed and verified by coordinator.'
    : (isClockedInReview ? 'Late arrival reviewed and verified by teacher.' : 'Absence reviewed and verified by teacher coordinator.');

  openModal(modalTitle, `
    <form id="verifyMakeUpForm" class="teacher-form space-y-4" style="padding:8px; width:100%; max-width:560px; box-sizing:border-box;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 14px; border-radius:8px; font-size:14.5px; line-height:1.5;">
        <p style="margin:0 0 4px 0;"><strong>Student:</strong> ${sanitizeHTML(studentName)}</p>
        ${isEarlyLeave ? `<p style="margin:0 0 4px 0;"><strong>Time Out:</strong> ${sanitizeHTML(record.timeOut ? formatAttendanceTime(record.timeOut) : '—')} &bull; <strong>Rendered:</strong> ${sanitizeHTML(String(record.hoursRendered || record.hours || 0))}h</p>` : ''}
        <p style="margin:0 0 4px 0;"><strong>${reasonLabel}:</strong> <em>${sanitizeHTML(reasonText)}</em></p>
        ${isEarlyLeave
          ? `<p style="margin:0;"><strong>Result:</strong> Verifying confirms this early leave log and credits the ${sanitizeHTML(String(record.hoursRendered || record.hours || 0))}h rendered.</p>`
          : isClockedInReview
            ? `<p style="margin:0;"><strong>Result:</strong> The student clocked in, so this shift will be counted as <strong>Present</strong> once verified.</p>`
            : `<p style="margin:0;"><strong>Make-Up Duty Location:</strong> ${sanitizeHTML(makeUpLoc)}</p>`}
      </div>
      ${!isClockedInReview ? `
        <div style="display:flex; flex-direction:column; gap:8px;">
          <label style="display:block; font-weight:600; font-size:14px; color:#0f172a;">Absence Verification Action</label>
          <label style="display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border:1.5px solid #cbd5e1; border-radius:8px; cursor:pointer; background:#ffffff;">
            <input type="radio" name="absenceVerifyMode" value="makeup" checked style="margin-top:3px;" />
            <span style="font-size:13.5px; line-height:1.4; color:#1e293b;">
              <strong>Assign for Make-Up (0h credited)</strong><br />
              <span style="color:#64748b;">Student stays on the missed day's activity on their next present day; the following day remains locked until after.</span>
            </span>
          </label>
          <label style="display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border:1.5px solid #cbd5e1; border-radius:8px; cursor:pointer; background:#ffffff;">
            <input type="radio" name="absenceVerifyMode" value="credited" style="margin-top:3px;" />
            <span style="font-size:13.5px; line-height:1.4; color:#1e293b;">
              <strong>Excuse &amp; Credit Hours (8h default)</strong><br />
              <span style="color:#64748b;">Credits the absent day so the student can proceed to the next immersion day immediately on return.</span>
            </span>
          </label>
        </div>
        <div id="makeUpHoursWrap" style="display:none;">
          <label style="display:block; font-weight:600; font-size:14.5px; margin-bottom:6px; color:#0f172a;">Credited Hours</label>
          <input type="number" id="makeUpHours" class="form-input" value="${sanitizeHTML(String(Number(record.hoursRendered ?? record.hours ?? 8) || 8))}" min="0.5" max="80" step="0.5" style="width:100%; box-sizing:border-box; font-size:14.5px; padding:8px 12px; border-radius:8px; border:1px solid #cbd5e1;" />
        </div>
      ` : ''}
      <div>
        <label style="display:block; font-weight:600; font-size:14.5px; margin-bottom:6px; color:#0f172a;">Teacher Verification Remarks</label>
        <textarea id="makeUpRemarks" rows="3" class="form-input" style="width:100%; box-sizing:border-box; font-size:14.5px; padding:10px 12px; border-radius:8px; border:1px solid #cbd5e1;" placeholder="Optional remarks">${defaultRemarksPlaceholder}</textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px; padding-top:12px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-circle-check"></i> ${submitLabel}
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('verifyMakeUpForm');
    if (form) {
      const modeRadios = form.querySelectorAll('input[name="absenceVerifyMode"]');
      const hoursWrap = document.getElementById('makeUpHoursWrap');
      modeRadios.forEach((radio) => {
        radio.addEventListener('change', () => {
          const mode = form.querySelector('input[name="absenceVerifyMode"]:checked')?.value || 'makeup';
          if (hoursWrap) hoursWrap.style.display = mode === 'credited' ? 'block' : 'none';
        });
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const remarks = document.getElementById('makeUpRemarks')?.value?.trim() || 'Verified by coordinator';
        const absenceMode = !isClockedInReview
          ? (form.querySelector('input[name="absenceVerifyMode"]:checked')?.value || 'makeup')
          : null;
        const isCreditedAbsence = absenceMode === 'credited';
        const creditedHours = !isClockedInReview
          ? (isCreditedAbsence ? Math.max(0.5, Math.min(80, parseFloat(document.getElementById('makeUpHours')?.value) || 8)) : 0)
          : Number(record.hoursRendered ?? record.hours ?? 0);
        const resolvedStatus = isClockedInReview
          ? 'approved'
          : (isCreditedAbsence ? 'Excused' : 'Make-up Duty');

        // Save to the server FIRST so the next sync cannot revert the record to "pending".
        const numericId = parseInt(recordId, 10);
        let serverSaved = true;
        let serverError = '';
        if (!isNaN(numericId) && numericId > 0) {
          try {
            const patchPayload = {
              id: numericId,
              teacherStatus: 'verified',
              status: resolvedStatus,
              remarks: remarks,
              actorUsername: activeUser.username || '',
              actorRole: activeUser.role || 'teacher',
              actorId: activeUser.id || 0
            };
            if (!isClockedInReview) {
              patchPayload.hoursRendered = creditedHours;
            }
            const resp = await fetch(getApiEndpoint('api/dtr.php'), {
              method: 'PATCH',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patchPayload)
            });
            const json = await resp.json().catch(() => null);
            if (!resp.ok || !json || json.success === false) {
              serverSaved = false;
              serverError = (json && (json.message || json.error)) || `HTTP ${resp.status}`;
            }
          } catch (err) {
            serverSaved = false;
            serverError = err && err.message ? err.message : 'Network error';
          }
        }

        if (!serverSaved) {
          showToast(`Could not save verification to the server (${serverError}). Nothing was changed — please try again.`, 'error');
          return;
        }

        if (record && record.id) {
          record.verified = true;
          record.teacherStatus = 'verified';
          record.status = isClockedInReview ? 'Approved' : resolvedStatus;
          if (!isClockedInReview) {
            record.timeIn = null;
            record.timeOut = null;
            record.hoursRendered = creditedHours;
            record.hours = creditedHours;
          }
          record.remarks = remarks;
          if (!isClockedInReview) {
            record.hoursRendered = creditedHours;
            record.hours = creditedHours;
          }
          if (isEarlyLeave && earlyReasonText) record.earlyLeaveReason = earlyReasonText;
          saveAttendanceRecord(record, activeUser);
        }

        showToast(
          isEarlyLeave
            ? `${studentName}'s early leave verified and hours credited.`
            : (isClockedInReview ? `${studentName}'s late arrival verified — counted as Present.` : `Make-up hours (${creditedHours}h) for ${studentName} verified and credited.`),
          'success'
        );
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.openExcuseAbsenceModal = function(studentName) {
  const activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
  const allStudentNames = getTeacherAdvisoryStudentNames(activeTeacher);
  const safeName = studentName || allStudentNames[0] || 'Student';
  const today = new Date().toISOString().split('T')[0];

  openModal(`Excuse Absence / Assign Make-Up Duty`, `
    <form id="excuseAbsenceForm" class="teacher-form space-y-4" style="padding:8px; max-width:540px;">
      <div>
        <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Student Learner</label>
        <select id="excuseStudentSelect" class="form-input" style="width:100%; height:38px; font-size:14.5px;">
          ${allStudentNames.map(name => `<option value="${sanitizeHTML(name)}" ${name === safeName ? 'selected' : ''}>${sanitizeHTML(name)}</option>`).join('')}
        </select>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Date of Absence</label>
          <input type="date" id="excuseDate" class="form-input" value="${today}" style="width:100%; height:38px; font-size:14.5px;" required />
        </div>
        <div>
          <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Action Type</label>
          <select id="excuseActionType" class="form-input" style="width:100%; height:38px; font-size:14.5px;">
            <option value="Excuse (Waive)">Excuse Absence (Valid Reason)</option>
            <option value="Make-up Duty">Assign Make-Up Duty</option>
          </select>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Reason / Justification</label>
        <select id="excuseReasonCategory" class="form-input" style="width:100%; height:38px; font-size:14.5px; margin-bottom:6px;" onchange="if(this.value!=='Other'){document.getElementById('excuseReasonText').value=this.value;}">
          <option value="Medical / Health reasons (Medical Certificate verified)">Medical / Health reasons</option>
          <option value="Family Emergency / Urgent Personal Matter">Family Emergency</option>
          <option value="Official School Representation / Activity">Official School Activity</option>
          <option value="Inclement Weather / Severe Transportation Disruption">Inclement Weather / Transportation</option>
          <option value="Other">Other Reason (Specify below)</option>
        </select>
        <input type="text" id="excuseReasonText" class="form-input" placeholder="Specific reason details or document note..." value="Medical / Health reasons (Medical Certificate verified)" style="width:100%; height:38px; font-size:14.5px;" required />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Duty Location / Mode</label>
          <input type="text" id="excuseLocation" class="form-input" value="Host Company Site" style="width:100%; height:38px; font-size:14.5px;" />
        </div>
        <div>
          <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Credited / Required Hours</label>
          <input type="number" id="excuseHours" class="form-input" value="8" min="0.5" max="80" step="0.5" style="width:100%; height:38px; font-size:14.5px;" />
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:4px;">Coordinator Verification Remarks</label>
        <textarea id="excuseRemarks" rows="2" class="form-input" style="width:100%; font-size:14.5px;" placeholder="Remarks recorded in official student DTR...">Absence excused and verified under DepEd Work Immersion guidelines.</textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-check"></i> Record &amp; Apply to DTR
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('excuseAbsenceForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const selectedStudent = document.getElementById('excuseStudentSelect')?.value || safeName;
        const date = document.getElementById('excuseDate')?.value || today;
        const actionType = document.getElementById('excuseActionType')?.value || 'Excuse (Waive)';
        const reason = document.getElementById('excuseReasonText')?.value?.trim() || 'Excused';
        const location = document.getElementById('excuseLocation')?.value?.trim() || 'Host Company Site';
        const rawHours = parseFloat(document.getElementById('excuseHours')?.value);
        const hours = Number.isFinite(rawHours) ? Math.max(0.5, Math.min(80, Math.round(rawHours * 100) / 100)) : 8;
        const remarks = document.getElementById('excuseRemarks')?.value?.trim() || 'Excused by coordinator';

        const isWaive = actionType === 'Excuse (Waive)';
        const statusValue = isWaive ? 'Excused' : 'Make-up Duty';
        const stuData = studentProfiles[selectedStudent] || {};
        const stuProf = stuData.profile || {};
        const stuUsername = stuData.portalAccount?.username || stuProf.portalUsername || stuProf.username || stuProf.email || '';

        let savedServerRec = null;
        try {
          const resp = await fetch(getApiEndpoint('api/dtr.php'), {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'record_excuse_makeup',
              studentId: stuProf.id || 0,
              username: stuUsername,
              studentName: selectedStudent,
              companyName: stuProf.company || '',
              shiftDate: date,
              status: statusValue,
              reason: reason,
              makeUpLocation: location,
              hoursRendered: hours,
              remarks: remarks,
              actorUsername: activeTeacher.username || '',
              actorRole: activeTeacher.role || 'teacher',
              actorId: activeTeacher.id || 0
            })
          });
          const json = await resp.json().catch(() => null);
          if (resp.ok && json?.success && json.data) {
            savedServerRec = json.data;
          }
        } catch (err) {}

        const newRecord = {
          id: savedServerRec?.id || ('excuse_' + Date.now()),
          studentId: savedServerRec?.studentId || stuProf.id || null,
          studentName: selectedStudent,
          username: savedServerRec?.username || stuUsername,
          companyName: stuProf.company || '',
          date: date,
          shiftDate: date,
          status: savedServerRec?.status || statusValue,
          reason: reason,
          absenceReason: reason,
          makeUpLocation: location,
          hoursRendered: hours,
          hours: hours,
          verified: true,
          teacherStatus: 'verified',
          remarks: remarks,
          method: 'Coordinator Verification'
        };

        saveAttendanceRecord(newRecord, activeTeacher);
        if (stuData.profile) {
          stuData.hours = getTeacherStudentRenderedHours(selectedStudent, getAttendanceRecords(activeTeacher), stuData);
          stuData.profile.hoursRendered = stuData.hours;
        }
        showToast(`${statusValue} (${hours}h) recorded and applied to ${selectedStudent}!`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.viewTeacherJournalDetails = function(studentName, journalIndex, journalId) {
  const journals = getTeacherJournals();
  const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex] || {};
  const statusBadge = j.status === 'approved' ? 'success' : j.status === 'returned' ? 'warning' : 'info';

  openModal(`Journal Details — ${sanitizeHTML(studentName)}`, `
    <div class="space-y-4" style="padding:8px; max-width:600px;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; background:#f8fafc; padding:12px; border-radius:8px; font-size:14.5px;">
        <div><span style="color:#64748b;">Student</span><br><strong>${sanitizeHTML(j.studentName || studentName)}</strong></div>
        <div><span style="color:#64748b;">Journal Date</span><br><strong>${sanitizeHTML(j.date || '—')}</strong></div>
        <div><span style="color:#64748b;">Company</span><br><strong>${sanitizeHTML(j.companyName || '—')}</strong></div>
        <div><span style="color:#64748b;">Status</span><br><span class="teacher-badge ${statusBadge}" style="font-size:13px;">${sanitizeHTML(j.status || 'pending')}</span></div>
      </div>

      <div style="font-size:14.5px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Tasks Completed</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.tasksCompleted || '—')}</p>
      </div>
      <div style="font-size:14.5px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Skills Applied</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.skillsApplied || '—')}</p>
      </div>
      <div style="font-size:14.5px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Reflection</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.reflection || '—')}</p>
      </div>
      <div style="font-size:14.5px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Supervisor Remarks</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.supervisorRemarks || '—')}</p>
      </div>
      <div style="font-size:14.5px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Teacher Remarks</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.teacherRemarks || 'Not yet reviewed')}</p>
      </div>

      <div style="display:flex; justify-content:flex-end; margin-top:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.approveTeacherJournal = function(studentName, journalIndex, journalId) {
  confirmAction({
    title: 'Approve Learning Journal',
    message: `Approve daily journal and validate attendance hours for ${studentName}?`,
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const journals = getTeacherJournals();
      const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
      if (j) {
        j.status = 'approved';
        j.teacherRemarks = 'Approved by teacher coordinator';
        saveTeacherJournal(j);
      }

      const numericId = parseInt(journalId, 10);
      if (!isNaN(numericId) && numericId > 0) {
        fetch('api/reports.php', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: numericId, status: 'approved', teacherRemarks: 'Approved by teacher coordinator' })
        }).catch(() => {});
      }

      showToast(`Daily Journal for ${studentName} approved!`, 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.verifyTeacherJournal = function(studentName, journalIndex, journalId) {
  openModal(`Teacher Remarks & Feedback: ${studentName}`, `
    <form id="journalFeedbackForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Teacher Verification Remarks</label>
        <textarea id="teacherJournalRemarks" rows="4" class="form-input" placeholder="Enter praise, competency feedback, or mentorship notes..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save & Approve Journal</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('journalFeedbackForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('teacherJournalRemarks')?.value?.trim() || '';
        const journals = getTeacherJournals();
        const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
        if (j) {
          j.status = 'approved';
          j.teacherRemarks = remarks;
          saveTeacherJournal(j);
        }

        const numericId = parseInt(journalId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/reports.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'approved', teacherRemarks: remarks })
          }).catch(() => {});
        }

        showToast(`Feedback recorded and journal approved for ${studentName}!`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.reviseTeacherJournal = function(studentName, journalIndex, journalId) {
  openModal('Request Journal Revision', `
    <form id="jRevForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Revision Feedback Instructions</label>
        <textarea id="jRevRemarks" rows="4" class="form-input" placeholder="Specify which parts of the reflection or tasks log need enhancement..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('jRevForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('jRevRemarks')?.value?.trim() || '';
        const journals = getTeacherJournals();
        const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
        if (j) {
          j.status = 'returned';
          j.teacherRemarks = remarks;
          saveTeacherJournal(j);
        }

        const numericId = parseInt(journalId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/reports.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'returned', teacherRemarks: remarks })
          }).catch(() => {});
        }

        showToast(`Revision request sent to ${studentName}.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.viewAccomplishmentReport = function(reportId) {
  const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
  const reports = [...displayed, ...getTeacherAccomplishments()];
  let report = reports.find(r => String(r.id) === String(reportId));
  if (!report && String(reportId || '').startsWith('journal-')) {
    const jId = String(reportId).replace(/^journal-/, '');
    const j = getTeacherJournals().find(x => String(x.id) === jId);
    if (j) {
      report = {
        id: reportId,
        journalId: j.id,
        fromJournal: true,
        studentName: j.studentName,
        lrn: '—',
        period: [j.dayNumber ? `Day ${j.dayNumber}` : '', j.date ? formatAttendanceDate(j.date) : ''].filter(Boolean).join(' — ') || 'Daily Report',
        tasks: j.tasksCompleted || j.reflection || '—',
        skillsApplied: j.skillsApplied || '',
        version: 'v1',
        status: j.status || 'pending',
        remarks: j.teacherRemarks || j.supervisorRemarks || ''
      };
    }
  }
  if (!report) report = reports[0];
  if (!report) {
    showToast('Accomplishment report record could not be found.', 'warning');
    return;
  }

  const statusRaw = String(report.status || 'pending').toLowerCase();
  const statusLabel = statusRaw === 'approved' ? 'Approved' : (statusRaw === 'returned' ? 'Needs Revision' : 'Pending Review');
  const badgeClass = statusRaw === 'approved' ? 'success' : (statusRaw === 'returned' ? 'danger' : 'warning');
  const safeId = sanitizeHTML(String(report.id));

  openModal(`Accomplishment Report — ${sanitizeHTML(report.studentName || 'Student')}`, `
    <div class="teacher-accomplishment-detail-modal">
      <div class="tad-hero">
        <div>
          <h4 class="tad-period-title">${sanitizeHTML(report.period || 'Milestone Accomplishment')}</h4>
          <div class="tad-meta-chips">
            <span class="tad-meta-chip"><i class="fa-solid fa-user-graduate" style="color:var(--c-info, #2563eb);"></i> <strong>${sanitizeHTML(report.studentName || '—')}</strong></span>
            <span class="tad-meta-chip"><i class="fa-solid fa-id-card" style="color:var(--c-text-muted, #64748b);"></i> LRN: <strong>${sanitizeHTML(report.lrn || '—')}</strong></span>
            ${report.version ? `<span class="tad-meta-chip"><i class="fa-solid fa-code-branch" style="color:var(--c-text-muted, #64748b);"></i> ${sanitizeHTML(report.version)}</span>` : ''}
          </div>
        </div>
        <span class="teacher-badge ${badgeClass}" style="font-size:12.5px; padding:4px 12px;">${statusLabel}</span>
      </div>

      <div class="tad-section">
        <p class="tad-section-label"><i class="fa-solid fa-list-check" style="color:var(--c-info, #2563eb);"></i> Summary of Tasks Accomplished</p>
        <p class="tad-section-box">${sanitizeHTML(report.tasks || '—')}</p>
      </div>

      ${report.skillsApplied ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-screwdriver-wrench" style="color:#10b981;"></i> Skills Applied</p>
          <p class="tad-section-box is-skills">${sanitizeHTML(report.skillsApplied)}</p>
        </div>
      ` : ''}

      ${report.reflection && report.reflection !== report.tasks ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-lightbulb" style="color:#8b5cf6;"></i> Reflection &amp; Insights</p>
          <p class="tad-section-box is-reflection">${sanitizeHTML(report.reflection)}</p>
        </div>
      ` : ''}

      <div class="tad-section">
        <p class="tad-section-label"><i class="fa-solid fa-comment-dots" style="color:#f59e0b;"></i> Coordinator Remarks</p>
        <p class="tad-section-box is-remarks">${sanitizeHTML(report.remarks || 'No remarks yet.')}</p>
      </div>

      <div class="tad-footer">
        <div class="tad-footer-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
          ${statusRaw !== 'approved' ? `
            <button type="button" class="btn btn-primary btn-small" onclick="closeModal(); window.approveAccomplishmentReport('${safeId}')"><i class="fa-solid fa-check"></i> Approve</button>
            <button type="button" class="btn btn-secondary btn-small" onclick="closeModal(); window.reviseAccomplishmentReport('${safeId}')"><i class="fa-solid fa-rotate-left"></i> Request Revision</button>
          ` : ''}
        </div>
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.approveAccomplishmentReport = function(reportId) {
  confirmAction({
    title: 'Approve Accomplishment Report',
    message: 'Approve and sign off on this periodic milestone accomplishment report?',
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
      const fromDisplayed = displayed.find(x => String(x.id) === String(reportId));
      if (fromDisplayed?.fromJournal && fromDisplayed.journalId) {
        const jList = getTeacherJournals();
        const j = jList.find(x => String(x.id) === String(fromDisplayed.journalId));
        if (j) {
          j.status = 'approved';
          j.teacherRemarks = 'Approved by work immersion teacher coordinator';
          saveTeacherJournal(j);
        }
        try {
          await fetch(`api/reports.php?id=${encodeURIComponent(fromDisplayed.journalId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: fromDisplayed.journalId, status: 'approved', teacherRemarks: 'Approved by work immersion teacher coordinator' })
          });
        } catch (e) {}
      } else {
        const reports = getTeacherAccomplishments();
        const r = reports.find(x => String(x.id) === String(reportId));
        if (r) {
          r.status = 'approved';
          r.remarks = 'Approved by work immersion teacher coordinator';
          saveTeacherAccomplishment(r);
        }
      }
      showToast('Accomplishment report approved successfully!', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.reviseAccomplishmentReport = function(reportId) {
  openModal('Request Accomplishment Revision', `
    <form id="accRevForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Revision Feedback</label>
        <textarea id="accRevRemarks" rows="4" class="form-input" placeholder="Explain what additional details or supervisor signatures are required..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('accRevForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const remarks = document.getElementById('accRevRemarks')?.value?.trim() || '';
        const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
        const fromDisplayed = displayed.find(x => String(x.id) === String(reportId));
        if (fromDisplayed?.fromJournal && fromDisplayed.journalId) {
          const jList = getTeacherJournals();
          const j = jList.find(x => String(x.id) === String(fromDisplayed.journalId));
          if (j) {
            j.status = 'returned';
            j.teacherRemarks = remarks;
            saveTeacherJournal(j);
          }
          try {
            await fetch(`api/reports.php?id=${encodeURIComponent(fromDisplayed.journalId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: fromDisplayed.journalId, status: 'returned', teacherRemarks: remarks })
            });
          } catch (err) {}
        } else {
          const reports = getTeacherAccomplishments();
          const r = reports.find(x => String(x.id) === String(reportId));
          if (r) {
            r.status = 'returned';
            r.remarks = remarks;
            saveTeacherAccomplishment(r);
          }
        }
        showToast('Accomplishment report marked for revision.', 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

const TEACHER_EVAL_CRITERIA_A = [
  { key: 'nature_of_business', label: 'Nature of the business', desc: 'Written narrative of industry profile' },
  { key: 'products_services', label: 'Description of the products / services', desc: 'Written narrative on activities and services performed by the industry with corresponding pictures' },
  { key: 'target_clientele', label: 'Target clientele', desc: "Pictures of the industry's clients/customers (please blur sensitive details)" },
  { key: 'organizational_structure', label: 'Organizational structure', desc: 'Industry organizational chart' },
  { key: 'company_rules', label: 'Company rules and regulations', desc: "Company handbook or list of rules and regulations (Do's and Don'ts)" }
];

const TEACHER_EVAL_CRITERIA_B = [
  { key: 'safety_quality', label: 'Safety and industry protocols', desc: 'Observing safety rules and quality standards in the workplace' },
  { key: 'dtr_compliance', label: 'Daily Time Record (DTR) & attendance compliance', desc: 'Punctuality, rendered duty hours and daily log verification' },
  { key: 'daily_journal', label: 'Daily Learning Journal & documentation', desc: 'Reflective learning journals, insights, and milestone accomplishment write-ups' },
  { key: 'hands_on_performance', label: 'Hands-on task performance & productivity', desc: 'Technical execution, problem-solving abilities, speed, and output quality' },
  { key: 'punctuality', label: 'Punctuality & work discipline', desc: 'Timeliness, reliability, and adherence to company shift schedule' },
  { key: 'grooming', label: 'Grooming & personal appearance', desc: 'Adherence to industry dress code, uniform, PPE, and personal hygiene' },
  { key: 'behavior', label: 'Work ethics & interpersonal relations', desc: 'Professional communication, teamwork, respectful attitude, and workplace decorum' }
];

const ALL_TEACHER_CRITERIA = [...TEACHER_EVAL_CRITERIA_A, ...TEACHER_EVAL_CRITERIA_B];

const SCORE_LABELS = {
  10: 'Excellent',
  9: 'Very Good',
  8: 'Good',
  7: 'Fair',
  6: 'Poor'
};

window.selectTeacherEvalScore = function(criterionKey, value) {
  const hiddenInput = document.getElementById('evalScore_' + criterionKey);
  if (hiddenInput) {
    hiddenInput.value = value;
  }
  const group = document.querySelector(`.eval-btn-group[data-criterion="${criterionKey}"]`);
  if (group) {
    group.querySelectorAll('.eval-score-btn').forEach(btn => {
      const btnVal = parseInt(btn.getAttribute('data-value'), 10);
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (btnVal === value) {
        btn.classList.add('active');
        btn.style.background = '#2563eb';
        btn.style.borderColor = '#3b82f6';
        btn.style.color = '#ffffff';
        btn.style.boxShadow = '0 0 0 2px rgba(59, 130, 246, 0.4)';
      } else {
        btn.classList.remove('active');
        btn.style.background = isDark ? '#1e2430' : '#ffffff';
        btn.style.borderColor = isDark ? '#334155' : '#cbd5e1';
        btn.style.color = isDark ? '#cbd5e1' : '#334155';
        btn.style.boxShadow = 'none';
      }
    });
  }
  if (window.updateTeacherEvalLiveCalculations) {
    window.updateTeacherEvalLiveCalculations();
  }
};

window.updateTeacherEvalLiveCalculations = function() {
  let rawSum = 0;
  ALL_TEACHER_CRITERIA.forEach(c => {
    const el = document.getElementById('evalScore_' + c.key);
    const val = el ? parseFloat(el.value || 0) : 0;
    rawSum += val;
  });

  const teacherPercentage = Math.round((rawSum / 120) * 100 * 100) / 100;
  const teacherWeighted = Math.round((rawSum / 120) * 40 * 100) / 100;

  const supScoreEl = document.getElementById('evalLiveSupScore');
  const supScoreVal = supScoreEl ? parseFloat(supScoreEl.value || 0) : 0;
  const supWeighted = supScoreVal > 0 ? Math.round((supScoreVal * 0.6) * 100) / 100 : 0;

  const finalGrade = (supScoreVal > 0 && teacherWeighted > 0) 
    ? Math.round((supWeighted + teacherWeighted) * 100) / 100 
    : (teacherWeighted > 0 ? teacherPercentage : null);

  const badgeEl = document.getElementById('teacherRunningGradeBadge');
  if (badgeEl) {
    badgeEl.textContent = `Teacher: ${teacherPercentage.toFixed(1)}% (${teacherWeighted.toFixed(2)} / 40.00 pts)`;
  }
  const summaryTeach = document.getElementById('evalSummaryTeach');
  if (summaryTeach) {
    summaryTeach.textContent = `${teacherPercentage.toFixed(2)}% (${teacherWeighted.toFixed(2)} pts)`;
  }
  const summaryFinal = document.getElementById('evalSummaryFinal');
  if (summaryFinal) {
    summaryFinal.textContent = finalGrade ? `${finalGrade.toFixed(2)}%` : 'Pending Supervisor Score';
  }
  const rawSumEl = document.getElementById('evalRawScoreTotal');
  if (rawSumEl) {
    rawSumEl.textContent = `${rawSum} / 120 pts`;
  }
};


export function filterMonitorHandledStudents(studentList = [], monitorAccounts = [], activeAdviser = {}) {
  const adviserUsername = String(activeAdviser?.username || '').toLowerCase().trim();
  const adviserId = Number(activeAdviser?.id || 0);
  const accountsList = Array.isArray(monitorAccounts) ? monitorAccounts : [];
  const hasMonitorDirectory = accountsList.length > 0;

  const monitorIds = new Set();
  const monitorUsernames = new Set();
  const monitorDisplayByKey = new Map();

  accountsList.forEach((acc) => {
    if (!acc) return;
    const roleVal = String(acc.role || '').toLowerCase().trim();
    const subRoleVal = String(acc.sub_role || acc.subRole || '').toLowerCase().trim();
    if (!['monitor', 'teacher_monitor', 'teacher monitor', 'teacher', 'adviser'].includes(roleVal) && subRoleVal !== 'monitor') return;
    const uid = Number(acc.id || 0);
    const uname = String(acc.username || '').toLowerCase().trim();
    const fullName = String(acc.full_name || acc.fullName || acc.displayName || uname || 'Teacher Monitor').trim();
    if (uid > 0) {
      monitorIds.add(uid);
      monitorDisplayByKey.set(`id:${uid}`, fullName);
    }
    if (uname) {
      monitorUsernames.add(uname);
      monitorDisplayByKey.set(`u:${uname}`, fullName);
    }
  });

  return (Array.isArray(studentList) ? studentList : []).filter((st) => {
    if (!st) return false;
    const mId = Number(st.monitorId || st.monitor_id || 0);
    const mUser = String(st.monitorUsername || st.monitor_username || '').toLowerCase().trim();
    if (mId <= 0 && !mUser) return false;
    if (adviserUsername && mUser && mUser === adviserUsername) return false;
    if (adviserId > 0 && mId > 0 && mId === adviserId) return false;
    if (hasMonitorDirectory) {
      return (mId > 0 && monitorIds.has(mId)) || (mUser !== '' && monitorUsernames.has(mUser));
    }
    return true;
  }).map((st) => {
    const mId = Number(st.monitorId || st.monitor_id || 0);
    const mUser = String(st.monitorUsername || st.monitor_username || '').toLowerCase().trim();
    const resolvedMonitorName = String(
      st.monitorName ||
      st.monitor_name ||
      (mUser && monitorDisplayByKey.get(`u:${mUser}`)) ||
      (mId > 0 && monitorDisplayByKey.get(`id:${mId}`)) ||
      mUser ||
      'Teacher Monitor'
    ).trim();
    return { ...st, resolvedMonitorName };
  });
}

window.openTeacherMonitoringAccomplishmentModal = async function() {
  const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
  const adviserUsername = String(activeUser.username || '').toLowerCase().trim();
  const adviserId = Number(activeUser.id || 0);
  const adviserRole = String(activeUser.role || 'teacher').toLowerCase().trim();
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  openModal('Teacher Monitor-Handled Students — Accomplishments', `
    <div style="padding:28px 16px; text-align:center; color:${isDark ? '#94a3b8' : '#64748b'};">
      <i class="fa-solid fa-circle-notch fa-spin" style="font-size:24px; color:#2563eb; margin-bottom:10px; display:block;"></i>
      <span style="font-size:15px; font-weight:600;">Loading Teacher Monitor-handled learners &amp; accomplishment reports...</span>
    </div>
  `);

  let monitorAccounts = [];
  let liveStudents = [];
  let liveReports = null;

  const actorQs = `actorUsername=${encodeURIComponent(adviserUsername)}&actorRole=${encodeURIComponent(adviserRole)}`;
  const teacherQs = `teacher_username=${encodeURIComponent(adviserUsername)}&teacher_id=${encodeURIComponent(adviserId)}&${actorQs}`;

  const [monRes, stuRes, repRes] = await Promise.allSettled([
    fetch(getApiEndpoint(`api/monitoring.php?monitors=1&${actorQs}`)).then(r => r.json()),
    fetch(getApiEndpoint(`api/students.php?${teacherQs}`)).then(r => r.json()),
    fetch(getApiEndpoint(`api/reports.php?${teacherQs}`)).then(r => r.json())
  ]);

  if (monRes.status === 'fulfilled' && monRes.value?.success && Array.isArray(monRes.value.data)) {
    monitorAccounts = monRes.value.data;
  } else {
    try {
      const cachedUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
      if (Array.isArray(cachedUsers)) monitorAccounts = cachedUsers;
    } catch (e) {}
  }

  if (stuRes.status === 'fulfilled' && stuRes.value?.success && Array.isArray(stuRes.value.data)) {
    liveStudents = stuRes.value.data.map((s) => ({
      id: s.id || null,
      userId: s.user_id || null,
      fullName: s.full_name || s.fullName || '',
      lrn: s.lrn || '',
      track: s.track || s.strand || 'TVL-ICT',
      section: s.section || 'A',
      company: s.company_assignment || s.company || 'Unassigned',
      photo: s.photo || '',
      email: s.email || '',
      portalUsername: s.portal_username || s.username || '',
      monitorId: s.monitor_id || null,
      monitorUsername: s.monitor_username || '',
      monitorName: s.monitor_name || ''
    })).filter(s => s.fullName && !isDummyStudent(s.portalUsername, s.fullName));
  } else {
    const names = getTeacherAdvisoryStudentNames(activeUser) || [];
    liveStudents = names.map((name) => {
      const p = studentProfiles[name] || {};
      const prof = p.profile || {};
      return {
        id: prof.id || null,
        userId: prof.userId || null,
        fullName: name,
        lrn: prof.lrn || '',
        track: prof.track || prof.strand || 'TVL-ICT',
        section: prof.section || 'A',
        company: prof.company || prof.companyAssignment || 'Unassigned',
        photo: prof.photo || '',
        email: prof.email || '',
        portalUsername: p.portalAccount?.username || prof.portalUsername || prof.username || '',
        monitorId: prof.monitorId || prof.monitor_id || null,
        monitorUsername: prof.monitorUsername || prof.monitor_username || '',
        monitorName: prof.monitorName || prof.monitor_name || ''
      };
    });
  }

  if (repRes.status === 'fulfilled' && repRes.value?.success && Array.isArray(repRes.value.data)) {
    liveReports = repRes.value.data;
  }

  const monitorHandledStudents = filterMonitorHandledStudents(liveStudents, monitorAccounts, activeUser);
  const journalSource = Array.isArray(liveReports) ? liveReports : (getTeacherJournals() || []);
  const milestoneSource = getTeacherAccomplishments() || [];

  const normText = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const cache = {};
  let keySeq = 0;

  const studentGroups = monitorHandledStudents.map((st) => {
    const sNameNorm = normText(st.fullName);
    const sUserNorm = normText(st.portalUsername);
    const sEmailNorm = normText(st.email);
    const sId = Number(st.id || 0);
    const sUserId = Number(st.userId || 0);

    const matchesStudent = (r) => {
      const rUser = normText(r.username || r.studentUsername);
      const rName = normText(r.studentName || r.student_name);
      const rStuId = Number(r.studentId || r.student_id || 0);
      if (sUserNorm && rUser && rUser === sUserNorm) return true;
      if (sEmailNorm && rUser && rUser === sEmailNorm) return true;
      if (rStuId > 0 && ((sId > 0 && rStuId === sId) || (sUserId > 0 && rStuId === sUserId))) return true;
      if (sNameNorm && rName && rName === sNameNorm) return true;
      return false;
    };

    const items = [];
    const seen = new Set();

    journalSource.filter(matchesStudent).forEach((r) => {
      const dedupeKey = `api:${r.id}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const periodLabel = r.dayNumber ? `Day ${r.dayNumber}${r.date ? ' • ' + r.date : ''}` : (r.date || 'Daily Accomplishment');
      const reportKey = `mon_acc_${++keySeq}`;
      const item = {
        reportKey,
        id: r.id,
        source: 'api',
        studentName: st.fullName,
        lrn: st.lrn || '—',
        monitorName: st.resolvedMonitorName,
        company: r.companyName || r.company_name || st.company || '—',
        period: periodLabel,
        tasks: r.tasksCompleted || r.tasks_completed || '—',
        skills: r.skillsApplied || r.skills_applied || '',
        reflection: r.reflection || '',
        remarks: r.teacherRemarks || r.teacher_remarks || r.supervisorRemarks || r.supervisor_remarks || '',
        status: String(r.status || 'pending').toLowerCase()
      };
      cache[reportKey] = item;
      items.push(item);
    });

    milestoneSource.filter(matchesStudent).forEach((r) => {
      const dedupeKey = `local:${r.id}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const reportKey = `mon_acc_${++keySeq}`;
      const item = {
        reportKey,
        id: r.id,
        source: 'local',
        studentName: st.fullName,
        lrn: r.lrn || st.lrn || '—',
        monitorName: st.resolvedMonitorName,
        company: st.company || '—',
        period: r.period || 'Milestone Accomplishment',
        tasks: r.tasks || '—',
        skills: '',
        reflection: '',
        remarks: r.remarks || '',
        status: String(r.status || 'pending').toLowerCase()
      };
      cache[reportKey] = item;
      items.push(item);
    });

    return { student: st, items };
  });

  window.__monitoringAccomplishmentCache = cache;
  const totalReports = studentGroups.reduce((sum, g) => sum + g.items.length, 0);

  const bodyHtml = !monitorHandledStudents.length ? `
    <div class="tma-empty-state">
      <i class="fa-solid fa-user-check" style="font-size:30px; color:var(--c-text-faint, #94a3b8); margin-bottom:10px; display:block;"></i>
      <strong style="display:block; font-size:15.5px; color:var(--c-text, #0f172a); margin-bottom:6px;">No Teacher Monitor-Handled Students Found</strong>
      <p style="margin:0; font-size:14px; color:var(--c-text-muted, #64748b); line-height:1.55;">
        None of your advisory learners are currently assigned to a Teacher Monitor account. Assign a Teacher Monitor under <strong>Student Management &rarr; Assign / Transfer</strong>.
      </p>
    </div>
  ` : `
    <div class="tma-scroll-list">
      ${studentGroups.map(({ student: st, items }) => `
        <div class="tma-student-card">
          <div class="tma-student-header">
            <div class="tma-student-ident">
              <img class="tma-avatar" src="${sanitizeHTML(st.photo || avatarDataUri(st.fullName, 40))}" alt="${sanitizeHTML(st.fullName)}" onerror="this.onerror=null;this.src='${avatarDataUri(st.fullName, 40)}'" />
              <div style="min-width:0;">
                <strong class="tma-student-name">${sanitizeHTML(st.fullName)}</strong>
                <span class="tma-student-meta">
                  ${sanitizeHTML(st.track)} (${sanitizeHTML(st.section)}) &bull; ${sanitizeHTML(st.company || 'Unassigned')}
                </span>
              </div>
            </div>
            <span class="tma-monitor-chip">
              <i class="fa-solid fa-clipboard-user"></i> Monitor: ${sanitizeHTML(st.resolvedMonitorName)}
            </span>
          </div>

          ${!items.length ? `
            <div class="tma-empty-inline">
              No accomplishment reports submitted by this learner yet.
            </div>
          ` : `
            <div class="tma-report-list">
              ${items.map((item) => {
                const badgeClass = item.status === 'approved' ? 'success' : (item.status === 'returned' ? 'danger' : 'warning');
                const badgeLabel = item.status === 'approved' ? 'Approved' : (item.status === 'returned' ? 'Needs Revision' : 'Pending');
                const stateClass = item.status === 'approved' ? 'is-approved' : (item.status === 'returned' ? 'is-returned' : '');
                return `
                  <div class="tma-report-item ${stateClass}">
                    <div class="tma-report-main">
                      <div class="tma-report-top">
                        <strong class="tma-report-period">${sanitizeHTML(item.period)}</strong>
                        <span class="teacher-badge ${badgeClass}">${badgeLabel}</span>
                      </div>
                      <p class="tma-report-snippet">${sanitizeHTML(item.tasks.length > 120 ? item.tasks.slice(0, 120) + '...' : item.tasks)}</p>
                    </div>
                    <div class="tma-report-actions">
                      <button type="button" class="btn btn-secondary btn-small" onclick="window.viewMonitoringAccomplishmentItem('${item.reportKey}')" style="font-size:13px; padding:5px 12px;">
                        <i class="fa-solid fa-eye"></i> View
                      </button>
                      ${item.status !== 'approved' ? `
                        <button type="button" class="btn btn-primary btn-small" onclick="window.approveMonitoringAccomplishmentItem('${item.reportKey}')" style="font-size:13px; padding:5px 12px; background:#10b981; border-color:#059669;">
                          <i class="fa-solid fa-check"></i> Approve
                        </button>
                        <button type="button" class="btn btn-secondary btn-small" onclick="window.reviseMonitoringAccomplishmentItem('${item.reportKey}')" style="font-size:13px; padding:5px 12px; color:var(--c-warning-text, #92400e); background:var(--c-warning-bg, #fffbeb); border-color:var(--c-warning-border, #fde68a);">
                          <i class="fa-solid fa-rotate-left"></i> Revise
                        </button>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      `).join('')}
    </div>
  `;

  openModal('Teacher Monitor-Handled Students — Accomplishments', `
    <div class="teacher-monitoring-accomplishment-modal">
      <div class="tma-hero">
        <p class="tma-hero-sub">
          Showing learners assigned to a <strong>Teacher Monitor</strong> and their submitted Accomplishment Reports.
        </p>
        <div class="tma-hero-stats">
          <span class="tma-stat-pill is-blue">
            <i class="fa-solid fa-users"></i> ${monitorHandledStudents.length} Monitor-Handled Student${monitorHandledStudents.length === 1 ? '' : 's'}
          </span>
          <span class="tma-stat-pill is-teal">
            <i class="fa-solid fa-file-lines"></i> ${totalReports} Report${totalReports === 1 ? '' : 's'}
          </span>
        </div>
      </div>
      ${bodyHtml}
      <div class="tma-footer">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.viewMonitoringAccomplishmentItem = function(reportKey) {
  const item = window.__monitoringAccomplishmentCache?.[reportKey];
  if (!item) return;
  const badgeClass = item.status === 'approved' ? 'success' : (item.status === 'returned' ? 'danger' : 'warning');
  const badgeLabel = item.status === 'approved' ? 'Approved' : (item.status === 'returned' ? 'Needs Revision' : 'Pending');

  openModal(`Accomplishment Report — ${sanitizeHTML(item.studentName)}`, `
    <div class="teacher-accomplishment-detail-modal">
      <div class="tad-hero">
        <div>
          <h4 class="tad-period-title">${sanitizeHTML(item.period)}</h4>
          <div class="tad-meta-chips">
            <span class="tad-meta-chip"><i class="fa-solid fa-user-graduate" style="color:var(--c-info, #2563eb);"></i> <strong>${sanitizeHTML(item.studentName)}</strong></span>
            <span class="tad-meta-chip"><i class="fa-solid fa-id-card" style="color:var(--c-text-muted, #64748b);"></i> LRN: <strong>${sanitizeHTML(item.lrn)}</strong></span>
            <span class="tad-meta-chip"><i class="fa-solid fa-clipboard-user" style="color:var(--c-success, #16a34a);"></i> Monitor: <strong>${sanitizeHTML(item.monitorName)}</strong></span>
            ${item.company && item.company !== '—' ? `<span class="tad-meta-chip"><i class="fa-solid fa-building" style="color:var(--c-text-muted, #64748b);"></i> ${sanitizeHTML(item.company)}</span>` : ''}
          </div>
        </div>
        <span class="teacher-badge ${badgeClass}" style="font-size:13px; padding:4px 12px;">${badgeLabel}</span>
      </div>

      <div class="tad-section">
        <p class="tad-section-label"><i class="fa-solid fa-list-check" style="color:var(--c-info, #2563eb);"></i> Tasks Accomplished</p>
        <p class="tad-section-box">${sanitizeHTML(item.tasks)}</p>
      </div>

      ${item.skills ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-screwdriver-wrench" style="color:var(--c-success, #16a34a);"></i> Skills Applied</p>
          <p class="tad-section-box is-skills">${sanitizeHTML(item.skills)}</p>
        </div>
      ` : ''}

      ${item.reflection ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-lightbulb" style="color:#8b5cf6;"></i> Reflection</p>
          <p class="tad-section-box is-reflection">${sanitizeHTML(item.reflection)}</p>
        </div>
      ` : ''}

      <div class="tad-section">
        <p class="tad-section-label"><i class="fa-solid fa-comment-dots" style="color:var(--c-warning, #d97706);"></i> Remarks</p>
        <p class="tad-section-box is-remarks">${sanitizeHTML(item.remarks || 'No remarks yet.')}</p>
      </div>

      <div class="tad-footer">
        <button type="button" class="btn btn-secondary" onclick="window.openTeacherMonitoringAccomplishmentModal()" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-arrow-left"></i> Back
        </button>
        <div class="tad-footer-actions">
          ${item.status !== 'approved' ? `
            <button type="button" class="btn btn-primary" onclick="window.approveMonitoringAccomplishmentItem('${reportKey}')" style="background:#10b981; border-color:#059669; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-check"></i> Approve
            </button>
            <button type="button" class="btn btn-secondary" onclick="window.reviseMonitoringAccomplishmentItem('${reportKey}')" style="color:var(--c-warning-text, #92400e); background:var(--c-warning-bg, #fffbeb); border-color:var(--c-warning-border, #fde68a); display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-rotate-left"></i> Revise
            </button>
          ` : ''}
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        </div>
      </div>
    </div>
  `);
};

window.approveMonitoringAccomplishmentItem = async function(reportKey) {
  const item = window.__monitoringAccomplishmentCache?.[reportKey];
  if (!item) return;
  const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
  const remarks = 'Approved by work immersion teacher adviser';

  if (item.source === 'api' && Number(item.id) > 0) {
    try {
      const resp = await fetch(getApiEndpoint('api/reports.php'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: Number(item.id),
          status: 'approved',
          teacherRemarks: remarks,
          actorUsername: activeUser.username || 'teacher',
          actorRole: activeUser.role || 'teacher'
        })
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || (json && json.success === false)) {
        showToast(json?.error || 'Unable to approve accomplishment report.', 'error');
        return;
      }
    } catch (e) {}
    const jList = getTeacherJournals();
    const j = jList.find(x => String(x.id) === String(item.id));
    if (j) {
      saveTeacherJournal({ ...j, status: 'approved', teacherRemarks: remarks });
    }
  } else {
    const aList = getTeacherAccomplishments();
    const a = aList.find(x => String(x.id) === String(item.id));
    if (a) {
      saveTeacherAccomplishment({ ...a, status: 'approved', remarks });
    }
  }

  showToast(`Accomplishment report for ${item.studentName} approved!`, 'success');
  await window.openTeacherMonitoringAccomplishmentModal();
};

window.reviseMonitoringAccomplishmentItem = function(reportKey) {
  const item = window.__monitoringAccomplishmentCache?.[reportKey];
  if (!item) return;
  const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};

  openModal(`Request Accomplishment Revision — ${sanitizeHTML(item.studentName)}`, `
    <form id="monAccRevForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Revision Feedback</label>
        <textarea id="monAccRevRemarks" rows="4" class="form-input" placeholder="Explain what additional details or corrections are required..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="window.openTeacherMonitoringAccomplishmentModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('monAccRevForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const remarks = document.getElementById('monAccRevRemarks')?.value?.trim() || '';
        if (item.source === 'api' && Number(item.id) > 0) {
          try {
            const resp = await fetch(getApiEndpoint('api/reports.php'), {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: Number(item.id),
                status: 'returned',
                teacherRemarks: remarks,
                actorUsername: activeUser.username || 'teacher',
                actorRole: activeUser.role || 'teacher'
              })
            });
            const json = await resp.json().catch(() => null);
            if (!resp.ok || (json && json.success === false)) {
              showToast(json?.error || 'Unable to return accomplishment report.', 'error');
              return;
            }
          } catch (err) {}
          const jList = getTeacherJournals();
          const j = jList.find(x => String(x.id) === String(item.id));
          if (j) {
            saveTeacherJournal({ ...j, status: 'returned', teacherRemarks: remarks });
          }
        } else {
          const aList = getTeacherAccomplishments();
          const a = aList.find(x => String(x.id) === String(item.id));
          if (a) {
            saveTeacherAccomplishment({ ...a, status: 'returned', remarks });
          }
        }

        showToast(`Accomplishment report for ${item.studentName} marked for revision.`, 'success');
        await window.openTeacherMonitoringAccomplishmentModal();
      });
    }
  }, 50);
};

window.openTeacherEvaluationSelector = function() {
  const activeEvalUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || null;
  const students = getTeacherMonitoringStudentNames(activeEvalUser);
  if (!students || !students.length) {
    showToast('No cleared students available in your advisory roster for evaluation.', 'info');
    return;
  }
  const evaluations = getStudentEvaluations() || {};
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  
  const content = `
    <div style="padding:4px 0;">
      <p style="margin:0 0 16px 0; font-size:14.5px; color:${isDark ? '#94a3b8' : '#64748b'};">
        Select a learner from your advisory section to launch the official DepEd 10-competency Teacher evaluation and feedback form.
      </p>
      <div style="display:flex; flex-direction:column; gap:8px; max-height:400px; overflow-y:auto; padding-right:4px;">
        ${students.map(name => {
          const p = studentProfiles[name] || {};
          const prof = p.profile || {};
          const ev = evaluations[name] || {};
          const isGraded = !!ev.teacherScore;
          const lockState = getTeacherEvaluationLockState(name);
          const safeName = sanitizeHTML(name).replace(/'/g, "\\'");
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 14px; background:${isDark ? '#1e2430' : '#f8fafc'}; border:1px solid ${isDark ? '#334155' : '#e2e8f0'}; border-radius:8px; gap:12px;">
              <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                <div style="width:34px; height:34px; border-radius:50%; background:#2563eb; color:#fff; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:13.5px; flex-shrink:0; overflow:hidden;">
                  ${prof.photo ? `<img src="${prof.photo}" style="width:100%; height:100%; object-fit:cover;" />` : name.charAt(0).toUpperCase()}
                </div>
                <div style="min-width:0;">
                  <strong style="display:block; font-size:15px; color:${isDark ? '#f8fafc' : '#0f172a'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sanitizeHTML(name)}</strong>
                  <span style="font-size:13.5px; color:${isDark ? '#94a3b8' : '#64748b'};">${sanitizeHTML(prof.company || prof.companyAssignment || 'Not assigned')} &bull; Section ${sanitizeHTML(prof.section || 'A')}</span>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                ${lockState.locked
                  ? `<span style="font-size:13px; font-weight:600; color:#b45309; background:rgba(245,158,11,0.12); padding:3px 8px; border-radius:12px;">Locked</span>
                     <button class="btn btn-secondary btn-small" type="button" title="${sanitizeHTML('Locked: ' + lockState.missing.join(', '))}" onclick="closeModal(); window.openTeacherEvaluationModal('${safeName}');" style="font-size:13.5px; padding:5px 12px; display:inline-flex; align-items:center; gap:5px; opacity:0.78;">
                       <i class="fa-solid fa-lock"></i> Locked
                     </button>`
                  : `${isGraded ? `<span style="font-size:13px; font-weight:700; color:#10b981; background:rgba(16,185,129,0.1); padding:3px 8px; border-radius:12px;">${Number(ev.teacherScore).toFixed(1)}%</span>` : `<span style="font-size:13px; font-weight:600; color:#f59e0b; background:rgba(245,158,11,0.1); padding:3px 8px; border-radius:12px;">Pending</span>`}
                     <button class="btn btn-primary btn-small" type="button" onclick="closeModal(); window.openTeacherEvaluationModal('${safeName}');" style="font-size:13.5px; padding:5px 12px; background:#059669; border-color:#059669; color:#fff; display:inline-flex; align-items:center; gap:5px;">
                       <i class="fa-solid fa-clipboard-check"></i> ${isGraded ? 'Edit' : 'Evaluate'}
                     </button>`}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  openModal('Select Learner to Evaluate', content);
};

window.openTeacherEvaluationModal = function(studentName) {
  if (!studentName) {
    if (typeof window.openTeacherEvaluationSelector === 'function') {
      window.openTeacherEvaluationSelector();
      return;
    }
  }
  if (!hasStudentAccount(studentName)) {
    showToast(`Cannot evaluate: "${studentName}" does not have an active portal account yet. Please create their account in Student Management first.`, 'warning');
    return;
  }
  if (!isStudentClearedForImmersion(studentName)) {
    showToast(`Cannot evaluate: "${studentName}" has not filled up all required immersion documents (8 documents required). Immersion clearance required prior to evaluation.`, 'warning');
    return;
  }
  const lockState = getTeacherEvaluationLockState(studentName);
  if (lockState.locked) {
    showToast(`Evaluation locked for ${studentName}: ${lockState.missing[0] || 'Incomplete requirements'}`, 'warning');
    openModal(
      `Evaluation Locked — ${sanitizeHTML(studentName)}`,
      renderTeacherLockedEvaluationModalHtml(studentName, lockState)
    );
    return;
  }
  const evaluations = getStudentEvaluations() || {};
  const existing = evaluations[studentName] || {};
  const existingScores = existing.scores || existing.ratings || {};

  const hasSupervisorScore = !!existing && Number(existing.supervisorScore) > 0;
  const currentSupScore = hasSupervisorScore ? Number(existing.supervisorScore) : 0;
  const supWeighted = hasSupervisorScore ? Math.round((currentSupScore * 0.6) * 100) / 100 : 0;

  const p = studentProfiles[studentName] || {};
  const prof = p.profile || p;
  const avatarSrc = prof.photo || p.photo || avatarDataUri(studentName);

  // Prepopulate scores: default 9 if not evaluated yet
  const initialScores = {};
  ALL_TEACHER_CRITERIA.forEach((c, idx) => {
    let savedVal = existingScores[c.key] || existingScores[idx + 1] || existingScores[idx];
    if (!savedVal && existing.rawScore) {
      savedVal = Math.round(existing.rawScore / 12);
    }
    initialScores[c.key] = (savedVal >= 6 && savedVal <= 10) ? savedVal : 9;
  });

  const rawSumInit = Object.values(initialScores).reduce((a, b) => a + b, 0);
  const teacherPctInit = Math.round((rawSumInit / 120) * 100 * 100) / 100;
  const teacherWeightedInit = Math.round((rawSumInit / 120) * 40 * 100) / 100;
  const finalGradeInit = hasSupervisorScore ? Math.round((supWeighted + teacherWeightedInit) * 100) / 100 : null;

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const cBg = isDark ? '#131823' : '#ffffff';
  const cCardBg = isDark ? '#1e2430' : '#f8fafc';
  const cCritBg = isDark ? '#1a202c' : '#f8fafc';
  const cBorder = isDark ? '#2d3748' : '#e2e8f0';
  const cTextPrimary = isDark ? '#f8fafc' : '#0f172a';
  const cTextSecondary = isDark ? '#94a3b8' : '#64748b';
  const cTextMuted = isDark ? '#cbd5e1' : '#334155';
  const cInputBg = isDark ? '#1e2430' : '#ffffff';
  const cInputBorder = isDark ? '#334155' : '#cbd5e1';
  const cInputText = isDark ? '#f8fafc' : '#0f172a';
  const cBadgeBg = isDark ? '#1e3a5f' : '#eff6ff';
  const cBadgeBorder = isDark ? '#2563eb' : '#bfdbfe';
  const cBadgeText = isDark ? '#93c5fd' : '#1e40af';
  const cCancelBg = isDark ? '#334155' : '#f1f5f9';
  const cCancelText = isDark ? '#f8fafc' : '#475569';
  const cCancelBorder = isDark ? 'none' : '1px solid #cbd5e1';
  const cSectionDivider = isDark ? '#2d3748' : '#e2e8f0';

  const content = `
    <div style="background:${cBg}; color:${cTextPrimary}; padding:22px; border-radius:12px; max-height:86vh; overflow-y:auto; box-sizing:border-box;">
      <!-- Hidden Supervisor Score Field for dynamic JS calculations -->
      <input type="hidden" id="evalLiveSupScore" value="${currentSupScore}" />

      <!-- Top Student Profile Banner -->
      <div style="display:flex; align-items:center; gap:14px; background:${cCardBg}; border:1px solid ${cBorder}; border-radius:10px; padding:12px 16px; margin-bottom:18px;">
        <img 
          src="${avatarSrc}" 
          alt="${sanitizeHTML(studentName)}" 
          style="width:52px; height:52px; min-width:52px; border-radius:50%; object-fit:cover; border:2px solid #3b82f6; box-shadow:0 2px 6px rgba(0,0,0,0.15);" 
          onerror="this.src='${avatarDataUri(studentName)}'" 
        />
        <div style="flex:1;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <h4 style="margin:0; font-size:16.5px; color:${cTextPrimary}; font-weight:700;">${sanitizeHTML(studentName)}</h4>
            <span style="font-family:monospace; font-weight:700; color:${cBadgeText}; background:${cBadgeBg}; border:1px solid ${cBadgeBorder}; padding:2px 8px; border-radius:6px; font-size:13.5px;">
              LRN: ${sanitizeHTML(prof.lrn || p.lrn || '109283746501')}
            </span>
          </div>
          <div style="font-size:14px; color:${cTextSecondary}; margin-top:3px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span>${sanitizeHTML(prof.strand || p.strand || 'TVL - ICT')} &bull; ${sanitizeHTML(prof.section || p.section || 'Grade 12 - Emerald')}</span>
            <span>&bull;</span>
            <span style="color:${isDark ? '#cbd5e1' : '#1e40af'};"><i class="fa-solid fa-building" style="color:#3b82f6; margin-right:4px;"></i>${sanitizeHTML(prof.company || prof.companyAssignment || p.company || p.hostCompany || 'Not assigned')}</span>
          </div>
        </div>
      </div>

      <form id="teacherEvalForm" class="space-y-4">
        <!-- Main Form Header -->
        <div style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <h3 style="margin:0; font-size:17px; font-weight:700; color:${cTextPrimary}; display:flex; align-items:center; gap:8px;">
              <i class="fa-solid fa-award" style="color:#2563eb;"></i> Work Immersion Teacher's Rating (40%)
            </h3>
            <span id="teacherRunningGradeBadge" style="font-size:14px; font-weight:700; background:#2563eb; color:#ffffff; padding:4px 12px; border-radius:9999px; box-shadow:0 2px 4px rgba(37,99,235,0.3);">
              Teacher: ${teacherPctInit.toFixed(1)}% (${teacherWeightedInit.toFixed(2)} / 40.00 pts)
            </span>
          </div>
          
          <div style="background:${cCardBg}; border:1px solid ${cBorder}; border-radius:8px; padding:10px 14px; margin-top:10px;">
            <span style="font-size:14px; color:${cTextSecondary};">
              Skills Indicator: <strong style="color:${cTextPrimary};">(10) Excellent</strong>, <strong style="color:${cTextPrimary};">(9) Very Good</strong>, <strong style="color:${cTextPrimary};">(8) Good</strong>, <strong style="color:${cTextPrimary};">(7) Fair</strong>, <strong style="color:${cTextPrimary};">(6) Poor Performance</strong>
            </span>
          </div>
        </div>

        <!-- Section A: Objectives -->
        <div style="margin:20px 0 12px 0; border-bottom:1px solid ${cSectionDivider}; padding-bottom:6px;">
          <h4 style="margin:0; font-size:15.5px; font-weight:700; color:${cTextMuted};">
            A. Objectives: Appreciating management processes by observing, identifying and describing the following
          </h4>
        </div>

        <!-- Section A Criteria (1 to 5) -->
        ${TEACHER_EVAL_CRITERIA_A.map((criterion, idx) => {
          const currentVal = initialScores[criterion.key];
          return `
            <div class="teacher-eval-criterion" style="background:${cCritBg}; border:1px solid ${cBorder}; border-radius:10px; padding:12px 16px; margin-bottom:12px;">
              <div style="margin-bottom:10px;">
                <div style="font-size:15px; font-weight:700; color:${cTextPrimary};">${criterion.label}</div>
                <div style="font-size:13.5px; color:${cTextSecondary}; margin-top:2px;">${criterion.desc}</div>
              </div>
              <div class="eval-btn-group" data-criterion="${criterion.key}" style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px;">
                ${[10, 9, 8, 7, 6].map(val => {
                  const isSelected = (currentVal === val);
                  return `
                    <button type="button" 
                            class="eval-score-btn ${isSelected ? 'active' : ''}" 
                            data-criterion="${criterion.key}" 
                            data-value="${val}" 
                            onclick="window.selectTeacherEvalScore('${criterion.key}', ${val})"
                            style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:8px 4px; border-radius:8px; cursor:pointer; transition:all 0.15s ease; border:1px solid ${isSelected ? '#3b82f6' : (isDark ? '#334155' : '#cbd5e1')}; background:${isSelected ? '#2563eb' : (isDark ? '#1e2430' : '#ffffff')}; color:${isSelected ? '#ffffff' : (isDark ? '#cbd5e1' : '#334155')};">
                      <span style="font-size:16px; font-weight:700; line-height:1.2;">${val}</span>
                      <span style="font-size:12.5px; opacity:0.9; margin-top:2px;">${SCORE_LABELS[val]}</span>
                    </button>
                  `;
                }).join('')}
              </div>
              <input type="hidden" id="evalScore_${criterion.key}" name="${criterion.key}" value="${currentVal}" />
            </div>
          `;
        }).join('')}

        <!-- Section B: Objectives -->
        <div style="margin:24px 0 12px 0; border-bottom:1px solid ${cSectionDivider}; padding-bottom:6px;">
          <h4 style="margin:0; font-size:15.5px; font-weight:700; color:${cTextMuted};">
            B. Objectives: Appreciating business processes and work immersion competencies
          </h4>
        </div>

        <!-- Section B Criteria (6 to 12) -->
        ${TEACHER_EVAL_CRITERIA_B.map((criterion, idx) => {
          const currentVal = initialScores[criterion.key];
          return `
            <div class="teacher-eval-criterion" style="background:${cCritBg}; border:1px solid ${cBorder}; border-radius:10px; padding:12px 16px; margin-bottom:12px;">
              <div style="margin-bottom:10px;">
                <div style="font-size:15px; font-weight:700; color:${cTextPrimary};">${criterion.label}</div>
                <div style="font-size:13.5px; color:${cTextSecondary}; margin-top:2px;">${criterion.desc}</div>
              </div>
              <div class="eval-btn-group" data-criterion="${criterion.key}" style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px;">
                ${[10, 9, 8, 7, 6].map(val => {
                  const isSelected = (currentVal === val);
                  return `
                    <button type="button" 
                            class="eval-score-btn ${isSelected ? 'active' : ''}" 
                            data-criterion="${criterion.key}" 
                            data-value="${val}" 
                            onclick="window.selectTeacherEvalScore('${criterion.key}', ${val})"
                            style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:8px 4px; border-radius:8px; cursor:pointer; transition:all 0.15s ease; border:1px solid ${isSelected ? '#3b82f6' : (isDark ? '#334155' : '#cbd5e1')}; background:${isSelected ? '#2563eb' : (isDark ? '#1e2430' : '#ffffff')}; color:${isSelected ? '#ffffff' : (isDark ? '#cbd5e1' : '#334155')};">
                      <span style="font-size:16px; font-weight:700; line-height:1.2;">${val}</span>
                      <span style="font-size:12.5px; opacity:0.9; margin-top:2px;">${SCORE_LABELS[val]}</span>
                    </button>
                  `;
                }).join('')}
              </div>
              <input type="hidden" id="evalScore_${criterion.key}" name="${criterion.key}" value="${currentVal}" />
            </div>
          `;
        }).join('')}

        <!-- Supervisor's Rating (60%) Status Card -->
        <div style="background:${cCardBg}; border:1px solid ${cBorder}; border-radius:10px; padding:14px 16px; margin-top:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div style="font-weight:700; font-size:15px; color:${cTextPrimary};">
              <i class="fa-solid fa-briefcase mr-1" style="color:#2563eb;"></i> Host Supervisor's Immersion Evaluation (60% Weight)
            </div>
            ${hasSupervisorScore ? `
              <span style="background:${isDark ? '#064e3b' : '#ecfdf5'}; color:${isDark ? '#34d399' : '#059669'}; border:1px solid ${isDark ? '#059669' : '#a7f3d0'}; padding:2px 8px; border-radius:6px; font-size:13.5px; font-weight:600;">
                <i class="fa-solid fa-circle-check"></i> Sealed Evaluation Loaded
              </span>
            ` : `
              <span style="background:${isDark ? '#451a03' : '#fffbeb'}; color:${isDark ? '#fbbf24' : '#d97706'}; border:1px solid ${isDark ? '#d97706' : '#fde68a'}; padding:2px 8px; border-radius:6px; font-size:13.5px; font-weight:600;">
                <i class="fa-solid fa-clock"></i> Pending Supervisor Evaluation
              </span>
            `}
          </div>
          <div style="display:flex; gap:12px; align-items:center; margin-top:8px; font-size:14.5px; color:${cTextMuted};">
            <div>Score: <strong style="color:${isDark ? '#38bdf8' : '#2563eb'};">${hasSupervisorScore ? `${currentSupScore}%` : 'Pending'}</strong></div>
            <div>&bull;</div>
            <div>Weighted (60%): <strong style="color:${isDark ? '#38bdf8' : '#2563eb'};">${hasSupervisorScore ? `${supWeighted.toFixed(2)} pts` : 'Pending'}</strong></div>
          </div>
          ${existing.supervisorRemarks ? `
            <div style="font-size:13.5px; color:${cTextSecondary}; margin-top:6px; background:${isDark ? '#161c28' : '#ffffff'}; padding:8px 10px; border-radius:6px; border:1px solid ${cBorder};">
              <strong style="color:${cTextPrimary};">Supervisor Remarks:</strong> "${sanitizeHTML(existing.supervisorRemarks)}"
            </div>
          ` : ''}
        </div>

        <!-- Teacher Feedback & Student Guidance Section -->
        <div style="margin-top:20px; padding-top:16px; border-top:1px solid ${cSectionDivider};">
          <h4 style="font-size:15.5px; font-weight:700; color:${cTextPrimary}; margin:0 0 12px 0; display:flex; align-items:center; gap:8px;">
            <i class="fa-solid fa-comment-dots" style="color:#2563eb;"></i> Teacher Feedback &amp; Student Guidance
          </h4>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
            <div>
              <label style="font-weight:600; font-size:14px; color:${isDark ? '#4ade80' : '#16a34a'}; display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                <i class="fa-solid fa-thumbs-up"></i> What went well? (Commendations &amp; Strengths)
              </label>
              <textarea id="evalWhatWentWell" class="form-input" rows="3" placeholder="Commend student diligence, technical competencies mastered, teamwork..." style="background:${cInputBg}; border:1px solid ${cInputBorder}; color:${cInputText}; font-size:14px; width:100%; border-radius:6px; padding:8px 10px;">${sanitizeHTML(existing.whatWentWell || existing.what_went_well || '')}</textarea>
            </div>
            <div>
              <label style="font-weight:600; font-size:14px; color:${isDark ? '#f87171' : '#dc2626'}; display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                <i class="fa-solid fa-wrench"></i> What needs improvement? (Areas for Growth)
              </label>
              <textarea id="evalWhatNeedsImprovement" class="form-input" rows="3" placeholder="Identify areas for improvement, punctuality, documentation..." style="background:${cInputBg}; border:1px solid ${cInputBorder}; color:${cInputText}; font-size:14px; width:100%; border-radius:6px; padding:8px 10px;">${sanitizeHTML(existing.whatNeedsImprovement || existing.what_needs_improvement || '')}</textarea>
            </div>
          </div>

          <div>
            <label style="font-weight:600; font-size:14px; color:${isDark ? '#60a5fa' : '#2563eb'}; display:flex; align-items:center; gap:6px; margin-bottom:4px;">
              <i class="fa-solid fa-award"></i> Teacher's Final Feedback to Student &amp; Overall Remarks
            </label>
            <textarea id="evalRemarks" class="form-input" rows="3" placeholder="Provide direct guidance, performance evaluation justification, and encouraging advice for the student intern..." style="background:${cInputBg}; border:1px solid ${cInputBorder}; color:${cInputText}; font-size:14px; width:100%; border-radius:6px; padding:8px 10px;">${sanitizeHTML(existing.remarks || existing.comments || existing.feedback || '')}</textarea>
          </div>
        </div>

        <!-- Grade Summary Breakdown & Action Row -->
        <div style="background:${cCardBg}; border:1px solid ${cBorder}; border-radius:10px; padding:14px 18px; margin-top:18px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:13.5px; color:${cTextSecondary}; text-transform:uppercase; letter-spacing:0.5px; font-weight:600;">Grade Breakdown (60% / 40% DepEd Scheme):</div>
            <div style="font-size:15px; color:${cTextPrimary}; font-weight:600; margin-top:3px;">
              Raw: <span id="evalRawScoreTotal" style="color:${cTextMuted};">${rawSumInit} / 120 pts</span> &bull; 
              Supervisor (60%): <span style="color:${isDark ? '#38bdf8' : '#2563eb'};">${hasSupervisorScore ? `${currentSupScore}% (${supWeighted.toFixed(2)} pts)` : 'Pending'}</span> &bull; 
              Teacher (40%): <span id="evalSummaryTeach" style="color:${isDark ? '#4ade80' : '#16a34a'};">${teacherPctInit.toFixed(2)}% (${teacherWeightedInit.toFixed(2)} pts)</span> &bull; 
              Final Grade: <span id="evalSummaryFinal" style="color:${isDark ? '#facc15' : '#d97706'}; font-size:16px; font-weight:700;">${finalGradeInit ? `${finalGradeInit.toFixed(2)}%` : 'Pending Supervisor Score'}</span>
            </div>
          </div>
          <div style="display:flex; gap:10px; align-items:center;">
            <button type="button" class="btn btn-secondary" onclick="closeModal()" style="background:${cCancelBg}; color:${cCancelText}; border:${cCancelBorder}; padding:8px 16px; border-radius:6px; font-weight:600; cursor:pointer;">Cancel</button>
            <button type="submit" class="btn btn-primary" style="background:#2563eb; color:#ffffff; border:none; padding:8px 20px; border-radius:6px; font-weight:700; display:inline-flex; align-items:center; gap:8px; cursor:pointer; box-shadow:0 2px 6px rgba(37,99,235,0.4);">
              <i class="fa-solid fa-floppy-disk"></i> Save Evaluation &amp; Send Feedback
            </button>
          </div>
        </div>
      </form>
    </div>
  `;

  openModal(`Work Immersion Evaluation & Feedback: ${studentName}`, content);

  const modalEl = document.getElementById('modal');
  if (modalEl) {
    const contentEl = modalEl.querySelector('.modal-content');
    if (contentEl) {
      contentEl.style.maxWidth = '840px';
      contentEl.style.width = '96vw';
      contentEl.style.background = isDark ? '#131823' : '#ffffff';
      contentEl.style.borderRadius = '14px';
      contentEl.style.padding = '0';
      contentEl.style.overflow = 'hidden';
      contentEl.style.maxHeight = '92vh';
    }
    const modalHeader = modalEl.querySelector('.modal-header');
    if (modalHeader) {
      modalHeader.style.background = isDark ? '#1a202c' : '#ffffff';
      modalHeader.style.borderBottom = isDark ? '1px solid #2d3748' : '1px solid #e2e8f0';
      modalHeader.style.color = isDark ? '#f8fafc' : '#0f172a';
    }
  }

  setTimeout(() => {
    const form = document.getElementById('teacherEvalForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        let rawSum = 0;
        const scores = {};

        ALL_TEACHER_CRITERIA.forEach((c, idx) => {
          const val = parseFloat(document.getElementById('evalScore_' + c.key)?.value || 9);
          rawSum += val;
          scores[c.key] = val;
        });

        const whatWentWell = document.getElementById('evalWhatWentWell')?.value?.trim() || '';
        const whatNeedsImprovement = document.getElementById('evalWhatNeedsImprovement')?.value?.trim() || '';
        const remarks = document.getElementById('evalRemarks')?.value?.trim() || '';

        const teacherWeightedScore = Math.round((rawSum / 120) * 40 * 100) / 100;
        const teacherPercentage = Math.round((rawSum / 120) * 100 * 100) / 100;

        const realSupWeighted = hasSupervisorScore ? (Math.round((currentSupScore * 0.6) * 100) / 100) : 0;
        const hasBoth = hasSupervisorScore && teacherWeightedScore > 0;
        const finalGrade = hasBoth ? Math.round((realSupWeighted + teacherWeightedScore) * 100) / 100 : null;

        try {
          const activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || {};
          const tDomain1 = Math.round(((scores.nature_of_business || 9) + (scores.products_services || 9) + (scores.target_clientele || 9)) / 3);
          const tDomain2 = Math.round(((scores.organizational_structure || 9) + (scores.company_rules || 9)) / 2);
          const tDomain3 = Math.round(((scores.safety_quality || 9) + (scores.dtr_compliance || 9)) / 2);
          const tDomain4 = Math.round(((scores.daily_journal || 9) + (scores.hands_on_performance || 9) + (scores.punctuality || 9) + (scores.grooming || 9) + (scores.behavior || 9)) / 5);

          const payload = {
            studentName: studentName,
            teacherId: activeTeacher.id || 2,
            curriculum_alignment: tDomain1,
            journal_completeness: tDomain2,
            requirements_compliance: tDomain3,
            portfolio_presentation: tDomain4,
            raw_score: rawSum,
            rating_40pct: teacherWeightedScore,
            total_score: teacherPercentage,
            comments: remarks,
            what_went_well: whatWentWell,
            what_needs_improvement: whatNeedsImprovement,
            feedback_overall: remarks,
            status: 'submitted',
            actorUsername: activeTeacher.username || 'teacher1',
            actorRole: activeTeacher.role || 'teacher',
            actorId: activeTeacher.id || 2
          };

          Object.assign(payload, scores);

          // 1. Post to teacher-eval.php
          const tRes = await fetch('api/teacher-eval.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const tJson = await tRes.json().catch(() => null);
          if (!tRes.ok || (tJson && tJson.success === false)) {
            const err = new Error(tJson?.message || tJson?.error || `Evaluation locked or rejected (${tRes.status}).`);
            err.isServerRejected = true;
            throw err;
          }

          // 2. Post to evaluations.php
          const evalRes = await fetch('api/evaluations.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              studentName,
              teacherScore: teacherPercentage,
              remarks: remarks || whatWentWell || 'Teacher Work Immersion evaluation completed.'
            })
          });
          const evalJson = await evalRes.json().catch(() => null);
          if (!evalRes.ok || (evalJson && evalJson.success === false)) {
            const err = new Error(evalJson?.message || evalJson?.error || `Evaluation record rejected (${evalRes.status}).`);
            err.isServerRejected = true;
            throw err;
          }

          // 3. Local state persistence
          const evalRecord = {
            studentName,
            teacherScore: teacherPercentage,
            teacherWeighted: teacherWeightedScore,
            supervisorScore: hasSupervisorScore ? currentSupScore : null,
            rawScore: rawSum,
            finalGrade: finalGrade,
            scores: scores,
            ratings: Object.values(scores),
            whatWentWell,
            whatNeedsImprovement,
            remarks,
            feedback: remarks,
            status: 'completed',
            evaluatedAt: new Date().toISOString()
          };

          saveStudentEvaluation(studentName, evalRecord);

          if (studentProfiles[studentName]) {
            studentProfiles[studentName].teacherFeedback = {
              whatWentWell,
              whatNeedsImprovement,
              remarks,
              teacherScore: teacherPercentage,
              finalGrade,
              date: new Date().toISOString()
            };
          }

          // — Bridge: notify supervisor, student, admin of teacher evaluation —
          // This will calculate and save final grade if supervisor score is present
          await notifyTeacherEvalSubmitted(
            studentProfiles[studentName]?.profile?.id || studentProfiles[studentName]?.id || studentName,
            studentName,
            teacherWeightedScore,
            activeTeacher
          ).catch(e => console.warn('[Bridge] notifyTeacherEvalSubmitted:', e));

          showToast(`Evaluation and feedback for ${studentName} (${teacherPercentage.toFixed(2)}%) saved successfully!`, 'success');
          closeModal();
          if (typeof syncTeacherDataFromDatabase === 'function') syncTeacherDataFromDatabase();
          if (window.renderWorkspace) window.renderWorkspace();

        } catch (err) {
          console.error('Error saving teacher evaluation:', err);
          if (err && err.isServerRejected) {
            showToast(err.message || 'Evaluation is locked until the learner completes all requirements.', 'error');
            return;
          }
          saveStudentEvaluation(studentName, {
            studentName,
            teacherScore: teacherPercentage,
            teacherWeighted: teacherWeightedScore,
            supervisorScore: hasSupervisorScore ? currentSupScore : null,
            rawScore: rawSum,
            finalGrade: finalGrade,
            scores: scores,
            whatWentWell,
            whatNeedsImprovement,
            remarks,
            feedback: remarks,
            status: 'completed'
          });
          showToast(`Evaluation for ${studentName} saved locally.`, 'success');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        }
      });
    }
  }, 100);
};

window.approveTransferRequest = function(requestId) {
  confirmAction({
    title: 'Approve Company Transfer',
    message: 'Approve this company transfer request and update student placement in database?',
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const requests = getTransferRequests();
      const request = requests.find(r => String(r.id) === String(requestId));
      if (request) {
        request.status = 'Approved';
        request.remarks = 'Transfer approved by teacher coordinator';
        saveTransferRequest(request);

        if (studentProfiles[request.studentName]) {
          studentProfiles[request.studentName].profile.company = request.newCompany;
        }

        const numericId = parseInt(requestId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/transfers.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'approved', remarks: 'Transfer approved by teacher coordinator' })
          }).catch(() => {});
        }

        showToast('Transfer request approved. Student placement updated in database.', 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      }
    }
  });
};

window.rejectTransferRequest = function(requestId) {
  openModal('Reject Transfer Request', `
    <form id="rejectTransferForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:14.5px;">Rejection Justification</label>
        <textarea id="rejectRemarks" rows="4" class="form-input" placeholder="Explain the reasons why the transfer cannot be accommodated..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#ef4444; border-color:#ef4444;">Reject Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('rejectTransferForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('rejectRemarks')?.value?.trim() || '';
        const requests = getTransferRequests();
        const request = requests.find(r => String(r.id) === String(requestId));
        if (request) {
          request.status = 'Rejected';
          request.remarks = remarks;
          saveTransferRequest(request);

          const numericId = parseInt(requestId, 10);
          if (!isNaN(numericId) && numericId > 0) {
            fetch('api/transfers.php', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: numericId, status: 'rejected', remarks })
            }).catch(() => {});
          }

          showToast('Transfer request rejected.', 'success');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        }
      });
    }
  }, 100);
};

window.showTeacherEditProfile = function() {
  window.__upfEditMode = true;
  if (typeof window.teacherNavigateToSection === 'function') {
    window.teacherNavigateToSection('Profile');
  } else if (typeof window.navigateToSection === 'function') {
    window.navigateToSection('Profile');
  }
  setTimeout(() => {
    document.getElementById('upfEditProfileCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
};

window.showTeacherAnnouncementComposer = function() {
  const currentTeacher = window.__teacherActiveUser || window.currentUser || window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher', displayName: 'Teacher Coordinator' };
  const teacherUser = String(currentTeacher?.username || 'teacher1').trim().toLowerCase();
  const teacherId = currentTeacher?.id || 2;
  const teacherName = currentTeacher?.displayName || currentTeacher?.fullName || 'Teacher Coordinator';

  // Discover sections and strands ONLY for the class and students this teacher actually handles
  let teacherTrack = currentTeacher.track || currentTeacher.strand || '';
  let teacherSection = currentTeacher.sectionAssignment || currentTeacher.section || currentTeacher.advisorySection || '';

  try {
    const raw = localStorage.getItem(`capstone_teacher_profile_${teacherUser}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.track && !teacherTrack) teacherTrack = parsed.track;
      if (parsed.section && !teacherSection) teacherSection = parsed.section;
    }
  } catch (e) {}

  const sectionsSet = new Set();
  const strandsSet = new Set();
  if (teacherSection) sectionsSet.add(teacherSection);
  if (teacherTrack) strandsSet.add(teacherTrack);

  let managedCount = 0;
  try {
    const syncedRaw = localStorage.getItem(`capstone_teacher_synced_students_${teacherUser}`);
    if (syncedRaw) {
      const parsed = JSON.parse(syncedRaw);
      const studentKeys = Object.keys(parsed);
      managedCount = studentKeys.length;
      studentKeys.forEach(k => {
        const prof = parsed[k]?.profile || parsed[k] || {};
        if (prof.section) sectionsSet.add(prof.section);
        if (prof.strand) strandsSet.add(prof.strand);
        else if (prof.track) strandsSet.add(prof.track);
      });
    }
  } catch (e) {}

  if (typeof studentProfiles !== 'undefined' && studentProfiles) {
    Object.keys(studentProfiles).forEach(k => {
      const prof = studentProfiles[k]?.profile || {};
      const pUser = String(prof.teacherUsername || '').toLowerCase();
      const pName = String(prof.teacherName || '').toLowerCase();
      const pId = Number(prof.teacherId || 0);
      if ((teacherUser && pUser === teacherUser) || (teacherId > 0 && pId === teacherId) || (teacherName && pName === teacherName.toLowerCase())) {
        managedCount++;
        if (prof.section) sectionsSet.add(prof.section);
        if (prof.strand) strandsSet.add(prof.strand);
        else if (prof.track) strandsSet.add(prof.track);
      }
    });
  }

  if (typeof window !== 'undefined' && Array.isArray(window.__teacherLiveStudents)) {
    window.__teacherLiveStudents.forEach(s => {
      if (s.section) sectionsSet.add(s.section);
      if (s.strand) strandsSet.add(s.strand);
      else if (s.track) strandsSet.add(s.track);
    });
  }

  // Construct target audience options strictly restricted to what this teacher handles
  let audienceOptions = `<option value="All Designated Students">All My Designated Students</option>`;

  sectionsSet.forEach(sec => {
    if (sec && String(sec).trim()) {
      const cleanSec = String(sec).trim();
      audienceOptions += `<option value="Section: ${sanitizeHTML(cleanSec)}">Class Section: ${sanitizeHTML(cleanSec)}</option>`;
    }
  });

  strandsSet.forEach(st => {
    if (st && String(st).trim()) {
      const cleanStrand = String(st).trim();
      audienceOptions += `<option value="Strand: ${sanitizeHTML(cleanStrand)}">Strand: ${sanitizeHTML(cleanStrand)} Interns</option>`;
    }
  });

  const rosterNote = managedCount > 0 ? `${managedCount} designated learner${managedCount === 1 ? '' : 's'} in scope` : 'your designated advisory learners';

  openModal('Publish New Announcement', `
    <div class="teacher-ann-composer-shell">
      <div class="tac-banner">
        <div class="tac-banner-icon" aria-hidden="true">
          <i class="fa-solid fa-bullhorn"></i>
        </div>
        <div>
          <h4 class="tac-banner-title">Advisory Broadcast Notice</h4>
          <p class="tac-banner-sub">Publish real-time updates to ${sanitizeHTML(rosterNote)} with delivery &amp; read tracking.</p>
        </div>
      </div>

      <form id="annComposerForm" class="tac-form">
        <div class="tac-section-card">
          <div class="tac-field">
            <label for="annTitle" class="tac-label">Announcement Title <span class="tac-required">*</span></label>
            <input type="text" id="annTitle" class="form-input tac-input-plain" placeholder="e.g. Immersion Portfolio Submission Schedule" required />
          </div>

          <div class="tac-grid-2">
            <div class="tac-field">
              <label for="annAudience" class="tac-label">Target Audience</label>
              <div class="tac-input-wrap">
                <i class="fa-solid fa-users tac-input-icon" aria-hidden="true"></i>
                <select id="annAudience" class="form-input">
                  ${audienceOptions}
                </select>
              </div>
            </div>

            <div class="tac-field">
              <label for="annPriority" class="tac-label">Priority Level</label>
              <div class="tac-input-wrap">
                <i class="fa-solid fa-flag tac-input-icon" aria-hidden="true"></i>
                <select id="annPriority" class="form-input">
                  <option value="Important Reminder">Important Reminder</option>
                  <option value="Urgent Alert">Urgent Alert</option>
                  <option value="General Notice">General Notice</option>
                </select>
              </div>
            </div>
          </div>

          <div class="tac-field">
            <label for="annMessage" class="tac-label">Announcement Details <span class="tac-required">*</span></label>
            <textarea id="annMessage" rows="4" class="form-input tac-textarea" placeholder="Enter complete announcement instructions, schedule, or reminders for your students..." required></textarea>
          </div>
        </div>

        <div class="tac-field">
          <label for="annImageFile" class="tac-label">
            Attach Image <span class="tac-optional-pill">Optional</span>
          </label>
          <div class="ann-image-picker-box tac-upload-box">
            <div class="tac-upload-head">
              <div class="tac-upload-icon" aria-hidden="true">
                <i class="fa-regular fa-image"></i>
              </div>
              <div>
                <p class="tac-upload-title">Add visual banner or flyer</p>
                <p class="tac-upload-hint">Supports PNG, JPG, GIF, or WebP images</p>
              </div>
            </div>
            <input type="file" id="annImageFile" accept="image/png,image/jpeg,image/gif,image/webp" class="ann-image-file-input" />
            <div id="annImagePreviewWrap" class="tac-preview-card">
              <img id="annImagePreviewImg" src="" alt="Announcement image preview" class="ann-image-preview-thumb" />
              <div class="tac-preview-meta-row">
                <span id="annImageMeta" class="tac-preview-meta-text"></span>
                <button type="button" id="annImageRemoveBtn" class="btn btn-secondary btn-small" style="font-size:12.5px; padding:5px 10px; color:#dc2626; border-color:#fecaca;">
                  <i class="fa-solid fa-trash-can"></i> Remove Image
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="tac-footer">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" id="annComposerSubmitBtn" class="btn btn-primary" style="font-weight:700;">
            <i class="fa-solid fa-paper-plane"></i> Publish Announcement
          </button>
        </div>
      </form>
    </div>
  `);

  setTimeout(() => {
    const form = document.getElementById('annComposerForm');
    const fileInput = document.getElementById('annImageFile');
    const previewWrap = document.getElementById('annImagePreviewWrap');
    const previewImg = document.getElementById('annImagePreviewImg');
    const imageMeta = document.getElementById('annImageMeta');
    const removeBtn = document.getElementById('annImageRemoveBtn');
    const submitBtn = document.getElementById('annComposerSubmitBtn');
    let attachedImageData = null;

    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          if (submitBtn) submitBtn.disabled = true;
          const dataUrl = await prepareAnnouncementImageFile(file);
          attachedImageData = dataUrl;
          if (previewImg) previewImg.src = dataUrl;
          if (imageMeta) {
            const kb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
            imageMeta.textContent = `${file.name} (~${kb} KB)`;
          }
          if (previewWrap) previewWrap.classList.add('is-visible');
        } catch (err) {
          attachedImageData = null;
          fileInput.value = '';
          if (previewWrap) previewWrap.classList.remove('is-visible');
          showToast(err.message || 'Unable to attach selected image.', 'warning');
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        attachedImageData = null;
        if (fileInput) fileInput.value = '';
        if (previewImg) previewImg.src = '';
        if (previewWrap) previewWrap.classList.remove('is-visible');
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('annTitle')?.value?.trim();
        const audience = document.getElementById('annAudience')?.value;
        const priority = document.getElementById('annPriority')?.value;
        const message = document.getElementById('annMessage')?.value?.trim();

        if (!title || !message) {
          showToast('Please enter title and message.', 'warning');
          return;
        }

        const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing...';
        }

        try {
          let targetType = 'designated';
          let targetValue = null;
          if (audience && audience.startsWith('Section:')) {
            targetType = 'section';
            targetValue = audience.replace('Section:', '').trim();
          } else if (audience && audience.startsWith('Strand:')) {
            targetType = 'strand';
            targetValue = audience.replace('Strand:', '').trim();
          }

          await createAnnouncement({
            title,
            audience: audience || 'All Designated Students',
            priority,
            message,
            imageData: attachedImageData || null,
            targetType,
            targetValue,
            section: targetType === 'section' ? targetValue : null,
            strand: targetType === 'strand' ? targetValue : null
          }, {
            username: teacherUser,
            role: 'teacher',
            id: teacherId,
            fullName: teacherName
          });

          // Fetch fresh sent announcements
          if (typeof syncTeacherDataFromDatabase === 'function') {
            await syncTeacherDataFromDatabase(currentTeacher, true);
          }
          showToast('Announcement published and delivered to designated students!', 'success');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        } catch (err) {
          showToast('Failed to publish announcement: ' + (err.message || 'Error'), 'error');
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnHtml;
          }
        }
      });
    }
  }, 100);
};

window.exportTeacherReport = function() {
  const evaluations = getStudentEvaluations();
  const attendance = getAttendanceRecords();
  const studentNames = getTeacherAdvisoryStudentNames();
  const students = studentNames.map(name => {
    const data = studentProfiles[name] || {};
    const eval_ = evaluations[name];
    const finalGrade = eval_ ? eval_.finalGrade : 'Pending';
    const hours = data.hours || 0;
    const approvedDocs = (data.documents || []).filter(d => d.status === 'approved').length;

    return {
      name,
      lrn: data.profile?.lrn || 'N/A',
      track: data.profile?.track || 'N/A',
      company: data.profile?.company || 'Not Assigned',
      hours,
      docs: `${approvedDocs}/8`,
      grade: typeof finalGrade === 'number' ? `${finalGrade.toFixed(2)}%` : finalGrade,
      clearance: (approvedDocs >= 8 && hours >= 80 && eval_) ? 'Ready for Clearance' : 'In Progress'
    };
  });

  const headers = ['Student Name', 'LRN', 'Track', 'Host Company', 'Hours Rendered', 'Docs Approved', 'Final Grade', 'Graduation Clearance'];
  const rows = students.map(s => `"${s.name}","${s.lrn}","${s.track}","${s.company}","${s.hours}","${s.docs}","${s.grade}","${s.clearance}"`);
  const csv = [headers.join(','), ...rows].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_Work_Immersion_Summary_Report_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Downloaded comprehensive Work Immersion CSV report.', 'success');
};


window.saveTeacherPreferences = function(isAuto = false) {
  const prefs = {
    documents: Boolean(document.getElementById('prefDoc')?.checked),
    attendance: Boolean(document.getElementById('prefAtt')?.checked),
    evaluations: Boolean(document.getElementById('prefEval')?.checked)
  };
  localStorage.setItem('capstone_teacher_preferences', JSON.stringify(prefs));

  if (window.syncNotificationBell) {
    window.syncNotificationBell();
  }

  showToast(isAuto ? 'Notification preference updated & bell synced.' : 'Notification preferences saved & bell synced.', 'success');
  if (window.__teacherActiveSection === 'Notifications' && window.renderWorkspace) {
    window.renderWorkspace();
  }
};

// ==========================================
// TEACHER / MONITOR MOA MANAGEMENT HANDLERS
// ==========================================

window.teacherFilterMoaSubmissions = function() {
  const yearEl = document.getElementById('teacherMoaSubYearFilter');
  const yearFilter = (yearEl?.value || getTeacherSavedYear('moa_submissions')).toLowerCase().trim();
  if (yearEl) setTeacherSavedYear('moa_submissions', yearEl.value);
  const rows = document.querySelectorAll('#teacherMoaSubmissionsTbody tr[data-moa-sub-row]');
  rows.forEach(row => {
    const rowYear = (row.getAttribute('data-year') || '').toLowerCase();
    row.style.display = matchesYearFilter(yearFilter, rowYear) ? '' : 'none';
  });
};

window.teacherFilterMoa = function() {
  const query = (document.getElementById('teacherMoaSearchInput')?.value || '').toLowerCase().trim();
  const statusFilter = (document.getElementById('teacherMoaStatusFilter')?.value || 'all').toLowerCase().trim();
  const yearEl = document.getElementById('teacherMoaYearFilter');
  const yearFilter = (yearEl?.value || getTeacherSavedYear('moa_directory')).toLowerCase().trim();
  if (yearEl) setTeacherSavedYear('moa_directory', yearEl.value);
  const rows = document.querySelectorAll('#teacherMoaTableBody tr[data-moa-row]');
  
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    const rowStatus = (row.getAttribute('data-status') || '').toLowerCase();
    const rowYear = (row.getAttribute('data-year') || '').toLowerCase();
    
    const matchesQuery = !query || text.includes(query);
    const matchesStatus = statusFilter === 'all' || 
      (statusFilter === 'active' && (rowStatus === 'active' || rowStatus === 'compliant')) ||
      (statusFilter === 'pending' && rowStatus.includes('pending')) ||
      (statusFilter === 'expired' && rowStatus.includes('expired'));
    const matchesYear = matchesYearFilter(yearFilter, rowYear);
      
    row.style.display = (matchesQuery && matchesStatus && matchesYear) ? '' : 'none';
  });
};

window.refreshTeacherMoaData = async function() {
  const user = window.__teacherActiveUser || window.currentUser;
  try {
    showToast('Refreshing MOA directory and submissions from server...', 'info');
    const [partners, moaData] = await Promise.all([
      getAllPartners(user),
      getMoaSubmissions(user).catch(() => null)
    ]);
    if (Array.isArray(partners)) {
      localStorage.setItem('capstone_partners', JSON.stringify(partners));
    }
    if (moaData) {
      window.__teacherMoaState = {
        username: String(user?.username || ''),
        role: String(user?.role || ''),
        loading: false,
        loaded: true,
        submissions: Array.isArray(moaData.submissions) ? moaData.submissions : [],
        availableCompanies: Array.isArray(moaData.availableCompanies) ? moaData.availableCompanies : [],
        assignedCompanies: Array.isArray(moaData.assignedCompanies) ? moaData.assignedCompanies : [],
        monitorMeta: moaData.monitorMeta || {}
      };
    }
    showToast('MOA records updated successfully.', 'success');
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    showToast('Failed to refresh MOA directory: ' + (err.message || 'Network error'), 'error');
  }
};

window.exportTeacherMoaCSV = function() {
  let partners = [];
  try {
    partners = JSON.parse(localStorage.getItem('capstone_partners') || '[]');
  } catch (e) {
    partners = [];
  }
  if (!partners.length) {
    showToast('No partner MOA records available to export.', 'warning');
    return;
  }

  const headers = ['Company Name', 'Industry Sector', 'Address', 'Contact Person', 'Designation', 'Phone', 'Email', 'Slots Available', 'Date Signed', 'Expiration Date', 'MOA Status'];
  const rows = partners.map(p => [
    `"${(p.companyName || p.name || '').replace(/"/g, '""')}"`,
    `"${(p.industrySector || p.industryType || '').replace(/"/g, '""')}"`,
    `"${(p.address || '').replace(/"/g, '""')}"`,
    `"${(p.contactPerson || '').replace(/"/g, '""')}"`,
    `"${(p.contactPosition || p.position || '').replace(/"/g, '""')}"`,
    `"${(p.contactNumber || p.phone || '').replace(/"/g, '""')}"`,
    `"${(p.email || '').replace(/"/g, '""')}"`,
    p.slotsAvailable || p.slots || 0,
    `"${p.dateSigned || ''}"`,
    `"${p.expirationDate || ''}"`,
    `"${p.moaStatus || 'active'}"`
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_DepEd_Partner_MOA_Directory_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Downloaded DepEd Partner MOA Directory (CSV).', 'success');
};

window.teacherPublishMoaModal = function() {
  const user = window.__teacherActiveUser || window.currentUser;
  if (String(user?.role || '').toLowerCase() !== 'admin') {
    showToast('Only administrators can add or publish partner companies.', 'warning');
    return;
  }
  const modalHtml = `
    <form id="teacherPublishMoaForm" class="teacher-form space-y-4" style="max-width:680px; padding:6px;" onsubmit="event.preventDefault(); window.submitTeacherPublishMoa();">
      <div style="background:rgba(13,148,136,0.08); padding:12px 14px; border-radius:8px; border:1px solid rgba(13,148,136,0.25); margin-bottom:12px;">
        <p style="margin:0; font-size:14px; color:#0f766e; line-height:1.45;">
          <i class="fa-solid fa-file-circle-check" style="color:#0d9488; margin-right:5px;"></i>
          <strong>DepEd Memorandum of Agreement (MOA) Accredit &amp; Publish:</strong> Complete the details below to accredit a partner establishment, establish internship capacity, and activate immersion deployment for Senior High School learners.
        </p>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div style="grid-column:span 2;">
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Partner Host Establishment / Company Name <span style="color:#ef4444;">*</span></label>
          <input type="text" id="moaCompanyName" class="form-input" placeholder="e.g. STEAG State Power Inc. / Phividec Industrial" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Industry Sector / Nature of Business <span style="color:#ef4444;">*</span></label>
          <select id="moaIndustrySector" class="form-input" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;">
            <option value="">-- Select Industry Sector --</option>
            <option value="Information & Communications Technology (ICT)">Information & Communications Technology (ICT)</option>
            <option value="Manufacturing & Industrial Technology">Manufacturing & Industrial Technology</option>
            <option value="Hospitality, Tourism & Food Service">Hospitality, Tourism & Food Service</option>
            <option value="Local Government Unit (LGU) / Public Administration">Local Government Unit (LGU) / Public Administration</option>
            <option value="Healthcare, Medical & Wellness">Healthcare, Medical & Wellness</option>
            <option value="Automotive & Mechanical Services">Automotive & Mechanical Services</option>
            <option value="Banking, Commerce & Retail">Banking, Commerce & Retail</option>
            <option value="Electrical & Power Generation">Electrical & Power Generation</option>
            <option value="Construction & Engineering">Construction & Engineering</option>
            <option value="General Enterprise">General Enterprise</option>
          </select>
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Maximum Intern Slots Capacity <span style="color:#ef4444;">*</span></label>
          <input type="number" id="moaSlots" min="1" max="100" value="10" class="form-input" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div style="grid-column:span 2;">
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Official Company Address / Worksite Location <span style="color:#ef4444;">*</span></label>
          <input type="text" id="moaAddress" class="form-input" placeholder="e.g. Phividec Industrial Estate, Tagoloan, Misamis Oriental" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Designated Supervisor / Contact Person <span style="color:#ef4444;">*</span></label>
          <input type="text" id="moaContactPerson" class="form-input" placeholder="e.g. Engr. Ramon Sales, HR Head" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Contact Designation / Position</label>
          <input type="text" id="moaContactPosition" class="form-input" placeholder="e.g. HR Manager / On-Site Supervisor" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Contact Telephone / Mobile</label>
          <input type="tel" id="moaContactPhone" class="form-input" placeholder="e.g. 0917-123-4567" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Official Corporate Email</label>
          <input type="email" id="moaEmail" class="form-input" placeholder="e.g. immersion@company.com" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">MOA Signing Date <span style="color:#ef4444;">*</span></label>
          <input type="date" id="moaDateSigned" class="form-input" required value="${new Date().toISOString().split('T')[0]}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">MOA Expiration Date <span style="color:#ef4444;">*</span></label>
          <input type="date" id="moaExpirationDate" class="form-input" required value="${new Date(Date.now() + 365*24*60*60*1000).toISOString().split('T')[0]}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div style="grid-column:span 2; padding:8px 12px; border-radius:6px; background:#f8fafc; border:1px solid #e2e8f0; font-size:13.5px; color:#475569;">
          <i class="fa-solid fa-circle-info" style="color:#0d9488; margin-right:6px;"></i>
          <strong>Automatic MOA Status:</strong> Status is automatically set to <em>Active</em> when valid and <em>Expired</em> after the expiration date passes.
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px; padding-top:14px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()" style="padding:8px 16px;">Cancel</button>
        <button type="submit" id="btnPublishMoaSubmit" class="btn btn-primary" style="background:#0d9488; border-color:#0d9488; padding:8px 20px; font-weight:700;">
          <i class="fa-solid fa-cloud-arrow-up"></i> Publish MOA Agreement
        </button>
      </div>
    </form>
  `;

  openModal('Publish New Partner MOA Agreement', modalHtml);
};

window.submitTeacherPublishMoa = async function() {
  const submitBtn = document.getElementById('btnPublishMoaSubmit');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing...';
  }

  const payload = {
    companyName: document.getElementById('moaCompanyName')?.value?.trim(),
    industrySector: document.getElementById('moaIndustrySector')?.value,
    slotsAvailable: Number(document.getElementById('moaSlots')?.value) || 10,
    address: document.getElementById('moaAddress')?.value?.trim(),
    contactPerson: document.getElementById('moaContactPerson')?.value?.trim(),
    contactPosition: document.getElementById('moaContactPosition')?.value?.trim(),
    contactNumber: document.getElementById('moaContactPhone')?.value?.trim(),
    email: document.getElementById('moaEmail')?.value?.trim(),
    dateSigned: document.getElementById('moaDateSigned')?.value,
    expirationDate: document.getElementById('moaExpirationDate')?.value,
    moaStatus: computeAutoMoaStatus(document.getElementById('moaExpirationDate')?.value || null)
  };

  if (!payload.companyName) {
    showToast('Company Name is required.', 'error');
    if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Publish MOA Agreement'; }
    return;
  }

  try {
    const user = window.__teacherActiveUser || window.currentUser;
    await createPartner(payload, user);
    showToast(`MOA for "${payload.companyName}" successfully accredited and published!`, 'success');
    closeModal();

    // Reload partner list from server
    const updated = await getAllPartners(user);
    if (Array.isArray(updated)) {
      localStorage.setItem('capstone_partners', JSON.stringify(updated));
    }
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    showToast('Failed to publish MOA: ' + (err.message || 'Unknown error'), 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Publish MOA Agreement';
    }
  }
};

window.teacherEditMoaModal = function(partnerId) {
  const user = window.__teacherActiveUser || window.currentUser;
  if (String(user?.role || '').toLowerCase() !== 'admin') {
    showToast('Only administrators can edit partner MOA companies.', 'warning');
    return;
  }
  let partners = [];
  try {
    partners = JSON.parse(localStorage.getItem('capstone_partners') || '[]');
  } catch (e) {
    partners = [];
  }
  const partner = partners.find(p => String(p.id) === String(partnerId));
  if (!partner) {
    showToast('Partner record not found.', 'error');
    return;
  }

  const modalHtml = `
    <form id="teacherEditMoaForm" class="teacher-form space-y-4" style="max-width:680px; padding:6px;" onsubmit="event.preventDefault(); window.submitTeacherEditMoa('${partner.id}');">
      <div style="background:rgba(37,99,235,0.08); padding:12px 14px; border-radius:8px; border:1px solid rgba(37,99,235,0.25); margin-bottom:12px;">
        <p style="margin:0; font-size:14px; color:#1d4ed8; line-height:1.45;">
          <i class="fa-solid fa-pen-to-square" style="color:#2563eb; margin-right:5px;"></i>
          <strong>Update Partner MOA Agreement:</strong> Modify establishment information, contract expiration date, or active immersion deployment quota.
        </p>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div style="grid-column:span 2;">
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Partner Host Establishment / Company Name <span style="color:#ef4444;">*</span></label>
          <input type="text" id="editMoaCompanyName" class="form-input" value="${sanitizeHTML(partner.companyName || partner.name || '')}" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Industry Sector / Nature of Business</label>
          <input type="text" id="editMoaIndustrySector" class="form-input" value="${sanitizeHTML(partner.industrySector || partner.industryType || '')}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Maximum Intern Slots Capacity</label>
          <input type="number" id="editMoaSlots" min="1" max="100" value="${partner.slotsAvailable || partner.slots || 10}" class="form-input" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div style="grid-column:span 2;">
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Official Company Address</label>
          <input type="text" id="editMoaAddress" class="form-input" value="${sanitizeHTML(partner.address || '')}" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Supervisor / Contact Person</label>
          <input type="text" id="editMoaContactPerson" class="form-input" value="${sanitizeHTML(partner.contactPerson || '')}" required style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Designation / Position</label>
          <input type="text" id="editMoaContactPosition" class="form-input" value="${sanitizeHTML(partner.contactPosition || partner.position || '')}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Contact Telephone / Mobile</label>
          <input type="tel" id="editMoaContactPhone" class="form-input" value="${sanitizeHTML(partner.contactNumber || partner.phone || '')}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">Official Corporate Email</label>
          <input type="email" id="editMoaEmail" class="form-input" value="${sanitizeHTML(partner.email || '')}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">MOA Signing Date</label>
          <input type="date" id="editMoaDateSigned" class="form-input" value="${partner.dateSigned || ''}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div>
          <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">MOA Expiration Date</label>
          <input type="date" id="editMoaExpirationDate" class="form-input" value="${partner.expirationDate || ''}" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
        </div>

        <div style="grid-column:span 2; padding:8px 12px; border-radius:6px; background:#f8fafc; border:1px solid #e2e8f0; font-size:13.5px; color:#475569;">
          <i class="fa-solid fa-circle-info" style="color:#0d9488; margin-right:6px;"></i>
          <strong>Automatic MOA Status:</strong> Status is automatically computed from the MOA Expiration Date.
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px; padding-top:14px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()" style="padding:8px 16px;">Cancel</button>
        <button type="submit" id="btnEditMoaSubmit" class="btn btn-primary" style="background:#0d9488; border-color:#0d9488; padding:8px 20px; font-weight:700;">
          <i class="fa-solid fa-floppy-disk"></i> Save MOA Changes
        </button>
      </div>
    </form>
  `;

  openModal(`Edit MOA Agreement: ${partner.companyName || partner.name}`, modalHtml);
};

window.submitTeacherEditMoa = async function(partnerId) {
  const submitBtn = document.getElementById('btnEditMoaSubmit');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
  }

  const payload = {
    companyName: document.getElementById('editMoaCompanyName')?.value?.trim(),
    industrySector: document.getElementById('editMoaIndustrySector')?.value?.trim(),
    slotsAvailable: Number(document.getElementById('editMoaSlots')?.value) || 10,
    address: document.getElementById('editMoaAddress')?.value?.trim(),
    contactPerson: document.getElementById('editMoaContactPerson')?.value?.trim(),
    contactPosition: document.getElementById('editMoaContactPosition')?.value?.trim(),
    contactNumber: document.getElementById('editMoaContactPhone')?.value?.trim(),
    email: document.getElementById('editMoaEmail')?.value?.trim(),
    dateSigned: document.getElementById('editMoaDateSigned')?.value || null,
    expirationDate: document.getElementById('editMoaExpirationDate')?.value || null,
    moaStatus: computeAutoMoaStatus(document.getElementById('editMoaExpirationDate')?.value || null)
  };

  try {
    const user = window.__teacherActiveUser || window.currentUser;
    await updatePartner(partnerId, payload, user);
    showToast(`MOA changes for "${payload.companyName}" saved successfully.`, 'success');
    closeModal();

    const updated = await getAllPartners(user);
    if (Array.isArray(updated)) {
      localStorage.setItem('capstone_partners', JSON.stringify(updated));
    }
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    showToast('Failed to update MOA: ' + (err.message || 'Unknown error'), 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save MOA Changes';
    }
  }
};

window.teacherViewMoaInterns = function(companyName) {
  const targetNorm = String(companyName || '').toLowerCase().trim();
  const byName = new Map();

  Object.entries(studentProfiles || {}).forEach(([name, entry]) => {
    if (!name || isDummyStudent(null, name)) return;
    const prof = entry?.profile || {};
    byName.set(name.toLowerCase().trim(), {
      fullName: name,
      companyAssignment: prof.company || prof.companyAssignment || '',
      track: prof.track || prof.strand || 'TVL',
      section: prof.section || 'Section A',
      hours: Number(entry?.hours ?? prof.hoursRendered ?? 0) || 0,
    });
  });

  if (Array.isArray(window.__teacherLiveStudents)) {
    window.__teacherLiveStudents.forEach(s => {
      const sName = String(s.full_name || s.fullName || s.name || '').trim();
      if (!sName || isDummyStudent(s.username || s.portal_username, sName)) return;
      byName.set(sName.toLowerCase(), {
        fullName: sName,
        companyAssignment: s.company_assignment || s.companyAssignment || '',
        track: s.track || s.strand || 'TVL',
        section: s.section || 'Section A',
        hours: Number(s.hoursRendered ?? s.hours_rendered ?? byName.get(sName.toLowerCase())?.hours ?? 0) || 0,
      });
    });
  }

  try {
    const cachedUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
    cachedUsers.forEach(u => {
      const sName = String(u.fullName || u.full_name || u.name || u.username || '').trim();
      if (!sName || byName.has(sName.toLowerCase())) return;
      byName.set(sName.toLowerCase(), u);
    });
  } catch (e) {}

  const assigned = Array.from(byName.values()).filter(s =>
    String(s.companyAssignment || s.company_assignment || '').toLowerCase().trim() === targetNorm
  );

  const modalHtml = `
    <div style="max-width:720px; padding:6px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div>
          <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">
            <i class="fa-solid fa-building" style="color:#0d9488; margin-right:6px;"></i> ${sanitizeHTML(companyName)}
          </h4>
          <span style="font-size:14px; color:#64748b;">Assigned DepEd Senior High School Immersion Trainees (${assigned.length})</span>
        </div>
      </div>

      ${assigned.length === 0 ? `
        <div style="text-align:center; padding:32px 16px; background:#f8fafc; border-radius:8px; border:1px dashed #cbd5e1;">
          <i class="fa-solid fa-user-slash" style="font-size:28px; color:#94a3b8; margin-bottom:8px;"></i>
          <p style="margin:0; font-size:15px; color:#64748b; font-weight:600;">No students are currently deployed at this partner establishment.</p>
        </div>
      ` : `
        <div class="teacher-table-wrap" style="max-height:360px; overflow-y:auto;">
          <table class="teacher-table" style="width:100%;">
            <thead>
              <tr>
                <th>Student Intern</th>
                <th>Track / Strand</th>
                <th>Section</th>
                <th>Hours Rendered</th>
                <th>Deployment Status</th>
              </tr>
            </thead>
            <tbody>
              ${assigned.map(s => {
                const sName = s.fullName || s.full_name || s.name || s.username;
                const track = s.track || 'TVL';
                const sec = s.section || 'Section A';
                const hrs = s.hours || 0;
                return `
                  <tr>
                    <td>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <div style="width:30px; height:30px; border-radius:50%; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:13.5px;">
                          ${sanitizeHTML(sName.charAt(0).toUpperCase())}
                        </div>
                        <strong style="font-size:14.5px; color:#1e293b;">${sanitizeHTML(sName)}</strong>
                      </div>
                    </td>
                    <td style="font-size:14px; color:#475569;">${sanitizeHTML(track)}</td>
                    <td style="font-size:14px; color:#475569;">${sanitizeHTML(sec)}</td>
                    <td style="font-size:14px; font-weight:700; color:#0f766e;">${hrs} / 80 hrs</td>
                    <td>
                      <span class="teacher-badge success" style="font-size:13px;">Active Deployment</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}

      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()" style="padding:7px 16px;">Close</button>
      </div>
    </div>
  `;

  openModal(`Deployed Interns: ${companyName}`, modalHtml);
};

window.teacherViewMoaModal = function(partnerId, compNameParam) {
  let partners = [];
  try {
    partners = JSON.parse(localStorage.getItem('capstone_partners') || '[]');
  } catch (e) {
    partners = [];
  }
  const partner = partners.find(p => String(p.id) === String(partnerId)) || {
    companyName: compNameParam || 'Partner Establishment',
    industrySector: 'General Enterprise',
    address: 'Tagoloan, Misamis Oriental',
    contactPerson: 'Authorized Supervisor',
    contactPosition: 'Work Immersion Focal Person',
    contactNumber: 'N/A',
    email: 'moa@partner.org',
    slotsAvailable: 10,
    moaStatus: 'active',
    dateSigned: '2026-05-10',
    expirationDate: '2027-05-10'
  };

  const isExp = isPartnerMoaExpired(partner.expirationDate);
  const statusBadge = isExp ? '<span class="teacher-badge danger">Expired Contract</span>' : '<span class="teacher-badge success">Active &amp; Valid Agreement</span>';

  const modalHtml = `
    <div style="max-width:700px; padding:6px; font-family:inherit;">
      <div style="border-bottom:2px solid #0d9488; padding-bottom:12px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 style="margin:0; font-size:17px; font-weight:800; color:#134e4a; text-transform:uppercase; letter-spacing:0.04em;">
            DepEd Memorandum of Agreement (MOA)
          </h3>
          <p style="margin:3px 0 0; font-size:13.5px; color:#64748b;">
            Senior High School Work Immersion Partnership Document Verification
          </p>
        </div>
        <div>${statusBadge}</div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; margin-bottom:16px;">
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Host Establishment</span>
          <strong style="font-size:15.5px; color:#0f172a;">${sanitizeHTML(partner.companyName || partner.name || '')}</strong>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Industry Sector</span>
          <span style="font-size:14.5px; color:#334155; font-weight:600;">${sanitizeHTML(partner.industrySector || partner.industryType || 'General Enterprise')}</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Worksite Address</span>
          <span style="font-size:14px; color:#334155;">${sanitizeHTML(partner.address || 'Not specified')}</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Immersion Capacity</span>
          <span style="font-size:14.5px; color:#0d9488; font-weight:700;">${partner.slotsAvailable || partner.slots || 0} Slots Accredited</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Focal Supervisor</span>
          <span style="font-size:14.5px; color:#1e293b; font-weight:600;">${sanitizeHTML(partner.contactPerson || 'N/A')}</span>
          <span style="font-size:13.5px; color:#64748b; display:block;">${sanitizeHTML(partner.contactPosition || partner.position || '')}</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Contact Information</span>
          <span style="font-size:13.5px; color:#334155; display:block;"><i class="fa-solid fa-phone" style="font-size:12px;"></i> ${sanitizeHTML(partner.contactNumber || partner.phone || 'N/A')}</span>
          <span style="font-size:13.5px; color:#334155; display:block;"><i class="fa-solid fa-envelope" style="font-size:12px;"></i> ${sanitizeHTML(partner.email || 'N/A')}</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Agreement Executed</span>
          <span style="font-size:14px; color:#334155; font-weight:600;">${partner.dateSigned || 'Not recorded'}</span>
        </div>
        <div>
          <span style="font-size:13px; text-transform:uppercase; font-weight:700; color:#94a3b8; display:block;">Contract Expiration</span>
          <span style="font-size:14px; color:${isExp ? '#ef4444' : '#047857'}; font-weight:700;">${partner.expirationDate || 'Not recorded'}</span>
        </div>
      </div>

      <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:12px 14px; font-size:13.5px; color:#475569; line-height:1.5;">
        <i class="fa-solid fa-stamp" style="color:#0d9488; margin-right:6px;"></i>
        <strong>DepEd Tagoloan SHS Compliance Certification:</strong> This Memorandum of Agreement certifies that the above host establishment conforms to DepEd Order No. 30, s. 2017 Guidelines for Work Immersion. Learners deployed to this establishment are covered under institutional insurance and work immersion policy guidelines.
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="window.print()" style="font-size:14px; padding:6px 14px;">
          <i class="fa-solid fa-print"></i> Print MOA Summary
        </button>
        <button type="button" class="btn btn-primary" onclick="closeModal()" style="font-size:14px; padding:6px 18px; background:#0d9488; border-color:#0d9488;">
          Close
        </button>
      </div>
    </div>
  `;

  openModal(`MOA Details: ${partner.companyName || partner.name}`, modalHtml);
};

window.openTeacherSendMoaModal = async function() {
  const user = window.__teacherActiveUser || window.currentUser;
  const isMoaMonitor = user?.role === 'monitor' || user?.sub_role === 'monitor' || user?.subRole === 'monitor';

  let moaData = window.__teacherMoaState;
  try {
    const fresh = await getMoaSubmissions(user);
    moaData = {
      username: String(user?.username || ''),
      role: String(user?.role || ''),
      loading: false,
      loaded: true,
      submissions: Array.isArray(fresh?.submissions) ? fresh.submissions : [],
      availableCompanies: Array.isArray(fresh?.availableCompanies) ? fresh.availableCompanies : [],
      assignedCompanies: Array.isArray(fresh?.assignedCompanies) ? fresh.assignedCompanies : [],
      monitorMeta: fresh?.monitorMeta || {}
    };
    window.__teacherMoaState = moaData;
  } catch (e) {
    if (!moaData || !moaData.loaded) {
      showToast(e.message || 'Failed to load company list for MOA.', 'error');
      return;
    }
  }

  const assignedCompanies = Array.isArray(moaData?.assignedCompanies) ? moaData.assignedCompanies : [];
  const monitorMeta = moaData?.monitorMeta || {};
  const submissions = Array.isArray(moaData?.submissions) ? moaData.submissions : [];
  const curUname = String(user?.username || '').toLowerCase();

  if (!assignedCompanies.length) {
    showToast('You do not have any assigned company yet. An administrator must assign a partner company to your account first.', 'warning');
    return;
  }

  const sentPartnerIdSet = new Set(
    (Array.isArray(monitorMeta.sentPartnerIds) ? monitorMeta.sentPartnerIds : [])
      .map(id => Number(id))
      .filter(id => id > 0)
  );
  submissions.forEach((s) => {
    if (String(s.senderUsername || '').toLowerCase() === curUname && Number(s.partnerId) > 0) {
      sentPartnerIdSet.add(Number(s.partnerId));
    }
  });

  const selectableCompanies = assignedCompanies;
  const unsentCompanies = selectableCompanies.filter(c => !sentPartnerIdSet.has(Number(c.id)));
  if (!unsentCompanies.length) {
    showToast('You have already sent 1 MOA for each of your assigned companies.', 'warning');
    return;
  }

  const singleUnsentId = unsentCompanies.length === 1 ? String(unsentCompanies[0].id) : '';
  const optionsHtml = selectableCompanies.map(c => {
    const compName = c.companyName || c.name || 'Partner Company';
    const isAlreadySent = sentPartnerIdSet.has(Number(c.id));
    const sups = Array.isArray(c.supervisors) ? c.supervisors : [];
    const supLabel = sups.length
      ? ` — Supervisor: ${sups.map(s => s.fullName || s.username).join(', ')}`
      : ' — (No active supervisor linked yet)';
    const sentNote = isAlreadySent ? ' — [MOA Already Sent]' : '';
    const isSel = !isAlreadySent && singleUnsentId && String(c.id) === singleUnsentId;
    return `<option value="${sanitizeHTML(String(c.id))}" data-company="${sanitizeHTML(compName)}" ${isAlreadySent ? 'disabled' : ''} ${isSel ? 'selected' : ''}>${sanitizeHTML(compName)}${sanitizeHTML(supLabel)}${sentNote}</option>`;
  }).join('');

  const roleDisplayName = isMoaMonitor ? 'Teacher Monitor' : 'Teacher';
  const modalHtml = `
    <form id="teacherSendMoaForm" class="teacher-form space-y-4" style="max-width:580px; padding:6px;" onsubmit="event.preventDefault(); window.submitTeacherSendMoa();">
      <div style="background:#f0fdf4; padding:12px 14px; border-radius:8px; border:1px solid #bbf7d0; margin-bottom:12px;">
        <p style="margin:0; font-size:14px; color:#166534; line-height:1.45;">
          <i class="fa-solid fa-circle-info" style="margin-right:5px;"></i>
          <strong>${roleDisplayName} MOA Rule:</strong> Only companies assigned to you are listed. You may send <strong>1 MOA per assigned company</strong> (${sentPartnerIdSet.size} / ${selectableCompanies.length} sent). The company supervisor will be notified immediately.
        </p>
      </div>

      <div>
        <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">
          Assigned Host Company <span style="color:#ef4444;">*</span>
        </label>
        <select id="sendMoaPartnerId" required style="width:100%; padding:9px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px; background:#ffffff; color:#0f172a;">
          ${unsentCompanies.length > 1 ? '<option value="">-- Select Assigned Company --</option>' : ''}
          ${optionsHtml}
        </select>
      </div>

      <div>
        <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">
          MOA Document Title <span style="color:#ef4444;">*</span>
        </label>
        <input type="text" id="sendMoaTitle" required value="Memorandum of Agreement (MOA)" placeholder="e.g. SHS Work Immersion MOA SY 2026-2027" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px;" />
      </div>

      <div>
        <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">
          Attach MOA Document (PDF, DOC, DOCX, XLSX, or Image)
        </label>
        <input type="file" id="sendMoaFile" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp" style="width:100%; padding:7px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:14px; background:#f8fafc;" />
        <span style="font-size:13.5px; color:#64748b; display:block; margin-top:4px;">Max file size: 10 MB. The supervisor can download and review this document before confirming receipt.</span>
      </div>

      <div>
        <label style="font-weight:600; font-size:14.5px; color:#1e293b; display:block; margin-bottom:4px;">
          Message / Notes to Supervisor
        </label>
        <textarea id="sendMoaNotes" rows="3" placeholder="Optional instructions or notes for the partner supervisor..." style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:14.5px; resize:vertical;"></textarea>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px; padding-top:12px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="sendMoaSubmitBtn" class="btn btn-primary" style="background:#2563eb; border-color:#2563eb; color:#ffffff;">
          <i class="fa-solid fa-paper-plane"></i> Send MOA Now
        </button>
      </div>
    </form>
  `;

  openModal('Send MOA to Assigned Company', modalHtml);
};

window.submitTeacherSendMoa = async function() {
  const user = window.__teacherActiveUser || window.currentUser;
  const selectEl = document.getElementById('sendMoaPartnerId');
  const titleEl = document.getElementById('sendMoaTitle');
  const notesEl = document.getElementById('sendMoaNotes');
  const fileEl = document.getElementById('sendMoaFile');
  const submitBtn = document.getElementById('sendMoaSubmitBtn');

  const partnerId = selectEl ? String(selectEl.value || '').trim() : '';
  const selectedOpt = selectEl && selectEl.selectedIndex >= 0 ? selectEl.options[selectEl.selectedIndex] : null;
  const companyName = selectedOpt ? (selectedOpt.getAttribute('data-company') || '') : '';
  const title = (titleEl?.value || '').trim() || 'Memorandum of Agreement (MOA)';
  const notes = (notesEl?.value || '').trim();

  if (!partnerId) {
    showToast('Please select a partner company first.', 'warning');
    return;
  }

  const formData = new FormData();
  formData.append('partner_id', partnerId);
  if (companyName) formData.append('company_name', companyName);
  formData.append('title', title);
  if (notes) formData.append('notes', notes);
  if (fileEl && fileEl.files && fileEl.files[0]) {
    formData.append('moa_file', fileEl.files[0]);
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending...';
  }

  try {
    const result = await sendMoaSubmission(formData, user);
    const notified = Array.isArray(result?.notifiedSupervisors) ? result.notifiedSupervisors : [];
    const fresh = await getMoaSubmissions(user).catch(() => null);
    if (fresh) {
      window.__teacherMoaState = {
        username: String(user?.username || ''),
        role: String(user?.role || ''),
        loading: false,
        loaded: true,
        submissions: Array.isArray(fresh.submissions) ? fresh.submissions : [],
        availableCompanies: Array.isArray(fresh.availableCompanies) ? fresh.availableCompanies : [],
        assignedCompanies: Array.isArray(fresh.assignedCompanies) ? fresh.assignedCompanies : [],
        monitorMeta: fresh.monitorMeta || {}
      };
    } else {
      window.__teacherMoaState = null;
    }

    closeModal();
    if (notified.length > 0) {
      showToast(`MOA sent to ${companyName || 'company'} and notified supervisor(s): ${notified.join(', ')}`, 'success');
    } else {
      showToast(`MOA sent to ${companyName || 'company'} successfully.`, 'success');
    }
    if (typeof window.fetchLiveNotifications === 'function') {
      window.fetchLiveNotifications(true).catch(() => {});
    }
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Send MOA Now';
    }
    showToast(err.message || 'Failed to send MOA.', 'error');
  }
};