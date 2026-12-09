import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from './studentState.js?v=20261208_v14';
import { getHoursFromRange, areAllRequirementsApproved, areAllRequirementsSubmitted, getCurrentImmersionDay, getDocumentSummary, resolveAttendanceShiftInfo, formatTime, getLocalDateYYYYMMDD } from './studentHelpers.js?v=20261209_v2';
import { sanitizeHTML, showToast } from '../../utils/security.js?v=20261208_v1';
import { avatarDataUri } from '../../utils/icons.js?v=20260922_v1';
import { getFilesByUser } from '../../storage/fileStorage.js?v=20260922_v1';
import { checkStudentLateStatus } from './studentActions.js?v=20261209_v3';
import { openFaceRegistrationModal } from '../../components/faceModal.js?v=20261207_v2';
import { getStudentFaceInfo } from '../../utils/faceRecognition.js?v=20261205_v5';

import { renderStudentDashboard, renderStudentExecutiveOverview } from './sections/studentDashboardSection.js?v=20261208_v14';
import { renderStudentProfile } from './sections/studentProfileSection.js?v=20261208_v14';
import { renderStudentDocuments } from './sections/studentDocumentSection.js?v=20261208_v14';
import { renderStudentAttendance } from './sections/studentAttendanceSection.js?v=20261209_v1';
import { renderStudentReports } from './sections/studentJournalSection.js?v=20261209_v3';
import { renderStudentProgress, renderStudentDigitalPortfolio } from './sections/studentProgressSection.js?v=20261209_v1';
import { renderStudentEvaluations, renderStudentCertificate } from './sections/studentEvaluationSection.js?v=20261208_v14';
import { renderStudentAnnouncements, renderStudentNotifications } from './sections/studentAnnouncementSection.js?v=20261208_v14';
import { renderStudentSettings } from './sections/studentSettingsSection.js?v=20261208_v14';
import { renderStudentHelp } from './sections/studentHelpSection.js?v=20261208_v14';

let currentUser = window.currentUser || null;
let currentSection = window.currentSection || 'Dashboard';
let workspaceContent = document.getElementById('workspaceContent');
let isStudentSyncing = false;

export function isStudentJournalFormActive() {
  if (typeof document === 'undefined') return false;
  const formEl = document.getElementById('studentJournalForm');
  if (!formEl) return false;
  const sec = window.currentSection || currentSection || '';
  return (sec === 'Daily Learning Journal' || sec === 'Accomplishment Report' || sec === 'Reports') && studentState.journalView === 'add';
}

