import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, generateComplexPassword, validateComplexPassword, openAppConfirm } from '../../../utils/security.js?v=20261208_v1';
import { getAllUsers, getCachedUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../../storage/userStorage.js?v=20261206_v12';
import { getAllPartners, getCachedPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus } from '../../../storage/partnerStorage.js?v=20261208_v14';
import { getAllTracks, getTrackById, createTrack } from '../../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../../storage/auditStorage.js';
import { getAllAcademicRecords, getCachedAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../../storage/academicStorage.js?v=20261208_v4';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../../storage/announcementStorage.js?v=20261209_v23';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../../storage/systemSettingsStorage.js';
import { renderThemeSettingsCard } from '../../../utils/theme.js';
import { faIcon, resolveIconKey, avatarDataUri } from '../../../utils/icons.js';
import { buildTableBlock, escapeHtml, getAdminIcon, getStatusBadge, updateAdminSection, refreshAdminWorkspace } from '../adminTables.js?v=20261209_v23';
import {
  showToast, clearFormErrors, showFormErrors, openInteractiveModal, openConfirmModal, openFormModal,
  showManagePartner, showEditAccount, showAnalytics, showAuditDetails, showAddPartner, showAddAccount, showAddTrack
} from '../adminModals.js?v=20261209_v23';
import {
  BRIDGE_EVENTS,
  emitBridgeEvent,
  notifyStudentDeployed
} from '../../../storage/connectivityBridge.js';

function normalizeCompanyKey(raw = '') {
  return String(raw || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseCompanyAssignmentsList(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) {
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) items = parsed;
          else items = [trimmed];
        } catch (e) {
          items = [trimmed];
        }
      } else if (trimmed.includes('||') || trimmed.includes(';')) {
        items = trimmed.split(/\s*(?:\|\||;)\s*/);
      } else {
        items = [trimmed];
      }
    }
  }
  const seen = new Set();
  const out = [];
  items.forEach((item) => {
    const clean = String(item || '').trim();
    if (!clean) return;
    const low = normalizeCompanyKey(clean);
    if (!low || ['unassigned', 'not assigned', 'none', 'null', 'n/a'].includes(low)) return;
    if (seen.has(low)) return;
    seen.add(low);
    out.push(clean);
  });
  return out;
}

function buildOccupiedMonitorCompanyMap(usersList = [], { excludeId = null, excludeUsername = '' } = {}) {
  const map = new Map();
  const exId = excludeId != null ? String(excludeId).trim() : '';
  const exUname = String(excludeUsername || '').trim().toLowerCase();

  (usersList || []).forEach((u) => {
    const statusLower = String(u.status || 'active').trim().toLowerCase();
    if (statusLower === 'deleted' || statusLower === 'inactive' || statusLower === 'suspended') return;
    const roleLower = String(u.role || '').trim().toLowerCase();
    const subRoleLower = String(u.subRole || u.sub_role || '').trim().toLowerCase();
    const isMonitorCapable =
      roleLower.includes('teacher') ||
      roleLower.includes('adviser') ||
      roleLower.includes('monitor') ||
      subRoleLower === 'monitor';
    if (!isMonitorCapable) return;

    const uId = u.id != null ? String(u.id).trim() : '';
    const uNameLower = String(u.username || '').trim().toLowerCase();
    if (exId && uId && exId === uId) return;
    if (exUname && uNameLower && exUname === uNameLower) return;

    const rawCompanies = (Array.isArray(u.companyAssignments) && u.companyAssignments.length > 0)
      ? u.companyAssignments
      : (u.companyAssignment || u.company_assignment || u.company || '');
    const companies = parseCompanyAssignmentsList(rawCompanies);
    companies.forEach((comp) => {
      const key = normalizeCompanyKey(comp);
      if (!key || map.has(key)) return;
      map.set(key, {
        fullName: u.fullName || u.full_name || u.displayName || u.username || 'Monitor',
        username: u.username || ''
      });
    });
  });

  return map;
}

function buildCompanyChecklistOptionsHtml({ prefix, partners = [], selectedList = [], occupiedOwners = new Map() }) {
  const selectedNorm = new Set(selectedList.map(c => normalizeCompanyKey(c)).filter(Boolean));
  const seenNorm = new Set();
  const companyNames = [];
  (partners || []).forEach((p) => {
    const name = String(p.companyName || p.name || '').trim();
    if (!name) return;
    const low = normalizeCompanyKey(name);
    if (!low || seenNorm.has(low)) return;
    seenNorm.add(low);
    companyNames.push(name);
  });
  selectedList.forEach((name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const low = normalizeCompanyKey(clean);
    if (!low || seenNorm.has(low)) return;
    seenNorm.add(low);
    companyNames.push(clean);
  });

  if (companyNames.length === 0) {
    return `<div style="padding:14px; text-align:center; color:#64748b; font-size:13.5px;">No partner companies found yet. Add partner companies in Industry Partners first.</div>`;
  }

  return companyNames.map((compName) => {
    const compKey = normalizeCompanyKey(compName);
    const isChecked = selectedNorm.has(compKey);
    const owner = !isChecked && occupiedOwners instanceof Map ? occupiedOwners.get(compKey) : null;
    if (owner) {
      return `
        <label class="mon-comp-item mon-comp-item-locked" data-company-label="${escapeHtml(compKey)}" title="Already assigned to ${escapeHtml(owner.fullName)} (@${escapeHtml(owner.username)})" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; border:1px solid #cbd5e1; background:#f1f5f9; color:#64748b; border-radius:8px; cursor:not-allowed; font-size:14px; font-weight:600; opacity:0.78;">
          <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
            <input type="checkbox" class="${prefix}-company-checkbox" value="${escapeHtml(compName)}" disabled style="position:absolute; opacity:0; width:1px; height:1px; pointer-events:none;" />
            <i class="fa-solid fa-lock ${prefix}-comp-building-icon" style="font-size:13px; color:#94a3b8; flex-shrink:0;"></i>
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(compName)}</span>
          </div>
          <span style="font-size:11.5px; font-weight:600; padding:2px 8px; border-radius:999px; background:#e2e8f0; color:#475569; white-space:nowrap; flex-shrink:0;">
            Assigned: @${escapeHtml(owner.username || owner.fullName)}
          </span>
        </label>
      `;
    }
    return `
      <label class="mon-comp-item" data-company-label="${escapeHtml(compKey)}" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; border:1px solid ${isChecked ? '#0f766e' : '#e2e8f0'}; background:${isChecked ? 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)' : '#f8fafc'}; color:${isChecked ? '#ffffff' : '#1e293b'}; border-radius:8px; cursor:pointer; font-size:14px; font-weight:600; transition:all 0.15s ease; box-shadow:${isChecked ? '0 2px 8px rgba(13,148,136,0.28)' : 'none'};">
        <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
          <input type="checkbox" class="${prefix}-company-checkbox" value="${escapeHtml(compName)}" ${isChecked ? 'checked' : ''} style="position:absolute; opacity:0; width:1px; height:1px; pointer-events:none;" />
          <i class="fa-solid fa-building ${prefix}-comp-building-icon" style="font-size:13.5px; color:${isChecked ? '#ccfbf1' : '#64748b'}; flex-shrink:0;"></i>
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(compName)}">${escapeHtml(compName)}</span>
        </div>
        <span class="${prefix}-comp-check-badge" style="display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:999px; background:${isChecked ? 'rgba(255,255,255,0.22)' : '#e2e8f0'}; color:${isChecked ? '#ffffff' : '#94a3b8'}; font-size:12px; flex-shrink:0;">
          <i class="fa-solid ${isChecked ? 'fa-check' : 'fa-plus'}"></i>
        </span>
      </label>
    `;
  }).join('');
}

function refreshCompanyChecklistWidget({ prefix, partners = [], occupiedOwners = new Map() }) {
  const listContainer = document.getElementById(`${prefix}CompanyListContainer`);
  if (!listContainer) return;
  const currentSelected = Array.from(listContainer.querySelectorAll(`.${prefix}-company-checkbox:checked`))
    .map(cb => String(cb.value || '').trim())
    .filter(Boolean);
  const filteredSelected = currentSelected.filter((name) => {
    const owner = occupiedOwners instanceof Map ? occupiedOwners.get(normalizeCompanyKey(name)) : null;
    return !owner;
  });
  listContainer.innerHTML = buildCompanyChecklistOptionsHtml({
    prefix,
    partners,
    selectedList: filteredSelected,
    occupiedOwners
  });
  syncCompanyDropdownVisuals(prefix);
}

function buildCompanyChecklistMarkup({ prefix, partners = [], selectedList = [], isRequired = false, occupiedOwners = new Map() }) {
  const placeholderText = isRequired
    ? '-- Required: Select Partner Company / Companies --'
    : '-- Optional: Select Partner Company / Companies --';

  const renderTriggerPills = (selected) => {
    if (!selected || selected.length === 0) {
      return `<span style="color:#64748b; font-weight:500; font-size:14px;">${placeholderText}</span>`;
    }
    return selected.map((name) => (
      `<span style="display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:999px; background:#0f766e; color:#ffffff; font-size:12.5px; font-weight:600; box-shadow:0 1px 2px rgba(15,118,110,0.2);">
         <i class="fa-solid fa-check" style="font-size:10.5px;"></i>
         <span>${escapeHtml(name)}</span>
       </span>`
    )).join('');
  };

  const optionsHtml = buildCompanyChecklistOptionsHtml({
    prefix,
    partners,
    selectedList,
    occupiedOwners
  });

  const reqBadgeHtml = isRequired
    ? `<span class="required-star">*</span> <span style="font-weight:500; color:#64748b; font-size:13px;">(Required &bull; 1 Monitor per Company)</span>`
    : `<span style="font-weight:500; color:#64748b; font-size:13px;">(Optional &bull; 1 Monitor per Company)</span>`;

  const hintText = isRequired
    ? 'Required for Teacher Monitor: Pick available partner companies (1 monitor per company; companies assigned to another monitor are locked).'
    : 'Optional: Pick available partner companies (1 monitor per company; companies assigned to another monitor are locked).';

  return `
    <div class="user-field-group full-width" id="${prefix}CompanyDropdownRoot" data-required="${isRequired ? '1' : '0'}" style="position:relative;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
        <label for="${prefix}CompanyDropdownTrigger" style="margin:0;">
          Assigned Partner Company / Companies <span id="${prefix}CompanyReqTag">${reqBadgeHtml}</span>
        </label>
        <div style="display:flex; align-items:center; gap:8px;">
          <span id="${prefix}CompanyCountBadge" style="font-size:12.5px; font-weight:700; color:#0f766e; background:rgba(13,148,136,0.1); padding:3px 9px; border-radius:999px;">
            ${selectedList.length} selected
          </span>
          <button type="button" id="${prefix}ClearCompaniesBtn" style="font-size:12.5px; font-weight:600; color:#64748b; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; padding:3px 9px; cursor:pointer;">
            Clear
          </button>
        </div>
      </div>

      <!-- Dropdown Trigger -->
      <button type="button" id="${prefix}CompanyDropdownTrigger" aria-expanded="false" style="width:100%; min-height:44px; padding:8px 12px; border:1px solid #cbd5e1; border-radius:8px; background:#ffffff; cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:10px; text-align:left; transition:border-color 0.15s ease, box-shadow 0.15s ease;">
        <div id="${prefix}CompanyTriggerContent" style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; flex:1; min-width:0;">
          ${renderTriggerPills(selectedList)}
        </div>
        <i id="${prefix}CompanyChevron" class="fa-solid fa-chevron-down" style="color:#475569; font-size:13px; flex-shrink:0; transition:transform 0.2s ease;"></i>
      </button>

      <!-- Collapsible Dropdown Menu -->
      <div id="${prefix}CompanyDropdownMenu" style="display:none; margin-top:6px; border:1px solid #0f766e; border-radius:10px; background:#ffffff; box-shadow:0 10px 25px -5px rgba(15, 23, 42, 0.16); padding:10px;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
          <div class="user-input-icon-wrap" style="flex:1; margin:0;">
            <input type="text" id="${prefix}CompanySearchInput" placeholder="Search partner companies..." autocomplete="off" style="width:100%; padding:8px 12px 8px 34px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px;" />
            <i class="fa-solid fa-magnifying-glass input-icon"></i>
          </div>
          <button type="button" id="${prefix}DoneCompaniesBtn" style="padding:8px 14px; border-radius:8px; border:none; background:#0f766e; color:#ffffff; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;">
            Done
          </button>
        </div>
        <div id="${prefix}CompanyListContainer" style="max-height:200px; overflow-y:auto; display:flex; flex-direction:column; gap:5px; padding-right:2px;">
          ${optionsHtml}
        </div>
      </div>

      <span id="${prefix}CompanyFieldHint" class="user-field-hint">${hintText}</span>
    </div>
  `;
}

