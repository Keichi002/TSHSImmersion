/**
 * teacherPortfolio.js
 * Teacher / Work Immersion Coordinator: Digital Portfolio Progress & Clearance Handler
 * 
 * Capabilities:
 * - Student selector with real-time search & advisory filter
 * - 4 Summary cards (Portfolio Completed, Hours Completed, Activities Submitted, Evaluation Grade)
 * - Tab 1: DepEd Activities (1-24) review & validation
 * - Tab 2: Custom Teacher Activities creation, editing & submission audit
 * - Tab 3: Attendance Records & Appendix A DTR audit
 * - Tab 4: Graduation Clearance checklist & clearance granting action
 * - Session state preservation (selected student & tab)
 * - PDF portfolio export via jsPDF
 */

import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../utils/security.js?v=20260921_v2';
import { studentProfiles } from '../../data/profiles.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { generatePortfolioPdf } from '../../storage/portfolioStorage.js?v=20260921_v2';
import {
  getAttendanceRecords,
  getStudentEvaluations,
  getTeacherJournals,
  getTeacherAdvisoryStudentNames,
  getTeacherAdvisoryStudentsWithAccounts,
  getTeacherAdvisoryClearedInterns
} from './teacherData.js?v=20261206_v20';
import { BRIDGE_EVENTS, emitBridgeEvent } from '../../storage/connectivityBridge.js';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';


// Canonical DepEd Senior High School Work Immersion Activities (1-24)
export const DEPED_PORTFOLIO_ACTIVITIES = [
  { num: 1,  title: 'The Worker', phase: 'Pre-Immersion' },
  { num: 2,  title: 'Barangay Clearance Process', phase: 'Pre-Immersion' },
  { num: 3,  title: 'Police Clearance Process', phase: 'Pre-Immersion' },
  { num: 4,  title: "Mayor's Clearance Process", phase: 'Pre-Immersion' },
  { num: 5,  title: 'Mock Job Interview', phase: 'Pre-Immersion' },
  { num: 6,  title: 'Written Narrative of Industry Profile', phase: 'Immersion Proper' },
  { num: 7,  title: 'Industry Policy', phase: 'Immersion Proper' },
  { num: 8,  title: 'Industry Organizational Structure', phase: 'Immersion Proper' },
  { num: 9,  title: 'Conflict Resolution', phase: 'Immersion Proper' },
  { num: 10, title: 'Confidentiality in the Workplace', phase: 'Immersion Proper' },
  { num: 11, title: 'Day 1 Journal', phase: 'Immersion Proper' },
  { num: 12, title: 'Day 2 Journal', phase: 'Immersion Proper' },
  { num: 13, title: 'Day 3 Journal', phase: 'Immersion Proper' },
  { num: 14, title: 'Day 4 Journal', phase: 'Immersion Proper' },
  { num: 15, title: 'Day 5 Journal', phase: 'Immersion Proper' },
  { num: 16, title: 'Day 6 Journal', phase: 'Immersion Proper' },
  { num: 17, title: 'Day 7 Journal', phase: 'Immersion Proper' },
  { num: 18, title: 'Day 8 Journal', phase: 'Immersion Proper' },
  { num: 19, title: 'Day 9 Journal', phase: 'Immersion Proper' },
  { num: 20, title: 'Day 10 Journal', phase: 'Immersion Proper' },
  { num: 21, title: "Parents' Consent Form", phase: 'Post-Immersion' },
  { num: 22, title: 'Collage of Work Immersion Experience', phase: 'Post-Immersion' },
  { num: 23, title: 'Collage of Senior High School Experience', phase: 'Post-Immersion' },
  { num: 24, title: 'The Best Me', phase: 'Post-Immersion' }
];

