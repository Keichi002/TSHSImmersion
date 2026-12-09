import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, validateComplexPassword } from '../../../utils/security.js?v=20261209_v32';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../../storage/userStorage.js?v=20261209_v33';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus, computeAutoMoaStatus } from '../../../storage/partnerStorage.js?v=20261210_v51';
import { getAllTracks, getTrackById, createTrack } from '../../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../../storage/auditStorage.js';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../../storage/academicStorage.js?v=20261208_v4';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../../storage/systemSettingsStorage.js?v=20261210_v52';
import { renderThemeSettingsCard } from '../../../utils/theme.js';
import { faIcon, resolveIconKey, avatarDataUri } from '../../../utils/icons.js';
import { escapeHtml } from '../adminTables.js?v=20261210_v52';
import {
  showToast,
  clearFormErrors,
  showFormErrors,
  openInteractiveModal,
  openConfirmModal,
  openFormModal
} from './adminBaseModals.js?v=20261210_v52';

const esc = escapeHtml;

function getUser() { return window.currentUser || null; }
function refreshDashboard() { if (typeof window.refreshAdminDashboard === 'function') window.refreshAdminDashboard(); }


async function showManagePartner(id, name) {
  const user = getUser();
  let partner = null;

  try {
    partner = id ? await getPartnerById(id, user) : null;
  } catch (err) {
    showToast('Failed to load partner: ' + err.message, 'error');
    return;
  }

  if (!partner) {
    showToast('Partner not found.', 'error');
    return;
  }

  openModal('Manage Partner - ' + partner.companyName, `
    <form id="partnerForm" class="space-y-4">
      <div class="form-group">
        <label class="text-xs font-medium">Company Name</label>
        <input name="companyName" type="text" class="w-full mt-1 p-2 border rounded" value="${esc(partner.companyName)}" required />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Address</label>
        <input name="address" type="text" class="w-full mt-1 p-2 border rounded" value="${esc(partner.address)}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Contact Person</label>
        <input name="contactPerson" type="text" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters only (no numbers allowed)" class="w-full mt-1 p-2 border rounded" value="${esc(partner.contactPerson)}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Contact Number</label>
        <input name="contactNumber" type="tel" data-type="phone" inputmode="numeric" maxlength="11" pattern="[0-9]{11}" title="11-digit phone number (numbers only)" class="w-full mt-1 p-2 border rounded" value="${esc(partner.contactNumber)}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Email</label>
        <input name="email" type="email" class="w-full mt-1 p-2 border rounded" value="${esc(partner.email)}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Slots Available</label>
        <input name="slotsAvailable" type="number" class="w-full mt-1 p-2 border rounded" value="${partner.slotsAvailable}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Date Signed</label>
        <input name="dateSigned" type="date" class="w-full mt-1 p-2 border rounded" value="${partner.dateSigned || ''}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Expiration Date</label>
        <input name="expirationDate" type="date" class="w-full mt-1 p-2 border rounded" value="${partner.expirationDate || ''}" />
      </div>
      <div class="flex gap-2">
        <button type="submit" class="px-4 py-2 bg-[#1e3a5f] text-white rounded-lg">Save Changes</button>
        <button type="button" id="deactivatePartnerBtn" class="px-4 py-2 bg-red-600 text-white rounded-lg">Deactivate</button>
      </div>
    </form>
  `);

  document.getElementById('partnerForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    
    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
      
      await updatePartner(partner.id, {
        companyName: form.companyName.value.trim(),
        address: form.address.value.trim(),
        contactPerson: form.contactPerson.value.trim(),
        contactNumber: form.contactNumber.value.trim(),
        email: form.email.value.trim(),
        slotsAvailable: parseInt(form.slotsAvailable.value, 10) || 0,
        moaStatus: computeAutoMoaStatus(form.expirationDate.value || null),
        dateSigned: form.dateSigned.value || null,
        expirationDate: form.expirationDate.value || null,
      }, user);
      closeModal();
      await refreshDashboard();
    } catch (err) {
      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Save Changes';
      console.error('Partner update error:', err);
      showToast('Failed to update partner: ' + err.message, 'error');
    }
  });

  document.getElementById('deactivatePartnerBtn')?.addEventListener('click', () => {
    openConfirmModal({
      title: 'Deactivate Partner',
      message: `Deactivate ${partner.companyName}?`,
      confirmLabel: 'Deactivate',
      onConfirm: async () => {
        try {
          await updatePartner(partner.id, { isActive: false }, user);
          closeModal();
          await refreshDashboard();
        } catch (err) {
          console.error('Partner deactivation error:', err);
          showToast('Failed to deactivate partner: ' + err.message, 'error');
        }
      }
    });
  });
}

