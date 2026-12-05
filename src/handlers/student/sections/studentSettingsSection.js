import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261112_v1';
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
} from '../studentHelpers.js';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20260922_v1';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20261129_v6';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261205_v8';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

export function renderStudentSettings(ctx = {}) {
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
      const settings = JSON.parse(localStorage.getItem(getStudentStorageKey(currentUser.username, 'settings')) || '{}');
      html += `
        <div class="module-shell"><section class="module-page-header"><div><p class="eyebrow">Settings</p><h3>Account Preferences</h3><p class="muted">Update your profile settings and manage security preferences.</p></div></section><div class="settings-grid">
          ${renderThemeSettingsCard({ cardClass: 'settings-card' })}

          <section class="settings-card">
            <div class="section-heading-row">
              <h4>Account Settings</h4>
              <span class="student-badge student-badge-primary">Account</span>
            </div>
            <div class="details-list">
              <div class="detail-item"><dt>Username</dt><dd>${sanitizeHTML(currentUser.username)}</dd></div>
              <div class="detail-item"><dt>Role</dt><dd>${sanitizeHTML(currentUser.role)}</dd></div>
            </div>
          </section>

          <section class="settings-card">
            <div class="section-heading-row">
              <h4>Face Capture Biometric Registration</h4>
              <span class="student-badge student-badge-info" id="faceRegStatusBadge">Checking...</span>
            </div>
            <p class="muted">Register your face for biometric Face Capture attendance verification (80%–100% match required).</p>
            <div style="margin-top: 14px;">
              <button class="btn btn-primary" type="button" id="registerFaceBtn" style="display:inline-flex;align-items:center;gap:8px;">
                <i class="fa-solid fa-camera"></i> Register / Update My Face
              </button>
            </div>
          </section>
          <section class="settings-card">
            <div class="section-heading-row">
              <h4>Notification Preferences</h4>
              <span class="student-badge student-badge-info">Alerts</span>
            </div>
            <p class="muted" style="margin-bottom: 16px;">Choose which updates you want to receive. Changes are saved automatically.</p>
            <div class="notification-pref-list">
              <div class="notification-pref-item">
                <div class="notification-pref-icon success"><i class="fa-solid fa-file-circle-check" aria-hidden="true"></i></div>
                <div class="notification-pref-info">
                  <strong>Document Approved</strong>
                  <p>Get notified when your submitted documents are approved by the coordinator.</p>
                </div>
                <label class="switch">
                  <input type="checkbox" id="settingDocApproved" ${settings.docApproved ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </label>
              </div>
              <div class="notification-pref-item">
                <div class="notification-pref-icon warning"><i class="fa-solid fa-clock" aria-hidden="true"></i></div>
                <div class="notification-pref-info">
                  <strong>Attendance Reminder</strong>
                  <p>Receive reminders to log your time in and time out for the day.</p>
                </div>
                <label class="switch">
                  <input type="checkbox" id="settingAttendanceReminder" ${settings.attendanceReminder ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </label>
              </div>
              <div class="notification-pref-item">
                <div class="notification-pref-icon info"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></div>
                <div class="notification-pref-info">
                  <strong>Evaluation Available</strong>
                  <p>Get notified when your teacher or supervisor releases a new evaluation.</p>
                </div>
                <label class="switch">
                  <input type="checkbox" id="settingEvaluations" ${settings.evaluations ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </label>
              </div>
              <div class="notification-pref-item">
                <div class="notification-pref-icon danger"><i class="fa-solid fa-building-circle-exclamation" aria-hidden="true"></i></div>
                <div class="notification-pref-info">
                  <strong>Company Change Updates</strong>
                  <p>Stay informed about the status of your company transfer requests.</p>
                </div>
                <label class="switch">
                  <input type="checkbox" id="settingCompanyChange" ${settings.companyChange ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </label>
              </div>
              <div class="notification-pref-item">
                <div class="notification-pref-icon primary"><i class="fa-solid fa-bullhorn" aria-hidden="true"></i></div>
                <div class="notification-pref-info">
                  <strong>Announcements</strong>
                  <p>Receive school, coordinator, and industry partner announcements.</p>
                </div>
                <label class="switch">
                  <input type="checkbox" id="settingAnnouncements" ${settings.announcements ? 'checked' : ''} />
                  <span class="switch-slider"></span>
                </label>
              </div>
            </div>
          </section>
          <section class="settings-card">
            <div class="section-heading-row">
              <h4>Change Password</h4>
              <span class="student-badge student-badge-warning">Secure</span>
            </div>
            <form id="studentPasswordForm" class="settings-form">
              <div class="form-group">
                <label>Current Password</label>
                <input type="password" id="currentPassword" class="form-input" placeholder="Enter current password" required />
              </div>
              <div class="form-group">
                <label>New Password</label>
                <input type="password" id="newPassword" class="form-input" minlength="8" placeholder="Min 8 chars (upper, lower, number, symbol)" required />
              </div>
              <div class="form-group">
                <label>Confirm New Password</label>
                <input type="password" id="confirmPassword" class="form-input" minlength="8" placeholder="Re-enter new password" required />
              </div>
              <button type="submit" class="btn btn-primary">Update Password</button>
            </form>
          </section>
        </div>
      </div>
      `;
  return html;
}
