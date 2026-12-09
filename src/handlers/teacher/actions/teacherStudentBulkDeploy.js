import { openModal, closeModal, sanitizeHTML, showToast } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { getTeacherAdvisoryStudentNames, isDummyStudent, syncTeacherDataFromDatabase } from '../teacherData.js?v=20261210_v51';
import { getAllPartners, invalidatePartnersCache } from '../../../storage/partnerStorage.js?v=20261210_v51';

let cachedPartnersList = [];
let cachedMonitorsList = [];

export function normalizeCompanyMatchKey(val = '') {
  return String(val || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function parseCompanyAssignmentsList(userOrRaw) {
  const isMeaningful = (item) => {
    const k = normalizeCompanyMatchKey(item);
    return k !== '' && !['not assigned', 'unassigned', 'none', 'null', '—', '-', 'n/a'].includes(k);
  };

  let rawCandidates = [];
  if (userOrRaw && typeof userOrRaw === 'object' && !Array.isArray(userOrRaw)) {
    if (Array.isArray(userOrRaw.companyAssignments) && userOrRaw.companyAssignments.length > 0) {
      rawCandidates = userOrRaw.companyAssignments;
    } else {
      const rawField = userOrRaw.companyAssignment ?? userOrRaw.company_assignment ?? userOrRaw.company ?? '';
      rawCandidates = parseCompanyAssignmentsList(rawField);
      return rawCandidates;
    }
  } else if (Array.isArray(userOrRaw)) {
    rawCandidates = userOrRaw;
  } else {
    const str = String(userOrRaw || '').trim();
    if (!str) return [];
    if (str.startsWith('[')) {
      try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) rawCandidates = parsed;
      } catch (e) {}
    }
    if (rawCandidates.length === 0) {
      if (str.includes('||')) rawCandidates = str.split('||');
      else if (str.includes(';')) rawCandidates = str.split(';');
      else rawCandidates = [str];
    }
  }

  const seen = new Set();
  const result = [];
  rawCandidates.forEach(item => {
    const label = String(item || '').trim();
    if (!isMeaningful(label)) return;
    const key = normalizeCompanyMatchKey(label);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(label);
    }
  });
  return result;
}

export function findCompanyAssignedMonitors(monitorsList = [], companyName = '') {
  const targetKey = normalizeCompanyMatchKey(companyName);
  if (!targetKey) return [];

  const seenKeys = new Set();
  const matches = [];
  (Array.isArray(monitorsList) ? monitorsList : []).forEach(m => {
    if (!m || typeof m !== 'object') return;
    const st = String(m.status || 'active').trim().toLowerCase();
    if (['inactive', 'deleted', 'suspended'].includes(st)) return;
    const roleVal = String(m.role || '').trim().toLowerCase();
    const subRoleVal = String(m.subRole || m.sub_role || '').trim().toLowerCase();
    const isMonitorRole = !roleVal
      || ['teacher', 'adviser', 'monitor', 'teacher_monitor', 'teacher monitor', 'teacher_adviser', 'teacher adviser'].includes(roleVal)
      || subRoleVal === 'monitor';
    if (!isMonitorRole) return;

    const assignedCompanies = parseCompanyAssignmentsList(m);
    if (!assignedCompanies.some(c => normalizeCompanyMatchKey(c) === targetKey)) return;

    const dedupKey = m.id
      ? `id:${m.id}`
      : `u:${String(m.username || m.fullName || m.full_name || '').trim().toLowerCase()}`;
    if (dedupKey === 'u:' || seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);
    matches.push(m);
  });
  return matches;
}

export function syncMonitorSelectForCompany(monSelect, monNotice, monitorsList = [], companyVal = '', preferredMonitor = null) {
  if (!monSelect) return [];

  const resetMonitorStyle = () => {
    monSelect.style.background = '';
    monSelect.style.borderColor = '';
    monSelect.style.color = '';
    monSelect.style.fontWeight = '';
  };

  if (!companyVal) {
    monSelect.disabled = true;
    monSelect.innerHTML = '<option value="" selected disabled>-- Select Company First --</option>';
    resetMonitorStyle();
    if (monNotice) {
      monNotice.innerHTML = '<span style="color:#64748b;"><i class="fa-solid fa-circle-info"></i> Auto-filled from the monitoring teacher assigned to the selected company.</span>';
    }
    return [];
  }

  const assignedMonitors = findCompanyAssignedMonitors(monitorsList, companyVal);

  if (assignedMonitors.length === 0) {
    monSelect.disabled = true;
    monSelect.innerHTML = `<option value="" selected disabled>-- No Teacher Monitor assigned to ${sanitizeHTML(companyVal)} --</option>`;
    monSelect.style.background = '#fef2f2';
    monSelect.style.borderColor = '#fca5a5';
    monSelect.style.color = '#991b1b';
    monSelect.style.fontWeight = '600';
    if (monNotice) {
      monNotice.innerHTML = `<span style="color:#b91c1c;"><i class="fa-solid fa-triangle-exclamation"></i> No active Teacher Monitor is assigned to <strong>${sanitizeHTML(companyVal)}</strong>. Assign a monitoring teacher to this company in User Accounts before deploying.</span>`;
    }
    return [];
  }

  const prefId = preferredMonitor?.id ? String(preferredMonitor.id) : '';
  const prefUser = String(preferredMonitor?.username || '').trim().toLowerCase();
  const prefName = String(preferredMonitor?.name || '').trim().toLowerCase();

  let selectedIdx = 0;
  if (assignedMonitors.length > 1 && (prefId || prefUser || prefName)) {
    const foundIdx = assignedMonitors.findIndex(m => {
      const mId = String(m.id || '');
      const mUser = String(m.username || '').trim().toLowerCase();
      const mName = String(m.fullName || m.full_name || m.name || '').trim().toLowerCase();
      return (prefId && mId === prefId) || (prefUser && mUser === prefUser) || (prefName && mName === prefName);
    });
    if (foundIdx >= 0) selectedIdx = foundIdx;
  }

  monSelect.innerHTML = assignedMonitors.map((m, idx) => {
    const mId = m.id;
    const mName = m.fullName || m.full_name || m.name || m.username || 'Teacher Monitor';
    const mUser = m.username || '';
    const mSec = m.section || m.sectionAssignment || m.section_assignment || '';
    const isSel = idx === selectedIdx;
    return `<option value="${mId}" data-id="${mId}" data-username="${sanitizeHTML(mUser)}" data-name="${sanitizeHTML(mName)}" ${isSel ? 'selected' : ''}>${sanitizeHTML(mName)} (${sanitizeHTML(mUser)}${mSec ? ' &bull; Sec. ' + sanitizeHTML(mSec) : ''})</option>`;
  }).join('');

  if (assignedMonitors.length === 1) {
    const onlyMon = assignedMonitors[0];
    const onlyName = onlyMon.fullName || onlyMon.full_name || onlyMon.name || onlyMon.username || 'Teacher Monitor';
    const onlyUser = onlyMon.username || '';
    monSelect.disabled = true;
    monSelect.style.background = '#ecfdf5';
    monSelect.style.borderColor = '#86efac';
    monSelect.style.color = '#065f46';
    monSelect.style.fontWeight = '600';
    if (monNotice) {
      monNotice.innerHTML = `<span style="color:#0f766e;"><i class="fa-solid fa-lock"></i> Auto-assigned Company Monitor: <strong>${sanitizeHTML(onlyName)}</strong> (${onlyUser ? '@' + sanitizeHTML(onlyUser) : 'Assigned'}). Only workplace supervisor choices remain.</span>`;
    }
  } else {
    monSelect.disabled = false;
    resetMonitorStyle();
    if (monNotice) {
      monNotice.innerHTML = `<span style="color:#0f766e;"><i class="fa-solid fa-chalkboard-user"></i> Showing ${assignedMonitors.length} monitoring teacher(s) assigned to <strong>${sanitizeHTML(companyVal)}</strong>.</span>`;
    }
  }

  return assignedMonitors;
}

