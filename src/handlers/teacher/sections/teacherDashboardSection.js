import { sanitizeHTML } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { getAnnouncementsForRole } from '../../../storage/announcementStorage.js?v=20261210_v56';
import {
  getAttendanceRecords,
  getStudentEvaluations,
  getTeacherAdvisoryStudentNames,
  getTeacherStudentRenderedHours,
  isMonitorRoleUser
} from '../teacherData.js?v=20261210_v59';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherExecutiveOverview(currentUser, sectionData) {
  const allStudentNames = getTeacherAdvisoryStudentNames(currentUser);
  const totalStudents = allStudentNames.length;
  const unassigned = allStudentNames.filter(name => !studentProfiles[name]?.profile?.company).length;
  const activeInIndustry = totalStudents - unassigned;
  const attendance = getAttendanceRecords(currentUser);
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
              <p style="margin:4px 0 8px 0; font-size:13px; color:#713f12;">Students need host industry matching.</p>
              <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('Student Management')">View Roster</button>
            </div>
          ` : ''}
          <div class="teacher-attention-item danger" style="padding:12px; border-left:4px solid #ef4444; background:#fef2f2; border-radius:6px;">
            <strong>Shift Attendance & Absence Alerts (${Math.max(1, dtrAlerts)})</strong>
            <p style="margin:4px 0 8px 0; font-size:13px; color:#991b1b;">Pending attendance verifications and unverified absences require review.</p>
            <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('DTR & Attendance Monitoring')">Review Attendance</button>
          </div>
          ${pendingEvals > 0 ? `
            <div class="teacher-attention-item info" style="padding:12px; border-left:4px solid #3b82f6; background:#eff6ff; border-radius:6px;">
              <strong>Pending Immersion Evaluations (${pendingEvals})</strong>
              <p style="margin:4px 0 8px 0; font-size:13px; color:#1e40af;">Students require official DepEd 10-competency Teacher grading.</p>
              <button class="btn btn-small btn-secondary" type="button" onclick="window.navigateToSection('Monitoring')">Record Evaluations</button>
            </div>
          ` : ''}
        </div>
      </article>
    </section>
  `;
  return renderSectionShell('Executive Overview', sectionData.intro || '', content);
}