async function showEditAccount(id, name) {
  const user = getUser();
  let account = null;

  try {
    account = id ? await getUserById(id, user) : null;
  } catch (err) {
    showToast('Failed to load account: ' + err.message, 'error');
    return;
  }

  if (!account) {
    showToast('Account not found.', 'error');
    return;
  }

  if (typeof window.openEditUserModal === 'function') {
    window.openEditUserModal(account);
    return;
  }

  let partners = [];
  try {
    partners = await getAllPartners();
  } catch (e) {
    partners = [];
  }

  const partnerOptions = (partners || []).map(p => {
    const pName = p.companyName || p.name || '';
    const isSel = account.companyAssignment === pName || account.company === pName;
    return `<option value="${esc(pName)}" ${isSel ? 'selected' : ''}>${esc(pName)}</option>`;
  }).join('');

  openModal('Edit Account - ' + esc(account.fullName), `
    <form id="accountForm" class="space-y-4">
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 10px;">
        <div class="form-group">
          <label class="text-xs font-medium">First Name <span class="text-red-500">*</span></label>
          <input name="firstName" type="text" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters only (no numbers allowed)" class="w-full mt-1 p-2 border rounded" value="${esc(account.firstName || '')}" required />
        </div>
        <div class="form-group">
          <label class="text-xs font-medium">Last Name <span class="text-red-500">*</span></label>
          <input name="lastName" type="text" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters only (no numbers allowed)" class="w-full mt-1 p-2 border rounded" value="${esc(account.lastName || '')}" required />
        </div>
      </div>
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 10px;">
        <div class="form-group">
          <label class="text-xs font-medium">Middle Name</label>
          <input name="middleName" type="text" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters only (no numbers allowed)" class="w-full mt-1 p-2 border rounded" value="${esc(account.middleName || '')}" placeholder="Optional" />
        </div>
        <div class="form-group">
          <label class="text-xs font-medium">Suffix (Optional)</label>
          <input name="suffix" type="text" class="w-full mt-1 p-2 border rounded" value="${esc(account.suffix || '')}" placeholder="e.g. Jr., III" />
        </div>
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Username</label>
        <input name="username" type="text" class="w-full mt-1 p-2 border rounded" value="${esc(account.username)}" required />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Role</label>
        <select name="role" id="editAccountRoleSelect" class="w-full mt-1 p-2 border rounded">
          <option value="admin" ${account.role === 'admin' ? 'selected' : ''}>Administrator</option>
          <option value="teacher" ${account.role === 'teacher' ? 'selected' : ''}>Teacher</option>
          <option value="student" ${account.role === 'student' ? 'selected' : ''}>Student</option>
          <option value="supervisor" ${account.role === 'supervisor' ? 'selected' : ''}>Supervisor</option>
        </select>
      </div>
      <div class="form-group ${account.role === 'supervisor' || account.role === 'student' ? '' : 'hidden'}" id="editAccountCompanyGroup">
        <label class="text-xs font-medium">Partner Company Assignment</label>
        <select name="companyAssignment" class="w-full mt-1 p-2 border rounded">
          <option value="">None / Unassigned</option>
          ${partnerOptions}
        </select>
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Email</label>
        <input name="email" type="email" class="w-full mt-1 p-2 border rounded" value="${esc(account.email)}" />
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Status</label>
        <select name="status" class="w-full mt-1 p-2 border rounded">
          <option value="active" ${account.status === 'active' ? 'selected' : ''}>Active</option>
          <option value="inactive" ${account.status === 'inactive' ? 'selected' : ''}>Inactive</option>
          <option value="suspended" ${account.status === 'suspended' ? 'selected' : ''}>Suspended</option>
        </select>
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Reset Password</label>
        <input name="password" type="password" class="w-full mt-1 p-2 border rounded" placeholder="Leave blank to keep current password" minlength="4" autocomplete="new-password" />
        <p class="text-xs text-slate-400 mt-1">Leave blank to keep the current password (minimum 4 characters)</p>
      </div>
      <div class="flex gap-2">
        <button type="submit" class="px-4 py-2 bg-[#1e3a5f] text-white rounded-lg flex-1">Save Changes</button>
        <button type="button" id="deleteAccountBtn" class="px-4 py-2 bg-red-600 text-white rounded-lg">Delete</button>
      </div>
    </form>
  `);

  const roleSelect = document.getElementById('editAccountRoleSelect');
  const compGroup = document.getElementById('editAccountCompanyGroup');
  if (roleSelect && compGroup) {
    roleSelect.addEventListener('change', () => {
      const isSupervisorOrStudent = roleSelect.value === 'supervisor' || roleSelect.value === 'student';
      compGroup.classList.toggle('hidden', !isSupervisorOrStudent);
    });
  }

  document.getElementById('accountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    
    const fName = form.firstName ? form.firstName.value.trim() : '';
    const lName = form.lastName ? form.lastName.value.trim() : '';
    const mName = form.middleName ? form.middleName.value.trim() : '';
    const sfx = form.suffix ? form.suffix.value.trim() : '';
    const compFullName = [fName, mName, lName, sfx === 'None' ? '' : sfx].filter(Boolean).join(' ');

    const data = {
      firstName: fName,
      lastName: lName,
      middleName: mName,
      suffix: sfx,
      fullName: compFullName || (form.fullName ? form.fullName.value.trim() : ''),
      username: form.username.value.trim(),
      role: form.role.value,
      companyAssignment: form.companyAssignment ? form.companyAssignment.value.trim() : '',
      email: form.email.value.trim(),
      status: form.status.value,
    };
    
    const newPassword = form.password ? form.password.value.trim() : '';
    if (newPassword) {
      const pwErr = validateComplexPassword(newPassword);
      if (pwErr) {
        showToast(pwErr, 'error');
        return;
      }
      data.password = newPassword;
    }
    
    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
      
      await updateUser(account.id, data, user);
      
      if (data.password) {
        showToast('Account updated successfully. The new password is now active for login.', 'success');
      }
      
      closeModal();
      await refreshDashboard();
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Save Changes';
      console.error('Account update error:', err);
      showToast('Failed to update account: ' + err.message, 'error');
    }
  });

  document.getElementById('deleteAccountBtn')?.addEventListener('click', () => {
    openConfirmModal({
      title: 'Delete Account',
      message: `Delete account for ${account.fullName}? This action cannot be undone.`,
      confirmLabel: 'Delete Account',
      onConfirm: async () => {
        try {
          await deleteUser(account.id, user);
          closeModal();
          await refreshDashboard();
        } catch (err) {
          console.error('Account deletion error:', err);
          showToast('Failed to delete account: ' + err.message, 'error');
        }
      }
    });
  });
}