export function collectDeployableStudents(currentTeacherArg = null) {
  let activeTeacher = currentTeacherArg || (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__capstoneCurrentUser) : null);
  if (!activeTeacher) {
    try {
      activeTeacher = JSON.parse(sessionStorage.getItem('user'));
    } catch (e) {}
  }
  if (!activeTeacher) {
    try {
      activeTeacher = JSON.parse(localStorage.getItem('user'));
    } catch (e) {}
  }
  if (!activeTeacher) {
    activeTeacher = { id: 0, username: '', displayName: 'Teacher Adviser', role: 'teacher' };
  }

  let allNames = [];
  try {
    allNames = getTeacherAdvisoryStudentNames(activeTeacher) || [];
  } catch (e) {}
  if (!allNames || allNames.length === 0) {
    allNames = Object.keys(studentProfiles);
  }

  const norm = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role || '').toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {}

  let submittedFiles = [];
  try {
    submittedFiles = JSON.parse(localStorage.getItem('capstone_files') || '[]');
  } catch (e) {}

  const list = [];
  for (const name of allNames) {
    const sNorm = norm(name);
    const data = studentProfiles[name] || {};
    const prof = data.profile || {};
    const matchedUser = liveUsers.find(u =>
      norm(u.fullName || u.full_name) === sNorm || norm(u.username) === sNorm
    );

    const hasAccount = Boolean(
      matchedUser ||
      (data.portalAccount && data.portalAccount.active) ||
      prof.hasAccount ||
      prof.userId
    );

    const company = matchedUser?.companyAssignment || matchedUser?.company || prof.company || 'Not assigned';
    const isDeployed = Boolean(company && !['not assigned', 'unassigned', '—', '', 'none', 'null'].includes(company.toLowerCase().trim()));

    // Approved documents count
    const studentFiles = submittedFiles.filter(f =>
      norm(f.studentName || f.student_name || f.username || '') === sNorm
    );
    const approvedDocs = studentFiles.filter(f => String(f.status || '').toLowerCase() === 'approved').length;

    list.push({
      name,
      lrn: matchedUser?.lrn || prof.lrn || '—',
      username: matchedUser?.username || prof.username || '',
      userId: matchedUser?.id || prof.userId || '',
      profileId: prof.id || data.id || '',
      hasAccount,
      isDeployed,
      company: isDeployed ? company : 'Not assigned',
      track: matchedUser?.track || prof.track || prof.strand || 'TVL-ICT',
      section: matchedUser?.section || prof.section || 'A',
      approvedDocs,
      supervisorName: prof.supervisorName || prof.supervisor_name || '',
      supervisorId: prof.supervisorId || prof.supervisor_id || '',
      monitorName: prof.monitorName || prof.monitor_name || '',
      monitorId: prof.monitorId || prof.monitor_id || ''
    });
  }

  return list;
}

