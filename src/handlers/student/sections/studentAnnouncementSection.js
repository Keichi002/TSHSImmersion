import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261209_v44';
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
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements, getAnnouncementPriorityMeta } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261209_v44';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

export function renderStudentAnnouncements(ctx = {}) {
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
      const rawAnns = Array.isArray(window.__studentInboxAnnouncements) && window.__studentInboxAnnouncements.length 
        ? window.__studentInboxAnnouncements 
        : getAnnouncementsForRole('student');

      // Deduplicate identical announcements
      const seenAnnKeys = new Set();
      const liveStudentAnns = (rawAnns || []).filter(item => {
        const key = `${String(item.title || '').trim()}|${String(item.message || '').trim()}`;
        if (seenAnnKeys.has(key)) return false;
        seenAnnKeys.add(key);
        return true;
      });

      html += `
        <div class="module-shell">
          <section class="module-page-header" style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px;">
            <div>
              <p class="eyebrow">Announcements</p>
              <h3>School &amp; Advisory Updates</h3>
              <p class="muted">Direct notices from your Teacher Coordinator and Work Immersion administrators.</p>
            </div>
            <div class="announcement-priority-legend" aria-label="Announcement priority legend">
              <span class="announcement-legend-item announcement-priority-urgent"><span class="announcement-priority-dot"></span>Urgent Alert</span>
              <span class="announcement-legend-item announcement-priority-important"><span class="announcement-priority-dot"></span>Important Reminder</span>
              <span class="announcement-legend-item announcement-priority-general"><span class="announcement-priority-dot"></span>General Notice</span>
            </div>
          </section>
          <div class="announcement-grid">
            ${!liveStudentAnns.length ? `
              <article class="announcement-card" style="grid-column: 1 / -1; text-align: center; padding: 28px 16px;">
                <p class="muted" style="margin:0;">No announcements available for you at this time.</p>
              </article>
            ` : liveStudentAnns.map(item => {
              const isUnread = item.isRead === false || item.is_read === 0 || item.is_read === false;
              const meta = typeof getAnnouncementPriorityMeta === 'function' ? getAnnouncementPriorityMeta(item.priority) : { accent: '#2563eb', className: 'announcement-priority-general', label: item.priority || 'General Notice' };
              const authorText = item.authorName || item.createdBy || 'Teacher Coordinator';
              const dateText = item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent';
              const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';

              return `
                <article class="announcement-card ${isUnread ? 'announcement-unread' : ''}" style="cursor: pointer; position: relative; border-left: 5px solid ${meta.accent};" onclick="window.openStudentAnnouncementDetail(${item.id})">
                  <div class="section-heading-row" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span class="announcement-type ${meta.className}"><span class="announcement-priority-dot"></span>${sanitizeHTML(meta.label)}</span>
                    ${isUnread ? '<span class="student-badge student-badge-primary" style="font-size:13px;">Unread</span>' : '<span class="student-badge" style="background:#f1f5f9; color:#64748b; font-size:13px;">Read</span>'}
                  </div>
                  <h5 style="margin:0 0 6px 0; font-size:16px; color:#0f172a;">${sanitizeHTML(item.title)}</h5>
                  <p style="margin:0 0 10px 0; font-size:14.5px; color:#475569; line-height:1.5;">${sanitizeHTML(item.message)}</p>
                  ${safeImg ? `<div style="margin:0 0 10px 0;"><img src="${safeImg}" alt="Announcement image" style="max-width:100%; max-height:200px; border-radius:8px; border:1px solid #e2e8f0; object-fit:cover; display:block;" /></div>` : ''}
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#94a3b8; border-top:1px solid #f1f5f9; padding-top:8px;">
                    <span><i class="fa-solid fa-user-tie" style="margin-right:4px;"></i> ${sanitizeHTML(authorText)}</span>
                    <span><i class="fa-regular fa-clock" style="margin-right:4px;"></i> ${dateText}</span>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;
  return html;
}

