import { openModal, closeModal, sanitizeHTML, showToast, generateComplexPassword, validateComplexPassword } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import {
  isDummyStudent,
  getTeacherAdvisoryStudentNames,
  syncTeacherDataFromDatabase,
  bumpTeacherSyncSeq
} from '../teacherData.js?v=20261209_v48';

/**
 * Normalize an entered student Gmail/email address so bare usernames or partial
 * `@gmail` prefixes automatically resolve to `<local>@gmail.com`, while
 * preserving other complete domains (e.g., `@yahoo.com`) and clearing orphan
 * `@gmail.com` shells.
 */
export function normalizeGmailAddress(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (!clean.includes('@')) {
    return /\s/.test(clean) ? clean : `${clean}@gmail.com`;
  }
  return clean;
}

function isUsableEmail(email) {
  const val = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) && !val.toLowerCase().endsWith('@tshs.edu.ph');
}

function computeEmailStatusBadgeHtml(emailVal, isPlaceholder = false) {
  if (isPlaceholder) {
    return '<span class="teacher-badge warning" style="font-size:10.5px;">Template Row</span>';
  }
  const clean = String(emailVal || '').trim();
  if (clean === '') {
    return '<span class="teacher-badge" style="background:#fef3c7; color:#b45309; font-size:10.5px;">No Email</span>';
  }
  if (isUsableEmail(clean)) {
    return '<span class="teacher-badge success" style="font-size:10.5px;">Email Ready</span>';
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return '<span class="teacher-badge" style="background:#fef3c7; color:#b45309; font-size:10.5px;">Local Email</span>';
  }
  return '<span class="teacher-badge danger" style="font-size:10.5px;">Invalid Email</span>';
}

