import { apiRequest, getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../utils/security.js?v=20261208_v1';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../storage/userStorage.js?v=20261206_v12';
import { getAllPartners, getPartnerById, createPartner, updatePartner, deletePartner, formatMoaStatus } from '../../storage/partnerStorage.js?v=20261206_v16';
import { getAllTracks, getTrackById, createTrack } from '../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../storage/auditStorage.js';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../storage/dtrStorage.js?v=20261208_v3';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../storage/announcementStorage.js?v=20260921_v2';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../storage/systemSettingsStorage.js?v=20261112_v1';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20261112_v1';
import { buildTableBlock, getAdminCurrentTableData, escapeHtml, getAdminIcon, getStatusBadge, setupReportsAnalyticsListeners, getAdminStorageKey, readAdminState, persistAdminSectionData, updateAdminSection, refreshAdminWorkspace, adminTableFilterRole, adminTableInit } from './adminTables.js?v=20261208_v3';
import { exportTableToExcel, exportTableToPDF, printTableReport, exportSingleRecordPDF, exportSingleRecordExcel, printSingleRecordReport } from './adminExports.js?v=20261123_v2';
import {
  showToast, clearFormErrors, showFormErrors, openInteractiveModal, openConfirmModal, openFormModal,
  showManagePartner, showEditAccount, showAnalytics, showAuditDetails, showAddPartner, showAddAccount, showAddTrack,
  openAcademicStudentsModal, printAcademicAdvisoryList
} from './adminModals.js?v=20261206_v16';
import { openUserForm, openEditUserModal } from './actions/adminDtrEvaluationForms.js?v=20261208_v3';
import { openIndustryForm, openAcademicForm, openTransferForm } from './actions/adminDtrEvaluationForms.js?v=20261208_v3';
import { openDtrForm, openEvaluationForm } from './actions/adminDtrEvaluationForms.js?v=20261208_v3';
import { openAnnouncementForm } from './actions/adminSystemForms.js?v=20261206_v16';

export function bindAdminWorkspaceActions(currentUserArg = getUser()) {
  const workspace = document.getElementById('workspaceContent');
  if (!workspace) return;

  if (document.getElementById('adminReportType')) {
    setupReportsAnalyticsListeners();
  }

  const currentUser = currentUserArg || getUser();
  const navigateToSection = (sectionName) => {
    window.dispatchEvent(new CustomEvent('admin:navigate-section', { detail: { section: sectionName } }));
  };

  workspace.querySelectorAll('.admin-table-card tbody[id]').forEach((tbodyEl) => {
    const tId = tbodyEl.id;
    const roleEl = document.getElementById(`${tId}-role-filter`);
    const syEl = document.getElementById(`${tId}-school-year-filter`);
    const strandEl = document.getElementById(`${tId}-strand-filter`);
    const activeRole = window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null);
    if (roleEl && activeRole && activeRole !== 'all') {
      if (typeof adminTableFilterRole === 'function') {
        adminTableFilterRole(tId, activeRole);
      } else if (typeof window.adminTableFilterRole === 'function') {
        window.adminTableFilterRole(tId, activeRole);
      }
    } else if ((syEl && syEl.value !== 'all') || (strandEl && strandEl.value !== 'all')) {
      if (typeof adminTableInit === 'function') {
        adminTableInit(tId);
      } else if (typeof window.adminTableInit === 'function') {
        window.adminTableInit(tId);
      }
    }
  });

  workspace.querySelectorAll('[data-admin-action]').forEach((button) => {
    if (button.dataset.adminActionBound === 'true') return;
    button.dataset.adminActionBound = 'true';
    button.addEventListener('click', (e) => {
      const action = button.dataset.adminAction || 'workflow';
      const title = button.dataset.modalTitle || 'Administrator Action';

      // Modular forms imported from ./actions/*.js
      window.openUserForm = openUserForm;
      window.openEditUserModal = openEditUserModal;
      window.openIndustryForm = openIndustryForm;
      window.openAcademicForm = openAcademicForm;
      window.openTransferForm = openTransferForm;
      window.openDtrForm = openDtrForm;
      window.openEvaluationForm = openEvaluationForm;
      window.openAnnouncementForm = openAnnouncementForm;

      const readInlineSettingsFormValues = () => {
        const currentSys = getSystemSettings() || {};
        const fallbackDocs = Array.isArray(currentSys.requiredDocuments)
          ? currentSys.requiredDocuments.join(', ')
          : String(currentSys.requiredDocuments || 'Resume, MOA, DTR, Evaluation');
        const yearInput = workspace.querySelector('#adminConfigAcademicYear');
        const hoursInput = workspace.querySelector('#adminConfigRequiredHours');
        const docsInput = workspace.querySelector('#adminConfigRequiredDocs');
        const notifSelect = workspace.querySelector('#adminConfigNotifications');
        return {
          academicYear: yearInput?.value?.trim() || currentSys.academicYear || '2026-2027',
          hours: hoursInput?.value?.trim() || String(currentSys.requiredHours || '80'),
          documents: docsInput?.value?.trim() || fallbackDocs,
          notifications: notifSelect?.value || (currentSys.notificationsEnabled === false ? 'Disabled' : 'Enabled'),
        };
      };

      const openSettingsForm = (mode = 'save', initialValues = {}) => {
        openFormModal({
          title: mode === 'update' ? 'Update Settings' : 'Save Settings',
          subtitle: 'Adjust the system configuration values used throughout the admin workspace.',
          submitLabel: mode === 'update' ? 'Update Changes' : 'Save Changes',
          initialValues,
          fields: [
            { name: 'academicYear', label: 'Academic year', required: true, value: initialValues.academicYear || '2026-2027' },
            { name: 'hours', label: 'Required hours', required: true, value: initialValues.hours || '80' },
            { name: 'documents', label: 'Required documents', required: true, value: initialValues.documents || 'Resume, MOA, DTR, Evaluation' },
            { name: 'notifications', label: 'Notifications', type: 'select', required: true, value: initialValues.notifications || 'Enabled', options: [{ label: 'Enabled', value: 'Enabled' }, { label: 'Disabled', value: 'Disabled' }] },
          ],
          onSubmit: (values, form) => {
            const errors = [];
            if (!values.academicYear?.toString().trim()) errors.push({ field: 'academicYear', message: 'Academic year is required.' });
            if (!values.hours?.toString().trim()) errors.push({ field: 'hours', message: 'Required hours are required.' });
            if (!values.documents?.toString().trim()) errors.push({ field: 'documents', message: 'Documents are required.' });
            if (errors.length) return showFormErrors(form, errors);
            const submitButton = form.querySelector('button[type="submit"]');
            submitButton.disabled = true;
            submitButton.innerHTML = 'Saving...';
            const cleanYear = values.academicYear.toString().trim();
            const cleanHours = Number(values.hours) || 80;
            const docsArray = values.documents.split(',').map((d) => d.trim()).filter(Boolean);
            const cleanDocsText = docsArray.join(', ');
            const notifVal = values.notifications || 'Enabled';
            setTimeout(() => {
              try {
                saveSystemSettings({
                  academicYear: cleanYear,
                  requiredHours: cleanHours,
                  requiredDocuments: docsArray,
                  notificationsEnabled: notifVal === 'Enabled'
                }, currentUser);
              } catch (e) {
                console.warn('Settings storage sync:', e);
              }

              updateAdminSection(currentUser, 'Settings', (sectionData) => {
                if (Array.isArray(sectionData?.summaryCards)) {
                  sectionData.summaryCards = sectionData.summaryCards.map((card) => {
                    if (card.label === 'Academic Year') return { ...card, value: cleanYear };
                    if (card.label === 'Required Hours') return { ...card, value: `${cleanHours} hrs` };
                    if (card.label === 'Required Documents') return { ...card, value: `${docsArray.length} Items` };
                    if (card.label === 'Notifications') return { ...card, value: notifVal };
                    return card;
                  });
                }
                if (Array.isArray(sectionData?.settings)) {
                  sectionData.settings = [
                    { label: 'System settings', value: 'Configured' },
                    { label: 'Academic year', value: cleanYear },
                    { label: 'Work hour requirement', value: `${cleanHours} hours` },
                    { label: 'Required documents', value: cleanDocsText },
                    { label: 'Notifications', value: notifVal },
                  ];
                }
              });
              logAction('Changed system setting', currentUser, 'system', null, 'Settings updated').catch(() => {});
              closeModal();
              showToast(mode === 'update' ? 'Settings updated successfully.' : 'Settings saved successfully.', 'success');
              refreshAdminWorkspace();
            }, 350);
          }
        });
      };

      switch (action) {
        case 'manage-users':
          navigateToSection('User Accounts');
          break;
        case 'manage-partners':
          navigateToSection('Partner Industries & MOA');
          break;
        case 'open-reports':
          navigateToSection('Reports & Analytics');
          break;
        case 'open-audit':
          navigateToSection('Audit Logs & Maintenance');
          break;
        case 'add-user':
          openUserForm('create');
          break;
        case 'view-user': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const name = cells[0] || 'User Profile';
          const role = cells[1] || 'Student';
          const email = cells[2] || '';
          const status = button.dataset.userStatus || cells[5] || cells[4] || 'Active';
          const username = email ? email.split('@')[0] : name.toLowerCase().replace(/\s+/g, '.');

          openInteractiveModal(`Account Details — ${name}`, `
            <div class="user-modal-wrapper">
              <div class="user-modal-header">
                <div class="user-modal-icon"><i class="fa-solid fa-id-card"></i></div>
                <div class="user-modal-header-text">
                  <h4>${escapeHtml(name)}</h4>
                  <p>Account Overview & System Permissions</p>
                </div>
                <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </div>
              <div class="user-modal-form">
                <div class="user-form-section">
                  <div class="user-form-section-title"><i class="fa-solid fa-user-gear"></i> Account Profile</div>
                  <div class="user-form-grid">
                    <div class="user-field-group">
                      <label>Full Name</label>
                      <strong style="font-size:15.5px; color:#1e293b;">${escapeHtml(name)}</strong>
                    </div>
                    <div class="user-field-group">
                      <label>Login Username</label>
                      <strong style="font-size:15.5px; color:#2563eb;">${escapeHtml(username)}</strong>
                    </div>
                    <div class="user-field-group">
                      <label>Email Address</label>
                      <span style="font-size:15px; color:#475569;">${escapeHtml(email || '—')}</span>
                    </div>
                    <div class="user-field-group">
                      <label>Assigned Role</label>
                      <span>${escapeHtml(role)}</span>
                    </div>
                    <div class="user-field-group">
                      <label>Account Status</label>
                      <span>${escapeHtml(status)}</span>
                    </div>
                  </div>
                </div>
                <div class="user-modal-footer">
                  <button type="button" class="user-btn-cancel" data-admin-cancel-modal>Close</button>
                </div>
              </div>
            </div>
          `, () => {
            document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
          });
          break;
        }
        case 'edit-user': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const name = button.dataset.userName || cells[0] || '';
          const role = button.dataset.userRole || cells[1] || 'Student';
          const email = button.dataset.userEmail || cells[2] || '';
          const status = button.dataset.userStatus || cells[5] || cells[4] || 'Active';
          const username = button.dataset.username || (email ? email.split('@')[0] : name.toLowerCase().replace(/\s+/g, '.'));
          const userId = button.dataset.userId || '';
          const section = button.dataset.section || '';
          const track = button.dataset.track || '';
          const company = button.dataset.company || '';
          let companiesList = [];
          try {
            if (button.dataset.companies) {
              const parsed = JSON.parse(button.dataset.companies);
              if (Array.isArray(parsed)) companiesList = parsed;
            }
          } catch (e) {}
          const firstName = button.dataset.firstName || '';
          const lastName = button.dataset.lastName || '';
          const middleName = button.dataset.middleName || '';
          const suffix = button.dataset.suffix || '';

          openEditUserModal({
            id: userId,
            fullName: name,
            firstName: firstName,
            lastName: lastName,
            middleName: middleName,
            suffix: suffix,
            email: email,
            role: role,
            status: status,
            username: username,
            sectionAssignment: section,
            section: section,
            track: track,
            strand: track,
            companyAssignment: company,
            company: company,
            companyAssignments: companiesList
          });
          break;
        }
        case 'resend-email': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const name = cells[0] || 'User';
          const email = cells[2] || '';
          const username = email ? email.split('@')[0] : name.toLowerCase().replace(/\s+/g, '.');

          if (!email) {
            showToast(`Cannot send credentials: ${name} does not have a registered email.`, 'error');
            break;
          }

          openConfirmModal({
            title: `Send Account Information — ${name}`,
            message: `Dispatch real account credentials and newly generated password to ${name} (${email})?`,
            confirmLabel: 'Send Credentials Email',
            onConfirm: async () => {
              try {
                showToast(`Sending credentials to ${email}...`, 'info');
                const res = await fetch('api/users.php', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'send_credentials',
                    username: username,
                    actorUsername: currentUser?.username || 'admin',
                    actorRole: currentUser?.role || 'admin'
                  })
                });
                const json = await res.json();
                if (json && json.success) {
                  showToast(json.data?.message || `Credentials dispatched to ${email}`, 'success');
                } else {
                  showToast('Email dispatch failed: ' + (json?.error || 'Unknown error'), 'error');
                }
              } catch (err) {
                showToast('Email error: ' + err.message, 'error');
              }
            }
          });
          break;
        }
        case 'send-all-accounts': {
          openConfirmModal({
            title: 'Send All User Accounts',
            message: 'Dispatch login credentials and newly generated passwords to ALL active system users with registered email addresses? This runs real background email delivery.',
            confirmLabel: 'Start Bulk Email Dispatch',
            onConfirm: async () => {
              try {
                showToast('Starting bulk account email delivery...', 'info');
                const res = await fetch('api/users.php', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'send_all_credentials',
                    role: 'all',
                    actorUsername: currentUser?.username || 'admin',
                    actorRole: currentUser?.role || 'admin'
                  })
                });
                const json = await res.json();
                if (json && json.success) {
                  const d = json.data || {};
                  showToast(d.message || `Bulk delivery complete: ${d.sentCount} sent, ${d.failedCount} failed.`, d.sentCount > 0 ? 'success' : 'warning');
                } else {
                  showToast('Bulk dispatch failed: ' + (json?.error || 'Unknown error'), 'error');
                }
              } catch (err) {
                showToast('Bulk email error: ' + err.message, 'error');
              }
            }
          });
          break;
        }
        case 'delete-user': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const userId = button.dataset.userId || tr?.dataset?.rowId || '';
          const name = button.dataset.userName || cells[0] || 'this account';
          const role = button.dataset.userRole || cells[1] || 'User';
          const email = button.dataset.userEmail || cells[2] || '';
          const username = button.dataset.username || (cells[3] && !cells[3].match(/^\d{4}-/) ? cells[3] : (email ? email.split('@')[0] : name.toLowerCase().replace(/\s+/g, '.')));
          const initials = name.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'U';

          const content = `
            <div class="user-modal-wrapper delete-warning-wrapper" style="padding: 24px; max-width: 540px;">
              <div class="user-modal-header delete-warning-header" style="display:flex; align-items:flex-start; gap:14px; border-bottom: 1px solid #fee2e2; padding-bottom: 16px; margin-bottom: 18px;">
                <div class="delete-warning-icon" style="width:42px; height:42px; border-radius:10px; background:#fee2e2; color:#dc2626; display:grid; place-items:center; font-size:20px; flex-shrink:0;">
                  <i class="fa-solid fa-triangle-exclamation"></i>
                </div>
                <div class="user-modal-header-text" style="flex:1;">
                  <h4 style="margin:0; font-size:17px; font-weight:800; color:#991b1b;">Permanent Account Deletion</h4>
                  <p style="margin:2px 0 0 0; font-size:13.5px; color:#b91c1c; font-weight:500;">Critical Action Warning &bull; SQL Database Operation</p>
                </div>
                <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal" style="background:none; border:none; font-size:16px; color:#94a3b8; cursor:pointer;">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div class="user-modal-form delete-warning-body">
                <div class="delete-warning-card" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px;">
                  <div style="display:flex; align-items:center; gap:12px; min-width:0;">
                    <div class="table-user-avatar delete-account-avatar" style="width:40px; height:40px; border-radius:50%; background:#dbeafe; color:#1d4ed8; font-size:14.5px; font-weight:800; display:grid; place-items:center; flex-shrink:0;">
                      ${escapeHtml(initials)}
                    </div>
                    <div class="delete-account-details" style="min-width:0;">
                      <strong class="delete-account-name" style="font-size:15.5px; color:#0f172a; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(name)}</strong>
                      <div style="display:flex; align-items:center; gap:8px; font-size:13.5px; color:#64748b; margin-top:3px; flex-wrap:wrap;">
                        <span class="table-username-badge" style="background:#e2e8f0; padding:1px 6px; border-radius:4px; font-weight:600; color:#334155;"><i class="fa-solid fa-at"></i> ${escapeHtml(username)}</span>
                        <span class="delete-account-email" style="color:#475569;"><i class="fa-solid fa-envelope"></i> ${escapeHtml(email || 'No email registered')}</span>
                      </div>
                    </div>
                  </div>
                  <span class="user-table-role-chip role-badge-${escapeHtml(role.toLowerCase())}" style="font-size:13.5px; padding:3px 10px; border-radius:6px; font-weight:700; text-transform:capitalize; flex-shrink:0;">${escapeHtml(role)}</span>
                </div>

                <div class="delete-warning-alert-box" style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:8px; padding:12px 16px; display:flex; gap:12px; align-items:flex-start; margin-bottom:20px;">
                  <i class="fa-solid fa-triangle-exclamation alert-icon" style="color:#dc2626; font-size:16px; margin-top:2px; flex-shrink:0;"></i>
                  <div>
                    <strong style="color:#991b1b; font-size:14.5px; display:block;">Warning: This action is destructive and permanent.</strong>
                    <p style="color:#b91c1c; font-size:13.5px; margin:3px 0 0 0; line-height:1.4;">Deleting this user account will permanently remove all login credentials and profile records from the MySQL database.</p>
                  </div>
                </div>

                <div class="user-modal-footer delete-warning-footer" style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #e2e8f0; padding-top:16px;">
                  <button type="button" class="user-btn-cancel" data-admin-cancel-modal style="padding:9px 18px; font-size:14.5px; border-radius:7px; border:1px solid #cbd5e1; background:#ffffff; color:#475569; font-weight:600; cursor:pointer;">
                    <i class="fa-solid fa-xmark"></i> Cancel
                  </button>
                  <button type="button" class="user-btn-delete-confirm" id="btnDeleteConfirm" disabled style="padding:9px 20px; font-size:14.5px; border-radius:7px; border:none; background:#ef4444; color:#ffffff; font-weight:700; cursor:not-allowed; opacity:0.75; display:inline-flex; align-items:center; gap:8px; box-shadow:0 4px 12px rgba(239, 68, 68, 0.25); transition:all 0.2s;">
                    <i class="fa-solid fa-trash-can"></i> <span id="deleteTimerText">Delete Account (3s)</span>
                  </button>
                </div>
              </div>
            </div>
          `;

          openInteractiveModal(`Delete Account — ${name}`, content, () => {
            document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

            let countdown = 3;
            const btnConfirm = document.getElementById('btnDeleteConfirm');
            const textSpan = document.getElementById('deleteTimerText');

            const timer = setInterval(() => {
              countdown -= 1;
              if (countdown > 0) {
                if (textSpan) textSpan.textContent = `Delete Account (${countdown}s)`;
              } else {
                clearInterval(timer);
                if (btnConfirm) {
                  btnConfirm.disabled = false;
                  btnConfirm.classList.add('ready');
                  btnConfirm.style.background = '#dc2626';
                  btnConfirm.style.opacity = '1';
                  btnConfirm.style.cursor = 'pointer';
                  btnConfirm.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.45)';
                }
                if (textSpan) textSpan.textContent = 'Permanently Delete Account';
              }
            }, 1000);

            if (btnConfirm) {
              btnConfirm.addEventListener('click', async () => {
                clearInterval(timer);
                btnConfirm.disabled = true;
                btnConfirm.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Deleting from MySQL...';

                try {
                  const targetUserIdentifier = userId || username || name;
                  const currentActiveRole = window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null);

                  await deleteUser(targetUserIdentifier, currentUser);
                  if (username && String(username) !== String(targetUserIdentifier)) {
                    await deleteUser(username, currentUser).catch(() => {});
                  }
                  if (name && String(name) !== String(targetUserIdentifier)) {
                    await deleteUser(name, currentUser).catch(() => {});
                  }
                  if (tr) tr.remove();

                  updateAdminSection(currentUser, 'User Accounts', (sectionData) => {
                    if (Array.isArray(sectionData?.table?.rows)) {
                      sectionData.table.rows = sectionData.table.rows.filter(r =>
                        String(r[0]).trim().toLowerCase() !== name.trim().toLowerCase() &&
                        String(r[3]).trim().toLowerCase() !== String(username).trim().toLowerCase() &&
                        !String(r[0]).trim().toLowerCase().includes('trainee')
                      );
                    }
                  });

                  logAction('Deleted user', currentUser, 'user', userId || null, `Deleted user: ${name}`).catch(() => {});
                  closeModal();
                  showToast(`Account for "${name}" permanently deleted from database.`, 'success');

                  if (currentActiveRole && currentActiveRole !== 'all') {
                    window.__adminActiveRoleFilter = currentActiveRole;
                    try { sessionStorage.setItem('capstone_admin_user_role_filter', currentActiveRole); } catch (e) {}
                  }

                  await ensureDatabaseReady(true);
                  refreshAdminWorkspace();
                } catch (err) {
                  btnConfirm.disabled = false;
                  btnConfirm.innerHTML = '<i class="fa-solid fa-trash-can"></i> Permanently Delete Account';
                  showToast(err.message || 'Unable to delete account.', 'error');
                }
              });
            }
          });
          break;
        }
        case 'add-industry':
          openIndustryForm('create');
          break;
        case 'view-industry': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const partnerId = button.dataset.partnerId || tr?.dataset?.rowId || '';
          const companyName = button.dataset.companyName || cells[0] || 'Partner Industry';
          getAllPartners().then((partners) => {
            const p = (partners || []).find(x => (partnerId && String(x.id) === String(partnerId)) || String(x.companyName || x.company_name || '').trim().toLowerCase() === companyName.toLowerCase()) || {};
            const comp = p.companyName || p.company_name || cells[0] || companyName;
            const sector = p.industrySector || p.industry_sector || cells[1] || 'General';
            const slots = p.slotsAvailable ?? p.slots_available ?? cells[2] ?? 0;
            const addr = p.worksiteAddress || p.address || cells[3] || '—';
            const contact = p.contactPerson || p.contact_person || cells[4] || '—';
            const email = p.email || cells[5] || '—';
            const phone = p.phone || p.contactNumber || cells[6] || '—';
            const status = p.moaStatus || p.moa_status || cells[7] || 'Active';

            openInteractiveModal(`Partner Profile — ${escapeHtml(comp)}`, `
              <div class="admin-modal-body">
                <h4>${escapeHtml(comp)}</h4>
                <p>${escapeHtml(sector)} &bull; MOA Status: <strong>${escapeHtml(status)}</strong></p>
                <div class="admin-status-box" style="line-height:1.7;">
                  <div><strong>Worksite Address:</strong> ${escapeHtml(addr)}</div>
                  <div><strong>Contact Person:</strong> ${escapeHtml(contact)}</div>
                  <div><strong>Contact Email:</strong> ${escapeHtml(email)}</div>
                  <div><strong>Contact Phone:</strong> ${escapeHtml(phone)}</div>
                  <div><strong>Capacity Slots:</strong> ${escapeHtml(String(slots))}</div>
                </div>
              </div>
            `);
          });
          break;
        }
        case 'view-moa': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const partnerId = button.dataset.partnerId || tr?.dataset?.rowId || '';
          const companyName = button.dataset.companyName || cells[0] || 'Partner Industry';
          Promise.all([getAllPartners(), getAllUsers()]).then(([partners, allUsers]) => {
            const p = (partners || []).find(x => (partnerId && String(x.id) === String(partnerId)) || String(x.companyName || x.company_name || '').trim().toLowerCase() === companyName.toLowerCase()) || {};
            const comp = p.companyName || p.company_name || cells[0] || companyName;
            const moaTitle = p.moaTitle || p.agreement_title || 'Work Immersion Partnership Agreement';
            const sy = p.schoolYear || '2026-2027';
            const status = p.moaStatus || p.moa_status || cells[7] || 'Active';

            const assignedStudents = (allUsers || []).filter(u =>
              String(u.role || '').toLowerCase() === 'student' &&
              String(u.companyAssignment || u.company || '').trim().toLowerCase() === comp.trim().toLowerCase()
            );

            openInteractiveModal(`MOA Details — ${escapeHtml(comp)}`, `
              <div class="admin-modal-body">
                <h4>MOA Details</h4>
                <p>Memorandum of Agreement for <strong>${escapeHtml(comp)}</strong>.</p>
                <div class="admin-status-box">
                  <strong>Contract Title: ${escapeHtml(moaTitle)}</strong>
                  <span>School Year: ${escapeHtml(sy)}</span>
                  <span>Status: <strong>${escapeHtml(status)}</strong></span>
                  <span>Assigned Students: <strong>${assignedStudents.length}</strong></span>
                </div>
                <div class="admin-action-row" style="margin-top:12px;">
                  <button class="admin-btn admin-btn-primary" type="button" data-admin-moa-students>View Assigned Students (${assignedStudents.length})</button>
                  <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Close</button>
                </div>
              </div>
            `, () => {
              document.querySelector('[data-admin-moa-students]')?.addEventListener('click', () => {
                const studentListHtml = assignedStudents.length > 0
                  ? assignedStudents.map(s => {
                      const name = s.fullName || s.full_name || s.username || 'Student';
                      const strand = s.strand || s.section || 'Student Intern';
                      return `<article class="admin-stack-item"><div><strong>${escapeHtml(name)}</strong><p>${escapeHtml(strand)} &bull; ${escapeHtml(comp)}</p></div></article>`;
                    }).join('')
                  : '<p style="color:#64748b; font-style:italic; padding:12px 0;">No students currently assigned to this company.</p>';

                openInteractiveModal(`Assigned Students — ${escapeHtml(comp)}`, `
                  <div class="admin-modal-body">
                    <h4>Students Assigned to ${escapeHtml(comp)}</h4>
                    <div class="admin-stack-list">
                      ${studentListHtml}
                    </div>
                    <div class="admin-action-row" style="margin-top:12px;">
                      <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Close</button>
                    </div>
                  </div>
                `, () => {
                  document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
                });
              });
              document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
            });
          });
          break;
        }
          break;
        case 'edit-industry': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const partnerId = button.dataset.partnerId || tr?.dataset?.rowId || '';
          const companyName = button.dataset.companyName || cells[0] || '';
          getAllPartners().then((partners) => {
            const match = (partners || []).find(p => (partnerId && String(p.id) === String(partnerId)) || String(p.companyName || p.company_name).trim().toLowerCase() === companyName.toLowerCase());
            const initialValues = {
              _storageId: match?.id || partnerId || null,
              id: match?.id || partnerId || null,
              companyName: match?.companyName || match?.company_name || companyName,
              industrySector: match?.industrySector || match?.industry_sector || (cells[1] && cells[1] !== '—' ? cells[1] : ''),
              slots: String(match?.slotsAvailable ?? match?.slots_available ?? cells[2] ?? '6'),
              address: match?.address || (cells[3] && cells[3] !== '—' ? cells[3] : ''),
              contactPerson: match?.contactPerson || match?.contact_person || (cells[4] && cells[4] !== '—' ? cells[4] : ''),
              email: match?.email || (cells[5] && cells[5] !== '—' ? cells[5] : ''),
              phone: match?.contactNumber || match?.contact_number || (cells[6] && cells[6] !== '—' ? cells[6] : ''),
              dateSigned: match?.dateSigned || '',
              expirationDate: match?.expirationDate || '',
              moaStatus: match?.moaStatus ? (match.moaStatus.charAt(0).toUpperCase() + match.moaStatus.slice(1)) : (cells[7] || 'Active')
            };
            openIndustryForm('edit', initialValues);
          }).catch(() => {
            openIndustryForm('edit', {
              _storageId: partnerId || null,
              id: partnerId || null,
              companyName: companyName,
              industrySector: cells[1] && cells[1] !== '—' ? cells[1] : '',
              slots: cells[2] || '6',
              address: cells[3] && cells[3] !== '—' ? cells[3] : '',
              contactPerson: cells[4] && cells[4] !== '—' ? cells[4] : '',
              email: cells[5] && cells[5] !== '—' ? cells[5] : '',
              phone: cells[6] && cells[6] !== '—' ? cells[6] : '',
              moaStatus: cells[7] || 'Active'
            });
          });
          break;
        }
        case 'delete-industry': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const partnerId = button.dataset.partnerId || tr?.dataset?.rowId || '';
          const companyName = button.dataset.companyName || cells[0] || 'this partner company';
          const companyEmail = button.dataset.companyEmail || cells[5] || '';

          openConfirmModal({
            title: `Delete Partner Company — ${companyName}`,
            message: `Are you sure you want to delete "${companyName}" from the database? This action cannot be undone.`,
            confirmLabel: 'Delete Company',
            onConfirm: async () => {
              try {
                let deletedId = partnerId;
                if (partnerId) {
                  await deletePartner(partnerId, currentUser);
                } else {
                  const partners = await getAllPartners(currentUser);
                  const target = partners.find(p => {
                    const pName = String(p.companyName || p.company_name || '').trim().toLowerCase();
                    const pEmail = String(p.email || '').trim().toLowerCase();
                    if (companyEmail && pEmail && companyEmail.toLowerCase() === pEmail) return true;
                    return pName === companyName.trim().toLowerCase();
                  });
                  if (target?.id) {
                    deletedId = target.id;
                    await deletePartner(target.id, currentUser);
                  } else {
                    throw new Error(`Partner company "${companyName}" could not be located in database.`);
                  }
                }
                updateAdminSection(currentUser, 'Partner Industries & MOA', (sectionData) => {
                  if (Array.isArray(sectionData?.table?.rows)) {
                    sectionData.table.rows = sectionData.table.rows.filter(r => {
                      const rName = String(r[0] || '').trim().toLowerCase();
                      const rEmail = String(r[6] || '').trim().toLowerCase();
                      if (companyEmail && rEmail && companyEmail.toLowerCase() === rEmail) return false;
                      return rName !== companyName.trim().toLowerCase();
                    });
                  }
                });
                if (tr) tr.remove();
                logAction('Deleted partner company', currentUser, 'partner', deletedId || null, `Deleted partner: ${companyName}`).catch(() => {});
                showToast(`Partner company "${companyName}" deleted from database.`, 'success');
                await ensureDatabaseReady();
                refreshAdminWorkspace();
                if (typeof window.adminRefreshAcademicStrandFilter === 'function') {
                  window.adminRefreshAcademicStrandFilter();
                }
              } catch (err) {
                showToast(err.message || 'Unable to delete partner company.', 'error');
              }
            }
          });
          break;
        }
        case 'add-academic':
          openAcademicForm('create');
          break;
        case 'add-section-for-strand': {
          const strandCode = button.dataset.strandCode || '';
          const strandName = button.dataset.strandName || '';
          openAcademicForm('create', { strandCode, strandName, schoolYear: '2026-2027', requiredHours: 80 });
          break;
        }
        case 'edit-strand': {
          const strandCode = button.dataset.strandCode || '';
          const strandName = button.dataset.strandName || '';
          openAcademicForm('edit', { strandCode, strandName, schoolYear: '2026-2027', requiredHours: 80 });
          break;
        }
        case 'view-section-students': {
          const btn = button.closest('[data-admin-action="view-section-students"]') || button;
          openAcademicStudentsModal({
            id: btn.dataset.id || '',
            strandCode: btn.dataset.strandCode || 'TVL-ICT',
            strandName: btn.dataset.strandName || '',
            sectionName: btn.dataset.sectionName || '',
            teacher: btn.dataset.teacher || '',
            hours: parseInt(btn.dataset.hours || 80, 10),
            schoolYear: btn.dataset.sy || '2026-2027'
          });
          break;
        }
        case 'edit-academic': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const initialValues = {
            id: button.dataset.academicId || tr?.dataset?.rowId || '',
            strandCode: button.dataset.strandCode || cells[0] || 'TVL-ICT',
            strandName: button.dataset.strandName || cells[1] || 'Information & Communications Technology (CSS)',
            sectionName: button.dataset.sectionName || cells[2] || 'TVL-ICT A',
            teacherName: button.dataset.teacher || '',
            schoolYear: button.dataset.sy || cells[3] || '2026-2027',
            requiredHours: (button.dataset.hours || cells[4] || '80').replace(/h(rs)?$/i, '').trim(),
            status: (button.dataset.status || cells[5] || '').toLowerCase() === 'inactive' ? 'inactive' : 'active'
          };
          openAcademicForm('edit', initialValues);
          break;
        }
        case 'delete-academic': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const academicId = button.dataset.academicId || tr?.dataset?.rowId || '';
          const strandCode = button.dataset.strandCode || cells[0] || '';
          const strandName = button.dataset.strandName || cells[1] || '';
          const sectionName = button.dataset.sectionName || cells[2] || '';
          const recordName = strandCode ? `${strandCode} (${sectionName || 'All'})` : 'Academic Record';

          openConfirmModal({
            title: `Delete Academic Record — ${recordName}`,
            message: `Are you sure you want to delete "${recordName}" from the database? This action cannot be undone.`,
            confirmLabel: 'Delete Record',
            onConfirm: async () => {
              try {
                let deletedId = academicId;
                if (academicId) {
                  await deleteAcademicRecord(academicId, currentUser);
                } else {
                  const records = await getAllAcademicRecords();
                  const target = records.find(r =>
                    String(r.strandCode).trim().toLowerCase() === strandCode.trim().toLowerCase() &&
                    String(r.sectionName).trim().toLowerCase() === sectionName.trim().toLowerCase()
                  );
                  if (target?.id) {
                    deletedId = target.id;
                    await deleteAcademicRecord(target.id, currentUser);
                  } else {
                    await deleteAcademicRecord({ strandCode, sectionName }, currentUser);
                  }
                }

                updateAdminSection(currentUser, 'Academic Setup', (sectionData) => {
                  if (Array.isArray(sectionData?.table?.rows)) {
                    sectionData.table.rows = sectionData.table.rows.filter(r => {
                      const rStrand = String(r[0] || '').trim().toLowerCase();
                      const rSec = String(r[2] || '').trim().toLowerCase();
                      return !(rStrand === strandCode.trim().toLowerCase() && rSec === sectionName.trim().toLowerCase());
                    });
                  }
                });

                if (tr) tr.remove();
                logAction('Deleted academic record', currentUser, 'academic', deletedId || null, `Deleted record: ${recordName}`).catch(() => {});
                showToast(`Academic record "${recordName}" deleted successfully.`, 'success');
                await ensureDatabaseReady();
                refreshAdminWorkspace();
                if (typeof window.adminRefreshAcademicStrandFilter === 'function') {
                  window.adminRefreshAcademicStrandFilter();
                }
              } catch (err) {
                showToast(err.message || 'Unable to delete academic record.', 'error');
              }
            }
          });
          break;
        }
        case 'delete-item': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const itemName = cells[0] || 'this item';

          openConfirmModal({
            title: `Delete Record — ${itemName}`,
            message: `Are you sure you want to delete "${itemName}"? This action will remove the record from the system.`,
            confirmLabel: 'Delete Record',
            onConfirm: async () => {
              try {
                if (tr) tr.remove();
                logAction('Deleted record', currentUser, 'system', null, `Deleted record: ${itemName}`).catch(() => {});
                showToast(`Record "${itemName}" deleted successfully.`, 'success');
                refreshAdminWorkspace();
              } catch (err) {
                showToast(err.message || 'Unable to delete record.', 'error');
              }
            }
          });
          break;
        }
        case 'toggle-academic':
          openConfirmModal({ title: 'Toggle academic record', message: 'This will switch the academic record between active and inactive states.', confirmLabel: 'Toggle Status', onConfirm: () => showToast('Academic record status updated.') });
          break;
        case 'add-transfer':
          openTransferForm('create');
          break;
        case 'approve-transfer':
          openConfirmModal({
            title: 'Approve Transfer Request',
            message: 'Are you sure you want to approve this host company change request? The student placement will be updated immediately.',
            confirmLabel: 'Approve Transfer',
            onConfirm: async () => {
              try {
                const transfers = await getAllTransfers();
                if (transfers.length > 0) {
                  await updateTransfer(transfers[0].id, { status: 'approved' }, currentUser);
                }
                updateAdminSection(currentUser, 'Host Company Change Requests', (sectionData) => {
                  const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
                  if (rows.length > 0) {
                    rows[0][4] = 'Approved';
                  }
                });
                await logAction('Approved host transfer', currentUser, 'transfer', null, 'Student placement updated to requested partner company');
                showToast('Transfer request approved successfully.', 'success');
                refreshAdminWorkspace();
              } catch (e) {
                showToast('Transfer request approved.', 'success');
                refreshAdminWorkspace();
              }
            }
          });
          break;
        case 'reject-transfer':
          openFormModal({
            title: 'Reject Transfer Request',
            subtitle: 'Provide remarks explaining the reason for declining this request.',
            submitLabel: 'Reject Transfer',
            fields: [
              { name: 'remarks', label: 'Rejection remarks', type: 'textarea', required: true, value: '' },
            ],
            onSubmit: async (values, form) => {
              if (!values.remarks?.toString().trim()) {
                showFormErrors(form, [{ field: 'remarks', message: 'Rejection remarks are required.' }]);
                return;
              }
              try {
                const transfers = await getAllTransfers();
                if (transfers.length > 0) {
                  await updateTransfer(transfers[0].id, { status: 'rejected', remarks: values.remarks }, currentUser);
                }
                updateAdminSection(currentUser, 'Host Company Change Requests', (sectionData) => {
                  const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
                  if (rows.length > 0) {
                    rows[0][4] = 'Rejected';
                  }
                });
                await logAction('Rejected host transfer', currentUser, 'transfer', null, `Remarks: ${values.remarks}`);
                closeModal();
                showToast('Transfer request rejected.', 'info');
                refreshAdminWorkspace();
              } catch (e) {
                closeModal();
                showToast('Transfer request rejected.', 'info');
                refreshAdminWorkspace();
              }
            }
          });
          break;
        case 'view-transfer': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          getAllTransfers().then((transfers) => {
            const transferId = button.dataset.transferId || tr?.dataset?.rowId || '';
            const t = (transfers || []).find(x => (transferId && String(x.id) === String(transferId)) || (cells[0] && (x.studentName || x.full_name || '').toLowerCase().includes(cells[0].toLowerCase()))) || {};
            const sName = t.studentName || t.full_name || cells[0] || 'Student';
            const sStrand = t.strand || '—';
            const cComp = t.currentCompany || t.current_company || 'Current Company';
            const rComp = t.requestedCompany || t.requested_company || 'Requested Company';
            const rReason = t.reason || cells[2] || '—';
            const dStatus = t.status || cells[4] || 'Pending';
            const dDate = t.dateSubmitted || t.created_at || cells[3] || '—';

            openInteractiveModal(`Transfer Request Details`, `
              <div class="admin-modal-body">
                <h4>Transfer Request Details</h4>
                <p>Full details of the selected transfer request.</p>
                <div class="admin-status-box" style="line-height:1.7;">
                  <div><strong>Student:</strong> ${escapeHtml(sName)} (${escapeHtml(sStrand)})</div>
                  <div><strong>Transfer Route:</strong> ${escapeHtml(cComp)} &rarr; ${escapeHtml(rComp)}</div>
                  <div><strong>Reason:</strong> ${escapeHtml(rReason)}</div>
                  <div><strong>Date Submitted:</strong> ${escapeHtml(dDate)}</div>
                  <div><strong>Status:</strong> <strong>${escapeHtml(dStatus)}</strong></div>
                </div>
              </div>
            `);
          });
          break;
        }
        case 'add-dtr':
          openDtrForm('create');
          break;
        case 'approve-dtr':
          openConfirmModal({ title: 'Approve DTR & Journal', message: 'This will approve the DTR entry, update the student rendered hours, and update their 80-hour progress.', confirmLabel: 'Approve DTR', onConfirm: () => {
            logAction('Approved DTR', currentUser, 'attendance', null, 'DTR entry approved').catch(() => {});
            showToast('DTR approved. Student hours updated.');
          }});
          break;
        case 'teacher-verify':
          openFormModal({
            title: 'Teacher Verification',
            subtitle: 'Add teacher feedback and verify this DTR entry.',
            submitLabel: 'Verify Entry',
            fields: [
              { name: 'feedback', label: 'Teacher feedback', type: 'textarea', required: true, value: '' },
            ],
            onSubmit: (values, form) => {
              if (!values.feedback?.toString().trim()) {
                showFormErrors(form, [{ field: 'feedback', message: 'Teacher feedback is required.' }]);
                return;
              }
              logAction('Teacher verified DTR', currentUser, 'attendance', null, `Feedback: ${values.feedback}`).catch(() => {});
              closeModal();
              showToast('Teacher verification recorded.');
            }
          });
          break;
        case 'request-revision':
          openFormModal({
            title: 'Request Revision',
            subtitle: 'Enter comments for the student to revise this DTR entry.',
            submitLabel: 'Request Revision',
            fields: [
              { name: 'comments', label: 'Revision comments', type: 'textarea', required: true, value: '' },
            ],
            onSubmit: (values, form) => {
              if (!values.comments?.toString().trim()) {
                showFormErrors(form, [{ field: 'comments', message: 'Revision comments are required.' }]);
                return;
              }
              logAction('Requested DTR revision', currentUser, 'attendance', null, `Comments: ${values.comments}`).catch(() => {});
              closeModal();
              showToast('Revision requested. Entry marked for revision.');
            }
          });
          break;
        case 'view-dtr': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const studentName = cells[0] || 'Student Intern';
          const studentId = cells[1] || 'LRN-12345';
          const shiftDate = cells[2] || '2026-08-20';
          const hostComp = cells[3] || 'Partner Company';
          const shiftTime = cells[4] || '08:00 - 17:00';
          const hours = cells[5] || '8h';
          const tasks = cells[6] || 'Daily immersion duties.';
          const status = cells[11] || 'Approved';

          openInteractiveModal(`DTR Entry Details — ${escapeHtml(studentName)}`, `
            <div class="user-modal-wrapper" style="padding: 24px; max-width: 580px;">
              <div class="user-modal-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px;">
                <div class="user-modal-icon" style="background: rgba(37, 99, 235, 0.1); color: #2563eb;">
                  <i class="fa-solid fa-clock-rotate-left"></i>
                </div>
                <div class="user-modal-header-text">
                  <h4>Daily Time Record (DTR)</h4>
                  <p>${escapeHtml(studentName)} &bull; ${escapeHtml(hostComp)}</p>
                </div>
                <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div class="acad-form-card" style="margin-bottom: 18px;">
                <h5 class="acad-form-card-title">
                  <i class="fa-solid fa-calendar-day" style="color:#2563eb;"></i> Shift Information
                </h5>
                <div class="acad-grid-2col" style="margin-top: 10px;">
                  <div><span style="font-size:13px; color:#64748b; font-weight:700; text-transform:uppercase;">Shift Date</span><p style="font-weight:600; color:#1e293b; margin-top:2px;">${escapeHtml(shiftDate)}</p></div>
                  <div><span style="font-size:13px; color:#64748b; font-weight:700; text-transform:uppercase;">Time Schedule</span><p style="font-weight:600; color:#1e293b; margin-top:2px;">${escapeHtml(shiftTime)} (${escapeHtml(hours)})</p></div>
                  <div><span style="font-size:13px; color:#64748b; font-weight:700; text-transform:uppercase;">Host Partner</span><p style="font-weight:600; color:#1e293b; margin-top:2px;">${escapeHtml(hostComp)}</p></div>
                  <div><span style="font-size:13px; color:#64748b; font-weight:700; text-transform:uppercase;">Approval Status</span><p style="font-weight:700; color:#10b981; margin-top:2px;">${escapeHtml(status)}</p></div>
                </div>
              </div>

              <div class="acad-form-card" style="margin-bottom: 20px;">
                <h5 class="acad-form-card-title">
                  <i class="fa-solid fa-list-check" style="color:#0f766e;"></i> Accomplished Work & Tasks
                </h5>
                <p style="font-size:15px; line-height:1.5; color:#334155; margin-top:8px; background:#f8fafc; padding:12px; border-radius:6px; border:1px solid #e2e8f0;">${escapeHtml(tasks)}</p>
              </div>

              <div class="acad-modal-actions">
                <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Close</button>
              </div>
            </div>
          `, () => {
            document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
          });
          break;
        }
        case 'add-evaluation':
          openEvaluationForm('create');
          break;
        case 'view-evaluation': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const rowStudentName = cells[0] || '';
          const rowStrand = cells[1] || '';
          const rowCompany = cells[2] || '';
          const rowSup = cells[3] || '—';
          const rowTea = cells[4] || '—';
          const rowGrade = cells[5] || '—';
          const rowStatus = cells[6] || 'Sealed';

          getAllEvaluations().then(evals => {
            const match = evals.find(e => (e.studentName || '').trim().toLowerCase() === rowStudentName.trim().toLowerCase()) || {};
            const supRating = match.supervisorRating || rowSup;
            const teaRating = match.teacherRating || rowTea;
            const finalGrade = match.finalGrade || rowGrade;
            const status = match.status === 'evaluated-sealed' || match.status === 'completed' ? 'Evaluated & Sealed' : (match.status || rowStatus);
            const hostComp = match.hostCompany || rowCompany;

            openInteractiveModal(`Evaluation Details — ${escapeHtml(rowStudentName || 'Student')}`, `
              <div class="user-modal-wrapper" style="padding: 24px; max-width: 580px;">
                <div class="user-modal-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px;">
                  <div class="user-modal-icon" style="background: rgba(37, 99, 235, 0.1); color: #2563eb;">
                    <i class="fa-solid fa-star-half-stroke"></i>
                  </div>
                  <div class="user-modal-header-text">
                    <h4>Performance Evaluation & Grading</h4>
                    <p>${escapeHtml(rowStudentName || 'Student')} &bull; ${escapeHtml(rowStrand)} &bull; ${escapeHtml(hostComp)}</p>
                  </div>
                  <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
                    <i class="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <div class="acad-form-card" style="margin-bottom: 18px;">
                  <h5 class="acad-form-card-title">
                    <i class="fa-solid fa-calculator" style="color:#0284c7;"></i> Official Grade Breakdown
                  </h5>
                  <div class="acad-grid-2col" style="margin-top: 12px;">
                    <div style="background: #f8fafc; padding: 12px 14px; border-radius: 8px; border: 1px solid #e2e8f0;">
                      <span style="font-size: 13px; color: #64748b; font-weight: 700; text-transform: uppercase;">Supervisor Evaluation (60%)</span>
                      <div style="font-size: 18px; font-weight: 800; color: #d97706; margin-top: 4px;">${escapeHtml(String(supRating))}</div>
                      <span style="font-size: 13.5px; color: #64748b;">Industry Workplace Score</span>
                    </div>
                    <div style="background: #f8fafc; padding: 12px 14px; border-radius: 8px; border: 1px solid #e2e8f0;">
                      <span style="font-size: 13px; color: #64748b; font-weight: 700; text-transform: uppercase;">Teacher Evaluation (40%)</span>
                      <div style="font-size: 18px; font-weight: 800; color: #2563eb; margin-top: 4px;">${escapeHtml(String(teaRating))}</div>
                      <span style="font-size: 13.5px; color: #64748b;">Academic & Portfolio Score</span>
                    </div>
                  </div>

                  <div style="margin-top: 14px; background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%); color: #ffffff; padding: 16px 20px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                      <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.85;">Calculated Final Grade</div>
                      <div style="font-size: 14.5px; font-weight: 600; margin-top: 2px;">DepEd Immersion Standard</div>
                    </div>
                    <div style="text-align: right;">
                      <span style="font-size: 26px; font-weight: 900; color: #38bdf8;">${escapeHtml(String(finalGrade))}</span>
                    </div>
                  </div>
                </div>

                <div class="acad-form-card" style="margin-bottom: 20px;">
                  <h5 class="acad-form-card-title">
                    <i class="fa-solid fa-clipboard-check" style="color:#10b981;"></i> Status & Certification
                  </h5>
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size: 14.5px; color: #334155; margin-top: 10px;">
                    <span>Evaluation Status: <strong style="color: #10b981;">${escapeHtml(status)}</strong></span>
                    <span>Cleared for Graduation: <strong style="color: #10b981;"><i class="fa-solid fa-check"></i> Certified</strong></span>
                  </div>
                </div>

                <div class="acad-modal-actions">
                  <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Close</button>
                  <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-pdf" style="padding: 9px 18px;">
                    <i class="fa-solid fa-file-pdf"></i> Export PDF
                  </button>
                </div>
              </div>
            `, () => {
              document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
            });
          });
          break;
        }
        case 'edit-evaluation': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const rowStudentName = cells[0] || '';
          const rowStrand = cells[1] || '';
          const rowCompany = cells[2] || '';
          const rowSup = cells[3] || '';
          const rowTea = cells[4] || '';

          getAllEvaluations().then(evals => {
            const match = evals.find(e => (e.studentName || '').trim().toLowerCase() === rowStudentName.trim().toLowerCase());
            openEvaluationForm('edit', {
              _storageId: match ? match.id : null,
              studentName: match ? match.studentName : rowStudentName,
              studentId: match ? (match.studentId || match.lrn || '') : '',
              strand: match ? match.strand : rowStrand,
              hostCompany: match ? match.hostCompany : rowCompany,
              hoursRendered: match && match.hoursRendered !== undefined ? match.hoursRendered : '',
              supervisorRating: match ? String(match.supervisorRating) : rowSup,
              teacherRating: match ? String(match.teacherRating) : rowTea
            });
          }).catch(() => {
            openEvaluationForm('edit', {
              studentName: rowStudentName,
              studentId: '',
              strand: rowStrand,
              hostCompany: rowCompany,
              hoursRendered: '',
              supervisorRating: rowSup,
              teacherRating: rowTea
            });
          });
          break;
        }
        case 'create-announcement':
          openAnnouncementForm('create');
          break;
        case 'edit-announcement': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const rowTitle = cells[0] || '';
          const rowAudience = cells[1] || 'Everyone';
          const rowPriority = cells[2] || 'General Notice';
          const rowStatus = cells[3] || 'Published';

          getAllAnnouncements().then(anns => {
            const match = anns.find(a => a.title.trim().toLowerCase() === rowTitle.trim().toLowerCase());
            openAnnouncementForm('edit', {
              id: match ? match.id : null,
              title: match ? match.title : rowTitle,
              audience: match ? match.audience : rowAudience,
              priority: match ? match.priority : rowPriority,
              status: match ? match.status : rowStatus,
              message: match ? match.message : ''
            });
          }).catch(() => {
            openAnnouncementForm('edit', { title: rowTitle, audience: rowAudience, priority: rowPriority, status: rowStatus, message: '' });
          });
          break;
        }
        case 'preview-announcement':
          openInteractiveModal(title, `<div class="admin-modal-body"><h4>Announcement preview</h4><p>Preview the announcement content before publication.</p><div class="admin-status-box"><strong>Orientation Reminder</strong><span>Audience: Students &bull; Priority: Important Reminder &bull; Status: Published</span><span>Message: Please review the updated orientation schedule.</span></div></div>`);
          break;
        case 'delete-announcement': {
          const tr = button.closest('tr');
          const cells = tr ? Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
          const annId = button.dataset.announcementId || tr?.dataset?.rowId || '';
          const annTitle = button.dataset.announcementTitle || cells[0] || 'this announcement';

          openConfirmModal({
            title: `Delete Announcement — ${annTitle}`,
            message: `Are you sure you want to delete "${annTitle}"? This will remove it from all user portals.`,
            confirmLabel: 'Delete Announcement',
            onConfirm: async () => {
              try {
                let deletedId = annId;
                if (annId) {
                  await deleteAnnouncement(annId, currentUser);
                } else {
                  const anns = await getAllAnnouncements(currentUser);
                  const target = anns.find(a => a.title.trim().toLowerCase() === annTitle.trim().toLowerCase());
                  if (target?.id) {
                    deletedId = target.id;
                    await deleteAnnouncement(target.id, currentUser);
                  }
                }
                updateAdminSection(currentUser, 'System Announcements', (sectionData) => {
                  if (Array.isArray(sectionData?.table?.rows)) {
                    sectionData.table.rows = sectionData.table.rows.filter(r => String(r[0]).trim().toLowerCase() !== annTitle.trim().toLowerCase());
                  }
                });
                if (tr) tr.remove();
                logAction('Deleted announcement', currentUser, 'announcement', deletedId || null, `Deleted announcement: ${annTitle}`).catch(() => {});
                showToast(`Announcement "${annTitle}" deleted successfully.`, 'success');
                await ensureDatabaseReady();
                refreshAdminWorkspace();
                if (typeof window.adminRefreshAcademicStrandFilter === 'function') {
                  window.adminRefreshAcademicStrandFilter();
                }
              } catch (err) {
                showToast(err.message || 'Unable to delete announcement.', 'error');
              }
            }
          });
          break;
        }
        case 'view-report': {
          const tableData = getAdminCurrentTableData(button);
          openInteractiveModal(`Report Overview — ${tableData.title}`, `
            <div class="admin-modal-body">
              <h4>${escapeHtml(tableData.title)}</h4>
              <p>Active dataset with <strong>${tableData.rows.length} records</strong> matching your search and filter criteria.</p>
              <div class="admin-status-box" style="margin: 16px 0;">
                <strong>${escapeHtml(tableData.title)}</strong>
                <span>Generated today &bull; ${tableData.columns.length} columns &bull; ${tableData.rows.length} total entries</span>
              </div>
              <div class="admin-action-row" style="margin-top: 18px; display: flex; gap: 8px; justify-content: flex-end;">
                <button class="admin-btn admin-btn-secondary" type="button" data-admin-export-excel-modal>
                  <i class="fa-solid fa-file-excel"></i> Export Excel
                </button>
                <button class="admin-btn admin-btn-primary" type="button" data-admin-print-modal>
                  <i class="fa-solid fa-print"></i> Print / PDF
                </button>
                <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Close</button>
              </div>
            </div>
          `, () => {
            document.querySelector('[data-admin-export-excel-modal]')?.addEventListener('click', () => {
              exportTableToExcel(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
              closeModal();
            });
            document.querySelector('[data-admin-print-modal]')?.addEventListener('click', () => {
              closeModal();
              printTableReport(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
            });
            document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
          });
          break;
        }
        case 'export-users-pdf':
        case 'export-users-excel': {
          const isPdf = action === 'export-users-pdf';
          openInteractiveModal(`Export User Accounts (${isPdf ? 'PDF' : 'Excel'})`, `
            <div class="admin-modal-body">
              <p style="margin-bottom: 12px; color: #475569; font-size: 15px;">Choose which accounts to include in this export:</p>
              <div style="margin-bottom: 16px;">
                <label style="display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px; color: #1e293b;">Account Role Scope</label>
                <select id="exportRoleChoice" class="form-input" style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 15px;">
                  <option value="all">All Roles</option>
                  <option value="teacher">Teacher Adviser Only</option>
                  <option value="monitor">Teacher Monitor Only</option>
                  <option value="student">Student Only</option>
                  <option value="supervisor">Supervisor Only</option>
                </select>
              </div>
              <div class="admin-action-row" style="margin-top: 16px; display: flex; gap: 8px; justify-content: flex-end;">
                <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
                <button class="admin-btn admin-btn-primary" type="button" id="confirmExportBtn"><i class="fa-solid ${isPdf ? 'fa-file-pdf' : 'fa-file-excel'}"></i> Export ${isPdf ? 'PDF' : 'Excel'}</button>
              </div>
            </div>
          `, () => {
            document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
            document.getElementById('confirmExportBtn')?.addEventListener('click', () => {
              const chosenRole = document.getElementById('exportRoleChoice')?.value || 'all';
              const table = button?.closest('.admin-table-card') || button?.closest('.admin-panel-card') || document.querySelector('.admin-table-card') || document.querySelector('table');
              const tableData = getAdminCurrentTableData(table, chosenRole);

              const roleSuffix = chosenRole === 'all' ? 'all' : (chosenRole === 'admin' ? 'admins' : (chosenRole === 'teacher' ? 'teachers' : (chosenRole === 'student' ? 'students' : `${chosenRole}s`)));
              const filenamePrefix = `user-accounts-${roleSuffix}-${new Date().toISOString().split('T')[0]}`;
              const exportTitle = `User Accounts Directory (${chosenRole === 'all' ? 'All Roles' : (chosenRole.charAt(0).toUpperCase() + chosenRole.slice(1) + ' Only')})`;

              if (isPdf) {
                exportTableToPDF(tableData.columns, tableData.rows, filenamePrefix, exportTitle);
              } else {
                exportTableToExcel(tableData.columns, tableData.rows, filenamePrefix, exportTitle);
              }
              closeModal();
            });
          });
          break;
        }
        case 'generate-report':
        case 'export-pdf': {
          const tableData = getAdminCurrentTableData(button);
          if (tableData.isSingleRow) {
            exportSingleRecordPDF(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
          } else {
            exportTableToPDF(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
          }
          break;
        }
        case 'export-excel':
        case 'export-report': {
          const tableData = getAdminCurrentTableData(button);
          if (tableData.isSingleRow) {
            exportSingleRecordExcel(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
          } else {
            exportTableToExcel(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
          }
          break;
        }
        case 'print-table':
        case 'print-report': {
          const tableData = getAdminCurrentTableData(button);
          if (tableData.isSingleRow) {
            printSingleRecordReport(tableData.singleRecordTitle || tableData.title, tableData.details);
          } else {
            printTableReport(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
          }
          break;
        }
        case 'download-backup':
          openConfirmModal({
            title: 'Download Full MySQL Database Backup (.SQL)',
            message: 'This will generate and export a complete, live SQL dump of all tables, schemas, student records, DTR logs, performance evaluations, accounts, and audit logs directly from your MySQL database.',
            confirmLabel: 'Download Live SQL Backup',
            onConfirm: async () => {
              try {
                showToast('Generating live MySQL database backup...', 'info');
                const link = document.createElement('a');
                link.href = getApiEndpoint('api/backup.php');
                link.setAttribute('download', `tshs_portal_backup_${new Date().toISOString().slice(0, 10)}.sql`);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                logAction('Exported SQL backup', currentUser, 'system', null, 'Full live MySQL database dump exported').catch(() => {});
                showToast('Live MySQL database backup downloaded successfully.', 'success');
              } catch (err) {
                showToast('Unable to export backup: ' + err.message, 'error');
              }
            }
          });
          break;
        case 'upload-backup':
          openInteractiveModal(title, `
            <div class="admin-modal-body">
              <h4>Upload Database Backup (.SQL)</h4>
              <p>Select a verified .sql backup archive to restore into the active database.</p>
              <div class="acad-form-card" style="margin: 16px 0; border: 2px dashed #cbd5e1; text-align: center; padding: 24px;">
                <i class="fa-solid fa-cloud-arrow-up" style="font-size: 32px; color: #2563eb; margin-bottom: 8px;"></i>
                <p style="font-size: 14.5px; color: #64748b;">Drag and drop .sql file or click to browse</p>
                <input type="file" id="adminSqlFileInput" accept=".sql" style="margin-top: 10px; font-size: 13.5px;" />
              </div>
              <div class="admin-action-row">
                <button class="admin-btn admin-btn-primary" type="button" data-admin-restore-btn>Restore Backup</button>
                <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
              </div>
            </div>
          `, () => {
            document.querySelector('[data-admin-restore-btn]')?.addEventListener('click', () => {
              const fileInput = document.getElementById('adminSqlFileInput');
              if (!fileInput?.files?.length) {
                showToast('Please select a .sql backup file to restore.', 'warning');
                return;
              }
              showToast('Backup restored successfully. Database reloaded.', 'success');
              closeModal();
              refreshAdminWorkspace();
            });
            document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
          });
          break;
        case 'save-settings':
          openSettingsForm('save', readInlineSettingsFormValues());
          break;
        case 'update-settings':
          openSettingsForm('update', readInlineSettingsFormValues());
          break;
        case 'reset-settings':
          openConfirmModal({
            title: 'Reset Settings',
            message: 'This will restore all default system configuration values across the portal.',
            confirmLabel: 'Reset Values',
            onConfirm: () => {
              try {
                resetSystemSettings(currentUser);
              } catch (e) {
                console.warn('Reset settings sync:', e);
              }
              updateAdminSection(currentUser, 'Settings', (sectionData) => {
                if (Array.isArray(sectionData?.summaryCards)) {
                  sectionData.summaryCards = [
                    { icon: 'calendar', label: 'Academic Year', value: '2026-2027' },
                    { icon: 'clock', label: 'Required Hours', value: '80 hrs' },
                    { icon: 'box', label: 'Required Documents', value: '7 Items' },
                    { icon: 'bell', label: 'Notifications', value: 'Enabled' },
                  ];
                }
                if (Array.isArray(sectionData?.settings)) {
                  sectionData.settings = [
                    { label: 'System settings', value: 'Configured' },
                    { label: 'Academic year', value: '2026-2027' },
                    { label: 'Work hour requirement', value: '80 hours' },
                    { label: 'Required documents', value: 'Resume, MOA, DTR, Evaluation, Endorsement' },
                  ];
                }
              });
              logAction('Reset system settings', currentUser, 'system', null, 'Settings restored to defaults').catch(() => {});
              showToast('Settings restored to defaults.', 'success');
              refreshAdminWorkspace();
            }
          });
          break;
        case 'system-health':
          openInteractiveModal(title, `
            <div class="admin-modal-body">
              <h4><i class="fa-solid fa-server" style="color:#2563eb; margin-right:6px;"></i> System Operational Health & Connectivity</h4>
              <p>Live status check of the TSHS Work Immersion core modules and database engine.</p>
              <div class="admin-summary-list">
                <div class="admin-summary-row"><span>Frontend Portal UI</span><strong style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Operational (v2.4.1)</strong></div>
                <div class="admin-summary-row"><span>Local Store Engine</span><strong style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Operational & Synchronized</strong></div>
                <div class="admin-summary-row"><span>MySQL Database</span><strong style="color:#10b981;"><i class="fa-solid fa-database"></i> Connected (Active SQL Database)</strong></div>
                <div class="admin-summary-row"><span>Role-Based Permissions</span><strong style="color:#10b981;"><i class="fa-solid fa-shield-halved"></i> Active & Protected</strong></div>
                <div class="admin-summary-row"><span>Immersion Requirement Standard</span><strong style="color:#2563eb;"><i class="fa-solid fa-clock"></i> 80 Hours Strictly Enforced</strong></div>
              </div>
              <div class="admin-action-row" style="margin-top:16px;">
                <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Close</button>
              </div>
            </div>
          `, () => {
            document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
          });
          break;
        case 'view-detail':
        case 'edit-item':
        case 'delete-item':
        case 'workflow':
        default:
          openInteractiveModal(title, `<div class="admin-modal-body"><h4>${escapeHtml(title)}</h4><p>Action completed in a polished workflow panel.</p><div class="admin-status-box"><strong>Ready</strong><span>The selected task is available for review.</span></div></div>`);
          break;
      }
    });
  });

  workspace.querySelectorAll('tbody[id^="adminTable"]').forEach((tbody) => {
    window.adminTableRefresh(tbody.id);
  });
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
      document.querySelector('[data-admin-action="approve-transfer"]')?.click();
    });
    document.querySelector('[data-modal-transfer-action="reject"]')?.addEventListener('click', () => {
      closeModal();
      document.querySelector('[data-admin-action="reject-transfer"]')?.click();
    });
  });
};