function syncCompanyDropdownVisuals(prefix) {
  const rootEl = document.getElementById(`${prefix}CompanyDropdownRoot`);
  const listContainer = document.getElementById(`${prefix}CompanyListContainer`);
  const countBadge = document.getElementById(`${prefix}CompanyCountBadge`);
  const triggerContent = document.getElementById(`${prefix}CompanyTriggerContent`);
  const isRequired = rootEl?.dataset?.required === '1';
  const placeholderText = isRequired
    ? '-- Required: Select Partner Company / Companies --'
    : '-- Optional: Select Partner Company / Companies --';
  const checkboxes = listContainer ? Array.from(listContainer.querySelectorAll(`.${prefix}-company-checkbox`)) : [];
  const selectedNames = [];

  checkboxes.forEach((cb) => {
    const label = cb.closest('.mon-comp-item');
    if (cb.disabled) return;
    if (cb.checked) {
      const val = String(cb.value || '').trim();
      if (val) selectedNames.push(val);
    }
    if (label) {
      label.style.borderColor = cb.checked ? '#0f766e' : '#e2e8f0';
      label.style.background = cb.checked ? 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)' : '#f8fafc';
      label.style.color = cb.checked ? '#ffffff' : '#1e293b';
      label.style.boxShadow = cb.checked ? '0 2px 8px rgba(13,148,136,0.28)' : 'none';
      const iconEl = label.querySelector(`.${prefix}-comp-building-icon`);
      if (iconEl) iconEl.style.color = cb.checked ? '#ccfbf1' : '#64748b';
      const badgeEl = label.querySelector(`.${prefix}-comp-check-badge`);
      if (badgeEl) {
        badgeEl.style.background = cb.checked ? 'rgba(255,255,255,0.22)' : '#e2e8f0';
        badgeEl.style.color = cb.checked ? '#ffffff' : '#94a3b8';
        badgeEl.innerHTML = `<i class="fa-solid ${cb.checked ? 'fa-check' : 'fa-plus'}"></i>`;
      }
    }
  });

  if (countBadge) countBadge.textContent = `${selectedNames.length} selected`;
  if (triggerContent) {
    if (selectedNames.length === 0) {
      triggerContent.innerHTML = `<span style="color:#64748b; font-weight:500; font-size:14px;">${placeholderText}</span>`;
    } else {
      triggerContent.innerHTML = selectedNames.map((name) => (
        `<span style="display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:999px; background:#0f766e; color:#ffffff; font-size:12.5px; font-weight:600; box-shadow:0 1px 2px rgba(15,118,110,0.2);">
           <i class="fa-solid fa-check" style="font-size:10.5px;"></i>
           <span>${escapeHtml(name)}</span>
         </span>`
      )).join('');
    }
  }
}

function setCompanyChecklistRequired(prefix, isRequired) {
  const rootEl = document.getElementById(`${prefix}CompanyDropdownRoot`);
  if (rootEl) rootEl.dataset.required = isRequired ? '1' : '0';
  const reqTagEl = document.getElementById(`${prefix}CompanyReqTag`);
  if (reqTagEl) {
    reqTagEl.innerHTML = isRequired
      ? `<span class="required-star">*</span> <span style="font-weight:500; color:#64748b; font-size:13px;">(Required &bull; 1 Monitor per Company)</span>`
      : `<span style="font-weight:500; color:#64748b; font-size:13px;">(Optional &bull; 1 Monitor per Company)</span>`;
  }
  const secTagEl = document.getElementById(`${prefix}CompanySectionReqTag`);
  if (secTagEl) {
    secTagEl.innerHTML = isRequired
      ? `<span class="required-star">*</span> <span style="font-weight:600; font-size:13px; color:#b91c1c; margin-left:4px;">(Required for Teacher Monitor)</span>`
      : `<span style="font-weight:500; font-size:13px; color:#64748b; margin-left:6px;">(Optional)</span>`;
  }
  const hintEl = document.getElementById(`${prefix}CompanyFieldHint`);
  if (hintEl) {
    hintEl.textContent = isRequired
      ? 'Required for Teacher Monitor: Pick available partner companies (1 monitor per company; companies assigned to another monitor are locked).'
      : 'Optional: Pick available partner companies (1 monitor per company; companies assigned to another monitor are locked).';
  }
  syncCompanyDropdownVisuals(prefix);
}

function bindCompanyChecklistWidget(prefix) {
  const rootEl = document.getElementById(`${prefix}CompanyDropdownRoot`);
  const triggerBtn = document.getElementById(`${prefix}CompanyDropdownTrigger`);
  const menuEl = document.getElementById(`${prefix}CompanyDropdownMenu`);
  const chevronEl = document.getElementById(`${prefix}CompanyChevron`);
  const searchInput = document.getElementById(`${prefix}CompanySearchInput`);
  const listContainer = document.getElementById(`${prefix}CompanyListContainer`);
  const clearBtn = document.getElementById(`${prefix}ClearCompaniesBtn`);
  const doneBtn = document.getElementById(`${prefix}DoneCompaniesBtn`);

  const setOpen = (open) => {
    if (!menuEl || !triggerBtn) return;
    menuEl.style.display = open ? 'block' : 'none';
    triggerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    triggerBtn.style.borderColor = open ? '#0f766e' : '#cbd5e1';
    triggerBtn.style.boxShadow = open ? '0 0 0 3px rgba(15,118,110,0.12)' : 'none';
    if (chevronEl) chevronEl.style.transform = open ? 'rotate(180deg)' : 'rotate(0deg)';
    if (open && searchInput) {
      setTimeout(() => searchInput.focus(), 20);
    }
  };

  if (triggerBtn && menuEl) {
    triggerBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isCurrentlyOpen = menuEl.style.display === 'block';
      setOpen(!isCurrentlyOpen);
    });
  }

  if (doneBtn) {
    doneBtn.addEventListener('click', (e) => {
      e.preventDefault();
      setOpen(false);
    });
  }

  if (rootEl && menuEl) {
    const onDocClick = (e) => {
      if (!document.body.contains(rootEl)) {
        document.removeEventListener('click', onDocClick);
        return;
      }
      if (!rootEl.contains(e.target) && menuEl.style.display === 'block') {
        setOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
  }

  if (listContainer) {
    listContainer.addEventListener('change', (e) => {
      if (e.target && e.target.classList && e.target.classList.contains(`${prefix}-company-checkbox`)) {
        syncCompanyDropdownVisuals(prefix);
      }
    });
  }

  if (searchInput && listContainer) {
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      listContainer.querySelectorAll('.mon-comp-item').forEach((label) => {
        const text = label.dataset.companyLabel || '';
        label.style.display = (!q || text.includes(q)) ? 'flex' : 'none';
      });
    });
  }

  if (clearBtn && listContainer) {
    clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      listContainer.querySelectorAll(`.${prefix}-company-checkbox`).forEach((cb) => {
        if (!cb.disabled) cb.checked = false;
      });
      syncCompanyDropdownVisuals(prefix);
    });
  }

  return () => {
    if (!listContainer) return [];
    return Array.from(listContainer.querySelectorAll(`.${prefix}-company-checkbox:checked`))
      .map(cb => String(cb.value || '').trim())
      .filter(Boolean);
  };
}

function clearCompanyChecklistWidget(prefix) {
  const listContainer = document.getElementById(`${prefix}CompanyListContainer`);
  const menuEl = document.getElementById(`${prefix}CompanyDropdownMenu`);
  const triggerBtn = document.getElementById(`${prefix}CompanyDropdownTrigger`);
  const chevronEl = document.getElementById(`${prefix}CompanyChevron`);
  if (listContainer) {
    listContainer.querySelectorAll(`.${prefix}-company-checkbox`).forEach((cb) => {
      cb.checked = false;
    });
  }
  syncCompanyDropdownVisuals(prefix);
  if (menuEl) menuEl.style.display = 'none';
  if (triggerBtn) {
    triggerBtn.setAttribute('aria-expanded', 'false');
    triggerBtn.style.borderColor = '#cbd5e1';
    triggerBtn.style.boxShadow = 'none';
  }
  if (chevronEl) chevronEl.style.transform = 'rotate(0deg)';
}

function getUnifiedTrackStrands(academicRecords = []) {
  const strandMap = new Map();

  (academicRecords || []).forEach(r => {
    const sc = String(r.strandCode || r.strand_code || '').trim();
    if (!sc) return;
    const scUpper = sc.toUpperCase();
    const sn = String(r.strandName || r.strand_name || '').trim();
    if (strandMap.has(scUpper)) {
      const existing = strandMap.get(scUpper);
      if (sn && !existing.label.toLowerCase().includes(sn.toLowerCase())) {
        existing.label = `${sc} - ${sn}`;
      }
    } else {
      strandMap.set(scUpper, {
        code: sc,
        label: sn ? `${sc} - ${sn}` : sc
      });
    }
  });

  return Array.from(strandMap.values());
}

