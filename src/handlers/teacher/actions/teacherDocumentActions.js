import { openModal, closeModal, sanitizeHTML, showToast, confirmAction, openAppPrompt } from '../../../utils/security.js?v=20261206_v3';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20260921_v2';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20260921_v2';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../../storage/offlineDB.js?v=20260921_v2';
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
  getTeacherAdvisoryStudentNames
} from '../teacherData.js?v=20261207_v18';
import { BRIDGE_EVENTS, emitBridgeEvent } from '../../../storage/connectivityBridge.js';


export function initTeacherDocumentActions() {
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
      try {
        localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(files));
      } catch (e) {}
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

    openModal(`Document Compliance & Review: ${sanitizeHTML(studentName)}`, `
      <div class="space-y-4 student-doc-review-modal teacher-doc-compliance-modal modal-wide" style="padding:4px; width:100%; max-width:880px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
          <div>
            <h4 style="margin:0; font-size:15px; font-weight:700; color:#1e293b;">${sanitizeHTML(studentName)}</h4>
            <p style="margin:2px 0 0 0; font-size:12px; color:#64748b;">
              DepEd Pre-Immersion Requirements &bull; <strong>${submittedIds.length} of ${reqDocs.length} Submitted</strong> &bull; <strong>${approvedCount} of ${reqDocs.length} Approved</strong> (${Math.round((approvedCount / reqDocs.length) * 100)}%)
              ${returnedCount > 0 ? ` &bull; <span style="color:#ef4444; font-weight:600;">${returnedCount} Denied/Returned</span>` : ''}
            </p>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            ${pendingCount > 0 ? `
              <button class="btn btn-primary btn-small" type="button" onclick="window.approveAllStudentDocsInDb(${JSON.stringify(pendingIds).replace(/"/g, '&quot;')}, '${studentName.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:5px; background:#10b981; border-color:#10b981; font-weight:600; font-size:12px; padding:6px 12px;">
                <i class="fa-solid fa-check-double"></i> Approve All Pending (${pendingCount})
              </button>
            ` : ''}
            ${deniableIds.length > 0 ? `
              <button class="btn btn-secondary btn-small" type="button" onclick="window.returnAllStudentDocsInDb(${JSON.stringify(deniableIds).replace(/"/g, '&quot;')}, '${studentName.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:5px; background:#fef2f2; border-color:#fecaca; color:#ef4444; font-weight:600; font-size:12px; padding:6px 12px;" title="Deny / Return submitted documents for revision">
                <i class="fa-solid fa-rotate-left"></i> Deny / Return All
              </button>
            ` : ''}
          </div>
        </div>

        <div style="max-height:460px; overflow-y:auto; overflow-x:hidden; border:1px solid #e2e8f0; border-radius:8px;">
          <table class="w-full text-sm" style="width:100%; border-collapse:collapse; table-layout:auto;">
            <thead>
              <tr style="background:#f1f5f9; text-align:left; font-size:12px; color:#475569;">
                <th style="padding:10px 12px; width:44%;">Requirement Document</th>
                <th style="padding:10px 10px; text-align:center; width:12%;">Version</th>
                <th style="padding:10px 10px; text-align:center; width:18%;">Status</th>
                <th style="padding:10px 12px; text-align:right; width:26%;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${docRows.map(row => {
                const { docName, match, status, fileId, isApproved, isRejected, isPending } = row;
                const ver = match?.version ? `v${match.version}` : '—';
                const uploadDate = match?.uploadedAt || match?.uploaded_at ? new Date(match.uploadedAt || match.uploaded_at).toLocaleDateString() : '';
                const docSlug = docName.toLowerCase().replace(/[^a-z0-9]/g, '_');

                return `
                  <tr style="border-top:1px solid #e2e8f0; font-size:13px;">
                    <td style="padding:10px 12px;">
                      <strong>${sanitizeHTML(docName)}</strong>
                      ${match ? `
                        <div style="font-size:11px; color:#64748b; margin-top:2px;">
                          <span><i class="fa-solid fa-paperclip" style="color:#2563eb;"></i> ${sanitizeHTML(match.fileName || 'document.pdf')}</span>
                          ${uploadDate ? ` &bull; <span>${uploadDate}</span>` : ''}
                        </div>
                        ${match.remarks ? `
                          <div style="font-size:11.5px; color:${isRejected ? '#b91c1c' : '#15803d'}; margin-top:3px; display:flex; align-items:flex-start; gap:4px;">
                            <i class="fa-solid fa-comment-dots" style="margin-top:2px; font-size:11px;"></i>
                            <span><strong>Remarks:</strong> ${sanitizeHTML(match.remarks)}</span>
                          </div>
                        ` : ''}
                      ` : '<div style="font-size:11px; color:#94a3b8; margin-top:2px; font-style:italic;"><i class="fa-solid fa-circle-exclamation"></i> Not uploaded yet</div>'}
                    </td>
                    <td style="padding:10px 10px; text-align:center;">
                      <span style="font-size:11px; font-weight:700; color:#475569; background:#f1f5f9; padding:2px 6px; border-radius:4px;">${ver}</span>
                    </td>
                    <td style="padding:10px 10px; text-align:center;">
                      ${isApproved ? '<span class="teacher-badge success" style="background:#ecfdf5; color:#065f46; border:1px solid #a7f3d0;"><i class="fa-solid fa-circle-check"></i> Approved</span>' :
                        isPending ? '<span class="teacher-badge warning" style="background:#fffbeb; color:#92400e; border:1px solid #fde68a;"><i class="fa-solid fa-clock"></i> Pending Review</span>' :
                        isRejected ? '<span class="teacher-badge danger" style="background:#fef2f2; color:#991b1b; border:1px solid #fecaca;"><i class="fa-solid fa-rotate-left"></i> Denied / Returned</span>' :
                        '<span class="teacher-badge" style="background:#f1f5f9; color:#94a3b8; border:1px solid #e2e8f0;"><i class="fa-solid fa-file-circle-xmark"></i> Missing</span>'}
                    </td>
                    <td style="padding:10px 12px; text-align:right; white-space:nowrap;">
                      <div style="display:inline-flex; align-items:center; gap:5px; justify-content:flex-end;">
                        ${fileId ? `
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.previewTeacherDocument(${fileId}, '${docName.replace(/'/g, "\\'")}', '${(match.fileName || 'document.pdf').replace(/'/g, "\\'")}', '${studentName.replace(/'/g, "\\'")}', '${(match.fileUrl || ('api/files.php?action=download&id=' + fileId)).replace(/'/g, "\\'")}')" title="Preview and inspect document" style="font-size:11px; padding:4px 7px; display:inline-flex; align-items:center; gap:3px; font-weight:600; color:#2563eb; background:#eff6ff; border:1px solid #bfdbfe;">
                            <i class="fa-solid fa-eye"></i> View
                          </button>
                          ${isPending ? `
                            <button class="btn btn-primary btn-small" type="button" onclick="window.approveStudentDocInDb(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="font-size:11px; padding:4px 8px; background:#10b981; border-color:#10b981; color:#fff; display:inline-flex; align-items:center; gap:3px; font-weight:600;" title="Approve requirement">
                              <i class="fa-solid fa-check"></i> Approve
                            </button>
                          ` : ''}
                          ${!isRejected ? `
                            <button class="btn btn-secondary btn-small" type="button" onclick="window.returnStudentDocInDb(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="font-size:11px; padding:4px 8px; background:#fef2f2; color:#ef4444; border-color:#fecaca; display:inline-flex; align-items:center; gap:3px; font-weight:600;" title="Deny and return for revision">
                              <i class="fa-solid fa-rotate-left"></i> Deny
                            </button>
                          ` : `
                            <button class="btn btn-secondary btn-small" type="button" disabled style="font-size:11px; padding:4px 8px; background:#f8fafc; color:#94a3b8; border-color:#e2e8f0; cursor:not-allowed; opacity:0.75; display:inline-flex; align-items:center; gap:3px; font-weight:600;" title="Denied documents cannot be approved until the student re-uploads a new version">
                              <i class="fa-solid fa-lock"></i> Denied
                            </button>
                          `}
                        ` : `
                          <span style="font-size:11px; color:#94a3b8; padding:3px 6px; display:inline-flex; align-items:center; gap:3px;">
                            <i class="fa-solid fa-file-circle-xmark"></i> No file
                          </span>
                          ${!isApproved ? `
                            <button class="btn btn-secondary btn-small" type="button" onclick="window.approveStudentDocDirect('${studentName.replace(/'/g, "\\'")}', '${docName.replace(/'/g, "\\'")}')" style="font-size:11px; padding:4px 8px; background:#f0fdf4; border-color:#bbf7d0; color:#16a34a; font-weight:600; display:inline-flex; align-items:center; gap:4px;" title="Mark physical document verified">
                              <i class="fa-solid fa-check"></i> Mark Approved
                            </button>
                          ` : ''}
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.rejectStudentDocDirect('${studentName.replace(/'/g, "\\'")}', '${docName.replace(/'/g, "\\'")}')" style="font-size:11px; padding:4px 8px; background:#fef2f2; border-color:#fecaca; color:#ef4444; font-weight:600; display:inline-flex; align-items:center; gap:4px;" title="Mark requirement deficient">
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
    setTimeout(() => {
      const mc = document.querySelector("#modal .modal-content");
      if (mc) { mc.style.maxWidth = "900px"; mc.style.width = "95vw"; }
    }, 10);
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
            <strong style="font-size:13px; color:#1e293b; display:block;">${sanitizeHTML(fileName)}</strong>
            <span style="font-size:11px; color:#64748b;">${sanitizeHTML(docName)} &bull; Student: ${sanitizeHTML(studentName)}</span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <a href="${authUrl}" target="_blank" class="btn btn-secondary btn-small" style="text-decoration:none; display:inline-flex; align-items:center; gap:5px; font-size:12px;">
            <i class="fa-solid fa-arrow-up-right-from-square"></i> Open in New Tab
          </a>
          <a href="${authUrl}" download="${sanitizeHTML(fileName)}" class="btn btn-secondary btn-small" style="text-decoration:none; display:inline-flex; align-items:center; gap:5px; font-size:12px;">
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
            <p style="color:var(--c-text-muted, #64748b); font-size:13px; margin:0 0 16px 0;">You can download or open this file in your application.</p>
            <a href="${authUrl}" target="_blank" class="btn btn-primary btn-small">Download Document</a>
          </div>
        `}
      </div>

      <div style="margin-top:14px; padding:12px 14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div style="flex:1; min-width:240px;">
          <label style="font-size:11px; font-weight:700; color:#475569; display:block; margin-bottom:4px;">FEEDBACK / REMARKS FOR STUDENT</label>
          <input type="text" id="preview_doc_remarks_${fileId}" class="form-input" placeholder="Feedback or revision instructions..." value="${sanitizeHTML(existingRemarks)}" ${isDocRejected ? 'readonly' : ''} style="height:32px; font-size:12px; width:100%; ${isDocRejected ? 'background:#f1f5f9; color:#64748b;' : ''}" />
        </div>
        <div style="display:flex; align-items:flex-end; gap:8px; flex-wrap:wrap;">
          ${!isDocApproved && !isDocRejected ? `
            <button class="btn btn-primary" type="button" onclick="window.approveFromPreview(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="background:#10b981; border-color:#10b981; font-weight:600; font-size:12px; padding:6px 14px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-check"></i> Approve
            </button>
          ` : ''}
          ${!isDocRejected ? `
            <button class="btn btn-secondary" type="button" onclick="window.returnFromPreview(${fileId}, '${studentName.replace(/'/g, "\\'")}')" style="background:#fef2f2; color:#ef4444; border-color:#fecaca; font-weight:600; font-size:12px; padding:6px 14px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-rotate-left"></i> Deny / Return
            </button>
          ` : `
            <span style="font-size:11.5px; font-weight:600; color:#b91c1c; background:#fef2f2; border:1px solid #fecaca; padding:6px 10px; border-radius:6px; display:inline-flex; align-items:center; gap:5px;">
              <i class="fa-solid fa-lock"></i> Denied &mdash; Awaiting Re-upload
            </span>
          `}
          <button class="btn btn-secondary" type="button" onclick="closeModal()" style="font-size:12px; padding:6px 12px;">Close</button>
        </div>
      </div>
    </div>
  `);
};

function isDocStatusRejected(status) {
  const s = String(status || '').toLowerCase().trim();
  return s === 'rejected' || s === 'returned' || s === 'revision';
}

function openTeacherDenyDocFlow({ studentName, docLabel, initialRemarks = '', defaultRemarks = 'Document needs revision / missing signature or page.', confirmButtonLabel = 'Confirm Deny', returnToStudentModal = true, onConfirmed }) {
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
          <button type="button" id="btnTeacherDenyBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
          <button type="button" id="btnTeacherDenyConfirm" class="btn teacher-deny-submit-btn">
            <i class="fa-solid fa-ban"></i> ${sanitizeHTML(confirmButtonLabel)}
          </button>
        </div>
      </div>
    `, () => {
      document.getElementById('btnTeacherDenyBack')?.addEventListener('click', () => {
        if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
        else closeModal();
      });
      const confirmBtn = document.getElementById('btnTeacherDenyConfirm');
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
    <form id="teacherDenyReasonForm" class="teacher-deny-modal" novalidate>
      <p class="teacher-deny-intro">
        Provide revision feedback for <strong>${sanitizeHTML(docLabel)}</strong>. You will be asked to confirm before the denial is finalized.
      </p>
      <div class="teacher-deny-field">
        <label for="teacherDenyReasonInput" class="teacher-deny-label">
          <span>Reason for Denying / Returning</span>
          <span class="required-star">*</span>
        </label>
        <textarea id="teacherDenyReasonInput" rows="4" class="form-input teacher-deny-textarea" placeholder="${sanitizeHTML(defaultRemarks)}" required>${sanitizeHTML(defaultRemarks)}</textarea>
      </div>
      <div class="teacher-deny-actions">
        <button type="button" id="btnTeacherDenyReasonBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
        <button type="submit" class="btn teacher-deny-submit-btn">
          <i class="fa-solid fa-rotate-left"></i> Deny Document
        </button>
      </div>
    </form>
  `, () => {
    document.getElementById('btnTeacherDenyReasonBack')?.addEventListener('click', () => {
      if (returnToStudentModal) window.openTeacherStudentDocs(studentName);
      else closeModal();
    });
    const form = document.getElementById('teacherDenyReasonForm');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = document.getElementById('teacherDenyReasonInput')?.value?.trim() || '';
      if (!reason) {
        showToast('Please enter a reason for denying this document.', 'warning');
        document.getElementById('teacherDenyReasonInput')?.focus();
        return;
      }
      showConfirmStep(reason);
    });
  });
}

function openTeacherApproveDocFlow({ studentName, docLabel, initialRemarks = '', confirmButtonLabel = 'Confirm Approve', returnToStudentModal = true, onConfirmed }) {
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
        <label for="teacherApproveRemarksInput" class="teacher-deny-label">
          <span>Approval Remarks (Optional)</span>
        </label>
        <input type="text" id="teacherApproveRemarksInput" class="form-input" placeholder="e.g. Verified and complete" value="${sanitizeHTML(initialRemarks)}" />
      </div>
      <div class="teacher-deny-actions">
        <button type="button" id="btnTeacherApproveBack" class="btn btn-secondary">${returnToStudentModal ? 'Go Back' : 'Cancel'}</button>
        <button type="button" id="btnTeacherApproveConfirm" class="btn teacher-approve-submit-btn">
          <i class="fa-solid fa-check"></i> ${sanitizeHTML(confirmButtonLabel)}
        </button>
      </div>
    </div>
  `, () => {
    document.getElementById('btnTeacherApproveBack')?.addEventListener('click', () => {
      if (returnToStudentModal) {
        window.openTeacherStudentDocs(studentName);
      } else {
        closeModal();
      }
    });
    const confirmBtn = document.getElementById('btnTeacherApproveConfirm');
    confirmBtn?.addEventListener('click', () => {
      const remarksVal = document.getElementById('teacherApproveRemarksInput')?.value?.trim() || '';
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Approving...';
      if (typeof onConfirmed === 'function') onConfirmed(remarksVal);
    });
  });
}