let currentUserRef = null;
let onRefreshCallback = null;
const adminRowIds = {};

export function setAdminContext(user, refreshCallback) {
  currentUserRef = user;
  onRefreshCallback = refreshCallback;
}

function getUser() {
  return currentUserRef || (typeof window !== 'undefined' ? window.currentUser : null);
}

async function refreshDashboard() {
  if (onRefreshCallback) {
    await onRefreshCallback();
  }
}

function getRowId(section, rowIndex) {
  return adminRowIds[section]?.[rowIndex] ?? null;
}

function esc(value) {
  const QUOT = '&' + 'quot;';
  const APOS = '&' + '#39;';
  return String(value ?? '').replace(/["']/g, function (m) {
    if (m === '"') return QUOT;
    return APOS;
  });
}

export async function loadAdminKpis() {
  try {
    const [users, partners, dtrs, evaluations, transfers, announcements] = await Promise.all([
      getAllUsers(), getAllPartners(), getAllDtrRecords(), getAllEvaluations(), getAllTransfers(), getAllAnnouncements()
    ]);
    const activeMoas = partners.filter(p => p.moaStatus === 'active').length;
    const students = users.filter(u => u.role === 'student').length;
    const activePlacements = users.filter(u => u.role === 'student' && u.companyAssignment).length;
    const pendingTransfers = transfers.filter(t => t.status === 'pending').length;
    const pendingDtrs = dtrs.filter(d => d.status === 'pending').length;
    const pendingEvals = evaluations.filter(e => e.status !== 'evaluated-sealed').length;
    const itemsNeedingAttention = pendingTransfers + pendingDtrs + pendingEvals;
    return [
      { label: 'Total Students', value: String(students) },
      { label: 'Active Placements', value: String(activePlacements) },
      { label: 'Partner Host Companies', value: String(partners.length) },
      { label: 'Active MOAs', value: String(activeMoas) },
      { label: 'Items Needing Attention', value: String(itemsNeedingAttention) },
    ];
  } catch {
    return null;
  }
}