export function renderTeacherDashboard(currentUser, sectionData) {
  const welcome = sectionData.welcome || {};
  const attendance = getAttendanceRecords();
  const evaluations = getStudentEvaluations();
  const allStudentNames = getTeacherAdvisoryStudentNames(currentUser);
  const totalStudents = allStudentNames.length;
  const activeClockedIn = attendance.filter(a => !a.timeOut).length;
  const pendingEvals = allStudentNames.filter(name => !evaluations[name]).length;

  let teacherPhoto = currentUser.photo || currentUser.config?.sections?.Profile?.photo || '';
  if (teacherPhoto && (teacherPhoto.includes('TEST_') || (teacherPhoto.startsWith('data:image') && teacherPhoto.length < 100))) {
    teacherPhoto = '';
  }
  let teacherTrack = 'TVL - ICT';
  let teacherSection = 'Grade 12 - TVL-ICT A';
  try {
    const raw = localStorage.getItem(`capstone_teacher_profile_${currentUser.username}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!teacherPhoto && parsed.photo) teacherPhoto = parsed.photo;
      if (parsed.track) teacherTrack = parsed.track;
      if (parsed.section) teacherSection = parsed.section;
    }
  } catch (e) {}

  const teacherAvatar = teacherPhoto || avatarDataUri(currentUser.displayName || welcome.name || 'Mrs. Maria dela Cruz', 120);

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
                <p class="teacher-welcome-sub" style="margin: 0; font-size: 13.5px;">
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
        <span class="badge badge-primary" style="text-transform: uppercase; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; padding: 4px 12px; border-radius: 999px;">Teacher / Coordinator</span>
      </div>

      <!-- 3. High-Impact Metric Cards -->
      <div class="teacher-dashboard-metrics">
        ${renderMetricCard({ label: 'Assigned Interns', value: String(totalStudents), detail: totalStudents > 0 ? `${totalStudents} Active Students` : 'No Interns Assigned', icon: 'users', tone: 'primary' })}
        ${renderMetricCard({ label: 'Clocked In Shifts', value: String(activeClockedIn), detail: activeClockedIn > 0 ? `${activeClockedIn} Active Shifts` : 'No Active Shifts', icon: 'clock', tone: 'success' })}
        ${renderMetricCard({ label: 'Pending Reviews', value: String(pendingEvals), detail: 'Pending Verification', icon: 'file-signature', tone: 'warning' })}
        ${renderMetricCard({ label: 'Final Evaluations', value: String(pendingEvals), detail: 'DepEd Grading Queue', icon: 'star', tone: 'info' })}
      </div>

      <!-- 3. Dual Columns: Recent Activity & Announcements Only -->
      <!-- Left: Recent Activity -->
      <article class="teacher-card col-6" style="border-radius: 14px; padding: 22px;">
        <div class="teacher-activity-header">
          <h4>Recent Activity</h4>
        </div>

        <ul class="teacher-list teacher-activity-list">
          ${(() => {
            const recentShifts = [...attendance].reverse().slice(0, 3);
            if (!recentShifts.length) {
              return `
                <li class="teacher-activity-empty">
                  <i class="fa-solid fa-clock-rotate-left" style="font-size: 20px; color: #cbd5e1; margin-bottom: 6px; display: block;"></i>
                  No recent immersion shift activity recorded yet.
                </li>
              `;
            }
            return recentShifts.map(s => {
              const sName = s.studentName || s.username || 'Student Intern';
              const sComp = s.companyName || 'Assigned Partner';
              const sDate = s.date || 'Recent';
              const sTime = s.timeIn ? `Today, ${s.timeIn}` : sDate;
              return `
                <li class="teacher-activity-item">
                  <div class="teacher-activity-icon" style="background: rgba(16, 185, 129, 0.12); color: #10b981;">
                    <i class="fa-solid fa-clock"></i>
                  </div>
                  <div class="teacher-activity-body">
                    <div class="teacher-activity-top">
                      <strong class="teacher-activity-student">${sanitizeHTML(sName)}</strong>
                      <span class="teacher-activity-date">${sanitizeHTML(sTime)}</span>
                    </div>
                    <p class="teacher-activity-detail">Shift at <strong>${sanitizeHTML(sComp)}</strong> (${sanitizeHTML(s.status || 'Present')})</p>
                  </div>
                </li>
              `;
            }).join('');
          })()}
        </ul>
      </article>

      <!-- Right: Announcements -->
      <article class="teacher-card col-6" style="border-radius: 14px; border: 1px solid #e2e8f0; background: #ffffff; padding: 22px;">
        <div style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9;">
          <h4 style="margin: 0; font-size: 15.5px; font-weight: 700; color: #1e293b;">Announcements</h4>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px;">
          ${(() => {
            const isMon = isMonitorRoleUser(currentUser);
            const announcements = getAnnouncementsForRole(isMon ? 'monitor' : 'teacher', null, currentUser);
            if (!announcements.length) {
              return `
                <div id="teacherDashboardAnnouncementsEmpty" style="padding: 16px; text-align: center; color: var(--c-text-muted, #94a3b8); font-size: 13px;">
                  <i class="fa-solid fa-bullhorn" style="font-size: 20px; color: #cbd5e1; margin-bottom: 6px; display: block;"></i>
                  ${isMon ? 'No announcements for teacher monitors.' : 'No announcements for teacher coordinators.'}
                </div>
              `;
            }
            return announcements.slice(0, 3).map(item => {
              const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';
              return `
              <div style="padding: 12px 14px; background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="window.openAnnouncementPopoutModal && window.openAnnouncementPopoutModal(${Number(item.id)})">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                  <strong style="font-size: 13.5px; color: #1e293b;">${sanitizeHTML(item.title || 'Announcement')}</strong>
                  <span style="font-size: 11px; color: #182f4c; background: rgba(24, 47, 76, 0.08); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                    ${sanitizeHTML(item.audience || 'Everyone')}
                  </span>
                </div>
                <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.4;">${sanitizeHTML(item.message || item.detail || '')}</p>
                ${safeImg ? `<img src="${safeImg}" alt="Attachment" style="margin-top: 8px; max-width: 100%; max-height: 140px; border-radius: 8px; border: 1px solid #e2e8f0; object-fit: cover; display: block;" />` : ''}
              </div>
            `;
            }).join('');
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
