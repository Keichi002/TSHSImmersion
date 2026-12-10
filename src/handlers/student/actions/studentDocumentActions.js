import { studentState, saveStudentState, loadStudentState } from '../studentState.js?v=20261210_v59';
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
  getHoursFromRange,
  getDisplayDocumentRemarks,
  buildStudentDocumentPreviewModalHtml
} from '../studentHelpers.js?v=20261210_v54';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead } from '../../../storage/announcementStorage.js?v=20261210_v56';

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

function renderStudentWorkspace(arg) {
  if (typeof window.renderStudentWorkspace === 'function') {
    window.renderStudentWorkspace(arg);
  } else if (typeof window.renderWorkspace === 'function') {
    window.renderWorkspace();
  }
}

window.changeStudentDocumentPage = function(page) {
  studentDocumentPage = page;
  renderWorkspace();
};

window.changeStudentAttendancePage = function(page) {
  studentAttendancePage = page;
  renderWorkspace();
};
window.downloadCertificate = function() {
  if (!currentUser || currentUser.role !== 'student') return;

  // DepEd Eligibility Guard: Certificate is only available when all requirements & evaluations are completed
  const files = window.studentFiles || [];
  const attendanceRecords = window.studentAttendanceRecords || studentState?.attendanceRecords || [];
  const reports = window.studentReports || studentState?.reports || [];
  const progress = typeof getStudentProgressMetrics === 'function' ? getStudentProgressMetrics(files, attendanceRecords, reports) : {};
  const compHours = Number(progress?.completedHours || 0);
  const reqHours = Number(progress?.requiredHours || 80);
  const docs = typeof getDocumentSummary === 'function' ? getDocumentSummary(files) : [];
  const totalDocs = docs.length || 7;
  const approvedDocs = docs.filter(d => d.status === 'approved').length;
  const verifiedJournals = reports.filter(r => String(r.status || '').toLowerCase() === 'approved').length;
  const liveEval = window.studentLiveEvaluation || {};
  const teacherScore = liveEval.teacherScore !== undefined && liveEval.teacherScore !== null && liveEval.teacherScore !== '' ? Number(liveEval.teacherScore) : null;
  const supervisorScore = liveEval.supervisorScore !== undefined && liveEval.supervisorScore !== null && liveEval.supervisorScore !== '' ? Number(liveEval.supervisorScore) : null;
  const hasBothEvals = teacherScore !== null && supervisorScore !== null && teacherScore > 0 && supervisorScore > 0;
  const computedFinalGrade = liveEval.finalGrade !== undefined && liveEval.finalGrade !== null && Number(liveEval.finalGrade) > 0
    ? Number(liveEval.finalGrade)
    : (hasBothEvals ? (supervisorScore * 0.60) + (teacherScore * 0.40) : null);
  const isPassed = computedFinalGrade !== null && computedFinalGrade >= 75;

  if (compHours < reqHours || compHours === 0 || approvedDocs < totalDocs || verifiedJournals < 10 || !hasBothEvals || !isPassed) {
    showToast('Certificate Locked: You must complete 80 immersion hours, all required documents, 10 journals, and receive passing evaluations before downloading.', 'warning');
    return;
  }

  const profileInfo = currentUser.config?.sections?.Profile || {};
  const studentName = profileInfo.fullName || currentUser.displayName || '';
  const lrn = profileInfo.lrn || 'N/A';
  const strand = profileInfo.strand || profileInfo.track || 'N/A';
  const company = profileInfo.company || 'Not Assigned';
  const coordinator = profileInfo.coordinator || 'Not Assigned';
  const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    showToast('Please allow popups to print/download your certificate.', 'warning');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Certificate of Completion - ${sanitizeHTML(studentName)}</title>
      <style>
        @page { size: landscape; margin: 15mm; }
        body {
          font-family: 'Times New Roman', Times, serif;
          margin: 0;
          padding: 24px;
          background: #f8fafc;
          color: #1e293b;
          display: flex;
          justify-content: center;
          align-items: center;
          min-height: 90vh;
        }
        .cert-container {
          background: #ffffff;
          border: 12px double #1e3a8a;
          padding: 40px 48px;
          width: 860px;
          text-align: center;
          box-shadow: 0 10px 25px rgba(0,0,0,0.1);
          position: relative;
        }
        .cert-header {
          font-size: 15.5px;
          letter-spacing: 2px;
          text-transform: uppercase;
          color: #475569;
          margin-bottom: 6px;
        }
        .cert-school {
          font-size: 22px;
          font-weight: bold;
          color: #1e3a8a;
          letter-spacing: 1px;
          margin: 0 0 16px 0;
        }
        .cert-title {
          font-family: 'Georgia', serif;
          font-size: 34px;
          font-weight: bold;
          color: #0f172a;
          text-transform: uppercase;
          letter-spacing: 3px;
          border-bottom: 2px solid #cbd5e1;
          padding-bottom: 12px;
          margin: 16px auto;
          width: 80%;
        }
        .cert-body {
          font-size: 16px;
          line-height: 1.7;
          color: #334155;
          margin: 20px 0;
        }
        .student-name {
          font-family: 'Georgia', serif;
          font-size: 30px;
          font-weight: bold;
          color: #1e3a8a;
          text-decoration: underline;
          margin: 12px 0;
        }
        .cert-details {
          font-size: 16px;
          color: #475569;
          margin-bottom: 36px;
        }
        .signatures {
          display: flex;
          justify-content: space-around;
          margin-top: 48px;
        }
        .sig-block {
          text-align: center;
          width: 240px;
        }
        .sig-line {
          border-top: 1.5px solid #1e293b;
          margin-top: 36px;
          padding-top: 6px;
          font-weight: bold;
          font-size: 15.5px;
        }
        .sig-title {
          font-size: 13.5px;
          color: #64748b;
        }
        @media print {
          body { background: transparent; padding: 0; }
          .cert-container { box-shadow: none; width: 100%; border-width: 8px; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="cert-container">
        <div class="cert-header">Republic of the Philippines &bull; Department of Education &bull; Region X</div>
        <div class="cert-school">TAGOLOAN SENIOR HIGH SCHOOL</div>
        <div style="font-size: 14.5px; color: #64748b; margin-top: -12px; margin-bottom: 16px;">Senior High School Work Immersion Program</div>
        
        <div class="cert-title">Certificate of Completion</div>
        
        <div class="cert-body">
          This is to certify that
          <div class="student-name">${sanitizeHTML(studentName)}</div>
          <div style="font-size: 15.5px; color: #64748b;">LRN: ${sanitizeHTML(lrn)} &bull; Strand: ${sanitizeHTML(strand)}</div>
          <p style="margin: 18px 0;">
            has satisfactorily completed <strong>80 Hours</strong> of mandatory Senior High School Work Immersion training at <strong>${sanitizeHTML(company)}</strong>, fulfilling all academic competencies and requirements prescribed by the Department of Education.
          </p>
        </div>
        
        <div class="cert-details">
          Given this ${sanitizeHTML(todayStr)} at Tagoloan, Misamis Oriental, Philippines.
        </div>
        
        <div class="signatures">
          <div class="sig-block">
            <div class="sig-line">${sanitizeHTML(coordinator)}</div>
            <div class="sig-title">Work Immersion Teacher Coordinator</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">Industry Supervisor</div>
            <div class="sig-title">${sanitizeHTML(company)}</div>
          </div>
          <div class="sig-block">
            <div class="sig-line">School Principal</div>
            <div class="sig-title">Tagoloan Senior High School</div>
          </div>
        </div>
      </div>
      <script>
        window.onload = function() {
          window.print();
        };
      <\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
  showToast('Certificate generated for printing / saving as PDF.', 'success');
};

window.previewDocument = function(targetKey) {
  if (!targetKey) {
    showToast('Invalid requirement identifier.', 'error');
    return;
  }

  const requirementNames = {
    'app-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition'
  };

  const docName = requirementNames[targetKey] || targetKey;
  const requirementId = Object.keys(requirementNames).find(k => k === targetKey || requirementNames[k].toLowerCase() === String(targetKey).toLowerCase()) || targetKey;

  const files = window.studentFiles || [];
  const matchingFiles = files.filter(item => {
    const name = String(item.document_name || item.documentName || item.name || '').toLowerCase();
    return name === String(docName).toLowerCase() || name === String(targetKey).toLowerCase() || (item.id && String(item.id) === String(targetKey));
  });
  if (matchingFiles.length > 1) {
    matchingFiles.sort((a, b) => ((Number(b.version) || 0) - (Number(a.version) || 0)) || ((Number(b.id) || 0) - (Number(a.id) || 0)));
  }
  const file = matchingFiles[0];
  
  if (!file) {
    showToast('File details not found for ' + docName, 'error');
    return;
  }

  const resolvedTitle = file.document_name || file.documentName || docName;
  openModal('Document Details - ' + resolvedTitle, buildStudentDocumentPreviewModalHtml({ file, docName }));
};

window.uploadNewDocument = async function(inputEl, docKeyOrName) {
  if (!inputEl || !inputEl.files || !inputEl.files.length) return;
  const file = inputEl.files[0];

  const user = window.currentUser || currentUser;
  if (!user || user.role !== 'student') {
    showToast('Only student users can upload documents.', 'error');
    inputEl.value = '';
    return;
  }

  const rawDoc = docKeyOrName || inputEl.getAttribute('data-doc-name') || inputEl.dataset?.docName || inputEl.getAttribute('data-doc-key') || '';
  const decodedDoc = String(rawDoc)
    .replace(/&#x27;|&#39;|&apos;|'|'|`/g, "'")
    .replace(/&amp;/g, '&')
    .trim();

  const requirementNames = {
    'application-letter': 'Application Letter',
    'application letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'barangay clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'police clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'mayor-s-clearance': "Mayor's Clearance",
    "mayor's clearance": "Mayor's Clearance",
    "mayors clearance": "Mayor's Clearance",
    'medical-certificate': 'Medical Certificate',
    'medical certificate': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'parent consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'industry assignment': 'Industry Assignment',
    'certificate-of-completion': 'Certificate of Completion',
    'certificate of completion': 'Certificate of Completion',
    'certificate-of-recognition': 'Certificate of Recognition',
    'certificate of recognition': 'Certificate of Recognition'
  };

  const cleanKey = slugify(decodedDoc);
  const cleanKeyNoApos = slugify(String(decodedDoc).replace(/'/g, ''));
  const normVal = String(decodedDoc).toLowerCase().replace(/[^a-z0-9]/g, '');

  let docName = requirementNames[cleanKey] || requirementNames[cleanKeyNoApos] || requirementNames[String(decodedDoc).toLowerCase()];
  if (!docName) {
    if (normVal === 'mayorsclearance') {
      docName = "Mayor's Clearance";
    } else {
      const match = (STUDENT_DOCUMENTS || []).find(d => 
        slugify(d) === cleanKey || 
        slugify(String(d).replace(/'/g, '')) === cleanKeyNoApos || 
        String(d).toLowerCase().replace(/[^a-z0-9]/g, '') === normVal
      );
      docName = match || decodedDoc;
    }
  }

  if (file.size > 10 * 1024 * 1024) {
    showToast('File "' + file.name + '" exceeds the 10MB size limit.', 'warning');
    inputEl.value = '';
    return;
  }

  const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
  const ext = String(file.name.split('.').pop() || '').toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    showToast('Unsupported file type. Please upload a PDF, Word document, Excel sheet, or image.', 'warning');
    inputEl.value = '';
    return;
  }

  try {
    showToast(`Uploading "${docName}" (${file.name})...`, 'info');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', user.username || user.userId || '');
    formData.append('studentDbId', user.id || user.dbId || '');
    if (user.studentProfileId || window.__studentLiveProfile?.id) {
      formData.append('studentProfileId', String(user.studentProfileId || window.__studentLiveProfile?.id));
    }
    formData.append('category', 'Requirements');
    formData.append('documentName', docName);

    const res = await fetch('api/files.php', {
      method: 'POST',
      body: formData
    });
    const json = await res.json();

    if (json.success) {
      if (json.data) {
        if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
        const dName = String(json.data.documentName || json.data.document_name || docName).toLowerCase();
        window.studentFiles = window.studentFiles.filter(f =>
          String(f.documentName || f.document_name || '').toLowerCase() !== dName
        );
        window.studentFiles.unshift(json.data);

        try {
          if (user.username) {
            localStorage.setItem(`student_${user.username}_files`, JSON.stringify(window.studentFiles));
          }
          const raw = localStorage.getItem('capstone_files');
          let localArr = raw ? JSON.parse(raw) : [];
          if (Array.isArray(localArr)) {
            localArr = localArr.filter(f => String(f.documentName || f.document_name || f.name || '').toLowerCase() !== dName);
            localArr.unshift(json.data);
            localStorage.setItem('capstone_files', JSON.stringify(localArr));
          }
        } catch (e) {}
      }
      showToast(`"${docName}" uploaded successfully!`, 'success');
      if (typeof window.renderNav === 'function') {
        window.renderNav();
      }
      if (typeof window.renderStudentWorkspace === 'function') {
        window.renderStudentWorkspace(true);
      } else if (typeof window.refreshStudentDocuments === 'function') {
        window.refreshStudentDocuments();
      } else if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    } else {
      showToast(json.error || 'Failed to upload document.', 'error');
    }
  } catch (err) {
    console.error('Document upload error:', err);
    showToast('Upload failed: ' + (err.message || 'Network error'), 'error');
  } finally {
    inputEl.value = '';
  }
};

window.replaceStudentDocumentFile = async function(inputEl, docName, oldFileId) {

  if (!inputEl || !inputEl.files || !inputEl.files.length) return;
  const file = inputEl.files[0];

  if (!currentUser || currentUser.role !== 'student') {
    showToast('Only student users can replace documents.', 'error');
    inputEl.value = '';
    return;
  }

  const existingFile = (window.studentFiles || []).find(f => 
    (f.id && Number(f.id) === Number(oldFileId)) || 
    (String(f.documentName || f.document_name || '').toLowerCase() === String(docName).toLowerCase())
  );
  if (existingFile && String(existingFile.status || '').toLowerCase() === 'approved') {
    showToast('This document has already been approved and cannot be replaced.', 'warning');
    inputEl.value = '';
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    showToast('File "' + file.name + '" exceeds the 10MB size limit.', 'warning');
    inputEl.value = '';
    return;
  }

  const allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
  const ext = String(file.name.split('.').pop() || '').toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    showToast('Unsupported file type. Please upload a PDF, Word document, Excel sheet, or image.', 'warning');
    inputEl.value = '';
    return;
  }

  try {
    showToast(`Uploading replacement: ${file.name}...`, 'info');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', currentUser.username || currentUser.userId || '');
    formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
    formData.append('category', 'Requirements');
    formData.append('documentName', docName);
    if (oldFileId) {
      formData.append('replaceFileId', oldFileId);
    }

    const res = await fetch('api/files.php', {
      method: 'POST',
      body: formData
    });
    const json = await res.json();

    if (json.success) {
      if (json.data) {
        if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
        const dName = String(json.data.documentName || json.data.document_name || docName).toLowerCase();
        window.studentFiles = window.studentFiles.filter(f => 
          (!oldFileId || Number(f.id) !== Number(oldFileId)) &&
          (String(f.documentName || f.document_name || '').toLowerCase() !== dName)
        );
        window.studentFiles.unshift(json.data);
      }
      closeModal();
      showToast(`"${docName}" replaced successfully with ${file.name}!`, 'success');
      if (typeof renderStudentWorkspace === 'function') {
        renderStudentWorkspace(true);
      } else if (typeof window.refreshStudentDocuments === 'function') {
        window.refreshStudentDocuments();
      }
    } else {
      showToast(json.error || 'Failed to replace file.', 'error');
    }
  } catch (err) {
    console.error('File replacement error:', err);
    showToast('Replacement failed: ' + (err.message || 'Network error'), 'error');
  } finally {
    inputEl.value = '';
  }
};
window.unsubmitDocument = function(fileId, docName) {
  if (!fileId) {
    showToast('Cannot unsubmit this document: file ID missing.', 'error');
    return;
  }
  const file = (window.studentFiles || []).find(f => Number(f.id) === Number(fileId));
  if (file && String(file.status || '').toLowerCase() === 'approved') {
    showToast('This document has already been approved and cannot be unsubmitted.', 'warning');
    return;
  }
  confirmAction({
    title: 'Unsubmit Document',
    message: `Are you sure you want to unsubmit "${docName}"? This will remove your submission so you can upload a new file.`,
    confirmLabel: 'Unsubmit',
    onConfirm: async () => {
      try {
        const res = await fetch(`api/files.php?id=${encodeURIComponent(fileId)}`, {
          method: 'DELETE'
        });
        const json = await res.json();
        if (json.success) {
          if (Array.isArray(window.studentFiles)) {
            window.studentFiles = window.studentFiles.filter(f => Number(f.id) !== Number(fileId) && String(f.document_name || f.documentName || '').toLowerCase() !== String(docName).toLowerCase());
          }
          closeModal();
          showToast(`"${docName}" has been unsubmitted.`, 'info');
          renderStudentWorkspace();
        } else {
          showToast(json.error || 'Failed to unsubmit document.', 'error');
        }
      } catch (err) {
        showToast('Error unsubmitting document: ' + err.message, 'error');
      }
    }
  });
};
window.uploadRequirement = function(requirementId) {
  if (!currentUser || currentUser.role !== 'student') return;
  const requirementNames = {
    'app-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition'
  };
  const docName = requirementNames[requirementId] || requirementId;

  openModal('Upload Requirement - ' + docName, `
    <div class="admin-modal-body">
      <h4>Upload ${sanitizeHTML(docName)}</h4>
      <p class="muted">Select the file you want to upload for this requirement.</p>
      <form id="uploadRequirementForm" class="admin-form" novalidate>
        <div class="form-group">
          <label>Select File (PDF, DOC, JPG, PNG)</label>
          <input type="file" id="requirementFile" class="form-input" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
        </div>
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="submit">Upload</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
        </div>
      </form>
    </div>
  `, () => {
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
    document.getElementById('uploadRequirementForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('requirementFile');
      if (!fileInput || !fileInput.files.length) {
        showToast('Please select a file to upload.', 'warning');
        return;
      }
      const file = fileInput.files[0];
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('userId', currentUser.username);
        formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
        formData.append('category', 'Requirements');
        formData.append('documentName', docName);

        const res = await fetch('api/files.php', { method: 'POST', body: formData });
        const json = await res.json();
        if (json.success) {
          if (json.data) {
            if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
            const dName = (json.data.documentName || json.data.document_name || '').toLowerCase();
            const idx = window.studentFiles.findIndex(f => 
              (f.id && f.id === json.data.id) || 
              ((f.documentName || f.document_name || '').toLowerCase() === dName)
            );
            if (idx >= 0) {
              window.studentFiles[idx] = json.data;
            } else {
              window.studentFiles.unshift(json.data);
            }
          }
          showToast(`Document "${file.name}" uploaded successfully.`, 'success');
          closeModal();
          renderStudentWorkspace(true);
        } else {
          showToast(json.error || 'Upload failed.', 'error');
        }
      } catch (err) {
        showToast('Upload failed: ' + err.message, 'error');
      }
    });
  });
};

window.resubmitRequirement = function(requirementId) {
  if (!currentUser || currentUser.role !== 'student') return;
  const requirementNames = {
    'app-letter': 'Application Letter',
    'resume': 'Resume',
    'barangay-clearance': 'Barangay Clearance',
    'police-clearance': 'Police Clearance',
    'mayors-clearance': "Mayor's Clearance",
    'medical-cert': 'Medical Certificate',
    'parent-consent': 'Parent Consent',
    'industry-assignment': 'Industry Assignment',
    'cert-completion': 'Certificate of Completion',
    'cert-recognition': 'Certificate of Recognition'
  };
  const docName = requirementNames[requirementId] || requirementId;

  openModal('Resubmit Requirement - ' + docName, `
    <div class="admin-modal-body">
      <h4>Resubmit ${sanitizeHTML(docName)}</h4>
      <p class="muted">Upload the revised document. Previous feedback will be reviewed by the coordinator.</p>
      <form id="resubmitRequirementForm" class="admin-form" novalidate>
        <div class="form-group">
          <label>Select Revised File</label>
          <input type="file" id="resubmitFile" class="form-input" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
        </div>
        <div class="form-group">
          <label>Remarks (Optional)</label>
          <textarea id="resubmitRemarks" class="form-input" rows="3" placeholder="Add any notes for the coordinator..."></textarea>
        </div>
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="submit">Resubmit</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
        </div>
      </form>
    </div>
  `, () => {
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
    document.getElementById('resubmitRequirementForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('resubmitFile');
      if (!fileInput || !fileInput.files.length) {
        showToast('Please select a file to resubmit.', 'warning');
        return;
      }
      const file = fileInput.files[0];
      const remarks = document.getElementById('resubmitRemarks')?.value.trim();
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('userId', currentUser.username);
        formData.append('studentDbId', currentUser.id || currentUser.dbId || '');
        formData.append('category', 'Requirements');
        formData.append('documentName', docName);
        if (remarks) formData.append('remarks', remarks);

        const res = await fetch('api/files.php', { method: 'POST', body: formData });
        const json = await res.json();
        if (json.success) {
          if (json.data) {
            if (!Array.isArray(window.studentFiles)) window.studentFiles = [];
            const dName = (json.data.documentName || json.data.document_name || '').toLowerCase();
            const idx = window.studentFiles.findIndex(f => 
              (f.id && f.id === json.data.id) || 
              ((f.documentName || f.document_name || '').toLowerCase() === dName)
            );
            if (idx >= 0) {
              window.studentFiles[idx] = json.data;
            } else {
              window.studentFiles.unshift(json.data);
            }
          }
          showToast(`Document "${file.name}" resubmitted successfully.`, 'success');
          closeModal();
          renderStudentWorkspace(true);
        } else {
          showToast(json.error || 'Resubmission failed.', 'error');
        }
      } catch (err) {
        showToast('Resubmission failed: ' + err.message, 'error');
      }
    });
  });
};

export function initStudentDocumentActions() {
  currentUser = getUser();
}