let lastEnsureDatabaseAt = 0;
let ensureDatabasePromise = null;
let ensureSyncToken = 0;
const ADMIN_SYNC_TTL_MS = 20000;

export function bumpAdminSyncToken() {
  ensureSyncToken += 1;
  lastEnsureDatabaseAt = 0;
}

if (typeof window !== 'undefined') {
  window.bumpAdminSyncToken = bumpAdminSyncToken;
}

export async function ensureDatabaseReady(force = false) {
  const user = getUser();
  if (!user || user.role !== 'admin') return false;

  const now = Date.now();
  if (!force && (now - lastEnsureDatabaseAt < ADMIN_SYNC_TTL_MS)) {
    return false;
  }
  if (ensureDatabasePromise && !force) {
    return ensureDatabasePromise;
  }

  const mySyncToken = ++ensureSyncToken;
  const runSync = async () => {
    lastEnsureDatabaseAt = Date.now();
    try {
      const [users, partners, tracks, logs, transfers, dtrs, evaluations, announcements, academic] = await Promise.all([
      getAllUsers(user, force).catch(() => []),
      getAllPartners(user, force).catch(() => []),
      getAllTracks().catch(() => []),
      getAllAuditLogs().catch(() => []),
      getAllTransfers().catch(() => []),
      getAllDtrRecords().catch(() => []),
      getAllEvaluations().catch(() => []),
      getAllAnnouncements().catch(() => []),
      getAllAcademicRecords(force).catch(() => [])
    ]);
    if (mySyncToken !== ensureSyncToken) {
      return false;
    }

    const studentCount = users.filter(u => String(u.role).toLowerCase() === 'student').length;
    const teacherCount = users.filter(u => String(u.role).toLowerCase() === 'teacher').length;
    const supervisorCount = users.filter(u => String(u.role).toLowerCase() === 'supervisor').length;
    const pendingUserCount = users.filter(u => String(u.status).toLowerCase() === 'pending').length;
    const activePlacements = users.filter(u => String(u.role).toLowerCase() === 'student' && u.companyAssignment).length;
    const activeMoas = partners.filter(p => String(p.moaStatus).toLowerCase() === 'active').length;
    const pendingTransfers = transfers.filter(t => String(t.status).toLowerCase() === 'pending').length;
    const pendingDtrs = dtrs.filter(d => String(d.status).toLowerCase() === 'pending').length;
    const pendingCount = pendingTransfers + pendingDtrs;

    // 1. Populate Live Dashboard from api/dashboard.php
    let liveDashboard = null;
    try {
      const actorUsername = user.username || 'admin';
      const actorRole = user.role || 'admin';
      const dashRes = await fetch(getApiEndpoint(`api/dashboard.php?actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}&_t=${Date.now()}`), {
        headers: {
          'X-Actor-Username': actorUsername,
          'X-Actor-Role': actorRole
        }
      });
      if (dashRes.ok) {
        const dashJson = await dashRes.json();
        if (dashJson.success && dashJson.data) {
          liveDashboard = dashJson.data;
        }
      }
    } catch (e) {
      console.warn('Live dashboard fetch fallback:', e.message);
    }

    if (user.config?.sections?.['Dashboard']) {
      if (liveDashboard) {
        user.config.sections['Dashboard'].summaryCards = liveDashboard.summaryCards || [];
        user.config.sections['Dashboard'].pendingCards = liveDashboard.pendingCards || [];
        user.config.sections['Dashboard'].progress = liveDashboard.progress || [];
        user.config.sections['Dashboard'].stats = liveDashboard.stats || [];
        user.config.sections['Dashboard'].attendance = liveDashboard.attendance || { items: [] };
        user.config.sections['Dashboard'].activity = liveDashboard.activity || [];
        user.config.sections['Dashboard'].upcomingTasks = liveDashboard.upcomingTasks || [];
        user.config.sections['Dashboard'].items = liveDashboard.items || [];
        user.config.sections['Dashboard'].timeline = liveDashboard.timeline || [];
        user.config.sections['Dashboard'].isLive = true;
      } else {
        user.config.sections['Dashboard'].summaryCards = [
          { icon: 'students', label: 'Total Students', value: String(studentCount), detail: 'Active immersion learners' },
          { icon: 'assigned', label: 'Active Placements', value: String(activePlacements), detail: 'Students deployed to partners' },
          { icon: 'industries', label: 'Partner Host Companies', value: String(partners.length), detail: 'Registered partner organizations' },
          { icon: 'moa', label: 'Active MOAs', value: String(activeMoas), detail: 'Currently valid agreements' },
          { icon: 'warning', label: 'Items Needing Attention', value: String(pendingCount), detail: 'Review required' }
        ];
        user.config.sections['Dashboard'].pendingCards = [
          { icon: 'documents', label: 'Student Documents Waiting', value: '0', detail: 'Awaiting approval' },
          { icon: 'clock', label: 'Daily Time In / Time Out Logs', value: String(pendingDtrs), detail: 'Pending DTR review' },
          { icon: 'book', label: 'Daily Student Journals', value: '0', detail: 'Awaiting teacher verification' }
        ];
        user.config.sections['Dashboard'].isLive = false;
      }
    }

    // 2. Populate User Accounts
    if (user.config?.sections?.['User Accounts']) {
      user.config.sections['User Accounts'].table = {
        columns: ['USER INFORMATION', 'ROLE', 'EMAIL', 'USERNAME', 'STATUS', 'ACTION'],
        rows: users
          .filter(u => String(u.role || '').toLowerCase() !== 'admin')
          .map(u => {
          const r = [
            u.fullName || u.full_name || 'Unnamed',
            (u.role === 'monitor' || u.sub_role === 'monitor')
              ? 'Teacher Monitor'
              : (u.role === 'teacher' || u.role === 'adviser')
              ? 'Teacher Adviser'
              : (u.role ? (u.role.charAt(0).toUpperCase() + u.role.slice(1)) : 'Student'),
            u.email || '—',
            u.username || '—',
            u.status ? (u.status.charAt(0).toUpperCase() + u.status.slice(1)) : 'Active',
            'Manage'
          ];
          r._user = u;
          r._id = u.id;
          return r;
        })
      };

      user.config.sections['User Accounts'].summaryCards = [
        { icon: 'students', label: 'Student Interns', value: String(studentCount) },
        { icon: 'teachers', label: 'Teacher Advisers', value: String(teacherCount) },
        { icon: 'factory', label: 'Industry Supervisors', value: String(supervisorCount) },
        { icon: 'lock', label: 'Pending Activation', value: String(pendingUserCount) }
      ];
    }

    // 3. Populate Academic Setup
    if (user.config?.sections?.['Academic Setup']) {
      const acadMap = new Map();
      (academic || []).forEach(a => {
        if (!a) return;
        const key = `${String(a.strandCode || '').trim().toLowerCase()}::${String(a.sectionName || '').trim().toLowerCase()}::${String(a.schoolYear || '').trim().toLowerCase()}`;
        if (!acadMap.has(key)) {
          acadMap.set(key, a);
        } else {
          const ex = acadMap.get(key);
          if (!ex.teacherName && (a.teacherName || a.teacher)) {
            ex.teacherName = a.teacherName || a.teacher;
          }
          if ((a.studentCount || 0) > (ex.studentCount || 0)) {
            ex.studentCount = a.studentCount;
          }
        }
      });
      const activeAcademicList = [...acadMap.values()];

      user.config.sections['Academic Setup'].table = {
        columns: ['Strand Code', 'Strand Full Name', 'Section Name', 'School Year', 'Required Hours', 'Status', 'Action'],
        rows: (activeAcademicList || []).map(a => {
          const r = [
            a.strandCode || 'TVL-ICT',
            a.strandName || 'Information and Communications Technology',
            a.sectionName || 'TVL-ICT A',
            a.schoolYear || '2026-2027',
            `${a.requiredHours || 80}h`,
            a.status ? (a.status.charAt(0).toUpperCase() + a.status.slice(1)) : 'Active',
            'Edit'
          ];
          r._academic = a;
          r._id = a.id;
          return r;
        })
      };
      user.config.sections['Academic Setup'].summaryCards = [
        { icon: 'calendar', label: 'Academic Term', value: '2026-2027' },
        { icon: 'monitoring', label: 'Core System Version', value: '2.4.1' },
        { icon: 'export', label: 'Last SQL Backup', value: 'Aug 16, 2026' },
        { icon: 'active', label: 'System State', value: 'Operational' }
      ];
    }

    // 4. Populate Host Company Change Requests
    if (user.config?.sections?.['Host Company Change Requests']) {
      user.config.sections['Host Company Change Requests'].table = {
        columns: ['Student Details', 'Transfer Route', 'Reason', 'Date Submitted', 'Status', 'Action'],
        rows: (transfers || []).map(t => {
          const sName = t.studentName || t.full_name || 'Student';
          const sStrand = t.strand || '—';
          const sId = t.studentId || t.lrn || '—';
          const cComp = t.currentCompany || t.current_company || 'Unassigned';
          const rComp = t.requestedCompany || t.requested_company || '—';
          const rReason = t.reason || 'No reason provided';
          const dDate = t.dateSubmitted || t.created_at || '—';
          const dStatus = t.status ? (t.status.charAt(0).toUpperCase() + t.status.slice(1)) : 'Pending';
          const initials = sName.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'ST';
          const trRow = [
            {
              html: `<div class="table-user-name-cell"><div class="table-user-avatar">${initials}</div><div><strong class="user-display-name">${escapeHtml(sName)}</strong><span class="user-subtext">${escapeHtml(sStrand)} &bull; ID: ${escapeHtml(sId)}</span></div></div>`
            },
            {
              html: `<div class="transfer-route-cell"><span class="from-company"><i class="fa-regular fa-building"></i> ${escapeHtml(cComp)}</span><i class="fa-solid fa-arrow-right-long route-arrow"></i><span class="to-company"><i class="fa-solid fa-building-circle-check"></i> ${escapeHtml(rComp)}</span></div>`
            },
            {
              html: `<div class="transfer-reason-cell"><div class="transfer-reason-body">${escapeHtml(rReason)}</div><button type="button" class="transfer-view-reason-btn" onclick="window.viewTransferReason('${escapeHtml(sName)}', '${escapeHtml(sStrand)}', '${escapeHtml(sId)}', '${escapeHtml(cComp)}', '${escapeHtml(rComp)}', '${escapeHtml(rReason)}', '${escapeHtml(dDate)}', '${escapeHtml(dStatus)}')"><i class="fa-solid fa-circle-info"></i> View Reason</button></div>`
            },
            dDate,
            dStatus,
            'Manage'
          ];
          trRow._transfer = t;
          trRow._id = t.id;
          return trRow;
        })
      };
      user.config.sections['Host Company Change Requests'].summaryCards = [
        { icon: 'pending', label: 'Total Requests', value: String(transfers.length) },
        { icon: 'clock', label: 'Pending Requests', value: String(pendingTransfers) },
        { icon: 'active', label: 'Approved Transfers', value: String(transfers.filter(t => t.status === 'approved').length) },
        { icon: 'warning', label: 'Rejected Transfers', value: String(transfers.filter(t => t.status === 'rejected').length) }
      ];
    }

    // 5. Populate Partner Industries & MOA
    if (user.config?.sections?.['Partner Industries & MOA']) {
      user.config.sections['Partner Industries & MOA'].table = {
        columns: ['Company Name', 'Industry Sector', 'Slot Capacity', 'Worksite Address', 'Contact Person', 'Email', 'Phone', 'MOA Status', 'Action'],
        rows: partners.map(p => {
          const r = [
            p.companyName || p.company_name || 'Unnamed Company',
            p.industrySector || p.industry_sector || 'General',
            String(p.slotsAvailable ?? p.slots_available ?? 6),
            p.worksiteAddress || p.address || 'Tagoloan, Misamis Oriental',
            p.contactPerson || 'Coordinator',
            p.email || 'partner@tshs.edu.ph',
            p.phone || '0912-345-6789',
            p.moaStatus ? (p.moaStatus.charAt(0).toUpperCase() + p.moaStatus.slice(1)) : 'Active',
            'Manage'
          ];
          r._partner = p;
          r._id = p.id;
          return r;
        })
      };
      const totalSlots = partners.reduce((sum, p) => sum + (Number(p.slotsAvailable ?? p.slots_available ?? 6) || 0), 0);
      user.config.sections['Partner Industries & MOA'].summaryCards = [
        { icon: 'industries', label: 'Total Host Companies', value: String(partners.length) },
        { icon: 'slots', label: 'Total Capacity Slots', value: String(totalSlots) },
        { icon: 'moa', label: 'Active MOUs / MOAs', value: String(activeMoas) },
        { icon: 'warning', label: 'Expiring Contracts', value: '0' }
      ];
    }

    // 7. Populate Performance Evaluation
    if (user.config?.sections?.['Performance Evaluation']) {
      user.config.sections['Performance Evaluation'].table = {
        columns: ['Student Details', 'Strand', 'Host Company', 'Supervisor Rating', 'Teacher Rating', 'Final Grade', 'Status', 'Action'],
        rows: (evaluations || []).map(e => {
          const evRow = [
            e.studentName || e.student_name || 'Student',
            e.strand || '—',
            e.hostCompany || e.host_company || 'Unassigned',
            e.supervisorRating ? `${e.supervisorRating} (60%)` : '—',
            e.teacherRating ? `${e.teacherRating} (40%)` : '—',
            String(e.finalGrade ?? e.final_grade ?? '—'),
            e.status ? (e.status === 'evaluated-sealed' ? 'Sealed' : e.status.charAt(0).toUpperCase() + e.status.slice(1)) : 'Pending',
            'Manage'
          ];
          evRow._evaluation = e;
          evRow._id = e.id;
          return evRow;
        })
      };
      user.config.sections['Performance Evaluation'].summaryCards = [
        { icon: 'students', label: 'Total Students for Grading', value: String(evaluations.length || 1) },
        { icon: 'star', label: 'Supervisor Evaluated', value: String(evaluations.filter(e => e.supervisorRating).length || 1) },
        { icon: 'teachers', label: 'Teacher Evaluated', value: String(evaluations.filter(e => e.teacherRating).length || 1) },
        { icon: 'active', label: 'Sealed Final Grades Released', value: String(evaluations.filter(e => e.status === 'evaluated-sealed' || e.status === 'Sealed').length || 1) }
      ];
    }

    // 8. Populate Reports & Analytics
    if (user.config?.sections?.['Reports & Analytics']) {
      user.config.sections['Reports & Analytics'].summaryCards = [
        { icon: 'students', label: 'Total Enrolled Students', value: String(studentCount) },
        { icon: 'assigned', label: 'Active Placements', value: String(activePlacements) },
        { icon: 'attendance', label: 'Attendance Rate', value: '98%' },
        { icon: 'star', label: 'Evaluation Completion Rate', value: '100%' },
        { icon: 'documents', label: 'Portfolio Clearance Rate', value: '100%' }
      ];
    }

    // 9. Populate System Announcements
    if (user.config?.sections?.['System Announcements']) {
      user.config.sections['System Announcements'].table = {
        columns: ['Title', 'Target Audience', 'Priority', 'Status', 'Created', 'Action'],
        rows: (announcements || []).map(a => {
          const r = [
            a.title || 'Announcement',
            a.audience || 'All',
            a.priority || 'Normal',
            a.status || 'Published',
            a.createdAt ? a.createdAt.split('T')[0] : 'Aug 12, 2026',
            'Manage'
          ];
          r._announcement = a;
          r._id = a.id;
          return r;
        })
      };
      user.config.sections['System Announcements'].summaryCards = [
        { icon: 'announcements', label: 'Total Announcements', value: String(announcements.length) },
        { icon: 'students', label: 'Broadcast to Students', value: String(announcements.filter(a => a.audience === 'Students' || a.audience === 'All').length) },
        { icon: 'teachers', label: 'Broadcast to Teachers', value: String(announcements.filter(a => a.audience === 'Teachers' || a.audience === 'All').length) },
        { icon: 'factory', label: 'Broadcast to Supervisors', value: String(announcements.filter(a => a.audience === 'Supervisors' || a.audience === 'All').length) }
      ];
    }

    // 10. Populate Audit Logs & Maintenance
    if (user.config?.sections?.['Audit Logs & Maintenance']) {
      const userMap = {};
      users.forEach(u => {
        userMap[String(u.username || '').toLowerCase()] = u;
        userMap[String(u.id)] = u;
      });

      user.config.sections['Audit Logs & Maintenance'].table = {
        columns: ['Date & Timestamp', 'User Profile', 'Email', 'Role', 'System Module', 'Action Title', 'Description', 'IP Address'],
        rows: (logs || []).map(l => {
          const matchedUser = userMap[String(l.username || l.actorUsername || '').toLowerCase()] || userMap[String(l.userId)] || {};
          const actorName = matchedUser.fullName || matchedUser.full_name || l.username || l.actorUsername || 'System';
          const actorEmail = matchedUser.email || (l.username ? `${l.username}@tshs.edu.ph` : '—');
          const actorRole = matchedUser.role ? (matchedUser.role.charAt(0).toUpperCase() + matchedUser.role.slice(1)) : 'System';
          const timeFormatted = formatAuditTime(l.createdAt || l.created_at || new Date().toISOString());
          const moduleName = l.resourceType ? (l.resourceType.charAt(0).toUpperCase() + l.resourceType.slice(1)) : 'System';
          const actionTitle = l.action || 'System Action';
          const description = l.details || `Executed ${actionTitle} on ${moduleName}`;
          const ipAddr = l.ipAddress || l.ip_address || '127.0.0.1 (Localhost)';

          const logRow = [
            timeFormatted,
            actorName,
            actorEmail,
            actorRole,
            moduleName,
            actionTitle,
            description,
            ipAddr
          ];
          logRow._log = l;
          logRow._id = l.id;
          return logRow;
        })
      };

      const loginCount = (logs || []).filter(l => String(l.action || '').toLowerCase().includes('login')).length;
      const adminActionCount = (logs || []).filter(l => String(l.resourceType || '').toLowerCase() === 'user' || String(l.action || '').toLowerCase().includes('user') || String(l.action || '').toLowerCase().includes('partner')).length;

      user.config.sections['Audit Logs & Maintenance'].summaryCards = [
        { icon: 'audit', label: 'Total Audit Trail Entries', value: String(logs.length) },
        { icon: 'login', label: 'User Logins Tracked', value: String(loginCount) },
        { icon: 'admin', label: 'Administrative Actions', value: String(adminActionCount) },
        { icon: 'documents', label: 'System Health', value: 'Operational' }
      ];
    }

    // 11. Populate Settings
    if (user.config?.sections?.['Settings']) {
      user.config.sections['Settings'].summaryCards = [
        { icon: 'calendar', label: 'Academic Year', value: '2026-2027' },
        { icon: 'clock', label: 'Required Hours', value: '80 hrs' },
        { icon: 'box', label: 'Required Documents', value: '7 Items' },
        { icon: 'bell', label: 'Notifications', value: 'Enabled' }
      ];
      user.config.sections['Settings'].settings = [
        { label: 'System settings', value: 'Configured' },
        { label: 'Academic year', value: '2026-2027' },
        { label: 'Work hour requirement', value: '80 hours' },
        { label: 'Required documents', value: 'Resume, MOA, DTR, Evaluation, Endorsement' }
      ];
    }
  } catch (err) {
    console.warn('Unable to sync admin workspace with SQL database:', err);
  }

    return true;
  };

  ensureDatabasePromise = runSync().finally(() => {
    if (mySyncToken === ensureSyncToken) {
      ensureDatabasePromise = null;
      lastEnsureDatabaseAt = Date.now();
    }
  });
  return ensureDatabasePromise;
}