export async function showBulkDeployStudentsModal(preselectedStudentNames = null) {
  let activeTeacher = (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__capstoneCurrentUser) : null);
  if (!activeTeacher) {
    try { activeTeacher = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
  }
  const teacherUser = activeTeacher?.username || '';
  const teacherId = activeTeacher?.id || 0;
  const teacherName = activeTeacher?.displayName || activeTeacher?.name || activeTeacher?.fullName || 'Teacher Adviser';
  const teacherRole = activeTeacher?.role || 'teacher';

  // Check if rows are checked on the Master Roster table
  let checkedNames = Array.isArray(preselectedStudentNames) && preselectedStudentNames.length > 0 ? preselectedStudentNames : [];
  if (!checkedNames.length && typeof document !== 'undefined') {
    const checkedBoxes = document.querySelectorAll('#teacherMasterRosterTableBody .teacher-master-student-cb:checked');
    if (checkedBoxes.length > 0) {
      checkedNames = Array.from(checkedBoxes).map(cb => cb.getAttribute('data-student-name')).filter(Boolean);
    }
  }

  const allAdvisoryStudents = collectDeployableStudents(activeTeacher);
  const studentsWithAccount = allAdvisoryStudents.filter(s => s.hasAccount);

  if (studentsWithAccount.length === 0) {
    openModal('Bulk Deploy Students', `
      <div style="padding: 20px 16px; text-align: center; max-width: 480px; margin: 0 auto;">
        <div style="width:54px; height:54px; margin:0 auto 14px auto; border-radius:50%; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:24px;">
          <i class="fa-solid fa-users-slash"></i>
        </div>
        <h4 style="margin:0 0 6px 0; color:#0f172a; font-size:16.5px; font-weight:700;">No Student Accounts Ready for Deployment</h4>
        <p style="margin:0 0 18px 0; font-size:13px; color:#64748b; line-height:1.5;">
          Students must have active portal accounts before being deployed to a host company. Please use <strong>Bulk Create Accounts</strong> first to generate accounts for your advisory learners.
        </p>
        <div style="display:flex; justify-content:center; gap:10px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
          <button type="button" class="btn btn-primary" onclick="closeModal(); if (window.showBulkCreateStudentAccountsModal) window.showBulkCreateStudentAccountsModal();" style="background:#10b981; border-color:#10b981; color:#fff;">
            <i class="fa-solid fa-users-gear mr-1"></i> Bulk Create Accounts
          </button>
        </div>
      </div>
    `);
    return;
  }

  // Show loading modal while fetching partners and monitors
  openModal(`Bulk Deploy Students (${studentsWithAccount.length} Accounts)`, `
    <div style="padding:28px 20px; text-align:center;">
      <i class="fa-solid fa-spinner fa-spin fa-2x" style="color:#0284c7;"></i>
      <p style="margin:10px 0 0 0; color:#64748b; font-size:13px; font-weight:500;">Loading accredited partner industries and supervisors...</p>
    </div>
  `);

  try {
    const authQuery = `actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}`;
    const [partnersRes, monitorsRes] = await Promise.all([
      fetch(`api/partners.php?${authQuery}`).then(r => r.json()).catch(() => null),
      fetch(`api/users.php?role=teacher_monitor&${authQuery}`).then(r => r.json()).catch(() => null)
    ]);

    let partners = [];
    if (Array.isArray(partnersRes)) {
      partners = partnersRes;
    } else if (partnersRes && Array.isArray(partnersRes.data)) {
      partners = partnersRes.data;
    }

    if (!partners.length) {
      try {
        const stored = JSON.parse(localStorage.getItem('capstone_partners') || '[]');
        if (Array.isArray(stored) && stored.length) partners = stored;
      } catch (e) {}
    }

    if (!partners.length && typeof getAllPartners === 'function') {
      try {
        const fallbackP = await getAllPartners(activeTeacher);
        if (Array.isArray(fallbackP) && fallbackP.length) partners = fallbackP;
      } catch (e) {}
    }

    partners = (Array.isArray(partners) ? partners : []).filter(p => p && typeof p === 'object');
    cachedPartnersList = partners;

    let monitorsList = [];
    if (Array.isArray(monitorsRes)) {
      monitorsList = monitorsRes;
    } else if (monitorsRes && Array.isArray(monitorsRes.data)) {
      monitorsList = monitorsRes.data;
    }
    if (!monitorsList.length) {
      try {
        const localUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
        monitorsList = localUsers.filter(u => ['teacher', 'monitor', 'teacher_monitor'].includes(String(u.role || '').toLowerCase()));
      } catch (e) {}
    }
    monitorsList = (Array.isArray(monitorsList) ? monitorsList : []).filter(m => m && typeof m === 'object');
    cachedMonitorsList = monitorsList;

    const partnerOptionsHtml = partners.map(p => {
      const pName = p.company_name || p.companyName || p.name || '';
      const available = Number(p.slots_available !== undefined ? p.slots_available : (p.slotsAvailable || 0));
      const taken = Number(p.slots_taken !== undefined ? p.slots_taken : (p.slotsTaken || 0));
      const remaining = Number(p.slotsRemaining !== undefined ? p.slotsRemaining : Math.max(0, available - taken));
      const isFull = available > 0 && remaining <= 0;
      const capText = available > 0 ? `${remaining} slots left (${taken}/${available})` : 'Open Capacity';
      const rawContact = p.contactPerson || p.contact_person || '';

      return `
        <option value="${sanitizeHTML(pName)}"
                data-id="${p.id || ''}"
                data-sector="${sanitizeHTML(p.industrySector || p.industry_sector || 'General')}"
                data-address="${sanitizeHTML(p.address || 'Facility Address')}"
                data-contact="${sanitizeHTML(rawContact || 'Workplace Supervisor')} (${sanitizeHTML(p.contactNumber || p.contact_number || 'N/A')})"
                data-raw-contact="${sanitizeHTML(rawContact)}"
                data-full="${isFull ? '1' : '0'}">
          ${sanitizeHTML(pName)} &bull; ${capText}${isFull ? ' - FULL' : ''}
        </option>
      `;
    }).join('');

    // Preselect & Sort Logic:
    // Place preselected students at the top of the list, followed by undeployed students, followed by deployed students
    const hasPreselected = checkedNames.length > 0;
    const sortedStudents = [...studentsWithAccount].sort((a, b) => {
      const aChecked = checkedNames.includes(a.name);
      const bChecked = checkedNames.includes(b.name);
      if (aChecked && !bChecked) return -1;
      if (!aChecked && bChecked) return 1;
      if (!a.isDeployed && b.isDeployed) return -1;
      if (a.isDeployed && !b.isDeployed) return 1;
      return a.name.localeCompare(b.name);
    });

    const initialSelectedList = sortedStudents.filter(s => {
      if (hasPreselected) return checkedNames.includes(s.name);
      return !s.isDeployed; // Default to undeployed students if none pre-checked
    });
    const undeployedCount = studentsWithAccount.filter(s => !s.isDeployed).length;

    const modalBody = `
      <div class="bulk-deploy-modal-shell" style="padding:4px 2px; max-width:760px; margin:0 auto; box-sizing:border-box;">
        <!-- Top Info Header Banner -->
        <div style="background:#f0f9ff; border:1px solid #bae6fd; padding:12px 16px; border-radius:10px; display:flex; align-items:flex-start; gap:12px; margin-bottom:16px;">
          <div style="width:38px; height:38px; border-radius:50%; background:#e0f2fe; color:#0284c7; display:flex; align-items:center; justify-content:center; font-size:18px; flex-shrink:0;">
            <i class="fa-solid fa-building-circle-arrow-right"></i>
          </div>
          <div>
            <strong style="color:#0369a1; font-size:13.5px; display:block;">Deploy Advisory Learners to Accredited Partner Industry</strong>
            <span style="color:#0c4a6e; font-size:12px; line-height:1.45; display:block; margin-top:2px;">
              Review the student intern(s) to deploy in the list below, then select an accredited partner host company and workplace supervisor. The company&rsquo;s assigned teacher monitor is filled automatically.
            </span>
          </div>
        </div>

        <!-- 1. TOP PART: Student Checklist Section (Showing selected students + other students to deploy) -->
        <div style="margin-bottom:16px; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <strong style="font-size:13.5px; color:#0f172a; display:flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-users-viewfinder" style="color:#0284c7;"></i> Select Students to Deploy
            </strong>
            <div style="display:flex; align-items:center; gap:8px;">
              <div class="bulk-deploy-filter-tabs" style="display:inline-flex; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden;">
                <button type="button" id="bulkDeployFilterUndeployed" class="btn-filter-tab active" onclick="window.setBulkDeployFilter('undeployed')" style="padding:4px 10px; font-size:11.5px; font-weight:600; border:none; background:#0284c7; color:#fff; cursor:pointer;">
                  Awaiting Deployment (${undeployedCount})
                </button>
                <button type="button" id="bulkDeployFilterAll" class="btn-filter-tab" onclick="window.setBulkDeployFilter('all')" style="padding:4px 10px; font-size:11.5px; font-weight:600; border:none; background:#f1f5f9; color:#475569; cursor:pointer;">
                  All Accounts (${studentsWithAccount.length})
                </button>
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <div style="position:relative; flex:1; min-width:220px;">
              <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:11px; top:11px; color:#94a3b8; font-size:12px;"></i>
              <input type="text" id="bulkDeploySearchInput" class="form-input" placeholder="Search student intern by name, LRN, strand..." oninput="window.filterBulkDeployStudentsList()" style="width:100%; padding-left:32px; font-size:12.5px; height:36px;" />
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              <label style="display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:600; color:#334155; cursor:pointer; user-select:none; margin:0;">
                <input type="checkbox" id="bulkDeploySelectAllCb" onchange="window.toggleBulkDeploySelectAll(this)" style="width:15px; height:15px; cursor:pointer;" />
                <span>Select All</span>
              </label>
              <span id="bulkDeploySelectedSummary" style="font-size:12px; font-weight:700; color:#0284c7; background:#e0f2fe; padding:3px 10px; border-radius:99px;">
                ${initialSelectedList.length} selected
              </span>
            </div>
          </div>

          <!-- Student Checklist Table -->
          <div style="max-height:240px; overflow-y:auto; overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px; background:#ffffff;">
            <table class="teacher-table" style="width:100%; border-collapse:collapse; font-size:12px;">
              <thead style="position:sticky; top:0; z-index:2; background:#f8fafc; border-bottom:1px solid #e2e8f0;">
                <tr>
                  <th style="width:36px; text-align:center; padding:8px 6px;"></th>
                  <th style="padding:8px 8px; text-align:left;">Student Intern</th>
                  <th style="padding:8px 8px; text-align:left; width:130px;">Strand &amp; Section</th>
                  <th style="padding:8px 8px; text-align:left; width:150px;">Current Status</th>
                  <th style="padding:8px 8px; text-align:center; width:95px;">Clearance</th>
                </tr>
              </thead>
              <tbody id="bulkDeployTableBody">
                ${sortedStudents.map((s, idx) => {
                  const isChecked = hasPreselected ? checkedNames.includes(s.name) : !s.isDeployed;
                  const isPreselectedRow = hasPreselected && checkedNames.includes(s.name);
                  const isCleared = s.approvedDocs >= 8;
                  const searchStr = `${s.name} ${s.lrn} ${s.track} ${s.section} ${s.company}`.toLowerCase();
                  return `
                    <tr class="bulk-deploy-student-row ${isPreselectedRow ? 'preselected-row' : ''}"
                        data-row-index="${idx}"
                        data-student-name="${sanitizeHTML(s.name)}"
                        data-deployed="${s.isDeployed ? '1' : '0'}"
                        data-search="${sanitizeHTML(searchStr)}"
                        style="border-bottom:1px solid #f1f5f9; ${isPreselectedRow ? 'background:#f0f9ff;' : (s.isDeployed ? 'opacity:0.92;' : '')}">
                      <td style="text-align:center; padding:7px 6px;">
                        <input type="checkbox"
                               class="bulk-deploy-student-cb"
                               data-student-name="${sanitizeHTML(s.name)}"
                               data-profile-id="${sanitizeHTML(String(s.profileId || ''))}"
                               data-user-id="${sanitizeHTML(String(s.userId || ''))}"
                               data-lrn="${sanitizeHTML(String(s.lrn || ''))}"
                               data-track="${sanitizeHTML(String(s.track || ''))}"
                               data-section="${sanitizeHTML(String(s.section || ''))}"
                               ${isChecked ? 'checked' : ''}
                               onchange="window.updateBulkDeploySelectionCount()"
                               style="width:15px; height:15px; cursor:pointer;" />
                      </td>
                      <td style="padding:7px 8px;">
                        <div style="display:flex; align-items:center; gap:6px;">
                          <span style="font-weight:700; color:#0f172a;">${sanitizeHTML(s.name)}</span>
                          ${isPreselectedRow ? '<span class="badge" style="background:#e0f2fe; color:#0284c7; font-size:10px; padding:1px 6px; border-radius:4px; font-weight:700;">Selected</span>' : ''}
                        </div>
                        <div style="font-size:11px; color:#64748b; margin-top:1px;">
                          LRN: <span style="font-family:monospace; color:#334155;">${sanitizeHTML(s.lrn || '—')}</span>
                        </div>
                      </td>
                      <td style="padding:7px 8px; color:#334155;">
                        <span class="badge" style="background:#f1f5f9; color:#1e293b; padding:2px 6px; border-radius:4px; font-weight:600; font-size:11px;">
                          ${sanitizeHTML(s.track)} &bull; ${sanitizeHTML(s.section)}
                        </span>
                      </td>
                      <td style="padding:7px 8px;">
                        ${s.isDeployed ? `
                          <span class="teacher-badge info" style="font-size:10.5px; max-width:130px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; display:inline-block;" title="${sanitizeHTML(s.company)}">
                            <i class="fa-solid fa-building"></i> ${sanitizeHTML(s.company)}
                          </span>
                        ` : `
                          <span class="teacher-badge warning" style="font-size:10.5px;">
                            <i class="fa-solid fa-hourglass-half"></i> Not Assigned
                          </span>
                        `}
                      </td>
                      <td style="padding:7px 8px; text-align:center;">
                        <span class="teacher-badge ${isCleared ? 'success' : 'neutral'}" style="font-size:10.5px;">
                          ${isCleared ? '✓ 8/8 Cleared' : `${s.approvedDocs}/8 Docs`}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- 2. LOWER PART: Placement Destination & Assignment Form -->
        <form id="bulkDeployPlacementForm" style="display:flex; flex-direction:column; gap:12px; margin-bottom:14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px;">
          <div style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:700; color:#0f172a; margin-bottom:2px;">
            <i class="fa-solid fa-briefcase" style="color:#0284c7;"></i> Placement Destination &amp; Assignment
          </div>

          <!-- Select Accredited Partner Industry -->
          <div>
            <label style="display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:#1e293b; margin-bottom:5px;">
              <i class="fa-solid fa-building" style="color:#0284c7;"></i> Select Accredited Partner Industry <span style="color:#ef4444;">*</span>
            </label>
            <select id="bulkDeployPartnerSelect" class="form-input" style="width:100%; font-size:13px; padding:8px 12px; border-radius:8px; height:40px; font-weight:600;" onchange="window.updateBulkDeployCompanyPreview()">
              <option value="">-- Choose Accredited Partner Industry --</option>
              ${partnerOptionsHtml}
            </select>
          </div>

          <!-- Dynamic Company Preview Card -->
          <div id="bulkDeployPartnerDetails" style="background:#ffffff; border:1px solid #bae6fd; border-radius:8px; padding:12px 14px; font-size:12px; display:none;">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-briefcase" style="color:#0284c7;"></i> Sector</span>
                <strong id="bulkDeployPartnerSector" style="color:#0f172a;">—</strong>
              </div>
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-user-tie" style="color:#0284c7;"></i> Workplace Contact</span>
                <strong id="bulkDeployPartnerContact" style="color:#0f172a;">—</strong>
              </div>
              <div style="grid-column:span 2;">
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-location-dot" style="color:#0284c7;"></i> Facility Address</span>
                <strong id="bulkDeployPartnerAddress" style="color:#0f172a;">—</strong>
              </div>
            </div>
          </div>

          <!-- Select Workplace Supervisor & Auto-Assigned Teacher Monitor -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div>
              <label style="display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:#1e293b; margin-bottom:5px;">
                <i class="fa-solid fa-user-tie" style="color:#0284c7;"></i> Select Workplace Supervisor <span style="color:#ef4444;">*</span>
              </label>
              <select id="bulkDeploySupervisorSelect" class="form-input" style="width:100%; font-size:12.5px; padding:7px 10px; border-radius:8px; height:38px;" disabled onchange="window.updateBulkDeploySelectionCount()">
                <option value="">-- Select Company First --</option>
              </select>
              <div id="bulkDeploySupervisorNotice" style="font-size:11px; color:#64748b; margin-top:4px; line-height:1.35;">
                <i class="fa-solid fa-circle-info"></i> Select a host company to choose its workplace supervisor.
              </div>
            </div>
            <div>
              <label style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:12.5px; font-weight:700; color:#1e293b; margin-bottom:5px;">
                <span style="display:inline-flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-chalkboard-user" style="color:#0284c7;"></i> Assigned Teacher Monitor <span style="color:#ef4444;">*</span>
                </span>
                <span style="font-size:10px; font-weight:600; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:1px 7px; border-radius:99px;">Auto by Company</span>
              </label>
              <select id="bulkDeployMonitorSelect" class="form-input" style="width:100%; font-size:12.5px; padding:7px 10px; border-radius:8px; height:38px;" disabled onchange="window.updateBulkDeploySelectionCount()">
                <option value="" selected disabled>-- Select Company First --</option>
              </select>
              <div id="bulkDeployMonitorNotice" style="font-size:11px; color:#64748b; margin-top:4px; line-height:1.35;">
                <i class="fa-solid fa-circle-info"></i> Auto-filled from the monitoring teacher assigned to the selected company.
              </div>
            </div>
          </div>

          <div style="margin-top:2px;">
            <label style="display:flex; align-items:center; gap:8px; font-size:12px; color:#475569; cursor:pointer;">
              <input type="checkbox" id="bulkDeployBypassClearance" checked style="cursor:pointer; width:15px; height:15px;" />
              <span>Authorize deployment with coordinator placement approval</span>
            </label>
          </div>
        </form>

        <!-- 3. Modal Actions / Footer -->
        <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #e2e8f0; padding-top:14px; margin-top:8px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()" style="padding:8px 16px; font-size:13px; font-weight:600; border-radius:7px;">Cancel</button>
          <button type="button" id="btnConfirmBulkDeploy" class="btn btn-primary" disabled onclick="window.executeBulkStudentDeployment()" style="background:#0284c7; border-color:#0284c7; color:#ffffff; padding:8px 20px; font-size:13px; font-weight:700; border-radius:7px; display:inline-flex; align-items:center; gap:6px; box-shadow:0 1px 3px rgba(2,132,199,0.3); opacity:0.5; cursor:not-allowed;">
            <i class="fa-solid fa-building-circle-arrow-right"></i> Deploy Selected Students (<span id="bulkDeploySubmitCount">${initialSelectedList.length}</span>)
          </button>
        </div>
      </div>
    `;

    openModal(`Bulk Deploy Students (${studentsWithAccount.length} Accounts)`, modalBody);

    setTimeout(() => {
      window.__bulkDeployFilter = hasPreselected ? 'all' : 'undeployed';
      if (typeof window.applyBulkDeployFilterState === 'function') {
        window.applyBulkDeployFilterState();
      }
      if (typeof window.updateBulkDeploySelectionCount === 'function') {
        window.updateBulkDeploySelectionCount();
      }
    }, 40);

  } catch (err) {
    console.error('Failed to load bulk deploy modal data:', err);
    showToast('Failed to initialize bulk deployment.', 'error');
    closeModal();
  }
}

export async function updateBulkDeployCompanyPreview() {
  const sel = document.getElementById('bulkDeployPartnerSelect');
  const details = document.getElementById('bulkDeployPartnerDetails');
  const supSelect = document.getElementById('bulkDeploySupervisorSelect');
  const supNotice = document.getElementById('bulkDeploySupervisorNotice');
  const monSelect = document.getElementById('bulkDeployMonitorSelect');
  const monNotice = document.getElementById('bulkDeployMonitorNotice');
  if (!sel) return;

  const opt = sel.options[sel.selectedIndex];
  const companyVal = sel.value ? sel.value.trim() : '';

  if (!opt || !companyVal) {
    if (details) details.style.display = 'none';
    if (supSelect) {
      supSelect.disabled = true;
      supSelect.innerHTML = '<option value="">-- Select Company First --</option>';
    }
    if (supNotice) {
      supNotice.innerHTML = '<span style="color:#64748b;"><i class="fa-solid fa-circle-info"></i> Select a host company to choose its workplace supervisor.</span>';
    }
    syncMonitorSelectForCompany(monSelect, monNotice, [], '');
    updateBulkDeploySelectionCount();
    return;
  }

  // Automatically populate the monitoring teacher assigned to the selected company
  syncMonitorSelectForCompany(monSelect, monNotice, cachedMonitorsList, companyVal);
  updateBulkDeploySelectionCount();

  if (details) {
    const sectorEl = document.getElementById('bulkDeployPartnerSector');
    const contactEl = document.getElementById('bulkDeployPartnerContact');
    const addressEl = document.getElementById('bulkDeployPartnerAddress');
    if (sectorEl) sectorEl.textContent = opt.getAttribute('data-sector') || 'General';
    if (contactEl) contactEl.textContent = opt.getAttribute('data-contact') || 'Assigned Workplace Supervisor';
    if (addressEl) addressEl.textContent = opt.getAttribute('data-address') || 'Partner Facility';
    details.style.display = 'block';
  }

  if (supSelect) {
    supSelect.disabled = true;
    supSelect.innerHTML = `<option value="">Loading supervisors for ${sanitizeHTML(companyVal)}...</option>`;
    if (supNotice) {
      supNotice.innerHTML = `<span style="color:#2563eb;"><i class="fa-solid fa-spinner fa-spin"></i> Loading supervisors for ${sanitizeHTML(companyVal)}...</span>`;
    }

    let activeTeacher = (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__capstoneCurrentUser) : null);
    if (!activeTeacher) {
      try { activeTeacher = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
    }
    const teacherUser = activeTeacher?.username || 'flores';
    const teacherRole = activeTeacher?.role || 'teacher';
    const authQuery = `actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}`;

    try {
      const res = await fetch(`api/users.php?role=supervisor&company=${encodeURIComponent(companyVal)}&${authQuery}`);
      const data = await res.json().catch(() => null);
      let allSupList = Array.isArray(data) ? data : (data?.data || []);

      if (!allSupList.length) {
        try {
          const pSupRes = await fetch(`api/partners.php?action=supervisors&company=${encodeURIComponent(companyVal)}&${authQuery}`);
          const pSupData = await pSupRes.json().catch(() => null);
          const pList = Array.isArray(pSupData) ? pSupData : (pSupData?.data || []);
          if (pList.length) allSupList = pList;
        } catch (pe) {}
      }

      if (!allSupList.length) {
        try {
          const localUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
          allSupList = localUsers.filter(u => String(u.role).toLowerCase() === 'supervisor');
        } catch (le) {}
      }

      const normCompanyKey = normalizeCompanyMatchKey(companyVal);
      const companySupList = (allSupList || []).filter(s => {
        if (!s || typeof s !== 'object') return false;
        const st = String(s.status || 'active').trim().toLowerCase();
        if (['inactive', 'deleted', 'suspended'].includes(st)) return false;
        const sCompanies = parseCompanyAssignmentsList(s);
        return sCompanies.some(c => normalizeCompanyMatchKey(c) === normCompanyKey);
      });

      if (companySupList.length > 0) {
        supSelect.disabled = false;
        let html = `<option value="">-- Choose Supervisor from ${sanitizeHTML(companyVal)} (${companySupList.length}) --</option>`;
        companySupList.forEach(s => {
          const sId = s.id;
          const sFullName = s.fullName || s.full_name || s.name || s.username;
          const sUsername = s.username || '';
          html += `<option value="${sId}" data-id="${sId}" data-username="${sanitizeHTML(sUsername)}" data-name="${sanitizeHTML(sFullName)}">
            ${sanitizeHTML(sFullName)} (${sanitizeHTML(sUsername)})
          </option>`;
        });
        supSelect.innerHTML = html;
        if (companySupList.length === 1) {
          supSelect.selectedIndex = 1;
        }
        if (supNotice) {
          supNotice.innerHTML = `<span style="color:#16a34a;"><i class="fa-solid fa-circle-check"></i> ${companySupList.length} workplace supervisor choice(s) for <strong>${sanitizeHTML(companyVal)}</strong>.</span>`;
        }
      } else {
        supSelect.disabled = false;
        const rawContact = opt.getAttribute('data-raw-contact') || '';
        let html = `<option value="">-- No supervisor account registered for ${sanitizeHTML(companyVal)} --</option>`;
        if (rawContact) {
          html += `<option value="__CONTACT__" data-id="" data-username="" data-name="${sanitizeHTML(rawContact)}" selected>${sanitizeHTML(rawContact)} (Host Company Contact)</option>`;
        }
        supSelect.innerHTML = html;
        if (supNotice) {
          supNotice.innerHTML = rawContact
            ? `<span style="color:#d97706;"><i class="fa-solid fa-triangle-exclamation"></i> No registered supervisor account; company contact <strong>${sanitizeHTML(rawContact)}</strong> selected.</span>`
            : `<span style="color:#b91c1c;"><i class="fa-solid fa-triangle-exclamation"></i> No workplace supervisor available for <strong>${sanitizeHTML(companyVal)}</strong>.</span>`;
        }
      }
    } catch (e) {
      supSelect.disabled = false;
      supSelect.innerHTML = '<option value="">-- Unable to load supervisors --</option>';
      if (supNotice) {
        supNotice.innerHTML = '<span style="color:#ef4444;"><i class="fa-solid fa-circle-xmark"></i> Failed to load supervisors for this company.</span>';
      }
    } finally {
      updateBulkDeploySelectionCount();
    }
  } else {
    updateBulkDeploySelectionCount();
  }
}

export function setBulkDeployFilter(mode) {
  window.__bulkDeployFilter = mode;
  const btnUndeployed = document.getElementById('bulkDeployFilterUndeployed');
  const btnAll = document.getElementById('bulkDeployFilterAll');
  if (btnUndeployed && btnAll) {
    if (mode === 'undeployed') {
      btnUndeployed.style.background = '#0284c7';
      btnUndeployed.style.color = '#fff';
      btnAll.style.background = '#f1f5f9';
      btnAll.style.color = '#475569';
    } else {
      btnAll.style.background = '#0284c7';
      btnAll.style.color = '#fff';
      btnUndeployed.style.background = '#f1f5f9';
      btnUndeployed.style.color = '#475569';
    }
  }
  applyBulkDeployFilterState();
}

export function applyBulkDeployFilterState() {
  const mode = window.__bulkDeployFilter || 'undeployed';
  const query = (document.getElementById('bulkDeploySearchInput')?.value || '').trim().toLowerCase();
  const rows = document.querySelectorAll('#bulkDeployTableBody .bulk-deploy-student-row');

  rows.forEach(row => {
    const isDeployed = row.getAttribute('data-deployed') === '1';
    const isChecked = row.querySelector('.bulk-deploy-student-cb')?.checked;
    const searchData = row.getAttribute('data-search') || '';
    // Retain checked rows visible so teacher never loses sight of selected learners
    const matchesFilter = mode === 'all' || !isDeployed || isChecked;
    const matchesQuery = !query || searchData.includes(query);
    row.style.display = (matchesFilter && matchesQuery) ? '' : 'none';
  });

  updateBulkDeploySelectionCount();
}

export function filterBulkDeployStudentsList() {
  applyBulkDeployFilterState();
}

export function toggleBulkDeploySelectAll(masterCb) {
  const isChecked = Boolean(masterCb?.checked);
  const rows = document.querySelectorAll('#bulkDeployTableBody .bulk-deploy-student-row');
  rows.forEach(row => {
    if (row.style.display !== 'none') {
      const cb = row.querySelector('.bulk-deploy-student-cb');
      if (cb) cb.checked = isChecked;
    }
  });
  updateBulkDeploySelectionCount();
}

export function updateBulkDeploySelectionCount() {
  const totalChecked = document.querySelectorAll('#bulkDeployTableBody .bulk-deploy-student-cb:checked').length;
  const visibleCbs = Array.from(document.querySelectorAll('#bulkDeployTableBody .bulk-deploy-student-row'))
    .filter(row => row.style.display !== 'none')
    .map(row => row.querySelector('.bulk-deploy-student-cb'))
    .filter(Boolean);
  const visibleChecked = visibleCbs.filter(cb => cb.checked).length;

  const summaryEl = document.getElementById('bulkDeploySelectedSummary');
  if (summaryEl) {
    summaryEl.textContent = `${totalChecked} selected`;
  }
  const submitCountEl = document.getElementById('bulkDeploySubmitCount');
  if (submitCountEl) {
    submitCountEl.textContent = String(totalChecked);
  }
  const masterCb = document.getElementById('bulkDeploySelectAllCb');
  if (masterCb) {
    masterCb.checked = visibleCbs.length > 0 && visibleChecked === visibleCbs.length;
    masterCb.indeterminate = visibleChecked > 0 && visibleChecked < visibleCbs.length;
  }
  const partnerVal = (document.getElementById('bulkDeployPartnerSelect')?.value || '').trim();
  const supSelect = document.getElementById('bulkDeploySupervisorSelect');
  const supervisorVal = (supSelect && !supSelect.disabled ? (supSelect.value || '') : '').trim();
  const monitorVal = (document.getElementById('bulkDeployMonitorSelect')?.value || '').trim();
  const canDeploy = totalChecked > 0 && partnerVal !== '' && supervisorVal !== '' && monitorVal !== '' && monitorVal !== 'SELF';
  const submitBtn = document.getElementById('btnConfirmBulkDeploy');
  if (submitBtn) {
    submitBtn.disabled = !canDeploy;
    submitBtn.style.opacity = canDeploy ? '1' : '0.5';
    submitBtn.style.cursor = canDeploy ? 'pointer' : 'not-allowed';
  }
}

export async function executeBulkStudentDeployment() {
  const sel = document.getElementById('bulkDeployPartnerSelect');
  const companyVal = sel ? sel.value.trim() : '';
  if (!companyVal) {
    showToast('Please select an accredited partner industry to deploy students to.', 'warning');
    if (sel) sel.focus();
    return;
  }

  const checkedBoxes = Array.from(document.querySelectorAll('#bulkDeployTableBody .bulk-deploy-student-cb:checked'));
  if (checkedBoxes.length === 0) {
    showToast('Please select at least one student intern to deploy.', 'warning');
    return;
  }

  const supSelect = document.getElementById('bulkDeploySupervisorSelect');
  const selectedSupOpt = supSelect && supSelect.selectedIndex >= 0 ? supSelect.options[supSelect.selectedIndex] : null;
  const supVal = selectedSupOpt ? String(selectedSupOpt.value || '').trim() : '';

  const monSelect = document.getElementById('bulkDeployMonitorSelect');
  const selectedMonOpt = monSelect && monSelect.selectedIndex >= 0 ? monSelect.options[monSelect.selectedIndex] : null;
  const monVal = selectedMonOpt ? String(selectedMonOpt.value || '').trim() : '';

  let supervisorId = null;
  let supervisorUsername = null;
  let supervisorName = null;

  if (supVal) {
    if (supVal === '__CONTACT__') {
      supervisorName = (selectedSupOpt.getAttribute('data-name') || '').trim();
    } else {
      supervisorId = selectedSupOpt.getAttribute('data-id') || supVal || null;
      supervisorUsername = selectedSupOpt.getAttribute('data-username') || null;
      supervisorName = selectedSupOpt.getAttribute('data-name') || null;
    }
  }

  if (!supVal || (!supervisorId && !supervisorName)) {
    showToast('Please select a workplace supervisor before deploying students.', 'warning');
    if (supSelect && !supSelect.disabled) supSelect.focus();
    updateBulkDeploySelectionCount();
    return;
  }

  let activeTeacher = (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__capstoneCurrentUser) : null);
  if (!activeTeacher) {
    try { activeTeacher = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
  }
  const teacherUser = activeTeacher?.username || '';
  const teacherId = activeTeacher?.id || 0;
  const teacherName = activeTeacher?.displayName || activeTeacher?.name || activeTeacher?.fullName || 'Teacher Adviser';
  const teacherRole = activeTeacher?.role || 'teacher';

  let monitorId = null;
  let monitorUsername = null;
  let monitorName = null;

  if (monVal && monVal !== 'SELF') {
    monitorId = selectedMonOpt.getAttribute('data-id') || monVal || null;
    monitorUsername = selectedMonOpt.getAttribute('data-username') || null;
    monitorName = selectedMonOpt.getAttribute('data-name') || null;
  }

  if (!monVal || monVal === 'SELF' || (!monitorId && !monitorName)) {
    showToast('No Teacher Monitor is assigned to this host company. Please assign a monitoring teacher in User Accounts first.', 'warning');
    if (monSelect && !monSelect.disabled) monSelect.focus();
    updateBulkDeploySelectionCount();
    return;
  }

  const bypass = !!document.getElementById('bulkDeployBypassClearance')?.checked;

  const studentsToDeploy = checkedBoxes.map(cb => ({
    id: cb.getAttribute('data-profile-id') ? Number(cb.getAttribute('data-profile-id')) : null,
    profileId: cb.getAttribute('data-profile-id') ? Number(cb.getAttribute('data-profile-id')) : null,
    userId: cb.getAttribute('data-user-id') ? Number(cb.getAttribute('data-user-id')) : null,
    fullName: cb.getAttribute('data-student-name') || '',
    name: cb.getAttribute('data-student-name') || '',
    lrn: cb.getAttribute('data-lrn') || '',
    track: cb.getAttribute('data-track') || '',
    section: cb.getAttribute('data-section') || ''
  }));

  const submitBtn = document.getElementById('btnConfirmBulkDeploy');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Deploying ${studentsToDeploy.length} Student(s)...`;
  }

  try {
    const res = await fetch('api/students.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-HTTP-Method-Override': 'PATCH'
      },
      body: JSON.stringify({
        _method: 'PATCH',
        action: 'bulk_deploy',
        students: studentsToDeploy,
        companyAssignment: companyVal,
        supervisorId: supervisorId,
        supervisor_id: supervisorId,
        supervisorUsername: supervisorUsername,
        supervisor_username: supervisorUsername,
        supervisorName: supervisorName,
        supervisor_name: supervisorName,
        monitorId: monitorId,
        monitor_id: monitorId,
        monitorUsername: monitorUsername,
        monitor_username: monitorUsername,
        monitorName: monitorName,
        monitor_name: monitorName,
        bypass_doc_validation: bypass,
        override_capacity: true,
        actorUsername: teacherUser,
        actorRole: teacherRole,
        actorId: teacherId,
        teacherId: teacherId,
        teacherUsername: teacherUser,
        teacherName: teacherName
      })
    });

    const json = await res.json().catch(() => null);

    if (json && (json.success || res.ok)) {
      const normName = (v) => String(v || '').toLowerCase().trim();
      const deployedNameSet = new Set(studentsToDeploy.map(s => normName(s.fullName || s.name)).filter(Boolean));
      const deployedProfileIdSet = new Set(studentsToDeploy.map(s => Number(s.profileId || s.id || 0)).filter(id => id > 0));
      const deployedUserIdSet = new Set(studentsToDeploy.map(s => Number(s.userId || 0)).filter(id => id > 0));

      const applyDeployToProfileObj = (prof) => {
        if (!prof || typeof prof !== 'object') return;
        prof.company = companyVal;
        prof.companyAssignment = companyVal;
        prof.supervisorId = supervisorId;
        prof.supervisor_id = supervisorId;
        prof.supervisorName = supervisorName;
        prof.supervisor_name = supervisorName;
        prof.supervisorUsername = supervisorUsername;
        prof.supervisor_username = supervisorUsername;
        prof.monitorId = monitorId;
        prof.monitor_id = monitorId;
        prof.monitorName = monitorName;
        prof.monitor_name = monitorName;
        prof.monitorUsername = monitorUsername;
        prof.monitor_username = monitorUsername;
        prof.placement_status = 'assigned';
      };

      // Update in-memory profiles (exact and normalized keys)
      Object.keys(studentProfiles).forEach(k => {
        const entry = studentProfiles[k];
        const p = entry?.profile;
        const pid = Number(p?.id || p?.studentProfileId || 0);
        const uid = Number(p?.userId || 0);
        if (deployedNameSet.has(normName(k)) || (pid > 0 && deployedProfileIdSet.has(pid)) || (uid > 0 && deployedUserIdSet.has(uid))) {
          if (!entry.profile) entry.profile = {};
          applyDeployToProfileObj(entry.profile);
          entry.placementStatus = 'assigned';
        }
      });

      if (typeof window !== 'undefined' && Array.isArray(window.__teacherLiveStudents)) {
        window.__teacherLiveStudents.forEach(s => {
          const sid = Number(s.id || 0);
          const suid = Number(s.user_id || s.userId || 0);
          const sname = normName(s.full_name || s.fullName || s.name);
          if ((sid > 0 && deployedProfileIdSet.has(sid)) || (suid > 0 && deployedUserIdSet.has(suid)) || (sname && deployedNameSet.has(sname))) {
            s.company_assignment = companyVal;
            s.companyAssignment = companyVal;
            s.supervisor_id = supervisorId;
            s.supervisorId = supervisorId;
            s.supervisor_name = supervisorName;
            s.supervisorName = supervisorName;
            s.supervisor_username = supervisorUsername;
            s.supervisorUsername = supervisorUsername;
            s.monitor_id = monitorId;
            s.monitorId = monitorId;
            s.monitor_name = monitorName;
            s.monitorName = monitorName;
            s.monitor_username = monitorUsername;
            s.monitorUsername = monitorUsername;
            s.placement_status = 'assigned';
          }
        });
      }

      // Update localStorage users
      try {
        const users = JSON.parse(localStorage.getItem('capstone_users') || '[]');
        let updatedUsers = false;
        users.forEach(u => {
          if (String(u.role || '').toLowerCase() === 'student') {
            const matches = studentsToDeploy.some(s =>
              (s.userId && Number(s.userId) === Number(u.id)) ||
              (s.profileId && Number(s.profileId) === Number(u.student_id || u.studentProfileId)) ||
              (s.fullName && normName(s.fullName) === normName(u.fullName || u.full_name))
            );
            if (matches) {
              u.companyAssignment = companyVal;
              u.company_assignment = companyVal;
              u.company = companyVal;
              u.supervisorId = supervisorId;
              u.supervisor_id = supervisorId;
              u.supervisorName = supervisorName;
              u.supervisor_name = supervisorName;
              u.supervisorUsername = supervisorUsername;
              u.supervisor_username = supervisorUsername;
              u.monitorId = monitorId;
              u.monitor_id = monitorId;
              u.monitorName = monitorName;
              u.monitor_name = monitorName;
              u.monitorUsername = monitorUsername;
              u.monitor_username = monitorUsername;
              updatedUsers = true;
            }
          }
        });
        if (updatedUsers) {
          localStorage.setItem('capstone_users', JSON.stringify(users));
        }
      } catch (ue) {}

      // Persist updated monitor assignment into synced students cache
      try {
        const teacherKey = String(teacherUser || '').trim().toLowerCase();
        if (teacherKey) {
          localStorage.setItem(`capstone_teacher_synced_students_${teacherKey}`, JSON.stringify(studentProfiles));
        }
      } catch (se) {}

      // Update cached teacher roster
      try {
        const rosterKey = `capstone_teacher_roster_${teacherUser.toLowerCase()}`;
        const roster = JSON.parse(localStorage.getItem(rosterKey) || '[]');
        roster.forEach(r => {
          const matches = studentsToDeploy.some(s =>
            (s.lrn && String(s.lrn) === String(r.lrn)) ||
            (s.fullName && normName(s.fullName) === normName(r.fullName || r.name))
          );
          if (matches) {
            r.company = companyVal;
            r.companyAssignment = companyVal;
            r.monitorId = monitorId;
            r.monitorUsername = monitorUsername;
            r.monitorName = monitorName;
          }
        });
        localStorage.setItem(rosterKey, JSON.stringify(roster));
      } catch (re) {}

      try { invalidatePartnersCache(); } catch (e) {}
      if (typeof window !== 'undefined') {
        window.__teacherMoaPartnersSyncedAt = 0;
        if (window.__teacherMoaState) window.__teacherMoaState.syncedAt = 0;
      }

      closeModal();
      showToast(`Successfully deployed ${studentsToDeploy.length} student intern(s) to ${companyVal}!`, 'success');

      // Uncheck table selection, refresh DB sync, and re-render workspace
      if (typeof window.clearTeacherMasterStudentSelection === 'function') {
        window.clearTeacherMasterStudentSelection();
      }
      window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      syncTeacherDataFromDatabase(activeTeacher, true);
      if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      } else if (typeof window.renderTeacherWorkspace === 'function') {
        window.renderTeacherWorkspace(activeTeacher, 'Student Management', true);
      }

      window.dispatchEvent(new CustomEvent('teacher-student-deployed', {
        detail: { count: studentsToDeploy.length, company: companyVal }
      }));
    } else {
      const errMsg = json?.error || json?.message || 'Failed to complete bulk deployment.';
      showToast(errMsg, 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-building-circle-arrow-right"></i> Deploy Selected Students (${studentsToDeploy.length})`;
      }
    }
  } catch (err) {
    console.error('Bulk deployment error:', err);
    showToast('Failed to deploy students due to a network error.', 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="fa-solid fa-building-circle-arrow-right"></i> Deploy Selected Students (${studentsToDeploy.length})`;
    }
  }
}

// Global attachments for inline handlers in modal
if (typeof window !== 'undefined') {
  window.showBulkDeployStudentsModal = showBulkDeployStudentsModal;
  window.updateBulkDeployCompanyPreview = updateBulkDeployCompanyPreview;
  window.setBulkDeployFilter = setBulkDeployFilter;
  window.applyBulkDeployFilterState = applyBulkDeployFilterState;
  window.filterBulkDeployStudentsList = filterBulkDeployStudentsList;
  window.toggleBulkDeploySelectAll = toggleBulkDeploySelectAll;
  window.updateBulkDeploySelectionCount = updateBulkDeploySelectionCount;
  window.executeBulkStudentDeployment = executeBulkStudentDeployment;
}
