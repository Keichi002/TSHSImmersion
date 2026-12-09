import { apiRequest, getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, generateComplexPassword, validateComplexPassword, openAppPrompt } from '../../utils/security.js?v=20261209_v32';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus, invalidateUsersCache } from '../../storage/userStorage.js?v=20261209_v44';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus, normalizeMoaStatusCode, isPartnerMoaExpired } from '../../storage/partnerStorage.js?v=20261208_v14';
import { getAllTracks, getTrackById, createTrack } from '../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../storage/auditStorage.js';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../storage/academicStorage.js?v=20261208_v4';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../storage/announcementStorage.js?v=20261209_v38';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../storage/systemSettingsStorage.js?v=20261112_v1';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20261112_v1';
import { faIcon, resolveIconKey, avatarDataUri } from '../../utils/icons.js';
import { exportTableToExcel, exportTableToPDF, printTableReport, exportSingleRecordPDF, exportSingleRecordExcel, printSingleRecordReport } from './adminExports.js?v=20261208_v6';
import { purgeLocalStudentCaches } from '../../utils/studentBulkCleanup.js?v=20261209_v44';
import { BRIDGE_EVENTS, emitBridgeEvent } from '../../storage/connectivityBridge.js?v=20261209_v29';
import {
  collectSchoolYearOptions,
  resolveRecordSchoolYear,
  matchesYearFilter,
  renderYearOptionsHtml
} from '../../utils/yearFilter.js?v=20261207_v24';

function extractAdminRowSchoolYear(row, entityType = 'generic') {
  if (!row) return '';
  const candidates = [];
  if (row._academic) {
    candidates.push(row._academic.schoolYear, row._academic.school_year, row._academic.createdAt);
  }
  if (row._user) {
    candidates.push(row._user.schoolYear, row._user.school_year, row._user.createdAt, row._user.created_at);
  }
  if (row._evaluation) {
    candidates.push(row._evaluation.schoolYear, row._evaluation.school_year, row._evaluation.sealedAt, row._evaluation.updatedAt, row._evaluation.createdAt);
  }
  if (row._partner) {
    candidates.push(row._partner.schoolYear, row._partner.school_year, row._partner.dateSigned, row._partner.date_signed, row._partner.createdAt, row._partner.created_at, row._partner.updatedAt);
  }
  if (row._transfer) {
    candidates.push(row._transfer.schoolYear, row._transfer.school_year, row._transfer.dateSubmitted, row._transfer.createdAt, row._transfer.created_at);
  }
  if (row._announcement) {
    candidates.push(row._announcement.schoolYear, row._announcement.school_year, row._announcement.createdAt, row._announcement.created_at);
  }
  if (row._log) {
    candidates.push(row._log.schoolYear, row._log.createdAt, row._log.created_at);
  }
  if (Array.isArray(row)) {
    row.forEach((cell) => {
      if (typeof cell === 'string' && /\b20\d{2}\b/.test(cell)) {
        candidates.push(cell);
      }
    });
  }
  const resolved = resolveRecordSchoolYear(...candidates);
  if (resolved) return resolved;
  const rRole = String(row._user?.role || '').toLowerCase().trim();
  if (entityType === 'user' && rRole === 'student') return '2026-2027';
  return '';
}

function escapeHtml(value) {
  const AMP = '&' + 'amp;';
  const LT = '&' + 'lt;';
  const GT = '&' + 'gt;';
  const QUOT = '&' + 'quot;';
  const APOS = '&' + '#39;';
  return String(value ?? '').replace(/[&<>"']/g, function (m) {
    if (m === '&') return AMP;
    if (m === '<') return LT;
    if (m === '>') return GT;
    if (m === '"') return QUOT;
    return APOS;
  });
}

function getAdminIcon(name) {
  return faIcon(resolveIconKey(name), 'solid');
}

function getStatusBadge(status) {
  const normalized = String(status || '').toLowerCase();
  if (
    normalized.includes('active') || normalized.includes('published') || normalized.includes('ready') ||
    normalized.includes('assigned') || normalized.includes('approved') || normalized.includes('operational') ||
    normalized.includes('evaluated') || normalized.includes('sealed') || normalized.includes('present') ||
    normalized.includes('make-up completed') || normalized === 'completed'
  ) {
    return '<span class="admin-badge admin-badge-success">' + escapeHtml(status) + '</span>';
  }
  if (
    normalized.includes('pending') || normalized.includes('draft') || normalized.includes('renewal') ||
    normalized.includes('revision') || normalized.includes('needs') || normalized.includes('late') ||
    normalized.includes('excused') || normalized.includes('evaluating') || normalized.includes('make-up duty')
  ) {
    return '<span class="admin-badge admin-badge-warning">' + escapeHtml(status) + '</span>';
  }
  if (
    normalized.includes('rejected') || normalized.includes('expired') || normalized.includes('suspended') ||
    normalized.includes('inactive') || normalized.includes('disabled') || normalized.includes('absent') ||
    normalized.includes('failed')
  ) {
    return '<span class="admin-badge admin-badge-danger">' + escapeHtml(status) + '</span>';
  }
  return '<span class="admin-badge admin-badge-neutral">' + escapeHtml(status) + '</span>';
}

function getAdminStorageKey(username) {
  return `capstone_admin_state_${username || 'admin'}`;
}

function readAdminState(currentUserArg) {
  const saved = localStorage.getItem(getAdminStorageKey(currentUserArg?.username || 'admin'));
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

function persistAdminSectionData(currentUserArg, sectionName, sectionData) {
  if (!currentUserArg?.username) return;
  const nextState = readAdminState(currentUserArg) || {};
  nextState[sectionName] = JSON.parse(JSON.stringify(sectionData));
  localStorage.setItem(getAdminStorageKey(currentUserArg.username), JSON.stringify(nextState));
}

function updateAdminSection(currentUserArg, sectionName, updater) {
  const sectionData = currentUserArg?.config?.sections?.[sectionName];
  if (!sectionData) return false;
  updater(sectionData);
  persistAdminSectionData(currentUserArg, sectionName, sectionData);
  return true;
}

function applyUserStatusToSection(currentUserArg, { userIds = [], usernames = [], status = 'active' } = {}) {
  if (typeof window !== 'undefined' && typeof window.bumpAdminSyncToken === 'function') {
    window.bumpAdminSyncToken();
  }
  const idSet = new Set((userIds || []).map(v => String(v ?? '').trim()).filter(Boolean));
  const unameSet = new Set((usernames || []).map(v => String(v ?? '').replace(/^@/, '').trim().toLowerCase()).filter(Boolean));
  const statusLower = String(status || 'active').trim().toLowerCase();
  const statusLabel = statusLower.charAt(0).toUpperCase() + statusLower.slice(1);

  updateAdminSection(currentUserArg, 'User Accounts', (sectionData) => {
    const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
    sectionData.table.rows = rows.map((row) => {
      const rId = String(row?._id ?? row?._user?.id ?? '').trim();
      const rUname = String(row?._user?.username ?? row?.[3] ?? '').replace(/^@/, '').trim().toLowerCase();
      const isMatch = (rId && idSet.has(rId)) || (rUname && unameSet.has(rUname));
      if (!isMatch) return row;
      const updatedRow = [...row];
      updatedRow[4] = statusLabel;
      updatedRow._id = row._id ?? row._user?.id ?? '';
      updatedRow._user = row._user ? { ...row._user, status: statusLower } : { id: updatedRow._id, username: rUname, status: statusLower };
      return updatedRow;
    });
  });

  try {
    invalidateUsersCache();
    if (typeof localStorage !== 'undefined') {
      const rawUsers = localStorage.getItem('capstone_users');
      if (rawUsers) {
        const usersArr = JSON.parse(rawUsers);
        if (Array.isArray(usersArr)) {
          let changed = false;
          const nextArr = usersArr.map((u) => {
            const uId = String(u?.id ?? '').trim();
            const uName = String(u?.username ?? '').trim().toLowerCase();
            if ((uId && idSet.has(uId)) || (uName && unameSet.has(uName))) {
              changed = true;
              return { ...u, status: statusLower };
            }
            return u;
          });
          if (changed) localStorage.setItem('capstone_users', JSON.stringify(nextArr));
        }
      }
    }
  } catch (e) {}
}

function refreshAdminWorkspace() {
  window.dispatchEvent(new CustomEvent('admin:refresh-workspace'));
}

function getActionKeyForLabel(label) {
  const normalized = String(label || '').toLowerCase();
  if (normalized.includes('manage user') || normalized.includes('user accounts')) return 'manage-users';
  if (normalized.includes('partner industry') || normalized.includes('partner industries')) return 'manage-partners';
  if (normalized.includes('open report') || normalized.includes('reports')) return 'open-reports';
  if (normalized.includes('audit')) return 'open-audit';
  if (normalized.includes('add partner') || normalized.includes('partner industry')) return 'add-industry';
  if (normalized.includes('assign coordinator') || normalized.includes('assign students')) return 'assign-student';
  if (normalized.includes('view details')) return 'view-industry';
  if (normalized.includes('reassign')) return 'reassign-student';
  if (normalized.includes('view history')) return 'view-report';
  if (normalized.includes('generate pdf')) return 'generate-report';
  if (normalized.includes('export excel')) return 'export-report';
  if (normalized.includes('print')) return 'print-report';
  if (normalized.includes('save')) return 'save-settings';
  if (normalized.includes('reset')) return 'reset-settings';
  if (normalized.includes('update')) return 'update-settings';
  return 'workflow';
}

function buildSectionHighlights(items) {
  if (!Array.isArray(items) || !items.length) return '';
  return `
    <div class="admin-highlight-grid">
      ${items.map((item) => `
        <article class="admin-highlight-card">
          <div class="admin-highlight-top">
            <span class="admin-highlight-label">${escapeHtml(item.label || '')}</span>
            <span class="admin-highlight-pill">${escapeHtml(item.pill || 'Live')}</span>
          </div>
          <strong class="admin-highlight-value">${escapeHtml(item.value || '')}</strong>
          <p>${escapeHtml(item.detail || '')}</p>
        </article>
      `).join('')}
    </div>
  `;
}

const ADMIN_PAGE_SIZE = 25;
let adminTableSeq = 0;

const ADMIN_KNOWN_STATUSES = [
  'active', 'pending', 'inactive', 'suspended', 'disabled', 'expired',
  'published', 'draft', 'assigned', 'ready', 'approved', 'rejected',
  'returned', 'flagged', 'revision', 'operational', 'evaluated',
  'evaluated-sealed', 'sealed', 'completed', 'success', 'failed',
  'present', 'late', 'absent', 'excused', 'make-up duty', 'make-up completed',
  'evaluating'
];

export function resolveAdminUserRoleKey(row) {
  if (!row) return '';
  const uObj = row._user || {};
  const sub = String(uObj.sub_role || uObj.subRole || '').toLowerCase().trim();
  const base = String(uObj.role || '').toLowerCase().trim();
  const col = String(row[1] || '').replace(/<[^>]+>/g, '').toLowerCase().trim();
  const combined = `${sub} ${base} ${col}`;
  if (combined.includes('monitor')) return 'monitor';
  if (combined.includes('teacher') || combined.includes('adviser') || combined.includes('coordinator')) return 'teacher';
  if (combined.includes('supervisor')) return 'supervisor';
  if (combined.includes('student')) return 'student';
  if (combined.includes('admin')) return 'admin';
  return col || base;
}

export function rowStatusValue(row) {
  if (!row) return '';
  if (row._statusValue) return String(row._statusValue).toLowerCase().trim();
  if (row._partner) {
    const expRaw = row._partner.expirationDate || row._partner.expiration_date || row._partner.moaExpirationDate || '';
    if (expRaw && isPartnerMoaExpired(expRaw)) return 'expired';
    const rawMoa = row._partner.moaStatus || row._partner.moa_status || '';
    const normMoa = normalizeMoaStatusCode(rawMoa, '');
    if (normMoa) return normMoa;
    if (rawMoa) return String(rawMoa).toLowerCase().trim();
  }
  if (row._evaluation?.status) return String(row._evaluation.status).toLowerCase().trim();
  if (row._user?.status) return String(row._user.status).toLowerCase().trim();
  if (row._transfer?.status) return String(row._transfer.status).toLowerCase().trim();
  if (row._announcement?.status) return String(row._announcement.status).toLowerCase().trim();
  if (row._log?.status) return String(row._log.status).toLowerCase().trim();

  if (Array.isArray(row)) {
    for (const cell of row) {
      if (typeof cell === 'string') {
        const lower = cell.toLowerCase().trim();
        if (ADMIN_KNOWN_STATUSES.includes(lower)) return lower;
      }
      if (cell && typeof cell === 'object' && typeof cell.html === 'string') {
        const m = String(cell.html).match(/>([^<]+)</);
        if (m) return m[1].trim().toLowerCase();
      }
    }
  }
  return '';
}

export function matchesAdminStatusFilter(rowStatus, selectedStatus) {
  const sel = String(selectedStatus || 'all').toLowerCase().trim();
  if (!sel || sel === 'all' || sel === 'all status' || sel === 'all statuses') return true;
  const rs = String(rowStatus || '').toLowerCase().trim();
  if (!rs) return false;
  if (sel === 'active') return ['active', 'operational', 'ready'].includes(rs);
  if (sel === 'inactive') return ['inactive', 'suspended', 'disabled'].includes(rs);
  if (sel === 'evaluated') return ['evaluated', 'evaluated-sealed', 'sealed', 'completed'].includes(rs);
  if (sel === 'expired') return rs.includes('expired');
  if (sel === 'flagged') return ['flagged', 'returned', 'revision'].includes(rs) || rs.includes('flag');
  if (sel === 'rejected') return ['rejected', 'declined'].includes(rs);
  return rs === sel;
}

function getAdminStatusFilterOptions(entityType) {
  switch (entityType) {
    case 'user':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'active', label: 'Active' },
        { value: 'pending', label: 'Pending' },
        { value: 'inactive', label: 'Inactive / Suspended' }
      ];
    case 'industry':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'active', label: 'Active MOA' },
        { value: 'expired', label: 'Expired MOA' },
        { value: 'pending', label: 'Pending' }
      ];
    case 'transfer':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'pending', label: 'Pending' },
        { value: 'approved', label: 'Approved' },
        { value: 'rejected', label: 'Rejected' }
      ];
    case 'dtr':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'flagged', label: 'Flagged / Returned' }
      ];
    case 'evaluation':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'evaluated', label: 'Completed / Sealed' },
        { value: 'pending', label: 'Pending' }
      ];
    case 'announcement':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'published', label: 'Published' },
        { value: 'draft', label: 'Draft' }
      ];
    case 'audit':
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'success', label: 'Success' },
        { value: 'failed', label: 'Failed' }
      ];
    default:
      return [
        { value: 'all', label: 'All statuses' },
        { value: 'active', label: 'Active' },
        { value: 'pending', label: 'Pending' },
        { value: 'inactive', label: 'Inactive' },
        { value: 'approved', label: 'Approved' },
        { value: 'rejected', label: 'Rejected' }
      ];
  }
}