function renderStudentWorkspace(user = null, sec = null, shouldFetch = false) {
  if (typeof user === 'boolean') {
    shouldFetch = user;
    user = null;
    sec = null;
  }
  currentUser = user || window.currentUser || null;
  currentSection = sec || window.currentSection || currentSection || 'Dashboard';
  window.currentSection = currentSection;
  workspaceContent = document.getElementById('workspaceContent');
  if (!workspaceContent || currentUser?.role !== 'student') return;
  const section = currentSection;
  const sectionInfo = currentUser.config?.sections?.[section] || {};

  if (section === 'Dashboard' || section === 'Attendance') {
    if (!window.__studentLateCheckInterval) {
      window.__studentLateCheckInterval = setInterval(() => {
        if (currentUser && currentUser.role === 'student' && (currentSection === 'Dashboard' || currentSection === 'Attendance')) {
          checkStudentLateStatus();
        } else if (window.__studentLateCheckInterval) {
          clearInterval(window.__studentLateCheckInterval);
          window.__studentLateCheckInterval = null;
        }
      }, 60000);
    }
    setTimeout(() => checkStudentLateStatus(), 0);
  } else if (window.__studentLateCheckInterval) {
    clearInterval(window.__studentLateCheckInterval);
    window.__studentLateCheckInterval = null;
  }

  if (shouldFetch && !isStudentSyncing) {
    isStudentSyncing = true;
    const getPortfolioSnapshot = () => {
      if (section !== 'Digital Portfolio') return null;
      const fList = Array.isArray(window.studentFiles) ? window.studentFiles : [];
      const approvedFiles = getDocumentSummary(fList).filter(d => d.status === 'approved').length;
      const attList = Array.isArray(studentState.attendanceRecords) ? studentState.attendanceRecords : [];
      const repList = Array.isArray(studentState.reports) ? studentState.reports : [];
      return JSON.stringify({
        comp: currentUser?.companyAssignment || currentUser?.company || '',
        refl: window.__studentReflectionText || '',
        grade: window.studentLiveEvaluation?.finalGrade ?? null,
        fLen: fList.length,
        fApp: approvedFiles,
        aLen: attList.length,
        aHrs: attList.reduce((s, r) => s + (Number(r.hoursRendered) || 0), 0),
        rLen: repList.length,
        rApp: repList.filter(r => String(r.status || '').toLowerCase() === 'approved').length
      });
    };
    const prevPortfolioSnap = getPortfolioSnapshot();
    const studentActorQs = `actorUsername=${encodeURIComponent(currentUser.username)}&actorId=${encodeURIComponent(currentUser.id || '')}&actorRole=student`;
    Promise.all([
      fetch(`api/dtr.php?username=${encodeURIComponent(currentUser.username)}&student_id=${encodeURIComponent(currentUser.id || '')}&${studentActorQs}`).then(r => r.json()).catch(() => null),
      fetch(`api/reports.php?username=${encodeURIComponent(currentUser.username)}&student_id=${encodeURIComponent(currentUser.id || '')}&${studentActorQs}`).then(r => r.json()).catch(() => null),
      getFilesByUser(currentUser.username).catch(() => []),
      fetch(`api/evaluations.php?username=${encodeURIComponent(currentUser.username)}&student_id=${encodeURIComponent(currentUser.id || '')}&${studentActorQs}`).then(r => r.json()).catch(() => null),
      fetch(`api/students.php?me=1&username=${encodeURIComponent(currentUser.username)}&userId=${encodeURIComponent(currentUser.id || '')}&${studentActorQs}`).then(r => r.json()).catch(() => null),
      fetch(`api/notifications.php?username=${encodeURIComponent(currentUser.username)}&role=${encodeURIComponent(currentUser.role || 'student')}&${studentActorQs}&limit=30`).then(r => r.json()).catch(() => null),
      fetch(`api/reflection.php?username=${encodeURIComponent(currentUser.username)}&${studentActorQs}`).then(r => r.json()).catch(() => null)
    ]).then(([dtrRes, reportRes, filesRes, evalRes, studentRes, notifRes, reflectionRes]) => {
      isStudentSyncing = false;
      if (currentUser?.role !== 'student' || currentSection !== section) return;
      let hasChanges = false;

      if (reflectionRes?.success && reflectionRes.data?.reflectionText) {
        window.__studentReflectionText = reflectionRes.data.reflectionText;
        hasChanges = true;
      }
      
      if (notifRes?.success && Array.isArray(notifRes.data)) {
        window.__liveNotifications = notifRes.data;
        window.__notificationUnreadCount = typeof notifRes.unreadCount === 'number' ? notifRes.unreadCount : 0;
        if (typeof window.syncNotificationBell === 'function') {
          window.syncNotificationBell();
        }
      }

      if (studentRes?.success && Array.isArray(studentRes.data) && studentRes.data.length > 0) {
        const sp = studentRes.data[0];
        currentUser.studentProfileId = sp.id ? Number(sp.id) : (currentUser.studentProfileId || null);
        const shiftStart = sp.shift_start_time || sp.shiftStartTime || currentUser.shiftStartTime || '08:00:00';
        const shiftEnd = sp.shift_end_time || sp.shiftEndTime || currentUser.shiftEndTime || '17:00:00';
        currentUser.shiftStartTime = shiftStart;
        currentUser.shiftEndTime = shiftEnd;
        const resolvedComp = sp.company_assignment || sp.companyAssignment || sp.company_name || currentUser.companyAssignment || '';
        const hasResolvedComp = Boolean(resolvedComp && !['not assigned', 'unassigned', 'none', 'null'].includes(String(resolvedComp).trim().toLowerCase()));
        if (hasResolvedComp) {
          currentUser.companyAssignment = resolvedComp;
          currentUser.company = resolvedComp;
          currentUser.placement_status = 'assigned';
          currentUser.placementStatus = 'assigned';
        }
        if (currentUser.config?.sections?.Profile) {
          const prof = currentUser.config.sections.Profile;
          if (hasResolvedComp) prof.company = resolvedComp;
          prof.shiftStartTime = shiftStart;
          prof.shiftEndTime = shiftEnd;
          prof.fullName = sp.full_name || sp.fullName || prof.fullName || currentUser.displayName || '';
          prof.lrn = sp.lrn || prof.lrn || '';
          prof.track = sp.track || prof.track || 'TVL-ICT';
          prof.strand = sp.track || prof.strand || 'TVL-ICT';
          prof.section = sp.section || prof.section || 'A';
          prof.schoolYear = sp.school_year || prof.schoolYear || '2026-2027';
          const rawContact = sp.contact_number || sp.contactNumber || prof.contact || '';
          prof.contact = (rawContact && !rawContact.includes('@')) ? rawContact : '';
          prof.contactNumber = prof.contact;
          prof.email = sp.email || prof.email || currentUser.email || '';
          prof.dob = sp.dob || prof.dob || '';
          prof.gender = sp.gender || prof.gender || '';
          prof.address = sp.address || prof.address || '';
          prof.guardian = sp.guardian || prof.guardian || '';
          prof.guardianContact = sp.guardian_contact || sp.guardianContact || prof.guardianContact || '';
          prof.coordinator = sp.teacher_name || sp.teacherName || prof.coordinator || '';
          prof.teacherAdviser = sp.teacher_name || sp.teacherName || prof.teacherAdviser || '';
          prof.companyAddress = sp.company_address || sp.companyAddress || prof.companyAddress || '';
          prof.industrySector = sp.industry_sector || sp.industrySector || sp.sector || prof.industrySector || '';
          prof.companyContact = sp.company_contact || sp.companyContact || sp.company_email || prof.companyContact || '';
          prof.workplaceSupervisor = sp.workplace_supervisor || sp.workplaceSupervisor || sp.supervisor_name || sp.supervisorName || sp.company_contact_person || sp.companyContactPerson || prof.workplaceSupervisor || '';
          prof.supervisorContact = sp.supervisor_contact || sp.supervisorContact || sp.supervisor_email || sp.supervisorEmail || sp.company_contact || sp.companyContact || prof.supervisorContact || '';
          prof.jobTitle = sp.job_title || sp.jobTitle || prof.jobTitle || '';
          prof.jobDescription = sp.job_description || sp.jobDescription || prof.jobDescription || '';
          // Strict database photo authority: student photo must come from their verified DB profile
          const dbPhoto = (sp.photo && !sp.photo.includes('TEST_') && (!sp.photo.startsWith('data:image') || sp.photo.length >= 100)) ? sp.photo : '';
          const dbFacePhoto = (sp.face_photo && !sp.face_photo.includes('TEST_') && (!sp.face_photo.startsWith('data:image') || sp.face_photo.length >= 100)) ? sp.face_photo : '';
          const hasDbPhoto = Boolean(dbPhoto || dbFacePhoto);
          let preferredPhoto = '';

          if (hasDbPhoto) {
            preferredPhoto = dbPhoto || dbFacePhoto;
          } else {
            // Student has NO photo or registered face in the database.
            // Force-clear any ghost or stale photo from past sessions/users.
            preferredPhoto = '';
            try {
              localStorage.removeItem(`capstone_student_face_${currentUser.username}`);
              localStorage.removeItem(`capstone_student_face_registered_${currentUser.username}`);
              const sKey = `capstone_student_profile_${currentUser.username}`;
              const curSaved = JSON.parse(localStorage.getItem(sKey) || '{}');
              if (curSaved.photo) {
                delete curSaved.photo;
                localStorage.setItem(sKey, JSON.stringify(curSaved));
              }
              if (window.__studentFaceInfoCache?.[currentUser.username]) {
                window.__studentFaceInfoCache[currentUser.username] = { registered: false, facePhoto: null };
              }
            } catch (e) {}
          }

          prof.photo = preferredPhoto;
          prof.facePhoto = dbFacePhoto;
          prof.face_photo = dbFacePhoto;
          currentUser.photo = preferredPhoto;
          currentUser.facePhoto = dbFacePhoto;
          currentUser.face_photo = dbFacePhoto;

          if (typeof window !== 'undefined') {
            window.__studentLiveProfile = Object.assign(
              { portal_username: currentUser.username, user_id: currentUser.id },
              sp,
              {
                photo: preferredPhoto || null,
                face_photo: dbFacePhoto || null,
                has_face_registered: dbFacePhoto ? 1 : 0
              }
            );

            // Synchronously update hero avatars and top navbar avatar if in DOM
            const defaultFallback = avatarDataUri(prof.fullName || currentUser.displayName, 160);
            const heroAvatar = document.getElementById('studentHeroAvatarImg');
            if (heroAvatar) {
              heroAvatar.src = preferredPhoto || defaultFallback;
            }
            const dashAvatar = document.getElementById('studentDashboardHeroAvatar');
            if (dashAvatar) {
              dashAvatar.src = preferredPhoto || defaultFallback;
            }
            if (typeof window.renderProfileMenu === 'function') {
              window.renderProfileMenu();
            }
          }
          if (sp.full_name) {
            currentUser.displayName = sp.full_name;
            currentUser.fullName = sp.full_name;
          }
        }
        if (currentUser.config?.sections?.Dashboard) {
          currentUser.config.sections.Dashboard.assignedIndustry = sp.company_assignment || sp.companyAssignment || '';
          currentUser.config.sections.Dashboard.assignedCoordinator = sp.teacher_name || sp.teacherName || '';
        }
        const comp = sp.company_assignment || sp.companyAssignment || '';
        const hasComp = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
        if (hasComp) {
          currentUser.companyAssignment = comp;
          currentUser.company = comp;
          currentUser.placement_status = 'assigned';
          currentUser.placementStatus = 'assigned';
          if (currentUser.config?.sections?.Profile) currentUser.config.sections.Profile.company = comp;
          if (currentUser.config?.sections?.Dashboard) currentUser.config.sections.Dashboard.assignedIndustry = comp;
        } else {
          currentUser.placement_status = 'unassigned';
          currentUser.placementStatus = 'unassigned';
        }
        window.currentUser = currentUser;
        try { sessionStorage.setItem('user', JSON.stringify(currentUser)); } catch (e) {}
        hasChanges = true;
      }

      if (dtrRes?.success) {
        if (dtrRes.data?.shiftEndTime) {
          currentUser.shiftEndTime = dtrRes.data.shiftEndTime;
          if (currentUser.config?.sections?.Profile) {
            currentUser.config.sections.Profile.shiftEndTime = dtrRes.data.shiftEndTime;
          }
        }
        if (dtrRes.data?.shiftStartTime) {
          currentUser.shiftStartTime = dtrRes.data.shiftStartTime;
          if (currentUser.config?.sections?.Profile) {
            currentUser.config.sections.Profile.shiftStartTime = dtrRes.data.shiftStartTime;
          }
        }
        if (Array.isArray(dtrRes.data?.records)) {
          studentState.attendanceRecords = dtrRes.data.records.map(r => ({
            id: r.id,
            date: r.date || r.shiftDate,
            shiftDate: r.shiftDate || r.date,
            timeIn: r.timeIn,
            timeOut: r.timeOut,
            amTimeIn: r.amTimeIn || null,
            amTimeOut: r.amTimeOut || null,
            pmTimeIn: r.pmTimeIn || null,
            pmTimeOut: r.pmTimeOut || null,
            hoursRendered: Number(r.hoursRendered) || 0,
            locationIn: r.locationIn,
            locationOut: r.locationOut,
            status: r.status,
            teacherStatus: r.teacherStatus,
            supervisorStatus: r.supervisorStatus || r.supervisor_status || 'pending',
            verified: Boolean(r.verified || String(r.teacherStatus || '').toLowerCase() === 'verified' || String(r.supervisorStatus || '').toLowerCase() === 'approved' || String(r.status || '').toLowerCase() === 'approved'),
            lateReason: r.lateReason || r.late_reason || r.reason || '',
            late_reason: r.lateReason || r.late_reason || r.reason || '',
            reason: r.lateReason || r.late_reason || r.reason || '',
            earlyLeave: Boolean(r.earlyLeave || r.early_leave),
            earlyLeaveReason: r.earlyLeaveReason || r.early_leave_reason || '',
            timeoutReason: r.timeoutReason || r.timeout_reason || '',
            timeout_reason: r.timeoutReason || r.timeout_reason || '',
            isAutoTimedOut: !!r.isAutoTimedOut,
            needsTimeoutReason: !!r.needsTimeoutReason,
            remarks: r.remarks || ''
          }));
        }

        const todayDateStr = (typeof window.getPhilippinesDateString === 'function')
          ? window.getPhilippinesDateString()
          : ((typeof window.getPhilippinesTime === 'function')
            ? (window.getPhilippinesTime().getFullYear() + '-' + String(window.getPhilippinesTime().getMonth() + 1).padStart(2, '0') + '-' + String(window.getPhilippinesTime().getDate()).padStart(2, '0'))
            : new Date().toISOString().split('T')[0]);

        const activeRecord = dtrRes.data?.activeSession ||
          (Array.isArray(dtrRes.data?.records) ? dtrRes.data.records.find(r =>
            String(r.status || '').toLowerCase() !== 'absent' &&
            (r.date === todayDateStr || r.shiftDate === todayDateStr) &&
            (r.timeIn || r.amTimeIn || r.pmTimeIn) &&
            !r.timeOut && !r.pmTimeOut
          ) : null);

        if (activeRecord) {
          studentState.openAttendance = {
            id: activeRecord.id,
            dbId: activeRecord.id,
            studentName: activeRecord.studentName || currentUser.displayName || currentUser.username,
            username: activeRecord.username || currentUser.username,
            companyName: activeRecord.companyName || currentUser.config?.sections?.Profile?.company || 'Company',
            date: activeRecord.date || activeRecord.shiftDate || todayDateStr,
            timeIn: activeRecord.timeIn,
            locationIn: activeRecord.locationIn || 'Tagoloan SHS',
            timeOut: null,
            hours: 0,
            hoursRendered: 0,
            verificationMethod: activeRecord.verificationMethod || 'facial_recognition',
            status: activeRecord.status || 'Present',
            reason: activeRecord.lateReason || activeRecord.reason || null,
            lateReason: activeRecord.lateReason || activeRecord.reason || null,
            verified: true,
            teacherStatus: activeRecord.teacherStatus || 'pending',
            supervisorStatus: activeRecord.supervisorStatus || 'pending'
          };
          saveStudentState();
        } else {
          studentState.openAttendance = null;
          saveStudentState();
        }
        hasChanges = true;
      }
      if (reportRes?.success && Array.isArray(reportRes.data)) {
        studentState.reports = reportRes.data.map(j => ({
          id: j.id,
          date: j.date,
          dayNumber: j.dayNumber || j.day_number || null,
          timeIn: j.timeIn,
          timeOut: j.timeOut,
          hoursRendered: Number(j.hoursRendered) || 0,
          activitySummary: j.tasksCompleted,
          tasksCompleted: j.tasksCompleted,
          skillsLearned: j.skillsApplied,
          problemsEncountered: j.problemsEncountered,
          solutionsApplied: j.solutionsApplied,
          reflection: j.reflection,
          supervisorRemarks: j.supervisorRemarks,
          teacherRemarks: j.teacherRemarks,
          status: j.status,
          attachments: typeof j.photoAttachments === 'string' && j.photoAttachments.startsWith('[') ? JSON.parse(j.photoAttachments) : (j.photoAttachments ? [j.photoAttachments] : [])
        }));
        saveStudentState(currentUser);
        hasChanges = true;
      }
      if (Array.isArray(filesRes)) {
        window.studentFiles = filesRes;
        hasChanges = true;
      }
      if (evalRes?.success) {
        window.studentLiveEvaluation = (Array.isArray(evalRes.data) && evalRes.data.length > 0) ? evalRes.data[0] : null;
        hasChanges = true;
      }
      if (currentUser?.role === 'student' && (currentSection === 'Dashboard' || currentSection === 'Attendance')) {
        checkStudentLateStatus();
      }
      if (hasChanges && currentUser?.role === 'student' && currentSection === section) {
        if (section === 'Digital Portfolio') {
          const nextPortfolioSnap = getPortfolioSnapshot();
          if (nextPortfolioSnap === prevPortfolioSnap) {
            return;
          }
          if (document.activeElement?.id === 'studentInlineReflectionText') {
            return;
          }
        }
        if (isStudentJournalFormActive()) {
          if (typeof window.__refreshStudentJournalAttendance === 'function') {
            window.__refreshStudentJournalAttendance();
          }
          return;
        }
        if (typeof window.renderNav === 'function') {
          window.renderNav();
        }
        window.__studentCurrentDay = getCurrentImmersionDay(studentState.attendanceRecords, studentState.reports);
        renderStudentWorkspace(currentUser, section, false);
      }
    }).catch(() => {
      isStudentSyncing = false;
    });
  }

  const activeModuleView = studentState.moduleViews[section] || (
    (section === 'Daily Learning Journal' || section === 'Accomplishment Report' || section === 'Reports') ? 'management' :
    section === 'Attendance' ? 'log' :
    (section === 'Evaluations' || section === 'Evaluation') ? 'all' :
    section === 'Digital Portfolio' ? 'overview' :
    (Array.isArray(sectionInfo.subnav) && sectionInfo.subnav.length ? sectionInfo.subnav[0].id : 'overview')
  );
  const hasSubnav = Array.isArray(sectionInfo.subnav) && sectionInfo.subnav.length > 1 && section !== 'Evaluations' && section !== 'Evaluation';
  const moduleSubnav = hasSubnav ? `
    <div class="student-module-nav" role="tablist" aria-label="${sanitizeHTML(section)} module navigation">
      ${sectionInfo.subnav.map((item) => `
        <button class="student-module-nav-pill ${item.id === activeModuleView ? 'active' : ''}" type="button" onclick="window.changeStudentModuleView('${section}', '${item.id}')">${sanitizeHTML(item.label)}</button>
      `).join('')}
    </div>
  ` : '';

  let html = (section === 'Dashboard' || !sectionInfo.intro) ? '' : `<p class="section-intro">${sanitizeHTML(sectionInfo.intro)}</p>`;
  html += (section === 'Daily Learning Journal' || section === 'Accomplishment Report' || section === 'Reports') ? '' : moduleSubnav;

  let activeFiles = window.studentFiles;
  if (!Array.isArray(activeFiles) || !activeFiles.length) {
    try {
      const raw = localStorage.getItem(`student_${currentUser?.username}_files`);
      if (raw) activeFiles = JSON.parse(raw);
    } catch (e) {}
  }
  if (!Array.isArray(activeFiles)) activeFiles = [];
  if (!Array.isArray(window.studentFiles) || !window.studentFiles.length) {
    window.studentFiles = activeFiles;
  }

  const ctx = {
    currentUser,
    currentSection,
    sectionInfo,
    moduleSubnav,
    files: activeFiles,
    studentAttendanceRecords: studentState.attendanceRecords,
    studentReports: studentState.reports,
    studentOpenAttendance: studentState.openAttendance,
    studentModuleViews: studentState.moduleViews,
    studentJournalView: studentState.journalView,
    studentJournalDraft: studentState.journalDraft,
    studentJournalEditId: studentState.journalEditId,
    studentJournalSearch: studentState.journalSearch,
    studentJournalStatusFilter: studentState.journalStatusFilter,
    studentJournalDateFilter: studentState.journalDateFilter,
    studentJournalSort: studentState.journalSort,
    studentJournalPage: studentState.journalPage,
    studentDocumentQuery: studentState.documentQuery,
    studentDocumentStatusFilter: studentState.documentStatusFilter,
    studentDocumentSort: studentState.documentSort,
    studentDocumentPage: studentState.documentPage,
    studentAttendanceQuery: studentState.attendanceQuery,
    studentAttendanceStatusFilter: studentState.attendanceStatusFilter,
    studentAttendanceSort: studentState.attendanceSort,
    studentAttendancePage: studentState.attendancePage
  };

  const allReqsApproved = areAllRequirementsApproved(activeFiles);
  const currentImmersionDay = getCurrentImmersionDay(studentState.attendanceRecords, studentState.reports);
  window.__studentCurrentDay = currentImmersionDay;

  // STRICT REQUIREMENT GATING:
  // All pre-immersion documents must be approved by the teacher before student can access the system.
  // Profile is explicitly accessible even without requirements so the student can fill out the Student Information Sheet.
  const isDocSection = section === 'Requirements & Documents' || section === 'Requirements' || section === 'Documents';
  const isAllowedBeforeDocs = isDocSection || ['Dashboard', 'Profile', 'Help / Guidelines', 'Announcements', 'Notifications', 'Settings'].includes(section);

  if (!allReqsApproved && !isAllowedBeforeDocs) {
    const docSummary = getDocumentSummary(window.studentFiles || []);
    const approvedDocs = docSummary.filter(d => d.status === 'approved');
    const approvedCount = approvedDocs.length;
    const totalCount = docSummary.length || 9;
    const pendingDocs = docSummary.filter(d => d.status !== 'approved');

    html = `
      <div class="module-shell">
        <section style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:32px 28px; box-shadow:0 4px 16px rgba(15,23,42,0.06); max-width:850px; margin:20px auto; border-top:5px solid #64748b;">
          <div style="display:flex; align-items:center; gap:16px; margin-bottom:20px;">
            <div style="width:56px; height:56px; border-radius:12px; background:#f8fafc; color:#64748b; display:flex; align-items:center; justify-content:center; font-size:26px; border:2px solid #cbd5e1; flex-shrink:0;">
              <i class="fa-solid fa-lock"></i>
            </div>
            <div>
              <span class="student-badge student-badge-secondary" style="font-size:13.5px; font-weight:700; text-transform:uppercase; background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;">Pre-Immersion Clearance Required</span>
              <h3 style="margin:4px 0 2px 0; font-size:20px; font-weight:800; color:#0f172a;">Teacher Approval Required to Unlock System</h3>
              <p style="margin:0; font-size:15px; color:#64748b;">
                Per DepEd Work Immersion guidelines, all mandatory pre-immersion requirements must be submitted and approved by your Teacher Coordinator before you can access Attendance, Reports, Digital Portfolio, Evaluations, and other portal sections.
              </p>
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px 20px; margin-bottom:24px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <strong style="color:#1e3a5f; font-size:15.5px;">Teacher Approval Progress</strong>
              <span style="font-weight:700; color:#475569; font-size:16px;">${approvedCount} of ${totalCount} Approved</span>
            </div>
            <div style="background:#e2e8f0; height:8px; border-radius:999px; overflow:hidden;">
              <div style="background:${approvedCount === totalCount ? '#10b981' : '#64748b'}; height:100%; width:${Math.round((approvedCount / totalCount) * 100)}%;"></div>
            </div>
          </div>

          <div style="margin-bottom:24px;">
            <h5 style="margin:0 0 10px 0; font-size:15.5px; font-weight:700; color:#334155;">Requirements Awaiting Review / Approval (${pendingDocs.length}):</h5>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:10px;">
              ${pendingDocs.map(d => {
                const isUnderReview = d.uploaded && d.status !== 'rejected';
                const isRejected = d.status === 'rejected' || d.status === 'returned';
                const badgeColor = isUnderReview ? '#f59e0b' : isRejected ? '#ef4444' : '#64748b';
                const badgeBg = isUnderReview ? '#fffbeb' : isRejected ? '#fef2f2' : '#f8fafc';
                const borderCol = isUnderReview ? '#fde68a' : isRejected ? '#fecaca' : '#e2e8f0';
                const statusTxt = isUnderReview ? 'Under Teacher Review' : isRejected ? 'Returned / Revision' : 'Pending Upload';
                const iconCls = isUnderReview ? 'fa-clock' : isRejected ? 'fa-circle-exclamation' : 'fa-cloud-arrow-up';

                return `
                <div style="background:${badgeBg}; border:1px solid ${borderCol}; border-radius:8px; padding:10px 14px; display:flex; flex-direction:column; gap:4px; font-size:14.5px;">
                  <div style="display:flex; align-items:center; gap:8px;">
                    <i class="fa-solid ${iconCls}" style="color:${badgeColor}; font-size:15.5px;"></i>
                    <strong style="color:#1e293b; font-size:14.5px;">${sanitizeHTML(d.name)}</strong>
                  </div>
                  <span style="font-size:13px; font-weight:600; color:${badgeColor}; margin-left:22px;">${statusTxt}</span>
                </div>
                `;
              }).join('')}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; border-top:1px solid #e2e8f0; padding-top:20px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <button class="btn btn-primary" type="button" onclick="window.navigateStudentSection('Requirements &amp; Documents')" style="background:#1e3a5f; padding:10px 20px; font-weight:700; font-size:14.5px; display:inline-flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-folder-open"></i> Go to Requirements &amp; Documents
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateStudentSection('Profile')" style="padding:10px 18px; font-weight:600; font-size:14.5px; display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-id-card"></i> Student Information Sheet
              </button>
            </div>
            <span style="font-size:14px; color:#64748b;">
              <i class="fa-solid fa-circle-info" style="margin-right:4px;"></i> Full portal access is automatically granted once your teacher coordinator approves all mandatory documents.
            </span>
          </div>
        </section>
      </div>
    `;
    workspaceContent.innerHTML = html;
    bindStudentWorkspaceEvents(section, currentUser);
    return;
  }

  // STRICT DEPLOYMENT GATING:
  // Student must be assigned and deployed to an accredited partner company before accessing immersion modules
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

  if (isUndeployed && !isAllowedBeforeDocs) {
    html = `
      <div class="module-shell">
        <section style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:32px 28px; box-shadow:0 4px 16px rgba(15,23,42,0.06); max-width:850px; margin:20px auto; border-top:5px solid #d97706;">
          <div style="display:flex; align-items:center; gap:16px; margin-bottom:20px;">
            <div style="width:56px; height:56px; border-radius:12px; background:#fffbeb; color:#d97706; display:flex; align-items:center; justify-content:center; font-size:26px; border:2px solid #fde68a; flex-shrink:0;">
              <i class="fa-solid fa-lock"></i>
            </div>
            <div>
              <span class="student-badge student-badge-secondary" style="font-size:13.5px; font-weight:700; text-transform:uppercase; background:#fffbeb; color:#92400e; border:1px solid #fde68a;">Company Deployment Required</span>
              <h3 style="margin:4px 0 2px 0; font-size:20px; font-weight:800; color:#0f172a;">Deployment Required to Unlock Section</h3>
              <p style="margin:0; font-size:15px; color:#64748b;">
                Per DepEd Work Immersion guidelines, you must be assigned and deployed to an accredited partner company by your Teacher Coordinator before accessing Attendance, Reports, Digital Portfolio, and other immersion modules.
              </p>
            </div>
          </div>

          <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:16px 20px; margin-bottom:24px; color:#92400e; font-size:15px;">
            <div style="display:flex; align-items:flex-start; gap:10px;">
              <i class="fa-solid fa-triangle-exclamation" style="font-size:18px; color:#d97706; margin-top:2px;"></i>
              <div>
                <strong>Status: Undeployed / Placement Pending</strong>
                <p style="margin:4px 0 0 0; font-size:14.5px; color:#78350f;">
                  Your pre-immersion requirements are clear, but your partner company placement has not been assigned yet. Please contact your Work Immersion Teacher Coordinator.
                </p>
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; border-top:1px solid #e2e8f0; padding-top:20px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <button class="btn btn-primary" type="button" onclick="window.navigateStudentSection('Dashboard')" style="background:#1e3a5f; padding:10px 20px; font-weight:700; font-size:14.5px; display:inline-flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-gauge"></i> Return to Dashboard
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateStudentSection('Profile')" style="padding:10px 18px; font-weight:600; font-size:14.5px; display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-id-card"></i> Student Information Sheet
              </button>
            </div>
            <span style="font-size:14px; color:#64748b;">
              <i class="fa-solid fa-circle-info" style="margin-right:4px;"></i> Access unlocks automatically once your Teacher assigns your partner company.
            </span>
          </div>
        </section>
      </div>
    `;
    workspaceContent.innerHTML = html;
    bindStudentWorkspaceEvents(section, currentUser);
    return;
  }

  switch (section) {
    case 'Dashboard':
      html += renderStudentDashboard(ctx);
      break;
    case 'Executive Overview':
      html += renderStudentExecutiveOverview(ctx);
      break;
    case 'Profile':
      html += renderStudentProfile(ctx);
      break;
    case 'Requirements & Documents':
    case 'Requirements':
    case 'Documents':
      html += renderStudentDocuments(ctx);
      break;
    case 'Attendance':
      html += renderStudentAttendance(ctx);
      break;
    case 'Daily Learning Journal':
    case 'Accomplishment Report':
    case 'Reports':
      html += renderStudentReports(ctx);
      break;
    case 'Progress':
      html += renderStudentProgress(ctx);
      break;
    case 'Digital Portfolio':
      html += renderStudentDigitalPortfolio(ctx);
      break;
    case 'Evaluations':
    case 'Evaluation':
      html += renderStudentDashboard(ctx);
      break;
    case 'Certificate':
      html += renderStudentCertificate(ctx);
      break;
    case 'Announcements':
      html += renderStudentAnnouncements(ctx);
      break;
    case 'Notifications':
      html += renderStudentNotifications(ctx);
      break;
    case 'Settings':
      html += renderStudentSettings(ctx);
      break;
    case 'Help / Guidelines':
    case 'Help':
    case 'Guidelines':
      html += renderStudentHelp(ctx);
      break;
    default:
      html += '<p class="text-slate-500">Section not available.</p>';
      break;
  }

  workspaceContent.innerHTML = html;
  bindStudentWorkspaceEvents(section, currentUser);
}

