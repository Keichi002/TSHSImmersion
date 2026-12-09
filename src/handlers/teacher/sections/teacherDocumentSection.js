import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import {
  getTeacherFiles,
  getDocumentTypes,
  getTeacherAdvisoryStudentNames,
  getTeacherAdvisoryStudentsWithAccounts
} from '../teacherData.js?v=20261209_v43';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherDocumentCompliance(currentUser, sectionData) {
  const allFiles = getTeacherFiles(currentUser) || [];
  const docTypes = getDocumentTypes();
  const students = getTeacherAdvisoryStudentsWithAccounts(currentUser);

  const activeView = window.__teacherDocView || 'pending';

  const pendingFiles = allFiles.filter(f => f.status === 'pending' || f.status === 'uploaded' || !f.status);
  const approvedFiles = allFiles.filter(f => f.status === 'approved');
  const returnedFiles = allFiles.filter(f => f.status === 'returned' || f.status === 'revision');

  const tabs = [
    { id: 'pending', label: `Pending Review (${pendingFiles.length})` },
    { id: 'approved', label: `Approved (${approvedFiles.length})` },
    { id: 'returned', label: `Returned (${returnedFiles.length})` },
    { id: 'compliance', label: 'Compliance Report' }
  ];

  const tabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
      ${tabs.map(t => `
        <button type="button" onclick="window.teacherSetDocView('${t.id}')"
          style="padding:8px 16px;border-radius:20px;border:1.5px solid ${activeView === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeView === t.id ? '#2563eb' : '#fff'};
            color:${activeView === t.id ? '#fff' : '#374151'};
            font-weight:${activeView === t.id ? '700' : '500'};font-size:13px;cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const statusBadge = (status) => {
    const map = {
      approved: 'background:#ecfdf5;color:#10b981;',
      pending: 'background:#eff6ff;color:#2563eb;',
      uploaded: 'background:#eff6ff;color:#2563eb;',
      returned: 'background:#fef2f2;color:#ef4444;',
      revision: 'background:#fef2f2;color:#ef4444;'
    };
    const style = map[status] || 'background:#f1f5f9;color:#64748b;';
    return `<span style="${style}font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">${sanitizeHTML(status || 'pending')}</span>`;
  };

  const renderFileTable = (files) => {
    if (!files.length) return `<div style="text-align:center;padding:32px;color:#94a3b8;">No documents in this category.</div>`;
    return `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Document Type</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">File Name</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Uploaded</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Status</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${files.map(f => {
              const uploadDate = f.createdAt || f.uploaded_at || '';
              const dateStr = uploadDate ? new Date(uploadDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${sanitizeHTML(f.studentName || f.student_name || '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(f.documentType || f.document_type || f.type || '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;color:#2563eb;">${sanitizeHTML(f.fileName || f.file_name || f.name || '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;color:#64748b;">${sanitizeHTML(dateStr)}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${statusBadge(f.status)}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                    ${f.status !== 'approved' && f.status !== 'rejected' && f.status !== 'returned' ? `
                      <button type="button" class="btn btn-small btn-primary" style="font-size:11px;padding:4px 10px;"
                        onclick="window.teacherApproveDoc('${f.id}')">Approve</button>
                    ` : ''}
                    ${f.status !== 'returned' && f.status !== 'revision' && f.status !== 'rejected' ? `
                      <button type="button" class="btn btn-small" style="font-size:11px;padding:4px 10px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca;margin-left:4px;"
                        onclick="window.teacherReturnDoc('${f.id}')">Deny</button>
                    ` : ''}
                    ${(f.status === 'rejected' || f.status === 'returned' || f.status === 'revision') ? `
                      <span style="font-size:11px;color:#b91c1c;font-weight:600;"><i class="fa-solid fa-lock"></i> Denied (Awaiting Re-upload)</span>
                    ` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  const renderComplianceReport = () => {
    return `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              ${docTypes.slice(0, 6).map(dt => `<th style="padding:8px 10px;border:1px solid #e2e8f0;font-size:11px;text-align:center;">${sanitizeHTML(dt.name.split('(')[0].trim())}</th>`).join('')}
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Compliance</th>
            </tr>
          </thead>
          <tbody>
            ${students.map(studentName => {
              const studentFiles = allFiles.filter(f => (f.studentName || f.student_name || '').toLowerCase() === studentName.toLowerCase());
              const submittedTypes = new Set(studentFiles.map(f => (f.documentType || f.document_type || f.type || '').toLowerCase()));
              const approvedTypes = new Set(studentFiles.filter(f => f.status === 'approved').map(f => (f.documentType || f.document_type || f.type || '').toLowerCase()));
              const requiredCount = docTypes.filter(dt => dt.required).length;
              const approvedCount = approvedTypes.size;
              const pct = requiredCount > 0 ? Math.round((approvedCount / requiredCount) * 100) : 0;
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${sanitizeHTML(studentName)}</td>
                  ${docTypes.slice(0, 6).map(dt => {
                    const key = dt.name.toLowerCase();
                    const submitted = studentFiles.some(f => (f.documentType || f.document_type || f.type || '').toLowerCase().includes(key.split(' ')[0]));
                    const approved_ = submitted && studentFiles.some(f => (f.documentType || f.document_type || f.type || '').toLowerCase().includes(key.split(' ')[0]) && f.status === 'approved');
                    return `
                      <td style="padding:8px 10px;border:1px solid #e2e8f0;text-align:center;">
                        ${approved_ ? '<i class="fa-solid fa-circle-check" style="color:#10b981;"></i>' :
                          submitted ? '<i class="fa-solid fa-clock" style="color:#f59e0b;"></i>' :
                          '<i class="fa-solid fa-circle-xmark" style="color:#e2e8f0;"></i>'}
                      </td>
                    `;
                  }).join('')}
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                    <span style="font-weight:700;color:${pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444'};">${pct}%</span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  let viewContent = '';
  if (activeView === 'pending') viewContent = renderFileTable(pendingFiles);
  else if (activeView === 'approved') viewContent = renderFileTable(approvedFiles);
  else if (activeView === 'returned') viewContent = renderFileTable(returnedFiles);
  else viewContent = renderComplianceReport();

  const totalRequired = docTypes.filter(d => d.required).length;
  const overallApproved = approvedFiles.length;

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Pending Review', value: String(pendingFiles.length), detail: 'Awaiting your action', icon: 'clock', tone: pendingFiles.length > 0 ? 'warning' : 'success' })}
        ${renderMetricCard({ label: 'Approved Docs', value: String(approvedFiles.length), detail: 'Verified documents', icon: 'circle-check', tone: 'success' })}
        ${renderMetricCard({ label: 'Returned', value: String(returnedFiles.length), detail: 'Needs revision', icon: 'rotate-left', tone: returnedFiles.length > 0 ? 'danger' : 'default' })}
        ${renderMetricCard({ label: 'Document Types', value: String(totalRequired), detail: 'Required submissions', icon: 'file-lines', tone: 'primary' })}
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">Document Submissions</strong>
        ${tabsHtml}
        ${viewContent}
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherDocView = window.__teacherDocView || 'pending';
    window.teacherSetDocView = function (view) {
      window.__teacherDocView = view;
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherApproveDoc = function (id) {
      const target = (getTeacherFiles(currentUser) || []).find(f => String(f.id) === String(id));
      const curStatus = String(target?.status || '').toLowerCase();
      if (curStatus === 'rejected' || curStatus === 'returned' || curStatus === 'revision') {
        showToast('Cannot approve a denied document. The student must re-upload a revised version first.', 'error');
        return;
      }
      const docLabel = target?.documentName || target?.document_name || target?.fileName || 'this document';
      openModal('Confirm Document Approval', `
        <div class="teacher-deny-modal">
          <div class="teacher-approve-banner">
            <i class="fa-solid fa-circle-check teacher-approve-banner-icon"></i>
            <div>
              <strong>Are you sure you want to approve ${sanitizeHTML(docLabel)}?</strong>
              <p>Once approved, this requirement will be marked compliant for the student.</p>
            </div>
          </div>
          <div class="teacher-deny-actions">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="button" id="btnConfirmSectionApprove" class="btn teacher-approve-submit-btn">
              <i class="fa-solid fa-check"></i> Confirm Approve
            </button>
          </div>
        </div>
      `, () => {
        document.getElementById('btnConfirmSectionApprove')?.addEventListener('click', () => {
          closeModal();
          updateFileStatus(id, 'approved').then(() => {
            showToast('Document approved.', 'success');
            if (window.renderWorkspace) window.renderWorkspace();
          }).catch(() => {
            showToast('Document approved (offline).', 'success');
            if (window.renderWorkspace) window.renderWorkspace();
          });
        });
      });
    };
    window.teacherReturnDoc = function (id) {
      openModal('Deny Document', `
        <form id="sectionDenyDocForm" class="teacher-deny-modal" novalidate>
          <p class="teacher-deny-intro">Please enter the reason for denying this document. Once denied, it cannot be approved until the student re-uploads.</p>
          <div class="teacher-deny-field">
            <label for="sectionDenyReason" class="teacher-deny-label">
              <span>Reason for Denying / Returning</span>
              <span class="required-star">*</span>
            </label>
            <textarea id="sectionDenyReason" rows="4" class="form-input teacher-deny-textarea" placeholder="Document needs revision / missing signature or page." required></textarea>
          </div>
          <div class="teacher-deny-actions">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn teacher-deny-submit-btn">Continue</button>
          </div>
        </form>
      `, () => {
        const form = document.getElementById('sectionDenyDocForm');
        form?.addEventListener('submit', (e) => {
          e.preventDefault();
          const remarks = document.getElementById('sectionDenyReason')?.value?.trim() || '';
          if (!remarks) {
            showToast('Please enter a reason for denying this document.', 'warning');
            return;
          }
          openModal('Confirm Document Denial', `
            <div class="teacher-deny-modal">
              <div class="teacher-deny-warning">
                <i class="fa-solid fa-triangle-exclamation teacher-deny-warning-icon"></i>
                <div>
                  <strong>Are you sure you want to deny this document?</strong>
                  <p>Once denied, you will not be able to approve this submission anymore until the student re-uploads a new copy.</p>
                </div>
              </div>
              <div class="teacher-deny-summary">
                <div><strong>Remarks:</strong> ${sanitizeHTML(remarks)}</div>
              </div>
              <div class="teacher-deny-actions">
                <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                <button type="button" id="btnConfirmSectionDeny" class="btn teacher-deny-submit-btn">Confirm Deny</button>
              </div>
            </div>
          `, () => {
            document.getElementById('btnConfirmSectionDeny')?.addEventListener('click', () => {
              closeModal();
              updateFileStatus(id, 'returned', remarks).then(() => {
                showToast('Document denied and returned for revision.', 'warning');
                if (window.renderWorkspace) window.renderWorkspace();
              }).catch(() => {
                showToast('Document denied (offline).', 'warning');
                if (window.renderWorkspace) window.renderWorkspace();
              });
            });
          });
        });
      });
    };
  }

  return renderSectionShell('Document Compliance & Review', sectionData?.intro || '', content);
}
