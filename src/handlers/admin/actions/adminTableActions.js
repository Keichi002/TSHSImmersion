import { escapeHtml, adminTableRefresh, adminTablePage, adminTableFilterRole, adminTableFilterSchoolYear, adminTableFilterStrand, adminTableFilterStatus } from '../adminTables.js?v=20261209_v43';
import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';

if (typeof window !== 'undefined') {
  window.adminTableRefresh = adminTableRefresh;
  window.adminTablePage = adminTablePage;
  window.adminTableFilterRole = adminTableFilterRole;
  window.adminTableFilterSchoolYear = adminTableFilterSchoolYear;
  window.adminTableFilterStrand = adminTableFilterStrand;
  window.adminTableFilterStatus = adminTableFilterStatus;
}

window.viewTransferReason = function(studentName, strand, studentId, currentCompany, requestedCompany, reason, dateSubmitted, status) {
  const content = `
    <div class="user-modal-wrapper transfer-modal-wrapper" style="padding: 20px 24px;">
      <div class="user-modal-header" style="margin-bottom: 20px;">
        <div class="user-modal-icon" style="background: rgba(13, 148, 136, 0.12); color: #0d9488;">
          <i class="fa-solid fa-clipboard-question"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>Transfer Request Reason & Details</h4>
          <p>Full justification submitted for student host company change request.</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div>
        <div class="acad-form-card" style="margin-bottom: 16px;">
          <h5 class="acad-form-card-title">
            <i class="fa-solid fa-user-graduate" style="color:#2563eb;"></i> Student Information
          </h5>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 14.5px;">
            <div><span style="color:#64748b; font-size: 13.5px; display:block;">Student Full Name</span><strong>${escapeHtml(studentName)}</strong></div>
            <div><span style="color:#64748b; font-size: 13.5px; display:block;">Strand & LRN ID</span><strong>${escapeHtml(strand)} &bull; ${escapeHtml(studentId)}</strong></div>
          </div>
        </div>

        <div class="acad-form-card" style="margin-bottom: 16px;">
          <h5 class="acad-form-card-title">
            <i class="fa-solid fa-building-circle-arrow-right" style="color:#0d9488;"></i> Reassignment Route
          </h5>
          <div style="display: flex; align-items: center; justify-content: space-between; background: #f8fafc; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0; font-size: 14.5px;">
            <div>
              <span style="color:#64748b; font-size: 13px; display:block;">CURRENT HOST COMPANY</span>
              <strong style="color:#334155;"><i class="fa-regular fa-building"></i> ${escapeHtml(currentCompany)}</strong>
            </div>
            <div style="font-size: 16px; color: #2563eb; padding: 0 12px;"><i class="fa-solid fa-arrow-right-long"></i></div>
            <div>
              <span style="color:#64748b; font-size: 13px; display:block;">REQUESTED PARTNER</span>
              <strong style="color:#0f766e;"><i class="fa-solid fa-building-circle-check"></i> ${escapeHtml(requestedCompany)}</strong>
            </div>
          </div>
        </div>

        <div class="acad-form-card" style="margin-bottom: 20px;">
          <h5 class="acad-form-card-title">
            <i class="fa-solid fa-quote-left" style="color:#f59e0b;"></i> Reason & Justification
          </h5>
          <div style="background: #fffbeb; border-left: 4px solid #f59e0b; padding: 14px 16px; border-radius: 0 8px 8px 0; font-size: 15px; line-height: 1.5; color: #92400e; font-weight: 500;">
            ${escapeHtml(reason)}
          </div>
          <div style="display:flex; justify-content: space-between; margin-top: 10px; font-size: 13.5px; color: #64748b;">
            <span><i class="fa-regular fa-calendar"></i> Submitted: <b>${escapeHtml(dateSubmitted)}</b></span>
            <span>Status: <b style="color:#0f766e; text-transform:uppercase;">${escapeHtml(status)}</b></span>
          </div>
        </div>

        <div class="acad-modal-actions" style="border-top: 1px solid #e2e8f0; padding-top: 16px; display:flex; justify-content:space-between; align-items:center;">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Close</button>
          <div style="display: flex; gap: 8px;">
            <button class="admin-btn admin-btn-danger" type="button" data-modal-transfer-action="reject" style="padding: 8px 16px; font-size: 14.5px;"><i class="fa-solid fa-xmark"></i> Reject</button>
            <button class="admin-btn admin-btn-primary" type="button" data-modal-transfer-action="approve" style="padding: 8px 16px; font-size: 14.5px;"><i class="fa-solid fa-check"></i> Approve</button>
          </div>
        </div>
      </div>
    </div>
  `;

  openInteractiveModal('Transfer Request Reason & Details', content, () => {
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
    document.querySelector('[data-modal-transfer-action="approve"]')?.addEventListener('click', () => {
      closeModal();
      const allApproveBtns = Array.from(document.querySelectorAll('[data-admin-action="approve-transfer"]'));
      const targetBtn = allApproveBtns.find(b => {
        const tr = b.closest('tr');
        return tr && tr.textContent.includes(studentName);
      }) || allApproveBtns[0];
      targetBtn?.click();
    });
    document.querySelector('[data-modal-transfer-action="reject"]')?.addEventListener('click', () => {
      closeModal();
      const allRejectBtns = Array.from(document.querySelectorAll('[data-admin-action="reject-transfer"]'));
      const targetBtn = allRejectBtns.find(b => {
        const tr = b.closest('tr');
        return tr && tr.textContent.includes(studentName);
      }) || allRejectBtns[0];
      targetBtn?.click();
    });
  });
};

export function initAdminTableActions() {
  
}