function buildTableBlock(sectionName, table, filters, actionHint = 'Open Details', entityType = 'generic') {
  const rawRows = Array.isArray(table?.rows) ? table.rows : [];
  const rows = entityType === 'user'
    ? rawRows.filter(r => {
        const ro = String(r._user?.role || r[1] || '').toLowerCase().trim();
        return ro !== 'admin' && ro !== 'administrator' && ro !== 'system administrator';
      })
    : rawRows;
  const columns = Array.isArray(table?.columns) ? table.columns : [];
  adminTableSeq += 1;
  const tableId = 'adminTable' + adminTableSeq;

  const syScopeKey = `${entityType}:${String(sectionName || '').toLowerCase().trim()}`;
  if (typeof window !== 'undefined') {
    window.__adminActiveSyBySection = window.__adminActiveSyBySection || {};
    window.__adminActiveStatusBySection = window.__adminActiveStatusBySection || {};
  }
  const activeSyFilter = String((typeof window !== 'undefined' ? window.__adminActiveSyBySection[syScopeKey] : '') || 'all').trim();
  const activeStatusFilter = String((typeof window !== 'undefined' ? window.__adminActiveStatusBySection[syScopeKey] : '') || 'all').toLowerCase().trim();

  const sortedSchoolYears = collectSchoolYearOptions(rows, (r) => {
    const rowSy = extractAdminRowSchoolYear(r, entityType);
    return rowSy ? [rowSy] : [];
  });
  const syOptionsHtml = renderYearOptionsHtml(sortedSchoolYears, activeSyFilter, { allLabel: 'All Years', prefix: 'SY ' });

  const getActionButtons = (type, rowData = null) => {
    switch (type) {
      case 'user': {
        const uId = rowData?._id || rowData?._user?.id || '';
        const uName = rowData?._user?.fullName || (rowData ? String(rowData[0] || '') : '');
        const uRole = rowData?._user?.role || (rowData ? String(rowData[1] || '') : '');
        const uEmail = rowData ? String(rowData[2] || '') : '';
        const uUsername = rowData?._user?.username || (rowData ? String(rowData[3] || '') : '');
        const uStatus = (rowData ? String(rowData[4] || 'Active') : 'Active').toLowerCase();
        const isDeactivated = uStatus === 'inactive' || uStatus === 'suspended' || uStatus === 'disabled';
        return `<div class="admin-user-action-group">
          <button class="admin-btn-edit-navy" type="button" data-admin-action="edit-user" data-user-id="${escapeHtml(String(uId))}" data-username="${escapeHtml(uUsername)}" data-user-name="${escapeHtml(uName)}" data-first-name="${escapeHtml(String(rowData?._user?.firstName || ""))}" data-last-name="${escapeHtml(String(rowData?._user?.lastName || ""))}" data-middle-name="${escapeHtml(String(rowData?._user?.middleName || ""))}" data-suffix="${escapeHtml(String(rowData?._user?.suffix || ""))}" data-user-email="${escapeHtml(uEmail)}" data-user-role="${escapeHtml(uRole)}" data-user-status="${escapeHtml(uStatus)}" data-section="${escapeHtml(String(rowData?._user?.sectionAssignment || rowData?._user?.section || ""))}" data-track="${escapeHtml(String(rowData?._user?.track || rowData?._user?.strand || ""))}" data-company="${escapeHtml(String(rowData?._user?.companyAssignment || rowData?._user?.company || ""))}" data-companies="${escapeHtml(JSON.stringify(Array.isArray(rowData?._user?.companyAssignments) ? rowData._user.companyAssignments : []))}" data-modal-title="Edit User">
            <i class="fa-solid fa-pen-to-square"></i> Edit
          </button>
          <button class="admin-btn-icon-sq admin-btn-deactivate" type="button" onclick="window.adminToggleUserStatusRow('${escapeHtml(String(uId))}', '${escapeHtml(uUsername)}', '${isDeactivated ? 'active' : 'inactive'}')" title="${isDeactivated ? 'Activate User' : 'Deactivate User'}">
            <i class="fa-solid ${isDeactivated ? 'fa-user-check' : 'fa-user-slash'}"></i>
          </button>
          <button class="admin-btn-icon-sq admin-btn-reset-key" type="button" data-user-id="${escapeHtml(String(uId))}" data-username="${escapeHtml(uUsername)}" data-user-name="${escapeHtml(uName)}" onclick="window.adminResetUserPasswordPrompt(this.dataset.userId, this.dataset.username, this.dataset.userName)" title="Reset Password">
            <i class="fa-solid fa-key"></i>
          </button>
          <button class="admin-btn-icon-sq admin-btn-delete-trash" type="button" data-admin-action="delete-user" data-user-id="${escapeHtml(String(uId))}" data-username="${escapeHtml(uUsername)}" data-user-name="${escapeHtml(uName)}" data-user-email="${escapeHtml(uEmail)}" data-user-role="${escapeHtml(uRole)}" data-modal-title="Delete User" title="Delete">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>`;
      }
      case 'industry': {
        const pId = rowData?._id || '';
        const compName = rowData ? String(rowData[0] || '') : '';
        const compEmail = rowData ? String(rowData[5] || '') : '';
        return `<div class="admin-row-actions">
          <button class="admin-btn admin-btn-primary" type="button" data-admin-action="edit-industry" data-partner-id="${escapeHtml(String(pId))}" data-company-name="${escapeHtml(compName)}" data-company-email="${escapeHtml(compEmail)}"><i class="fa-solid fa-pen-to-square"></i> Edit</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-partner-id="${escapeHtml(String(pId))}" data-company-name="${escapeHtml(compName)}" onclick="window.adminViewPartnerStudentsModal && window.adminViewPartnerStudentsModal(this.dataset.partnerId, this.dataset.companyName)" title="View Assigned Students"><i class="fa-solid fa-users"></i> Students</button>
          <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminViewMoaModal('${escapeHtml(String(pId))}', '${escapeHtml(compName)}')" title="View MOA Details"><i class="fa-solid fa-file-contract"></i> MOA</button>
          <button class="admin-btn admin-btn-danger" type="button" data-admin-action="delete-industry" data-partner-id="${escapeHtml(String(pId))}" data-company-name="${escapeHtml(compName)}" data-company-email="${escapeHtml(compEmail)}" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </div>`;
      }
      case 'academic': {
        const aId = rowData?._id || '';
        const strandCode = rowData ? String(rowData[0] || '') : '';
        const strandName = rowData ? String(rowData[1] || '') : '';
        const secName = rowData ? String(rowData[2] || '') : '';
        return `<div class="admin-row-actions">
          <button class="admin-btn admin-btn-primary" type="button" data-admin-action="edit-academic" data-academic-id="${escapeHtml(String(aId))}" data-strand-code="${escapeHtml(strandCode)}" data-section-name="${escapeHtml(secName)}"><i class="fa-solid fa-pen-to-square"></i> Edit</button>
          <button class="admin-btn admin-btn-danger" type="button" data-admin-action="delete-academic" data-academic-id="${escapeHtml(String(aId))}" data-strand-code="${escapeHtml(strandCode)}" data-section-name="${escapeHtml(secName)}" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </div>`;
      }
      case 'transfer':
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="approve-transfer" title="Approve Transfer"><i class="fa-solid fa-check"></i> Approve</button><button class="admin-btn admin-btn-danger" type="button" data-admin-action="reject-transfer" title="Reject Transfer"><i class="fa-solid fa-xmark"></i> Reject</button></div>`;
      case 'dtr':
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="approve-dtr">Approve</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="view-dtr">View</button></div>`;
      case 'evaluation':
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="view-evaluation">View</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="edit-evaluation">Edit</button></div>`;
      case 'announcement': {
        const annId = rowData?._id || '';
        const annTitle = rowData ? String(rowData[0] || '') : '';
        return `<div class="admin-row-actions">
          <button class="admin-btn admin-btn-primary" type="button" data-admin-action="edit-announcement" data-announcement-id="${escapeHtml(String(annId))}" data-announcement-title="${escapeHtml(annTitle)}">Edit</button>
          <button class="admin-btn admin-btn-danger" type="button" data-admin-action="delete-announcement" data-announcement-id="${escapeHtml(String(annId))}" data-announcement-title="${escapeHtml(annTitle)}" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </div>`;
      }
      case 'report':
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="view-report">View</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="generate-report">PDF</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-report">Excel</button></div>`;
      case 'audit':
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="view-detail">View</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-report">Export</button></div>`;
      default:
        return `<div class="admin-row-actions"><button class="admin-btn admin-btn-primary" type="button" data-admin-action="view-detail">View</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="edit-item">Edit</button><button class="admin-btn admin-btn-danger" type="button" data-admin-action="delete-item" title="Delete"><i class="fa-solid fa-trash-can"></i></button></div>`;
    }
  };

  const rawActiveUserRole = entityType === 'user' ? (window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null) || 'all').toLowerCase().trim() : 'all';
  const activeUserRole = rawActiveUserRole === 'admin' ? 'all' : rawActiveUserRole;
  const filteredUserRows = (entityType === 'user' && activeUserRole !== 'all')
    ? rows.filter(r => {
        const ro = resolveAdminUserRoleKey(r);
        return ro ? (ro === activeUserRole || ro.startsWith(activeUserRole) || activeUserRole.startsWith(ro)) : false;
      })
    : rows;
  const effectiveTotalRows = entityType === 'user' && activeUserRole !== 'all' ? filteredUserRows.length : rows.length;
  const totalPages = Math.max(1, Math.ceil(effectiveTotalRows / ADMIN_PAGE_SIZE));
  const pageLinks = [];
  for (let p = 1; p <= Math.min(totalPages, 8); p += 1) {
    pageLinks.push(
      `<button class="admin-btn ${p === 1 ? 'admin-btn-primary' : 'admin-btn-secondary'}" type="button" onclick="window.adminTablePage('${tableId}', ${p})" id="${tableId}-page-${p}">${p}</button>`
    );
  }

  const renderFilterPills = (tId, type, filterList) => {
    if (type === 'user') {
      return `
        <div class="admin-filter-list" id="${tId}-role-pills">
          <span class="role-pill-chip ${activeUserRole === 'all' ? 'active' : ''}" data-role="all" onclick="window.adminTableFilterRole('${tId}', 'all')"><i class="fa-solid fa-users"></i> All Roles</span>
          <span class="role-pill-chip ${activeUserRole === 'teacher' ? 'active' : ''}" data-role="teacher" onclick="window.adminTableFilterRole('${tId}', 'teacher')"><i class="fa-solid fa-chalkboard-user"></i> Teacher</span>
          <span class="role-pill-chip ${activeUserRole === 'monitor' ? 'active' : ''}" data-role="monitor" onclick="window.adminTableFilterRole('${tId}', 'monitor')"><i class="fa-solid fa-clipboard-user"></i> Monitor</span>
          <span class="role-pill-chip ${activeUserRole === 'student' ? 'active' : ''}" data-role="student" onclick="window.adminTableFilterRole('${tId}', 'student')"><i class="fa-solid fa-user-graduate"></i> Student</span>
          <span class="role-pill-chip ${activeUserRole === 'supervisor' ? 'active' : ''}" data-role="supervisor" onclick="window.adminTableFilterRole('${tId}', 'supervisor')"><i class="fa-solid fa-user-tie"></i> Supervisor</span>
        </div>
      `;
    }
    if (type === 'transfer') {
      return `
        <div class="admin-filter-list" id="${tId}-transfer-pills">
          <span class="role-pill-chip ${activeStatusFilter === 'all' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'all')"><i class="fa-solid fa-list-check"></i> All Requests</span>
          <span class="role-pill-chip ${activeStatusFilter === 'pending' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'pending')"><i class="fa-solid fa-clock"></i> Pending</span>
          <span class="role-pill-chip ${activeStatusFilter === 'approved' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'approved')"><i class="fa-solid fa-circle-check"></i> Approved</span>
          <span class="role-pill-chip ${activeStatusFilter === 'rejected' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'rejected')"><i class="fa-solid fa-circle-xmark"></i> Rejected</span>
        </div>
      `;
    }
    if (type === 'industry') {
      return `
        <div class="admin-filter-list" id="${tId}-industry-pills">
          <span class="role-pill-chip ${activeStatusFilter === 'all' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'all')"><i class="fa-solid fa-building"></i> All Partner Industries</span>
          <span class="role-pill-chip ${activeStatusFilter === 'active' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'active')"><i class="fa-solid fa-circle-check"></i> Active MOA</span>
          <span class="role-pill-chip ${activeStatusFilter === 'expired' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'expired')"><i class="fa-solid fa-triangle-exclamation"></i> Expired MOA</span>
        </div>
      `;
    }
    if (type === 'dtr') {
      return `
        <div class="admin-filter-list" id="${tId}-dtr-pills">
          <span class="role-pill-chip ${activeStatusFilter === 'all' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'all')"><i class="fa-solid fa-clipboard-user"></i> All DTR Records</span>
          <span class="role-pill-chip ${activeStatusFilter === 'approved' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'approved')"><i class="fa-solid fa-circle-check"></i> Approved</span>
          <span class="role-pill-chip ${activeStatusFilter === 'pending' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'pending')"><i class="fa-solid fa-clock"></i> Pending Review</span>
        </div>
      `;
    }
    if (type === 'evaluation') {
      return `
        <div class="admin-filter-list" id="${tId}-eval-pills">
          <span class="role-pill-chip ${activeStatusFilter === 'all' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'all')"><i class="fa-solid fa-star"></i> All Evaluations</span>
          <span class="role-pill-chip ${activeStatusFilter === 'evaluated' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'evaluated')"><i class="fa-solid fa-circle-check"></i> Completed</span>
          <span class="role-pill-chip ${activeStatusFilter === 'pending' ? 'active' : ''}" onclick="window.adminTableFilterStatus('${tId}', 'pending')"><i class="fa-solid fa-clock"></i> Pending</span>
        </div>
      `;
    }
    if (type === 'academic') {
      return '';
    }
    if (filterList && filterList.length) {
      return `<div class="admin-filter-list">${filterList.map(item => `<span class="admin-filter-chip">${escapeHtml(item)}</span>`).join('')}</div>`;
    }
    return '';
  };

  const uniqueAcademicStrands = [];
  if (entityType === 'academic') {
    const strandCodesSet = new Set();
    rows.forEach(r => {
      const acad = r._academic || {};
      const code = String(acad.strandCode || r[0] || '').trim();
      if (code && !strandCodesSet.has(code.toUpperCase())) {
        strandCodesSet.add(code.toUpperCase());
        uniqueAcademicStrands.push(code);
      }
    });
    try {
      const rawLocal = localStorage.getItem('capstone_local_academic') || localStorage.getItem('academic') || localStorage.getItem('capstone_academic') || '[]';
      const cached = JSON.parse(rawLocal);
      if (Array.isArray(cached)) {
        cached.forEach(a => {
          const code = String(a.strandCode || a.strand_code || '').trim();
          if (code && !strandCodesSet.has(code.toUpperCase())) {
            strandCodesSet.add(code.toUpperCase());
            uniqueAcademicStrands.push(code);
          }
        });
      }
    } catch (e) {}
    uniqueAcademicStrands.sort((a, b) => a.localeCompare(b));
  }
  const activeStrandFilter = (window.__adminActiveStrandFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_strand_filter') : null) || 'all').trim();

  return `
    <section class="admin-panel-card admin-table-card">
      <div class="admin-panel-head">
        <div>
          <strong>${escapeHtml(sectionName)}</strong>
          <p class="admin-muted">Modern table with search, filters, sort, pagination, and export actions.</p>
        </div>
        <div class="admin-pill">Interactive</div>
      </div>
      <div class="admin-toolbar">
        ${entityType !== 'report' ? `
          <input type="text" id="${tableId}-search" placeholder="${entityType === 'academic' ? 'Search strand or section...' : 'Search entries...'}" oninput="${entityType === 'academic' ? `window.adminAcademicTableSearch ? window.adminAcademicTableSearch('${tableId}', this.value) : window.adminTableRefresh('${tableId}', 1)` : `window.adminTableRefresh('${tableId}', 1)`}" />
          <select id="${tableId}-school-year-filter" class="admin-role-select admin-year-select" data-sy-scope="${escapeHtml(syScopeKey)}" onchange="window.adminTableFilterSchoolYear('${tableId}', this.value)" title="Filter by School Year" style="min-width: 145px; font-weight: 600;">
            ${syOptionsHtml}
          </select>
        ` : ''}
        ${entityType === 'user' ? `
          <select id="${tableId}-role-filter" class="admin-role-select" onchange="window.adminTableFilterRole('${tableId}', this.value)" title="Select Role" style="min-width: 115px;">
            <option value="all" ${activeUserRole === 'all' ? 'selected' : ''}>All Roles</option>
            <option value="student" ${activeUserRole === 'student' ? 'selected' : ''}>Student</option>
            <option value="teacher" ${activeUserRole === 'teacher' ? 'selected' : ''}>Teacher Adviser</option>
            <option value="monitor" ${activeUserRole === 'monitor' ? 'selected' : ''}>Teacher Monitor</option>
            <option value="supervisor" ${activeUserRole === 'supervisor' ? 'selected' : ''}>Supervisor</option>
          </select>
        ` : (entityType === 'academic' ? `
          <select id="${tableId}-strand-filter" class="admin-role-select" onchange="window.adminAcademicTableSearch ? window.adminAcademicTableSearch('${tableId}') : window.adminTableFilterStrand('${tableId}', this.value)" style="min-width: 130px; font-weight: 600;">
            <option value="all" ${activeStrandFilter.toLowerCase() === 'all' ? 'selected' : ''}>All Strands</option>
            ${uniqueAcademicStrands.map(sCode => {
              const isSelected = activeStrandFilter.toLowerCase() === sCode.toLowerCase();
              return `<option value="${escapeHtml(sCode)}" ${isSelected ? 'selected' : ''}>${escapeHtml(sCode)}</option>`;
            }).join('')}
          </select>
          <select id="${tableId}-status-filter" onchange="window.adminAcademicTableFilterStatus ? window.adminAcademicTableFilterStatus('${tableId}', this.value) : window.adminTableRefresh('${tableId}', 1)">
            <option value="all">All status</option>
            <option value="active">ACTIVE</option>
            <option value="inactive">INACTIVE</option>
          </select>
        ` : '')}
        ${entityType !== 'academic' ? `
          <select id="${tableId}-status-filter" class="admin-status-select" data-status-scope="${escapeHtml(syScopeKey)}" onchange="window.adminTableFilterStatus('${tableId}', this.value)">
            ${getAdminStatusFilterOptions(entityType).map(opt => `<option value="${escapeHtml(opt.value)}" ${activeStatusFilter === opt.value ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`).join('')}
          </select>
          <select id="${tableId}-sort-filter" onchange="window.adminTableRefresh('${tableId}', 1)"><option value="newest">Newest</option><option value="oldest">Oldest</option></select>
        ` : ''}
        <div class="admin-actions-inline">
          <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminExportTablePDF ? window.adminExportTablePDF(this) : null" data-admin-action="export-pdf" data-table-id="${tableId}" data-modal-title="Export PDF"><i class="fa-solid fa-file-pdf"></i> Export PDF</button>
          <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminExportTableExcel ? window.adminExportTableExcel(this) : null" data-admin-action="export-excel" data-table-id="${tableId}" data-modal-title="Export Excel"><i class="fa-solid fa-file-excel"></i> Export Excel</button>
          <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminPrintTable ? window.adminPrintTable(this) : null" data-admin-action="print-table" data-table-id="${tableId}" data-modal-title="Print Table"><i class="fa-solid fa-print"></i> Print</button>
        </div>
      </div>
      ${renderFilterPills(tableId, entityType, filters)}
      ${entityType === 'user' ? `
        <div class="admin-bulk-toolbar" id="${tableId}-bulk-bar" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin: 10px 0; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:14px; font-weight:600; color:#475569;" id="${tableId}-selected-count">0 user(s) selected</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="admin-btn admin-btn-primary" style="background:#10b981; border-color:#10b981; font-size:13.5px; padding:5px 12px; display:inline-flex; align-items:center; gap:5px;" onclick="window.adminBulkUpdateUserStatus('${tableId}', 'active')"><i class="fa-solid fa-user-check"></i> Activate Selected</button>
            <button type="button" class="admin-btn admin-btn-warning" style="background:#f59e0b; border-color:#f59e0b; color:#fff; font-size:13.5px; padding:5px 12px; display:inline-flex; align-items:center; gap:5px;" onclick="window.adminBulkUpdateUserStatus('${tableId}', 'inactive')"><i class="fa-solid fa-user-slash"></i> Deactivate Selected</button>
            <button type="button" class="admin-btn admin-btn-secondary" style="font-size:13.5px; padding:5px 12px; display:inline-flex; align-items:center; gap:5px;" onclick="window.adminBulkExportUsers('${tableId}')"><i class="fa-solid fa-file-export"></i> Export Selected</button>
            <button type="button" class="admin-btn admin-btn-danger" id="${tableId}-bulk-delete-btn" style="background:#dc2626; border-color:#dc2626; color:#fff; font-size:13.5px; padding:5px 12px; display:inline-flex; align-items:center; gap:5px;" onclick="window.adminBulkDeleteSelected('${tableId}')"><i class="fa-solid fa-trash-can"></i> Delete Selected</button>
          </div>
        </div>
      ` : ''}
      <div class="admin-table-wrap" style="width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; box-sizing: border-box;">
        <table style="width: 100%; min-width: 100%; table-layout: auto;">
          <thead><tr>${entityType === 'user' ? `<th style="width: 44px; text-align: center;"><input type="checkbox" onchange="window.adminToggleSelectAllUsers('${tableId}', this.checked)" title="Select all users" /></th>` : ''}${(entityType === 'academic' ? ['Strand / Section', 'Strand full name / Teacher', 'School year', 'Required hours', 'Students', 'Status', 'Action'] : (entityType === 'user' ? ['USER INFORMATION', 'ROLE', 'EMAIL', 'USERNAME', 'STATUS', 'ACTION'] : columns)).map(col => `<th>${escapeHtml(col)}</th>`).join('')}</tr></thead>
          <tbody id="${tableId}">
            ${entityType === 'academic' ? (() => {
              let activeAdviserKeys = null;
              try {
                const rawCachedUsers = typeof localStorage !== 'undefined' ? localStorage.getItem('capstone_users') : null;
                if (rawCachedUsers) {
                  const parsedUsers = JSON.parse(rawCachedUsers);
                  if (Array.isArray(parsedUsers) && parsedUsers.length > 0) {
                    const keySet = new Set();
                    parsedUsers.forEach((u) => {
                      if (!u) return;
                      const r = String(u.role || '').trim().toLowerCase();
                      const sr = String(u.subRole || u.sub_role || '').trim().toLowerCase();
                      const st = String(u.status || 'active').trim().toLowerCase();
                      if (st === 'active' && ['teacher', 'adviser', 'teacher_adviser'].includes(r) && sr !== 'monitor') {
                        const fn = String(u.fullName || u.full_name || '').trim().toLowerCase();
                        const un = String(u.username || '').trim().toLowerCase();
                        if (fn) keySet.add(fn);
                        if (un) keySet.add(un);
                      }
                    });
                    activeAdviserKeys = keySet;
                  }
                }
              } catch (e) {}

              const strandMap = new Map();
              rows.forEach((r, rIdx) => {
                const acad = r._academic || {};
                const code = String(acad.strandCode || r[0] || 'TVL-ICT').trim();
                const name = String(acad.strandName || r[1] || code).trim();
                const secName = String(acad.sectionName || r[2] || '').trim();
                const sy = String(acad.schoolYear || r[3] || '2026-2027').trim();
                const hrs = parseInt(acad.requiredHours || r[4] || 80, 10);
                const st = String(acad.status || r[5] || 'active').trim();
                let teacher = String(acad.teacherName || '').trim();
                if (teacher && activeAdviserKeys && !activeAdviserKeys.has(teacher.toLowerCase())) {
                  teacher = '';
                }
                const stCount = parseInt(acad.studentCount || 0, 10);
                const id = acad.id || r._id || (rIdx + 1);

                if (!strandMap.has(code)) {
                  strandMap.set(code, {
                    code,
                    name,
                    sections: []
                  });
                }
                const strandGroup = strandMap.get(code);
                const existingSec = strandGroup.sections.find(s => 
                  s.sectionName.toLowerCase() === secName.toLowerCase() && 
                  s.schoolYear.toLowerCase() === sy.toLowerCase()
                );
                if (existingSec) {
                  if (!existingSec.teacherName && teacher) existingSec.teacherName = teacher;
                  if (stCount > (existingSec.studentCount || 0)) existingSec.studentCount = stCount;
                  if (!existingSec.id && id) existingSec.id = id;
                } else {
                  strandGroup.sections.push({
                    id,
                    code,
                    name,
                    sectionName: secName,
                    schoolYear: sy,
                    requiredHours: hrs,
                    status: st,
                    teacherName: teacher,
                    studentCount: stCount,
                    _row: r
                  });
                }
              });

              const groups = [...strandMap.values()];
              if (!groups.length) {
                return '<tr class="acad-no-records-row"><td colspan="7" style="text-align:center; color:#94a3b8; padding:32px;"><i class="fa-solid fa-folder-open" style="font-size:24px; display:block; margin-bottom:8px;"></i>No academic records found</td></tr>';
              }

              const openStrands = window.__adminOpenStrands = window.__adminOpenStrands || new Set();

              return groups.map(g => {
                const isOpen = openStrands.has(g.code);
                const totalStudents = g.sections.reduce((sum, s) => sum + (s.studentCount || 0), 0);
                const activeCount = g.sections.filter(s => s.status.toLowerCase() === 'active').length;
                const uSys = [...new Set(g.sections.map(s => s.schoolYear))];
                const dispSy = uSys.length === 1 ? uSys[0] : 'Mixed';
                const uHours = [...new Set(g.sections.map(s => s.requiredHours))];
                const dispHours = uHours.length === 1 ? `${uHours[0]}h` : 'Mixed';

                const parentRowHtml = `
                  <tr class="strand-row ${isOpen ? 'open' : ''}" data-strand="${escapeHtml(g.code)}" data-strand-name="${escapeHtml(g.name)}" onclick="window.adminToggleAcademicStrand(this, '${tableId}', '${escapeHtml(g.code)}')">
                    <td>
                      <span class="chev-icon-wrap"><i class="fa-solid fa-chevron-right"></i></span>
                      <span class="acad-strand-badge"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(g.code)}</span>
                      <span class="acad-count-badge">${g.sections.length} section${g.sections.length > 1 ? 's' : ''}</span>
                    </td>
                    <td><strong class="acad-strand-title">${escapeHtml(g.name)}</strong></td>
                    <td><span class="acad-meta-text"><i class="fa-regular fa-calendar"></i> ${escapeHtml(dispSy)}</span></td>
                    <td><span class="acad-hours-badge"><i class="fa-regular fa-clock"></i> ${escapeHtml(dispHours)}</span></td>
                    <td><strong>${totalStudents}</strong> student${totalStudents === 1 ? '' : 's'}</td>
                    <td><span class="admin-status-badge ${activeCount > 0 ? 'active' : 'inactive'}">${activeCount} active</span></td>
                    <td style="text-align: right;">
                      <div class="admin-row-actions" style="justify-content: flex-end;" onclick="event.stopPropagation()">
                        <button class="admin-btn admin-btn-primary" type="button" data-admin-action="add-section-for-strand" data-strand-code="${escapeHtml(g.code)}" data-strand-name="${escapeHtml(g.name)}" title="Add Section under ${escapeHtml(g.code)}">
                          <i class="fa-solid fa-plus"></i> Section
                        </button>
                        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="edit-strand" data-strand-code="${escapeHtml(g.code)}" data-strand-name="${escapeHtml(g.name)}" title="Edit Strand ${escapeHtml(g.code)}">
                          <i class="fa-solid fa-pen-to-square"></i> Edit Strand
                        </button>
                      </div>
                    </td>
                  </tr>
                `;

                const childRowsHtml = g.sections.map(s => {
                  const isActive = s.status.toLowerCase() === 'active';
                  return `
                    <tr class="section-row" data-parent="${escapeHtml(g.code)}" data-section-name="${escapeHtml(s.sectionName)}" data-status="${escapeHtml(s.status.toLowerCase())}" data-teacher="${escapeHtml(s.teacherName)}" data-sy="${escapeHtml(String(s.schoolYear || '').toLowerCase())}" ${isOpen ? '' : 'hidden'}>
                      <td>
                        <span class="acad-section-badge"><i class="fa-solid fa-users-rectangle"></i> ${escapeHtml(s.sectionName)}</span>
                      </td>
                      <td>
                        <span class="teacher-label">Teacher:</span>
                        ${s.teacherName
                          ? `<strong>${escapeHtml(s.teacherName)}</strong>`
                          : `<span style="color:#94a3b8; font-style:italic;">Unassigned</span>`}
                      </td>
                      <td><span class="acad-meta-text">${escapeHtml(s.schoolYear)}</span></td>
                      <td><span class="acad-hours-badge"><i class="fa-regular fa-clock"></i> ${s.requiredHours}h</span></td>
                      <td><span class="acad-count-badge" style="background:#eef2f7; color:#334155; margin-left:0;">${s.studentCount || 0}</span></td>
                      <td><span class="admin-status-badge ${isActive ? 'active' : 'inactive'}">${escapeHtml(s.status.toUpperCase())}</span></td>
                      <td style="text-align: right;">
                        <div class="admin-row-actions" style="justify-content: flex-end;">
                          <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="view-section-students" data-id="${s.id}" data-strand-code="${escapeHtml(g.code)}" data-strand-name="${escapeHtml(g.name)}" data-section-name="${escapeHtml(s.sectionName)}" data-teacher="${escapeHtml(s.teacherName)}" data-hours="${s.requiredHours}" data-sy="${escapeHtml(s.schoolYear)}" title="View Student Advisory List">
                            <i class="fa-solid fa-users"></i> View Students
                          </button>
                          <button class="admin-btn admin-btn-primary" type="button" data-admin-action="edit-academic" data-academic-id="${s.id}" data-strand-code="${escapeHtml(g.code)}" data-strand-name="${escapeHtml(g.name)}" data-section-name="${escapeHtml(s.sectionName)}" data-teacher="${escapeHtml(s.teacherName)}" data-hours="${s.requiredHours}" data-sy="${escapeHtml(s.schoolYear)}" data-status="${escapeHtml(s.status)}" title="Edit Section">
                            <i class="fa-solid fa-pen-to-square"></i>
                          </button>
                          <button class="admin-btn admin-btn-danger" type="button" data-admin-action="delete-academic" data-academic-id="${s.id}" data-strand-code="${escapeHtml(g.code)}" data-section-name="${escapeHtml(s.sectionName)}" title="Delete Section">
                            <i class="fa-solid fa-trash-can"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('');

                return parentRowHtml + childRowsHtml;
              }).join('');
            })() : (() => { let matchedRoleCount = 0; return rows.map((row, rowIndex) => {
              const page = Math.floor(rowIndex / ADMIN_PAGE_SIZE) + 1;
              const uId = row._id || '';
              const uUsername = row[3] || '';
              const rowRole = resolveAdminUserRoleKey(row);
              const rowRoleKey = String(row._user?.sub_role === 'monitor' || row._user?.role === 'monitor' ? 'monitor' : (row._user?.role || row[1] || '')).replace(/<[^>]+>/g, '').toLowerCase().trim();
              const rowSchoolYear = extractAdminRowSchoolYear(row, entityType).toLowerCase();
              let isVisible = page === 1;
              if (entityType === 'user' && activeUserRole !== 'all') {
                const matchesRole = rowRole ? (rowRole === activeUserRole || rowRole.startsWith(activeUserRole) || activeUserRole.startsWith(rowRole)) : false;
                isVisible = matchesRole && (matchedRoleCount < ADMIN_PAGE_SIZE);
                if (matchesRole) matchedRoleCount++;
              }
              return `
                <tr data-admin-row="${rowIndex}" data-row-id="${escapeHtml(String(uId))}" data-admin-status="${escapeHtml(rowStatusValue(row))}"${entityType === 'user' ? ` data-admin-role="${escapeHtml(rowRole)}"` : ''} data-admin-school-year="${escapeHtml(rowSchoolYear)}"${!isVisible ? ' style="display:none"' : ''}>
                  ${entityType === 'user' ? `<td style="width: 44px; text-align: center;"><input type="checkbox" class="admin-user-checkbox" data-user-id="${escapeHtml(String(uId))}" data-username="${escapeHtml(String(uUsername))}" data-name="${escapeHtml(String(row[0] || ''))}" data-email="${escapeHtml(String(row[2] || ''))}" data-role="${escapeHtml(String(row[1] || ''))}" data-role-key="${escapeHtml(rowRoleKey)}" onchange="window.adminUpdateSelectedUserCount('${tableId}')" /></td>` : ''}
                  ${row.map((cell, idx) => {
                    const isLast = idx === row.length - 1;
                    if (isLast) return `<td>${getActionButtons(entityType, row)}</td>`;

                    if (entityType === 'user') {
                      if (idx === 0) {
                        const name = String(cell ?? '').trim();
                        const parts = name.split(/\s+/).filter(Boolean);
                        let monogram = 'U';
                        if (parts.length >= 2) {
                          monogram = (parts[0][0] + parts[1][0]).toUpperCase();
                        } else if (parts.length === 1 && parts[0].length > 0) {
                          monogram = parts[0][0].toUpperCase();
                        }

                        const uObj = row._user || {};
                        const uRole = String(uObj.role || row[1] || '').toLowerCase();
                        const uSubRole = String(uObj.sub_role || uObj.subRole || '').toLowerCase();

                        let subtitle = '';
                        if (uRole.includes('teacher') || uRole.includes('adviser') || uRole.includes('monitor')) {
                          const sec = uObj.sectionAssignment || uObj.section || uObj.advisorySection || '';
                          const isMonitorAccount = uRole.includes('monitor') || uSubRole.includes('monitor');
                          const roleLabel = isMonitorAccount ? 'Teacher Monitor' : 'Teacher Adviser';
                          let compList = [];
                          if (Array.isArray(uObj.companyAssignments)) {
                            compList = uObj.companyAssignments.filter(Boolean);
                          } else {
                            const rawComp = String(uObj.companyAssignment || uObj.company || '').trim();
                            if (rawComp.startsWith('[')) {
                              try {
                                const parsed = JSON.parse(rawComp);
                                if (Array.isArray(parsed)) compList = parsed.map(c => String(c || '').trim()).filter(Boolean);
                              } catch (e) {}
                            } else if (rawComp) {
                              compList = [rawComp];
                            }
                          }
                          const parts = [roleLabel];
                          if (!isMonitorAccount && sec) parts.push(`Section ${escapeHtml(sec)}`);
                          if (compList.length === 1) {
                            parts.push(escapeHtml(compList[0]));
                          } else if (compList.length > 1) {
                            const preview = compList.slice(0, 2).map(escapeHtml).join(', ');
                            parts.push(`${compList.length} Companies (${preview}${compList.length > 2 ? ', ...' : ''})`);
                          }
                          subtitle = parts.join(' &bull; ');
                        } else if (uRole.includes('supervisor')) {
                          const comp = uObj.companyAssignment || uObj.company || '';
                          subtitle = comp ? `Industry Supervisor &bull; ${escapeHtml(comp)}` : 'Industry Supervisor';
                        } else if (uRole.includes('student')) {
                          const strand = uObj.track || uObj.strand || '';
                          const sec = uObj.section || uObj.sectionAssignment || '';
                          const comp = uObj.companyAssignment || uObj.company || 'Not assigned';
                          const strandSec = (strand && sec) ? `${strand} (${sec})` : (strand || sec || 'Student Intern');
                          subtitle = `${escapeHtml(strandSec)} &bull; ${escapeHtml(comp)}`;
                        } else if (uRole.includes('admin')) {
                          subtitle = 'System Administrator';
                        } else {
                          subtitle = escapeHtml(String(row[1] || 'User'));
                        }

                        const userPhoto = uObj.photo || '';
                        const avatarHtml = (userPhoto && (!userPhoto.startsWith('data:image') || userPhoto.length >= 100))
                          ? `<div class="user-monogram-avatar" style="padding:0; overflow:hidden;"><img src="${escapeHtml(userPhoto)}" alt="Avatar" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" /></div>`
                          : `<div class="user-monogram-avatar">${monogram}</div>`;

                        return `<td>
                          <div class="table-user-name-cell">
                            ${avatarHtml}
                            <div class="user-info-text-wrap">
                              <strong class="user-display-name">${escapeHtml(name)}</strong>
                              <span class="user-subtext">${subtitle}</span>
                            </div>
                          </div>
                        </td>`;
                      }

                      if (idx === 1) {
                        const uObj = row._user || {};
                        const rawRole = String(cell ?? '').toLowerCase();
                        let pillHtml = '';
                        if (rawRole.includes('teacher') || rawRole.includes('adviser') || rawRole.includes('monitor')) {
                          const isMonitor = rawRole.includes('monitor') || uObj.sub_role === 'monitor';
                          pillHtml = `<span class="user-role-pill role-pill-teacher">Teacher<br>${isMonitor ? 'Monitor' : 'Adviser'}</span>`;
                        } else if (rawRole.includes('supervisor')) {
                          pillHtml = `<span class="user-role-pill role-pill-supervisor">Supervisor</span>`;
                        } else if (rawRole.includes('admin')) {
                          pillHtml = `<span class="user-role-pill role-pill-admin">Administrator</span>`;
                        } else {
                          pillHtml = `<span class="user-role-pill role-pill-student">Student</span>`;
                        }
                        return `<td>${pillHtml}</td>`;
                      }

                      if (idx === 2) {
                        const emailVal = String(cell ?? '—');
                        return `<td><span class="user-table-email">${escapeHtml(emailVal)}</span></td>`;
                      }

                      if (idx === 3) {
                        const userVal = String(cell ?? '—');
                        return `<td><div class="user-table-username"><strong class="username-at-prefix">@</strong> <span class="username-handle">${escapeHtml(userVal)}</span></div></td>`;
                      }

                      if (idx === 4 || (typeof cell === 'string' && ['active', 'pending', 'inactive', 'suspended', 'disabled', 'operational', 'ready'].includes(String(cell).toLowerCase()))) {
                        const st = String(cell ?? 'Active').trim();
                        const stLower = st.toLowerCase();
                        const isActive = stLower === 'active' || stLower === 'operational' || stLower === 'ready';
                        const isPending = stLower === 'pending' || stLower === 'draft';
                        const pillClass = isActive ? 'status-pill-active' : (isPending ? 'status-pill-pending' : 'status-pill-inactive');
                        const dotClass = isActive ? 'status-dot-active' : (isPending ? 'status-dot-pending' : 'status-dot-inactive');
                        const label = isActive ? 'Active' : (isPending ? 'Pending' : (stLower === 'suspended' ? 'Suspended' : 'Inactive'));
                        return `<td><span class="user-status-pill ${pillClass}"><span class="status-dot ${dotClass}"></span> ${label}</span></td>`;
                      }
                    }

                    const isStatus = typeof cell === 'string' && ADMIN_KNOWN_STATUSES.includes(String(cell).toLowerCase().trim());
                    if (isStatus) return `<td>${getStatusBadge(String(cell))}</td>`;
                    if (cell && typeof cell === 'object' && cell.html) return `<td>${cell.html}</td>`;

                    if (entityType === 'academic') {
                      if (idx === 0) {
                        return `<td><span class="acad-strand-badge"><i class="fa-solid fa-bookmark" style="font-size:12px; color:#182f4c;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 1) {
                        return `<td><strong class="acad-strand-title">${escapeHtml(String(cell ?? ''))}</strong></td>`;
                      }
                      if (idx === 2) {
                        return `<td><span class="acad-section-badge"><i class="fa-solid fa-users-rectangle" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 3) {
                        return `<td><span class="acad-meta-text"><i class="fa-regular fa-calendar" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 4) {
                        return `<td><span class="acad-hours-badge"><i class="fa-regular fa-clock" style="color:#182f4c; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                    }

                    if (entityType === 'transfer') {
                      if (idx === 0) {
                        const name = String(cell ?? '');
                        const initials = name.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'S';
                        return `<td><div class="table-user-name-cell"><div class="table-user-avatar">${initials}</div><div><strong class="user-display-name">${escapeHtml(name)}</strong></div></div></td>`;
                      }
                      if (idx === 1) {
                        return `<td><span class="acad-section-badge"><i class="fa-regular fa-building" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 2) {
                        return `<td><span class="acad-strand-badge"><i class="fa-solid fa-arrow-right-arrow-left" style="color:#182f4c; font-size:12px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 3) {
                        return `<td><span class="acad-meta-text">${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                    }

                    if (entityType === 'industry') {
                      if (idx === 0) {
                        const name = String(cell ?? '');
                        return `<td><div class="table-user-name-cell"><div class="table-user-avatar" style="background: linear-gradient(135deg, #182f4c 0%, #152a45 100%); color:#fff;"><i class="fa-regular fa-building"></i></div><div><strong class="user-display-name">${escapeHtml(name)}</strong></div></div></td>`;
                      }
                      if (idx === 1) {
                        return `<td><span class="acad-strand-badge">${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 2) {
                        return `<td><span class="acad-hours-badge"><i class="fa-solid fa-users" style="color:#182f4c; font-size:12px;"></i> ${escapeHtml(String(cell ?? ''))} Slots</span></td>`;
                      }
                      if (idx === 4) {
                        return `<td><span class="acad-meta-text"><i class="fa-regular fa-user" style="font-size:13px; color:#64748b;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 5) {
                        return `<td><span class="acad-meta-text"><i class="fa-regular fa-envelope" style="font-size:13px; color:#64748b;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 6) {
                        return `<td><span class="acad-meta-text"><i class="fa-solid fa-phone" style="font-size:12px; color:#64748b;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                    }

                    if (entityType === 'dtr') {
                      if (idx === 0) {
                        const name = String(cell ?? '');
                        const initials = name.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'S';
                        return `<td><div class="table-user-name-cell"><div class="table-user-avatar">${initials}</div><div><strong class="user-display-name">${escapeHtml(name)}</strong></div></div></td>`;
                      }
                      if (idx === 1) {
                        return `<td><span class="acad-section-badge"><i class="fa-regular fa-id-card" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 2) {
                        return `<td><span class="acad-meta-text"><i class="fa-regular fa-calendar" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 3) {
                        return `<td><span class="acad-section-badge"><i class="fa-regular fa-building" style="color:#2563eb; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 4) {
                        return `<td><span class="acad-meta-text"><i class="fa-regular fa-clock" style="color:#10b981; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 5) {
                        return `<td><span class="acad-hours-badge"><i class="fa-solid fa-hourglass-half" style="color:#182f4c; font-size:12px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                    }

                    if (entityType === 'evaluation') {
                      if (idx === 0) {
                        const name = String(cell ?? '');
                        const initials = name.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'S';
                        return `<td><div class="table-user-name-cell"><div class="table-user-avatar">${initials}</div><div><strong class="user-display-name">${escapeHtml(name)}</strong></div></div></td>`;
                      }
                      if (idx === 1) {
                        return `<td><span class="acad-section-badge"><i class="fa-regular fa-building" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 2) {
                        return `<td><span class="acad-meta-text"><i class="fa-solid fa-user-tie" style="color:#64748b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                      if (idx === 3) {
                        return `<td><span class="acad-hours-badge"><i class="fa-solid fa-star" style="color:#f59e0b; font-size:13px;"></i> ${escapeHtml(String(cell ?? ''))}</span></td>`;
                      }
                    }

                    return `<td>${escapeHtml(String(cell ?? ''))}</td>`;
                  }).join('')}
                </tr>
              `;
            }).join(''); })()}
          </tbody>
        </table>
      </div>
      <div class="admin-pagination">
        <span>Showing <b id="${tableId}-from">${effectiveTotalRows ? 1 : 0}</b> to <b id="${tableId}-to">${Math.min(effectiveTotalRows, ADMIN_PAGE_SIZE)}</b> of <b id="${tableId}-total">${effectiveTotalRows}</b></span>
        <div class="admin-pagination-actions">
          <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminTablePage('${tableId}', 1)" id="${tableId}-prev" ${totalPages <= 1 ? 'disabled' : ''}>&lsaquo;</button>
          <div id="${tableId}-pages" style="display:inline-flex;gap:6px;">${pageLinks.join('')}</div>
          <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminTablePage('${tableId}', ${totalPages})" id="${tableId}-next" ${totalPages <= 1 ? 'disabled' : ''}>&rsaquo;</button>
        </div>
      </div>
    </section>
  `;
}

const adminTablePages = {};

export function adminTablePage(tableId, page) {
  adminTablePages[tableId] = page;
  adminTableRefresh(tableId);
}
if (typeof window !== 'undefined') {
  window.adminTablePage = adminTablePage;
}


/* ==========================================================================
   ACADEMIC SETUP GROUPED ACCORDION CONTROLS
   ========================================================================== */

export function adminToggleAcademicStrand(rowEl, tableId, strandCode) {
  if (typeof document === 'undefined') return;
  const table = document.getElementById(tableId);
  if (!table) return;

  const openSet = window.__adminOpenStrands = window.__adminOpenStrands || new Set();
  const isOpen = openSet.has(strandCode);

  if (isOpen) {
    openSet.delete(strandCode);
  } else {
    openSet.add(strandCode);
  }

  const pRow = rowEl || table.querySelector(`tr.strand-row[data-strand="${CSS.escape(strandCode)}"]`);
  if (pRow) pRow.classList.toggle('open', !isOpen);

  table.querySelectorAll(`tr.section-row[data-parent="${CSS.escape(strandCode)}"]`).forEach(r => {
    r.hidden = isOpen;
  });
}

export function adminAcademicExpandAll(tableId) {
  if (typeof document === 'undefined') return;
  const table = document.getElementById(tableId);
  if (!table) return;

  const openSet = window.__adminOpenStrands = window.__adminOpenStrands || new Set();
  table.querySelectorAll('tr.strand-row').forEach(r => {
    const code = r.dataset.strand;
    if (code) openSet.add(code);
    r.classList.add('open');
  });

  table.querySelectorAll('tr.section-row').forEach(r => {
    r.hidden = false;
  });
}

export function adminAcademicCollapseAll(tableId) {
  if (typeof document === 'undefined') return;
  const table = document.getElementById(tableId);
  if (!table) return;

  const openSet = window.__adminOpenStrands = window.__adminOpenStrands || new Set();
  openSet.clear();

  table.querySelectorAll('tr.strand-row').forEach(r => {
    r.classList.remove('open');
  });

  table.querySelectorAll('tr.section-row').forEach(r => {
    r.hidden = true;
  });
}

export function adminAcademicTableSearch(tableId, rawQuery = '') {
  if (typeof document === 'undefined') return;
  const table = document.getElementById(tableId);
  if (!table) return;

  const card = table.closest('.admin-table-card') || table.closest('.admin-panel-card');
  const searchInput = card?.querySelector('.admin-toolbar input[type="text"]');
  const q = String(rawQuery !== '' ? rawQuery : (searchInput?.value || '')).trim().toLowerCase();

  const statusFilterEl = document.getElementById(`${tableId}-status-filter`);
  const statusFilter = (statusFilterEl?.value || 'all').toLowerCase();
  const strandFilterEl = document.getElementById(`${tableId}-strand-filter`);
  const strandFilter = (strandFilterEl?.value || 'all').toLowerCase();
  const syFilterEl = document.getElementById(`${tableId}-school-year-filter`);
  const syFilter = (syFilterEl?.value || 'all').toLowerCase();
  window.__adminActiveStrandFilter = strandFilter;
  try {
    sessionStorage.setItem('capstone_admin_strand_filter', strandFilter);
  } catch (e) {}

  const openSet = window.__adminOpenStrands = window.__adminOpenStrands || new Set();

  const parentRows = Array.from(table.querySelectorAll('tr.strand-row'));
  let visibleGroups = 0;

  parentRows.forEach(pRow => {
    const strandCode = (pRow.dataset.strand || '').toLowerCase();
    const strandName = (pRow.dataset.strandName || '').toLowerCase();
    const childRows = Array.from(table.querySelectorAll(`tr.section-row[data-parent="${CSS.escape(pRow.dataset.strand || '')}"]`));

    // Check strand filter
    if (strandFilter !== 'all' && !strandCode.includes(strandFilter) && !strandFilter.includes(strandCode)) {
      pRow.style.display = 'none';
      childRows.forEach(cr => { cr.hidden = true; cr.style.display = 'none'; });
      return;
    }

    let matchingChildren = 0;
    childRows.forEach(cRow => {
      const secName = (cRow.dataset.sectionName || '').toLowerCase();
      const teacher = (cRow.dataset.teacher || '').toLowerCase();
      const status = (cRow.dataset.status || '').toLowerCase();
      const cSy = (cRow.dataset.sy || '').toLowerCase();

      const matchStatus = statusFilter === 'all' || status === statusFilter;
      const matchSy = syFilter === 'all' || matchesYearFilter(syFilter, cSy);
      const matchSearch = !q || strandCode.includes(q) || strandName.includes(q) || secName.includes(q) || teacher.includes(q) || cSy.includes(q);

      if (matchStatus && matchSy && matchSearch) {
        cRow.style.display = '';
        matchingChildren++;
      } else {
        cRow.style.display = 'none';
      }
    });

    const strandMatches = !q || strandCode.includes(q) || strandName.includes(q);
    const hasVisibleChildren = matchingChildren > 0;

    if (hasVisibleChildren || (strandMatches && statusFilter === 'all' && syFilter === 'all')) {
      pRow.style.display = '';
      visibleGroups++;
      // If user is searching, auto-expand matching strand
      if (q) {
        pRow.classList.add('open');
        childRows.forEach(cr => {
          if (cr.style.display !== 'none') cr.hidden = false;
        });
      } else {
        const isOpen = openSet.has(pRow.dataset.strand);
        pRow.classList.toggle('open', isOpen);
        childRows.forEach(cr => {
          if (cr.style.display !== 'none') cr.hidden = !isOpen;
        });
      }
    } else {
      pRow.style.display = 'none';
      childRows.forEach(cr => { cr.hidden = true; });
    }
  });

  const emptyMsg = table.querySelector('.acad-no-records-row');
  if (visibleGroups === 0) {
    if (!emptyMsg) {
      const tr = document.createElement('tr');
      tr.className = 'acad-no-records-row';
      tr.innerHTML = '<td colspan="7" style="text-align:center; padding:32px; color:#94a3b8;"><i class="fa-solid fa-folder-open" style="font-size:24px; display:block; margin-bottom:8px;"></i>No matching strands or sections found</td>';
      table.appendChild(tr);
    }
  } else if (emptyMsg) {
    emptyMsg.remove();
  }
}

export function adminAcademicTableFilterStatus(tableId, status) {
  adminAcademicTableSearch(tableId);
}

export function adminTableRefresh(tableId, targetPage = null) {
  if (typeof document === 'undefined') return;
  const table = document.getElementById(tableId);
  if (!table) return;

  if (table.querySelector('tr.strand-row')) {
    const card = table.closest('.admin-table-card') || table.closest('.admin-panel-card');
    const searchEl = card?.querySelector('.admin-toolbar input[type="text"]');
    adminAcademicTableSearch(tableId, searchEl?.value || '');
    return;
  }
  const card = table.closest('.admin-table-card') || table.closest('.admin-panel-card');
  if (!card) return;
  const toolbarSelects = Array.from(card.querySelectorAll('.admin-toolbar select'));
  const searchEl = card.querySelector('.admin-toolbar input[type="text"]');
  const query = (searchEl?.value || '').trim().toLowerCase();

  const roleSelect = document.getElementById(`${tableId}-role-filter`);
  let roleVal = (roleSelect ? roleSelect.value : (window.__adminActiveRoleFilter || 'all')).toLowerCase().trim();
  if (!roleVal || roleVal === 'admin') roleVal = 'all';
  if (roleSelect && roleSelect.value !== roleVal) roleSelect.value = roleVal;

  const sySelect = document.getElementById(`${tableId}-school-year-filter`);
  const syVal = (sySelect?.value || 'all').toLowerCase();

  const strandSelect = document.getElementById(`${tableId}-strand-filter`);
  const strandVal = (strandSelect?.value || 'all').toLowerCase();

  const statusSelect = document.getElementById(`${tableId}-status-filter`)
    || toolbarSelects.find(s => !s.classList.contains('admin-role-select') && !s.classList.contains('admin-year-select') && Array.from(s.options).some(o => ['all', 'all status', 'active', 'pending'].includes(o.value.toLowerCase())));
  const status = (statusSelect?.value || 'all').toLowerCase().trim();

  const sortSelect = toolbarSelects.find(s => Array.from(s.options).some(o => o.value === 'newest' || o.value === 'oldest'));
  const sort = sortSelect?.value || 'newest';

  const rows = Array.from(table.querySelectorAll('tr[data-admin-row]'));

  let matched = rows.filter((row) => {
    const text = row.textContent.toLowerCase();
    const st = (row.dataset.adminStatus || '').toLowerCase();
    const ro = (row.dataset.adminRole || '').toLowerCase();
    const rowSy = (row.dataset.adminSchoolYear || '').toLowerCase();

    const okText = !query || text.includes(query);
    const okStatus = !statusSelect || matchesAdminStatusFilter(st, status);
    const okRole = !roleSelect || roleVal === 'all' || roleVal === 'all roles' || (ro ? (ro === roleVal || ro.startsWith(roleVal) || roleVal.startsWith(ro)) : false);
    const okStrand = !strandSelect || strandVal === 'all' || text.includes(strandVal);

    let okSy = true;
    if (sySelect && syVal !== 'all') {
      if (roleSelect) {
        if (ro === 'student') {
          okSy = matchesYearFilter(syVal, rowSy || '2026-2027');
        } else {
          okSy = (!rowSy || matchesYearFilter(syVal, rowSy));
        }
      } else {
        okSy = matchesYearFilter(syVal, rowSy);
      }
    }

    return okText && okStatus && okRole && okStrand && okSy;
  });
  if (sort === 'oldest') matched = [...matched].reverse();

  if (targetPage !== null) {
    adminTablePages[tableId] = targetPage;
  }
  const totalPages = Math.max(1, Math.ceil(matched.length / ADMIN_PAGE_SIZE));
  let page = Number(adminTablePages[tableId]) || 1;
  if (page > totalPages) page = totalPages;

  rows.forEach((row) => { row.style.display = 'none'; });
  matched.forEach((row, i) => {
    if (Math.floor(i / ADMIN_PAGE_SIZE) === page - 1) row.style.display = '';
  });

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  };
  setText(`${tableId}-from`, matched.length ? (page - 1) * ADMIN_PAGE_SIZE + 1 : 0);
  setText(`${tableId}-to`, Math.min(matched.length, page * ADMIN_PAGE_SIZE));
  setText(`${tableId}-total`, matched.length);

  const pagesBox = document.getElementById(`${tableId}-pages`);
  if (pagesBox) {
    pagesBox.innerHTML = Array.from({ length: totalPages }, (_, i) => {
      const p = i + 1;
      return `<button class="admin-btn ${p === page ? 'admin-btn-primary' : 'admin-btn-secondary'}" type="button" onclick="window.adminTablePage('${tableId}', ${p})">${p}</button>`;
    }).join('');
  }
  const prev = document.getElementById(`${tableId}-prev`);
  const next = document.getElementById(`${tableId}-next`);
  if (prev) prev.disabled = page <= 1;
  if (next) next.disabled = page >= totalPages;
}

export function adminTableInit(tableId) {
  const rawActiveRole = window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null);
  const activeRole = rawActiveRole && rawActiveRole.toLowerCase().trim() === 'admin' ? 'all' : rawActiveRole;
  if (activeRole && activeRole !== 'all' && document.getElementById(`${tableId}-role-filter`)) {
    adminTableFilterRole(tableId, activeRole);
  } else {
    adminTableRefresh(tableId);
  }
}

export function adminTableFilterRole(tableId, role) {
  const rawRole = (role || 'all').toLowerCase().trim();
  const normRole = rawRole === 'admin' ? 'all' : rawRole;
  window.__adminActiveRoleFilter = normRole;
  try {
    sessionStorage.setItem('capstone_admin_user_role_filter', normRole);
  } catch (e) {}
  const select = document.getElementById(`${tableId}-role-filter`);
  if (select) {
    select.value = normRole;
  }
  const pillsContainer = document.getElementById(`${tableId}-role-pills`);
  if (pillsContainer) {
    const chips = pillsContainer.querySelectorAll('.role-pill-chip');
    chips.forEach(chip => {
      const chipRole = chip.getAttribute('data-role') || '';
      if (chipRole) {
        chip.classList.toggle('active', chipRole === normRole);
      } else {
        const clickAttr = chip.getAttribute('onclick') || '';
        const isMatch = clickAttr.toLowerCase().includes(`'${normRole}'`) || clickAttr.toLowerCase().includes(`"${normRole}"`);
        chip.classList.toggle('active', isMatch);
      }
    });
  }
  adminTablePages[tableId] = 1;
  adminTableRefresh(tableId, 1);
}

export function adminTableFilterSchoolYear(tableId, sy) {
  const normSy = (sy || 'all').toLowerCase().trim();
  const select = document.getElementById(`${tableId}-school-year-filter`);
  if (select) {
    select.value = normSy;
    const scopeKey = select.dataset.syScope;
    if (scopeKey && typeof window !== 'undefined') {
      window.__adminActiveSyBySection = window.__adminActiveSyBySection || {};
      window.__adminActiveSyBySection[scopeKey] = normSy;
    }
  }
  const table = document.getElementById(tableId);
  if (table && table.querySelector('tr.strand-row') && typeof window.adminAcademicTableSearch === 'function') {
    window.adminAcademicTableSearch(tableId);
    return;
  }
  adminTablePages[tableId] = 1;
  adminTableRefresh(tableId, 1);
}

export function adminTableFilterStrand(tableId, strand) {
  const normStrand = (strand || 'all').toLowerCase().trim();
  window.__adminActiveStrandFilter = normStrand;
  try {
    sessionStorage.setItem('capstone_admin_strand_filter', normStrand);
  } catch (e) {}
  const select = document.getElementById(`${tableId}-strand-filter`);
  if (select) {
    let matched = false;
    for (let i = 0; i < select.options.length; i++) {
      if (select.options[i].value.toLowerCase() === normStrand) {
        select.selectedIndex = i;
        matched = true;
        break;
      }
    }
    if (!matched && normStrand === 'all') {
      select.value = 'all';
    }
  }
  if (typeof window.adminAcademicTableSearch === 'function') {
    window.adminAcademicTableSearch(tableId);
  } else {
    adminTablePages[tableId] = 1;
    adminTableRefresh(tableId, 1);
  }
}

export function adminRefreshAcademicStrandFilter(tableId = 'table-academic-records') {
  if (typeof document === 'undefined') return;
  const select = (tableId && document.getElementById(`${tableId}-strand-filter`)) || 
                 document.querySelector('select[id$="-strand-filter"]');
  if (!select) return;

  const currentSelection = (select.value || window.__adminActiveStrandFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_strand_filter') : '') || 'all').trim().toLowerCase();

  const strandsSet = new Set();
  const uniqueList = [];

  const addStrand = (raw) => {
    const code = String(raw || '').trim();
    if (code && !strandsSet.has(code.toUpperCase())) {
      strandsSet.add(code.toUpperCase());
      uniqueList.push(code);
    }
  };

  // 1. Gather from table rows in DOM
  const effectiveTableId = (tableId && document.getElementById(tableId)) ? tableId : select.id.replace('-strand-filter', '');
  const table = document.getElementById(effectiveTableId) || select.closest('.admin-panel-card')?.querySelector('tbody');
  if (table) {
    const pRows = table.querySelectorAll('tr.strand-row');
    pRows.forEach(row => {
      addStrand(row.dataset.strand);
    });
  }

  // 2. Gather from in-memory config
  try {
    const cUser = window.currentUser || {};
    const rows = cUser.config?.sections?.['Academic Setup']?.table?.rows;
    if (Array.isArray(rows)) {
      rows.forEach(r => {
        const acad = r._academic || {};
        addStrand(acad.strandCode || r[0]);
      });
    }
  } catch (e) {}

  // 3. Gather from localStorage
  try {
    const rawLocal = localStorage.getItem('capstone_local_academic') || localStorage.getItem('academic') || localStorage.getItem('capstone_academic') || '[]';
    const cached = JSON.parse(rawLocal);
    if (Array.isArray(cached)) {
      cached.forEach(a => {
        addStrand(a.strandCode || a.strand_code);
      });
    }
  } catch (e) {}

  uniqueList.sort((a, b) => a.localeCompare(b));

  select.innerHTML = `<option value="all">All Strands</option>` + uniqueList.map(s => {
    const isSelected = (currentSelection !== 'all') && (s.toLowerCase() === currentSelection);
    return `<option value="${escapeHtml(s)}" ${isSelected ? 'selected' : ''}>${escapeHtml(s)}</option>`;
  }).join('');

  let matched = false;
  if (currentSelection !== 'all') {
    for (let i = 0; i < select.options.length; i++) {
      if (select.options[i].value.toLowerCase() === currentSelection) {
        select.selectedIndex = i;
        matched = true;
        break;
      }
    }
  }
  if (!matched && currentSelection !== 'all') {
    select.value = 'all';
    window.__adminActiveStrandFilter = 'all';
    try { sessionStorage.setItem('capstone_admin_strand_filter', 'all'); } catch (e) {}
  }
}

export function adminTableFilterStatus(tableId, status) {
  const rawStatus = (status || 'all').toLowerCase().trim();
  const normStatus = (rawStatus === 'all status' || rawStatus === 'all statuses') ? 'all' : rawStatus;
  const table = document.getElementById(tableId);
  const card = table ? table.closest('.admin-table-card') : null;
  if (card) {
    const statusSelect = document.getElementById(`${tableId}-status-filter`)
      || Array.from(card.querySelectorAll('.admin-toolbar select')).find(s => !s.classList.contains('admin-role-select') && !s.classList.contains('admin-year-select') && Array.from(s.options).some(o => ['all', 'all status', 'active', 'pending'].includes(o.value.toLowerCase())));
    if (statusSelect) {
      const hasAllStatusOpt = Array.from(statusSelect.options).some(o => o.value.toLowerCase() === 'all status');
      statusSelect.value = normStatus === 'all' && hasAllStatusOpt ? 'all status' : normStatus;
      const scopeKey = statusSelect.dataset.statusScope;
      if (scopeKey && typeof window !== 'undefined') {
        window.__adminActiveStatusBySection = window.__adminActiveStatusBySection || {};
        window.__adminActiveStatusBySection[scopeKey] = normStatus;
      }
    }
    const pillContainers = card.querySelectorAll('.admin-filter-list');
    pillContainers.forEach(container => {
      const chips = container.querySelectorAll('.role-pill-chip');
      chips.forEach(chip => {
        const clickAttr = chip.getAttribute('onclick') || '';
        const isMatch = clickAttr.toLowerCase().includes(`'${normStatus}'`) || clickAttr.toLowerCase().includes(`"${normStatus}"`);
        chip.classList.toggle('active', isMatch);
      });
    });
  }
  adminTablePages[tableId] = 1;
  adminTableRefresh(tableId, 1);
}

if (typeof window !== 'undefined') {
  window.adminTableRefresh = adminTableRefresh;
  window.adminTableInit = adminTableInit;
  window.adminTableFilterRole = adminTableFilterRole;
  window.adminTableFilterSchoolYear = adminTableFilterSchoolYear;
  window.adminTableFilterStrand = adminTableFilterStrand;
  window.adminRefreshAcademicStrandFilter = adminRefreshAcademicStrandFilter;
  window.adminTableFilterStatus = adminTableFilterStatus;
  window.adminToggleAcademicStrand = adminToggleAcademicStrand;
  window.adminAcademicExpandAll = adminAcademicExpandAll;
  window.adminAcademicCollapseAll = adminAcademicCollapseAll;
  window.adminAcademicTableSearch = adminAcademicTableSearch;
  window.adminAcademicTableFilterStatus = adminAcademicTableFilterStatus;
}

const SECTION_KEY_ALIASES = {
  'academic records': 'Academic Setup',
  'academic setup': 'Academic Setup',
  'academic': 'Academic Setup',
  'evaluation records': 'Performance Evaluation',
  'performance evaluation': 'Performance Evaluation',
  'evaluation': 'Performance Evaluation',
  'evaluations': 'Performance Evaluation',
  'user accounts': 'User Accounts',
  'users': 'User Accounts',
  'partner industries': 'Partner Industries & MOA',
  'partner industries & moa': 'Partner Industries & MOA',
  'partners': 'Partner Industries & MOA',
  'change requests': 'Host Company Change Requests',
  'host company change requests': 'Host Company Change Requests',
  'transfers': 'Host Company Change Requests',
  'reports': 'Reports & Analytics',
  'reports & analytics': 'Reports & Analytics',
  'announcements': 'System Announcements',
  'system announcements': 'System Announcements',
  'audit logs': 'Audit Logs & Maintenance',
  'audit logs & maintenance': 'Audit Logs & Maintenance',
  'audit': 'Audit Logs & Maintenance'
};

function extractFallbackConfigData(sectionTitle, columns = null) {
  const user = (typeof window !== 'undefined' && (window.currentUser || globalThis.currentUser)) || (typeof globalThis !== 'undefined' ? globalThis.currentUser : null);
  if (!user?.config?.sections) return null;
  const normTitle = (sectionTitle || '').toLowerCase().trim();
  const mappedKey = SECTION_KEY_ALIASES[normTitle];
  const secKey = mappedKey || Object.keys(user.config.sections).find(k => {
    const kl = k.toLowerCase();
    return kl === normTitle || kl.includes(normTitle) || normTitle.includes(kl) ||
      (normTitle.split(' ')[0] && kl.startsWith(normTitle.split(' ')[0])) ||
      (kl.split(' ')[0] && normTitle.startsWith(kl.split(' ')[0]));
  });
  const secTable = secKey ? user.config.sections[secKey]?.table : null;
  if (secTable && secTable.columns && secTable.columns.length > 0) {
    const fallbackCols = secTable.columns.filter(c => !['action', 'actions', 'control', 'manage', '#'].includes(c.toLowerCase()));
    const colMap = fallbackCols.map(c => secTable.columns.indexOf(c));
    const fallbackRows = (Array.isArray(secTable.rows) && secTable.rows.length > 0)
      ? secTable.rows.map(r => {
        if (Array.isArray(r)) {
          return colMap.length ? colMap.map(idx => {
            const val = r[idx];
            if (val && typeof val === 'object' && val.html) {
              if (typeof document !== 'undefined') {
                const tmp = document.createElement('div');
                tmp.innerHTML = val.html;
                return tmp.textContent.trim();
              }
              return String(val.html).replace(/<[^>]*>/g, '').trim();
            }
            return String(val ?? '').trim();
          }) : r.map(c => String(c ?? '').trim());
        }
        return [];
      })
      : [];
    return {
      title: secKey || sectionTitle,
      filenamePrefix: (secKey || sectionTitle).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'admin-report',
      columns: fallbackCols.length ? fallbackCols : (columns || ['Record']),
      rows: fallbackRows
    };
  }
  return null;
}

export function getAdminCurrentTableData(buttonOrElement, explicitRoleFilter = null) {
  let table = null;
  let card = null;

  const tableId = buttonOrElement?.getAttribute?.('data-table-id') || buttonOrElement?.dataset?.tableId;
  if (tableId && typeof document !== 'undefined') {
    const tbodyEl = document.getElementById(tableId);
    if (tbodyEl) {
      table = tbodyEl.closest('table');
      card = tbodyEl.closest('.admin-table-card') || tbodyEl.closest('.admin-panel-card');
    }
  }

  if (!card && typeof document !== 'undefined') {
    card = buttonOrElement?.closest?.('.admin-table-card') || 
           buttonOrElement?.closest?.('.admin-panel-card') || 
           document.querySelector('.admin-table-card') || 
           document.querySelector('.admin-panel-card');
  }

  if (!table && typeof document !== 'undefined') {
    table = (buttonOrElement && buttonOrElement.tagName === 'TABLE') ? buttonOrElement :
            (card?.querySelector('table') || 
             document.querySelector('.admin-table-wrap table') || 
             document.querySelector('table'));
  }
  
  let sectionTitle = card?.querySelector('.admin-panel-head strong')?.textContent?.trim() || 
                     (typeof document !== 'undefined' ? document.querySelector('.admin-hero-card h3')?.textContent?.trim() : '') || 
                     'Admin Report';
  
  if (typeof document !== 'undefined') {
    const liveReportTable = document.querySelector('#adminReportLiveContainer table');
    if (liveReportTable && (sectionTitle.toLowerCase().includes('report') || !table || buttonOrElement?.closest?.('#adminReportLiveContainer'))) {
      table = liveReportTable;
      card = liveReportTable.closest('#adminReportLiveContainer') || card;
      const typeVal = document.getElementById('adminReportType')?.value || 'report';
      sectionTitle = `Official Live Report: ${typeVal.replace(/_/g, ' ').toUpperCase()}`;
    }
  }
  
  const defaultPrefix = sectionTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'admin-report';

  if (!table) {
    const fallback = extractFallbackConfigData(sectionTitle);
    if (fallback && fallback.columns && fallback.columns.length > 0) {
      return fallback;
    }
    return {
      title: sectionTitle,
      filenamePrefix: defaultPrefix,
      columns: ['Notice'],
      rows: [['No active data records found on this table.']]
    };
  }

  // 1. Column Headers (filter out Actions / Control columns)
  const ths = Array.from(table.querySelectorAll('thead th'));
  const colIndices = [];
  const columns = [];
  ths.forEach((th, idx) => {
    const text = th.textContent.replace(/\s+/g, ' ').trim();
    if (text && !['action', 'actions', 'control', 'manage', '#'].includes(text.toLowerCase())) {
      colIndices.push(idx);
      columns.push(text);
    }
  });

  // 2. Read active filter and search states (strictly scoped to this card)
  const searchInput = card?.querySelector('.admin-toolbar input[type="text"]');
  const query = (searchInput?.value || '').trim().toLowerCase();

  const tbody = card?.querySelector('tbody') || table.querySelector('tbody');
  const tbodyId = tbody?.id || '';

  const toolbarSelects = card ? Array.from(card.querySelectorAll('.admin-toolbar select')) : [];

  const roleSelect = card?.querySelector(`#${tbodyId}-role-filter`) || card?.querySelector('.admin-role-select:not([id*="strand"])');
  const hasRoleFilter = Boolean(explicitRoleFilter || roleSelect);
  const roleFilter = (explicitRoleFilter || roleSelect?.value || 'all').toLowerCase();

  const strandSelect = card?.querySelector(`#${tbodyId}-strand-filter`);
  const hasStrandFilter = Boolean(strandSelect);
  const strandFilter = (strandSelect?.value || 'all').toLowerCase();

  const statusSelect = (tbodyId ? card?.querySelector(`#${tbodyId}-status-filter`) : null)
    || toolbarSelects.find(s => !s.classList.contains('admin-role-select') && !s.classList.contains('admin-year-select') && Array.from(s.options).some(o => ['all', 'all status', 'all statuses', 'active', 'pending'].includes(o.value.toLowerCase())));
  const hasStatusFilter = Boolean(statusSelect);
  const statusFilter = (statusSelect?.value || 'all').toLowerCase();

  const sortSelect = toolbarSelects.find(s => Array.from(s.options).some(o => o.value === 'newest' || o.value === 'oldest'));
  const sortVal = sortSelect?.value || 'newest';

  // Check if button is clicked on an individual row (single-record export/print)
  const clickedRow = buttonOrElement?.closest?.('tbody tr');
  if (clickedRow) {
    const rowTitle = clickedRow.getAttribute('data-record-title') || 
                     clickedRow.querySelector('.user-display-name, strong, td:first-child')?.textContent?.trim() || 
                     'Record Details';
    let details = [];
    const detailsAttr = clickedRow.getAttribute('data-record-details');
    if (detailsAttr) {
      try { details = JSON.parse(detailsAttr); } catch (e) {}
    }
    if (!details || !details.length) {
      const tds = Array.from(clickedRow.querySelectorAll('td'));
      details = colIndices.map((colIdx, i) => {
        const colName = columns[i] || 'Field';
        const td = tds[colIdx];
        if (!td) return null;
        const clone = td.cloneNode(true);
        clone.querySelectorAll('button, .admin-row-actions, .admin-actions-inline, script, style, .admin-pill, i, svg').forEach(el => el.remove());
        return { label: colName, value: clone.textContent.replace(/\s+/g, ' ').trim() };
      }).filter(Boolean);
    }

    const singleRowData = colIndices.map(colIdx => {
      const td = clickedRow.querySelectorAll('td')[colIdx];
      if (!td) return '';
      const clone = td.cloneNode(true);
      clone.querySelectorAll('button, .admin-row-actions, .admin-actions-inline, script, style, .admin-pill, i, svg').forEach(el => el.remove());
      return clone.textContent.replace(/\s+/g, ' ').trim();
    });

    return {
      title: `${sectionTitle}: ${rowTitle}`,
      filenamePrefix: `${defaultPrefix}-${rowTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 25)}`,
      columns: columns,
      rows: [singleRowData],
      isSingleRow: true,
      singleRecordTitle: rowTitle,
      details: details
    };
  }

  // 3. Filter all matching rows (Toolbar export / print: ALL results in table)
  const allTrs = Array.from(table.querySelectorAll('tbody tr'));
  let matchedTrs = allTrs.filter(tr => {
    if (tr.querySelector('.admin-empty-cell') || tr.classList.contains('admin-empty-row')) return false;
    const text = tr.textContent.toLowerCase();
    const rowStatus = (tr.dataset.adminStatus || '').toLowerCase();
    const rowRole = (tr.dataset.adminRole || '').toLowerCase();

    const matchesQuery = !query || text.includes(query);
    const matchesStatus = !hasStatusFilter || matchesAdminStatusFilter(rowStatus, statusFilter) || (statusFilter !== 'all' && statusFilter !== 'all status' && text.includes(statusFilter));
    const matchesRole = !hasRoleFilter || roleFilter === 'all' || (rowRole ? rowRole.includes(roleFilter) : text.includes(roleFilter));
    const matchesStrand = !hasStrandFilter || strandFilter === 'all' || text.includes(strandFilter);

    return matchesQuery && matchesStatus && matchesRole && matchesStrand;
  });

  if (sortVal === 'oldest') {
    matchedTrs = [...matchedTrs].reverse();
  }

  // 4. Extract clean cell text
  let rows = matchedTrs.map(tr => {
    const tds = Array.from(tr.querySelectorAll('td'));
    return colIndices.map(colIdx => {
      const td = tds[colIdx];
      if (!td) return '';
      const clone = td.cloneNode(true);
      // Remove avatars, initial badges, buttons, actions, and icons that corrupt cell values
      clone.querySelectorAll('button, .admin-row-actions, .admin-actions-inline, script, style, .admin-pill, .table-user-avatar, .admin-avatar-initials, .user-avatar, .avatar-initials, [class*="avatar"], i, svg').forEach(el => el.remove());
      return clone.textContent.replace(/\s+/g, ' ').trim();
    });
  });

  // 5. Fallback if DOM table has 0 rows (e.g. before initial paint or pagination glitch)
  const isLiveReportsTable = Boolean(card?.closest?.('#adminReportLiveContainer') || table?.closest?.('#adminReportLiveContainer'));
  if (rows.length === 0 && !isLiveReportsTable && (!query || query === '')) {
    const fallback = extractFallbackConfigData(sectionTitle, columns);
    if (fallback && fallback.rows.length > 0) {
      return fallback;
    }
  }

  return {
    title: sectionTitle,
    filenamePrefix: defaultPrefix,
    columns,
    rows
  };
}



let reportsDebounceTimer = null;
let reportsLiveDatasetCache = null;
let reportsLiveDatasetFetchedAt = 0;
let reportsInFlightPromise = null;
let reportsRequestSeq = 0;
const REPORTS_CACHE_TTL_MS = 15000;

const STRAND_DESCRIPTION_MAP = {
  tvlict: 'Information & Communications Technology',
  ict: 'Information & Communications Technology',
  stem: 'Science, Technology, Engineering & Mathematics',
  abm: 'Accountancy, Business & Management',
  humss: 'Humanities & Social Sciences',
  gas: 'General Academic Strand',
  tvlhe: 'Home Economics',
  he: 'Home Economics',
  tvlia: 'Industrial Arts',
  ia: 'Industrial Arts',
  tvlafa: 'Agri-Fishery Arts'
};

const GENERIC_PARENT_TRACKS = new Set(['tvl', 'academic', 'acad', 'arts', 'sports']);

export function normalizeReportStrandKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveStudentStrandLabel(student) {
  if (!student || typeof student !== 'object') return '';
  const strand = String(student.strand || '').trim();
  const track = String(student.track || '').trim();
  if (strand && track) {
    const ns = normalizeReportStrandKey(strand);
    const nt = normalizeReportStrandKey(track);
    if (!ns) return track;
    if (ns === nt || ns.includes(nt)) return strand;
    if (nt.includes(ns)) return track;
    if (nt === 'academic' || nt === 'acad') return strand;
    return `${track}-${strand}`;
  }
  return strand || track || '';
}

export function matchesReportStrand(selectedStrand, ...candidates) {
  const normFilter = normalizeReportStrandKey(selectedStrand);
  if (!normFilter || normFilter === 'all') return true;
  const flat = candidates
    .flat()
    .map(c => normalizeReportStrandKey(c))
    .filter(Boolean);
  if (!flat.length) return false;
  return flat.some(normCand => {
    if (normCand === normFilter) return true;
    if (normCand.length >= 2 && normCand.includes(normFilter)) return true;
    if (!GENERIC_PARENT_TRACKS.has(normCand) && normCand.length >= 2 && normFilter.includes(normCand)) return true;
    return false;
  });
}

export function matchesReportSearch(query, ...fields) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const haystack = fields
    .flat()
    .filter(v => v !== null && v !== undefined && String(v).trim() !== '')
    .map(v => String(v).toLowerCase())
    .join(' ');
  return haystack.includes(q);
}

export function invalidateReportsDatasetCache() {
  reportsLiveDatasetCache = null;
  reportsLiveDatasetFetchedAt = 0;
}

function getAdminActorContext() {
  let user = null;
  if (typeof window !== 'undefined' && window.currentUser) {
    user = window.currentUser;
  } else if (typeof sessionStorage !== 'undefined') {
    try { user = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }
  const qs = new URLSearchParams();
  qs.set('actorUsername', user?.username || 'admin');
  qs.set('actorRole', user?.role || 'admin');
  if (user?.id || user?.userId) {
    qs.set('actorId', String(user.id || user.userId));
  }
  return { user, queryString: qs.toString() };
}

function isStudentPlacedRecord(s) {
  const comp = String(s?.company_assignment || s?.companyName || '').trim().toLowerCase();
  return Boolean(comp && comp !== 'unassigned' && comp !== 'none' && comp !== 'not assigned' && comp !== 'null' && comp !== '—');
}

function buildStudentIdentityIndex(students) {
  const byProfileId = new Map();
  const byUserId = new Map();
  const byUsername = new Map();
  const byEmail = new Map();
  const byLrn = new Map();
  const byName = new Map();

  (Array.isArray(students) ? students : []).forEach(s => {
    if (!s) return;
    if (s.id) byProfileId.set(String(s.id), s);
    if (s.user_id) byUserId.set(String(s.user_id), s);
    const uname = String(s.portal_username || s.username || '').trim().toLowerCase();
    if (uname) byUsername.set(uname, s);
    const email = String(s.email || '').trim().toLowerCase();
    if (email) byEmail.set(email, s);
    const lrn = String(s.lrn || '').trim().toLowerCase();
    if (lrn) byLrn.set(lrn, s);
    const name = String(s.full_name || '').trim().toLowerCase();
    if (name) byName.set(name, s);
  });

  const findForRecord = (rec) => {
    if (!rec) return null;
    const sid = rec.student_id ?? rec.studentId;
    if (sid !== null && sid !== undefined && String(sid).trim() !== '') {
      const hit = byProfileId.get(String(sid).trim()) || byUserId.get(String(sid).trim());
      if (hit) return hit;
    }
    const uname = String(rec.username || rec.userId || rec.user_id || rec.studentUsername || '').trim().toLowerCase();
    if (uname) {
      const hit = byUsername.get(uname) || byEmail.get(uname) || byLrn.get(uname) || byName.get(uname);
      if (hit) return hit;
    }
    const lrn = String(rec.lrn || '').trim().toLowerCase();
    if (lrn && byLrn.has(lrn)) return byLrn.get(lrn);
    const sName = String(rec.studentName || rec.student_name || '').trim().toLowerCase();
    if (sName && byName.has(sName)) return byName.get(sName);
    return null;
  };

  return { findForRecord };
}

function studentMatchesRecord(student, rec) {
  if (!student || !rec) return false;
  const sid = student.id ? String(student.id) : '';
  const suid = student.user_id ? String(student.user_id) : '';
  const rSid = (rec.student_id ?? rec.studentId) !== undefined && (rec.student_id ?? rec.studentId) !== null
    ? String(rec.student_id ?? rec.studentId).trim()
    : '';
  if (rSid && ((sid && rSid === sid) || (suid && rSid === suid))) return true;

  const sUser = String(student.portal_username || student.username || '').trim().toLowerCase();
  const sEmail = String(student.email || '').trim().toLowerCase();
  const sLrn = String(student.lrn || '').trim().toLowerCase();
  const sName = String(student.full_name || '').trim().toLowerCase();

  const rUser = String(rec.username || rec.userId || rec.user_id || '').trim().toLowerCase();
  const rSidStr = typeof rec.studentId === 'string' ? rec.studentId.trim().toLowerCase() : '';
  const rLrn = String(rec.lrn || '').trim().toLowerCase();
  const rName = String(rec.studentName || rec.student_name || '').trim().toLowerCase();

  if (sUser && (rUser === sUser || rSidStr === sUser)) return true;
  if (sEmail && (rUser === sEmail || rSidStr === sEmail)) return true;
  if (sLrn && (rLrn === sLrn || rUser === sLrn || rSidStr === sLrn)) return true;
  if (sName && rName === sName) return true;
  return false;
}

function computeStudentRenderedHours(student, dtrs) {
  const matched = (Array.isArray(dtrs) ? dtrs : []).filter(d => {
    const st = String(d?.status || '').trim().toLowerCase();
    if (st === 'absent' || st === 'unexcused') return false;
    return studentMatchesRecord(student, d);
  });
  let total = matched.reduce((sum, d) => sum + (Number(d.hoursRendered ?? d.hours ?? 0) || 0), 0);
  if (total <= 0) {
    total = Number(student?.hoursRendered ?? student?.hours_rendered ?? student?.evaluationChecklist?.hoursRendered ?? 0) || 0;
  }
  return Math.round(total * 100) / 100;
}

function buildReportActionCell(moaPartnerId = null, moaCompName = '') {
  const safeComp = escapeHtml(String(moaCompName || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
  const firstBtn = moaPartnerId
    ? `<button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminViewMoaModal(${Number(moaPartnerId)}, '${safeComp}')"><i class="fa-solid fa-file-contract"></i> MOA</button>`
    : `<button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminViewRecordDetails(this)" title="View Record Details"><i class="fa-solid fa-eye"></i> Details</button>`;
  return {
    html: `<div class="admin-row-actions">
      ${firstBtn}
      <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminExportRowPDF(this)" title="Export Details to PDF"><i class="fa-solid fa-file-pdf"></i> PDF</button>
      <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminExportRowExcel(this)" title="Export Details to Excel"><i class="fa-solid fa-file-excel"></i> Excel</button>
      <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminPrintRowDetails(this)" title="Print Record Details"><i class="fa-solid fa-print"></i> Print</button>
    </div>`
  };
}

function buildStudentIdentityCell(s) {
  const fullName = s.full_name || 'Student';
  const initials = String(fullName).split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'S';
  const sPhoto = s.photo || s.face_photo || '';
  const sAvatarHtml = (sPhoto && (!sPhoto.startsWith('data:image') || sPhoto.length >= 100))
    ? `<div class="table-user-avatar" style="padding:0; overflow:hidden;"><img src="${escapeHtml(sPhoto)}" alt="Avatar" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" /></div>`
    : `<div class="table-user-avatar">${initials}</div>`;
  return {
    html: `<div class="table-user-name-cell">${sAvatarHtml}<div><strong class="user-display-name">${escapeHtml(fullName)}</strong><div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${escapeHtml(s.lrn || '—')}</span></div></div></div>`
  };
}

function formatDtrReportStatus(rawStatus) {
  const raw = String(rawStatus || '').trim();
  if (!raw) return 'Present';
  const low = raw.toLowerCase();
  if (low === 'make-up duty') return 'Make-Up Duty';
  if (low === 'make-up completed') return 'Make-Up Completed';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function buildReportRowsForCategory(reportType, dataset = {}, filters = {}) {
  const rawStudents = Array.isArray(dataset.students) ? dataset.students : [];
  const rawPartners = Array.isArray(dataset.partners) ? dataset.partners : [];
  const rawEvals = Array.isArray(dataset.evals) ? dataset.evals : [];
  const rawFiles = Array.isArray(dataset.files) ? dataset.files : [];
  const rawDtrs = Array.isArray(dataset.dtrs) ? dataset.dtrs : [];
  const rawAcademic = Array.isArray(dataset.academic) ? dataset.academic : [];
  const reqDocCount = Math.max(1, Number(dataset.requiredDocCount) || 8);

  const strandFilter = String(filters.strandFilter || 'all').trim();
  const syFilter = String(filters.syFilter || 'all').trim().toLowerCase();
  const companyFilter = String(filters.companyFilter || 'all').trim().toLowerCase();
  const placementFilter = String(filters.placementFilter || 'all').trim().toLowerCase();
  const searchQuery = String(filters.searchQuery || '').trim().toLowerCase();

  const studentIndex = buildStudentIdentityIndex(rawStudents);

  // Filter datasets cleanly by School Year
  const students = syFilter === 'all'
    ? rawStudents
    : rawStudents.filter(s => matchesYearFilter(syFilter, s.school_year, s.schoolYear, s.created_at));

  const dtrs = syFilter === 'all'
    ? rawDtrs
    : rawDtrs.filter(d => {
        const linked = studentIndex.findForRecord(d);
        return matchesYearFilter(
          syFilter,
          d.schoolYear,
          d.school_year,
          d.date,
          d.shiftDate,
          d.shift_date,
          linked?.school_year,
          linked?.schoolYear,
          d.createdAt
        );
      });

  const files = syFilter === 'all'
    ? rawFiles
    : rawFiles.filter(f => {
        const linked = studentIndex.findForRecord(f);
        return matchesYearFilter(
          syFilter,
          f.schoolYear,
          f.school_year,
          linked?.school_year,
          linked?.schoolYear,
          f.uploaded_at,
          f.uploadedAt,
          f.createdAt
        );
      });

  const evals = syFilter === 'all'
    ? rawEvals
    : rawEvals.filter(e => {
        const linked = studentIndex.findForRecord(e);
        return matchesYearFilter(
          syFilter,
          e.schoolYear,
          e.school_year,
          linked?.school_year,
          linked?.schoolYear,
          e.sealedAt,
          e.updatedAt,
          e.createdAt
        );
      });

  const syDeployedCompanies = new Set(
    students
      .filter(isStudentPlacedRecord)
      .map(s => String(s.company_assignment || '').trim().toLowerCase())
  );

  const partners = syFilter === 'all'
    ? rawPartners
    : rawPartners.filter(p => {
        const compKey = String(p.companyName || p.company_name || p.name || '').trim().toLowerCase();
        return syDeployedCompanies.has(compKey)
          || matchesYearFilter(syFilter, p.schoolYear, p.school_year, p.dateSigned, p.date_signed, p.createdAt, p.created_at);
      });

  // Helper: students filtered by School Year + Strand + Company + Placement
  const matchesStudentBaseFilters = (s) => {
    const strandLabel = resolveStudentStrandLabel(s);
    const comp = String(s.company_assignment || 'unassigned').toLowerCase();
    const isPlaced = isStudentPlacedRecord(s);
    const matchStrand = matchesReportStrand(strandFilter, strandLabel, s.strand, s.track);
    const matchComp = companyFilter === 'all' || comp.includes(companyFilter);
    const matchPlacement = placementFilter === 'all' || (placementFilter === 'assigned' ? isPlaced : !isPlaced);
    return matchStrand && matchComp && matchPlacement;
  };

  const strandFilteredStudents = students.filter(s => matchesReportStrand(strandFilter, resolveStudentStrandLabel(s), s.strand, s.track));

  let columns = [];
  let rowsData = [];
  let sectionHeading = '1. Student Placement & Assignment Roster';
  const normType = String(reportType || 'student_assignment').toLowerCase();

  if (normType === 'student_assignment' || normType === 'roster') {
    sectionHeading = '1. Student Placement & Assignment Roster';
    columns = ['Student Name', 'Strand', 'Assigned Host Partner', 'Teacher Coordinator', 'Academic Status', 'Actions'];

    const filteredStudents = students.filter(s => {
      if (!matchesStudentBaseFilters(s)) return false;
      const strandLabel = resolveStudentStrandLabel(s);
      return matchesReportSearch(
        searchQuery,
        s.full_name, s.lrn, s.email, strandLabel, s.track, s.strand,
        s.section, s.company_assignment, s.teacher_name, s.monitor_name, s.status
      );
    });

    rowsData = filteredStudents.map(s => {
      const strandLabel = resolveStudentStrandLabel(s) || 'Unassigned';
      const adviser = s.teacher_name || s.monitor_name || 'Unassigned';
      const company = isStudentPlacedRecord(s) ? s.company_assignment : 'Unassigned';
      const statusText = s.status || 'Active';
      const isPlaced = isStudentPlacedRecord(s);
      const recordTitle = s.full_name || 'Student Intern';
      const recordDetails = [
        { label: 'Student Intern Name', value: s.full_name || 'Student Intern' },
        { label: 'LRN', value: s.lrn || '—' },
        { label: 'Track / Strand', value: strandLabel },
        { label: 'Section', value: s.section || '—' },
        { label: 'School Year', value: s.school_year || s.schoolYear || '2026-2027' },
        { label: 'Assigned Host Partner', value: company },
        { label: 'Teacher Coordinator', value: adviser },
        { label: 'Deployment Placement', value: isPlaced ? 'Placed & Active' : 'Roster Enrolled (Undeployed)' },
        { label: 'Academic Status', value: statusText },
        { label: 'Email Address', value: s.email || 'N/A' },
        { label: 'Contact Number', value: s.contact_number || 'N/A' },
        { label: 'Home Address', value: s.address || 'N/A' },
        { label: 'Parent / Guardian', value: s.guardian || 'N/A' },
        { label: 'Daily Shift Schedule', value: `${s.shift_start_time || '08:00:00'} (8h standard)` }
      ];

      const rowArr = [
        buildStudentIdentityCell(s),
        { html: `<span class="acad-strand-badge">${escapeHtml(strandLabel)}</span>` },
        company,
        adviser,
        statusText,
        buildReportActionCell()
      ];
      rowArr._statusValue = String(statusText).toLowerCase().trim();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'industry') {
    sectionHeading = '2. Partner Industries & MOA Directory';
    columns = ['Company Name', 'Industry Sector', 'Focal Contact Person', 'Contact Number', 'Email', 'Slot Capacity', 'MOA Status', 'Actions'];

    const filteredPartners = partners.filter(p => {
      const compName = p.companyName || p.company_name || p.name || '';
      const compKey = String(compName).trim().toLowerCase();
      const deployedCount = strandFilteredStudents.filter(s => String(s.company_assignment || '').trim().toLowerCase() === compKey).length;

      if (normalizeReportStrandKey(strandFilter) && normalizeReportStrandKey(strandFilter) !== 'all') {
        const matchesPartnerStrand = matchesReportStrand(strandFilter, p.preferredStrand, p.strand, p.industrySector, p.industryType, p.notes);
        if (deployedCount === 0 && !matchesPartnerStrand) return false;
      }

      const isExp = isPartnerMoaExpired(p.expirationDate || p.expiration_date);
      const rawMoa = normalizeMoaStatusCode(p.moaStatus || p.moa_status, 'active');
      const moaLabel = isExp ? 'Expired' : (rawMoa === 'pending' ? 'Pending' : 'Active');

      return matchesReportSearch(
        searchQuery,
        compName,
        p.industrySector || p.industry_sector || p.industryType,
        p.contactPerson || p.contact_person,
        p.contactNumber || p.contact_number || p.phone,
        p.email,
        p.address || p.worksiteAddress,
        moaLabel
      );
    });

    rowsData = filteredPartners.map(p => {
      const compName = p.companyName || p.company_name || p.name || 'Unnamed Company';
      const compKey = String(compName).trim().toLowerCase();
      const sector = p.industrySector || p.industry_sector || p.industryType || 'Enterprise';
      const contactPerson = p.contactPerson || p.contact_person || 'N/A';
      const contactNumber = p.contactNumber || p.contact_number || p.phone || 'N/A';
      const email = p.email || 'N/A';
      const cap = Number(p.slotsAvailable ?? p.slots_available ?? 0) || 10;
      const deployed = strandFilteredStudents.filter(s => String(s.company_assignment || '').trim().toLowerCase() === compKey).length;
      const isExp = isPartnerMoaExpired(p.expirationDate || p.expiration_date);
      const rawMoa = normalizeMoaStatusCode(p.moaStatus || p.moa_status, 'active');
      const moaLabel = isExp ? 'Expired' : (rawMoa === 'pending' ? 'Pending' : 'Active');

      const recordTitle = compName;
      const recordDetails = [
        { label: 'Company Name', value: compName },
        { label: 'Industry Sector', value: sector },
        { label: 'Focal Contact Person', value: contactPerson },
        { label: 'Contact Phone / Mobile', value: contactNumber },
        { label: 'Email Address', value: email },
        { label: 'Office Address', value: p.address || p.worksiteAddress || 'N/A' },
        { label: 'Slot Capacity', value: `${cap} Slots` },
        { label: 'Currently Deployed', value: `${deployed} Interns` },
        { label: 'Remaining Open Slots', value: `${Math.max(0, cap - deployed)} Open Slots` },
        { label: 'MOA Status', value: moaLabel },
        { label: 'MOA Date Signed', value: p.dateSigned || p.date_signed || 'Not recorded' },
        { label: 'MOA Expiration Date', value: p.expirationDate || p.expiration_date || 'Not recorded' },
        { label: 'Partnership Scope', value: p.description || p.notes || 'Active Immersion Partner Industry' }
      ];

      const rowArr = [
        compName,
        sector,
        contactPerson,
        contactNumber,
        email,
        `${cap} Slots`,
        moaLabel,
        buildReportActionCell(p.id, compName)
      ];
      rowArr._statusValue = moaLabel.toLowerCase();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'teacher_monitoring') {
    sectionHeading = '3. Teacher Coordinator Advisory Monitoring';
    columns = ['Student Intern', 'Track / Strand', 'Section', 'Teacher Adviser', 'Host Partner Company', 'Rendered Hours', 'Status', 'Actions'];

    const filteredStudents = students.filter(s => {
      if (!matchesStudentBaseFilters(s)) return false;
      const strandLabel = resolveStudentStrandLabel(s);
      return matchesReportSearch(
        searchQuery,
        s.full_name, s.lrn, strandLabel, s.track, s.strand,
        s.section, s.teacher_name, s.monitor_name, s.company_assignment, s.status
      );
    });

    rowsData = filteredStudents.map(s => {
      const strandLabel = resolveStudentStrandLabel(s) || 'Unassigned';
      const adviser = s.teacher_name || s.monitor_name || 'Unassigned';
      const company = isStudentPlacedRecord(s) ? s.company_assignment : 'Unassigned';
      const totalHours = computeStudentRenderedHours(s, dtrs);
      const statusText = s.status || 'Active';
      const recordTitle = `${s.full_name || 'Student Intern'} — Advisory Monitoring`;
      const recordDetails = [
        { label: 'Student Intern', value: s.full_name || 'Student Intern' },
        { label: 'LRN', value: s.lrn || '—' },
        { label: 'Track / Strand', value: strandLabel },
        { label: 'Section', value: s.section || '—' },
        { label: 'Teacher Adviser', value: adviser },
        { label: 'Host Partner Company', value: company },
        { label: 'Rendered Hours', value: `${totalHours} / 80 hrs (${Math.round((totalHours / 80) * 100)}% rendered)` },
        { label: 'Remaining Hours', value: `${Math.max(0, 80 - totalHours)} hrs` },
        { label: 'Advisory Status', value: statusText }
      ];

      const rowArr = [
        buildStudentIdentityCell(s),
        { html: `<span class="acad-strand-badge">${escapeHtml(strandLabel)}</span>` },
        s.section || '—',
        adviser,
        company,
        `${totalHours} / 80 hrs`,
        statusText,
        buildReportActionCell()
      ];
      rowArr._statusValue = String(statusText).toLowerCase().trim();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'strand') {
    sectionHeading = '4. Strand Distribution & Statistics';
    columns = ['Strand Code', 'Description', 'Total Enrolled', 'Deployed Placements', 'Completed (80h)', 'Placement Rate', 'Actions'];

    const strandMap = new Map();
    const registerStrand = (rawCode, rawName = '') => {
      const cleanCode = String(rawCode || '').trim();
      const key = normalizeReportStrandKey(cleanCode);
      if (!key) return;
      const defaultDesc = STRAND_DESCRIPTION_MAP[key] || cleanCode;
      if (!strandMap.has(key)) {
        strandMap.set(key, { key, code: cleanCode, name: String(rawName || '').trim() || defaultDesc });
      } else if (rawName && strandMap.get(key).name === strandMap.get(key).code) {
        strandMap.get(key).name = String(rawName).trim();
      }
    };

    const hasAcademicStrands = rawAcademic.some(a => normalizeReportStrandKey(a?.strandCode || a?.strand_code));
    if (hasAcademicStrands) {
      rawAcademic.forEach(a => registerStrand(a.strandCode || a.strand_code, a.strandName || a.strand_name));
    } else {
      rawStudents.forEach(s => registerStrand(resolveStudentStrandLabel(s)));
    }

    const filteredDefs = Array.from(strandMap.values()).filter(def => {
      if (!matchesReportStrand(strandFilter, def.code, def.name)) return false;
      return matchesReportSearch(searchQuery, def.code, def.name);
    });

    rowsData = filteredDefs.map(def => {
      const strandStudents = students.filter(s => matchesReportStrand(def.code, resolveStudentStrandLabel(s), s.strand, s.track));
      const enrolled = strandStudents.length;
      const placed = strandStudents.filter(isStudentPlacedRecord).length;
      const completed = strandStudents.filter(s => computeStudentRenderedHours(s, dtrs) >= 80).length;
      const rate = enrolled > 0 ? Math.round((placed / enrolled) * 100) : 0;
      const recordTitle = `Strand ${def.code} Statistics`;
      const recordDetails = [
        { label: 'Strand Code', value: def.code },
        { label: 'Strand Description', value: def.name },
        { label: 'Total Enrolled Interns', value: `${enrolled} Interns` },
        { label: 'Deployed Placements', value: `${placed} Interns placed` },
        { label: 'Completed 80h Requirement', value: `${completed} Completed` },
        { label: 'Immersion Placement Rate', value: `${rate}%` }
      ];

      const rowArr = [
        { html: `<span class="acad-strand-badge" style="font-size:14px;">${escapeHtml(def.code)}</span>` },
        def.name,
        `${enrolled} Interns`,
        `${placed} Placed`,
        `${completed} Completed`,
        `${rate}%`,
        buildReportActionCell()
      ];
      rowArr._statusValue = enrolled > 0 ? (placed > 0 ? 'active' : 'pending') : 'inactive';
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'section') {
    sectionHeading = '5. Section Immersion Performance & Attendance';
    columns = ['Section Name', 'Advisory Adviser', 'Enrolled Interns', 'Avg Rendered Hours', 'Compliance Rate', 'Actions'];

    const sectionMap = new Map();
    const registerSection = (secValRaw, trkValRaw, teacherFallback = '') => {
      const secVal = String(secValRaw || '').trim();
      const trkVal = String(trkValRaw || '').trim();
      if (!secVal) return;
      if (!matchesReportStrand(strandFilter, trkVal)) return;
      const label = trkVal ? `${trkVal} - ${secVal}` : secVal;
      const normKey = `${normalizeReportStrandKey(trkVal)}::${secVal.toLowerCase()}`;
      if (!sectionMap.has(normKey)) {
        sectionMap.set(normKey, { label, secVal, trkVal, teacherFallback: String(teacherFallback || '').trim() });
      } else if (!sectionMap.get(normKey).teacherFallback && teacherFallback) {
        sectionMap.get(normKey).teacherFallback = String(teacherFallback).trim();
      }
    };

    rawAcademic.forEach(a => {
      if (syFilter !== 'all' && !matchesYearFilter(syFilter, a.schoolYear, a.school_year, a.createdAt)) return;
      registerSection(a.sectionName || a.section_name, a.strandCode || a.strand_code, a.teacherName || a.teacher_name || a.teacher);
    });
    strandFilteredStudents.forEach(s => {
      registerSection(s.section, resolveStudentStrandLabel(s), s.teacher_name || s.monitor_name);
    });

    rowsData = Array.from(sectionMap.values())
      .map(entry => {
        const secStudents = students.filter(s =>
          String(s.section || '').trim().toLowerCase() === entry.secVal.toLowerCase() &&
          (!entry.trkVal || normalizeReportStrandKey(resolveStudentStrandLabel(s)) === normalizeReportStrandKey(entry.trkVal))
        );
        const adviser = secStudents.find(s => s.teacher_name)?.teacher_name || entry.teacherFallback || 'Unassigned';
        return { entry, secStudents, adviser };
      })
      .filter(({ entry, adviser }) => matchesReportSearch(searchQuery, entry.label, entry.secVal, entry.trkVal, adviser))
      .map(({ entry, secStudents, adviser }) => {
        const sumSectionHours = secStudents.reduce((acc, st) => acc + computeStudentRenderedHours(st, dtrs), 0);
        const avgHours = secStudents.length ? (sumSectionHours / secStudents.length) : 0;
        const compRate = Math.min(100, Math.round((avgHours / 80) * 100));
        const recordTitle = `Section ${entry.label} Performance`;
        const recordDetails = [
          { label: 'Section Name', value: entry.label },
          { label: 'Advisory Adviser', value: adviser },
          { label: 'Enrolled Interns', value: `${secStudents.length} Interns` },
          { label: 'Average Rendered Hours', value: `${avgHours.toFixed(1)} hrs` },
          { label: 'Compliance Rate', value: `${compRate}%` }
        ];

        const rowArr = [
          entry.label,
          adviser,
          `${secStudents.length} Interns`,
          `${avgHours.toFixed(1)} hrs`,
          `${compRate}%`,
          buildReportActionCell()
        ];
        rowArr._statusValue = secStudents.length > 0 ? (compRate >= 100 ? 'completed' : 'active') : 'inactive';
        rowArr._rowMeta = { title: recordTitle, details: recordDetails };
        return rowArr;
      });
  } else if (normType === 'attendance') {
    sectionHeading = '6. Daily Attendance & Shift Compliance';
    columns = ['Student Intern', 'Date', 'Time In', 'Time Out', 'Hours Logged', 'Verification Status', 'Actions'];

    const filteredDtrs = dtrs.filter(d => {
      const linked = studentIndex.findForRecord(d);
      const studentStrand = linked ? resolveStudentStrandLabel(linked) : '';
      if (normalizeReportStrandKey(strandFilter) && normalizeReportStrandKey(strandFilter) !== 'all') {
        if (!matchesReportStrand(strandFilter, studentStrand, linked?.strand, linked?.track, d.strand, d.track, d.section)) {
          return false;
        }
      }
      if (companyFilter !== 'all') {
        const comp = String(d.companyName || d.company_name || d.hostCompany || linked?.company_assignment || '').toLowerCase();
        if (!comp.includes(companyFilter)) return false;
      }
      const sName = d.studentName || d.student_name || linked?.full_name || '';
      const shiftDate = d.date || d.shiftDate || d.shift_date || '';
      return matchesReportSearch(
        searchQuery,
        sName,
        d.lrn || linked?.lrn,
        d.username,
        d.companyName || d.company_name || d.hostCompany || linked?.company_assignment,
        shiftDate,
        d.status,
        d.section || linked?.section,
        studentStrand
      );
    });

    rowsData = filteredDtrs.map(d => {
      const linked = studentIndex.findForRecord(d);
      const sName = d.studentName || d.student_name || linked?.full_name || 'Student Intern';
      const shiftDate = d.date || d.shiftDate || d.shift_date || '—';
      const statusText = formatDtrReportStatus(d.status);
      const isAbsent = statusText.toLowerCase() === 'absent' || statusText.toLowerCase() === 'unexcused';
      const rawIn = d.timeInFormatted || d.timeIn || d.time_in || '';
      const rawOut = d.timeOutFormatted || d.timeOut || d.time_out || '';
      const timeInStr = (!isAbsent && rawIn && rawIn !== '00:00:00' && rawIn !== '00:00') ? rawIn : '—';
      const timeOutStr = (!isAbsent && rawOut && rawOut !== '00:00:00' && rawOut !== '00:00') ? rawOut : '—';
      const dHours = Math.round((Number(d.hoursRendered ?? d.hours ?? 0) || 0) * 100) / 100;
      const recordTitle = `${sName} — Shift ${shiftDate}`;
      const recordDetails = [
        { label: 'Student Intern', value: sName },
        { label: 'Strand / Section', value: [linked ? resolveStudentStrandLabel(linked) : '', d.section || linked?.section || ''].filter(Boolean).join(' - ') || '—' },
        { label: 'Host Company', value: d.companyName || d.company_name || d.hostCompany || linked?.company_assignment || '—' },
        { label: 'Shift Date', value: shiftDate },
        { label: 'Morning Time In', value: timeInStr },
        { label: 'Afternoon Time Out', value: timeOutStr },
        { label: 'Hours Rendered', value: `${dHours} hrs` },
        { label: 'Verification Status', value: statusText },
        { label: 'Verification Method', value: d.verificationMethod || 'Biometric Face Recognition / Verified DTR' }
      ];

      const rowArr = [
        sName,
        shiftDate,
        timeInStr,
        timeOutStr,
        `${dHours} hrs`,
        statusText,
        buildReportActionCell()
      ];
      rowArr._statusValue = statusText.toLowerCase();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'document_compliance' || normType === 'compliance') {
    sectionHeading = '7. Mandatory DepEd Document Compliance';
    columns = ['Student Intern', 'Strand', 'Host Partner Company', 'Submitted Documents', 'Verified Files', 'Compliance Status', 'Actions'];

    const filteredStudents = students.filter(s => {
      if (!matchesStudentBaseFilters(s)) return false;
      const strandLabel = resolveStudentStrandLabel(s);
      return matchesReportSearch(searchQuery, s.full_name, s.lrn, strandLabel, s.track, s.strand, s.company_assignment);
    });

    rowsData = filteredStudents.map(s => {
      const strandLabel = resolveStudentStrandLabel(s) || 'Unassigned';
      const company = isStudentPlacedRecord(s) ? s.company_assignment : 'Unassigned';
      const studentFiles = files.filter(f => studentMatchesRecord(s, f));
      const approvedCount = studentFiles.filter(f => String(f.status || '').trim().toLowerCase() === 'approved').length;
      const totalUploaded = studentFiles.length;
      const status = approvedCount >= reqDocCount ? 'Approved' : (totalUploaded > 0 ? 'Pending' : 'Draft');
      const recordTitle = `${s.full_name || 'Student Intern'} — Document Compliance`;
      const recordDetails = [
        { label: 'Student Intern', value: s.full_name || 'Student Intern' },
        { label: 'LRN', value: s.lrn || '—' },
        { label: 'Track / Strand', value: strandLabel },
        { label: 'Host Partner Company', value: company },
        { label: 'Submitted Documents', value: `${totalUploaded} of ${reqDocCount} DepEd mandatory forms` },
        { label: 'Verified Files', value: `${approvedCount} verified files` },
        { label: 'Compliance Status', value: status },
        { label: 'Document Clearance', value: approvedCount >= reqDocCount ? 'Cleared for Immersion' : 'Action Required - Pending Verification' }
      ];

      const rowArr = [
        buildStudentIdentityCell(s),
        { html: `<span class="acad-strand-badge">${escapeHtml(strandLabel)}</span>` },
        company,
        `${totalUploaded} / ${reqDocCount} Required`,
        `${approvedCount} Verified`,
        status,
        buildReportActionCell()
      ];
      rowArr._statusValue = status.toLowerCase();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else if (normType === 'evaluation_grade' || normType === 'grades') {
    sectionHeading = '8. Consolidated Final Grades & Evaluations (60/40)';
    columns = ['Student Intern', 'Strand', 'Host Partner Company', 'Supervisor Rating (60%)', 'Teacher Rating (40%)', 'Final Grade', 'Status', 'Actions'];

    const filteredStudents = students.filter(s => {
      if (!matchesStudentBaseFilters(s)) return false;
      const strandLabel = resolveStudentStrandLabel(s);
      const evalInfo = evals.find(e => studentMatchesRecord(s, e)) || null;
      const rawSt = String(evalInfo?.status || '').toLowerCase().trim();
      const statusLabel = !evalInfo ? 'Pending' : (['evaluated-sealed', 'sealed', 'completed'].includes(rawSt) ? 'Sealed' : (rawSt.charAt(0).toUpperCase() + rawSt.slice(1)));
      return matchesReportSearch(searchQuery, s.full_name, s.lrn, strandLabel, s.track, s.strand, s.company_assignment, statusLabel);
    });

    rowsData = filteredStudents.map(s => {
      const strandLabel = resolveStudentStrandLabel(s) || 'Unassigned';
      const company = isStudentPlacedRecord(s) ? s.company_assignment : 'Unassigned';
      const evalInfo = evals.find(e => studentMatchesRecord(s, e)) || null;
      const supRaw = evalInfo ? Number(evalInfo.supervisorRating ?? evalInfo.supervisorScore ?? evalInfo.supervisor_score ?? 0) : 0;
      const tchRaw = evalInfo ? Number(evalInfo.teacherRating ?? evalInfo.teacherScore ?? evalInfo.teacher_score ?? 0) : 0;
      const finalRaw = evalInfo ? Number(evalInfo.finalGrade ?? evalInfo.final_grade ?? 0) : 0;
      const rawSt = String(evalInfo?.status || '').toLowerCase().trim();
      const statusLabel = !evalInfo
        ? 'Pending'
        : (['evaluated-sealed', 'sealed', 'completed'].includes(rawSt)
            ? 'Sealed'
            : (rawSt ? rawSt.charAt(0).toUpperCase() + rawSt.slice(1) : 'Pending'));

      const supDisplay = supRaw > 0 ? `${supRaw} (60%)` : '—';
      const tchDisplay = tchRaw > 0 ? `${tchRaw} (40%)` : '—';
      const finalDisplay = finalRaw > 0 ? String(finalRaw) : '—';

      const recordTitle = `${s.full_name || 'Student Intern'} — Final Grade (60/40)`;
      const recordDetails = [
        { label: 'Student Intern', value: s.full_name || 'Student Intern' },
        { label: 'LRN', value: s.lrn || '—' },
        { label: 'Track / Strand', value: strandLabel },
        { label: 'Host Partner Company', value: company },
        { label: 'Supervisor Rating (60%)', value: supDisplay },
        { label: 'Teacher Rating (40%)', value: tchDisplay },
        { label: 'Final Consolidated Grade', value: finalRaw > 0 ? `${finalRaw}%` : 'Pending' },
        { label: 'Evaluation Status', value: statusLabel }
      ];

      const rowArr = [
        buildStudentIdentityCell(s),
        { html: `<span class="acad-strand-badge">${escapeHtml(strandLabel)}</span>` },
        company,
        supDisplay,
        tchDisplay,
        { html: `<strong style="color:#1e3a5f; font-size:15px;">${escapeHtml(finalDisplay)}</strong>` },
        statusLabel,
        buildReportActionCell()
      ];
      rowArr._statusValue = statusLabel.toLowerCase();
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  } else {
    sectionHeading = '9. Partner Industry Slot Capacity & Utilization';
    columns = ['Partner Host Company', 'Industry Sector', 'Slot Capacity', 'Deployed Interns', 'Remaining Slots', 'Utilization %', 'Actions'];

    const filteredPartners = partners.filter(p => {
      const compName = p.companyName || p.company_name || p.name || '';
      const compKey = String(compName).trim().toLowerCase();
      const taken = strandFilteredStudents.filter(s => String(s.company_assignment || '').trim().toLowerCase() === compKey).length;

      if (normalizeReportStrandKey(strandFilter) && normalizeReportStrandKey(strandFilter) !== 'all') {
        const matchesPartnerStrand = matchesReportStrand(strandFilter, p.preferredStrand, p.strand, p.industrySector, p.industryType, p.notes);
        if (taken === 0 && !matchesPartnerStrand) return false;
      }

      return matchesReportSearch(
        searchQuery,
        compName,
        p.industrySector || p.industry_sector || p.industryType
      );
    });

    rowsData = filteredPartners.map(p => {
      const compName = p.companyName || p.company_name || p.name || 'Unnamed Partner';
      const compKey = String(compName).trim().toLowerCase();
      const sector = p.industrySector || p.industry_sector || p.industryType || 'Enterprise';
      const cap = Number(p.slotsAvailable ?? p.slots_available ?? 0) || 10;
      const taken = strandFilteredStudents.filter(s => String(s.company_assignment || '').trim().toLowerCase() === compKey).length;
      const rem = Math.max(0, cap - taken);
      const util = cap > 0 ? Math.round((taken / cap) * 100) : 0;
      const recordTitle = `${compName} — Slot Capacity`;
      const recordDetails = [
        { label: 'Partner Host Company', value: compName },
        { label: 'Industry Sector', value: sector },
        { label: 'Total Slot Capacity', value: `${cap} Slots` },
        { label: 'Currently Deployed Interns', value: `${taken} Interns` },
        { label: 'Remaining Open Slots', value: `${rem} Slots` },
        { label: 'Capacity Utilization', value: `${util}%` }
      ];

      const rowArr = [
        compName,
        sector,
        `${cap} Slots`,
        `${taken} Interns`,
        `${rem} Open`,
        `${util}%`,
        buildReportActionCell()
      ];
      rowArr._statusValue = rem === 0 && cap > 0 ? 'full' : (taken > 0 ? 'active' : 'pending');
      rowArr._rowMeta = { title: recordTitle, details: recordDetails };
      return rowArr;
    });
  }

  return {
    sectionHeading,
    columns,
    rowsData,
    stats: {
      totalStudents: students.length,
      placedCount: students.filter(isStudentPlacedRecord).length,
      filesCount: files.length,
      evalsCount: evals.length,
      discoveredYears: collectSchoolYearOptions(
        [...rawStudents, ...rawPartners, ...rawEvals, ...rawFiles, ...rawDtrs, ...rawAcademic],
        (item) => [
          item?.school_year, item?.schoolYear, item?.shiftDate, item?.date,
          item?.dateSigned, item?.date_signed, item?.uploaded_at, item?.uploadedAt,
          item?.sealedAt, item?.updatedAt, item?.created_at, item?.createdAt
        ]
      )
    }
  };
}

async function fetchLiveReportsDataset(force = false) {
  const now = Date.now();
  if (!force && reportsLiveDatasetCache && (now - reportsLiveDatasetFetchedAt) < REPORTS_CACHE_TTL_MS) {
    return reportsLiveDatasetCache;
  }
  if (!force && reportsInFlightPromise) {
    return reportsInFlightPromise;
  }

  const { user, queryString: actorQ } = getAdminActorContext();
  const runFetch = (async () => {
    const [studentsRes, partnersRes, evalsRes, filesRes, dtrRes, academicRes] = await Promise.all([
      apiRequest(`api/students.php?${actorQ}`).catch(() => null),
      getAllPartners(user, true).catch(() => []),
      apiRequest(`api/evaluations.php?${actorQ}`).catch(() => null),
      apiRequest(`api/files.php?${actorQ}`).catch(() => null),
      apiRequest(`api/dtr.php?${actorQ}`).catch(() => null),
      getAllAcademicRecords(true).catch(() => [])
    ]);

    const students = Array.isArray(studentsRes?.data)
      ? studentsRes.data
      : (Array.isArray(studentsRes) ? studentsRes : []);
    const partners = Array.isArray(partnersRes)
      ? partnersRes
      : (Array.isArray(partnersRes?.data) ? partnersRes.data : []);
    const evals = Array.isArray(evalsRes?.data)
      ? evalsRes.data
      : (Array.isArray(evalsRes) ? evalsRes : await getAllEvaluations().catch(() => []));
    const files = Array.isArray(filesRes?.data)
      ? filesRes.data
      : (Array.isArray(filesRes) ? filesRes : []);
    const dtrs = (dtrRes && dtrRes.success)
      ? (Array.isArray(dtrRes.data?.records) ? dtrRes.data.records : (Array.isArray(dtrRes.data) ? dtrRes.data : []))
      : await getAllDtrRecords().catch(() => []);
    const academic = Array.isArray(academicRes)
      ? academicRes
      : (Array.isArray(academicRes?.data) ? academicRes.data : []);

    let requiredDocCount = 8;
    try {
      const reqDocs = getSystemSettings()?.requiredDocuments;
      if (Array.isArray(reqDocs) && reqDocs.length > 0) requiredDocCount = reqDocs.length;
    } catch (e) {}

    const dataset = { students, partners, evals, files, dtrs, academic, requiredDocCount };
    reportsLiveDatasetCache = dataset;
    reportsLiveDatasetFetchedAt = Date.now();
    return dataset;
  })();

  reportsInFlightPromise = runFetch;
  try {
    return await runFetch;
  } finally {
    if (reportsInFlightPromise === runFetch) {
      reportsInFlightPromise = null;
    }
  }
}

function populateReportFilterOptions(dataset, filters = {}) {
  const strandSelect = document.getElementById('adminReportStrand');
  if (strandSelect) {
    const selectedStrand = String(filters.strandFilter || strandSelect.value || 'all').trim();
    const normSelected = normalizeReportStrandKey(selectedStrand);
    const seen = new Map();
    const addOpt = (raw) => {
      const label = String(raw || '').trim();
      const key = normalizeReportStrandKey(label);
      if (!key || key === 'all') return;
      if (!seen.has(key)) seen.set(key, label);
    };
    (dataset.academic || []).forEach(a => addOpt(a.strandCode || a.strand_code));
    if (seen.size === 0) {
      (dataset.students || []).forEach(s => addOpt(resolveStudentStrandLabel(s)));
    }

    const sortedStrands = Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
    const hasMatch = normSelected !== 'all' && seen.has(normSelected);
    strandSelect.innerHTML = `<option value="all"${!hasMatch ? ' selected' : ''}>All Strands</option>` + sortedStrands.map(code => {
      const isSel = hasMatch && normalizeReportStrandKey(code) === normSelected;
      return `<option value="${escapeHtml(code)}"${isSel ? ' selected' : ''}>${escapeHtml(code)}</option>`;
    }).join('');
    strandSelect.value = hasMatch ? sortedStrands.find(code => normalizeReportStrandKey(code) === normSelected) : 'all';
  }

  const sySelect = document.getElementById('adminReportSy');
  if (sySelect) {
    const selectedSy = String(filters.syFilter || sySelect.value || 'all').trim();
    const discoveredYears = collectSchoolYearOptions(
      [
        ...(dataset.students || []),
        ...(dataset.partners || []),
        ...(dataset.evals || []),
        ...(dataset.files || []),
        ...(dataset.dtrs || []),
        ...(dataset.academic || [])
      ],
      (item) => [
        item?.school_year, item?.schoolYear, item?.shiftDate, item?.date,
        item?.dateSigned, item?.date_signed, item?.uploaded_at, item?.uploadedAt,
        item?.sealedAt, item?.updatedAt, item?.created_at, item?.createdAt
      ]
    );
    sySelect.innerHTML = renderYearOptionsHtml(discoveredYears, selectedSy, { allLabel: 'All Years', prefix: 'SY ' });
  }
}

function getSavedReportFilters() {
  const saved = (typeof window !== 'undefined' && window.__adminReportFilters && typeof window.__adminReportFilters === 'object')
    ? window.__adminReportFilters
    : {};
  const legacySy = (typeof window !== 'undefined' && window.__adminReportSyFilter) ? window.__adminReportSyFilter : '';
  return {
    type: saved.type || 'student_assignment',
    strand: saved.strand || 'all',
    sy: (saved.sy && saved.sy !== 'all') ? saved.sy : (legacySy || 'all'),
    search: saved.search || ''
  };
}

function saveReportFilters(type, strand, sy, search) {
  if (typeof window === 'undefined') return;
  window.__adminReportFilters = {
    type: type || 'student_assignment',
    strand: strand || 'all',
    sy: sy || 'all',
    search: search || ''
  };
  window.__adminReportSyFilter = sy || 'all';
}

async function setupReportsAnalyticsListeners() {
  const typeSelect = document.getElementById('adminReportType');
  const searchInput = document.getElementById('adminReportSearch');
  const strandSelect = document.getElementById('adminReportStrand');
  const sySelect = document.getElementById('adminReportSy');
  const companySelect = document.getElementById('adminReportCompany');
  const placementSelect = document.getElementById('adminReportPlacement');

  if (!typeSelect || typeSelect.dataset.reportsSetupDone === 'true') return;
  typeSelect.dataset.reportsSetupDone = 'true';

  const saved = getSavedReportFilters();
  if (saved.type && Array.from(typeSelect.options).some(o => o.value === saved.type)) {
    typeSelect.value = saved.type;
  }
  if (sySelect && saved.sy) {
    if (!Array.from(sySelect.options).some(o => o.value.toLowerCase() === saved.sy.toLowerCase())) {
      const opt = document.createElement('option');
      opt.value = saved.sy;
      opt.textContent = saved.sy.toLowerCase() === 'all' ? 'All Years' : `SY ${saved.sy}`;
      sySelect.appendChild(opt);
    }
    sySelect.value = saved.sy;
  }
  if (strandSelect && saved.strand && saved.strand !== 'all') {
    if (!Array.from(strandSelect.options).some(o => normalizeReportStrandKey(o.value) === normalizeReportStrandKey(saved.strand))) {
      const opt = document.createElement('option');
      opt.value = saved.strand;
      opt.textContent = saved.strand;
      strandSelect.appendChild(opt);
    }
    const matchingOpt = Array.from(strandSelect.options).find(o => normalizeReportStrandKey(o.value) === normalizeReportStrandKey(saved.strand));
    if (matchingOpt) strandSelect.value = matchingOpt.value;
  }
  if (searchInput && typeof saved.search === 'string') {
    searchInput.value = saved.search;
  }

  // Optional legacy partner dropdown
  if (companySelect) {
    try {
      const partners = await getAllPartners(getAdminActorContext().user, true);
      if (partners.length > 0) {
        const currentVal = companySelect.value;
        companySelect.innerHTML = '<option value="all">All Companies</option>' +
          partners.map(p => {
            const cName = p.companyName || p.company_name || '';
            return `<option value="${escapeHtml(cName)}">${escapeHtml(cName)}</option>`;
          }).join('');
        if (currentVal) companySelect.value = currentVal;
      }
    } catch (err) {
      console.warn('Could not populate partner companies in reports filter:', err);
    }
  }

  const handleTypeChange = () => refreshReportsTable({ forceFetch: false, resetStatus: true });
  const handleFilterChange = () => refreshReportsTable({ forceFetch: false });
  const handleSearchInput = () => {
    clearTimeout(reportsDebounceTimer);
    reportsDebounceTimer = setTimeout(() => {
      refreshReportsTable({ forceFetch: false });
    }, 150);
  };

  typeSelect.onchange = handleTypeChange;
  if (strandSelect) strandSelect.onchange = handleFilterChange;
  if (sySelect) sySelect.onchange = handleFilterChange;
  if (companySelect) companySelect.onchange = handleFilterChange;
  if (placementSelect) placementSelect.onchange = handleFilterChange;
  if (searchInput) searchInput.oninput = handleSearchInput;

  if (typeof window !== 'undefined') {
    window.adminGenerateSelectedReport = handleFilterChange;
    window.adminOnReportTypeChange = handleTypeChange;
    window.adminFilterReportRows = handleSearchInput;
    window.adminRefreshReportsData = () => refreshReportsTable({ forceFetch: true });
    window.adminResetReportFilters = () => {
      typeSelect.value = 'student_assignment';
      if (strandSelect) strandSelect.value = 'all';
      if (sySelect) sySelect.value = 'all';
      if (companySelect) companySelect.value = 'all';
      if (placementSelect) placementSelect.value = 'all';
      if (searchInput) searchInput.value = '';
      saveReportFilters('student_assignment', 'all', 'all', '');
      refreshReportsTable({ forceFetch: false, resetStatus: true });
    };
  }

  await refreshReportsTable({ forceFetch: true });
}

async function refreshReportsTable(options = {}) {
  const opts = (options && typeof options === 'object' && !options.target) ? options : {};
  const forceFetch = Boolean(opts.forceFetch);
  const resetStatus = Boolean(opts.resetStatus);

  const typeSelect = document.getElementById('adminReportType');
  const searchInput = document.getElementById('adminReportSearch');
  const strandSelect = document.getElementById('adminReportStrand');
  const sySelect = document.getElementById('adminReportSy');
  const companySelect = document.getElementById('adminReportCompany');
  const placementSelect = document.getElementById('adminReportPlacement');

  if (!typeSelect) return;

  const reportType = typeSelect.value || 'student_assignment';
  const searchQuery = (searchInput?.value || '').trim().toLowerCase();
  const strandFilter = (strandSelect?.value || 'all').trim();
  const syFilter = (sySelect?.value || 'all').toLowerCase().trim();
  const companyFilter = (companySelect?.value || 'all').toLowerCase().trim();
  const placementFilter = (placementSelect?.value || 'all').toLowerCase().trim();

  saveReportFilters(reportType, strandFilter, syFilter, searchInput?.value || '');

  const liveContainer = document.getElementById('adminReportLiveContainer');
  const tableCard = liveContainer?.querySelector('.admin-table-card') || document.querySelector('.admin-table-card');
  if (!tableCard) return;

  const table = tableCard.querySelector('table');
  const tbody = tableCard.querySelector('tbody');
  const tableTitle = tableCard.querySelector('.admin-panel-head strong');
  if (!table || !tbody) return;

  const reqToken = ++reportsRequestSeq;

  if (forceFetch || !reportsLiveDatasetCache) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 24px; color: #64748b;"><i class="fa-solid fa-spinner fa-spin" style="margin-right:8px;"></i> Loading live reports data from database...</td></tr>`;
  }

  try {
    const dataset = await fetchLiveReportsDataset(forceFetch);
    if (reqToken !== reportsRequestSeq) return;

    populateReportFilterOptions(dataset, { strandFilter, syFilter });

    const activeStrand = (strandSelect?.value || 'all').trim();
    const activeSy = (sySelect?.value || syFilter || 'all').toLowerCase().trim();
    saveReportFilters(reportType, activeStrand, activeSy, searchInput?.value || '');

    const { sectionHeading, columns, rowsData, stats } = buildReportRowsForCategory(reportType, dataset, {
      strandFilter: activeStrand,
      syFilter: activeSy,
      companyFilter,
      placementFilter,
      searchQuery
    });

    // Update Report Coverage badges if rendered
    const covRoster = document.getElementById('cov-roster') || document.querySelector('.admin-summary-list div:nth-child(1) strong');
    const covDeployment = document.getElementById('cov-deployment') || document.querySelector('.admin-summary-list div:nth-child(2) strong');
    const covCompliance = document.getElementById('cov-compliance') || document.querySelector('.admin-summary-list div:nth-child(3) strong');
    const covGrades = document.getElementById('cov-grades') || document.querySelector('.admin-summary-list div:nth-child(4) strong');
    if (covRoster) covRoster.innerHTML = `<span style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Ready (${stats.totalStudents} students)</span>`;
    if (covDeployment) covDeployment.innerHTML = `<span style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Ready (${stats.placedCount} placed)</span>`;
    if (covCompliance) covCompliance.innerHTML = `<span style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Ready (${stats.filesCount} uploads)</span>`;
    if (covGrades) covGrades.innerHTML = `<span style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Ready (${stats.evalsCount} evaluated)</span>`;

    if (tableTitle) {
      tableTitle.textContent = sectionHeading;
    }

    const thead = table.querySelector('thead');
    if (thead) {
      thead.innerHTML = `<tr>${columns.map(col => `<th>${escapeHtml(col)}</th>`).join('')}</tr>`;
    }

    if (rowsData.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${columns.length}" class="admin-empty-cell" style="text-align:center; padding: 28px; color: #64748b;"><i class="fa-solid fa-inbox" style="font-size:24px; margin-bottom:8px; display:block; opacity:0.5;"></i> No matching report records found for the selected filters.</td></tr>`;
    } else {
      tbody.innerHTML = rowsData.map((row, rowIndex) => {
        const statusVal = rowStatusValue(row);
        const meta = row._rowMeta || {};
        const syAttrVal = activeSy !== 'all' ? activeSy : extractAdminRowSchoolYear(row, 'report');
        const titleAttr = meta.title ? `data-record-title="${escapeHtml(meta.title)}"` : '';
        const detailsAttr = meta.details ? `data-record-details="${escapeHtml(JSON.stringify(meta.details))}"` : '';
        return `
          <tr data-admin-row="${rowIndex}" data-admin-status="${escapeHtml(statusVal)}" data-admin-school-year="${escapeHtml(syAttrVal)}" ${titleAttr} ${detailsAttr}>
            ${row.map((cell, idx) => {
              if (cell && typeof cell === 'object' && cell.html) return `<td>${cell.html}</td>`;
              const isLast = idx === row.length - 1;
              const isStatus = typeof cell === 'string' && ADMIN_KNOWN_STATUSES.includes(String(cell).toLowerCase().trim());
              if (isStatus) return `<td>${getStatusBadge(String(cell))}</td>`;
              if (isLast) return `<td><div class="admin-row-actions"><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-pdf">PDF</button><button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-excel">Excel</button></div></td>`;
              return `<td>${escapeHtml(String(cell ?? ''))}</td>`;
            }).join('')}
          </tr>
        `;
      }).join('');
    }

    const tableId = tbody.id;
    if (tableId) {
      const statusSelect = document.getElementById(`${tableId}-status-filter`);
      if (statusSelect) {
        const prevStatus = resetStatus ? 'all' : (statusSelect.value || 'all').toLowerCase().trim();
        const statusSet = new Set();
        rowsData.forEach(r => {
          const st = rowStatusValue(r);
          if (st) statusSet.add(st);
        });
        const sortedStatuses = Array.from(statusSet).sort();
        statusSelect.innerHTML = `<option value="all">All statuses</option>` + sortedStatuses.map(st => {
          const label = formatDtrReportStatus(st);
          return `<option value="${escapeHtml(st)}">${escapeHtml(label)}</option>`;
        }).join('');
        if (!resetStatus && prevStatus !== 'all' && statusSet.has(prevStatus)) {
          statusSelect.value = prevStatus;
        } else {
          statusSelect.value = 'all';
          const scopeKey = statusSelect.dataset.statusScope;
          if (scopeKey && typeof window !== 'undefined' && window.__adminActiveStatusBySection) {
            window.__adminActiveStatusBySection[scopeKey] = 'all';
          }
        }
      }
      if (resetStatus) {
        const sortSelect = document.getElementById(`${tableId}-sort-filter`);
        if (sortSelect) sortSelect.value = 'newest';
      }
      adminTablePages[tableId] = 1;
      adminTableRefresh(tableId, 1);
    }

    if (typeof window !== 'undefined' && typeof window.bindAdminWorkspaceActions === 'function') {
      window.bindAdminWorkspaceActions();
    }

  } catch (err) {
    if (reqToken !== reportsRequestSeq) return;
    console.error('Error loading reports data:', err);
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 24px; color: #ef4444;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:8px;"></i> Failed to load live reports data: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function adminExportTablePDF(button) {
  const tableData = getAdminCurrentTableData(button);
  if (tableData.isSingleRow) {
    exportSingleRecordPDF(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
  } else {
    exportTableToPDF(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
  }
}

function adminExportTableExcel(button) {
  const tableData = getAdminCurrentTableData(button);
  if (tableData.isSingleRow) {
    exportSingleRecordExcel(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
  } else {
    exportTableToExcel(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
  }
}

function adminPrintTable(button) {
  const tableData = getAdminCurrentTableData(button);
  if (tableData.isSingleRow) {
    printSingleRecordReport(tableData.singleRecordTitle || tableData.title, tableData.details);
  } else {
    printTableReport(tableData.columns, tableData.rows, tableData.filenamePrefix, tableData.title);
  }
}

function adminExportRowPDF(button) {
  const tableData = getAdminCurrentTableData(button);
  exportSingleRecordPDF(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
}

function adminExportRowExcel(button) {
  const tableData = getAdminCurrentTableData(button);
  exportSingleRecordExcel(tableData.singleRecordTitle || tableData.title, tableData.details, tableData.filenamePrefix);
}

function adminPrintRowDetails(button) {
  const tableData = getAdminCurrentTableData(button);
  printSingleRecordReport(tableData.singleRecordTitle || tableData.title, tableData.details);
}

function adminViewRecordDetails(button) {
  const tableData = getAdminCurrentTableData(button);
  const title = tableData.singleRecordTitle || tableData.title || 'Record Details';
  const details = tableData.details || [];
  const filenamePrefix = tableData.filenamePrefix || 'record-details';

  const rowsHtml = details.length ? `
    <table style="width: 100%; border-collapse: collapse; font-size: 14.5px;">
      <tbody>
        ${details.map((d, idx) => `
          <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'}; border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; font-weight: 600; color: #334155; width: 35%; border-right: 1px solid #e2e8f0;">${escapeHtml(d.label)}</td>
            <td style="padding: 10px 14px; color: #0f172a; line-height: 1.5;">${escapeHtml(d.value)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '<p style="text-align:center; color:#64748b; padding:20px;">No specific details available for this record.</p>';

  const contentHtml = `
    <div style="padding: 4px 0 16px 0;">
      <div style="margin-bottom: 14px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">
        <p style="margin: 0; font-size: 13.5px; color: #64748b; font-weight: 500;">
          Department of Education &bull; Tagoloan Senior High School Immersion Record Dossier
        </p>
      </div>
      <div style="max-height: 55vh; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 6px;">
        ${rowsHtml}
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 18px; padding-top: 14px; border-top: 1px solid #e2e8f0;">
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary" type="button" id="adminRecordDetailsPdfBtn" style="display:inline-flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-file-pdf"></i> Export PDF
          </button>
          <button class="btn btn-secondary" type="button" id="adminRecordDetailsExcelBtn" style="display:inline-flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-file-excel"></i> Export Excel
          </button>
          <button class="btn btn-secondary" type="button" id="adminRecordDetailsPrintBtn" style="display:inline-flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-print"></i> Print Details
          </button>
        </div>
        <button class="btn btn-primary" type="button" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal(`Official Details: ${title}`, contentHtml, () => {
    const pdfBtn = document.getElementById('adminRecordDetailsPdfBtn');
    const excelBtn = document.getElementById('adminRecordDetailsExcelBtn');
    const printBtn = document.getElementById('adminRecordDetailsPrintBtn');

    if (pdfBtn) {
      pdfBtn.onclick = () => exportSingleRecordPDF(title, details, filenamePrefix);
    }
    if (excelBtn) {
      excelBtn.onclick = () => exportSingleRecordExcel(title, details, filenamePrefix);
    }
    if (printBtn) {
      printBtn.onclick = () => printSingleRecordReport(title, details);
    }
  });
}

if (typeof window !== 'undefined') {
  window.setupReportsAnalyticsListeners = setupReportsAnalyticsListeners;
  window.refreshReportsTable = refreshReportsTable;
  window.adminGenerateSelectedReport = () => refreshReportsTable({ forceFetch: false });
  window.adminOnReportTypeChange = () => refreshReportsTable({ forceFetch: false, resetStatus: true });
  window.adminFilterReportRows = () => {
    clearTimeout(reportsDebounceTimer);
    reportsDebounceTimer = setTimeout(() => {
      refreshReportsTable({ forceFetch: false });
    }, 150);
  };
  window.adminRefreshReportsData = () => refreshReportsTable({ forceFetch: true });
  window.adminResetReportFilters = () => {
    const typeSelect = document.getElementById('adminReportType');
    const searchInput = document.getElementById('adminReportSearch');
    const strandSelect = document.getElementById('adminReportStrand');
    const sySelect = document.getElementById('adminReportSy');
    const companySelect = document.getElementById('adminReportCompany');
    const placementSelect = document.getElementById('adminReportPlacement');
    if (typeSelect) typeSelect.value = 'student_assignment';
    if (strandSelect) strandSelect.value = 'all';
    if (sySelect) sySelect.value = 'all';
    if (companySelect) companySelect.value = 'all';
    if (placementSelect) placementSelect.value = 'all';
    if (searchInput) searchInput.value = '';
    saveReportFilters('student_assignment', 'all', 'all', '');
    refreshReportsTable({ forceFetch: false, resetStatus: true });
  };
  window.adminExportTablePDF = adminExportTablePDF;
  window.adminExportTableExcel = adminExportTableExcel;
  window.adminPrintTable = adminPrintTable;
  window.adminExportRowPDF = adminExportRowPDF;
  window.adminExportRowExcel = adminExportRowExcel;
  window.adminPrintRowDetails = adminPrintRowDetails;
  window.adminViewRecordDetails = adminViewRecordDetails;
  window.getAdminCurrentTableData = getAdminCurrentTableData;

  window.adminToggleSelectAllUsers = function(tableId, checked) {
    const tbody = document.getElementById(tableId);
    if (!tbody) return;
    const checkboxes = tbody.querySelectorAll('.admin-user-checkbox');
    checkboxes.forEach(cb => {
      const tr = cb.closest('tr');
      if (tr && tr.style.display !== 'none') {
        cb.checked = checked;
      }
    });
    window.adminUpdateSelectedUserCount(tableId);
  };

  window.adminUpdateSelectedUserCount = function(tableId) {
    const tbody = document.getElementById(tableId);
    if (!tbody) return;
    const checked = tbody.querySelectorAll('.admin-user-checkbox:checked');
    const countEl = document.getElementById(`${tableId}-selected-count`);
    if (countEl) {
      countEl.textContent = `${checked.length} user(s) selected`;
    }
  };

  window.adminBulkUpdateUserStatus = function(tableId, targetStatus) {
    const tbody = document.getElementById(tableId);
    if (!tbody) return;
    const checked = Array.from(tbody.querySelectorAll('.admin-user-checkbox:checked'));
    if (!checked.length) {
      showToast('Please select at least one user account first.', 'warning');
      return;
    }
    const userIds = checked.map(cb => cb.dataset.userId).filter(Boolean);
    const isActivating = String(targetStatus).toLowerCase() === 'active';
    const actionLabel = isActivating ? 'Activate' : 'Deactivate';
    const confirmHtml = `
      <div style="display:flex; flex-direction:column; gap:14px; padding:4px 0;">
        <p style="margin:0; font-size:14.5px; line-height:1.55;">
          Are you sure you want to <strong>${actionLabel.toLowerCase()}</strong> <strong>${userIds.length}</strong> selected user account(s)?
        </p>
        ${!isActivating ? `<p style="margin:0; font-size:13.5px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 12px;"><i class="fa-solid fa-triangle-exclamation"></i> Any currently signed-in users from this selection will be logged out immediately.</p>` : ''}
        <div style="display:flex; justify-content:flex-end; gap:10px; padding-top:8px; border-top:1px solid #e2e8f0;">
          <button type="button" id="adminBulkStatusCancelBtn" class="admin-btn admin-btn-secondary" style="height:38px; padding:0 16px; font-size:14px;">Cancel</button>
          <button type="button" id="adminBulkStatusConfirmBtn" class="admin-btn ${isActivating ? 'admin-btn-primary' : 'admin-btn-danger'}" style="height:38px; padding:0 18px; font-size:14px; ${isActivating ? '' : 'background:#dc2626; border-color:#dc2626; color:#ffffff;'}">
            <i class="fa-solid ${isActivating ? 'fa-user-check' : 'fa-user-slash'}"></i> ${actionLabel} (${userIds.length})
          </button>
        </div>
      </div>
    `;
    openModal(`Confirm ${actionLabel} Accounts`, confirmHtml, () => {
      document.getElementById('adminBulkStatusCancelBtn')?.addEventListener('click', closeModal);
      const confirmBtn = document.getElementById('adminBulkStatusConfirmBtn');
      confirmBtn?.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${actionLabel}...`;
        try {
          const currentUser = window.currentUser || {};
          const res = await fetch(getApiEndpoint('api/users.php'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'bulk_status',
              status: targetStatus,
              user_ids: userIds,
              actorUsername: currentUser.username || 'admin',
              actorRole: currentUser.role || 'admin'
            })
          });
          const json = await res.json();
          if (json && json.success) {
            const usernames = checked.map(cb => cb.dataset.username).filter(Boolean);
            applyUserStatusToSection(currentUser, { userIds, usernames, status: targetStatus });
            if (!isActivating) {
              emitBridgeEvent(BRIDGE_EVENTS.USER_DEACTIVATED, { userIds, usernames, status: targetStatus });
            }
            closeModal();
            showToast(json.data?.message || `Successfully updated ${userIds.length} account(s) to ${targetStatus}.`, 'success');
            refreshAdminWorkspace();
          } else {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = `<i class="fa-solid ${isActivating ? 'fa-user-check' : 'fa-user-slash'}"></i> ${actionLabel} (${userIds.length})`;
            showToast(json?.error || 'Failed to update accounts status.', 'error');
          }
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = `<i class="fa-solid ${isActivating ? 'fa-user-check' : 'fa-user-slash'}"></i> ${actionLabel} (${userIds.length})`;
          showToast('Bulk update failed: ' + err.message, 'error');
        }
      });
    });
  };

  window.adminBulkExportUsers = function(tableId) {
    const tbody = document.getElementById(tableId);
    if (!tbody) return;
    const checked = Array.from(tbody.querySelectorAll('.admin-user-checkbox:checked'));
    if (!checked.length) {
      showToast('Please select at least one user account to export.', 'warning');
      return;
    }
    const headers = ['Full Name', 'Role', 'Email', 'Username'];
    const rows = checked.map(cb => [
      cb.dataset.name || '',
      cb.dataset.role || '',
      cb.dataset.email || '',
      cb.dataset.username || ''
    ]);
    exportTableToExcel(headers, rows, 'selected_users_export', 'Selected User Accounts');
  };

  window.adminBulkDeleteSelected = function(tableId) {
    const notify = (msg, type) => {
      if (typeof showToast === 'function') showToast(msg, type);
      else if (typeof window.showToast === 'function') window.showToast(msg, type);
    };
    const tbody = document.getElementById(tableId);
    if (!tbody) return;
    const checked = Array.from(tbody.querySelectorAll('.admin-user-checkbox:checked'));
    if (!checked.length) {
      notify('Please select at least one user account to delete.', 'warning');
      return;
    }

    const mapped = checked.map(cb => ({
      id: (cb.dataset.userId || '').trim(),
      username: (cb.dataset.username || '').trim(),
      name: (cb.dataset.name || '').trim(),
      email: (cb.dataset.email || '').trim(),
      roleLabel: (cb.dataset.role || '').trim(),
      roleKey: (cb.dataset.roleKey || cb.dataset.role || '').trim().toLowerCase(),
    }));

    const currentUser = window.currentUser || {};
    const currentId = String(currentUser.id || currentUser.userId || '');
    const currentUsername = String(currentUser.username || '').toLowerCase();

    // Prevent self-deletion of active logged-in admin account
    const selectedItems = mapped.filter(item => {
      if (currentId && item.id && String(item.id) === currentId) return false;
      if (currentUsername && item.username && item.username.toLowerCase() === currentUsername) return false;
      return true;
    });
    const skippedSelfCount = mapped.length - selectedItems.length;

    if (!selectedItems.length) {
      notify('You cannot delete your own active account.', 'warning');
      return;
    }

    const totalCount = selectedItems.length;
    openModal(`Delete ${totalCount} Selected Account${totalCount > 1 ? 's' : ''}`, `
      <div style="padding: 4px 2px;">
        <div style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:8px; padding:12px 16px; margin-bottom:14px;">
          <div style="display:flex; gap:12px; align-items:flex-start;">
            <i class="fa-solid fa-triangle-exclamation" style="color:#dc2626; font-size:20px; margin-top:2px; flex-shrink:0;"></i>
            <div>
              <strong style="color:#991b1b; font-size:15.5px; display:block;">Permanent Account Deletion Warning</strong>
              <p style="color:#b91c1c; font-size:14px; margin:4px 0 0 0; line-height:1.45;">
                You are about to permanently delete <strong>${totalCount}</strong> selected account${totalCount > 1 ? 's' : ''} from the database, including portal credentials and associated records. This action cannot be undone.
              </p>
            </div>
          </div>
        </div>
        ${skippedSelfCount > 0 ? `
          <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:9px 12px; margin-bottom:12px; font-size:13.5px; color:#92400e;">
            <i class="fa-solid fa-circle-info" style="margin-right:6px;"></i>
            Your active logged-in account was excluded and will remain untouched.
          </div>
        ` : ''}
        <div style="margin-bottom:14px;">
          <p style="font-size:14px; font-weight:700; color:#334155; margin:0 0 6px 0;">Selected Accounts (${totalCount}):</p>
          <div style="max-height:190px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc; padding:6px 10px;">
            ${selectedItems.map((item, idx) => `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 4px; ${idx < selectedItems.length - 1 ? 'border-bottom:1px solid #f1f5f9;' : ''}">
                <div style="min-width:0;">
                  <div style="font-size:14.5px; font-weight:600; color:#1e293b;">${escapeHtml(item.name || item.username)}</div>
                  <div style="font-size:13.5px; color:#64748b;">@${escapeHtml(item.username || 'N/A')}${item.email ? ` &bull; ${escapeHtml(item.email)}` : ''}</div>
                </div>
                <span class="admin-badge admin-badge-neutral" style="text-transform:capitalize;">${escapeHtml(item.roleLabel || item.roleKey || 'User')}</span>
              </div>
            `).join('')}
          </div>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #f1f5f9; padding-top:14px;">
          <button type="button" class="admin-btn admin-btn-secondary" id="btnAdminCancelBulkDeleteUsers" onclick="closeModal()">Cancel</button>
          <button type="button" class="admin-btn admin-btn-danger" id="btnAdminConfirmBulkDeleteStudents" data-confirm-btn="bulk-delete" style="background:#dc2626; border-color:#dc2626; color:#fff; font-weight:700; display:inline-flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-trash-can"></i> Permanently Delete (${totalCount}) Account${totalCount > 1 ? 's' : ''}
          </button>
        </div>
      </div>
    `);

    const bindConfirmHandler = () => {
      const confirmBtn = document.getElementById('btnAdminConfirmBulkDeleteStudents') || document.getElementById('btnAdminConfirmBulkDeleteSelected') || document.querySelector('[data-confirm-btn="bulk-delete"]');
      if (!confirmBtn) return false;
      if (confirmBtn.dataset.bound === '1') return true;
      confirmBtn.dataset.bound = '1';
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Deleting ${totalCount} Account(s)...`;
        try {
          const currentActiveRole = window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null);
          const userIds = selectedItems.map(x => Number(x.id)).filter(n => Number.isFinite(n) && n > 0);
          const usernames = selectedItems.map(x => x.username).filter(Boolean);

          const res = await fetch(getApiEndpoint('api/users.php'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'bulk_delete_users',
              userIds,
              user_ids: userIds,
              usernames,
              actorUsername: currentUser.username || 'admin',
              actorRole: currentUser.role || 'admin',
            })
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json || !json.success) {
            throw new Error(json?.error || `Failed to delete selected accounts (HTTP ${res.status}).`);
          }

          const deletedIds = new Set((json.data?.deletedUserIds || userIds).map(v => String(v)));
          const deletedUsers = new Set(selectedItems.map(x => x.username.toLowerCase()).filter(Boolean));
          const deletedNames = new Set(selectedItems.map(x => x.name.toLowerCase()).filter(Boolean));

          updateAdminSection(currentUser, 'User Accounts', (sectionData) => {
            if (Array.isArray(sectionData?.table?.rows)) {
              sectionData.table.rows = sectionData.table.rows.filter(r => {
                const rId = String(r._id ?? r._user?.id ?? '');
                const rName = String(r[0] || '').trim().toLowerCase();
                const rUser = String(r._user?.username || r[3] || '').trim().toLowerCase();
                return !deletedIds.has(rId) && !deletedUsers.has(rUser) && !deletedNames.has(rName);
              });
            }
          });

          try {
            if (typeof localStorage !== 'undefined') {
              const rawUsers = localStorage.getItem('capstone_users');
              if (rawUsers) {
                const usersArr = JSON.parse(rawUsers);
                if (Array.isArray(usersArr)) {
                  const filtered = usersArr.filter(u => {
                    const uId = String(u.id ?? '');
                    const uName = String(u.username || '').toLowerCase();
                    const fName = String(u.fullName || u.name || '').toLowerCase();
                    return !deletedIds.has(uId) && !deletedUsers.has(uName) && !deletedNames.has(fName);
                  });
                  localStorage.setItem('capstone_users', JSON.stringify(filtered));
                }
              }
            }
          } catch (e) {}

          purgeLocalStudentCaches(selectedItems);

          if (currentActiveRole && currentActiveRole !== 'all') {
            window.__adminActiveRoleFilter = currentActiveRole;
            try { sessionStorage.setItem('capstone_admin_user_role_filter', currentActiveRole); } catch (e) {}
          }

          closeModal();
          notify(json.data?.message || `Successfully deleted ${totalCount} account(s).`, 'success');
          if (typeof window.ensureDatabaseReady === 'function') {
            await window.ensureDatabaseReady().catch(() => {});
          }
          refreshAdminWorkspace();
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = `<i class="fa-solid fa-trash-can"></i> Permanently Delete (${totalCount}) Account${totalCount > 1 ? 's' : ''}`;
          notify(err.message || 'Bulk deletion failed.', 'error');
        }
      });
      return true;
    };

    if (!bindConfirmHandler()) {
      setTimeout(bindConfirmHandler, 50);
    }
  };

  window.adminBulkDeleteStudents = function(tableId) {
    return window.adminBulkDeleteSelected(tableId);
  };

  window.adminToggleUserStatusRow = function(userId, username, targetStatus) {
    const isActivating = String(targetStatus).toLowerCase() === 'active';
    const actionLabel = isActivating ? 'Activate' : 'Deactivate';
    const confirmHtml = `
      <div style="display:flex; flex-direction:column; gap:14px; padding:4px 0;">
        <p style="margin:0; font-size:14.5px; line-height:1.55;">
          Are you sure you want to <strong>${actionLabel.toLowerCase()}</strong> account <strong>@${escapeHtml(username)}</strong>?
        </p>
        ${!isActivating ? `<p style="margin:0; font-size:13.5px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 12px;"><i class="fa-solid fa-triangle-exclamation"></i> This user will be immediately logged out if currently signed in and will not be able to log in until reactivated.</p>` : ''}
        <div style="display:flex; justify-content:flex-end; gap:10px; padding-top:8px; border-top:1px solid #e2e8f0;">
          <button type="button" id="adminToggleStatusCancelBtn" class="admin-btn admin-btn-secondary" style="height:38px; padding:0 16px; font-size:14px;">Cancel</button>
          <button type="button" id="adminToggleStatusConfirmBtn" class="admin-btn ${isActivating ? 'admin-btn-primary' : 'admin-btn-danger'}" style="height:38px; padding:0 18px; font-size:14px; ${isActivating ? '' : 'background:#dc2626; border-color:#dc2626; color:#ffffff;'}">
            <i class="fa-solid ${isActivating ? 'fa-user-check' : 'fa-user-slash'}"></i> Confirm ${actionLabel}
          </button>
        </div>
      </div>
    `;
    openModal(`Confirm Account ${actionLabel}`, confirmHtml, () => {
      document.getElementById('adminToggleStatusCancelBtn')?.addEventListener('click', closeModal);
      const confirmBtn = document.getElementById('adminToggleStatusConfirmBtn');
      confirmBtn?.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${actionLabel}...`;
        try {
          const currentUser = window.currentUser || {};
          await updateUser(userId || username, { status: targetStatus }, currentUser);
          applyUserStatusToSection(currentUser, {
            userIds: userId ? [userId] : [],
            usernames: username ? [username] : [],
            status: targetStatus
          });
          if (!isActivating) {
            emitBridgeEvent(BRIDGE_EVENTS.USER_DEACTIVATED, {
              userIds: userId ? [userId] : [],
              usernames: username ? [username] : [],
              username,
              status: targetStatus
            });
          }
          closeModal();
          showToast(`User "${username}" is now ${targetStatus}.`, 'success');
          refreshAdminWorkspace();
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = `<i class="fa-solid ${isActivating ? 'fa-user-check' : 'fa-user-slash'}"></i> Confirm ${actionLabel}`;
          showToast('Failed to update status: ' + err.message, 'error');
        }
      });
    });
  };

  window.adminResetUserPasswordPrompt = async function(userId, username, fullName) {
    const generatedPassword = generateComplexPassword();
    const inputPassword = await openAppPrompt({
      title: 'Reset User Password',
      message: `Enter new password (min 4 characters) for ${fullName || username}:`,
      defaultValue: generatedPassword,
      placeholder: 'Minimum 4 characters',
      confirmLabel: 'Reset Password',
      required: true,
      validator: (val) => validateComplexPassword(String(val || '').trim())
    });
    if (!inputPassword) return;
    const cleanPassword = inputPassword.trim();
    const pwErr = validateComplexPassword(cleanPassword);
    if (pwErr) {
      showToast(pwErr, 'error');
      return;
    }
    try {
      let currentUser = window.currentUser || null;
      if (!currentUser || !currentUser.username) {
        try { currentUser = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
      }
      await updateUser(userId || username, { password: cleanPassword }, currentUser);
      showToast(`Password for "${username}" reset to "${cleanPassword}".`, 'success');
    } catch (err) {
      showToast('Failed to reset password: ' + (err?.message || 'Unknown error'), 'error');
    }
  };
}

export {
  buildTableBlock,
  adminExportTablePDF,
  adminExportTableExcel,
  adminPrintTable,
  adminExportRowPDF,
  adminExportRowExcel,
  adminPrintRowDetails,
  adminViewRecordDetails,
  escapeHtml,
  getAdminIcon,
  getStatusBadge,
  buildSectionHighlights,
  setupReportsAnalyticsListeners,
  refreshReportsTable,
  getAdminStorageKey,
  readAdminState,
  persistAdminSectionData,
  updateAdminSection,
  refreshAdminWorkspace
};