export function renderStudentNotifications(ctx = {}) {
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
      let allStudentNotifs = [];
      try {
        const studentName = currentUser.displayName || currentUser.username || '';
        const flaggedList = typeof getFlaggedAttendanceForStudentCached === 'function' ? getFlaggedAttendanceForStudentCached(studentName) : [];
        const flaggedNotifs = (Array.isArray(flaggedList) ? flaggedList : []).map(f => ({
          id: `flag_${f.date}`,
          title: `Flagged Shift Attendance (${f.date})`,
          message: `Your immersion shift on ${f.date} was flagged by your Teacher Coordinator. Reason: ${f.reason}`,
          type: 'attendance_flag',
          status: 'danger',
          created_at: f.date,
          is_read: false
        }));

        const liveNotifs = Array.isArray(window.__liveNotifications) ? window.__liveNotifications : [];
        allStudentNotifs = [...flaggedNotifs, ...liveNotifs];
      } catch (err) {
        console.warn('[Notifications View Error]', err);
        allStudentNotifs = Array.isArray(window.__liveNotifications) ? window.__liveNotifications : [];
      }

      html += `
        <div class="module-shell">
          <section class="module-page-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
            <div>
              <p class="eyebrow">Notifications &amp; Alerts</p>
              <h3>Activity &amp; Reminder Center</h3>
              <p class="muted">Live activity alerts, attendance confirmations, teacher announcements, and grade notifications.</p>
            </div>
            ${allStudentNotifs.length > 0 ? `
              <button class="btn btn-secondary btn-small" type="button" onclick="window.markAllStudentNotificationsRead()" style="font-size:13.5px;">
                <i class="fa-solid fa-check-double mr-1"></i> Mark All as Read
              </button>
            ` : ''}
          </section>

          <div class="notification-grid" style="display:flex; flex-direction:column; gap:10px;">
            ${!allStudentNotifs.length ? `
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:36px 20px; text-align:center; color:#64748b;">
                <i class="fa-regular fa-bell-slash" style="font-size:32px; color:#cbd5e1; margin-bottom:10px; display:block;"></i>
                <h4 style="margin:0 0 4px 0; color:#334155; font-size:16px;">You're All Caught Up!</h4>
                <p style="margin:0; font-size:14.5px; color:#94a3b8;">No unread alerts or notifications at this time.</p>
              </div>
            ` : allStudentNotifs.map(item => {
              const isUnread = !item.is_read && item.is_read !== 1 && item.is_read !== true;
              const type = item.type || 'info';
              const icon = type.includes('announcement') ? 'bullhorn' : type.includes('dtr') || type.includes('attendance') ? 'clock' : type.includes('evaluation') || type.includes('grade') ? 'award' : type.includes('document') ? 'file-lines' : 'bell';
              const dateStr = item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent';

              return `
                <article class="notification-card" style="display:flex; align-items:flex-start; gap:14px; padding:14px 16px; border-radius:10px; background:${isUnread ? '#f8fafc' : '#ffffff'}; border:1px solid ${isUnread ? '#bfdbfe' : '#e2e8f0'}; border-left:4px solid ${isUnread ? '#2563eb' : '#94a3b8'}; transition:all 0.2s ease;">
                  <div style="width:38px; height:38px; border-radius:8px; background:${isUnread ? '#eff6ff' : '#f1f5f9'}; color:${isUnread ? '#2563eb' : '#64748b'}; display:flex; align-items:center; justify-content:center; font-size:16px; flex-shrink:0;">
                    <i class="fa-solid fa-${icon}"></i>
                  </div>
                  <div style="flex:1;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; flex-wrap:wrap; gap:6px;">
                      <h5 style="margin:0; font-size:15.5px; font-weight:700; color:#0f172a;">${sanitizeHTML(item.title || 'System Notification')}</h5>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:13px; color:#94a3b8;">${dateStr}</span>
                        ${isUnread ? '<span class="badge badge-primary" style="font-size:12px; padding:1px 6px; border-radius:999px;">New</span>' : ''}
                      </div>
                    </div>
                    <p style="margin:0; font-size:14.5px; color:#475569; line-height:1.45;">${sanitizeHTML(item.message || item.description || '')}</p>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;
  return html;
}