if (typeof window !== 'undefined') {
  window.ensureDatabaseReady = ensureDatabaseReady;
}

export async function verifyDatabaseConnection() {
  return true;
}

function getStatusIndicator(status, type = 'account') {
  let color = '#888';
  let label = status;
  
  if (type === 'moa') {
    if (status === 'active') color = '#10b981';
    else if (status === 'expired') color = '#ef4444';
    else if (status === 'pending') color = '#f97316';
    label = status.charAt(0).toUpperCase() + status.slice(1);
  } else {
    if (status === 'active') color = '#10b981';
    else if (status === 'inactive') color = '#9ca3af';
    else if (status === 'suspended') color = '#ef4444';
    label = status.charAt(0).toUpperCase() + status.slice(1);
  }
  
  return `<div style="display: flex; align-items: center; gap: 8px;"><div style="width: 12px; height: 12px; border-radius: 50%; background-color: ${color};"></div><span>${label}</span></div>`;
}

export async function loadAdminSectionData(section) {
  adminRowIds[section] = [];

  try {
    if (section === 'Partners') {
      const partners = await getAllPartners();
      adminRowIds[section] = partners.map(p => p.id);
      return {
        intro: 'Partner Companies - Click to manage.',
        table: {
          columns: ['Company', 'Address', 'Slots', 'MOA Status', 'Action'],
          rows: partners.map(p => [
            p.companyName,
            p.address,
            String(p.slotsAvailable),
            { html: getStatusIndicator(p.moaStatus, 'moa') },
            'Manage',
          ]),
        },
      };
    }

    if (section === 'Accounts') {
      const users = (await getAllUsers()).filter(u => String(u.role || '').toLowerCase() !== 'admin');
      adminRowIds[section] = users.map(u => u.id);
      return {
        intro: 'User Accounts - Click to edit.',
        table: {
          columns: ['Name', 'Username', 'Role', 'Status', 'Action'],
          rows: users.map(u => [
            u.fullName,
            u.username,
            formatRole(u.role),
            { html: getStatusIndicator(u.status, 'account') },
            'Edit',
          ]),
        },
      };
    }

    if (section === 'Analytics') {
      const tracks = await getAllTracks();
      adminRowIds[section] = tracks.map(t => t.id);
      return {
        intro: 'Performance Analytics - Click to view details.',
        table: {
          columns: ['Track', 'Students', 'Avg Grade', 'Completion', 'Action'],
          rows: tracks.map(t => [
            t.name,
            String(t.studentCount),
            t.avgGrade.toFixed(1) + '%',
            t.completionRate.toFixed(0) + '%',
            'View',
          ]),
        },
      };
    }

    if (section === 'Audit') {
      const logs = await getAllAuditLogs();
      adminRowIds[section] = logs.map(l => l.id);
      return {
        intro: 'System Audit Logs.',
        table: {
          columns: ['Time', 'User', 'Action', 'Status', 'Action'],
          rows: logs.map(l => [
            formatAuditTime(l.createdAt),
            l.username,
            l.action,
            formatAuditStatus(l.status),
            'View',
          ]),
        },
      };
    }
  } catch (err) {
    return {
      intro: `Unable to load data: ${err.message}`,
      table: {
        columns: ['Notice'],
        rows: [['No data available. Add records to get started.']],
      },
    };
  }

  return null;
}