function bindStudentWorkspaceEvents(section, currentUser) {
  if (section === 'Documents' || section === 'Requirements & Documents' || section === 'Requirements') {
    const searchInput = document.getElementById('studentDocumentSearch');
    const statusSelect = document.getElementById('studentDocumentStatus');
    const sortSelect = document.getElementById('studentDocumentSort');

    if (searchInput) {
      searchInput.addEventListener('input', (event) => {
        const val = event.target.value;
        const cursor = event.target.selectionStart;
        studentState.documentQuery = val;
        studentState.documentPage = 1;
        renderStudentWorkspace(false);
        const nextInput = document.getElementById('studentDocumentSearch');
        if (nextInput) {
          nextInput.focus();
          try {
            nextInput.setSelectionRange(cursor, cursor);
          } catch (e) {}
        }
      });
    }

    if (statusSelect) {
      statusSelect.addEventListener('change', (event) => {
        studentState.documentStatusFilter = event.target.value;
        studentState.documentPage = 1;
        renderStudentWorkspace(false);
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', (event) => {
        studentState.documentSort = event.target.value;
        studentState.documentPage = 1;
        renderStudentWorkspace(false);
      });
    }
  }

  if (section === 'Daily Learning Journal' || section === 'Accomplishment Report' || section === 'Reports') {
    if (studentState.journalView === 'management') {
      const searchInput = document.getElementById('studentJournalSearch');
      const statusSelect = document.getElementById('studentJournalStatus');
      const dateInput = document.getElementById('studentJournalDate');
      const sortSelect = document.getElementById('studentJournalSort');

      if (searchInput) {
        searchInput.addEventListener('input', (event) => {
          const val = event.target.value;
          const cursor = event.target.selectionStart;
          studentState.journalSearch = val;
          studentState.journalPage = 1;
          renderStudentWorkspace(false);
          const nextInput = document.getElementById('studentJournalSearch');
          if (nextInput) {
            nextInput.focus();
            try {
              nextInput.setSelectionRange(cursor, cursor);
            } catch (e) {}
          }
        });
      }

      if (statusSelect) {
        statusSelect.addEventListener('change', (event) => {
          studentState.journalStatusFilter = event.target.value;
          studentState.journalPage = 1;
          renderStudentWorkspace(false);
        });
      }

      if (dateInput) {
        dateInput.addEventListener('change', (event) => {
          studentState.journalDateFilter = event.target.value;
          studentState.journalPage = 1;
          renderStudentWorkspace(false);
        });
      }

      if (sortSelect) {
        sortSelect.addEventListener('change', (event) => {
          studentState.journalSort = event.target.value;
          studentState.journalPage = 1;
          renderStudentWorkspace(false);
        });
      }
    }

    if (studentState.journalView === 'add') {
      const dateInput = document.getElementById('journalDate');
      const timeInInput = document.getElementById('journalTimeIn');
      const timeOutInput = document.getElementById('journalTimeOut');
      const hoursInput = document.getElementById('journalHoursRendered');
      const form = document.getElementById('studentJournalForm');

      const updateJournalHours = (manualEdit = false) => {
        if (!hoursInput) return;
        if (manualEdit) {
          delete hoursInput.dataset.autofilled;
        }
        hoursInput.value = String(getHoursFromRange(timeInInput?.value || '', timeOutInput?.value || ''));
      };

      const updateFromAttendance = (selectedDate) => {
        if (!selectedDate) return;
        const shiftInfo = resolveAttendanceShiftInfo(studentState.attendanceRecords, studentState.openAttendance, selectedDate);
        const helperNote = document.getElementById('journalAttendanceShiftHelper');

        if (shiftInfo.isShiftFinished) {
          if (timeInInput && (!timeInInput.value || timeInInput.dataset.autofilled === '1')) {
            timeInInput.value = shiftInfo.timeIn;
            timeInInput.dataset.autofilled = '1';
          }
          if (timeOutInput && (!timeOutInput.value || timeOutInput.dataset.autofilled === '1')) {
            timeOutInput.value = shiftInfo.timeOut;
            timeOutInput.dataset.autofilled = '1';
          }
          if (hoursInput) {
            if (timeInInput?.dataset.autofilled === '1' && timeOutInput?.dataset.autofilled === '1' && shiftInfo.hoursRendered > 0) {
              hoursInput.value = String(shiftInfo.hoursRendered);
              hoursInput.dataset.autofilled = '1';
            } else {
              updateJournalHours(false);
            }
          }
          if (helperNote) {
            helperNote.style.color = '#16a34a';
            helperNote.style.background = '#f0fdf4';
            helperNote.style.border = '1px solid #bbf7d0';
            helperNote.innerHTML = '<i class="fa-solid fa-circle-check" style="color:#16a34a;"></i><span>Shift completed for this date: Time In, Time Out, and Hours Rendered have been auto-populated from your attendance record.</span>';
          }
        } else if (shiftInfo.isClockedIn) {
          if (timeInInput && (!timeInInput.value || timeInInput.dataset.autofilled === '1')) {
            timeInInput.value = shiftInfo.timeIn;
            timeInInput.dataset.autofilled = '1';
          }
          if (timeOutInput && timeOutInput.dataset.autofilled === '1') {
            timeOutInput.value = '';
            delete timeOutInput.dataset.autofilled;
          }
          if (hoursInput && (!timeOutInput?.value || hoursInput.dataset.autofilled === '1')) {
            hoursInput.value = timeOutInput?.value ? String(getHoursFromRange(timeInInput?.value || '', timeOutInput.value)) : '0';
            if (!timeOutInput?.value) hoursInput.dataset.autofilled = '1';
          }
          if (helperNote) {
            helperNote.style.color = '#1d4ed8';
            helperNote.style.background = '#eff6ff';
            helperNote.style.border = '1px solid #bfdbfe';
            helperNote.innerHTML = `<i class="fa-solid fa-clock" style="color:#1d4ed8;"></i><span>Timed in at ${formatTime(shiftInfo.timeIn)} for this date. Time Out and Hours Rendered will auto-populate once you Time Out.</span>`;
          }
        } else {
          if (timeInInput && timeInInput.dataset.autofilled === '1') {
            timeInInput.value = '';
            delete timeInInput.dataset.autofilled;
          }
          if (timeOutInput && timeOutInput.dataset.autofilled === '1') {
            timeOutInput.value = '';
            delete timeOutInput.dataset.autofilled;
          }
          if (hoursInput && (!timeInInput?.value || !timeOutInput?.value || hoursInput.dataset.autofilled === '1')) {
            hoursInput.value = (timeInInput?.value && timeOutInput?.value)
              ? String(getHoursFromRange(timeInInput.value, timeOutInput.value))
              : '0';
            delete hoursInput.dataset.autofilled;
          }
          if (helperNote) {
            helperNote.style.color = '#64748b';
            helperNote.style.background = '#f8fafc';
            helperNote.style.border = '1px solid #e2e8f0';
            helperNote.innerHTML = '<i class="fa-solid fa-clock" style="color:#64748b;"></i><span>Time In, Time Out, and Hours Rendered will automatically populate from your attendance record.</span>';
          }
        }
      };

      if (dateInput) {
        dateInput.addEventListener('change', (e) => updateFromAttendance(e.target.value));
        updateFromAttendance(dateInput.value);
      }

      if (typeof window !== 'undefined') {
        window.__refreshStudentJournalAttendance = () => {
          if (dateInput) updateFromAttendance(dateInput.value);
        };
      }

      const syncLiveDraft = () => {
        const base = (studentState.journalDraft && typeof studentState.journalDraft === 'object')
          ? studentState.journalDraft
          : {};
        const nextDate = dateInput?.value || getLocalDateYYYYMMDD();
        const nextIn = timeInInput?.value || '';
        const nextOut = timeOutInput?.value || '';
        const nextHours = Number(hoursInput?.value || 0) || getHoursFromRange(nextIn, nextOut);
        studentState.journalDraft = {
          ...base,
          id: studentState.journalEditId || base.id || null,
          date: nextDate,
          timeIn: nextIn,
          timeOut: nextOut,
          timeInAutofilled: timeInInput?.dataset.autofilled === '1',
          timeOutAutofilled: timeOutInput?.dataset.autofilled === '1',
          hoursRendered: nextHours,
          activitySummary: document.getElementById('journalActivity')?.value || '',
          dailyActivity: document.getElementById('journalActivity')?.value || '',
          skillsLearned: document.getElementById('journalSkills')?.value || '',
          problemsEncountered: document.getElementById('journalProblems')?.value || '',
          solutionsApplied: document.getElementById('journalSolutions')?.value || '',
          reflection: document.getElementById('journalReflection')?.value || ''
        };
      };

      [
        dateInput,
        timeInInput,
        timeOutInput,
        document.getElementById('journalActivity'),
        document.getElementById('journalSkills'),
        document.getElementById('journalProblems'),
        document.getElementById('journalSolutions'),
        document.getElementById('journalReflection')
      ].forEach((fieldEl) => {
        if (!fieldEl) return;
        fieldEl.addEventListener('input', syncLiveDraft);
        fieldEl.addEventListener('change', syncLiveDraft);
      });

      [timeInInput, timeOutInput].forEach((input) => {
        if (input) {
          input.addEventListener('change', () => {
            delete input.dataset.autofilled;
            updateJournalHours(true);
            syncLiveDraft();
          });
          input.addEventListener('input', () => {
            delete input.dataset.autofilled;
            updateJournalHours(true);
            syncLiveDraft();
          });
        }
      });

      if (form) {
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          window.handleStudentJournalSubmit(event);
        });
      }
    }
  }

  if (section === 'Attendance') {
    const searchInput = document.getElementById('studentAttendanceSearch');
    const statusSelect = document.getElementById('studentAttendanceStatus');
    const sortSelect = document.getElementById('studentAttendanceSort');

    if (searchInput) {
      searchInput.addEventListener('input', (event) => {
        const val = event.target.value;
        const cursor = event.target.selectionStart;
        studentState.attendanceQuery = val;
        studentState.attendancePage = 1;
        renderStudentWorkspace(false);
        const nextInput = document.getElementById('studentAttendanceSearch');
        if (nextInput) {
          nextInput.focus();
          try {
            nextInput.setSelectionRange(cursor, cursor);
          } catch (e) {}
        }
      });
    }

    if (statusSelect) {
      statusSelect.addEventListener('change', (event) => {
        studentState.attendanceStatusFilter = event.target.value;
        studentState.attendancePage = 1;
        renderStudentWorkspace(false);
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', (event) => {
        studentState.attendanceSort = event.target.value;
        studentState.attendancePage = 1;
        renderStudentWorkspace(false);
      });
    }
  }

  if (section === 'Settings') {
    const faceBadge = document.getElementById('faceRegStatusBadge');
    const registerFaceBtn = document.getElementById('registerFaceBtn');

    if (currentUser?.username) {
      getStudentFaceInfo(currentUser.username).then(res => {
        if (!faceBadge) return;
        const isReg = res?.success && res?.data?.registered;
        faceBadge.className = `student-badge ${isReg ? 'student-badge-success' : 'student-badge-warning'}`;
        faceBadge.textContent = isReg ? 'Registered' : 'Not Registered';
      }).catch(() => {
        if (faceBadge) {
          faceBadge.className = 'student-badge student-badge-warning';
          faceBadge.textContent = 'Not Registered';
        }
      });
    }

    if (registerFaceBtn) {
      registerFaceBtn.addEventListener('click', () => {
        const sProfileId = Number(currentUser.config?.sections?.Profile?.id || currentUser.studentProfileId || currentUser.studentId || (typeof window !== 'undefined' && window.__studentLiveProfile?.id) || 0);
        const studentObj = {
          id: sProfileId,
          studentId: sProfileId,
          fullName: currentUser.fullName || currentUser.displayName || currentUser.username,
          studentName: currentUser.fullName || currentUser.displayName || currentUser.username,
          lrn: currentUser.config?.sections?.Profile?.lrn || '',
          email: currentUser.email || '',
          username: currentUser.username
        };
        openFaceRegistrationModal({
          student: studentObj,
          currentUser,
          registeredBy: 'student',
          onRegistered: () => {
            showToast('Face registered successfully. You can now use Face Capture for attendance time-in.', 'success');
            if (typeof renderStudentWorkspace === 'function') {
              renderStudentWorkspace(false);
            } else if (window.renderWorkspace) {
              window.renderWorkspace();
            }
          }
        });
      });
    }

    const pwdForm = document.getElementById('studentPasswordForm');
    if (pwdForm) {
      pwdForm.addEventListener('submit', (e) => {
        window.handleStudentPasswordSubmit(e);
      });
    }

    const prefMap = {
      settingDocApproved: 'docApproved',
      settingAttendanceReminder: 'attendanceReminder',
      settingEvaluations: 'evaluations',
      settingCompanyChange: 'companyChange',
      settingAnnouncements: 'announcements'
    };

    Object.keys(prefMap).forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', () => {
          const settingsKey = getStudentStorageKey(currentUser.username, 'settings');
          const currentSettings = JSON.parse(localStorage.getItem(settingsKey) || '{}');
          currentSettings[prefMap[id]] = el.checked;
          localStorage.setItem(settingsKey, JSON.stringify(currentSettings));
          showToast('Notification preference updated.', 'info');
        });
      }
    });
  }
}

window.changeStudentModuleView = function(section, viewId) {
  if (!section) return;
  const cleanSection = String(section).replace(/&amp;/g, '&');
  if (!studentState.moduleViews) studentState.moduleViews = {};
  studentState.moduleViews[cleanSection] = viewId;

  if (cleanSection === 'Accomplishment Report' || cleanSection === 'Reports') {
    studentState.journalView = viewId;
  }

  saveStudentState();

  if (typeof window.navigateToSection === 'function' && window.currentSection !== cleanSection) {
    window.navigateToSection(cleanSection);
  } else {
    window.currentSection = cleanSection;
    if (typeof renderStudentWorkspace === 'function') {
      renderStudentWorkspace(window.currentUser, cleanSection, false);
    } else if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  }
};

if (typeof window !== 'undefined') {
  window.renderStudentWorkspace = renderStudentWorkspace;
  window.isStudentJournalFormActive = isStudentJournalFormActive;
}

export { renderStudentWorkspace };