async function showAnalytics(id, trackName) {
  const user = getUser();
  let track = null;

  try {
    track = id ? await getTrackById(id, user) : null;
  } catch (err) {
    showToast('Failed to load analytics: ' + err.message, 'error');
    return;
  }

  if (!track) {
    showToast('Track not found.', 'error');
    return;
  }

  openModal('Analytics - ' + track.name + ' Track', `
    <div class="space-y-4">
      <div class="grid grid-cols-2 gap-3">
        <div class="bg-slate-50 p-3 rounded text-center">
          <p class="text-xs text-slate-500">Students</p>
          <p class="text-xl font-bold text-[#1e3a5f]">${track.studentCount}</p>
        </div>
        <div class="bg-slate-50 p-3 rounded text-center">
          <p class="text-xs text-slate-500">Avg Grade</p>
          <p class="text-xl font-bold text-green-600">${track.avgGrade.toFixed(1)}%</p>
        </div>
        <div class="bg-slate-50 p-3 rounded text-center">
          <p class="text-xs text-slate-500">Completion</p>
          <p class="text-xl font-bold text-blue-600">${track.completionRate.toFixed(0)}%</p>
        </div>
        <div class="bg-slate-50 p-3 rounded text-center">
          <p class="text-xs text-slate-500">At Risk</p>
          <p class="text-xl font-bold text-red-600">${track.atRiskCount}</p>
        </div>
      </div>
      <div class="bg-slate-50 p-3 rounded">
        <p class="text-xs text-slate-500">Track Head</p>
        <p class="text-sm font-medium">${esc(track.trackHead || 'Not assigned')}</p>
      </div>
      <div class="bg-slate-50 p-3 rounded">
        <p class="text-xs text-slate-500">Description</p>
        <p class="text-sm">${esc(track.description || 'No description')}</p>
      </div>
    </div>
  `);
}