export function cacheImportedRosterStudents(rows = [], teacherUsername = '', teacherMeta = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  try { bumpTeacherSyncSeq(); } catch (e) {}
  const activeWinUser = (typeof window !== 'undefined' && (window.__teacherActiveUser || window.__capstoneCurrentUser)) || {};
  const tUser = String(teacherMeta?.username || teacherUsername || activeWinUser?.username || 'teacher1').trim();
  const tUserLower = tUser.toLowerCase();
  const tId = Number(teacherMeta?.id || activeWinUser?.id || 0) || 0;
  const tName = String(teacherMeta?.displayName || teacherMeta?.fullName || activeWinUser?.displayName || activeWinUser?.fullName || '').trim();
  const norm = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

  let existingRoster = [];
  try {
    const raw = localStorage.getItem(`capstone_teacher_roster_${tUserLower}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existingRoster = parsed;
    }
  } catch (e) {}

  for (const r of rows) {
    const fName = String(r?.fullName || r?.full_name || r?.name || '').trim();
    const lrn = String(r?.lrn || '').trim();
    const email = String(r?.email || r?.gmail || '').trim();
    if (!fName && !lrn) continue;
    if (isPlaceholderStudentRow(fName, lrn)) continue;

    const cleanEmail = normalizeGmailAddress(email);
    const fNorm = norm(fName);

    const existingIdx = existingRoster.findIndex(item =>
      (lrn && String(item?.lrn || '').trim() === lrn) ||
      (fNorm && norm(item?.fullName || item?.full_name || item?.name) === fNorm)
    );
    const mergedEntry = {
      ...(existingIdx >= 0 ? existingRoster[existingIdx] : {}),
      fullName: fName || existingRoster[existingIdx]?.fullName || '',
      lrn: lrn || existingRoster[existingIdx]?.lrn || '',
      email: cleanEmail || existingRoster[existingIdx]?.email || '',
      gmail: cleanEmail || existingRoster[existingIdx]?.gmail || '',
      contact: r?.contact || existingRoster[existingIdx]?.contact || '',
      track: r?.track || existingRoster[existingIdx]?.track || 'TVL-ICT',
      section: r?.section || existingRoster[existingIdx]?.section || 'A',
      teacherUsername: tUser || existingRoster[existingIdx]?.teacherUsername || '',
      teacherId: tId || existingRoster[existingIdx]?.teacherId || 0,
      teacherName: tName || existingRoster[existingIdx]?.teacherName || '',
    };
    if (existingIdx >= 0) existingRoster[existingIdx] = mergedEntry;
    else existingRoster.push(mergedEntry);

    if (fName) {
      if (!studentProfiles[fName]) {
        studentProfiles[fName] = { profile: {}, hours: 0, documents: [], portalAccount: null };
      }
      if (!studentProfiles[fName].profile) studentProfiles[fName].profile = {};
      const prof = studentProfiles[fName].profile;
      prof.fullName = prof.fullName || fName;
      if (lrn && !prof.lrn) prof.lrn = lrn;
      if (cleanEmail && (!prof.email || prof.email.endsWith('@tshs.edu.ph'))) {
        prof.email = cleanEmail;
      }
      if (r?.contact && !prof.contact) {
        prof.contact = r.contact;
        prof.contactNumber = r.contact;
      }
      if (r?.track) prof.track = r.track;
      if (r?.section) prof.section = r.section;
      if (r?.company || r?.company_assignment) {
        prof.company = r.company || r.company_assignment;
      }
      if (tUser) prof.teacherUsername = tUser;
      if (tId > 0) prof.teacherId = tId;
      if (tName) prof.teacherName = tName;
    }
  }

  try {
    localStorage.setItem(`capstone_teacher_roster_${tUserLower}`, JSON.stringify(existingRoster));
  } catch (e) {}

  const myProfiles = {};
  for (const k of Object.keys(studentProfiles)) {
    const prof = studentProfiles[k]?.profile;
    if (prof && ((prof.teacherUsername && String(prof.teacherUsername).toLowerCase() === tUserLower) || (tId > 0 && Number(prof.teacherId) === tId))) {
      myProfiles[k] = studentProfiles[k];
    }
  }
  try {
    localStorage.setItem(`capstone_teacher_synced_students_${tUserLower}`, JSON.stringify(myProfiles));
  } catch (e) {
    try {
      const compactProfiles = {};
      for (const [k, v] of Object.entries(myProfiles)) {
        const p = v?.profile || {};
        compactProfiles[k] = {
          ...v,
          profile: {
            ...p,
            photo: (typeof p.photo === 'string' && p.photo.length > 2048) ? '' : p.photo,
            facePhoto: (typeof p.facePhoto === 'string' && p.facePhoto.length > 2048) ? '' : p.facePhoto
          }
        };
      }
      localStorage.setItem(`capstone_teacher_synced_students_${tUserLower}`, JSON.stringify(compactProfiles));
    } catch (e2) {}
  }
}

function isPlaceholderStudentRow(name, lrn) {
  const n = String(name || '').trim().toLowerCase();
  const l = String(lrn || '').trim().toLowerCase();
  if (!n || n === 'full name' || n === 'learner name' || n === 'student name' || n === 'name' || n.includes('( e.g.') || n.includes('(e.g.')) {
    return true;
  }
  if (l.includes('12 digits') || l === 'lrn' || (l && l.includes('lrn')) || l.includes('e.g.')) {
    return true;
  }
  return false;
}

export function collectNoAccountStudents(currentTeacherArg) {
  const activeTeacher = currentTeacherArg || window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', displayName: 'Mrs. Maria dela Cruz', role: 'teacher' };
  const teacherUser = activeTeacher.username || 'teacher1';
  const allNames = getTeacherAdvisoryStudentNames(activeTeacher);
  const norm = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');

  let liveUsers = [];
  let storedRoster = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role || '').toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {}
  try {
    storedRoster = JSON.parse(localStorage.getItem(`capstone_teacher_roster_${teacherUser}`) || '[]');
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
    if (hasAccount) continue;

    const lrn = String(prof.lrn || data.lrn || '').replace(/—/g, '').trim();
    let email = String(prof.email || data.email || '').trim();
    if (!email && prof.contact && String(prof.contact).includes('@')) {
      email = String(prof.contact).trim();
    }
    if (!isUsableEmail(email)) {
      const matchedRoster = storedRoster.find(r =>
        (lrn && String(r?.lrn || '').trim() === lrn) ||
        norm(r.fullName || r.full_name || r.name) === sNorm
      );
      if (matchedRoster && (matchedRoster.gmail || matchedRoster.email)) {
        email = String(matchedRoster.gmail || matchedRoster.email).trim();
      }
    }
    email = normalizeGmailAddress(email);
    if (email.toLowerCase().endsWith('@tshs.edu.ph')) {
      email = '';
    }

    const defaultUsername = name.toLowerCase().replace(/[^a-z0-9]/g, '.').replace(/\.+/g, '.').replace(/^\.+|\.+$/g, '');
    const isPlaceholder = isPlaceholderStudentRow(name, lrn);

    list.push({
      profileId: prof.id || data.id || '',
      name,
      lrn,
      email: String(email || '').trim(),
      username: defaultUsername,
      track: prof.track || prof.strand || 'TVL-ICT',
      section: prof.section || 'A',
      companyAssignment: prof.company || '',
      contactNumber: prof.contactNumber || prof.contact || '',
      isPlaceholder,
    });
  }

  return list;
}

function renderBulkCreateResultModal(payload) {
  const created = Array.isArray(payload?.createdAccounts) ? payload.createdAccounts : [];
  const skipped = Array.isArray(payload?.skippedItems) ? payload.skippedItems : [];
  const emailedCount = Number(payload?.emailedCount || 0);

  openModal('Student Accounts Created', `
    <div class="bulk-create-accounts-modal" style="padding: 4px 2px;">
      <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-left:4px solid #16a34a; border-radius:8px; padding:12px 16px; margin-bottom:14px;">
        <div style="display:flex; gap:10px; align-items:flex-start;">
          <i class="fa-solid fa-circle-check" style="color:#16a34a; font-size:18px; margin-top:2px;"></i>
          <div>
            <strong style="color:#166534; font-size:14px; display:block;">${sanitizeHTML(payload?.message || `Created ${created.length} student account(s).`)}</strong>
            ${emailedCount > 0 ? `<span style="color:#15803d; font-size:12px; display:block; margin-top:2px;">Login credentials and passwords were queued to Gmail for ${emailedCount} student(s).</span>` : ''}
          </div>
        </div>
      </div>

      ${created.length > 0 ? `
        <div style="max-height:300px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:14px;">
          <table class="teacher-table" style="width:100%; border-collapse:collapse; font-size:12.5px;">
            <thead style="background:#f8fafc; position:sticky; top:0;">
              <tr>
                <th style="padding:8px 10px; text-align:left;">Student</th>
                <th style="padding:8px 10px; text-align:left;">Username</th>
                <th style="padding:8px 10px; text-align:center;">Password</th>
                <th style="padding:8px 10px; text-align:left;">Email Status</th>
              </tr>
            </thead>
            <tbody>
              ${created.map(acc => `
                <tr style="border-top:1px solid #f1f5f9;">
                  <td style="padding:7px 10px; font-weight:600; color:#0f172a;">${sanitizeHTML(acc.fullName || '')}</td>
                  <td style="padding:7px 10px; font-family:monospace; color:#1e40af;">@${sanitizeHTML(acc.username || '')}</td>
                  <td style="padding:7px 10px; text-align:center; font-family:monospace; font-weight:700;">${sanitizeHTML(acc.password || '')}</td>
                  <td style="padding:7px 10px;">
                    ${acc.emailQueued
                      ? `<span class="teacher-badge success" style="font-size:11px;">Queued: ${sanitizeHTML(acc.email || '')}</span>`
                      : `<span class="teacher-badge" style="background:#f1f5f9; color:#64748b; font-size:11px;">No Gmail (${sanitizeHTML(acc.email || '')})</span>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}

      ${skipped.length > 0 ? `
        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 12px; margin-bottom:14px; font-size:12px; color:#92400e;">
          <strong>Skipped (${skipped.length}):</strong>
          <ul style="margin:6px 0 0 18px; padding:0;">
            ${skipped.map(s => `<li>${sanitizeHTML(s.fullName || 'Unknown')} — ${sanitizeHTML(s.reason || 'Skipped')}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div style="display:flex; justify-content:flex-end; border-top:1px solid #f1f5f9; padding-top:12px;">
        <button type="button" class="btn btn-primary" onclick="closeModal()">Done</button>
      </div>
    </div>
  `);
}

export function showBulkCreateStudentAccountsModal() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', displayName: 'Mrs. Maria dela Cruz', role: 'teacher' };
  const teacherUser = currentTeacher.username || 'teacher1';
  const teacherId = currentTeacher.id || 2;
  const teacherRole = (currentTeacher.role || 'teacher').toString().toLowerCase();
  const teacherName = currentTeacher.displayName || currentTeacher.name || currentTeacher.fullName || 'Work Immersion Coordinator';

  const unlinked = collectNoAccountStudents(currentTeacher);
  if (unlinked.length === 0) {
    openModal('Students Without Account (0)', `
      <div style="padding: 16px; text-align: center; max-width: 480px;">
        <div style="width:52px; height:52px; margin:0 auto 12px auto; border-radius:50%; background:#ecfdf5; color:#10b981; display:flex; align-items:center; justify-content:center; font-size:22px;">
          <i class="fa-solid fa-user-check"></i>
        </div>
        <h4 style="margin:0 0 6px 0; color:#0f172a; font-size:16px;">All Advisory Students Have Accounts</h4>
        <p style="margin:0 0 16px 0; font-size:13px; color:#64748b; line-height:1.45;">
          Every learner currently in your advisory roster already has an active portal account. Use <strong>Add Student</strong> or <strong>Upload Excel</strong> to enroll additional interns.
        </p>
        <button type="button" class="btn btn-primary" onclick="closeModal()">Close</button>
      </div>
    `);
    return;
  }

  const initialSelectedCount = unlinked.filter(s => !s.isPlaceholder).length;

  openModal(`Bulk Create Student Accounts (${unlinked.length})`, `
    <div class="bulk-create-accounts-modal" style="padding: 4px 2px;">
      <div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:11px 14px; border-radius:8px; display:flex; align-items:flex-start; gap:10px; margin-bottom:14px;">
        <i class="fa-solid fa-envelope-circle-check" style="color:#16a34a; font-size:18px; margin-top:2px; flex-shrink:0;"></i>
        <div>
          <strong style="color:#15803d; font-size:13px; display:block;">Students Without Portal Accounts (${unlinked.length})</strong>
          <span style="color:#166534; font-size:12px; line-height:1.4; display:block; margin-top:2px;">
            Review the unlinked learners below, edit usernames or Gmail addresses if needed, and create all selected accounts in one click. Login credentials are queued automatically to valid Gmail inboxes.
          </span>
        </div>
      </div>

      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
        <div style="position:relative; flex:1; min-width:220px;">
          <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:11px; top:11px; color:#94a3b8; font-size:13px;"></i>
          <input type="text" id="bulkCreateAccSearchInput" class="form-input" placeholder="Search unlinked students by name, LRN, track, email..." style="width:100%; padding-left:32px; font-size:13px;" />
        </div>

        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <label for="bulkCreatePasswordMode" style="font-size:12px; font-weight:600; color:#475569;">Password Mode:</label>
          <select id="bulkCreatePasswordMode" class="form-input" style="font-size:12.5px; padding:6px 10px; width:auto;">
            <option value="auto" selected>Auto-Generate Passwords</option>
            <option value="custom">Shared Default Password</option>
          </select>
          <div id="bulkCreateCustomPasswordWrap" style="display:none; align-items:center; gap:6px;">
            <input type="text" id="bulkCreateCustomPassword" class="form-input" value="${sanitizeHTML(generateComplexPassword())}" minlength="4" placeholder="Min 4 chars" style="width:150px; text-align:center; font-family:monospace; font-weight:700; font-size:13px;" />
          </div>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:9px 14px; margin-bottom:10px;">
        <label style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:600; color:#334155; cursor:pointer; user-select:none;">
          <input type="checkbox" id="bulkCreateSelectAllCb" ${initialSelectedCount === unlinked.length ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;" />
          <span>Select All Unlinked Students</span>
        </label>
        <span id="bulkCreateSelectedSummary" style="font-size:12.5px; font-weight:700; color:#059669;">${initialSelectedCount} of ${unlinked.length} selected</span>
      </div>

      <div style="max-height:340px; overflow-y:auto; overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:14px;">
        <table class="teacher-table" style="width:100%; border-collapse:collapse; font-size:12.5px;">
          <thead style="position:sticky; top:0; z-index:2; background:#f1f5f9;">
            <tr>
              <th style="width:36px; text-align:center; padding:8px 6px;"></th>
              <th style="padding:8px 8px; text-align:left;">Student Intern</th>
              <th style="padding:8px 8px; text-align:left; width:170px;">Login Username</th>
              <th style="padding:8px 8px; text-align:left; min-width:210px;">Student Gmail / Email</th>
              <th style="padding:8px 8px; text-align:center; width:115px;">Status</th>
            </tr>
          </thead>
          <tbody id="bulkCreateModalTableBody">
            ${unlinked.map((s, idx) => {
              const checkedAttr = s.isPlaceholder ? '' : 'checked';
              const badgeHtml = computeEmailStatusBadgeHtml(s.email, s.isPlaceholder);
              return `
                <tr class="bulk-create-student-row" data-row-index="${idx}" data-lrn="${sanitizeHTML(s.lrn)}" data-search="${sanitizeHTML(`${s.name} ${s.lrn} ${s.track} ${s.section} ${s.email} ${s.username}`).toLowerCase()}" style="border-bottom:1px solid #f1f5f9;">
                  <td style="text-align:center; padding:7px 6px;">
                    <input type="checkbox"
                           class="bulk-create-student-cb"
                           data-row-index="${idx}"
                           data-profile-id="${sanitizeHTML(String(s.profileId || ''))}"
                           data-student-name="${sanitizeHTML(s.name)}"
                           data-lrn="${sanitizeHTML(s.lrn)}"
                           data-track="${sanitizeHTML(s.track)}"
                           data-section="${sanitizeHTML(s.section)}"
                           data-company="${sanitizeHTML(s.companyAssignment)}"
                           data-contact="${sanitizeHTML(s.contactNumber)}"
                           ${checkedAttr}
                           style="width:15px; height:15px; cursor:pointer;" />
                  </td>
                  <td style="padding:7px 8px;">
                    <div style="font-weight:600; color:#0f172a;">${sanitizeHTML(s.name)}</div>
                    <div style="font-size:11px; color:#64748b;">
                      LRN: <span style="font-family:monospace;">${sanitizeHTML(s.lrn || 'Auto')}</span> &bull; ${sanitizeHTML(s.track)} (${sanitizeHTML(s.section)})
                    </div>
                  </td>
                  <td style="padding:7px 8px;">
                    <input type="text" class="form-input bulk-create-username" data-row-index="${idx}" value="${sanitizeHTML(s.username)}" style="width:100%; box-sizing:border-box; font-size:12px; padding:5px 8px; font-family:monospace;" />
                  </td>
                  <td style="padding:7px 8px;">
                    <input type="text" inputmode="email" autocomplete="off" spellcheck="false" class="form-input bulk-create-email" data-row-index="${idx}" value="${sanitizeHTML(s.email)}" placeholder="student@gmail.com" style="width:100%; box-sizing:border-box; font-size:12px; padding:5px 8px;" />
                  </td>
                  <td style="padding:7px 8px; text-align:center; white-space:nowrap;" class="bulk-create-row-status">${badgeHtml}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; border-top:1px solid #f1f5f9; padding-top:12px;">
        <span style="font-size:12px; color:#64748b;">Students without Gmail will still get an active account and downloadable password summary.</span>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="button" class="btn btn-primary" id="btnConfirmBulkCreateAccounts" ${initialSelectedCount === 0 ? 'disabled' : ''} style="background:#10b981; border-color:#10b981; color:#ffffff; font-weight:700; display:inline-flex; align-items:center; gap:6px; ${initialSelectedCount === 0 ? 'opacity:0.5; cursor:not-allowed;' : ''}">
            <i class="fa-solid fa-user-plus"></i> Create Accounts (<span id="btnBulkCreateCount">${initialSelectedCount}</span>)
          </button>
        </div>
      </div>
    </div>
  `);

  const bindModalEvents = () => {
    const submitBtn = document.getElementById('btnConfirmBulkCreateAccounts');
    if (!submitBtn) return false;
    if (submitBtn.dataset.bound === '1') return true;
    submitBtn.dataset.bound = '1';

    const tbody = document.getElementById('bulkCreateModalTableBody');
    const selectAllCb = document.getElementById('bulkCreateSelectAllCb');
    const searchInput = document.getElementById('bulkCreateAccSearchInput');
    const passwordModeSel = document.getElementById('bulkCreatePasswordMode');
    const customPasswordWrap = document.getElementById('bulkCreateCustomPasswordWrap');
    const customPasswordInput = document.getElementById('bulkCreateCustomPassword');
    const summaryEl = document.getElementById('bulkCreateSelectedSummary');
    const countSpan = document.getElementById('btnBulkCreateCount');

    const updateSelectionState = () => {
      const allCbs = Array.from((tbody || document).querySelectorAll('.bulk-create-student-cb'));
      const visibleCbs = allCbs.filter(cb => {
        const row = cb.closest('tr');
        return !row || row.style.display !== 'none';
      });
      const checkedCount = allCbs.filter(cb => cb.checked).length;
      const visibleCheckedCount = visibleCbs.filter(cb => cb.checked).length;

      if (selectAllCb) {
        selectAllCb.checked = visibleCbs.length > 0 && visibleCheckedCount === visibleCbs.length;
        selectAllCb.indeterminate = visibleCheckedCount > 0 && visibleCheckedCount < visibleCbs.length;
      }
      if (summaryEl) summaryEl.textContent = `${checkedCount} of ${allCbs.length} selected`;
      if (countSpan) countSpan.textContent = String(checkedCount);
      submitBtn.disabled = checkedCount === 0;
      submitBtn.style.opacity = checkedCount > 0 ? '1' : '0.5';
      submitBtn.style.cursor = checkedCount > 0 ? 'pointer' : 'not-allowed';
    };

    if (selectAllCb) {
      selectAllCb.addEventListener('change', () => {
        const checked = !!selectAllCb.checked;
        const allCbs = Array.from((tbody || document).querySelectorAll('.bulk-create-student-cb'));
        allCbs.forEach(cb => {
          const row = cb.closest('tr');
          if (!row || row.style.display !== 'none') cb.checked = checked;
        });
        updateSelectionState();
      });
    }

    const updateRowEmailStatus = (emailInput, emailVal = emailInput?.value, rowOverride = null) => {
      const row = rowOverride || emailInput?.closest('tr');
      const idx = Number(emailInput?.getAttribute('data-row-index'));
      const isPlaceholder = !!unlinked[idx]?.isPlaceholder;
      const statusCell = row?.querySelector('.bulk-create-row-status');
      if (statusCell) {
        statusCell.innerHTML = computeEmailStatusBadgeHtml(emailVal, isPlaceholder);
      }
    };

    if (tbody) {
      tbody.querySelectorAll('.bulk-create-student-cb').forEach(cb => {
        cb.addEventListener('change', updateSelectionState);
      });
      tbody.querySelectorAll('.bulk-create-email').forEach(emailInput => {
        const applyNormalizedEmail = () => {
          const normalized = normalizeGmailAddress(emailInput.value);
          if (normalized !== emailInput.value) {
            emailInput.value = normalized;
          }
          updateRowEmailStatus(emailInput);
        };

        emailInput.addEventListener('input', () => {
          emailInput.dataset.userEdited = '1';
          updateRowEmailStatus(emailInput);
        });

        emailInput.addEventListener('blur', applyNormalizedEmail);
        emailInput.addEventListener('change', applyNormalizedEmail);
        emailInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            applyNormalizedEmail();
          }
        });
      });

      if (unlinked.some(s => !s.isPlaceholder && !isUsableEmail(s.email))) {
        (async () => {
          try {
            const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const [studentsRes, rosterRes] = await Promise.all([
              fetch(getApiEndpoint(`api/students.php?teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(teacherId)}`)).then(r => r.json()).catch(() => null),
              fetch(getApiEndpoint(`api/roster-search.php?all=1&teacher_id=${encodeURIComponent(teacherId)}&teacher_username=${encodeURIComponent(teacherUser)}`)).then(r => r.json()).catch(() => null),
            ]);
            const dbRecords = [
              ...(Array.isArray(studentsRes?.data) ? studentsRes.data : []),
              ...(Array.isArray(rosterRes?.data?.records) ? rosterRes.data.records : []),
            ];
            if (!dbRecords.length || !document.getElementById('bulkCreateModalTableBody')) return;

            const syncedRows = [];
            unlinked.forEach((s, idx) => {
              if (s.isPlaceholder || isUsableEmail(s.email)) return;
              const sNorm = norm(s.name);
              const hit = dbRecords.find(rec => {
                const recEmail = normalizeGmailAddress(rec?.email);
                if (!isUsableEmail(recEmail)) return false;
                const recId = String(rec?.id || '');
                const recLrn = String(rec?.lrn || '').trim();
                const recNameNorm = norm(rec?.fullName || rec?.full_name || rec?.name);
                return (s.profileId && recId && String(s.profileId) === recId) ||
                  (s.lrn && recLrn && s.lrn === recLrn) ||
                  (sNorm && recNameNorm && sNorm === recNameNorm);
              });
              if (!hit) return;

              const foundEmail = normalizeGmailAddress(hit.email);
              s.email = foundEmail;
              syncedRows.push({ name: s.name, lrn: s.lrn, email: foundEmail });

              const row = tbody.querySelector(`tr[data-row-index="${idx}"]`);
              const emailInput = row?.querySelector('.bulk-create-email');
              if (emailInput && emailInput.dataset.userEdited !== '1' && !isUsableEmail(emailInput.value)) {
                emailInput.value = foundEmail;
                updateRowEmailStatus(emailInput, foundEmail, row);
              }
            });
            if (syncedRows.length) {
              cacheImportedRosterStudents(syncedRows, teacherUser);
            }
          } catch (e) {}
        })();
      }
    }

    if (searchInput && tbody) {
      searchInput.addEventListener('input', () => {
        const q = (searchInput.value || '').toLowerCase().trim();
        tbody.querySelectorAll('tr.bulk-create-student-row').forEach(row => {
          const hay = row.getAttribute('data-search') || row.textContent.toLowerCase();
          row.style.display = hay.includes(q) ? '' : 'none';
        });
        updateSelectionState();
      });
    }

    if (passwordModeSel && customPasswordWrap) {
      passwordModeSel.addEventListener('change', () => {
        customPasswordWrap.style.display = passwordModeSel.value === 'custom' ? 'inline-flex' : 'none';
      });
    }

    updateSelectionState();

    submitBtn.addEventListener('click', async () => {
      const checkedCbs = Array.from((tbody || document).querySelectorAll('.bulk-create-student-cb:checked'));
      if (!checkedCbs.length) {
        showToast('Please select at least one student without an account.', 'warning');
        return;
      }

      const passwordMode = passwordModeSel?.value === 'custom' ? 'custom' : 'auto';
      const defaultPassword = (customPasswordInput?.value || '').trim();
      if (passwordMode === 'custom') {
        const pwErr = validateComplexPassword(defaultPassword);
        if (pwErr) {
          showToast('Custom default password: ' + pwErr, 'error');
          customPasswordInput?.focus();
          return;
        }
      }

      const selectedStudents = [];
      for (const cb of checkedCbs) {
        const row = cb.closest('tr');
        const idx = cb.getAttribute('data-row-index');
        const usernameVal = (row?.querySelector('.bulk-create-username')?.value ?? unlinked[idx]?.username ?? '').trim();
        const emailInput = row?.querySelector('.bulk-create-email');
        const emailVal = normalizeGmailAddress(emailInput?.value ?? unlinked[idx]?.email ?? '');
        if (emailInput && emailInput.value !== emailVal) {
          emailInput.value = emailVal;
          updateRowEmailStatus(emailInput, emailVal, row);
        }

        if (emailVal !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          showToast(`Invalid email address "${emailVal}" for ${cb.getAttribute('data-student-name')}.`, 'error');
          emailInput?.focus();
          return;
        }

        selectedStudents.push({
          profileId: cb.getAttribute('data-profile-id') || '',
          fullName: cb.getAttribute('data-student-name') || '',
          lrn: cb.getAttribute('data-lrn') || '',
          username: usernameVal,
          email: emailVal,
          track: cb.getAttribute('data-track') || 'TVL-ICT',
          section: cb.getAttribute('data-section') || 'A',
          companyAssignment: cb.getAttribute('data-company') || '',
          contactNumber: cb.getAttribute('data-contact') || '',
        });
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Creating ${selectedStudents.length} Account(s)...`;

      try {
        const response = await fetch(getApiEndpoint('api/users.php'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bulk_create_students',
            students: selectedStudents,
            student_ids: selectedStudents.map(s => Number(s.profileId)).filter(n => Number.isFinite(n) && n > 0),
            passwordMode,
            defaultPassword: passwordMode === 'custom' ? defaultPassword : '',
            teacherId,
            teacherUsername: teacherUser,
            teacherName,
            actorUsername: teacherUser,
            actorRole: teacherRole,
            actorId: teacherId,
          })
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok || !json || !json.success) {
          throw new Error(json?.error || `Failed to create student accounts (HTTP ${response.status}).`);
        }

        const payload = json.data || {};
        const createdAccounts = Array.isArray(payload.createdAccounts) ? payload.createdAccounts : [];

        for (const acc of createdAccounts) {
          const fName = acc.fullName || '';
          if (fName) {
            if (!studentProfiles[fName]) {
              studentProfiles[fName] = { profile: {}, hours: 0, documents: [], portalAccount: null };
            }
            if (!studentProfiles[fName].profile) studentProfiles[fName].profile = {};
            studentProfiles[fName].portalAccount = { active: true, username: acc.username };
            studentProfiles[fName].profile.id = acc.studentId || studentProfiles[fName].profile.id;
            studentProfiles[fName].profile.userId = acc.userId;
            studentProfiles[fName].profile.email = acc.email;
            studentProfiles[fName].profile.hasAccount = true;
            if (acc.lrn) studentProfiles[fName].profile.lrn = acc.lrn;
          }
        }

        try {
          const rawUsers = localStorage.getItem('capstone_users');
          const usersArr = rawUsers ? JSON.parse(rawUsers) : [];
          if (Array.isArray(usersArr)) {
            const existingIds = new Set(usersArr.map(u => String(u.id ?? '')));
            const existingUsernames = new Set(usersArr.map(u => String(u.username || '').toLowerCase()));
            for (const acc of createdAccounts) {
              const uid = String(acc.userId ?? '');
              const uname = String(acc.username || '').toLowerCase();
              if (!existingIds.has(uid) && !existingUsernames.has(uname)) {
                usersArr.push({
                  id: acc.userId,
                  fullName: acc.fullName,
                  full_name: acc.fullName,
                  username: acc.username,
                  email: acc.email,
                  role: 'student',
                  status: 'active',
                  lrn: acc.lrn || '',
                  teacherId,
                  teacherUsername: teacherUser,
                  teacherName,
                });
              }
            }
            localStorage.setItem('capstone_users', JSON.stringify(usersArr));
          }
        } catch (e) {}

        try {
          localStorage.setItem(`capstone_teacher_synced_students_${teacherUser}`, JSON.stringify(studentProfiles));
        } catch (e) {}

        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
        if (typeof syncTeacherDataFromDatabase === 'function') {
          await syncTeacherDataFromDatabase(currentTeacher, true).catch(() => {});
        }
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }

        showToast(payload.message || `Created ${createdAccounts.length} student account(s).`, 'success');
        renderBulkCreateResultModal(payload);
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-user-plus"></i> Create Accounts (<span id="btnBulkCreateCount">${selectedStudents.length}</span>)`;
        showToast(err.message || 'Failed to create student accounts.', 'error');
      }
    });
    return true;
  };

  if (!bindModalEvents()) {
    setTimeout(bindModalEvents, 50);
  }
}
