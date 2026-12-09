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
  getHoursFromRange,
  getDisplayDocumentRemarks
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261209_v44';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

export function renderStudentDocuments(ctx = {}) {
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
  let studentDocumentPage = ctx.studentDocumentPage || studentState.documentPage || 1;
  const studentAttendanceQuery = ctx.studentAttendanceQuery || studentState.attendanceQuery || '';
  const studentAttendanceStatusFilter = ctx.studentAttendanceStatusFilter || studentState.attendanceStatusFilter || 'all';
  const studentAttendanceSort = ctx.studentAttendanceSort || studentState.attendanceSort || 'newest';
  const studentAttendancePage = ctx.studentAttendancePage || studentState.attendancePage || 1;
  let html = '';
      const files = window.studentFiles || [];
      const summary = getDocumentSummary(files);
      const visibleDocuments = summary
        .filter((item) => {
          const query = studentDocumentQuery.trim().toLowerCase();
          if (!query) return true;
          return item.name.toLowerCase().includes(query);
        })
        .filter((item) => {
          const docFilter = String(studentDocumentStatusFilter || 'all').trim().toLowerCase();
          const itemStatus = String(item.status || '').trim().toLowerCase();
          if (docFilter === 'all') return true;
          if (docFilter === 'pending') {
            return Boolean(item.uploaded) && !['approved', 'rejected', 'returned', 'needs revision'].includes(itemStatus)
              || ['pending', 'submitted', 'under review', 'for review'].includes(itemStatus);
          }
          if (docFilter === 'unsubmitted') return !item.uploaded || itemStatus === 'unsubmitted';
          if (docFilter === 'rejected') return ['rejected', 'returned', 'needs revision'].includes(itemStatus);
          return itemStatus === docFilter;
        })
        .sort((a, b) => {
          if (studentDocumentSort === 'status') return a.status.localeCompare(b.status);
          if (studentDocumentSort === 'latest') {
            const aDate = a.latest?.created_at || a.latest?.uploaded_at || '';
            const bDate = b.latest?.created_at || b.latest?.uploaded_at || '';
            return String(bDate).localeCompare(String(aDate));
          }
          return a.name.localeCompare(b.name);
        });
      const pageSize = 15;
      const submittedCount = summary.filter((item) => item.uploaded).length;
      const pendingCount = summary.filter((item) => item.uploaded && item.status === 'pending').length;
      const approvedCount = summary.filter((item) => item.status === 'approved').length;
      const returnedCount = summary.filter((item) => item.status === 'rejected').length;
      const totalPages = Math.max(1, Math.ceil(visibleDocuments.length / pageSize));
      if (studentDocumentPage > totalPages) studentDocumentPage = totalPages;
      const startIndex = (studentDocumentPage - 1) * pageSize;
      const pageDocuments = visibleDocuments.slice(startIndex, startIndex + pageSize);

      html += `
        <div class="module-shell">
          <section class="module-page-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div>
              <p class="eyebrow">Requirements & Documents</p>
            </div>
            <div>
              <button class="btn btn-secondary btn-small" type="button" onclick="window.refreshStudentDocuments()" style="display: inline-flex; align-items: center; gap: 6px; font-size: 14px; padding: 6px 14px;">
                <i class="fa-solid fa-arrows-rotate"></i> Refresh Status
              </button>
            </div>
          </section>

          <div class="module-stats-grid">
            <div class="journal-stat-card"><strong>${submittedCount} / ${summary.length}</strong><span>Submitted</span></div>
            <div class="journal-stat-card"><strong>${pendingCount}</strong><span>Pending Review</span></div>
            <div class="journal-stat-card"><strong>${approvedCount}</strong><span>Approved</span></div>
            <div class="journal-stat-card"><strong>${returnedCount}</strong><span>Returned</span></div>
          </div>

          <section class="documents-unified-card">
            <div class="section-heading-row">
              <h4>All Requirements</h4>
              <span class="student-badge student-badge-primary">${submittedCount}/${summary.length} Submitted</span>
            </div>
            <p class="muted" style="margin: 0;">Track approval status and upload or replace your required documents in one place.</p>
            <div class="student-toolbar">
              <input id="studentDocumentSearch" type="text" class="form-input" placeholder="Search document" value="${sanitizeHTML(studentDocumentQuery)}" />
              <select id="studentDocumentStatus" class="form-input">
                <option value="all" ${studentDocumentStatusFilter === 'all' ? 'selected' : ''}>All statuses</option>
                <option value="approved" ${studentDocumentStatusFilter === 'approved' ? 'selected' : ''}>Approved</option>
                <option value="pending" ${studentDocumentStatusFilter === 'pending' ? 'selected' : ''}>Pending Review</option>
                <option value="unsubmitted" ${studentDocumentStatusFilter === 'unsubmitted' ? 'selected' : ''}>Not Submitted</option>
                <option value="rejected" ${studentDocumentStatusFilter === 'rejected' ? 'selected' : ''}>Returned</option>
              </select>
              <select id="studentDocumentSort" class="form-input">
                <option value="name" ${studentDocumentSort === 'name' ? 'selected' : ''}>Sort by name</option>
                <option value="status" ${studentDocumentSort === 'status' ? 'selected' : ''}>Sort by status</option>
                <option value="latest" ${studentDocumentSort === 'latest' ? 'selected' : ''}>Sort by latest</option>
              </select>
            </div>

            <div class="doc-requirement-list">
              ${pageDocuments.length ? pageDocuments.map(item => {
                const normStatus = String(item.status || '').toLowerCase().trim();
                const isApp = normStatus === 'approved';
                const isRej = normStatus === 'rejected' || normStatus === 'needs revision' || normStatus === 'returned';
                const isPending = item.uploaded && !isApp && !isRej;
                const isUnsub = !item.uploaded;

                let statusClass = 'student-badge-secondary';
                let statusLabel = 'Not Submitted';
                if (isApp) {
                  statusClass = 'student-badge-success';
                  statusLabel = 'Approved';
                } else if (isRej) {
                  statusClass = 'student-badge-danger';
                  statusLabel = 'Returned / Needs Revision';
                } else if (isPending) {
                  statusClass = 'student-badge-warning';
                  statusLabel = 'Pending Review';
                }

                const rawDate = item.latest?.created_at || item.latest?.uploaded_at || item.latest?.uploadedAt;
                const uploadDateStr = item.uploaded ? `Uploaded ${formatDate(rawDate)}` : 'Not yet submitted';
                const remarksVal = (item.remarks || item.latest?.remarks || '').trim();
                const displayRemarks = getDisplayDocumentRemarks(remarksVal, { isRejected: isRej });

                return `
                <div class="doc-requirement-row" style="flex-direction: column; align-items: stretch; gap: 8px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; flex-wrap: wrap; gap: 10px;">
                    <div class="doc-requirement-info" style="display: flex; align-items: center; gap: 8px;">
                      <strong>${sanitizeHTML(item.name)}</strong>
                      <span class="student-badge ${statusClass}">${statusLabel}</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 12px;">
                      <span class="muted" style="font-size: 13.5px;">${uploadDateStr}</span>
                      <div class="doc-requirement-action">
                        ${item.uploaded ? `
                          <button type="button" class="btn btn-secondary btn-small doc-preview-btn" data-doc-name="${sanitizeHTML(item.name)}" onclick="window.previewDocument(this.getAttribute('data-doc-name'))" title="Preview document">
                            <i class="fa-regular fa-eye"></i> Preview
                          </button>
                          ${!isApp ? `
                          <label class="btn btn-secondary btn-small doc-upload-btn" title="Replace uploaded document" style="margin-left: 4px; cursor: pointer;">
                            <i class="fa-solid fa-arrows-rotate"></i> Replace
                            <input type="file" hidden data-doc-name="${sanitizeHTML(item.name)}" data-doc-key="${sanitizeHTML(item.id)}" onchange="window.uploadNewDocument(this)" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" />
                          </label>
                          ` : ''}
                        ` : `
                          <label class="btn btn-primary btn-small doc-upload-btn" style="cursor: pointer;">
                            <i class="fa-solid fa-cloud-arrow-up"></i> Upload
                            <input type="file" hidden data-doc-name="${sanitizeHTML(item.name)}" data-doc-key="${sanitizeHTML(item.id)}" onchange="window.uploadNewDocument(this)" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" />
                          </label>
                        `}
                      </div>
                    </div>
                  </div>
                  ${displayRemarks ? `
                    <div class="doc-coordinator-remarks" style="background: ${isRej ? '#fef2f2' : isApp ? '#f0fdf4' : '#f8fafc'}; border: 1px solid ${isRej ? '#fecaca' : isApp ? '#bbf7d0' : '#e2e8f0'}; border-radius: 6px; padding: 8px 12px; font-size: 14px; display: flex; align-items: flex-start; gap: 8px; margin-top: 4px;">
                      <i class="fa-solid fa-comment-dots" style="color: ${isRej ? '#ef4444' : isApp ? '#16a34a' : '#64748b'}; margin-top: 2px;"></i>
                      <div>
                        <strong style="color: ${isRej ? '#991b1b' : isApp ? '#166534' : '#334155'};">Coordinator Remarks:</strong>
                        <span style="color: ${isRej ? '#7f1d1d' : isApp ? '#14532d' : '#475569'}; margin-left: 4px;">${sanitizeHTML(displayRemarks)}</span>
                      </div>
                    </div>
                  ` : ''}
                </div>
                `;
              }).join('') : `
                <div class="student-empty-state" style="padding: 32px 16px; text-align: center;">
                  <i class="fa-regular fa-folder-open" style="font-size: 32px; color: #94a3b8; margin-bottom: 8px;"></i>
                  <strong>No documents match the current filters.</strong>
                  <p class="muted">Adjust your search query or status filter.</p>
                </div>
              `}
            </div>

            ${totalPages > 1 ? `
              <div class="student-pagination" style="margin-top: 14px;">
                <span>Page ${studentDocumentPage} of ${totalPages}</span>
                <div class="student-pagination-actions">
                  <button class="btn btn-secondary btn-small" type="button" ${studentDocumentPage <= 1 ? 'disabled' : ''} onclick="window.changeStudentDocumentPage(${studentDocumentPage - 1})">Previous</button>
                  <button class="btn btn-primary btn-small" type="button" ${studentDocumentPage >= totalPages ? 'disabled' : ''} onclick="window.changeStudentDocumentPage(${studentDocumentPage + 1})">Next</button>
                </div>
              </div>
            ` : ''}
          </section>
        </div>
      `;
  return html;
}