function setupTeacherTrackStrandCascading({
  trackStrandSelect,
  sectionSelect,
  academicRecords,
  occupiedSections,
  initialTrackStrand = '',
  initialSection = ''
}) {
  if (!trackStrandSelect || !sectionSelect) return;

  const trackStrands = getUnifiedTrackStrands(academicRecords);

  if (trackStrands.length === 0) {
    trackStrandSelect.innerHTML = '<option value="">-- No track / strand found (Add in Academic Setup) --</option>';
  } else {
    trackStrandSelect.innerHTML = '<option value="">-- Select Track / Strand --</option>';
  }
  let matchedTrackStrand = '';
  const initNorm = String(initialTrackStrand || '').trim().toLowerCase();

  trackStrands.forEach(ts => {
    const opt = document.createElement('option');
    opt.value = ts.code;
    opt.textContent = ts.label;

    const tsCodeNorm = ts.code.toLowerCase();
    const isExact = initNorm && tsCodeNorm === initNorm;
    const isIncluded = initNorm && (tsCodeNorm.includes(initNorm) || (initNorm.length >= 3 && initNorm.includes(tsCodeNorm)));

    if (!matchedTrackStrand && (isExact || isIncluded)) {
      opt.selected = true;
      matchedTrackStrand = ts.code;
    }
    trackStrandSelect.appendChild(opt);
  });

  const updateSectionsForTrackStrand = (selectedStrand, targetSection = '') => {
    sectionSelect.innerHTML = '';
    if (!selectedStrand) {
      sectionSelect.innerHTML = '<option value="">-- Select Track / Strand first --</option>';
      return;
    }

    const sNorm = selectedStrand.toLowerCase().trim();

    // Filter sections strictly belonging to this track/strand from academic records
    const matchingRecs = (academicRecords || []).filter(r => {
      const rCode = String(r.strandCode || '').toLowerCase().trim();
      const rName = String(r.strandName || '').toLowerCase().trim();
      if (!rCode && !rName) return false;
      return (
        rCode === sNorm ||
        (sNorm.includes(rCode) && rCode.length >= 3) ||
        (rCode.includes(sNorm) && sNorm.length >= 3) ||
        (rName && rName === sNorm) ||
        (rName && sNorm.includes(rName) && rName.length >= 4)
      );
    });

    const uniqueSecs = Array.from(new Set(matchingRecs.map(r => String(r.sectionName || '').trim()).filter(Boolean)));

    if (uniqueSecs.length === 0) {
      sectionSelect.innerHTML = '<option value="" disabled>-- No sections found for this track/strand (Add in Academic Setup) --</option>';
      return;
    }

    sectionSelect.innerHTML = '<option value="">-- Select Section --</option>';
    uniqueSecs.forEach(sec => {
      const isOccupied = isTeacherSectionOccupied(occupiedSections, sNorm, sec);
      const isCurrent = targetSection && targetSection.toLowerCase() === sec.toLowerCase();

      const opt = document.createElement('option');
      opt.value = sec;
      if (isOccupied && !isCurrent) {
        opt.disabled = true;
        opt.textContent = `${sec} (Occupied by another teacher)`;
      } else {
        opt.textContent = sec;
      }
      if (isCurrent) {
        opt.selected = true;
      }
      sectionSelect.appendChild(opt);
    });
  };

  trackStrandSelect.onchange = () => {
    updateSectionsForTrackStrand(trackStrandSelect.value, '');
  };

  const curStrand = matchedTrackStrand || trackStrandSelect.value;
  if (curStrand) {
    updateSectionsForTrackStrand(curStrand, initialSection);
  } else {
    updateSectionsForTrackStrand('', '');
  }
}

function getUser() { return window.currentUser || null; }

function parseFullName(fullName = '') {
  const raw = String(fullName || '').trim();
  if (!raw) {
    return { firstName: '', middleName: '', lastName: '', suffix: '' };
  }

  const suffixList = ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv', 'v', 'vi'];
  const parts = raw.split(/\s+/);
  let suffix = '';

  if (parts.length > 1) {
    const lastPart = parts[parts.length - 1];
    const cleanLast = lastPart.toLowerCase().replace(/\.$/, '');
    if (suffixList.includes(cleanLast) || suffixList.includes(lastPart.toLowerCase())) {
      suffix = parts.pop();
    }
  }

  if (parts.length === 1) {
    return { firstName: parts[0], middleName: '', lastName: '', suffix };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], middleName: '', lastName: parts[1], suffix };
  }
  if (parts.length === 3) {
    return { firstName: parts[0], middleName: parts[1], lastName: parts[2], suffix };
  }

  return {
    firstName: parts.slice(0, -2).join(' '),
    middleName: parts[parts.length - 2],
    lastName: parts[parts.length - 1],
    suffix
  };
}

function normalizeTeacherStrandKey(val = '') {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, '');
}

function isTeacherSectionOccupied(occupiedSections, trackVal = '', sectionVal = '') {
  if (!(occupiedSections instanceof Set) || !sectionVal) return false;
  const trkNorm = normalizeTeacherStrandKey(trackVal);
  const secNorm = String(sectionVal || '').trim().toLowerCase();
  if (!secNorm) return false;
  if (trkNorm) {
    return occupiedSections.has(`${trkNorm}::${secNorm}`) || occupiedSections.has(`::${secNorm}`);
  }
  return occupiedSections.has(`::${secNorm}`);
}

function computeOccupiedTeacherSections(allUsers = [], { excludeId = null, excludeUsername = '' } = {}) {
  const exId = excludeId !== null && excludeId !== undefined ? String(excludeId) : '';
  const exUname = String(excludeUsername || '').trim().toLowerCase();
  return new Set(
    (allUsers || [])
      .filter(u => {
        if (!['teacher', 'adviser'].includes(String(u.role || '').toLowerCase())) return false;
        const st = String(u.status || 'active').toLowerCase();
        if (st === 'deleted' || st === 'inactive') return false;
        if (exId && String(u.id) === exId) return false;
        if (exUname && String(u.username || '').trim().toLowerCase() === exUname) return false;
        return true;
      })
      .map(u => {
        const secNorm = String(u.sectionAssignment || u.section_assignment || u.advisorySection || u.section || '').trim().toLowerCase();
        if (!secNorm) return '';
        const trkNorm = normalizeTeacherStrandKey(u.track || u.strand || '');
        return `${trkNorm}::${secNorm}`;
      })
      .filter(Boolean)
  );
}

function buildPartnerSelectOptionsHtml(partners = [], selectedCompany = '') {
  const selNorm = String(selectedCompany || '').trim().toLowerCase();
  return (partners || []).map(p => {
    const pName = p.companyName || p.name || '';
    const isSel = selNorm && pName.trim().toLowerCase() === selNorm;
    return `<option value="${escapeHtml(pName)}" ${isSel ? 'selected' : ''}>${escapeHtml(pName)}</option>`;
  }).join('');
}

/**
 * Return cached user/partner/academic data immediately when warm so Add/Edit modals open in 0ms,
 * while refreshing all 3 sources in parallel in the background (or awaiting in parallel if cold).
 */
async function loadUserFormContext() {
  const cachedUsers = getCachedUsers();
  const cachedPartners = getCachedPartners();
  const cachedAcademic = getCachedAcademicRecords();

  const refreshPromise = Promise.all([
    getAllUsers().catch(() => cachedUsers || []),
    getAllPartners().catch(() => cachedPartners || []),
    getAllAcademicRecords().catch(() => cachedAcademic || [])
  ]);

  const hasWarmCache =
    (Array.isArray(cachedUsers) && cachedUsers.length > 0) ||
    (Array.isArray(cachedPartners) && cachedPartners.length > 0) ||
    (Array.isArray(cachedAcademic) && cachedAcademic.length > 0);

  if (hasWarmCache) {
    return {
      allUsers: Array.isArray(cachedUsers) ? cachedUsers : [],
      partners: Array.isArray(cachedPartners) ? cachedPartners : [],
      academicRecords: Array.isArray(cachedAcademic) ? cachedAcademic : [],
      refreshPromise
    };
  }

  const [allUsers, partners, academicRecords] = await refreshPromise;
  return {
    allUsers: Array.isArray(allUsers) ? allUsers : [],
    partners: Array.isArray(partners) ? partners : [],
    academicRecords: Array.isArray(academicRecords) ? academicRecords : [],
    refreshPromise: null
  };
}