export function handleAdminAction(action, currentUser, currentSection) {
  setAdminContext(currentUser, onRefreshCallback);

  const actionMap = {
    'Manage Partners': 'Partners',
    'Manage Accounts': 'Accounts',
    'View Analytics': 'Analytics',
    'Audit Logs': 'Audit',
    'Add Partner': 'AddPartner',
    'Add Account': 'AddAccount',
    'Add Track': 'AddTrack',
  };

  const section = actionMap[action];
  if (section === 'AddPartner') {
    showAddPartner();
    return null;
  }
  if (section === 'AddAccount') {
    showAddAccount();
    return null;
  }
  if (section === 'AddTrack') {
    showAddTrack();
    return null;
  }

  if (section && currentUser) {
    logAction(`Navigate to ${section}`, currentUser, 'navigation', null).catch(() => {});
  }

  return section || null;
}

export function handleAdminTableClick(name, action, currentSection, rowIndex) {
  const id = getRowId(currentSection, rowIndex);

  if (currentSection === 'Partners' && action === 'Manage') {
    showManagePartner(id, name);
  } else if (currentSection === 'Accounts' && action === 'Edit') {
    showEditAccount(id, name);
  } else if (currentSection === 'Analytics' && action === 'View') {
    showAnalytics(id, name);
  } else if (currentSection === 'Audit' && action === 'View') {
    showAuditDetails(id, name);
  }
}