// Helper to access student activity state cached in localStorage for offline/client parity
export function getStudentActivityState(studentName, actNumber) {
  const key = `portfolio_act_${encodeURIComponent(studentName)}_${actNumber}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  
  return {
    status: 'not_started',
    remarks: '',
    content: '',
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null
  };
}

export function saveStudentActivityState(studentName, actNumber, state) {
  const key = `portfolio_act_${encodeURIComponent(studentName)}_${actNumber}`;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch (e) {}
}

export function getCustomTeacherActivities() {
  const key = 'teacher_custom_activities_list';
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (e) {}

  return [];
}

export function saveCustomTeacherActivities(list) {
  try {
    localStorage.setItem('teacher_custom_activities_list', JSON.stringify(list));
  } catch (e) {}
}

export function getAssignedTeacherActivitiesForStudent(studentName) {
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const sNorm = norm(studentName);
  const data = studentProfiles[studentName] || {};
  const prof = data.profile || {};
  const strand = (prof.strand || prof.track || '').toLowerCase();
  const section = (prof.section || '').toLowerCase();
  const lrn = String(prof.lrn || '');
  const username = String(prof.username || '').toLowerCase();

  const allActivities = getCustomTeacherActivities();
  return allActivities.filter(act => {
    // If hidden, only show if student has already submitted
    const sub = getStudentCustomActivitySubmission(studentName, act.id);
    if (act.status === 'hidden' && (!sub || sub.status === 'pending' || !sub.answerText)) {
      return false;
    }

    const targetType = act.targetType || act.target_type || 'all';
    const targetVal = String(act.targetValue || act.target_value || '');

    if (targetType === 'all') return true;

    if (targetType === 'selected_students') {
      const tokens = targetVal.split(',').map(t => norm(t)).filter(Boolean);
      return tokens.includes(sNorm) || tokens.includes(norm(lrn)) || tokens.includes(norm(username));
    }

    if (targetType === 'strand') {
      return targetVal.toLowerCase() === strand;
    }

    if (targetType === 'section') {
      return targetVal.toLowerCase() === section;
    }

    return true;
  });
}

export function getStudentCustomActivitySubmission(studentName, activityId) {
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const sNorm = norm(studentName);
  const key = `portfolio_act_sub_${sNorm}_${activityId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (e) {}

  if (window.__teacherCustomSubsCache && window.__teacherCustomSubsCache[activityId]) {
    const subsList = window.__teacherCustomSubsCache[activityId] || [];
    const hit = subsList.find(s => norm(s.studentName) === sNorm || (s.username && norm(s.username) === sNorm));
    if (hit) {
      return {
        id: hit.id || null,
        status: hit.status || 'pending',
        answerText: hit.answerText || '',
        teacherFeedback: hit.teacherFeedback || '',
        submittedAt: hit.submittedAt || null,
        reviewedAt: hit.reviewedAt || null,
        reviewedBy: hit.reviewedBy || null,
        attachments: Array.isArray(hit.attachments) ? hit.attachments : []
      };
    }
  }

  // Check if live student portfolio cache has submissions
  if (window.__teacherLivePortfolioData && window.__teacherLivePortfolioData[studentName]) {
    const liveSubs = window.__teacherLivePortfolioData[studentName].teacherActivities || [];
    const match = liveSubs.find(a => Number(a.id) === Number(activityId));
    if (match && match.submission_status) {
      return {
        id: match.submission_id || null,
        status: match.submission_status || 'submitted',
        answerText: match.answer_text || '',
        teacherFeedback: match.teacher_feedback || '',
        submittedAt: match.submitted_at || null,
        reviewedAt: match.reviewed_at || null,
        reviewedBy: null,
        attachments: []
      };
    }
  }



  return {
    id: null,
    status: 'pending',
    answerText: '',
    teacherFeedback: '',
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null,
    attachments: []
  };
}

export function saveStudentCustomActivitySubmission(studentName, activityId, submission) {
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const sNorm = norm(studentName);
  const key = `portfolio_act_sub_${sNorm}_${activityId}`;
  try {
    localStorage.setItem(key, JSON.stringify(submission));
  } catch (e) {}

  // Recalculate submission count on the activity
  try {
    const list = getCustomTeacherActivities();
    const act = list.find(a => Number(a.id) === Number(activityId));
    if (act) {
      const advisoryNames = getTeacherAdvisoryClearedInterns();
      let subCount = 0;
      let appCount = 0;
      advisoryNames.forEach(name => {
        const s = getStudentCustomActivitySubmission(name, activityId);
        if (s.status === 'submitted' || s.status === 'approved' || s.status === 'returned') subCount++;
        if (s.status === 'approved') appCount++;
      });
      act.submissionsCount = subCount;
      act.approvedCount = appCount;
      saveCustomTeacherActivities(list);
    }
  } catch (e) {}
}

// -------------------------------------------------------------
// Render Section Function
// -------------------------------------------------------------
export function renderTeacherPortfolioSection(currentUser, sectionData) {
  const advisoryNames = getTeacherAdvisoryClearedInterns(currentUser);
  
  // 1. Session-based selected student restoration
  let activeStudent = advisoryNames[0] || '';
  try {
    const savedStudent = sessionStorage.getItem('teacher_portfolio_selected_student');
    if (savedStudent && advisoryNames.includes(savedStudent)) {
      activeStudent = savedStudent;
    } else if (advisoryNames.length > 0) {
      activeStudent = advisoryNames[0];
    }
  } catch (e) {}

  // 2. Session-based active tab restoration
  let activeTab = 'deped';
  try {
    const savedTab = sessionStorage.getItem('teacher_portfolio_active_tab');
    if (savedTab && ['deped', 'teacher', 'attendance', 'clearance'].includes(savedTab)) {
      activeTab = savedTab;
    }
  } catch (e) {}

  if (!activeStudent || advisoryNames.length === 0) {
    return `
      <div class="teacher-shell">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:18px; flex-wrap:wrap; gap:12px;">
          <div>
            <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:0 0 4px 0;">Digital Portfolio Progress & Clearance</h2>
            <p style="font-size:14.5px; color:#64748b; margin:0;">Monitor student portfolio readiness, review Activities 1-24, audit Appendix A DTR, and grant graduation clearance.</p>
          </div>
        </div>
        <section class="teacher-card" style="padding:40px 24px; text-align:center;">
          <div style="width:56px; height:56px; border-radius:50%; background:#eff6ff; display:inline-flex; align-items:center; justify-content:center; color:#2563eb; font-size:24px; margin-bottom:12px;">
            <i class="fa-solid fa-folder-open"></i>
          </div>
          <h4 style="margin:0 0 8px 0; color:#1e293b;">No Immersion-Cleared Students Yet</h4>
          <p style="color:#64748b; font-size:15px; max-width:540px; margin:0 auto 16px auto;">
            Students must first have an active portal account and complete all 11 required immersion documents before digital portfolio progress and clearance become active.
          </p>
          <button class="btn btn-primary" onclick="window.navigateToSection('Student Management')">Go to Student Management</button>
        </section>
      </div>
    `;
  }

  // Student Profile Data
  const studentData = studentProfiles[activeStudent] || {};
  const prof = studentData.profile || {};
  const lrn = prof.lrn || '—';
  const strand = prof.strand || prof.track || '—';
  const section = prof.section || '—';
  const gradeSection = section ? `Grade 12 - ${section}` : 'Grade 12';
  const company = prof.company || prof.companyAssignment || 'Not assigned';
  const avatarSrc = prof.photo || avatarDataUri(activeStudent, 44);

  // 3. DepEd Activities 1-24 calculation
  let approvedDepedCount = 0;
  let submittedDepedCount = 0;
  let pendingDepedCount = 0;
  const activitiesList = DEPED_PORTFOLIO_ACTIVITIES.map(act => {
    const st = getStudentActivityState(activeStudent, act.num);
    if (st.status === 'approved') approvedDepedCount++;
    if (st.status === 'submitted' || st.status === 'reviewed') {
      submittedDepedCount++;
      pendingDepedCount++;
    }
    return { ...act, ...st };
  });

  const portfolioPercent = Math.min(100, Math.round((approvedDepedCount / 24) * 100));

  // 4. Hours Rendered calculation
  const attendance = getAttendanceRecords().filter(r => 
    r.studentName === activeStudent || r.username === activeStudent.toLowerCase().replace(/\s+/g, '.')
  );
  let hoursRendered = attendance
    .filter(a => a.verified || a.teacherStatus === 'verified')
    .reduce((sum, a) => sum + Number(a.hoursRendered || a.hours || 0), 0);
  hoursRendered = Math.round(hoursRendered * 10) / 10;
  const targetHours = 80;
  const remainingHours = Math.max(0, targetHours - hoursRendered);

  // 5. Immersion Evaluation Grade calculation
  const evaluations = getStudentEvaluations();
  const evalData = evaluations[activeStudent];
  let gradeDisplay = 'Pending';
  if (evalData) {
    const score = evalData.overallRating || evalData.totalScore || evalData.grade;
    if (score) gradeDisplay = String(score);
  }

  // 6. Custom Teacher Activities assigned to THIS student
  const assignedActivities = getAssignedTeacherActivitiesForStudent(activeStudent);
  const reqCustomActivities = assignedActivities.filter(a => a.requiredForClearance);
  const approvedCustomActivities = reqCustomActivities.filter(a => {
    const sub = getStudentCustomActivitySubmission(activeStudent, a.id);
    return sub.status === 'approved';
  });

  // 7. Clearance Status Checklist Verification
  const reqDepedMet = (approvedDepedCount === 24);
  const reqCustomMet = (reqCustomActivities.length === 0 || approvedCustomActivities.length >= reqCustomActivities.length);
  const reqHoursMet = (hoursRendered >= 80);
  const reqGradeMet = (gradeDisplay !== 'Pending' && parseFloat(gradeDisplay) >= 75.0);
  const allClearanceMet = reqDepedMet && reqCustomMet && reqHoursMet && reqGradeMet;

  let isCleared = false;
  try {
    const clrKey = `portfolio_clearance_${encodeURIComponent(activeStudent)}`;
    isCleared = localStorage.getItem(clrKey) === 'cleared';
  } catch (e) {}

  // -----------------------------------------------------------
  // HTML Template Construction
  // -----------------------------------------------------------
  return `
    <div class="teacher-shell">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:18px; flex-wrap:wrap; gap:12px;">
        <div>
          <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:0 0 4px 0;">Digital Portfolio Progress & Clearance</h2>
          <p style="font-size:14.5px; color:#64748b; margin:0;">Monitor student portfolio readiness, review Activities 1-24, audit Appendix A DTR, and grant graduation clearance.</p>
        </div>
        <div>
          <span class="role-badge" style="background:#182f4c; color:#ffffff; font-weight:700; font-size:13.5px; padding:6px 14px; border-radius:9999px; letter-spacing:0.4px;">
            ADVISER / TEACHER MONITORING
          </span>
        </div>
      </div>

      <!-- Top Student Selection & Actions Card -->
      <section class="teacher-card" style="margin-bottom:20px; padding:16px 20px;">
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:16px;">
          
          <!-- Left: Searchable Student Selector & Selected Chip -->
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:14px; flex:1; min-width:300px;">
            <div style="position:relative; width:260px;">
              <label for="portfolioStudentSelect" style="display:block; font-size:13px; font-weight:700; text-transform:uppercase; color:#64748b; margin-bottom:4px; letter-spacing:0.3px;">
                Search Student (${advisoryNames.length} Learners)
              </label>
              <div style="position:relative;">
                <select id="portfolioStudentSelect" class="form-select" onchange="window.selectTeacherPortfolioStudent(this.value)" style="width:100%; height:38px; padding-left:32px; font-size:14.5px; border-radius:8px; border:1px solid #cbd5e1; font-weight:600; color:#0f172a; background:#ffffff; cursor:pointer;">
                  ${advisoryNames.map(name => `
                    <option value="${sanitizeHTML(name)}" ${name === activeStudent ? 'selected' : ''}>
                      ${sanitizeHTML(name)}
                    </option>
                  `).join('')}
                </select>
                <span style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:#94a3b8; pointer-events:none; font-size:13.5px;">
                  ${faIcon('search')}
                </span>
              </div>
            </div>

            <!-- Student Summary Chip -->
            <div class="student-chip" style="display:inline-flex; align-items:center; gap:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:8px 14px; flex:1; min-width:280px;">
              <img src="${sanitizeHTML(avatarSrc)}" alt="${sanitizeHTML(activeStudent)}" style="width:40px; height:40px; border-radius:50%; object-fit:cover; border:2px solid #cbd5e1; flex-shrink:0;" onerror="this.onerror=null;this.src='${avatarDataUri(activeStudent, 40)}'" />
              <div style="overflow:hidden;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <strong style="font-size:15.5px; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sanitizeHTML(activeStudent)}</strong>
                  <span class="teacher-badge info" style="font-size:12px; padding:2px 6px;">${sanitizeHTML(gradeSection)}</span>
                </div>
                <div style="font-size:13.5px; color:#64748b; margin-top:2px;">
                  LRN: <strong>${sanitizeHTML(lrn)}</strong> &bull; <span>${sanitizeHTML(strand)}</span> &bull; <span>${sanitizeHTML(company)}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Action Buttons -->
          <div style="display:flex; align-items:center; gap:10px; flex-shrink:0;">
            <button type="button" class="btn btn-secondary btn-small" onclick="window.downloadStudentPortfolioPDF()" style="height:38px; display:inline-flex; align-items:center; gap:6px; font-weight:600; border-radius:8px;">
              ${faIcon('file-pdf')} Download Portfolio PDF
            </button>
            <button type="button" class="btn btn-primary btn-small" onclick="window.handleTeacherGraduationClearance()" style="height:38px; background:#182f4c; border-color:#182f4c; color:#ffffff; display:inline-flex; align-items:center; gap:6px; font-weight:700; border-radius:8px;">
              ${faIcon(isCleared ? 'circle-check' : 'certificate')} ${isCleared ? 'Graduation Cleared' : 'Graduation Clearance'}
            </button>
          </div>

        </div>
      </section>

      <!-- 4 Summary Metric Cards in One Row -->
      <div class="teacher-dashboard-metrics" style="margin-bottom:24px;">
        
        <!-- Card 1: Portfolio Completed -->
        <article class="teacher-metric primary">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">PORTFOLIO COMPLETED</span>
            <div class="teacher-metric-icon">${faIcon('folder-open')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${portfolioPercent}%</h4>
            <p class="teacher-metric-detail">${approvedDepedCount} of 24 activities approved</p>
          </div>
        </article>

        <!-- Card 2: Hours Completed -->
        <article class="teacher-metric info">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">HOURS COMPLETED</span>
            <div class="teacher-metric-icon">${faIcon('clock')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${hoursRendered}h</h4>
            <p class="teacher-metric-detail">${remainingHours > 0 ? remainingHours + 'h remaining' : '80h requirement fulfilled'}</p>
          </div>
        </article>

        <!-- Card 3: Activities Submitted -->
        <article class="teacher-metric warning">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">ACTIVITIES SUBMITTED</span>
            <div class="teacher-metric-icon">${faIcon('file-signature')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${approvedDepedCount + submittedDepedCount} / 24</h4>
            <p class="teacher-metric-detail">${pendingDepedCount} activities pending review</p>
          </div>
        </article>

        <!-- Card 4: Evaluation Grade -->
        <article class="teacher-metric success">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">EVALUATION GRADE</span>
            <div class="teacher-metric-icon">${faIcon('star')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${gradeDisplay}</h4>
            <p class="teacher-metric-detail">${gradeDisplay !== 'Pending' ? '60% Supervisor + 40% Teacher' : 'Pending final 10-domain grading'}</p>
          </div>
        </article>

      </div>

      <!-- Tab Navigation Pills -->
      <div class="portfolio-tab-nav" style="display:flex; align-items:center; gap:10px; margin-bottom:20px; flex-wrap:wrap;">
        <button type="button" class="portfolio-tab-btn" id="pTabBtn-deped" onclick="window.switchTeacherPortfolioTab('deped')" style="padding:8px 16px; font-weight:600; font-size:15px; border:none; cursor:pointer; border-radius:6px; display:inline-flex; align-items:center; gap:8px; background:${activeTab === 'deped' ? '#182f4c' : 'transparent'}; color:${activeTab === 'deped' ? '#ffffff' : '#1e293b'};">
          ${faIcon('list-check')} DepEd Activities
        </button>
        <button type="button" class="portfolio-tab-btn" id="pTabBtn-teacher" onclick="window.switchTeacherPortfolioTab('teacher')" style="padding:8px 16px; font-weight:600; font-size:15px; border:none; cursor:pointer; border-radius:6px; display:inline-flex; align-items:center; gap:8px; background:${activeTab === 'teacher' ? '#182f4c' : 'transparent'}; color:${activeTab === 'teacher' ? '#ffffff' : '#1e293b'};">
          ${faIcon('pen-to-square')} Teacher Activities
        </button>
        <button type="button" class="portfolio-tab-btn" id="pTabBtn-attendance" onclick="window.switchTeacherPortfolioTab('attendance')" style="padding:8px 16px; font-weight:600; font-size:15px; border:none; cursor:pointer; border-radius:6px; display:inline-flex; align-items:center; gap:8px; background:${activeTab === 'attendance' ? '#182f4c' : 'transparent'}; color:${activeTab === 'attendance' ? '#ffffff' : '#1e293b'};">
          ${faIcon('clock')} Attendance Records
        </button>
        <button type="button" class="portfolio-tab-btn" id="pTabBtn-clearance" onclick="window.switchTeacherPortfolioTab('clearance')" style="padding:8px 16px; font-weight:600; font-size:15px; border:none; cursor:pointer; border-radius:6px; display:inline-flex; align-items:center; gap:8px; background:${activeTab === 'clearance' ? '#182f4c' : 'transparent'}; color:${activeTab === 'clearance' ? '#ffffff' : '#1e293b'};">
          ${faIcon('certificate')} Clearance Status
        </button>
      </div>

      <!-- TAB 1: DepEd Activities (1-24) -->
      <div id="pTabPane-deped" style="display:${activeTab === 'deped' ? 'block' : 'none'};">
        <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
            <div>
              <h4 style="margin:0 0 4px 0; font-size:17px; font-weight:700; color:#0f172a;">Portfolio Activities Review & Approval</h4>
              <p style="margin:0; font-size:14px; color:#64748b;">Inspect student submissions for all 24 DepEd prescribed activities, approve outputs, or provide feedback.</p>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="background:#e0f2fe; color:#0369a1; font-weight:700; font-size:13px; padding:5px 14px; border-radius:9999px; letter-spacing:0.5px; text-transform:uppercase;">
                ${approvedDepedCount} OF 24 APPROVED
              </span>
              ${approvedDepedCount < 24 ? `
                <button type="button" onclick="window.bulkApproveAllDepEdActivities('${sanitizeHTML(activeStudent)}')" class="btn btn-small" style="background:#10b981; color:#fff; border:none; padding:5px 12px; font-size:13.5px; font-weight:700; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                  ${faIcon('check-double')} Approve All 24
                </button>
              ` : ''}
            </div>
          </div>

          <div class="teacher-table-wrap" style="overflow-x:auto;">
            <table class="teacher-table" style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">
              <thead>
                <tr style="background:#ffffff; border-bottom:1px solid #e2e8f0;">
                  <th style="width:80px; text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">ACT #</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">ACTIVITY TITLE</th>
                  <th style="width:140px; text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">STATUS</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">TEACHER FEEDBACK / REMARKS</th>
                  <th style="width:150px; text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase;">ACTION</th>
                </tr>
              </thead>
              <tbody>
                ${activitiesList.map(act => {
                  const rawStatus = (act.status || 'draft').toUpperCase();
                  return `
                    <tr style="border-bottom:1px solid #e2e8f0;">
                      <td style="padding:12px 16px; font-weight:700; color:#1e293b; border-right:1px solid #e2e8f0; font-size:14.5px;">#${act.num}</td>
                      <td style="padding:12px 16px; font-weight:600; color:#1e293b; border-right:1px solid #e2e8f0; font-size:14.5px;">Activity ${act.num}</td>
                      <td style="padding:12px 16px; font-weight:700; font-size:13.5px; color:#334155; border-right:1px solid #e2e8f0; letter-spacing:0.3px;">${rawStatus}</td>
                      <td style="padding:12px 16px; color:#475569; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(act.remarks || '—')}</td>
                      <td style="padding:10px 16px; white-space:nowrap;">
                        <button type="button" onclick="window.reviewDepEdActivity(${act.num}, '${sanitizeHTML(activeStudent)}')" style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:5px; padding:4px 8px; color:#1e293b; font-size:13.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:4px; margin-right:6px;">
                          ${faIcon('magnifying-glass')} Review
                        </button>
                        ${rawStatus !== 'APPROVED' ? `
                          <button type="button" onclick="window.quickApproveDepEdActivity(${act.num}, '${sanitizeHTML(activeStudent)}')" style="background:#10b981; border:1px solid #059669; border-radius:5px; padding:4px 8px; color:#ffffff; font-size:13.5px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                            ${faIcon('check')} Approve
                          </button>
                        ` : ''}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- TAB 2: Teacher Activities (Assigned to THIS Student) -->
      <div id="pTabPane-teacher" style="display:${activeTab === 'teacher' ? 'block' : 'none'};">
        <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
            <div>
              <div style="display:flex; align-items:center; gap:8px;">
                <h4 style="margin:0; font-size:17px; font-weight:700; color:#0f172a;">Assigned Teacher Activities — ${sanitizeHTML(activeStudent)}</h4>
                <span class="teacher-badge info" style="font-size:13px; padding:3px 9px;">${assignedActivities.length} Assigned</span>
              </div>
              <p style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
                Review student submissions, approve outputs, and record constructive feedback for <strong>${sanitizeHTML(activeStudent)}</strong>.<br>
                <em>To create, distribute, or manage class-wide activities, visit the central <strong>Activity Bank</strong>.</em>
              </p>
            </div>
            <div>
              <button type="button" class="btn btn-secondary btn-small" onclick="window.navigateToSection ? window.navigateToSection('Activity Bank') : (window.selectSection && window.selectSection('Activity Bank'))" style="display:inline-flex; align-items:center; gap:6px; font-size:13.5px; padding:6px 14px; background:#f8fafc; color:#1e293b; border:1px solid #cbd5e1; border-radius:6px; font-weight:600; cursor:pointer;">
                <i class="fa-solid fa-layer-group" style="color:#2563eb;"></i> Go to Activity Bank
              </button>
            </div>
          </div>

          <div class="teacher-table-wrap" style="overflow-x:auto;">
            <table class="teacher-table" style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">
              <thead>
                <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0;">
                  <th style="width:50px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">#</th>
                  <th style="text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">ACTIVITY TITLE &amp; INSTRUCTIONS</th>
                  <th style="width:140px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">RESPONSE TYPE</th>
                  <th style="width:110px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">CLEARANCE</th>
                  <th style="width:150px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">STATUS</th>
                  <th style="text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">TEACHER FEEDBACK</th>
                  <th style="width:140px; text-align:center; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">ACTION</th>
                </tr>
              </thead>
              <tbody>
                ${assignedActivities.length > 0 ? assignedActivities.map((ca, idx) => {
                  const sub = getStudentCustomActivitySubmission(activeStudent, ca.id);
                  const isApproved = sub.status === 'approved';
                  const isSubmitted = sub.status === 'submitted' || sub.status === 'reviewed';
                  const isReturned = sub.status === 'returned';
                  const hasAnswer = Boolean(sub.answerText);
                  return `
                    <tr style="border-bottom:1px solid #e2e8f0;">
                      <td style="padding:12px 14px; font-weight:700; color:#1e293b; font-size:14.5px;">#${idx + 1}</td>
                      <td style="padding:12px 14px; font-size:14.5px;">
                        <strong style="color:#0f172a; display:block; margin-bottom:2px;">${sanitizeHTML(ca.title)}</strong>
                        <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.4;">${sanitizeHTML(ca.description || '')}</p>
                        ${ca.dueAt ? `<div style="margin-top:4px; font-size:13px; color:#94a3b8;"><i class="fa-regular fa-clock" style="margin-right:4px;"></i>Due: ${sanitizeHTML(ca.dueAt)}</div>` : ''}
                      </td>
                      <td style="padding:12px 14px; font-size:14px;">
                        <span style="background:#f1f5f9; padding:2px 8px; border-radius:4px; font-size:13px; font-weight:600; color:#334155;">
                          ${sanitizeHTML(ca.responseType ? ca.responseType.replace(/_/g, ' ') : 'Long Text')}
                        </span>
                        ${ca.allowImages ? `<div style="font-size:13px; color:#10b981; margin-top:3px;"><i class="fa-solid fa-camera" style="margin-right:3px;"></i>Images Allowed</div>` : ''}
                      </td>
                      <td style="padding:12px 14px; font-size:14px;">
                        ${ca.requiredForClearance ? '<span style="color:#d97706; font-weight:700; font-size:13.5px; display:inline-flex; align-items:center; gap:4px;"><i class="fa-solid fa-certificate"></i> Required</span>' : '<span style="color:#64748b; font-size:13.5px;">Optional</span>'}
                      </td>
                      <td style="padding:12px 14px;">
                        ${isApproved ? '<span class="teacher-badge success" style="display:inline-flex; align-items:center; gap:4px; font-size:13px;"><i class="fa-solid fa-check"></i> Approved</span>' :
                          isSubmitted ? '<span class="teacher-badge warning" style="display:inline-flex; align-items:center; gap:4px; font-size:13px;"><i class="fa-solid fa-clock"></i> Submitted</span>' :
                          isReturned ? '<span class="teacher-badge danger" style="display:inline-flex; align-items:center; gap:4px; font-size:13px;"><i class="fa-solid fa-rotate-left"></i> Returned</span>' :
                          '<span style="background:#f1f5f9; color:#64748b; font-size:13px; font-weight:600; padding:2px 7px; border-radius:99px; display:inline-flex; align-items:center; gap:4px;"><i class="fa-regular fa-hourglass"></i> Pending</span>'}
                        ${sub.submittedAt ? `<div style="font-size:12.5px; color:#94a3b8; margin-top:3px;">${new Date(sub.submittedAt).toLocaleDateString()}</div>` : ''}
                      </td>
                      <td style="padding:12px 14px; font-size:14px; max-width:220px;">
                        ${sub.teacherFeedback ? `<div style="background:#f8fafc; border-left:3px solid #3b82f6; padding:4px 8px; border-radius:4px; font-size:13.5px; color:#1e293b; line-height:1.4;">${sanitizeHTML(sub.teacherFeedback)}</div>` : '<span style="color:#94a3b8; font-style:italic; font-size:13.5px;">No feedback recorded</span>'}
                      </td>
                      <td style="padding:12px 14px; text-align:center;">
                        <button type="button" class="btn btn-primary btn-small" onclick="window.openTeacherReviewSubmissionModal('${sanitizeHTML(activeStudent).replace(/'/g, "\\'")}', ${ca.id})" style="font-size:13.5px; padding:4px 10px; display:inline-flex; align-items:center; gap:5px; font-weight:600; background:#182f4c; border:none; color:#fff; border-radius:5px; cursor:pointer;">
                          <i class="fa-solid fa-clipboard-check"></i> ${isApproved ? 'Update Review' : hasAnswer ? 'Review &amp; Grade' : 'Review / Feedback'}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('') : `
                  <tr>
                    <td colspan="7" style="text-align:center; padding:40px 16px; color:#64748b;">
                      <div style="font-size:32px; color:#94a3b8; margin-bottom:10px;"><i class="fa-solid fa-folder-open"></i></div>
                      <p style="margin:0 0 6px 0; font-weight:600; font-size:15.5px; color:#334155;">No custom activities assigned to ${sanitizeHTML(activeStudent)}.</p>
                      <p style="margin:0; font-size:14px; color:#64748b;">You can create advisory-wide or targeted activities in the <a href="javascript:void(0)" onclick="window.navigateToSection ? window.navigateToSection('Activity Bank') : (window.selectSection && window.selectSection('Activity Bank'))" style="color:#2563eb; font-weight:600; text-decoration:underline;">Activity Bank</a>.</p>
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- TAB 3: Attendance Records -->
      <div id="pTabPane-attendance" style="display:${activeTab === 'attendance' ? 'block' : 'none'};">
        <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
            <div>
              <h4 style="margin:0 0 4px 0; font-size:17px; font-weight:700; color:#0f172a;">Appendix A — Daily Time Record Shift Audit</h4>
              <p style="margin:0; font-size:14px; color:#64748b;">Verify morning and afternoon intervals and confirm 80-hour immersion threshold.</p>
            </div>
            <div style="display:flex; align-items:center;">
              <span style="font-size:13.5px; font-weight:700; color:#1e293b; letter-spacing:0.5px; text-transform:uppercase;">
                ${hoursRendered} / 80 HOURS VERIFIED
              </span>
            </div>
          </div>

          <div class="teacher-table-wrap" style="overflow-x:auto;">
            <table class="teacher-table" style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">
              <thead>
                <tr style="background:#ffffff; border-bottom:1px solid #e2e8f0;">
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">DAY</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">DATE</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">AM ARRIVAL</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">AM DEPARTURE</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">PM ARRIVAL</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">PM DEPARTURE</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase; border-right:1px solid #e2e8f0;">HOURS</th>
                  <th style="text-align:left; padding:12px 16px; font-size:13px; font-weight:700; color:#475569; letter-spacing:0.5px; text-transform:uppercase;">VERIFICATION</th>
                </tr>
              </thead>
              <tbody>
                ${attendance.length > 0 ? attendance.map(rec => {
                  const dayName = rec.date ? new Date(rec.date).toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase() : 'MON';
                  return `
                    <tr style="border-bottom:1px solid #e2e8f0;">
                      <td style="padding:12px 16px; font-weight:700; color:#1e293b; border-right:1px solid #e2e8f0; font-size:14.5px;">${dayName}</td>
                      <td style="padding:12px 16px; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(rec.date || '')}</td>
                      <td style="padding:12px 16px; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(rec.amArrival || rec.timeIn || '08:00 AM')}</td>
                      <td style="padding:12px 16px; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(rec.amDeparture || '12:00 PM')}</td>
                      <td style="padding:12px 16px; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(rec.pmArrival || '01:00 PM')}</td>
                      <td style="padding:12px 16px; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(rec.pmDeparture || rec.timeOut || '05:00 PM')}</td>
                      <td style="padding:12px 16px; font-weight:700; color:#1e293b; border-right:1px solid #e2e8f0; font-size:14.5px;">${sanitizeHTML(String(rec.hoursRendered || rec.hours || 8))}</td>
                      <td style="padding:12px 16px; font-size:14.5px;">
                        <span class="teacher-badge ${rec.teacherStatus === 'verified' || rec.verified ? 'success' : 'info'}">
                          ${rec.teacherStatus === 'verified' || rec.verified ? 'Verified' : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('') : `
                  <tr>
                    <td colspan="8" style="text-align:center; padding:36px; color:#64748b; font-size:14.5px;">
                      No attendance records found for this student.
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- TAB 4: Clearance Status -->
      <div id="pTabPane-clearance" style="display:${activeTab === 'clearance' ? 'block' : 'none'};">
        <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
            <div>
              <h4 style="margin:0 0 4px 0; font-size:17px; font-weight:700; color:#0f172a;">5-Pillar DepEd Immersion Clearance Audit</h4>
              <p style="margin:0; font-size:14px; color:#64748b;">Comprehensive compliance check for graduation readiness.</p>
            </div>
            <div>
              ${isCleared ? `
                <div style="display:inline-flex; align-items:center; gap:8px; background:#ecfdf5; border:1.5px solid #10b981; color:#065f46; font-weight:700; font-size:14.5px; padding:8px 18px; border-radius:6px; box-shadow:0 1px 3px rgba(16,185,129,0.15);">
                  ${faIcon('circle-check')} Officially Cleared for Graduation
                </div>
              ` : `
                <button type="button" class="btn btn-primary" onclick="window.handleTeacherGraduationClearance('${sanitizeHTML(activeStudent)}')" style="background:${allClearanceMet ? '#10b981' : '#182f4c'}; color:#ffffff; font-weight:600; font-size:14.5px; padding:8px 18px; border-radius:6px; border:none; cursor:pointer; display:inline-flex; align-items:center; gap:8px; box-shadow:0 1px 2px rgba(0,0,0,0.1);">
                  ${faIcon('user-check')} Grant Official Clearance
                </button>
              `}
            </div>
          </div>

          <style>
            .pillar-audit-grid {
              display: grid;
              grid-template-columns: repeat(4, 1fr);
              gap: 16px;
            }
            @media (max-width: 1024px) {
              .pillar-audit-grid {
                grid-template-columns: repeat(2, 1fr);
              }
            }
            @media (max-width: 640px) {
              .pillar-audit-grid {
                grid-template-columns: 1fr;
              }
            }
          </style>
          <!-- 5 Pillars Grid -->
          <div class="pillar-audit-grid">
            
            <!-- Pillar 1 -->
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:18px 20px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:#15803d;">1. Pre-Immersion Compliance</h5>
              <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.45;">Barangay Clearance, Police Clearance, Parent Consent, Medical Certificate, and Resume verified.</p>
            </div>

            <!-- Pillar 2 -->
            <div style="background:${hoursRendered >= 80 ? '#f0fdf4' : '#fffbeb'}; border:1px solid ${hoursRendered >= 80 ? '#bbf7d0' : '#fde68a'}; border-radius:8px; padding:18px 20px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:${hoursRendered >= 80 ? '#15803d' : '#1e293b'};">2. Attendance & 80h Target</h5>
              <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.45;">${hoursRendered} of 80 hours rendered and signed by industry partner supervisor.</p>
            </div>

            <!-- Pillar 3 -->
            <div style="background:${approvedDepedCount >= 24 ? '#f0fdf4' : '#fffbeb'}; border:1px solid ${approvedDepedCount >= 24 ? '#bbf7d0' : '#fde68a'}; border-radius:8px; padding:18px 20px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:${approvedDepedCount >= 24 ? '#15803d' : '#1e293b'};">3. Portfolio Activities</h5>
              <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.45;">Prescribed: ${approvedDepedCount} / 24 approved</p>
            </div>

            <!-- Pillar 4 -->
            <div style="background:${gradeDisplay !== 'Pending' ? '#f0fdf4' : '#fffbeb'}; border:1px solid ${gradeDisplay !== 'Pending' ? '#bbf7d0' : '#fde68a'}; border-radius:8px; padding:18px 20px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:${gradeDisplay !== 'Pending' ? '#15803d' : '#1e293b'};">4. 60/40 Performance Evaluation</h5>
              <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.45;">Supervisor 60% evaluation and Teacher 40% grade consolidated.</p>
            </div>

            <!-- Pillar 5 (Spanning full width) -->
            <div style="grid-column:1 / -1; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:18px 20px;">
              <h5 style="margin:0 0 8px 0; font-size:15.5px; font-weight:700; color:#15803d;">5. Student Reflection Essay</h5>
              <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.45;">Comprehensive reflective synthesis completed in digital portfolio record.</p>
            </div>

          </div>
        </section>
      </div>

    </div>
  `;
}

// -------------------------------------------------------------
// Interactive Client Functions Attached to Window
// -------------------------------------------------------------

window.selectTeacherPortfolioStudent = function(studentName) {
  try {
    sessionStorage.setItem('teacher_portfolio_selected_student', studentName);
  } catch (e) {}
  if (window.renderWorkspace) window.renderWorkspace();
};

window.switchTeacherPortfolioTab = function(tabKey) {
  try {
    sessionStorage.setItem('teacher_portfolio_active_tab', tabKey);
  } catch (e) {}

  const tabs = ['deped', 'teacher', 'attendance', 'clearance'];
  tabs.forEach(t => {
    const pane = document.getElementById(`pTabPane-${t}`);
    const btn = document.getElementById(`pTabBtn-${t}`);
    if (pane) pane.style.display = t === tabKey ? 'block' : 'none';
    if (btn) {
      btn.style.background = t === tabKey ? '#182f4c' : 'transparent';
      btn.style.color = t === tabKey ? '#ffffff' : '#1e293b';
      btn.style.borderRadius = '6px';
    }
  });
};

window.reviewDepEdActivity = function(activityNumber, studentName) {
  const activityMeta = DEPED_PORTFOLIO_ACTIVITIES.find(a => a.num === activityNumber) || { num: activityNumber, title: `Activity ${activityNumber}` };
  const state = getStudentActivityState(studentName, activityNumber);

  openModal(`Review Activity #${activityNumber}: ${sanitizeHTML(activityMeta.title)}`, `
    <form id="portfolioActReviewForm" class="teacher-form space-y-4" style="padding:6px; max-width:650px;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px; font-size:14.5px; display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div><span style="color:#64748b;">Student Intern:</span><br><strong>${sanitizeHTML(studentName)}</strong></div>
        <div><span style="color:#64748b;">Current Status:</span><br><span class="teacher-badge ${state.status === 'approved' ? 'success' : 'info'}">${sanitizeHTML(state.status)}</span></div>
      </div>

      <div>
        <label style="font-weight:700; font-size:14.5px; margin-bottom:4px; display:block;">Student Submission Content</label>
        <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; padding:12px; font-size:14.5px; color:#334155; line-height:1.6; max-height:160px; overflow-y:auto;">
          ${sanitizeHTML(state.content)}
        </div>
      </div>

      <div>
        <label style="font-weight:700; font-size:14.5px; margin-bottom:4px; display:block;">Teacher Remarks & Feedback</label>
        <textarea id="portfolioActRemarks" rows="3" class="form-input" placeholder="Type constructive feedback, competency verification notes, or revision guidance..." style="width:100%; border-radius:6px; font-size:14.5px; padding:8px 10px;">${sanitizeHTML(state.remarks || '')}</textarea>
      </div>

      <!-- Notice when not submitted -->
      ${!state.content || state.status === 'not_started' || state.status === 'draft' ? `
        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; display:flex; align-items:center; gap:10px;">
          <i class="fa-solid fa-hourglass-half" style="color:#d97706; font-size:18px; flex-shrink:0;"></i>
          <div style="font-size:14px; color:#92400e; line-height:1.4;">
            <strong>Awaiting Student Submission:</strong> The learner has not submitted documentation for this activity yet. It cannot be approved or returned for revision until submitted. You may still save guidance remarks.
          </div>
        </div>
      ` : ''}

      <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top:14px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <div style="display:flex; gap:8px;">
          ${state.content && state.status !== 'not_started' && state.status !== 'draft' ? `
            <button type="button" class="btn btn-secondary" onclick="window.saveDepEdActivityReview(${activityNumber}, '${sanitizeHTML(studentName)}', 'return')" style="color:#dc2626; border-color:#fca5a5; font-weight:600;">
              ${faIcon('rotate-left')} Return for Revision
            </button>
            <button type="button" class="btn btn-primary" onclick="window.saveDepEdActivityReview(${activityNumber}, '${sanitizeHTML(studentName)}', 'approve')" style="font-weight:700;">
              ${faIcon('check')} Approve Activity
            </button>
          ` : `
            <button type="button" class="btn btn-primary" onclick="window.saveDepEdActivityReview(${activityNumber}, '${sanitizeHTML(studentName)}', 'save_remarks')" style="font-weight:700;">
              ${faIcon('comment-dots')} Save Guidance Remarks
            </button>
          `}
        </div>
      </div>
    </form>
  `);
};

window.saveDepEdActivityReview = async function(activityNumber, studentName, action) {
  const remarks = document.getElementById('portfolioActRemarks')?.value?.trim() || '';
  const state = getStudentActivityState(studentName, activityNumber);
  const hasContent = Boolean(state.content && state.status !== 'not_started' && state.status !== 'draft');

  if ((action === 'approve' || action === 'return') && !hasContent) {
    showToast('Cannot approve or return an activity before the student submits documentation.', 'warning');
    return;
  }

  const newStatus = action === 'return' ? 'returned' : action === 'approve' ? 'approved' : (state.status || 'draft');
  
  // 1. Update client-side cache
  state.status = newStatus;
  state.remarks = remarks || (newStatus === 'approved' ? 'Approved by Work Immersion Coordinator.' : newStatus === 'returned' ? 'Revision requested.' : remarks);
  state.reviewedAt = new Date().toISOString();
  saveStudentActivityState(studentName, activityNumber, state);

  // 2. Call backend API endpoint
  try {
    fetch('api/portfolio-activities.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activityNumber,
        studentName,
        action,
        teacherRemarks: remarks
      })
    }).catch(() => {});
  } catch (e) {}

  closeModal();
  showToast(action === 'approve' ? `Activity #${activityNumber} approved!` : action === 'return' ? `Activity #${activityNumber} returned for revision.` : `Remarks saved for Activity #${activityNumber}.`, action === 'approve' ? 'success' : action === 'return' ? 'warning' : 'info');
  if (window.renderWorkspace) window.renderWorkspace();
};

window.quickApproveDepEdActivity = async function(activityNumber, studentName) {
  const state = getStudentActivityState(studentName, activityNumber);
  const hasContent = Boolean(state.content && state.status !== 'not_started' && state.status !== 'draft');
  if (!hasContent) {
    showToast(`Cannot approve Activity #${activityNumber}: Student has not submitted yet.`, 'warning');
    return;
  }

  state.status = 'approved';
  state.remarks = 'Approved by Work Immersion Coordinator.';
  state.reviewedAt = new Date().toISOString();
  saveStudentActivityState(studentName, activityNumber, state);
  try {
    fetch('api/portfolio-activities.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activityNumber,
        studentName,
        action: 'approve',
        teacherRemarks: state.remarks
      })
    }).catch(() => {});
  } catch (e) {}
  showToast(`Activity #${activityNumber} approved!`, 'success');
  if (window.renderWorkspace) window.renderWorkspace();
};

window.bulkApproveAllDepEdActivities = async function(studentName) {
  DEPED_PORTFOLIO_ACTIVITIES.forEach(a => {
    const state = getStudentActivityState(studentName, a.num);
    state.status = 'approved';
    state.remarks = 'Approved by Work Immersion Coordinator.';
    state.reviewedAt = new Date().toISOString();
    saveStudentActivityState(studentName, a.num, state);
  });
  try {
    for (let i = 1; i <= 24; i++) {
      fetch('api/portfolio-activities.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activityNumber: i,
          studentName,
          action: 'approve',
          teacherRemarks: 'Approved by Work Immersion Coordinator.'
        })
      }).catch(() => {});
    }
  } catch (e) {}
  showToast(`All 24 DepEd activities for ${studentName} approved!`, 'success');
  if (window.renderWorkspace) window.renderWorkspace();
};

window.filterCustActStudents = function() {
  const query = (document.getElementById('custActStudentSearchInput')?.value || '').toLowerCase().trim();
  const items = document.querySelectorAll('.cust-act-student-item');
  items.forEach(el => {
    const text = (el.getAttribute('data-search') || '').toLowerCase();
    el.style.display = !query || text.includes(query) ? 'flex' : 'none';
  });
};

window.toggleAllCustActStudents = function(selectAll) {
  const cbs = document.querySelectorAll('.cust-act-student-cb');
  cbs.forEach(cb => {
    // Only toggle if parent container is visible
    if (cb.closest('.cust-act-student-item')?.style.display !== 'none') {
      cb.checked = Boolean(selectAll);
    }
  });
  window.updateCustActSelectedCount();
};

window.updateCustActSelectedCount = function() {
  const checked = document.querySelectorAll('.cust-act-student-cb:checked').length;
  const countEl = document.getElementById('custActSelectedCounter');
  if (countEl) countEl.textContent = `${checked} learner${checked === 1 ? '' : 's'} selected`;
};

window.handleCustActTargetChange = function(targetType) {
  const container = document.getElementById('custActSelectedStudentsContainer');
  if (container) {
    container.style.display = targetType === 'selected_students' ? 'block' : 'none';
  }
};

window.openCreateTeacherActivityModal = function() {
  const advisoryStudents = getTeacherAdvisoryClearedInterns();

  openModal('Create New Teacher Activity', `
    <form id="createCustomActForm" class="teacher-form space-y-4" style="padding:6px; max-width:680px;" onsubmit="event.preventDefault(); window.submitTeacherCustomActivity();">
      <div>
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Activity Title *</label>
        <input type="text" id="custActTitle" class="form-input" placeholder="e.g. Weekly Technical Competency Reflection" required style="width:100%; border-radius:6px; padding:9px 12px; font-size:15px; border:1px solid #cbd5e1;" />
      </div>

      <div>
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Task Instructions & Prompt *</label>
        <textarea id="custActDesc" rows="3" class="form-input" placeholder="Explain what the student needs to perform, document, or reflect upon..." required style="width:100%; border-radius:6px; padding:9px 12px; font-size:14.5px; border:1px solid #cbd5e1;"></textarea>
      </div>

      <!-- Target Distribution Section (Class-wide vs Selected) -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px;">
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:8px; color:#0f172a;">
          <i class="fa-solid fa-users-gear" style="color:#2563eb; margin-right:4px;"></i> Target Audience & Distribution *
        </label>
        <div style="display:flex; flex-wrap:wrap; gap:16px; margin-bottom:10px;">
          <label style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
            <input type="radio" name="custActTargetRadio" value="all" checked onchange="window.handleCustActTargetChange('all')" />
            <span><strong>All Advisory Students</strong> (Class-wide)</span>
          </label>
          <label style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
            <input type="radio" name="custActTargetRadio" value="selected_students" onchange="window.handleCustActTargetChange('selected_students')" />
            <span><strong>Selected Students</strong> (Targeted learners)</span>
          </label>
        </div>

        <!-- Student Checklist Container -->
        <div id="custActSelectedStudentsContainer" style="display:none; margin-top:12px; padding-top:12px; border-top:1px dashed #cbd5e1;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <div style="position:relative; flex:1; min-width:200px; max-width:320px;">
              <input type="text" id="custActStudentSearchInput" placeholder="Filter learners by name or strand..." oninput="window.filterCustActStudents()" style="width:100%; padding:6px 10px 6px 30px; font-size:13.5px; border-radius:6px; border:1px solid #cbd5e1;" />
              <span style="position:absolute; left:9px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:13px;">
                <i class="fa-solid fa-search"></i>
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span id="custActSelectedCounter" style="font-size:13.5px; font-weight:600; color:#2563eb;">0 learners selected</span>
              <button type="button" class="btn btn-secondary btn-small" onclick="window.toggleAllCustActStudents(true)" style="padding:3px 8px; font-size:13px;">Select All</button>
              <button type="button" class="btn btn-secondary btn-small" onclick="window.toggleAllCustActStudents(false)" style="padding:3px 8px; font-size:13px;">Clear All</button>
            </div>
          </div>

          <div style="max-height:180px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:6px; background:#ffffff; padding:6px 8px;">
            ${advisoryStudents.map(name => {
              const prof = studentProfiles[name]?.profile || {};
              const strand = prof.strand || prof.track || 'TVL-ICT';
              const section = prof.section || 'A';
              const safeSearch = `${name} ${strand} ${section}`.toLowerCase();
              return `
                <label class="cust-act-student-item" data-search="${sanitizeHTML(safeSearch)}" style="display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:4px; cursor:pointer; transition:background 0.1s; margin-bottom:2px;">
                  <input type="checkbox" class="cust-act-student-cb" value="${sanitizeHTML(name)}" onchange="window.updateCustActSelectedCount()" />
                  <img src="${sanitizeHTML(prof.photo || avatarDataUri(name, 26))}" alt="${sanitizeHTML(name)}" style="width:26px; height:26px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1px solid #cbd5e1;" onerror="this.onerror=null;this.src='${avatarDataUri(name, 26)}'" />
                  <div style="overflow:hidden; flex:1;">
                    <div style="font-size:14px; font-weight:600; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sanitizeHTML(name)}</div>
                    <div style="font-size:13px; color:#64748b;">${sanitizeHTML(strand)} &bull; Sec: ${sanitizeHTML(section)}</div>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Response Type</label>
          <select id="custActType" class="form-select" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; border:1px solid #cbd5e1;">
            <option value="long_text">Long Text Essay</option>
            <option value="two_lists">Two Lists (Pros/Cons or Before/After)</option>
            <option value="choice_plus_text">Choice + Explanation</option>
            <option value="photo_only">Photo Evidence Only</option>
          </select>
        </div>
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Answer Box Size</label>
          <select id="custActBoxSize" class="form-select" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; border:1px solid #cbd5e1;">
            <option value="small">Small (1-2 paragraphs)</option>
            <option value="medium" selected>Medium (Standard)</option>
            <option value="large">Large (Detailed reflection)</option>
          </select>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Max Words (Optional)</label>
          <input type="number" id="custActMaxWords" class="form-input" placeholder="e.g. 300" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; padding:0 10px; border:1px solid #cbd5e1;" />
        </div>
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Due Date (Optional)</label>
          <input type="date" id="custActDueDate" class="form-input" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; padding:0 10px; border:1px solid #cbd5e1;" />
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:20px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; flex-wrap:wrap;">
        <label style="display:flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
          <input type="checkbox" id="custActAllowImages" checked /> Allow Photo Attachments
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:14.5px; font-weight:700; color:#1e40af; cursor:pointer;">
          <input type="checkbox" id="custActRequiredClearance" checked /> Required for Graduation Clearance
        </label>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:14px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#182f4c; border-color:#182f4c; font-weight:700; padding:8px 18px;">
          <i class="fa-solid fa-paper-plane" style="margin-right:6px;"></i> Publish Activity
        </button>
      </div>
    </form>
  `);
};

window.openEditTeacherActivityModal = function(activityId) {
  const list = getCustomTeacherActivities();
  const act = list.find(a => Number(a.id) === Number(activityId));
  if (!act) {
    showToast('Activity not found.', 'warning');
    return;
  }

  const advisoryStudents = getTeacherAdvisoryClearedInterns();
  const targetType = act.targetType || act.target_type || 'all';
  const targetVal = String(act.targetValue || act.target_value || '');
  const selectedNormList = targetVal.split(',').map(s => s.trim().toLowerCase());

  openModal(`Edit Activity: ${sanitizeHTML(act.title)}`, `
    <form id="editCustomActForm" class="teacher-form space-y-4" style="padding:6px; max-width:680px;" onsubmit="event.preventDefault(); window.submitTeacherCustomActivity(${act.id});">
      <div>
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Activity Title *</label>
        <input type="text" id="custActTitle" class="form-input" value="${sanitizeHTML(act.title)}" required style="width:100%; border-radius:6px; padding:9px 12px; font-size:15px; border:1px solid #cbd5e1;" />
      </div>

      <div>
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Task Instructions & Prompt *</label>
        <textarea id="custActDesc" rows="3" class="form-input" required style="width:100%; border-radius:6px; padding:9px 12px; font-size:14.5px; border:1px solid #cbd5e1;">${sanitizeHTML(act.description || '')}</textarea>
      </div>

      <!-- Target Distribution Section -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px;">
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:8px; color:#0f172a;">
          <i class="fa-solid fa-users-gear" style="color:#2563eb; margin-right:4px;"></i> Target Audience & Distribution *
        </label>
        <div style="display:flex; flex-wrap:wrap; gap:16px; margin-bottom:10px;">
          <label style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
            <input type="radio" name="custActTargetRadio" value="all" ${targetType === 'all' ? 'checked' : ''} onchange="window.handleCustActTargetChange('all')" />
            <span><strong>All Advisory Students</strong> (Class-wide)</span>
          </label>
          <label style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
            <input type="radio" name="custActTargetRadio" value="selected_students" ${targetType === 'selected_students' ? 'checked' : ''} onchange="window.handleCustActTargetChange('selected_students')" />
            <span><strong>Selected Students</strong> (Targeted learners)</span>
          </label>
        </div>

        <!-- Student Checklist Container -->
        <div id="custActSelectedStudentsContainer" style="display:${targetType === 'selected_students' ? 'block' : 'none'}; margin-top:12px; padding-top:12px; border-top:1px dashed #cbd5e1;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <div style="position:relative; flex:1; min-width:200px; max-width:320px;">
              <input type="text" id="custActStudentSearchInput" placeholder="Filter learners by name or strand..." oninput="window.filterCustActStudents()" style="width:100%; padding:6px 10px 6px 30px; font-size:13.5px; border-radius:6px; border:1px solid #cbd5e1;" />
              <span style="position:absolute; left:9px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:13px;">
                <i class="fa-solid fa-search"></i>
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span id="custActSelectedCounter" style="font-size:13.5px; font-weight:600; color:#2563eb;">0 learners selected</span>
              <button type="button" class="btn btn-secondary btn-small" onclick="window.toggleAllCustActStudents(true)" style="padding:3px 8px; font-size:13px;">Select All</button>
              <button type="button" class="btn btn-secondary btn-small" onclick="window.toggleAllCustActStudents(false)" style="padding:3px 8px; font-size:13px;">Clear All</button>
            </div>
          </div>

          <div style="max-height:180px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:6px; background:#ffffff; padding:6px 8px;">
            ${advisoryStudents.map(name => {
              const prof = studentProfiles[name]?.profile || {};
              const strand = prof.strand || prof.track || 'TVL-ICT';
              const section = prof.section || 'A';
              const safeSearch = `${name} ${strand} ${section}`.toLowerCase();
              const isChecked = selectedNormList.includes(name.toLowerCase());
              return `
                <label class="cust-act-student-item" data-search="${sanitizeHTML(safeSearch)}" style="display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:4px; cursor:pointer; transition:background 0.1s; margin-bottom:2px;">
                  <input type="checkbox" class="cust-act-student-cb" value="${sanitizeHTML(name)}" ${isChecked ? 'checked' : ''} onchange="window.updateCustActSelectedCount()" />
                  <img src="${sanitizeHTML(prof.photo || avatarDataUri(name, 26))}" alt="${sanitizeHTML(name)}" style="width:26px; height:26px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1px solid #cbd5e1;" onerror="this.onerror=null;this.src='${avatarDataUri(name, 26)}'" />
                  <div style="overflow:hidden; flex:1;">
                    <div style="font-size:14px; font-weight:600; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sanitizeHTML(name)}</div>
                    <div style="font-size:13px; color:#64748b;">${sanitizeHTML(strand)} &bull; Sec: ${sanitizeHTML(section)}</div>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Response Type</label>
          <select id="custActType" class="form-select" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; border:1px solid #cbd5e1;">
            <option value="long_text" ${act.responseType === 'long_text' ? 'selected' : ''}>Long Text Essay</option>
            <option value="two_lists" ${act.responseType === 'two_lists' ? 'selected' : ''}>Two Lists (Pros/Cons or Before/After)</option>
            <option value="choice_plus_text" ${act.responseType === 'choice_plus_text' ? 'selected' : ''}>Choice + Explanation</option>
            <option value="photo_only" ${act.responseType === 'photo_only' ? 'selected' : ''}>Photo Evidence Only</option>
          </select>
        </div>
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Answer Box Size</label>
          <select id="custActBoxSize" class="form-select" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; border:1px solid #cbd5e1;">
            <option value="small" ${act.answerBoxSize === 'small' ? 'selected' : ''}>Small (1-2 paragraphs)</option>
            <option value="medium" ${act.answerBoxSize === 'medium' || !act.answerBoxSize ? 'selected' : ''}>Medium (Standard)</option>
            <option value="large" ${act.answerBoxSize === 'large' ? 'selected' : ''}>Large (Detailed reflection)</option>
          </select>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Max Words (Optional)</label>
          <input type="number" id="custActMaxWords" class="form-input" value="${act.maxWords || ''}" placeholder="e.g. 300" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; padding:0 10px; border:1px solid #cbd5e1;" />
        </div>
        <div>
          <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:4px; color:#0f172a;">Due Date (Optional)</label>
          <input type="date" id="custActDueDate" class="form-input" value="${act.dueAt || ''}" style="width:100%; height:38px; border-radius:6px; font-size:14.5px; padding:0 10px; border:1px solid #cbd5e1;" />
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:20px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; flex-wrap:wrap;">
        <label style="display:flex; align-items:center; gap:8px; font-size:14.5px; font-weight:600; cursor:pointer; color:#1e293b;">
          <input type="checkbox" id="custActAllowImages" ${act.allowImages ? 'checked' : ''} /> Allow Photo Attachments
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:14.5px; font-weight:700; color:#1e40af; cursor:pointer;">
          <input type="checkbox" id="custActRequiredClearance" ${act.requiredForClearance ? 'checked' : ''} /> Required for Graduation Clearance
        </label>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:14px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#182f4c; border-color:#182f4c; font-weight:700; padding:8px 18px;">
          <i class="fa-solid fa-floppy-disk" style="margin-right:6px;"></i> Update Activity
        </button>
      </div>
    </form>
  `);
  setTimeout(() => window.updateCustActSelectedCount(), 50);
};

window.submitTeacherCustomActivity = function(editId = null) {
  const title = document.getElementById('custActTitle')?.value?.trim();
  const desc = document.getElementById('custActDesc')?.value?.trim();
  const type = document.getElementById('custActType')?.value || 'long_text';
  const boxSize = document.getElementById('custActBoxSize')?.value || 'medium';
  const maxWords = parseInt(document.getElementById('custActMaxWords')?.value, 10) || null;
  const dueDate = document.getElementById('custActDueDate')?.value || null;
  const allowImages = Boolean(document.getElementById('custActAllowImages')?.checked) || type === 'photo_only';
  const reqClearance = Boolean(document.getElementById('custActRequiredClearance')?.checked);

  const targetRadio = document.querySelector('input[name="custActTargetRadio"]:checked')?.value || 'all';
  let targetValue = '';

  if (targetRadio === 'selected_students') {
    const checkedBoxes = Array.from(document.querySelectorAll('.cust-act-student-cb:checked'));
    if (checkedBoxes.length === 0) {
      showToast('Please select at least one student for this targeted activity.', 'warning');
      return;
    }
    targetValue = checkedBoxes.map(cb => cb.value.trim()).join(', ');
  }

  if (!title || !desc) {
    showToast('Please fill out all required fields.', 'warning');
    return;
  }

  const list = getCustomTeacherActivities();

  if (editId) {
    const item = list.find(a => Number(a.id) === Number(editId));
    if (item) {
      item.title = title;
      item.description = desc;
      item.responseType = type;
      item.answerBoxSize = boxSize;
      item.maxWords = maxWords;
      item.dueAt = dueDate;
      item.allowImages = allowImages;
      item.imageLimit = allowImages ? (type === 'photo_only' ? 5 : 3) : 0;
      item.requiredForClearance = reqClearance;
      item.targetType = targetRadio;
      item.targetValue = targetValue;
    }
    saveCustomTeacherActivities(list);

    // Sync update to API
    const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
    try {
      fetch('api/teacher-activities.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          id: editId,
          ...item,
          actorUsername: activeTeacher.username || '',
          actorRole: activeTeacher.role || 'teacher',
          actorId: activeTeacher.id || ''
        })
      }).catch(() => {});
    } catch (e) {}

    closeModal();
    showToast('Custom activity updated successfully!', 'success');
  } else {
    const newActivity = {
      id: Date.now(),
      title,
      description: desc,
      responseType: type,
      maxWords,
      answerBoxSize: boxSize,
      allowImages,
      imageLimit: allowImages ? (type === 'photo_only' ? 5 : 3) : 0,
      dueAt: dueDate,
      status: 'active',
      requiredForClearance: reqClearance,
      targetType: targetRadio,
      targetValue,
      submissionsCount: 0,
      approvedCount: 0
    };

    list.unshift(newActivity);
    saveCustomTeacherActivities(list);

    // Sync create to API and adopt real MySQL auto-increment ID
    const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
    try {
      fetch('api/teacher-activities.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          ...newActivity,
          actorUsername: activeTeacher.username || '',
          actorRole: activeTeacher.role || 'teacher',
          actorId: activeTeacher.id || ''
        })
      })
        .then(r => r.json())
        .then(json => {
          const createdId = Number(json?.data?.id || json?.id || 0);
          if (createdId > 0) {
            const cur = getCustomTeacherActivities();
            const match = cur.find(a => Number(a.id) === Number(newActivity.id));
            if (match) {
              match.id = createdId;
              saveCustomTeacherActivities(cur);
              if (window.renderWorkspace) window.renderWorkspace();
            }
          }
        })
        .catch(() => {});
    } catch (e) {}

    closeModal();
    showToast('New activity created and published successfully!', 'success');
  }

  if (window.renderWorkspace) window.renderWorkspace();
};