const openUserForm = async (mode = 'create', initialValues = {}) => {
  let selectedRole = initialValues.role || 'Teacher';
  if (selectedRole.toLowerCase() === 'admin') {
    selectedRole = 'Teacher';
  }
  const selectedStatus = initialValues.status || 'Active';
  const currentUser = getUser();

  const parsedInitName = parseFullName(initialValues.fullName || '');
  const initFirstName = initialValues.firstName || parsedInitName.firstName || '';
  const initMiddleName = initialValues.middleName || parsedInitName.middleName || '';
  const initLastName = initialValues.lastName || parsedInitName.lastName || '';
  const initSuffix = initialValues.suffix || parsedInitName.suffix || '';

  let { allUsers, partners, academicRecords, refreshPromise } = await loadUserFormContext();

  let userRecord = null;
  const targetId = initialValues.id;
  const targetUname = String(initialValues.username || '').toLowerCase();
  if (targetId || targetUname) {
    userRecord = allUsers.find(u => (targetId && String(u.id) === String(targetId)) || (targetUname && String(u.username).toLowerCase() === targetUname));
  }

  const currentSection = String(initialValues.sectionAssignment || initialValues.section || '').trim();
  let occupiedSections = computeOccupiedTeacherSections(allUsers);

  const initialMonCompanies = parseCompanyAssignmentsList(initialValues.companyAssignments || initialValues.companyAssignment || initialValues.company);
  const singleInitialCompany = initialMonCompanies.length === 1 ? initialMonCompanies[0] : (initialValues.companyAssignment || initialValues.company || '');

  const partnerOptions = buildPartnerSelectOptionsHtml(partners, singleInitialCompany);

  const isCreateMonRequired = selectedRole.toLowerCase() === 'monitor';
  const createOccupiedCompanyOwners = buildOccupiedMonitorCompanyMap(allUsers, {
    excludeId: mode === 'edit' ? initialValues.id : null,
    excludeUsername: mode === 'edit' ? initialValues.username : ''
  });
  const addMonCompanyChecklistHtml = buildCompanyChecklistMarkup({
    prefix: 'addMon',
    partners,
    selectedList: initialMonCompanies,
    isRequired: isCreateMonRequired,
    occupiedOwners: createOccupiedCompanyOwners
  });

  const currentTeacherStrand = String(initialValues.track || initialValues.strand || '').trim();

  const content = `
    <div class="user-modal-wrapper">
      <div class="user-modal-header">
        <div class="user-modal-icon">
          <i class="fa-solid fa-user-plus"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>Add New User Account</h4>
          <p>Register a new user, assign portal roles, and configure initial credentials.</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminUserForm" class="user-modal-form" novalidate autocomplete="off">
        <!-- Section 1: Personal Information -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-id-card"></i> Personal Information &amp; Credentials
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="userFirstName">First Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="userFirstName" name="firstName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Juan" value="${escapeHtml(initFirstName)}" required autocomplete="off" />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Legal given name</span>
            </div>

            <div class="user-field-group">
              <label for="userLastName">Last Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="userLastName" name="lastName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Variacion" value="${escapeHtml(initLastName)}" required autocomplete="off" />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Family name / Surname</span>
            </div>

            <div class="user-field-group">
              <label for="userMiddleName">Middle Name</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="userMiddleName" name="middleName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Santos (Optional)" value="${escapeHtml(initMiddleName)}" autocomplete="off" />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Middle name or initial (Optional)</span>
            </div>

            <div class="user-field-group">
              <label for="userSuffix">Suffix (Optional)</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="userSuffix" name="suffix" list="userSuffixOptions" pattern="[A-Za-z0-9\\.\\s]*" placeholder="e.g. Jr., III" value="${escapeHtml(initSuffix)}" autocomplete="off" />
                <i class="fa-solid fa-user-tag input-icon"></i>
              </div>
              <datalist id="userSuffixOptions">
                <option value="Jr."></option>
                <option value="Sr."></option>
                <option value="II"></option>
                <option value="III"></option>
                <option value="IV"></option>
              </datalist>
              <span class="user-field-hint">Name extension if applicable (e.g. Jr., III)</span>
            </div>

            <div class="user-field-group">
              <label for="userEmail">Email Address <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="email" id="userEmail" name="email" placeholder="e.g. user@deped.gov.ph or user@gmail.com" value="${escapeHtml(initialValues.email || '')}" required autocomplete="off" />
                <i class="fa-solid fa-envelope input-icon"></i>
              </div>
              <span class="user-field-hint">Enter any valid email address containing @ (e.g. @deped.gov.ph, @gmail.com)</span>
            </div>

            <div class="user-field-group">
              <label for="userUsername">Login Username <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="userUsername" name="userLoginUsername" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. juan.delacruz" value="${escapeHtml(initialValues.username || '')}" required />
                <i class="fa-solid fa-at input-icon"></i>
              </div>
              <span class="user-field-hint">Unique username required to log into the portal</span>
            </div>
          </div>
        </div>

        <!-- Section 2: Access Role -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-shield-halved"></i> Access Role &amp; Permissions
          </div>
          <input type="hidden" id="userRoleInput" name="role" value="${escapeHtml(selectedRole)}" />
          <div class="role-cards-grid" style="grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));">
            <div class="role-card ${selectedRole.toLowerCase() === 'teacher' ? 'active' : ''}" data-role="Teacher">
              <div class="role-card-header">
                <div class="role-badge role-badge-teacher"><i class="fa-solid fa-chalkboard-user"></i></div>
                <i class="fa-solid fa-circle-check role-check"></i>
              </div>
              <strong>Teacher Adviser</strong>
              <p>Manages section rosters &amp; verifies DTR</p>
            </div>

            <div class="role-card ${selectedRole.toLowerCase() === 'monitor' ? 'active' : ''}" data-role="Monitor">
              <div class="role-card-header">
                <div class="role-badge" style="background: rgba(15, 118, 110, 0.12); color: #0f766e;"><i class="fa-solid fa-clipboard-user"></i></div>
                <i class="fa-solid fa-circle-check role-check"></i>
              </div>
              <strong>Teacher Monitor</strong>
              <p>MOA, Accomplishments, Monitoring &amp; Evaluation</p>
            </div>

            <div class="role-card ${selectedRole.toLowerCase() === 'supervisor' ? 'active' : ''}" data-role="Supervisor">
              <div class="role-card-header">
                <div class="role-badge role-badge-supervisor"><i class="fa-solid fa-building-user"></i></div>
                <i class="fa-solid fa-circle-check role-check"></i>
              </div>
              <strong>Industry Supervisor</strong>
              <p>Approves hours &amp; conducts evaluations</p>
            </div>


          </div>
        </div>

        <!-- Role Specific: Supervisor Partner Company -->
        <div id="supervisorCompanyWrap" class="user-form-section" style="${selectedRole.toLowerCase() === 'supervisor' ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building"></i> Partner Host Company <span class="required-star">*</span>
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="userCompanyAssignment">Assigned Partner Host Company <span class="required-star">*</span></label>
              <select id="userCompanyAssignment" name="companyAssignment" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                <option value="">-- Select Partner Industry --</option>
                ${partnerOptions}
              </select>
              <span class="user-field-hint">The industry host where this supervisor oversees student immersion</span>
            </div>
          </div>
        </div>

        <!-- Role Specific: Teacher Advisory Section, Track & Strand -->
        <div id="teacherSectionWrap" class="user-form-section" style="${['teacher', 'adviser'].includes(selectedRole.toLowerCase()) ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-chalkboard-user"></i> Teacher Track / Strand &amp; Advisory Section Assignment
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="userTrackAssignment">Track / Strand <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="userTrackAssignment" name="track" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                  <option value="">-- Select Track / Strand --</option>
                </select>
                <i class="fa-solid fa-graduation-cap input-icon"></i>
              </div>
              <span class="user-field-hint">Senior High Track &amp; Strand</span>
            </div>

            <div class="user-field-group">
              <label for="userSectionAssignment">Assigned Section <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="userSectionAssignment" name="sectionAssignment" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                  <option value="">-- Select Track / Strand first --</option>
                </select>
                <i class="fa-solid fa-users-rectangle input-icon"></i>
              </div>
              <span class="user-field-hint">Only sections belonging to the selected track/strand appear</span>
            </div>
          </div>
        </div>

        <!-- Role Specific: Teacher / Monitor Partner Companies -->
        <div id="teacherMonitorCompanyWrap" class="user-form-section" style="${['teacher', 'adviser', 'monitor'].includes(selectedRole.toLowerCase()) ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building-shield"></i> MOA Monitoring Company Assignment <span id="addMonCompanySectionReqTag">${selectedRole.toLowerCase() === 'monitor' ? '<span class="required-star">*</span> <span style="font-weight:600; font-size:13px; color:#b91c1c; margin-left:4px;">(Required for Teacher Monitor)</span>' : '<span style="font-weight:500; font-size:13px; color:#64748b; margin-left:6px;">(Optional)</span>'}</span>
          </div>
          <div class="user-form-grid">
            ${addMonCompanyChecklistHtml}
          </div>
        </div>

        <!-- Section 3: Credentials -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-key"></i> Initial Password
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <div class="label-with-action">
                <label for="userPassword">Initial Password <span class="required-star">*</span></label>
                <button type="button" id="btnGenPassword" class="btn-gen-pass">
                  <i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Generate Password
                </button>
              </div>
              <div class="user-input-icon-wrap">
                <input type="password" id="userPassword" name="password" minlength="8" autocomplete="new-password" placeholder="Enter password (min 8 chars)" value="${escapeHtml(initialValues.password || '')}" required />
                <i class="fa-solid fa-lock input-icon"></i>
                <button type="button" id="btnTogglePassword" class="btn-toggle-pass" aria-label="Toggle password visibility">
                  <i class="fa-solid fa-eye"></i>
                </button>
              </div>
              <span class="user-field-hint">Must be at least 8 characters</span>
            </div>
          </div>
        </div>

        <!-- Default Active Status Hidden Input -->
        <input type="hidden" id="userStatusInput" name="status" value="Active" />

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button type="button" class="user-btn-cancel" data-admin-cancel-modal>
            <i class="fa-solid fa-xmark"></i> Cancel
          </button>
          <button type="submit" class="user-btn-submit">
            <i class="fa-solid fa-user-plus"></i>
            <span>Create Account</span>
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal('Add New User', content, () => {
    const form = document.getElementById('adminUserForm');
    const roleInput = document.getElementById('userRoleInput');
    const statusInput = document.getElementById('userStatusInput');
    const passInput = document.getElementById('userPassword');
    const togglePassBtn = document.getElementById('btnTogglePassword');
    const genPassBtn = document.getElementById('btnGenPassword');
    const firstNameInput = document.getElementById('userFirstName');
    const lastNameInput = document.getElementById('userLastName');
    const middleNameInput = document.getElementById('userMiddleName');
    const suffixInput = document.getElementById('userSuffix');
    const emailInput = document.getElementById('userEmail');
    const usernameInput = document.getElementById('userUsername');

    const supWrap = document.getElementById('supervisorCompanyWrap');
    const teachWrap = document.getElementById('teacherSectionWrap');
    const monCompWrap = document.getElementById('teacherMonitorCompanyWrap');
    const getCreateMonitorCompanies = bindCompanyChecklistWidget('addMon');

    const updateSuggestedUsername = () => {
      if (usernameInput && usernameInput.dataset.userEdited === '1') return;
      const first = firstNameInput ? firstNameInput.value.trim() : '';
      const last = lastNameInput ? lastNameInput.value.trim() : '';
      let handle = '';
      if (first || last) {
        handle = `${first} ${last}`.trim().toLowerCase().replace(/\s+/g, '.').replace(/[^a-z0-9_.]/g, '');
      } else if (emailInput && emailInput.value.includes('@')) {
        handle = emailInput.value.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, '');
      }
      if (handle && handle !== 'admin' && usernameInput) {
        usernameInput.value = handle;
      }
    };

    if (usernameInput) {
      usernameInput.addEventListener('input', () => {
        usernameInput.dataset.userEdited = '1';
      });
    }

    if (firstNameInput) firstNameInput.addEventListener('input', updateSuggestedUsername);
    if (lastNameInput) lastNameInput.addEventListener('input', updateSuggestedUsername);
    if (emailInput) {
      emailInput.addEventListener('input', () => {
        emailInput.dataset.userEdited = '1';
        updateSuggestedUsername();
      });
    }

    if (passInput) {
      passInput.addEventListener('input', () => {
        passInput.dataset.userEdited = '1';
      });
    }

    // Prevent browser password manager from auto-injecting logged-in admin credentials
    if (mode === 'create' && !initialValues.username) {
      if (usernameInput) {
        usernameInput.value = '';
        delete usernameInput.dataset.userEdited;
      }
      if (passInput && !initialValues.password) {
        passInput.value = '';
        delete passInput.dataset.userEdited;
      }
      const clearAdminAutofill = () => {
        if (usernameInput && !usernameInput.dataset.userEdited && usernameInput.value.toLowerCase() === 'admin') {
          usernameInput.value = '';
        }
        if (emailInput && !emailInput.dataset.userEdited && emailInput.value.toLowerCase().includes('admin@')) {
          emailInput.value = '';
        }
        if (passInput && !passInput.dataset.userEdited && !initialValues.password) {
          passInput.value = '';
        }
      };
      clearAdminAutofill();
      setTimeout(clearAdminAutofill, 60);
      setTimeout(clearAdminAutofill, 200);
      setTimeout(clearAdminAutofill, 500);
    }

    document.querySelectorAll('[data-admin-cancel-modal]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });

    document.querySelectorAll('.role-card').forEach((card) => {
      card.addEventListener('click', () => {
        const role = card.dataset.role;
        if (!role) return;
        if (roleInput) roleInput.value = role;
        document.querySelectorAll('.role-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');

        const roleLower = role.toLowerCase();
        const isTeacherAdviser = ['teacher', 'adviser'].includes(roleLower);
        const isMoaMonitorRole = ['teacher', 'adviser', 'monitor'].includes(roleLower);
        if (supWrap) supWrap.style.display = roleLower === 'supervisor' ? 'block' : 'none';
        if (teachWrap) teachWrap.style.display = isTeacherAdviser ? 'block' : 'none';
        if (monCompWrap) monCompWrap.style.display = isMoaMonitorRole ? 'block' : 'none';
        setCompanyChecklistRequired('addMon', roleLower === 'monitor');
        if (!isTeacherAdviser) {
          const trackSelect = document.getElementById('userTrackAssignment');
          const sectionSelect = document.getElementById('userSectionAssignment');
          if (trackSelect) trackSelect.value = '';
          if (sectionSelect) sectionSelect.value = '';
        }
        if (!isMoaMonitorRole) {
          clearCompanyChecklistWidget('addMon');
        }
        if (roleLower !== 'supervisor') {
          const companySelect = document.getElementById('userCompanyAssignment');
          if (companySelect) companySelect.value = '';
        }
      });
    });

    setupTeacherTrackStrandCascading({
      trackStrandSelect: document.getElementById('userTrackAssignment'),
      sectionSelect: document.getElementById('userSectionAssignment'),
      academicRecords,
      occupiedSections,
      initialTrackStrand: String(initialValues.track || initialValues.strand || '').trim(),
      initialSection: String(initialValues.sectionAssignment || initialValues.section || '').trim()
    });

    if (refreshPromise) {
      refreshPromise.then(([freshUsers, freshPartners, freshAcademic]) => {
        if (!form || !document.body.contains(form)) return;
        if (Array.isArray(freshUsers) && freshUsers.length > 0) {
          allUsers = freshUsers;
          occupiedSections = computeOccupiedTeacherSections(allUsers);
        }
        if (Array.isArray(freshPartners) && freshPartners.length > 0) {
          partners = freshPartners;
          const compSelect = document.getElementById('userCompanyAssignment');
          if (compSelect) {
            const curComp = compSelect.value || singleInitialCompany;
            compSelect.innerHTML = `<option value="">-- Select Partner Industry --</option>${buildPartnerSelectOptionsHtml(partners, curComp)}`;
          }
        }
        if (Array.isArray(freshAcademic) && freshAcademic.length > 0) {
          academicRecords = freshAcademic;
        }
        const tSel = document.getElementById('userTrackAssignment');
        const sSel = document.getElementById('userSectionAssignment');
        if (tSel && sSel) {
          setupTeacherTrackStrandCascading({
            trackStrandSelect: tSel,
            sectionSelect: sSel,
            academicRecords,
            occupiedSections,
            initialTrackStrand: tSel.value || String(initialValues.track || initialValues.strand || '').trim(),
            initialSection: sSel.value || String(initialValues.sectionAssignment || initialValues.section || '').trim()
          });
        }
        refreshCompanyChecklistWidget({
          prefix: 'addMon',
          partners,
          occupiedOwners: buildOccupiedMonitorCompanyMap(allUsers, {
            excludeId: mode === 'edit' ? initialValues.id : null,
            excludeUsername: mode === 'edit' ? initialValues.username : ''
          })
        });
      }).catch(() => {});
    }

    if (togglePassBtn && passInput) {
      togglePassBtn.addEventListener('click', () => {
        const isPass = passInput.type === 'password';
        passInput.type = isPass ? 'text' : 'password';
        togglePassBtn.innerHTML = `<i class="fa-solid ${isPass ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
      });
    }

    if (genPassBtn && passInput) {
      genPassBtn.addEventListener('click', () => {
        const generatedPassword = generateComplexPassword();
        passInput.value = generatedPassword;
        passInput.type = 'text';
        if (togglePassBtn) togglePassBtn.innerHTML = '<i class="fa-solid fa-eye-slash"></i>';
        showToast(`Generated password: ${generatedPassword}`, 'info');
      });
    }

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearFormErrors(form);
      const values = Object.fromEntries(new FormData(form).entries());
      const rawUser = String(values.userLoginUsername || values.username || '').trim();
      const targetUsername = rawUser.toLowerCase();

      const firstName = String(values.firstName || '').trim();
      const lastName = String(values.lastName || '').trim();
      const middleName = String(values.middleName || '').trim();
      const suffix = String(values.suffix || '').trim();
      const cleanSuffix = (suffix === 'None' ? '' : suffix);
      const computedFullName = [firstName, middleName, lastName, cleanSuffix].filter(Boolean).join(' ');

      const errors = [];
      if (!firstName) {
        errors.push({ field: 'firstName', message: 'First name is required.' });
      } else if (/\d/.test(firstName)) {
        errors.push({ field: 'firstName', message: 'First name cannot contain numbers.' });
      }
      if (!lastName) {
        errors.push({ field: 'lastName', message: 'Last name is required.' });
      } else if (/\d/.test(lastName)) {
        errors.push({ field: 'lastName', message: 'Last name cannot contain numbers.' });
      }
      if (middleName && /\d/.test(middleName)) {
        errors.push({ field: 'middleName', message: 'Middle name cannot contain numbers.' });
      }
      if (!rawUser) {
        errors.push({ field: 'userLoginUsername', message: 'Username is required.' });
      } else if (mode === 'create' && targetUsername === 'admin') {
        errors.push({ field: 'userLoginUsername', message: 'The username "admin" is reserved for the primary system administrator. Please enter a unique username for this new account.' });
      }
      const emailVal = String(values.email || '').trim().toLowerCase();
      if (!emailVal) {
        errors.push({ field: 'email', message: 'Email is required.' });
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        errors.push({ field: 'email', message: 'Please enter a valid email address (e.g. user@deped.gov.ph or user@gmail.com).' });
      }
      const passVal = String(values.password || '').trim();
      if (!passVal) {
        errors.push({ field: 'password', message: 'Password is required.' });
      } else {
        const pwErr = validateComplexPassword(passVal);
        if (pwErr) errors.push({ field: 'password', message: pwErr });
      }

      const roleLower = String(values.role || selectedRole || 'teacher').toLowerCase();
      if (mode === 'create' && roleLower === 'admin') {
        errors.push({ field: 'role', message: 'Only one system administrator account is allowed.' });
      }
      if (['teacher', 'adviser'].includes(roleLower) && values.sectionAssignment) {
        if (isTeacherSectionOccupied(occupiedSections, values.track, values.sectionAssignment)) {
          const trackDesc = values.track ? ` under "${values.track}"` : '';
          errors.push({ field: 'sectionAssignment', message: `Section "${values.sectionAssignment}"${trackDesc} is already occupied by another teacher. Only one teacher is allowed per strand section.` });
        }
      }
      if (roleLower === 'teacher') {
        if (!values.track?.toString().trim()) errors.push({ field: 'track', message: 'Track / Strand is required for teacher accounts.' });
        if (!values.sectionAssignment?.toString().trim()) errors.push({ field: 'sectionAssignment', message: 'Assigned Section is required.' });
      }
      if (roleLower === 'monitor' && getCreateMonitorCompanies().length === 0) {
        errors.push({ field: 'addMonCompanyDropdownTrigger', message: 'At least one Partner Host Company is required for Teacher Monitor accounts.' });
      }
      if (roleLower === 'supervisor' && !values.companyAssignment?.toString().trim()) {
        errors.push({ field: 'companyAssignment', message: 'Partner host company assignment is required for Supervisor accounts.' });
      }

      // DepEd Compliance Guard: Expired MOA blocks student deployments
      if (roleLower === 'student' && values.companyAssignment?.toString().trim()) {
        const chosenPartner = (partners || []).find(p => (p.companyName || p.name) === values.companyAssignment);
        if (chosenPartner && String(chosenPartner.moaStatus || chosenPartner.moa_status || '').toLowerCase() === 'expired') {
          errors.push({ field: 'companyAssignment', message: `Cannot deploy students to "${values.companyAssignment}": The MOA for this partner company has expired. Renew MOA first.` });
        }
      }

      // Refresh current users list to check against latest database state
      try {
        const latestUsers = await getAllUsers(null, true);
        if (Array.isArray(latestUsers) && latestUsers.length > 0) {
          allUsers = latestUsers;
        }
      } catch (e) {}

      if (['teacher', 'adviser', 'monitor'].includes(roleLower)) {
        const chosenComps = getCreateMonitorCompanies();
        const latestOwners = buildOccupiedMonitorCompanyMap(allUsers);
        for (const comp of chosenComps) {
          const owner = latestOwners.get(normalizeCompanyKey(comp));
          if (owner) {
            errors.push({
              field: 'addMonCompanyDropdownTrigger',
              message: `Partner company "${comp}" already has an assigned monitor (${owner.fullName} - @${owner.username}). Only 1 monitor is allowed per company.`
            });
            break;
          }
        }
      }

      // 1. Strict Duplicate Check: Full Name (case-insensitive)
      if (computedFullName) {
        const normFullName = computedFullName.toLowerCase().replace(/\s+/g, ' ');
        const dupName = (allUsers || []).find(u => {
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uFull = String(u.fullName || u.full_name || u.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
          return uFull && uFull === normFullName;
        });
        if (dupName) {
          errors.push({
            field: 'firstName',
            message: `The full name "${computedFullName}" is already registered (assigned to user @${dupName.username || dupName.email}).`
          });
        }
      }

      // 2. Strict Duplicate Check: Email Address (case-insensitive)
      if (emailVal) {
        const dupEmail = (allUsers || []).find(u => {
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uMail = String(u.email || '').trim().toLowerCase();
          return uMail && uMail === emailVal;
        });
        if (dupEmail) {
          errors.push({
            field: 'email',
            message: `The email address "${emailVal}" is already registered to user "${dupEmail.fullName || dupEmail.username}".`
          });
        }
      }

      // 3. Strict Duplicate Check: Login Username (case-insensitive)
      if (targetUsername) {
        const dupUsername = (allUsers || []).find(u => {
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uName = String(u.username || '').trim().toLowerCase();
          return uName && uName === targetUsername;
        });
        if (dupUsername) {
          errors.push({
            field: 'userLoginUsername',
            message: `The login username "${targetUsername}" is already taken.`
          });
        }
      }

      if (errors.length) {
        showToast(errors[0].message, 'error');
        return showFormErrors(form, errors);
      }

      const submitBtn = form.querySelector('.user-btn-submit');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> <span>Creating...</span>`;
      }

      try {
        const isTeacherAdviser = ['teacher', 'adviser'].includes(roleLower);
        const isMoaMonitorRole = ['teacher', 'adviser', 'monitor'].includes(roleLower);
        const selectedMonitorCompanies = isMoaMonitorRole ? getCreateMonitorCompanies() : [];
        const resolvedCompanyAssignment = (roleLower === 'supervisor' || roleLower === 'student')
          ? (values.companyAssignment || '')
          : (isMoaMonitorRole
              ? (selectedMonitorCompanies.length === 1
                  ? selectedMonitorCompanies[0]
                  : (selectedMonitorCompanies.length > 1 ? JSON.stringify(selectedMonitorCompanies) : ''))
              : '');
        const savedRecord = await createUser({
          firstName,
          lastName,
          middleName,
          suffix: cleanSuffix,
          fullName: computedFullName,
          username: targetUsername,
          email: values.email.trim(),
          role: roleLower,
          password: values.password.trim(),
          status: values.status || 'active',
          companyAssignment: resolvedCompanyAssignment,
          companyAssignments: isMoaMonitorRole ? selectedMonitorCompanies : undefined,
          sectionAssignment: isTeacherAdviser ? (values.sectionAssignment || '') : '',
          lrn: values.lrn || '',
          track: (isTeacherAdviser || roleLower === 'student') ? (values.track || '') : '',
          section: roleLower === 'student' ? (values.section || 'Rizal') : (isTeacherAdviser ? (values.sectionAssignment || '') : '')
        }, currentUser);

        // — Bridge: Notify Supervisor and Teacher portals if a student is deployed —
        if (roleLower === 'student' && values.companyAssignment) {
          notifyStudentDeployed({
            studentId: savedRecord?.id || null,
            studentName: computedFullName,
            studentUsername: targetUsername,
            companyName: values.companyAssignment,
            teacherUsername: values.teacherUsername || ''
          }, currentUser);
        }

        emitBridgeEvent(BRIDGE_EVENTS.USER_CREATED, {
          username: targetUsername,
          role: roleLower,
          status: values.status || 'active'
        }, currentUser);

        if (typeof window !== 'undefined' && typeof window.bumpAdminSyncToken === 'function') {
          window.bumpAdminSyncToken();
        }
        updateAdminSection(currentUser, 'User Accounts', (sectionData) => {

          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const roleDisplay = savedRecord?.role ? (savedRecord.role.charAt(0).toUpperCase() + savedRecord.role.slice(1)) : (values.role || 'Teacher');
          const statusDisplay = savedRecord?.status ? (savedRecord.status.charAt(0).toUpperCase() + savedRecord.status.slice(1)) : (values.status || 'Active');
          const nextRow = [
            savedRecord?.fullName || computedFullName,
            roleDisplay,
            savedRecord?.email || values.email || '',
            targetUsername,
            statusDisplay,
            'Manage'
          ];
          nextRow._user = savedRecord || {
            id: savedRecord?.id || '',
            fullName: computedFullName,
            firstName,
            lastName,
            middleName,
            suffix: cleanSuffix,
            role: roleLower,
            email: values.email,
            username: targetUsername,
            status: values.status || 'active',
            companyAssignment: resolvedCompanyAssignment,
            companyAssignments: isMoaMonitorRole ? selectedMonitorCompanies : [],
            sectionAssignment: isTeacherAdviser ? (values.sectionAssignment || '') : ''
          };
          nextRow._id = savedRecord?.id || '';
          sectionData.table.rows = [nextRow, ...rows];
        });

        logAction('Created account', currentUser, 'user', savedRecord?.id || null, `User: ${computedFullName} (Username: ${targetUsername})`).catch(() => {});
        closeModal();
        showToast(`Account created! Username: "${targetUsername}" &bull; Password: ${values.password}`, 'success');
        refreshAdminWorkspace();
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i class="fa-solid fa-user-plus"></i> <span>Create Account</span>`;
        }
        const rawField = err.field || (
          /full\s*name/i.test(err.message) ? 'firstName' :
          /email/i.test(err.message) ? 'email' :
          /username/i.test(err.message) ? 'userLoginUsername' :
          /only 1 monitor|already has an assigned monitor/i.test(err.message) ? 'addMonCompanyDropdownTrigger' : null
        );
        const serverField = (rawField === 'companyAssignment' && ['teacher', 'adviser', 'monitor'].includes(roleLower))
          ? 'addMonCompanyDropdownTrigger'
          : rawField;
        if (serverField) {
          showFormErrors(form, [{ field: serverField, message: err.message }]);
        }
        showToast(err.message || 'Unable to create user account.', 'error');
      }
    });
  });
};