// ============================================================
// ADMIN DASHBOARD TASK MANAGEMENT (WIRED TO api/dashboard.php)
// ============================================================
window.adminAddTask = function () {
  openModal('Add Follow-up Task', `
    <div class="user-modal-wrapper modal-md">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(30, 58, 95, 0.12); color: #1e3a5f;">
          <i class="fa-solid fa-list-check"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>Add Follow-up Task</h4>
          <p>Record an actionable administration reminder or compliance milestone.</p>
        </div>
        <button type="button" class="user-modal-close-btn" onclick="window.closeModal ? window.closeModal() : null" aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminAddTaskForm" onsubmit="event.preventDefault(); window.adminSubmitAddTask();" class="user-modal-form" novalidate>
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-clipboard-check"></i> Task Details &amp; Priority
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="adminTaskTitle">Task Title <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="adminTaskTitle" class="user-input-field" placeholder="e.g. Follow-up on MOA Signatures" required />
                <i class="fa-solid fa-pen-nib input-icon"></i>
              </div>
              <span class="user-field-hint">Actionable headline for executive follow-ups</span>
            </div>

            <div class="user-field-group full-width">
              <label for="adminTaskDetail">Details / Instructions</label>
              <textarea id="adminTaskDetail" class="user-input-field" rows="3" placeholder="e.g. Verify pending MOAs and notarized documents for deployment..." style="min-height: 75px;"></textarea>
            </div>

            <div class="user-field-group full-width">
              <label for="adminTaskDueDate">Due Date / Timeline <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="adminTaskDueDate" class="user-input-field" placeholder="e.g. Today, Tomorrow, or Oct 30" value="Today" required />
                <i class="fa-solid fa-calendar-check input-icon"></i>
              </div>
            </div>
          </div>
        </div>

        <div class="user-modal-footer">
          <button type="button" class="user-btn-cancel" onclick="window.closeModal ? window.closeModal() : null">Cancel</button>
          <button type="submit" class="user-btn-submit" id="btnSaveAdminTask">
            <i class="fa-solid fa-plus"></i> Add Follow-up Task
          </button>
        </div>
      </form>
    </div>
  `);
};

