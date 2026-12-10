import { studentState, saveStudentState, loadStudentState } from '../studentState.js?v=20261210_v60';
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
  getHoursFromRange
} from '../studentHelpers.js?v=20261210_v60';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead, getAnnouncementPriorityMeta } from '../../../storage/announcementStorage.js?v=20261210_v56';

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

window.openStudentAnnouncementDetail = async function(id) {
  if (typeof window.openAnnouncementPopoutModal === 'function') {
    await window.openAnnouncementPopoutModal(id);
    if (window.renderWorkspace) window.renderWorkspace();
    return;
  }
  const announcements = window.__studentInboxAnnouncements || getAnnouncementsForRole('student') || [];
  const ann = announcements.find(a => String(a.id) === String(id));
  if (!ann) return;

  try {
    await markAnnouncementAsRead(id, currentUser);
    ann.isRead = true;
    ann.is_read = true;
  } catch (e) {}

  const meta = typeof getAnnouncementPriorityMeta === 'function'
    ? getAnnouncementPriorityMeta(ann.priority)
    : { accent: '#2563eb', className: 'announcement-priority-general', label: ann.priority || 'General Notice' };
  const safeImg = ann.imageData && String(ann.imageData).startsWith('data:image/') ? ann.imageData : '';

  openModal(`Announcement: ${sanitizeHTML(ann.title)}`, `
    <div class="space-y-4" style="padding:8px;">
      <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0; border-left:5px solid ${meta.accent}; display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
        <div>
          <h4 style="margin:0 0 4px 0; font-size:16px; color:#0f172a;">${sanitizeHTML(ann.title)}</h4>
          <p style="margin:0 0 2px 0; font-size:14px; color:#64748b;">From: <strong>${sanitizeHTML(ann.authorName || ann.createdBy || 'Teacher Coordinator')}</strong></p>
          <p style="margin:0; font-size:13.5px; color:#94a3b8;"><i class="fa-regular fa-clock"></i> ${ann.createdAt ? new Date(ann.createdAt).toLocaleString() : 'Recent'}</p>
        </div>
        <span class="announcement-type ${meta.className}"><span class="announcement-priority-dot"></span>${sanitizeHTML(meta.label)}</span>
      </div>
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:16px; font-size:15.5px; line-height:1.6; color:#1e293b; white-space:pre-wrap;">
        ${sanitizeHTML(ann.message || '')}
      </div>
      ${safeImg ? `
        <div class="ann-popout-image-wrap">
          <img src="${safeImg}" alt="Announcement attachment" class="ann-popout-image" />
        </div>
      ` : ''}
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal(); if(window.renderWorkspace) window.renderWorkspace();">Close</button>
      </div>
    </div>
  `);
};
let teacherDataUpdateTimer = null;
window.addEventListener('teacher-data-updated', () => {
  if (currentUser?.role === 'teacher') {
    clearTimeout(teacherDataUpdateTimer);
    teacherDataUpdateTimer = setTimeout(() => {
      if (typeof renderWorkspace === 'function') {
        renderWorkspace();
      }
    }, 400);
  }
});

window.addEventListener('admin:refresh-workspace', () => {
  if (currentUser?.role === 'admin') {
    renderDashboard();
  }
});

window.addEventListener('admin:navigate-section', (event) => {
  const sectionName = event?.detail?.section;
  if (sectionName && currentUser?.role === 'admin') {
    currentSection = sectionName;
    updateNavActiveState();
    renderDashboard();
  }
});

window.markAllStudentNotificationsRead = async function() {
  const user = window.currentUser || currentUser;
  if (!user) return;
  try {
    await fetch('api/notifications.php', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: 1, username: user.username, role: user.role })
    });
    if (window.__liveNotifications) {
      window.__liveNotifications.forEach(n => { n.is_read = 1; n.isRead = true; });
    }
    const badge = document.getElementById('notificationBadge');
    if (badge) {
      badge.textContent = '0';
      badge.classList.remove('has-unread');
    }
    showToast('All notifications marked as read.', 'success');
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    showToast('Failed to mark notifications as read: ' + err.message, 'error');
  }
};

export function initStudentAnnouncementActions() {
  currentUser = getUser();
}