const openEditUserModal = async (initialValues = {}) => {
  const currentUser = getUser();
  const fullName = initialValues.fullName || '';
  const email = initialValues.email || '';
  const rawRole = String(initialValues.role || '').toLowerCase();
  const normRole = rawRole.includes('admin') ? 'admin' :
                   (rawRole.includes('monitor') ? 'monitor' :
                   (rawRole.includes('teacher') || rawRole.includes('adviser') ? 'teacher' :
                   (rawRole.includes('supervisor') ? 'supervisor' : (rawRole || 'student'))));
  const role = normRole.charAt(0).toUpperCase() + normRole.slice(1);
  const status = initialValues.status || 'Active';
  const username = initialValues.username || (email ? email.split('@')[0] : fullName.toLowerCase().replace(/\s+/g, '.'));
  const initials = fullName ? fullName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U';

  let { allUsers, partners, academicRecords, refreshPromise } = await loadUserFormContext();

  let userRecord = null;
  const targetId = initialValues.id;
  const targetUname = String(initialValues.username || '').toLowerCase();
  if (targetId || targetUname) {
    userRecord = allUsers.find(u => (targetId && String(u.id) === String(targetId)) || (targetUname && String(u.username).toLowerCase() === targetUname));
  }

  const parsedNames = parseFullName(fullName);
  const firstName = initialValues.firstName || userRecord?.firstName || parsedNames.firstName || '';
  const middleName = initialValues.middleName || userRecord?.middleName || parsedNames.middleName || '';
  const lastName = initialValues.lastName || userRecord?.lastName || parsedNames.lastName || '';
  const suffix = initialValues.suffix || userRecord?.suffix || parsedNames.suffix || '';

  const rawInitialCompanies = (Array.isArray(initialValues.companyAssignments) && initialValues.companyAssignments.length > 0)
    ? initialValues.companyAssignments
    : (Array.isArray(userRecord?.companyAssignments) && userRecord.companyAssignments.length > 0
        ? userRecord.companyAssignments
        : (initialValues.companyAssignment || userRecord?.companyAssignment || initialValues.company || userRecord?.company || ''));
  const initialEditMonCompanies = parseCompanyAssignmentsList(rawInitialCompanies);
  const currentCompany = initialEditMonCompanies.length === 1
    ? initialEditMonCompanies[0]
    : String(initialValues.companyAssignment || userRecord?.companyAssignment || initialValues.company || '').trim();
  const currentSection = (initialValues.sectionAssignment || initialValues.section || userRecord?.sectionAssignment || userRecord?.section || '').trim();
  const editingUserId = initialValues.id;
  const editingUsername = String(initialValues.username || '').toLowerCase();

  let occupiedSections = computeOccupiedTeacherSections(allUsers, {
    excludeId: editingUserId,
    excludeUsername: editingUsername
  });

  const partnerOptions = buildPartnerSelectOptionsHtml(partners, currentCompany);

  const editOccupiedCompanyOwners = buildOccupiedMonitorCompanyMap(allUsers, {
    excludeId: editingUserId,
    excludeUsername: editingUsername
  });
  const editMonCompanyChecklistHtml = buildCompanyChecklistMarkup({
    prefix: 'editMon',
    partners,
    selectedList: initialEditMonCompanies,
    isRequired: role.toLowerCase() === 'monitor',
    occupiedOwners: editOccupiedCompanyOwners
  });

  const content = `
    <div class="user-modal-wrapper edit-user-wrapper">
      <div class="user-modal-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 18px;">
        <div class="user-modal-icon" style="background: rgba(24, 47, 76, 0.08); color: #182f4c;">
          <i class="fa-solid fa-user-pen"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>Edit User Account</h4>
          <p>Modify user details, assign system roles, and manage credentials.</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminEditUserForm" class="user-modal-form" novalidate>
        <!-- 1. Identity Profile Card -->
        <div class="edit-user-hero-card">
          ${(initialValues.photo && (!initialValues.photo.startsWith('data:image') || initialValues.photo.length >= 100))
            ? `<div class="edit-user-avatar" style="padding:0; overflow:hidden;"><img src="${escapeHtml(initialValues.photo)}" alt="Avatar" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" /></div>`
            : `<div class="edit-user-avatar">${escapeHtml(initials)}</div>`
          }
          <div class="edit-user-info-text">
            <div class="edit-user-name-row">
              <span class="edit-user-title">${escapeHtml(fullName || 'User Account')}</span>
              <span class="user-table-role-chip role-badge-${role.toLowerCase()}">${escapeHtml(role)}</span>
            </div>
            <div class="edit-user-meta-row">
              <span><i class="fa-solid fa-at"></i> ${escapeHtml(username)}</span>
              <span>&bull;</span>
              <span><i class="fa-solid fa-envelope"></i> ${escapeHtml(email || 'No email registered')}</span>
              <span>&bull;</span>
              <span style="display:inline-flex; align-items:center; gap:4px; font-weight:600; color:${status.toLowerCase() === 'active' ? '#10b981' : '#ef4444'};">
                <span class="status-dot status-dot-${status.toLowerCase()}"></span> ${escapeHtml(status)}
              </span>
            </div>
          </div>
        </div>

        <!-- 2. Account & Contact Details -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-address-card"></i> Account Details
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="editUserFirstName">First Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="editUserFirstName" name="firstName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Juan" value="${escapeHtml(firstName)}" required />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Legal given name</span>
            </div>

            <div class="user-field-group">
              <label for="editUserLastName">Last Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="editUserLastName" name="lastName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Dela Cruz" value="${escapeHtml(lastName)}" required />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Family name / Surname</span>
            </div>

            <div class="user-field-group">
              <label for="editUserMiddleName">Middle Name</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="editUserMiddleName" name="middleName" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Santos (Optional)" value="${escapeHtml(middleName)}" />
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <span class="user-field-hint">Middle name or initial (Optional)</span>
            </div>

            <div class="user-field-group">
              <label for="editUserSuffix">Suffix (Optional)</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="editUserSuffix" name="suffix" list="editUserSuffixOptions" pattern="[A-Za-z0-9\\.\\s]*" placeholder="e.g. Jr., III" value="${escapeHtml(suffix)}" />
                <i class="fa-solid fa-user-tag input-icon"></i>
              </div>
              <datalist id="editUserSuffixOptions">
                <option value="Jr."></option>
                <option value="Sr."></option>
                <option value="II"></option>
                <option value="III"></option>
                <option value="IV"></option>
              </datalist>
              <span class="user-field-hint">Name extension if applicable (e.g. Jr., III)</span>
            </div>

            <div class="user-field-group">
              <label for="editUserEmail">Email Address <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="email" id="editUserEmail" name="email" placeholder="e.g. user@deped.gov.ph or user@gmail.com" value="${escapeHtml(email)}" required />
                <i class="fa-solid fa-envelope input-icon"></i>
              </div>
              <span class="user-field-hint">Enter any valid email address containing @ (e.g. @deped.gov.ph, @gmail.com)</span>
            </div>

            <div class="user-field-group">
              <label for="editUserUsername">Login Username <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="editUserUsername" name="username" placeholder="e.g. juan.delacruz" value="${escapeHtml(username)}" required />
                <i class="fa-solid fa-at input-icon"></i>
              </div>
              <span class="user-field-hint">Unique system username used for authentication</span>
            </div>
          </div>
        </div>

        <!-- 3. Role & Account Status -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-shield-halved"></i> Role &amp; Access Permissions
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="editUserRole">Portal Role</label>
              <select id="editUserRole" name="role" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                <option value="Student" ${role.toLowerCase() === 'student' ? 'selected' : ''}>Student Intern</option>
                <option value="Teacher" ${role.toLowerCase() === 'teacher' ? 'selected' : ''}>Teacher Adviser</option>
                <option value="Monitor" ${role.toLowerCase() === 'monitor' ? 'selected' : ''}>Teacher Monitor</option>
                <option value="Supervisor" ${role.toLowerCase() === 'supervisor' ? 'selected' : ''}>Industry Supervisor</option>
                ${role.toLowerCase() === 'admin' ? '<option value="Admin" selected>Institutional Administrator (Locked)</option>' : ''}
              </select>
            </div>

            <div class="user-field-group">
              <label for="editUserStatus">Account Status</label>
              <select id="editUserStatus" name="status" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                <option value="Active" ${status.toLowerCase() === 'active' ? 'selected' : ''}>Active (Full Access)</option>
                <option value="Pending" ${status.toLowerCase() === 'pending' ? 'selected' : ''}>Pending (Awaiting Verification)</option>
                <option value="Inactive" ${status.toLowerCase() === 'inactive' ? 'selected' : ''}>Inactive (Disabled)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Dynamic Role Assignment Field: Supervisor Company -->
        <div id="editSupervisorCompanyWrap" class="user-form-section" style="${role.toLowerCase() === 'supervisor' ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building"></i> Partner Host Company Assignment
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="editUserCompanyAssignment">Assigned Partner Host Company</label>
              <select id="editUserCompanyAssignment" name="companyAssignment" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                <option value="">-- Select Partner Industry --</option>
                ${partnerOptions}
              </select>
            </div>
          </div>
        </div>

        <!-- Dynamic Role Assignment Field: Teacher Advisory Section, Track & Strand -->
        <div id="editTeacherSectionWrap" class="user-form-section" style="${['teacher', 'adviser'].includes(role.toLowerCase()) ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-chalkboard-user"></i> Teacher Track / Strand &amp; Advisory Section Assignment
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="editUserTrackAssignment">Track / Strand <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="editUserTrackAssignment" name="track" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                  <option value="">-- Select Track / Strand --</option>
                </select>
                <i class="fa-solid fa-graduation-cap input-icon"></i>
              </div>
              <span class="user-field-hint">Senior High Track &amp; Strand</span>
            </div>

            <div class="user-field-group">
              <label for="editUserSectionAssignment">Assigned Section <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="editUserSectionAssignment" name="sectionAssignment" class="user-input-field" style="width:100%; padding:10px 14px; border-radius:8px; border:1px solid #cbd5e1; font-size:15px; font-weight:600; color:#1e293b; background:#ffffff;">
                  <option value="">-- Select Track / Strand first --</option>
                </select>
                <i class="fa-solid fa-users-rectangle input-icon"></i>
              </div>
              <span class="user-field-hint">Only sections belonging to the selected track/strand appear</span>
            </div>
          </div>
        </div>

        <!-- Dynamic Role Assignment Field: Teacher / Monitor Partner Companies -->
        <div id="editTeacherMonitorCompanyWrap" class="user-form-section" style="${['teacher', 'adviser', 'monitor'].includes(role.toLowerCase()) ? '' : 'display:none;'}">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building-shield"></i> MOA Monitoring Company Assignment <span id="editMonCompanySectionReqTag">${role.toLowerCase() === 'monitor' ? '<span class="required-star">*</span> <span style="font-weight:600; font-size:13px; color:#b91c1c; margin-left:4px;">(Required for Teacher Monitor)</span>' : '<span style="font-weight:500; font-size:13px; color:#64748b; margin-left:6px;">(Optional)</span>'}</span>
          </div>
          <div class="user-form-grid">
            ${editMonCompanyChecklistHtml}
          </div>
        </div>

        <!-- 4. Password / Credential Reset -->
        <div class="user-form-section">
          <div class="edit-user-security-card">
            <div class="edit-user-security-header">
              <span class="edit-user-security-title">
                <i class="fa-solid fa-key" style="color:#182f4c;"></i> Reset Password
              </span>
              <button type="button" id="btnEditGenPassword" class="btn-gen-pass" style="font-size:13.5px; padding:4px 10px;">
                <i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Generate Password
              </button>
            </div>
            <p class="edit-user-security-note">Leave this field blank to keep the user's existing login password unchanged. Enter a new password (minimum 8 characters) only if you need to reset their credentials.</p>
            <div class="user-input-icon-wrap">
              <input type="password" id="editUserPassword" name="password" minlength="8" placeholder="Enter new password (min 8 chars) or leave blank" />
              <i class="fa-solid fa-lock input-icon"></i>
              <button type="button" id="btnEditTogglePassword" class="btn-toggle-pass" aria-label="Toggle password visibility">
                <i class="fa-solid fa-eye"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer" style="margin-top:20px; padding-top:16px; border-top:1px solid #e2e8f0; display:flex; justify-content:flex-end; align-items:center; gap:12px;">
          <button type="button" class="user-btn-cancel" data-admin-cancel-modal>
            <i class="fa-solid fa-xmark"></i> Cancel
          </button>
          <button type="submit" class="user-btn-submit" style="background: linear-gradient(135deg, #0f766e 0%, #182f4c 100%); color: #ffffff; padding: 10px 24px; border-radius: 10px; font-weight: 700; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; box-shadow: 0 4px 14px -2px rgba(15, 118, 110, 0.45);">
            <i class="fa-solid fa-paper-plane"></i>
            <span>Send and Save Changes</span>
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(`Edit User — ${fullName}`, content, () => {
    const form = document.getElementById('adminEditUserForm');
    const roleSelect = document.getElementById('editUserRole');
    const passInput = document.getElementById('editUserPassword');
    const togglePassBtn = document.getElementById('btnEditTogglePassword');
    const genPassBtn = document.getElementById('btnEditGenPassword');
    const editSupWrap = document.getElementById('editSupervisorCompanyWrap');
    const editTeachWrap = document.getElementById('editTeacherSectionWrap');
    const editMonCompWrap = document.getElementById('editTeacherMonitorCompanyWrap');
    const getEditMonitorCompanies = bindCompanyChecklistWidget('editMon');

    const editFirstNameInput = document.getElementById('editUserFirstName');
    const editLastNameInput = document.getElementById('editUserLastName');
    const editMiddleNameInput = document.getElementById('editUserMiddleName');
    const editSuffixInput = document.getElementById('editUserSuffix');
    const editTitleEl = document.querySelector('.edit-user-title');

    const updateLiveTitle = () => {
      if (!editTitleEl) return;
      const f = editFirstNameInput?.value.trim() || '';
      const m = editMiddleNameInput?.value.trim() || '';
      const l = editLastNameInput?.value.trim() || '';
      const s = editSuffixInput?.value.trim() || '';
      const live = [f, m, l, s === 'None' ? '' : s].filter(Boolean).join(' ');
      editTitleEl.textContent = live || 'User Account';
    };

    if (editFirstNameInput) editFirstNameInput.addEventListener('input', updateLiveTitle);
    if (editLastNameInput) editLastNameInput.addEventListener('input', updateLiveTitle);
    if (editMiddleNameInput) editMiddleNameInput.addEventListener('input', updateLiveTitle);
    if (editSuffixInput) editSuffixInput.addEventListener('input', updateLiveTitle);

    if (roleSelect && role.toLowerCase() === 'admin') {
      roleSelect.disabled = true;
      roleSelect.title = 'The primary administrator account role cannot be changed.';
    }

    if (roleSelect) {
      roleSelect.addEventListener('change', () => {
        const val = roleSelect.value.toLowerCase();
        const isTeacherAdviser = ['teacher', 'adviser'].includes(val);
        const isMoaMonitorRole = ['teacher', 'adviser', 'monitor'].includes(val);
        if (editSupWrap) editSupWrap.style.display = val === 'supervisor' ? 'block' : 'none';
        if (editTeachWrap) editTeachWrap.style.display = isTeacherAdviser ? 'block' : 'none';
        if (editMonCompWrap) editMonCompWrap.style.display = isMoaMonitorRole ? 'block' : 'none';
        setCompanyChecklistRequired('editMon', val === 'monitor');
        if (!isTeacherAdviser) {
          const trackSelect = document.getElementById('editUserTrackAssignment');
          const sectionSelect = document.getElementById('editUserSectionAssignment');
          if (trackSelect) trackSelect.value = '';
          if (sectionSelect) sectionSelect.value = '';
        }
        if (!isMoaMonitorRole) {
          clearCompanyChecklistWidget('editMon');
        }
        if (val !== 'supervisor' && val !== 'student') {
          const companySelect = document.getElementById('editUserCompanyAssignment');
          if (companySelect) companySelect.value = '';
        }
      });
    }

    setupTeacherTrackStrandCascading({
      trackStrandSelect: document.getElementById('editUserTrackAssignment'),
      sectionSelect: document.getElementById('editUserSectionAssignment'),
      academicRecords,
      occupiedSections,
      initialTrackStrand: String(initialValues.track || initialValues.strand || userRecord?.track || userRecord?.strand || '').trim(),
      initialSection: String(currentSection || '').trim()
    });

    if (refreshPromise) {
      refreshPromise.then(([freshUsers, freshPartners, freshAcademic]) => {
        if (!form || !document.body.contains(form)) return;
        if (Array.isArray(freshUsers) && freshUsers.length > 0) {
          allUsers = freshUsers;
          occupiedSections = computeOccupiedTeacherSections(allUsers, {
            excludeId: editingUserId,
            excludeUsername: editingUsername
          });
          if (!userRecord && (targetId || targetUname)) {
            userRecord = allUsers.find(u => (targetId && String(u.id) === String(targetId)) || (targetUname && String(u.username).toLowerCase() === targetUname));
          }
        }
        if (Array.isArray(freshPartners) && freshPartners.length > 0) {
          partners = freshPartners;
          const compSelect = document.getElementById('editUserCompanyAssignment');
          if (compSelect) {
            const curComp = compSelect.value || currentCompany || userRecord?.companyAssignment || userRecord?.company || '';
            compSelect.innerHTML = `<option value="">-- Select Partner Industry --</option>${buildPartnerSelectOptionsHtml(partners, curComp)}`;
          }
        }
        if (Array.isArray(freshAcademic) && freshAcademic.length > 0) {
          academicRecords = freshAcademic;
        }
        const tSel = document.getElementById('editUserTrackAssignment');
        const sSel = document.getElementById('editUserSectionAssignment');
        if (tSel && sSel) {
          setupTeacherTrackStrandCascading({
            trackStrandSelect: tSel,
            sectionSelect: sSel,
            academicRecords,
            occupiedSections,
            initialTrackStrand: tSel.value || String(initialValues.track || initialValues.strand || userRecord?.track || userRecord?.strand || '').trim(),
            initialSection: sSel.value || String(currentSection || userRecord?.sectionAssignment || userRecord?.section || '').trim()
          });
        }
        refreshCompanyChecklistWidget({
          prefix: 'editMon',
          partners,
          occupiedOwners: buildOccupiedMonitorCompanyMap(allUsers, {
            excludeId: editingUserId,
            excludeUsername: editingUsername
          })
        });
      }).catch(() => {});
    }

    document.querySelectorAll('[data-admin-cancel-modal]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });

    if (togglePassBtn && passInput) {
      togglePassBtn.addEventListener('click', () => {
        const isPass = passInput.type === 'password';
        passInput.type = isPass ? 'text' : 'password';
        togglePassBtn.innerHTML = `<i class="fa-solid ${isPass ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
      });
    }

    if (genPassBtn && passInput) {
      genPassBtn.addEventListener('click', () => {
        const generatedPassword = generateComplexPassword();
        passInput.value = generatedPassword;
        passInput.type = 'text';
        if (togglePassBtn) togglePassBtn.innerHTML = '<i class="fa-solid fa-eye-slash"></i>';
        showToast(`Generated reset password: ${generatedPassword}`, 'info');
      });
    }

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearFormErrors(form);
      const values = Object.fromEntries(new FormData(form).entries());
      const rawUser = String(values.username || values.userLoginUsername || '').trim();
      const targetUsername = rawUser.toLowerCase();

      const editFirst = String(values.firstName || '').trim();
      const editLast = String(values.lastName || '').trim();
      const editMiddle = String(values.middleName || '').trim();
      const editSuffix = String(values.suffix || '').trim();
      const cleanEditSuffix = (editSuffix === 'None' ? '' : editSuffix);
      const computedFullName = [editFirst, editMiddle, editLast, cleanEditSuffix].filter(Boolean).join(' ');

      const nextStatusLower = String(values.status || status || 'active').trim().toLowerCase();
      const isDeactivatingAccount = ['inactive', 'disabled', 'suspended'].includes(nextStatusLower);

      const errors = [];
      if (!isDeactivatingAccount) {
        if (!editFirst) {
          errors.push({ field: 'firstName', message: 'First name is required.' });
        } else if (/\d/.test(editFirst)) {
          errors.push({ field: 'firstName', message: 'First name cannot contain numbers.' });
        }
        if (!editLast) {
          errors.push({ field: 'lastName', message: 'Last name is required.' });
        } else if (/\d/.test(editLast)) {
          errors.push({ field: 'lastName', message: 'Last name cannot contain numbers.' });
        }
        if (editMiddle && /\d/.test(editMiddle)) {
          errors.push({ field: 'middleName', message: 'Middle name cannot contain numbers.' });
        }
        if (!values.username?.toString().trim()) errors.push({ field: 'username', message: 'Username is required.' });
        const emailVal = String(values.email || '').trim().toLowerCase();
        if (!emailVal) {
          errors.push({ field: 'email', message: 'Email is required.' });
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          errors.push({ field: 'email', message: 'Please enter a valid email address (e.g. user@deped.gov.ph or user@gmail.com).' });
        }
      }
      const emailVal = String(values.email || '').trim().toLowerCase();

      const roleLower = role.toLowerCase() === 'admin' ? 'admin' : String(values.role || role || '').toLowerCase();
      if (!isDeactivatingAccount) {
        if (['teacher', 'adviser'].includes(roleLower) && values.sectionAssignment) {
          if (isTeacherSectionOccupied(occupiedSections, values.track, values.sectionAssignment)) {
            const trackDesc = values.track ? ` under "${values.track}"` : '';
            errors.push({ field: 'sectionAssignment', message: `Section "${values.sectionAssignment}"${trackDesc} is already occupied by another teacher. Only one teacher is allowed per strand section.` });
          }
        }
        if (roleLower === 'teacher') {
          if (!values.track?.toString().trim()) errors.push({ field: 'track', message: 'Track / Strand is required for teacher accounts.' });
          if (!values.sectionAssignment?.toString().trim()) errors.push({ field: 'sectionAssignment', message: 'Assigned Section is required.' });
        }
        if (roleLower === 'monitor' && getEditMonitorCompanies().length === 0) {
          errors.push({ field: 'editMonCompanyDropdownTrigger', message: 'At least one Partner Host Company is required for Teacher Monitor accounts.' });
        }
        if (roleLower === 'supervisor' && !values.companyAssignment?.toString().trim()) {
          errors.push({ field: 'companyAssignment', message: 'Assigned Partner Company is required for Supervisors.' });
        }

        // DepEd Compliance Guard: Expired MOA blocks student deployments
        if (roleLower === 'student' && values.companyAssignment?.toString().trim()) {
          const chosenPartner = (partners || []).find(p => (p.companyName || p.name) === values.companyAssignment);
          if (chosenPartner && String(chosenPartner.moaStatus || chosenPartner.moa_status || '').toLowerCase() === 'expired') {
            errors.push({ field: 'companyAssignment', message: `Cannot deploy students to "${values.companyAssignment}": The MOA for this partner company has expired. Renew MOA first.` });
          }
        }
      }

      // Refresh current users list to check against latest database state
      try {
        const latestUsers = await getAllUsers(null, true);
        if (Array.isArray(latestUsers) && latestUsers.length > 0) {
          allUsers = latestUsers;
        }
      } catch (e) {}

      if (!isDeactivatingAccount && ['teacher', 'adviser', 'monitor'].includes(roleLower)) {
        const chosenEditComps = getEditMonitorCompanies();
        const latestEditOwners = buildOccupiedMonitorCompanyMap(allUsers, {
          excludeId: editingUserId,
          excludeUsername: editingUsername
        });
        for (const comp of chosenEditComps) {
          const owner = latestEditOwners.get(normalizeCompanyKey(comp));
          if (owner) {
            errors.push({
              field: 'editMonCompanyDropdownTrigger',
              message: `Partner company "${comp}" already has an assigned monitor (${owner.fullName} - @${owner.username}). Only 1 monitor is allowed per company.`
            });
            break;
          }
        }
      }

      // Self-exclusion: Exclude this user's own current record when checking for duplicates
      const isSelf = (u) => {
        if (editingUserId && String(u.id) === String(editingUserId)) return true;
        if (editingUsername && String(u.username || '').toLowerCase().trim() === editingUsername) return true;
        if (userRecord?.id && String(u.id) === String(userRecord.id)) return true;
        return false;
      };

      // 1. Strict Duplicate Check: Full Name (case-insensitive, excluding self)
      if (!isDeactivatingAccount && computedFullName) {
        const normFullName = computedFullName.toLowerCase().replace(/\s+/g, ' ');
        const dupName = (allUsers || []).find(u => {
          if (isSelf(u)) return false;
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uFull = String(u.fullName || u.full_name || u.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
          return uFull && uFull === normFullName;
        });
        if (dupName) {
          errors.push({
            field: 'firstName',
            message: `The full name "${computedFullName}" is already registered to user account @${dupName.username || dupName.email}.`
          });
        }
      }

      // 2. Strict Duplicate Check: Email Address (case-insensitive, excluding self)
      if (!isDeactivatingAccount && emailVal) {
        const dupEmail = (allUsers || []).find(u => {
          if (isSelf(u)) return false;
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uMail = String(u.email || '').trim().toLowerCase();
          return uMail && uMail === emailVal;
        });
        if (dupEmail) {
          errors.push({
            field: 'email',
            message: `The email address "${emailVal}" is already registered to user "${dupEmail.fullName || dupEmail.username}".`
          });
        }
      }

      // 3. Strict Duplicate Check: Login Username (case-insensitive, excluding self)
      if (!isDeactivatingAccount && targetUsername) {
        const dupUsername = (allUsers || []).find(u => {
          if (isSelf(u)) return false;
          const s = String(u.status || '').toLowerCase();
          if (s === 'deleted') return false;
          const uName = String(u.username || '').trim().toLowerCase();
          return uName && uName === targetUsername;
        });
        if (dupUsername) {
          errors.push({
            field: 'username',
            message: `The login username "${targetUsername}" is already taken by another user account.`
          });
        }
      }

      if (values.password && values.password.trim()) {
        const pwErr = validateComplexPassword(values.password.trim());
        if (pwErr) errors.push({ field: 'password', message: pwErr });
      }

      if (errors.length) {
        showToast(errors[0].message, 'error');
        return showFormErrors(form, errors);
      }

      if (isDeactivatingAccount) {
        const confirmedDeactivation = await openAppConfirm({
          title: 'Confirm Account Deactivation',
          message: `Are you sure you want to deactivate account "@${targetUsername || username}"? They will be logged out immediately if currently signed in.`,
          confirmLabel: 'Confirm Deactivate',
          danger: true
        });
        if (!confirmedDeactivation) return;
      }

      const submitBtn = form.querySelector('.user-btn-submit');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> <span>Saving & Sending...</span>`;
      }

      try {
        const isTeacherAdviser = ['teacher', 'adviser'].includes(roleLower);
        const isMoaMonitorRole = ['teacher', 'adviser', 'monitor'].includes(roleLower);
        const selectedMonitorCompanies = isMoaMonitorRole ? getEditMonitorCompanies() : [];
        const resolvedCompanyAssignment = (roleLower === 'supervisor' || roleLower === 'student')
          ? (values.companyAssignment || '')
          : (isMoaMonitorRole
              ? (selectedMonitorCompanies.length === 1
                  ? selectedMonitorCompanies[0]
                  : (selectedMonitorCompanies.length > 1 ? JSON.stringify(selectedMonitorCompanies) : ''))
              : '');
        const updatePayload = {
          firstName: editFirst,
          lastName: editLast,
          middleName: editMiddle,
          suffix: cleanEditSuffix,
          fullName: computedFullName,
          username: targetUsername,
          email: values.email.trim(),
          role: roleLower,
          status: values.status || 'active',
          companyAssignment: resolvedCompanyAssignment,
          companyAssignments: isMoaMonitorRole ? selectedMonitorCompanies : undefined,
          sectionAssignment: isTeacherAdviser ? (values.sectionAssignment || '') : '',
          track: (isTeacherAdviser || roleLower === 'student') ? (values.track || '') : ''
        };
        if (values.password && values.password.trim()) {
          updatePayload.password = values.password.trim();
          updatePayload.sendCredentials = true;
        }

        const savedRecord = await updateUser(initialValues.id || initialValues.username || targetUsername, updatePayload, currentUser);

        // — Bridge: Notify Supervisor and Teacher if student's placement was updated —
        if (roleLower === 'student' && values.companyAssignment) {
          notifyStudentDeployed({
            studentId: savedRecord?.id || initialValues.id || null,
            studentName: computedFullName,
            studentUsername: targetUsername,
            companyName: values.companyAssignment
          }, currentUser);
        }

        if (values.status && values.status !== initialValues.status) {
          emitBridgeEvent(values.status.toLowerCase() === 'active' ? BRIDGE_EVENTS.USER_ACTIVATED : BRIDGE_EVENTS.USER_DEACTIVATED, {
            username: targetUsername,
            role: roleLower,
            status: values.status
          }, currentUser);
        }


        if (typeof window !== 'undefined' && typeof window.bumpAdminSyncToken === 'function') {
          window.bumpAdminSyncToken();
        }
        updateAdminSection(currentUser, 'User Accounts', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const resolvedRoleCode = String(savedRecord?.role || roleLower || 'student').toLowerCase();
          const resolvedSubRole = String(savedRecord?.sub_role || savedRecord?.subRole || '').toLowerCase();
          const formattedRoleLabel = (resolvedRoleCode === 'monitor' || resolvedSubRole === 'monitor')
            ? 'Teacher Monitor'
            : (resolvedRoleCode === 'teacher' || resolvedRoleCode === 'adviser')
            ? 'Teacher Adviser'
            : (resolvedRoleCode.charAt(0).toUpperCase() + resolvedRoleCode.slice(1));
          const resolvedStatusCode = String(savedRecord?.status || values.status || 'active').trim().toLowerCase();
          const nextRow = [
            savedRecord?.fullName || computedFullName,
            formattedRoleLabel,
            savedRecord?.email || values.email || '',
            targetUsername,
            resolvedStatusCode.charAt(0).toUpperCase() + resolvedStatusCode.slice(1),
            'Manage'
          ];
          nextRow._user = savedRecord || {
            id: initialValues.id || savedRecord?.id || '',
            fullName: computedFullName,
            firstName: editFirst,
            lastName: editLast,
            middleName: editMiddle,
            suffix: cleanEditSuffix,
            role: roleLower,
            email: values.email,
            username: targetUsername,
            status: resolvedStatusCode,
            companyAssignment: resolvedCompanyAssignment,
            companyAssignments: isMoaMonitorRole ? selectedMonitorCompanies : [],
            sectionAssignment: isTeacherAdviser ? (values.sectionAssignment || '') : ''
          };
          nextRow._id = initialValues.id || savedRecord?.id || '';
          const targetIdStr = String(initialValues.id ?? savedRecord?.id ?? '').trim();
          const origUname = String(initialValues.username || targetUsername || '').trim().toLowerCase();
          const origFullName = String(initialValues.fullName || '').trim().toLowerCase();
          sectionData.table.rows = rows.map((row) => {
            const rId = String(row?._id ?? row?._user?.id ?? '').trim();
            const rUname = String(row?._user?.username ?? row?.[3] ?? '').trim().toLowerCase();
            const rName = String(row?.[0] || '').trim().toLowerCase();
            const isMatch =
              (targetIdStr && rId && rId === targetIdStr) ||
              (origUname && rUname && rUname === origUname) ||
              (origFullName && rName === origFullName) ||
              (computedFullName && rName === computedFullName.toLowerCase());
            return isMatch ? nextRow : row;
          });
        });

        logAction('Edited user account', currentUser, 'user', savedRecord?.id || null, `User: ${computedFullName} (${targetUsername})`).catch(() => {});
        closeModal();
        let successMsg = 'User account updated successfully.';
        if (savedRecord?.emailSent) {
          successMsg = `User account updated and credentials sent to ${savedRecord.targetEmail || values.email.trim()}.`;
        } else if (savedRecord?.emailWarning) {
          successMsg = `User account updated, but email delivery noted: ${savedRecord.emailWarning}`;
        }
        showToast(successMsg, 'success');
        refreshAdminWorkspace();
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> <span>Send and Save Changes</span>`;
        }
        const rawField = err.field || (
          /full\s*name/i.test(err.message) ? 'firstName' :
          /email/i.test(err.message) ? 'email' :
          /username/i.test(err.message) ? 'username' :
          /only 1 monitor|already has an assigned monitor/i.test(err.message) ? 'editMonCompanyDropdownTrigger' : null
        );
        const serverField = (rawField === 'companyAssignment' && ['teacher', 'adviser', 'monitor'].includes(roleLower))
          ? 'editMonCompanyDropdownTrigger'
          : rawField;
        if (serverField) {
          showFormErrors(form, [{ field: serverField, message: err.message }]);
        }
        showToast(err.message || 'Unable to update user account.', 'error');
      }
    });
  });
};

export { openUserForm, openEditUserModal, parseFullName };