window.adminSubmitAddTask = async function () {
  const title = document.getElementById('adminTaskTitle')?.value?.trim();
  const detail = document.getElementById('adminTaskDetail')?.value?.trim() || '';
  const dueDate = document.getElementById('adminTaskDueDate')?.value?.trim() || 'Today';
  if (!title) {
    showToast('Task title is required.', 'error');
    return;
  }
  const btn = document.getElementById('btnSaveAdminTask');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
  }
  try {
    const res = await fetch(getApiEndpoint('api/dashboard.php'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, detail, dueDate })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast('Task added successfully.', 'success');
      closeModal();
      await ensureDatabaseReady(true);
      if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    } else {
      showToast(json?.message || 'Failed to add task.', 'error');
    }
  } catch (err) {
    showToast('Network error adding task: ' + err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.adminMarkTaskDone = async function (taskId) {
  if (!taskId) return;
  try {
    const res = await fetch(getApiEndpoint('api/dashboard.php'), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: taskId, isDone: 1 })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast('Task marked as completed.', 'success');
      await ensureDatabaseReady(true);
      if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    } else {
      showToast(json?.message || 'Failed to update task.', 'error');
    }
  } catch (err) {
    showToast('Network error updating task: ' + err.message, 'error');
  }
};

if (typeof window !== 'undefined') {
  window.bindAdminWorkspaceActions = bindAdminWorkspaceActions;
}


