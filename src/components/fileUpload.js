

import { saveFile, deleteFile } from '../storage/fileStorage.js';
import { showToast, confirmAction, sanitizeHTML } from '../utils/security.js?v=20261209_v32';

export function createFileUploadHTML(userId, category, documentName, existingFiles = []) {
  const safeDocumentName = String(documentName || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'document';
  const fileId = 'file-upload-' + category + '-' + safeDocumentName;
  
  const hasFiles = existingFiles && existingFiles.length > 0;
  let filesHtml = '';
  if (hasFiles) {
    existingFiles.forEach(file => {
      const fStatus = String(file.status || '').toLowerCase().trim();
      const isApproved = fStatus === 'approved';
      const isRejected = ['rejected', 'needs revision', 'returned'].includes(fStatus);
      const badgeClass = isApproved ? 'student-badge-success' : isRejected ? 'student-badge-danger' : 'student-badge-warning';
      const statusLabel = isApproved ? 'Approved' : isRejected ? 'Needs Revision' : 'Pending';

      filesHtml += `
        <div class="file-item" data-file-id="${file.id}" style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; margin-top:4px;">
          <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
            <span class="file-icon" style="color:#2563eb; font-size:15.5px; flex-shrink:0;">${getFileIcon(file.fileType || file.file_type)}</span>
            <div class="file-info" style="min-width:0; flex:1;">
              <span class="file-name" style="font-size:14px; font-weight:600; color:#1e293b; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${sanitizeHTML(file.fileName || file.file_name)}">${sanitizeHTML(file.fileName || file.file_name)}</span>
              <span class="file-size" style="font-size:13px; color:#64748b;">${formatFileSize(file.fileSize || file.file_size || 0)}</span>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
            <span class="student-badge ${badgeClass}" style="font-size:12.5px; padding:1px 6px;">${statusLabel}</span>
            ${!isApproved ? `<button type="button" class="btn btn-secondary btn-small" onclick="document.getElementById('${fileId}-input').click()" style="padding:2px 6px; font-size:13px;" title="Replace file"><i class="fa-solid fa-arrow-rotate-right"></i></button>` : ''}
            ${!isApproved ? `<button class="file-delete" type="button" aria-label="Delete file" onclick="window.deleteUploadedFile(${file.id}, '${fileId}')" style="background:transparent; border:none; color:#ef4444; cursor:pointer; padding:2px 4px; font-size:13.5px;" title="Delete file"><i class="fa-solid fa-trash-can"></i></button>` : ''}
          </div>
        </div>
      `;
    });
  }
  
  return `
    <div class="file-upload-container compact-upload" data-user-id="${userId}" data-category="${category}" data-document="${documentName}" style="margin-top:4px;">
      <div class="file-upload-dropzone compact-dropzone" id="${fileId}-dropzone" onclick="document.getElementById('${fileId}-input').click()" style="${hasFiles ? 'display:none;' : ''} padding:8px 12px; height:38px; display:${hasFiles ? 'none' : 'flex'}; align-items:center; justify-content:space-between; background:#f8fafc; border:1.5px dashed #cbd5e1; border-radius:6px; cursor:pointer; transition:all 0.15s ease;" onmouseover="this.style.borderColor='#2563eb'; this.style.background='#eff6ff';" onmouseout="this.style.borderColor='#cbd5e1'; this.style.background='#f8fafc';">
        <div style="display:flex; align-items:center; gap:8px;">
          <i class="fa-solid fa-cloud-arrow-up" style="color:#2563eb; font-size:14.5px;"></i>
          <span style="font-size:13.5px; color:#475569; font-weight:500;">Click to upload (PDF, JPG, PNG, DOC, max 10MB)</span>
        </div>
        <button type="button" class="btn btn-primary btn-small" onclick="event.stopPropagation(); document.getElementById('${fileId}-input').click();" style="font-size:13px; padding:2px 8px; cursor:pointer;">Browse</button>
      </div>
      <input type="file" id="${fileId}-input" class="hidden-file-input" style="display:none;" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" onchange="window.handleFileSelect('${fileId}', '${userId}', '${category}', '${documentName}')" />
      
      <div class="uploaded-files" id="${fileId}-files">
        ${filesHtml}
      </div>
      
      <div class="upload-progress" id="${fileId}-progress" style="display:none; margin-top:4px;">
        <div class="progress-bar" style="background:#e2e8f0; height:4px; border-radius:999px; overflow:hidden;"><div class="progress-fill" style="background:#2563eb; height:100%; width:100%;"></div></div>
        <span class="progress-text" style="font-size:13px; color:#2563eb;">Uploading...</span>
      </div>
    </div>
  `;
}

export function getFileIcon(fileType) {
  const fa = (name) => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
  if (fileType && fileType.startsWith('image/')) return fa('file-image');
  if (fileType === 'application/pdf') return fa('file-pdf');
  if (fileType && fileType.includes('word')) return fa('file-word');
  if (fileType && (fileType.includes('excel') || fileType.includes('spreadsheet'))) return fa('file-excel');
  return fa('paperclip');
}

export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

if (typeof window !== 'undefined') {
window.handleFileSelect = async function(fileId, userId, category, documentName) {
  const input = document.getElementById(fileId + '-input');
  if (!input) return;
  const files = input.files;
  
  if (!files || !files.length) return;
  
  const progressEl = document.getElementById(fileId + '-progress');
  if (progressEl) progressEl.style.display = 'block';
  
  let uploadCount = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    
    if (file.size > 10 * 1024 * 1024) {
      showToast('File ' + file.name + ' exceeds 10MB limit', 'warning');
      continue;
    }
    
    const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
    const ext = String(file.name.split('.').pop() || '').toLowerCase();
    const allowedMimeTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream'
    ];

    if (!allowedExtensions.includes(ext) && !allowedMimeTypes.includes(file.type)) {
      showToast('File ' + file.name + ' format is not supported', 'warning');
      continue;
    }
    
    try {
      const studentDbId = window.currentUser?.id || window.currentUser?.dbId || '';
      const activeUserId = userId || window.currentUser?.username || '';
      await saveFile(file, activeUserId, category, documentName, studentDbId);
      uploadCount++;
      showToast(`${file.name} uploaded successfully.`, 'success');
    } catch (error) {
      console.error('Upload failed:', error);
      showToast('Failed to upload ' + file.name, 'error');
    }
  }
  
  if (progressEl) progressEl.style.display = 'none';
  input.value = '';

  if (uploadCount > 0) {
    if (typeof window.refreshStudentDocuments === 'function') {
      window.refreshStudentDocuments();
    } else if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  }
};

window.deleteUploadedFile = function(fileId, uploadFileId) {
  confirmAction({
    title: 'Delete file',
    message: 'Delete this file? This cannot be undone.',
    confirmLabel: 'Delete',
    onConfirm: async () => {
      try {
        await deleteFile(fileId);
        showToast('File deleted.', 'success');
        if (typeof window.refreshStudentDocuments === 'function') {
          window.refreshStudentDocuments();
        } else if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      } catch (error) {
        console.error('Delete failed:', error);
        showToast('Failed to delete file', 'error');
      }
    }
  });
};
}