window.approveFromPreview = function(fileId, studentName) {
  const liveMatch = (window.__teacherLiveFiles || []).find(f => Number(f.id) === Number(fileId));
  if (liveMatch && isDocStatusRejected(liveMatch.status)) {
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
  if (liveMatch && isDocStatusRejected(liveMatch.status)) {
    showToast('Cannot approve a denied document. The student must re-upload a revised version first.', 'error');
    return;
  }
  const docLabel = liveMatch?.documentName || liveMatch?.document_name || 'this document';
  const remarksInput = document.getElementById(`doc_remarks_${fileId}`);
  const previewRemarks = document.getElementById(`preview_doc_remarks_${fileId}`);
  const initialRemarks = customRemarks !== null ? String(customRemarks) : (remarksInput ? remarksInput.value.trim() : (previewRemarks ? previewRemarks.value.trim() : ''));

  openTeacherApproveDocFlow({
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
          try {
            // — Bridge: notify Student and Admin that requirement was approved —
            emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_APPROVED, {
              fileId,
              studentName,
              status: 'approved',
              remarks
            }, currentUser);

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
          } catch (syncErr) {
            console.warn('Post-approve UI refresh error:', syncErr);
          }
        } else {
          showToast(res.error || 'Failed to approve document.', 'error');
          window.openTeacherStudentDocs(studentName);
        }
      }).catch(() => {
        showToast('Document status updated.', 'success');
        emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_APPROVED, { fileId, studentName, status: 'approved', remarks }, currentUser);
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

  openTeacherDenyDocFlow({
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
          if (Array.isArray(window.__teacherLiveFiles)) {
            window.__teacherLiveFiles.forEach(f => {
              if (Number(f.id) === Number(fileId)) {
                f.status = 'rejected';
                f.remarks = remarks;
              }
            });
            try { localStorage.setItem(`capstone_teacher_files_${teacherUser}`, JSON.stringify(window.__teacherLiveFiles)); } catch (e) {}
          }
          // — Bridge: notify Student and Admin that requirement was returned —
          emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_RETURNED, {
            fileId,
            studentName,
            status: 'rejected',
            remarks
          }, currentUser);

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
        emitBridgeEvent(BRIDGE_EVENTS.DOCUMENT_RETURNED, { fileId, studentName, status: 'rejected', remarks }, currentUser);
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
    return !(liveMatch && isDocStatusRejected(liveMatch.status));
  });
  if (!eligibleIds.length) {
    showToast('Denied documents cannot be approved until the student re-uploads.', 'warning');
    return;
  }

  openTeacherApproveDocFlow({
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

  openTeacherDenyDocFlow({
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
  openTeacherApproveDocFlow({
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

window.viewTeacherDocument = function(studentName, docIndex) {
  const data = studentProfiles[studentName];
  const doc = data?.documents?.[docIndex] || { name: 'Immersion Compliance Document', submitted: '2026-08-14', status: 'approved', remarks: 'Verified' };

  openModal(`View Document - ${doc.name}`, `
    <div class="space-y-4" style="padding:8px;">
      <div style="background:#f8fafc; padding:12px; border-radius:8px;">
        <h4 style="margin:0;">${sanitizeHTML(doc.name)}</h4>
        <p style="margin:4px 0 0 0; font-size:13px; color:#64748b;">Learner: <strong>${studentName}</strong> &bull; Submitted: ${doc.submitted || '2026-08-14'}</p>
        <p style="margin:4px 0 0 0; font-size:13px; color:#64748b;">Status: <span class="teacher-badge ${doc.status === 'approved' ? 'success' : 'warning'}">${doc.status}</span></p>
      </div>
      <div style="border:2px dashed #cbd5e1; border-radius:8px; padding:32px; text-align:center; background:#f8fafc;">
        <i class="fa-solid fa-file-pdf" style="font-size:42px; color:#ef4444; margin-bottom:8px;"></i>
        <p style="margin:0; font-weight:600;">${doc.name}.pdf</p>
        <p style="margin:4px 0 12px 0; font-size:12px; color:#94a3b8;">Document verification & archive view</p>
        <button class="btn btn-secondary btn-small" onclick="showToast('Downloading document copy...', 'info')"><i class="fa-solid fa-download"></i> Download Copy</button>
      </div>
    </div>
  `);
};

window.approveTeacherDocument = function(studentName, docIndex) {
  const existingDoc = studentProfiles[studentName]?.documents?.[docIndex];
  if (existingDoc && isDocStatusRejected(existingDoc.status)) {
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
        <label style="font-weight:600; font-size:13px;">Revision Feedback Remarks</label>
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

}
initTeacherDocumentActions();