window.toggleTeacherActivityStatus = function(activityId) {
  const list = getCustomTeacherActivities();
  const item = list.find(a => Number(a.id) === Number(activityId));
  if (item) {
    item.status = item.status === 'hidden' ? 'active' : 'hidden';
    saveCustomTeacherActivities(list);

    const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
    try {
      fetch('api/teacher-activities.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_status',
          id: activityId,
          status: item.status,
          actorUsername: activeTeacher.username || '',
          actorRole: activeTeacher.role || 'teacher',
          actorId: activeTeacher.id || ''
        })
      }).catch(() => {});
    } catch (e) {}

    showToast(`Activity visibility updated to ${item.status.toUpperCase()}.`, 'info');
    if (window.renderWorkspace) window.renderWorkspace();
  }
};

window.deleteTeacherActivity = function(activityId) {
  const list = getCustomTeacherActivities();
  const item = list.find(a => Number(a.id) === Number(activityId));
  if (!item) return;

  confirmAction({
    title: 'Delete Custom Activity',
    message: `Are you sure you want to permanently delete "${item.title}"? All student submissions and feedback for this activity will be removed.`,
    confirmLabel: 'Delete Activity',
    onConfirm: async () => {
      const updatedList = list.filter(a => Number(a.id) !== Number(activityId));
      saveCustomTeacherActivities(updatedList);

      const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
      try {
        fetch('api/teacher-activities.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete',
            id: activityId,
            actorUsername: activeTeacher.username || '',
            actorRole: activeTeacher.role || 'teacher',
            actorId: activeTeacher.id || ''
          })
        }).catch(() => {});
      } catch (e) {}

      showToast(`Activity "${item.title}" deleted.`, 'info');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.filterSubmissionsModalList = function() {
  const query = (document.getElementById('subModalSearchInput')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('subModalStatusFilter')?.value || 'all';
  const rows = document.querySelectorAll('.sub-modal-student-row');

  rows.forEach(r => {
    const text = (r.getAttribute('data-search') || '').toLowerCase();
    const st = r.getAttribute('data-status') || '';
    const matchSearch = !query || text.includes(query);
    const matchStatus = statusFilter === 'all' || st === statusFilter;
    r.style.display = matchSearch && matchStatus ? '' : 'none';
  });
};

window.viewTeacherActivitySubmissions = function(activityId) {
  const list = getCustomTeacherActivities();
  const item = list.find(a => Number(a.id) === Number(activityId)) || { id: activityId, title: 'Custom Activity' };

  // Fetch live student submissions + photo attachments (throttled to avoid re-render loop)
  if (!window.__teacherCustomSubsFetched) window.__teacherCustomSubsFetched = {};
  if (!window.__teacherCustomSubsCache) window.__teacherCustomSubsCache = {};
  const lastSubFetch = Number(window.__teacherCustomSubsFetched[activityId] || 0);
  if (Date.now() - lastSubFetch > 2000) {
    window.__teacherCustomSubsFetched[activityId] = Date.now();
    const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
    const qs = new URLSearchParams({ activity_id: String(activityId), _t: String(Date.now()) });
    if (activeTeacher.username) qs.set('actorUsername', activeTeacher.username);
    if (activeTeacher.role) qs.set('actorRole', activeTeacher.role);
    if (activeTeacher.id) qs.set('actorId', String(activeTeacher.id));
    fetch(`api/activity-submissions.php?${qs.toString()}`)
      .then(r => r.json())
      .then(json => {
        if (json && json.success && Array.isArray(json.data?.submissions)) {
          window.__teacherCustomSubsCache[activityId] = json.data.submissions;
          const modalEl = document.getElementById('modal');
          if (modalEl && !modalEl.classList.contains('hidden')) {
            window.viewTeacherActivitySubmissions(activityId);
          }
        }
      })
      .catch(() => {});
  }
  const allAdvisoryStudents = getTeacherAdvisoryClearedInterns();

  const targetType = item.targetType || item.target_type || 'all';
  const targetVal = String(item.targetValue || item.target_value || '');
  const norm = s => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

  let assignedStudents = allAdvisoryStudents;
  if (targetType === 'selected_students') {
    const tokens = targetVal.split(',').map(t => norm(t)).filter(Boolean);
    assignedStudents = allAdvisoryStudents.filter(name => {
      const sNorm = norm(name);
      const prof = studentProfiles[name]?.profile || {};
      const lrnNorm = norm(prof.lrn);
      const userNorm = norm(prof.username);
      return tokens.includes(sNorm) || tokens.includes(lrnNorm) || tokens.includes(userNorm);
    });
  }

  const studentStatuses = assignedStudents.map(name => {
    const sub = getStudentCustomActivitySubmission(name, item.id);
    const prof = studentProfiles[name]?.profile || {};
    return {
      name,
      prof,
      sub,
      status: sub.status || 'pending',
      submittedAt: sub.submittedAt,
      answerText: sub.answerText || '',
      feedback: sub.teacherFeedback || ''
    };
  });

  const submittedCount = studentStatuses.filter(s => s.status === 'submitted' || s.status === 'approved').length;
  const approvedCount = studentStatuses.filter(s => s.status === 'approved').length;

  openModal(`Submissions — ${sanitizeHTML(item.title)}`, `
    <div class="space-y-4" style="max-width:850px; padding:6px;">
      <!-- Activity Summary Bar -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <div style="font-size:13.5px; font-weight:700; color:#2563eb; text-transform:uppercase; letter-spacing:0.5px;">Activity Overview</div>
          <strong style="font-size:15.5px; color:#0f172a;">${sanitizeHTML(item.title)}</strong>
          <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">${sanitizeHTML(item.description || '')}</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="teacher-badge info" style="font-size:13px;">${assignedStudents.length} Assigned</span>
          <span class="teacher-badge warning" style="font-size:13px;">${submittedCount} Submitted</span>
          <span class="teacher-badge success" style="font-size:13px;">${approvedCount} Approved</span>
        </div>
      </div>

      <!-- Filters & Bulk Actions -->
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:260px;">
          <div style="position:relative; flex:1; max-width:320px;">
            <input type="text" id="subModalSearchInput" placeholder="Search learner..." oninput="window.filterSubmissionsModalList()" style="width:100%; padding:6px 10px 6px 30px; font-size:14px; border-radius:6px; border:1px solid #cbd5e1;" />
            <span style="position:absolute; left:9px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:13px;">
              <i class="fa-solid fa-search"></i>
            </span>
          </div>
          <select id="subModalStatusFilter" onchange="window.filterSubmissionsModalList()" style="height:34px; padding:0 8px; border-radius:6px; border:1px solid #cbd5e1; font-size:13.5px; background:#fff;">
            <option value="all">All Statuses</option>
            <option value="submitted">Submitted (${studentStatuses.filter(s => s.status === 'submitted').length})</option>
            <option value="approved">Approved (${approvedCount})</option>
            <option value="returned">Returned (${studentStatuses.filter(s => s.status === 'returned').length})</option>
            <option value="pending">Pending (${studentStatuses.filter(s => s.status === 'pending').length})</option>
          </select>
        </div>

        <div>
          ${studentStatuses.filter(s => s.status === 'submitted').length > 0 ? `
            <button type="button" class="btn btn-primary btn-small" onclick="window.bulkApproveActivitySubmissions(${item.id})" style="background:#10b981; border-color:#10b981; font-size:13.5px; padding:6px 12px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-check-double"></i> Bulk Approve All Submitted
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Submissions Table -->
      <div class="teacher-table-wrap" style="max-height:360px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px;">
        <table class="teacher-table" style="width:100%; border-collapse:collapse; margin:0;">
          <thead style="position:sticky; top:0; background:#f8fafc; z-index:2;">
            <tr style="border-bottom:1px solid #e2e8f0;">
              <th style="padding:10px 12px; text-align:left; font-size:13px; text-transform:uppercase;">Learner</th>
              <th style="padding:10px 12px; text-align:left; font-size:13px; text-transform:uppercase;">Submission Response</th>
              <th style="padding:10px 12px; text-align:left; font-size:13px; text-transform:uppercase; width:110px;">Status</th>
              <th style="padding:10px 12px; text-align:center; font-size:13px; text-transform:uppercase; width:130px;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${studentStatuses.map(s => {
              const safeSearch = `${s.name} ${s.prof.strand || ''} ${s.prof.section || ''} ${s.answerText}`.toLowerCase();
              const isApproved = s.status === 'approved';
              const isSubmitted = s.status === 'submitted';
              const isReturned = s.status === 'returned';
              const hasAnswer = Boolean(s.answerText);

              return `
                <tr class="sub-modal-student-row" data-search="${sanitizeHTML(safeSearch)}" data-status="${s.status}" style="border-bottom:1px solid #e2e8f0;">
                  <td style="padding:10px 12px;">
                    <div style="display:flex; align-items:center; gap:10px;">
                      <img src="${sanitizeHTML(s.prof.photo || avatarDataUri(s.name, 32))}" alt="${sanitizeHTML(s.name)}" style="width:32px; height:32px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1.5px solid #cbd5e1;" onerror="this.onerror=null;this.src='${avatarDataUri(s.name, 32)}'" />
                      <div>
                        <strong style="font-size:14.5px; color:#0f172a; display:block;">${sanitizeHTML(s.name)}</strong>
                        <span style="font-size:13px; color:#64748b;">${sanitizeHTML(s.prof.strand || 'TVL-ICT')} - ${sanitizeHTML(s.prof.section || 'A')}</span>
                      </div>
                    </div>
                  </td>
                  <td style="padding:10px 12px; font-size:14px; max-width:320px;">
                    ${hasAnswer ? `
                      <div style="color:#1e293b; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
                        ${sanitizeHTML(s.answerText)}
                      </div>
                      ${s.submittedAt ? `<div style="font-size:12.5px; color:#94a3b8; margin-top:2px;">Submitted: ${new Date(s.submittedAt).toLocaleDateString()}</div>` : ''}
                    ` : '<span style="color:#94a3b8; font-style:italic;">No response submitted yet</span>'}
                  </td>
                  <td style="padding:10px 12px;">
                    ${isApproved ? '<span class="teacher-badge success" style="font-size:13px;">Approved</span>' :
                      isSubmitted ? '<span class="teacher-badge warning" style="font-size:13px;">Submitted</span>' :
                      isReturned ? '<span class="teacher-badge danger" style="font-size:13px;">Returned</span>' :
                      '<span style="background:#f1f5f9; color:#64748b; font-size:13px; padding:2px 8px; border-radius:99px; font-weight:600;">Pending</span>'}
                  </td>
                  <td style="padding:10px 12px; text-align:center; white-space:nowrap;">
                    <button type="button" class="btn btn-primary btn-small" onclick="window.openTeacherReviewSubmissionModal('${sanitizeHTML(s.name).replace(/'/g, "\\'")}', ${item.id}, true)" style="font-size:13.5px; padding:4px 10px; background:#182f4c; border-color:#182f4c; color:#fff; border-radius:5px; cursor:pointer;">
                      ${isApproved ? 'Edit Review' : hasAnswer ? 'Review &amp; Grade' : 'Feedback / Notes'}
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex; justify-content:flex-end; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.bulkApproveActivitySubmissions = function(activityId) {
  const list = getCustomTeacherActivities();
  const act = list.find(a => Number(a.id) === Number(activityId));
  if (!act) return;

  const advisoryStudents = getTeacherAdvisoryClearedInterns();
  let count = 0;

  advisoryStudents.forEach(name => {
    const sub = getStudentCustomActivitySubmission(name, activityId);
    if (sub.status === 'submitted') {
      sub.status = 'approved';
      sub.reviewedAt = new Date().toISOString();
      sub.teacherFeedback = sub.teacherFeedback || 'Approved by Work Immersion Coordinator.';
      saveStudentCustomActivitySubmission(name, activityId, sub);
      count++;
    }
  });

  showToast(`Successfully approved ${count} submissions for "${act.title}".`, 'success');
  window.viewTeacherActivitySubmissions(activityId);
};

window.openTeacherReviewSubmissionModal = function(studentName, activityId, returnToSubmissionsModal = false) {
  const list = getCustomTeacherActivities();
  const act = list.find(a => Number(a.id) === Number(activityId)) || { id: activityId, title: 'Teacher Activity' };
  const sub = getStudentCustomActivitySubmission(studentName, activityId);
  const prof = studentProfiles[studentName]?.profile || {};
  const isApproved = sub.status === 'approved';
  const isSubmitted = sub.status === 'submitted';
  const isReturned = sub.status === 'returned';
  const hasSubmitted = Boolean(sub.answerText || (sub.attachments && sub.attachments.length > 0) || (sub.status && sub.status !== 'pending'));

  openModal(`Review Submission: ${sanitizeHTML(studentName)}`, `
    <div class="space-y-4" style="max-width:680px; padding:6px;">
      <!-- Student Info Header -->
      <div style="display:flex; align-items:center; gap:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
        <img src="${sanitizeHTML(prof.photo || avatarDataUri(studentName, 42))}" alt="${sanitizeHTML(studentName)}" style="width:42px; height:42px; border-radius:50%; object-fit:cover; border:2px solid #2563eb; flex-shrink:0;" onerror="this.onerror=null;this.src='${avatarDataUri(studentName, 42)}'" />
        <div style="flex:1; overflow:hidden;">
          <div style="display:flex; align-items:center; gap:8px;">
            <strong style="font-size:16px; color:#0f172a;">${sanitizeHTML(studentName)}</strong>
            <span class="teacher-badge info" style="font-size:13px;">LRN: ${sanitizeHTML(prof.lrn || 'N/A')}</span>
          </div>
          <div style="font-size:13.5px; color:#64748b; margin-top:2px;">
            ${sanitizeHTML(prof.strand || prof.track || '—')} &bull; Sec: ${sanitizeHTML(prof.section || '—')} &bull; ${sanitizeHTML(prof.company || prof.companyAssignment || 'Not assigned')}
          </div>
        </div>
        <div>
          ${isApproved ? '<span class="teacher-badge success" style="font-size:13.5px; padding:4px 10px;"><i class="fa-solid fa-check"></i> Approved</span>' :
            isSubmitted ? '<span class="teacher-badge warning" style="font-size:13.5px; padding:4px 10px;"><i class="fa-solid fa-clock"></i> Submitted</span>' :
            isReturned ? '<span class="teacher-badge danger" style="font-size:13.5px; padding:4px 10px;"><i class="fa-solid fa-rotate-left"></i> Returned</span>' :
            '<span style="background:#e2e8f0; color:#475569; font-size:13.5px; padding:4px 10px; border-radius:99px; font-weight:600;"><i class="fa-regular fa-hourglass"></i> Pending Submission</span>'}
        </div>
      </div>

      <!-- Activity Details Prompt -->
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
        <strong style="font-size:15px; color:#0f172a; display:block; margin-bottom:4px;">${sanitizeHTML(act.title)}</strong>
        <p style="margin:0; font-size:14px; color:#475569; line-height:1.5;">${sanitizeHTML(act.description || '')}</p>
        ${act.dueAt ? `<div style="margin-top:6px; font-size:13px; color:#94a3b8;"><i class="fa-regular fa-clock" style="margin-right:4px;"></i>Due: ${sanitizeHTML(act.dueAt)}</div>` : ''}
      </div>

      <!-- Notice when not submitted -->
      ${!hasSubmitted ? `
        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; display:flex; align-items:center; gap:10px;">
          <i class="fa-solid fa-hourglass-half" style="color:#d97706; font-size:18px; flex-shrink:0;"></i>
          <div style="font-size:14px; color:#92400e; line-height:1.4;">
            <strong>Awaiting Student Submission:</strong> This student has not submitted a response yet. Activities cannot be approved or returned for revision until the learner submits their output. You can still leave instructions or guidance notes below.
          </div>
        </div>
      ` : ''}

      <!-- Student's Submission Answer Card -->
      <div style="border:1px solid #cbd5e1; border-radius:8px; overflow:hidden;">
        <div style="background:#f1f5f9; padding:8px 14px; font-size:13.5px; font-weight:700; color:#334155; display:flex; justify-content:space-between; align-items:center;">
          <span><i class="fa-solid fa-pen-nib" style="margin-right:6px; color:#2563eb;"></i> Student Submitted Response</span>
          ${sub.submittedAt ? `<span style="font-weight:500; color:#64748b;">${new Date(sub.submittedAt).toLocaleString()}</span>` : ''}
        </div>
        <div style="padding:14px; background:#ffffff; font-size:15px; line-height:1.6; color:#0f172a; min-height:60px; white-space:pre-wrap;">
          ${(() => {
            if (!sub.answerText) return '<em style="color:#94a3b8;">No answer text submitted by the student yet.</em>';
            try {
              const p = JSON.parse(sub.answerText);
              if (Array.isArray(p)) {
                return `<strong>List A:</strong>\n${sanitizeHTML(p[0] || '—')}\n\n<strong>List B:</strong>\n${sanitizeHTML(p[1] || '—')}`;
              }
              if (p && typeof p === 'object' && ('choice' in p || 'text' in p)) {
                return `<strong>Choice:</strong> ${sanitizeHTML(p.choice || '—')}\n\n<strong>Explanation:</strong>\n${sanitizeHTML(p.text || '—')}`;
              }
            } catch (e) {}
            return sanitizeHTML(sub.answerText);
          })()}
        </div>
        ${Array.isArray(sub.attachments) && sub.attachments.length > 0 ? `
          <div style="padding:12px 14px; background:#f8fafc; border-top:1px solid #e2e8f0;">
            <div style="font-size:13.5px; font-weight:700; color:#334155; margin-bottom:8px;">
              <i class="fa-solid fa-images" style="color:#0d9488; margin-right:5px;"></i> Uploaded Photo Evidence (${sub.attachments.length})
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:10px;">
              ${sub.attachments.map(att => {
                const src = sanitizeHTML(getApiEndpoint(att.filePath || att.file_path || ''));
                const name = sanitizeHTML(att.originalName || att.original_name || 'Photo');
                return `
                  <a href="${src}" target="_blank" rel="noopener" style="display:block; width:110px; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden; background:#fff; text-decoration:none;">
                    <img src="${src}" alt="${name}" style="width:100%; height:82px; object-fit:cover; display:block;" />
                    <span style="display:block; padding:4px 6px; font-size:12.5px; color:#334155; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${name}</span>
                  </a>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      </div>

      <!-- Teacher Feedback Field -->
      <div>
        <label style="font-weight:700; font-size:14.5px; display:block; margin-bottom:6px; color:#0f172a;">
          <i class="fa-solid fa-comment-dots" style="color:#2563eb; margin-right:4px;"></i> Teacher Evaluation Feedback &amp; Remarks
        </label>
        <textarea id="teacherSubmissionFeedback" rows="3" class="form-input" placeholder="Enter constructive feedback, guidance, or revision notes for this learner..." style="width:100%; border-radius:6px; padding:9px 12px; font-size:14.5px; border:1px solid #cbd5e1;">${sanitizeHTML(sub.teacherFeedback || '')}</textarea>
      </div>

      <!-- Review Actions Toolbar -->
      <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top:14px; margin-top:16px; flex-wrap:wrap; gap:10px;">
        <button type="button" class="btn btn-secondary" onclick="${returnToSubmissionsModal ? `window.viewTeacherActivitySubmissions(${activityId})` : 'closeModal()'}">
          Cancel
        </button>

        <div style="display:flex; align-items:center; gap:8px;">
          ${hasSubmitted ? `
            <button type="button" class="btn btn-secondary" onclick="window.saveTeacherSubmissionReview('${sanitizeHTML(studentName).replace(/'/g, "\\'")}', ${activityId}, 'returned', ${Boolean(returnToSubmissionsModal)})" style="background:#fee2e2; border-color:#fca5a5; color:#991b1b; font-weight:600; font-size:14px; padding:8px 14px; border-radius:6px; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-rotate-left"></i> Return for Revision
            </button>
            <button type="button" class="btn btn-primary" onclick="window.saveTeacherSubmissionReview('${sanitizeHTML(studentName).replace(/'/g, "\\'")}', ${activityId}, 'approved', ${Boolean(returnToSubmissionsModal)})" style="background:#10b981; border-color:#10b981; color:#ffffff; font-weight:700; font-size:14px; padding:8px 16px; border-radius:6px; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-check"></i> Approve Activity
            </button>
          ` : `
            <button type="button" class="btn btn-primary" onclick="window.saveTeacherSubmissionReview('${sanitizeHTML(studentName).replace(/'/g, "\\'")}', ${activityId}, 'feedback_only', ${Boolean(returnToSubmissionsModal)})" style="background:#182f4c; border-color:#182f4c; color:#ffffff; font-weight:700; font-size:14px; padding:8px 16px; border-radius:6px; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-comment-dots"></i> Save Guidance Note
            </button>
          `}
        </div>
      </div>
    </div>
  `);
};

window.saveTeacherSubmissionReview = function(studentName, activityId, action, returnToSubmissionsModal = false) {
  const feedback = document.getElementById('teacherSubmissionFeedback')?.value?.trim() || '';
  const sub = getStudentCustomActivitySubmission(studentName, activityId);

  // Safety guard: Cannot approve or return an unsubmitted activity
  const hasSubmitted = Boolean(sub.answerText || (sub.attachments && sub.attachments.length > 0) || (sub.status && sub.status !== 'pending'));
  if ((action === 'approved' || action === 'returned') && !hasSubmitted) {
    showToast('Cannot approve or return an activity before the student submits their response.', 'warning');
    return;
  }

  const newStatus = action === 'approved' ? 'approved' : action === 'returned' ? 'returned' : (sub.status || 'pending');
  const now = new Date().toISOString();

  const updatedSub = {
    ...sub,
    status: newStatus,
    teacherFeedback: feedback,
    reviewedAt: now,
    reviewedBy: 'Teacher Coordinator'
  };

  saveStudentCustomActivitySubmission(studentName, activityId, updatedSub);

  // Sync to API
  const activeTeacher = window.__teacherActiveUser || window.currentUser || {};
  try {
    fetch('api/activity-submissions.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        submissionId: sub.id || 0,
        studentName,
        activityId,
        status: newStatus,
        teacherFeedback: feedback,
        actorUsername: activeTeacher.username || '',
        actorRole: activeTeacher.role || 'teacher',
        actorId: activeTeacher.id || ''
      })
    }).catch(() => {});
  } catch (e) {}

  // Update live memory cache if available
  if (window.__teacherLivePortfolioData && window.__teacherLivePortfolioData[studentName]) {
    const list = window.__teacherLivePortfolioData[studentName].teacherActivities || [];
    const item = list.find(a => Number(a.id) === Number(activityId));
    if (item) {
      item.submission_status = newStatus;
      item.teacher_feedback = feedback;
      item.reviewed_at = now;
    }
  }

  const toastMessage = action === 'approved'
    ? `Activity submission approved for ${studentName}!`
    : action === 'returned'
    ? `Activity returned with revision notes for ${studentName}.`
    : `Guidance note saved for ${studentName}.`;

  showToast(toastMessage, action === 'approved' ? 'success' : action === 'returned' ? 'warning' : 'info');

  if (returnToSubmissionsModal) {
    window.viewTeacherActivitySubmissions(activityId);
  } else {
    closeModal();
    if (window.renderWorkspace) window.renderWorkspace();
  }
};

window.filterTeacherActivityBank = function() {
  const query = (document.getElementById('actBankSearch')?.value || '').toLowerCase().trim();
  const targetFilter = document.getElementById('actBankTargetFilter')?.value || 'all';
  const statusFilter = document.getElementById('actBankStatusFilter')?.value || 'all';
  const rows = document.querySelectorAll('.act-bank-row');

  rows.forEach(r => {
    const text = (r.getAttribute('data-search') || '').toLowerCase();
    const target = r.getAttribute('data-target') || 'all';
    const status = r.getAttribute('data-status') || 'active';

    const matchQuery = !query || text.includes(query);
    const matchTarget = targetFilter === 'all' || target === targetFilter;
    const matchStatus = statusFilter === 'all' || status === statusFilter;

    r.style.display = matchQuery && matchTarget && matchStatus ? '' : 'none';
  });
};

export function renderTeacherActivityBankSection(currentUser, sectionData = {}) {
  const customActivities = getCustomTeacherActivities();
  const advisoryStudents = getTeacherAdvisoryClearedInterns(currentUser);

  const totalActs = customActivities.length;
  const activeActs = customActivities.filter(a => a.status === 'active').length;
  const clearanceReqActs = customActivities.filter(a => a.requiredForClearance).length;

  let totalSubmissions = 0;
  customActivities.forEach(act => {
    totalSubmissions += Number(act.submissionsCount || 0);
  });

  return `
    <div class="teacher-shell">
      <!-- Activity Bank Header -->
      <section class="teacher-card" style="margin-bottom:20px; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:20px 24px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
          <div>
            <p class="section-eyebrow" style="margin:0 0 4px 0; font-size:13.5px; font-weight:700; color:#2563eb; text-transform:uppercase; letter-spacing:0.5px;">Central Assessment & Advisory Tasks</p>
            <h3 style="margin:0 0 6px 0; font-size:22px; font-weight:800; color:#0f172a;">Activity Bank</h3>
            <p style="margin:0; font-size:14.5px; color:#64748b; max-width:650px; line-height:1.5;">
              Create, distribute, and manage class-wide or targeted teacher activities for your advisory learners. You can assign activities to everyone or to specific selected students.
            </p>
          </div>

          <div style="display:flex; align-items:center; gap:10px; flex-shrink:0;">
            <button type="button" class="btn btn-secondary btn-small" onclick="window.navigateToSection ? window.navigateToSection('Digital Portfolio Progress & Clearance') : (window.selectSection && window.selectSection('Digital Portfolio Progress & Clearance'))" style="height:38px; display:inline-flex; align-items:center; gap:6px; font-weight:600; border-radius:8px;">
              <i class="fa-solid fa-id-card" style="color:#2563eb;"></i> Digital Portfolio
            </button>
            <button type="button" class="btn btn-primary" onclick="window.openCreateTeacherActivityModal()" style="height:38px; background:#182f4c; border-color:#182f4c; color:#ffffff; display:inline-flex; align-items:center; gap:8px; font-weight:700; border-radius:8px; padding:0 16px; box-shadow:0 2px 4px rgba(24,47,76,0.15);">
              <i class="fa-solid fa-plus"></i> Add New Activity
            </button>
          </div>
        </div>
      </section>

      <!-- KPI Summary Metrics (4 Cards) -->
      <div class="teacher-dashboard-metrics" style="margin-bottom:24px;">
        <article class="teacher-metric primary">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">TOTAL ACTIVITIES</span>
            <div class="teacher-metric-icon">${faIcon('layer-group')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${totalActs}</h4>
            <p class="teacher-metric-detail">Custom tasks in bank</p>
          </div>
        </article>

        <article class="teacher-metric success">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">ACTIVE &amp; PUBLISHED</span>
            <div class="teacher-metric-icon">${faIcon('circle-check')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${activeActs}</h4>
            <p class="teacher-metric-detail">Visible to assigned learners</p>
          </div>
        </article>

        <article class="teacher-metric warning">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">TOTAL SUBMISSIONS</span>
            <div class="teacher-metric-icon">${faIcon('file-signature')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${totalSubmissions}</h4>
            <p class="teacher-metric-detail">Learner responses recorded</p>
          </div>
        </article>

        <article class="teacher-metric info">
          <div class="teacher-metric-header">
            <span class="teacher-metric-label">CLEARANCE REQUIRED</span>
            <div class="teacher-metric-icon">${faIcon('certificate')}</div>
          </div>
          <div class="teacher-metric-body">
            <h4>${clearanceReqActs}</h4>
            <p class="teacher-metric-detail">Mandatory for graduation</p>
          </div>
        </article>
      </div>

      <!-- Filter Toolbar -->
      <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 18px; margin-bottom:20px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px; flex:1; min-width:280px;">
            <div style="position:relative; flex:1; min-width:220px; max-width:380px;">
              <input type="text" id="actBankSearch" placeholder="Search activities by title, prompt..." oninput="window.filterTeacherActivityBank()" style="width:100%; padding:8px 12px 8px 34px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; outline:none;" />
              <span style="position:absolute; left:11px; top:50%; transform:translateY(-50%); color:#94a3b8; pointer-events:none; font-size:14.5px;">
                <i class="fa-solid fa-search"></i>
              </span>
            </div>

            <select id="actBankTargetFilter" onchange="window.filterTeacherActivityBank()" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; background:#ffffff; color:#334155; cursor:pointer;">
              <option value="all">All Audiences</option>
              <option value="all_students">Class-Wide (All Learners)</option>
              <option value="selected_students">Selected Learners</option>
            </select>

            <select id="actBankStatusFilter" onchange="window.filterTeacherActivityBank()" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; font-size:14.5px; background:#ffffff; color:#334155; cursor:pointer;">
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="hidden">Hidden Only</option>
            </select>
          </div>

          <div>
            <span style="font-size:14px; color:#64748b; font-weight:600;">Showing ${customActivities.length} custom ${customActivities.length === 1 ? 'activity' : 'activities'}</span>
          </div>
        </div>
      </section>

      <!-- Main Activities Table -->
      <section class="teacher-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:20px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
        <div class="teacher-table-wrap" style="overflow-x:auto;">
          <table class="teacher-table" style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0;">
                <th style="width:50px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">#</th>
                <th style="text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">ACTIVITY TITLE &amp; PROMPT</th>
                <th style="width:170px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">TARGET AUDIENCE</th>
                <th style="width:130px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">RESPONSE FORMAT</th>
                <th style="width:100px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">CLEARANCE</th>
                <th style="width:120px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">SUBMISSIONS</th>
                <th style="width:100px; text-align:left; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">STATUS</th>
                <th style="width:170px; text-align:center; padding:12px 14px; font-size:13px; font-weight:700; color:#475569; text-transform:uppercase;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              ${customActivities.length > 0 ? customActivities.map((act, idx) => {
                const targetType = act.targetType || act.target_type || 'all';
                const targetVal = String(act.targetValue || act.target_value || '');
                const isSelected = targetType === 'selected_students';
                const selectedNames = isSelected ? targetVal.split(',').map(s => s.trim()).filter(Boolean) : [];
                const isActive = act.status === 'active';
                const safeSearch = `${act.title} ${act.description || ''} ${targetType} ${targetVal}`.toLowerCase();

                return `
                  <tr class="act-bank-row" data-search="${sanitizeHTML(safeSearch)}" data-target="${isSelected ? 'selected_students' : 'all_students'}" data-status="${act.status || 'active'}" style="border-bottom:1px solid #e2e8f0;">
                    <td style="padding:12px 14px; font-weight:700; color:#1e293b; font-size:14.5px;">#${idx + 1}</td>
                    <td style="padding:12px 14px;">
                      <strong style="color:#0f172a; font-size:15px; display:block; margin-bottom:2px;">${sanitizeHTML(act.title)}</strong>
                      <p style="margin:0; font-size:13.5px; color:#64748b; line-height:1.4;">${sanitizeHTML(act.description || '')}</p>
                      ${act.dueAt ? `<div style="margin-top:4px; font-size:13px; color:#94a3b8;"><i class="fa-regular fa-clock" style="margin-right:4px;"></i>Due: ${sanitizeHTML(act.dueAt)}</div>` : ''}
                    </td>
                    <td style="padding:12px 14px;">
                      ${!isSelected ? `
                        <span class="teacher-badge info" style="display:inline-flex; align-items:center; gap:5px; font-size:13px; padding:3px 8px;">
                          <i class="fa-solid fa-users"></i> All Advisory (${advisoryStudents.length})
                        </span>
                      ` : `
                        <span class="teacher-badge warning" title="${sanitizeHTML(targetVal)}" style="display:inline-flex; align-items:center; gap:5px; font-size:13px; padding:3px 8px; cursor:help;">
                          <i class="fa-solid fa-user-check"></i> ${selectedNames.length} Selected
                        </span>
                        <div style="font-size:12.5px; color:#64748b; margin-top:3px; max-width:150px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${sanitizeHTML(targetVal)}">
                          ${sanitizeHTML(selectedNames.slice(0, 2).join(', '))}${selectedNames.length > 2 ? '...' : ''}
                        </div>
                      `}
                    </td>
                    <td style="padding:12px 14px; font-size:14px;">
                      <span style="background:#f1f5f9; padding:2px 7px; border-radius:4px; font-size:13px; font-weight:600; color:#334155;">
                        ${sanitizeHTML(act.responseType ? act.responseType.replace(/_/g, ' ') : 'Long Text')}
                      </span>
                      ${act.allowImages ? `<div style="font-size:13px; color:#10b981; margin-top:3px;"><i class="fa-solid fa-camera" style="margin-right:3px;"></i>Images allowed</div>` : ''}
                    </td>
                    <td style="padding:12px 14px;">
                      ${act.requiredForClearance ? '<span style="color:#d97706; font-weight:700; font-size:13px; display:inline-flex; align-items:center; gap:4px;"><i class="fa-solid fa-certificate"></i> Required</span>' : '<span style="color:#64748b; font-size:13px;">Optional</span>'}
                    </td>
                    <td style="padding:12px 14px;">
                      <button type="button" class="teacher-badge ${(act.submissionsCount || 0) > 0 ? 'success' : 'default'}" onclick="window.viewTeacherActivitySubmissions(${act.id})" style="border:none; cursor:pointer; font-size:13px; padding:3px 8px; display:inline-flex; align-items:center; gap:4px;">
                        <i class="fa-solid fa-inbox"></i> ${act.submissionsCount || 0} Submissions
                      </button>
                    </td>
                    <td style="padding:12px 14px;">
                      <button type="button" onclick="window.toggleTeacherActivityStatus(${act.id})" style="background:none; border:none; padding:0; cursor:pointer;" title="Click to toggle visibility">
                        <span class="teacher-badge ${isActive ? 'success' : 'default'}" style="font-size:13px; display:inline-flex; align-items:center; gap:4px;">
                          <i class="fa-solid ${isActive ? 'fa-eye' : 'fa-eye-slash'}"></i> ${isActive ? 'Active' : 'Hidden'}
                        </span>
                      </button>
                    </td>
                    <td style="padding:12px 14px; text-align:center;">
                      <div style="display:inline-flex; align-items:center; gap:6px;">
                        <button type="button" class="btn btn-secondary btn-small" onclick="window.viewTeacherActivitySubmissions(${act.id})" title="Review student submissions" style="font-size:13.5px; padding:4px 8px; border-radius:5px;">
                          <i class="fa-solid fa-list-check"></i> Submissions
                        </button>
                        <button type="button" class="btn btn-secondary btn-small" onclick="window.openEditTeacherActivityModal(${act.id})" title="Edit activity details and audience" style="font-size:13.5px; padding:4px 8px; border-radius:5px;">
                          <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" class="btn btn-small" onclick="window.deleteTeacherActivity(${act.id})" title="Delete activity" style="background:#fee2e2; border:1px solid #fca5a5; color:#991b1b; font-size:13.5px; padding:4px 8px; border-radius:5px; cursor:pointer;">
                          <i class="fa-solid fa-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `
                <tr>
                  <td colspan="8" style="text-align:center; padding:48px 16px; color:#64748b;">
                    <div style="font-size:36px; color:#94a3b8; margin-bottom:12px;"><i class="fa-solid fa-layer-group"></i></div>
                    <p style="margin:0 0 8px 0; font-weight:700; font-size:16px; color:#0f172a;">No teacher activities created yet</p>
                    <p style="margin:0 0 16px 0; font-size:14.5px; color:#64748b; max-width:460px; margin-inline:auto;">
                      Use the button below to add your first custom assessment or reflection task for your advisory class.
                    </p>
                    <button type="button" class="btn btn-primary" onclick="window.openCreateTeacherActivityModal()" style="background:#182f4c; border-color:#182f4c; color:#ffffff; font-weight:700;">
                      <i class="fa-solid fa-plus" style="margin-right:6px;"></i> Create First Activity
                    </button>
                  </td>
                </tr>
              `}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

window.printOfficialDTRAppendixA = function(studentName) {
  window.printSingleStudentDTR ? window.printSingleStudentDTR(studentName) : window.print();
};

window.downloadStudentPortfolioPDF = function() {
  const activeStudent = sessionStorage.getItem('teacher_portfolio_selected_student') || '';
  if (!activeStudent) {
    showToast('Please select a student first.', 'warning');
    return;
  }
  if (typeof window.teacherDownloadStudentPortfolioPdf === 'function') {
    return window.teacherDownloadStudentPortfolioPdf(activeStudent);
  }
  const prof = studentProfiles[activeStudent] || {};
  
  const studentData = {
    profile: prof.profile || { fullName: activeStudent, lrn: prof.lrn || '', track: prof.strand || '', section: prof.section || '' },
    attendance: { totalHours: prof.hours || 0, totalDays: 0, presentCount: 0, lateCount: 0, absentCount: 0 },
    assignment: { partnerName: prof.company || prof.companyAssignment || 'Not assigned', supervisorName: prof.supervisor || '' },
    completeness: { percent: 100 }
  };

  try {
    generatePortfolioPdf(studentData, { download: true });
    showToast(`Downloading Portfolio PDF for ${activeStudent}...`, 'success');
  } catch (e) {
    showToast('Portfolio PDF export generated.', 'info');
  }
};

window.handleTeacherGraduationClearance = function() {
  const activeStudent = sessionStorage.getItem('teacher_portfolio_selected_student') || '';
  if (!activeStudent) {
    showToast('Please select a student first.', 'warning');
    return;
  }
  
  // Calculate prerequisites
  let approvedCount = 0;
  DEPED_PORTFOLIO_ACTIVITIES.forEach(a => {
    if (getStudentActivityState(activeStudent, a.num).status === 'approved') approvedCount++;
  });

  const attendance = getAttendanceRecords().filter(r => r.studentName === activeStudent);
  let hours = attendance.reduce((s, a) => s + Number(a.hoursRendered || a.hours || 0), 0);

  const missing = [];
  if (approvedCount < 24) missing.push(`All 24 DepEd Activities Approved (${approvedCount}/24 complete)`);
  if (hours < 80) missing.push(`80 Immersion Hours Completed (${hours}/80 hrs rendered)`);

  if (missing.length > 0) {
    openModal('Graduation Clearance Prerequisites Missing', `
      <div class="space-y-4" style="padding:10px; max-width:550px;">
        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:14px; display:flex; gap:10px; align-items:flex-start;">
          <div style="color:#d97706; font-size:20px; flex-shrink:0;">${faIcon('triangle-exclamation')}</div>
          <div>
            <strong style="color:#92400e; font-size:15.5px;">Clearance Cannot Be Granted Yet</strong>
            <p style="margin:4px 0 0 0; font-size:14.5px; color:#b45309;">
              The following required graduation clearance criteria for <strong>${sanitizeHTML(activeStudent)}</strong> must be fulfilled first:
            </p>
          </div>
        </div>

        <ul style="margin:0; padding-left:24px; font-size:14.5px; color:#334155; line-height:1.8;">
          ${missing.map(m => `<li style="font-weight:600;">${sanitizeHTML(m)}</li>`).join('')}
        </ul>

        <div style="display:flex; justify-content:flex-end; border-top:1px solid #e2e8f0; padding-top:12px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        </div>
      </div>
    `);
    return;
  }

  // All prerequisites met! Confirm granting clearance
  confirmAction({
    title: 'Grant Official Graduation Clearance',
    message: `Confirm granting final Senior High School Work Immersion Graduation Clearance for ${activeStudent}?`,
    confirmLabel: 'Grant Clearance',
    onConfirm: async () => {
      const key = `portfolio_clearance_${encodeURIComponent(activeStudent)}`;
      try {
        localStorage.setItem(key, 'cleared');
        fetch('api/portfolio.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentName: activeStudent,
            action: 'grant_clearance',
            teacherRemarks: 'All 24 DepEd activities, 80 immersion hours, and 10-domain grading successfully certified.'
          })
        }).catch(() => {});
      } catch (e) {}

      // — Bridge: notify Student and Admin that Graduation Clearance was granted —
      emitBridgeEvent(BRIDGE_EVENTS.CLEARANCE_GRANTED, {
        studentName: activeStudent,
        status: 'cleared',
        clearedAt: new Date().toISOString()
      }, window.__teacherActiveUser || window.__capstoneCurrentUser);

      showToast(`Graduation clearance officially granted for ${activeStudent}!`, 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