async function showAuditDetails(id) {
  const user = getUser();
  let log = null;

  try {
    log = id ? await getAuditLogById(id, user) : null;
  } catch (err) {
    showToast('Failed to load audit log: ' + err.message, 'error');
    return;
  }

  if (!log) {
    showToast('Audit log not found.', 'error');
    return;
  }

  const badgeClass = log.status === 'success' ? 'badge-success' : 'badge-danger';
  const time = new Date(log.createdAt).toLocaleString();

  openModal('Audit Log Details', `
    <div class="space-y-3">
      <div class="bg-slate-50 p-3 rounded">
        <div class="flex justify-between items-center mb-1">
          <span class="text-xs font-medium">${esc(time)}</span>
          <span class="badge ${badgeClass}">${esc(formatAuditStatus(log.status))}</span>
        </div>
        <p class="text-sm">User: ${esc(log.username)}</p>
        <p class="text-xs text-slate-500">Action: ${esc(log.action)}</p>
        ${log.resourceType ? `<p class="text-xs text-slate-500">Resource: ${esc(log.resourceType)}${log.resourceId ? ' #' + log.resourceId : ''}</p>` : ''}
        <p class="text-xs text-slate-400">IP: ${esc(log.ipAddress || 'unknown')}</p>
        ${log.details ? `<p class="text-xs text-slate-400 mt-1">Details: ${esc(log.details)}</p>` : ''}
      </div>
    </div>
  `);
}

function showAddPartner() {
  if (typeof window.openIndustryForm === 'function') {
    window.openIndustryForm('create');
    return;
  }
}

async function showAddAccount() {
  if (typeof window.openUserForm === 'function') {
    window.openUserForm('create');
    return;
  }
}

function showAddTrack() {
  if (typeof window.openAcademicForm === 'function') {
    window.openAcademicForm('create');
    return;
  }
}

export function printAcademicAdvisoryList(sec = {}, students = []) {
  const strandCode = esc(sec.strandCode || 'TVL-ICT');
  const strandName = esc(sec.strandName || 'Information and Communications Technology');
  const sectionName = esc(sec.sectionName || 'Section');
  const teacher = esc(sec.teacher || sec.teacherName || 'Unassigned');
  const schoolYear = esc(sec.schoolYear || '2026-2027');
  const reqHours = sec.hours || sec.requiredHours || 80;
  const today = new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });

  const rows = (students || []).map((s, i) => `
    <tr>
      <td style="text-align:center;">${i + 1}</td>
      <td><strong>${esc(s.name)}</strong></td>
      <td style="font-family:monospace; text-align:center;">${esc(s.lrn)}</td>
      <td style="text-align:center;">${esc(s.sex)}</td>
      <td>${esc(s.company)}</td>
      <td style="text-align:center;">${s.rendered} / ${reqHours}h</td>
      <td style="text-align:center;">${esc(s.status)}</td>
    </tr>
  `).join('');

  const w = window.open('', '_blank');
  if (!w) {
    showToast('Please allow pop-ups to print the student advisory list.', 'warning');
    return;
  }

  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Advisory List - ${strandCode} ${sectionName}</title>
    <style>
      body{font-family:Arial,sans-serif;color:#000;margin:30px}
      .head{text-align:center;line-height:1.4}
      .head h2{margin:6px 0 2px;font-size:18px} .head h3{margin:12px 0 0;font-size:16px;text-decoration:underline}
      .meta{display:flex;justify-content:space-between;margin:18px 0 10px;font-size:14.5px}
      table{width:100%;border-collapse:collapse;font-size:13.5px}
      th,td{border:1px solid #000;padding:6px 8px;text-align:left}
      th{background:#eee;font-weight:bold;text-transform:uppercase;font-size:13px}
      .sign{display:flex;justify-content:space-between;margin-top:60px;font-size:14.5px}
      .sign div{width:40%;text-align:center}
      .sign .line{border-top:1px solid #000;margin-top:40px;padding-top:4px}
      @media print{body{margin:12mm}}
    </style></head><body>
    <div class="head">
      <div>Republic of the Philippines &bull; Department of Education</div>
      <h2>Tagoloan Senior High School</h2>
      <div>TSHS Work Immersion</div>
      <h3>ADVISORY LIST</h3>
    </div>
    <div class="meta">
      <div><strong>Strand:</strong> ${strandCode} - ${strandName}<br>
           <strong>Section:</strong> ${sectionName}<br>
           <strong>Adviser / Teacher:</strong> ${teacher}</div>
      <div style="text-align:right"><strong>School Year:</strong> ${schoolYear}<br>
           <strong>Required Hours:</strong> ${reqHours}h<br>
           <strong>Total Students:</strong> ${(students || []).length}</div>
    </div>
    <table>
      <thead><tr><th style="width:36px; text-align:center;">#</th><th>Student name</th><th style="width:110px; text-align:center;">LRN</th><th style="width:40px; text-align:center;">Sex</th><th>Host company</th><th style="width:110px; text-align:center;">Hours rendered</th><th style="width:90px; text-align:center;">Status</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" style="text-align:center">No students found</td></tr>'}</tbody>
    </table>
    <div class="sign">
      <div><div class="line">${teacher}<br>Adviser / Teacher</div></div>
      <div><div class="line">Work Immersion Coordinator</div></div>
    </div>
    <p style="font-size:13px;margin-top:30px">Printed on ${today}</p>
    </body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
}

export async function openAcademicStudentsModal(options = {}) {
  const strandCode = options.strandCode || 'TVL-ICT';
  const strandName = options.strandName || 'Information and Communications Technology';
  const sectionName = options.sectionName || 'Section';
  const teacher = options.teacher || options.teacherName || '';
  const hours = parseInt(options.hours || options.requiredHours || 80, 10);
  const schoolYear = options.schoolYear || options.sy || '2026-2027';

  let secData = { strandCode, strandName, sectionName, teacher, hours, schoolYear };
  let allStudents = [];

  try {
    const url = `api/academic.php?action=section_students&id=${encodeURIComponent(options.id || '')}&strand=${encodeURIComponent(strandCode)}&section=${encodeURIComponent(sectionName)}`;
    const res = await apiRequest(url);
    if (res && res.success && res.data) {
      if (res.data.section) secData = { ...secData, ...res.data.section };
      if (Array.isArray(res.data.students) && res.data.students.length) {
        allStudents = res.data.students;
      }
    }
  } catch (err) {
    console.warn('Could not load live student roster:', err);
  }

  // Real students from API (empty array if no students assigned yet)
  const modalHtml = `
    <div class="user-modal-wrapper academic-students-modal-shell">
      <div class="user-modal-header" style="padding-bottom: 14px;">
        <div class="user-modal-icon" style="background: rgba(37, 99, 235, 0.12); color: #2563eb;">
          <i class="fa-solid fa-graduation-cap"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${esc(secData.strandCode)} - ${esc(secData.sectionName)}</h4>
          <p style="font-size: 14.5px; color: #64748b; margin-top: 3px;">
            Teacher: <strong style="color:#0f172a;">${esc(secData.teacher || 'Unassigned')}</strong> (handles ${allStudents.length} students) &bull; S.Y. ${esc(secData.schoolYear)} &bull; Required: ${secData.hours}h
          </p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div style="padding: 12px 20px; border-bottom: 1px solid #eef2f6; background: #f8fafc;">
        <div class="user-input-icon-wrap" style="width: 100%;">
          <input id="acadStudentSearchInput" type="text" class="user-input-field" placeholder="Search student name, LRN or company..." style="width: 100%;" />
          <i class="fa-solid fa-magnifying-glass input-icon"></i>
        </div>
      </div>

      <div style="max-height: 420px; overflow-y: auto; padding: 0 4px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14.5px; text-align: left;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 13.5px; text-transform: uppercase; color: #64748b; letter-spacing: 0.04em; position: sticky; top: 0; z-index: 2;">
              <th style="padding: 10px 14px; width: 44px; text-align:center;">#</th>
              <th style="padding: 10px 14px;">Student Name</th>
              <th style="padding: 10px 14px; width: 120px;">LRN</th>
              <th style="padding: 10px 14px; width: 60px; text-align:center;">Sex</th>
              <th style="padding: 10px 14px;">Host Company</th>
              <th style="padding: 10px 14px; min-width: 130px;">Hours Rendered</th>
              <th style="padding: 10px 14px; width: 105px; text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody id="acadStudentTableBody"></tbody>
        </table>
      </div>

      <div style="padding: 14px 20px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #fafbfc; flex-wrap: wrap; gap: 10px;">
        <span id="acadStudentFooterCount" style="color: #64748b; font-size: 14.5px; font-weight: 500;">
          Showing ${allStudents.length} of ${allStudents.length} students
        </span>
        <button type="button" class="admin-btn admin-btn-primary" id="acadPrintAdvisoryListBtn" style="padding: 8px 16px; font-size: 14.5px; display: inline-flex; align-items: center; gap: 7px;">
          <i class="fa-solid fa-print"></i> Print Advisory List
        </button>
      </div>
    </div>
  `;

  openInteractiveModal(`${secData.strandCode} - ${secData.sectionName} Advisory Roster`, modalHtml, () => {
    const tbody = document.getElementById('acadStudentTableBody');
    const searchInput = document.getElementById('acadStudentSearchInput');
    const countEl = document.getElementById('acadStudentFooterCount');
    const printBtn = document.getElementById('acadPrintAdvisoryListBtn');

    const renderRoster = () => {
      const q = (searchInput?.value || '').trim().toLowerCase();
      const filtered = allStudents.filter(s =>
        !q || [s.name, s.lrn, s.company].join(' ').toLowerCase().includes(q)
      );

      if (!allStudents.length) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:36px 20px; color:#94a3b8;"><i class="fa-solid fa-user-graduate" style="font-size:26px; display:block; margin-bottom:8px; color:#cbd5e1;"></i>No students enrolled in this section yet</td></tr>';
      } else if (!filtered.length) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#94a3b8;"><i class="fa-solid fa-user-slash" style="font-size:22px; display:block; margin-bottom:6px;"></i>No matching students found</td></tr>';
      } else if (tbody) {
        tbody.innerHTML = filtered.map((s, idx) => {
          const pct = Math.min(100, Math.round((s.rendered / secData.hours) * 100));
          return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 10px 14px; color: #64748b; font-weight: 600; text-align:center;">${idx + 1}</td>
              <td style="padding: 10px 14px;"><strong style="color: #0f172a;">${esc(s.name)}</strong></td>
              <td style="padding: 10px 14px;"><span style="font-family: monospace; color: #475569; font-size: 13.5px;">${esc(s.lrn)}</span></td>
              <td style="padding: 10px 14px; text-align:center;"><span style="font-weight: 600; color: #334155;">${esc(s.sex)}</span></td>
              <td style="padding: 10px 14px;"><span style="color: #334155;">${esc(s.company)}</span></td>
              <td style="padding: 10px 14px;">
                <div style="font-weight: 600; color: #0f172a; font-size: 14px;">${s.rendered} / ${secData.hours}h</div>
                <div class="acad-hours-progress-bar"><span style="width: ${pct}%;"></span></div>
              </td>
              <td style="padding: 10px 14px; text-align:center;">
                <span class="acad-student-status-pill ${esc(s.status)}">${esc(s.status)}</span>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (countEl) {
        countEl.textContent = `Showing ${filtered.length} of ${allStudents.length} students`;
      }
    };

    searchInput?.addEventListener('input', renderRoster);
    renderRoster();

    if (printBtn && !allStudents.length) {
      printBtn.disabled = true;
      printBtn.style.opacity = '0.5';
      printBtn.style.cursor = 'not-allowed';
      printBtn.title = 'No students enrolled to print';
    }

    printBtn?.addEventListener('click', () => {
      if (!allStudents.length) return;
      printAcademicAdvisoryList(secData, allStudents);
    });
  });
}

if (typeof window !== 'undefined') {
  window.showManagePartner = showManagePartner;
  window.showEditAccount = showEditAccount;
  window.showAnalytics = showAnalytics;
  window.showAuditDetails = showAuditDetails;
  window.showAddPartner = showAddPartner;
  window.showAddAccount = showAddAccount;
  window.showAddTrack = showAddTrack;
  window.adminOpenSectionStudentsModal = openAcademicStudentsModal;
  window.openAcademicStudentsModal = openAcademicStudentsModal;
  window.printAcademicAdvisoryList = printAcademicAdvisoryList;
}

export {
  showManagePartner,
  showEditAccount,
  showAnalytics,
  showAuditDetails,
  showAddPartner,
  showAddAccount,
  showAddTrack
};
