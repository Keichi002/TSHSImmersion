import { openModal, closeModal, sanitizeHTML, showToast, confirmAction, generateComplexPassword, validateComplexPassword, openAppConfirm } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20261209_v45';
import { purgeLocalStudentCaches } from '../../../utils/studentBulkCleanup.js?v=20261209_v45';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../../storage/offlineDB.js?v=20260921_v2';
import {
  getTeacherFiles,
  isDummyStudent,
  formatCoordinateLocation,
  formatAttendanceDate,
  formatAttendanceTime,
  getDocumentTypes,
  saveDocumentType,
  getStudentEvaluations,
  saveStudentEvaluation,
  getTransferRequests,
  saveTransferRequest,
  getAttendanceRecords,
  saveAttendanceRecord,
  getTeacherJournals,
  saveTeacherJournal,
  getTeacherAccomplishments,
  saveTeacherAccomplishment,
  getTeacherNotificationPreferences,
  getTeacherReadNotificationIds,
  setTeacherNotificationReadState,
  getTeacherLiveNotifications,
  syncTeacherDataFromDatabase,
  getTeacherAdvisoryStudentNames,
  isMonitorRoleUser,
  bumpTeacherSyncSeq
} from '../teacherData.js?v=20261209_v48';
import {
  BRIDGE_EVENTS,
  emitBridgeEvent,
  validateAction,
  notifyStudentDeployed,
  isAnnouncementDuplicate
} from '../../../storage/connectivityBridge.js?v=20261209_v29';
import {
  collectCheckedStudents,
  openTeacherBulkDeleteStudentsModal,
} from './teacherStudentBulkDelete.js?v=20261209_v48';


import { showBulkCreateStudentAccountsModal, cacheImportedRosterStudents } from './teacherStudentBulkCreate.js?v=20261209_v48';
import {
  showBulkDeployStudentsModal,
  normalizeCompanyMatchKey,
  parseCompanyAssignmentsList,
  syncMonitorSelectForCompany
} from './teacherStudentBulkDeploy.js?v=20261209_v48';

export function initTeacherStudentActions() {
if (typeof window !== 'undefined') {
  window.showBulkCreateStudentAccountsModal = showBulkCreateStudentAccountsModal;
  window.showBulkDeployStudentsModal = showBulkDeployStudentsModal;
}
window.filterTeacherStudents = function() {
  const query = (document.getElementById('teacherStudentSearch')?.value || '').toLowerCase().trim();
  const clearBtn = document.getElementById('teacherStudentSearchClear');
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const rows = document.querySelectorAll('#teacherStudentTableBody tr');
  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(query) ? '' : 'none';
  });
};

function parseStudentNameParts(fullName = '') {
  const raw = String(fullName || '').trim();
  if (!raw) {
    return { firstName: '', middleName: '', lastName: '', suffix: '' };
  }
  const suffixList = ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv', 'v', 'vi'];

  if (raw.includes(',')) {
    const commaIdx = raw.indexOf(',');
    const lastName = raw.slice(0, commaIdx).trim();
    const restParts = raw.slice(commaIdx + 1).trim().split(/\s+/).filter(Boolean);
    let suffix = '';
    if (restParts.length > 1) {
      const lastPart = restParts[restParts.length - 1];
      const cleanLast = lastPart.toLowerCase().replace(/\.$/, '');
      if (suffixList.includes(cleanLast) || suffixList.includes(lastPart.toLowerCase())) {
        suffix = restParts.pop();
      }
    }
    if (restParts.length === 0) return { firstName: '', middleName: '', lastName, suffix };
    if (restParts.length === 1) return { firstName: restParts[0], middleName: '', lastName, suffix };
    return {
      firstName: restParts.slice(0, -1).join(' '),
      middleName: restParts[restParts.length - 1],
      lastName,
      suffix
    };
  }

  const parts = raw.split(/\s+/);
  let suffix = '';
  if (parts.length > 1) {
    const lastPart = parts[parts.length - 1];
    const cleanLast = lastPart.toLowerCase().replace(/\.$/, '');
    if (suffixList.includes(cleanLast) || suffixList.includes(lastPart.toLowerCase())) {
      suffix = parts.pop();
    }
  }
  if (parts.length === 1) return { firstName: parts[0], middleName: '', lastName: '', suffix };
  if (parts.length === 2) return { firstName: parts[0], middleName: '', lastName: parts[1], suffix };
  if (parts.length === 3) return { firstName: parts[0], middleName: parts[1], lastName: parts[2], suffix };
  return {
    firstName: parts.slice(0, -2).join(' '),
    middleName: parts[parts.length - 2],
    lastName: parts[parts.length - 1],
    suffix
  };
}

window.showTeacherCreateStudent = function() {
  let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser;
  if (!activeTeacher || !activeTeacher.username) {
    try {
      activeTeacher = JSON.parse(sessionStorage.getItem('user') || '{}');
    } catch (e) {
      activeTeacher = {};
    }
  }
  const teacherUser = activeTeacher.username || '';
  const teacherId = Number(activeTeacher.id || activeTeacher.userId || activeTeacher.dbId || 0);
  const teacherName = activeTeacher.displayName || activeTeacher.fullName || activeTeacher.full_name || activeTeacher.name || '';
  const teacherSection = activeTeacher.sectionAssignment || activeTeacher.section || activeTeacher.advisorySection || 'A';
  const teacherStrand = activeTeacher.track || activeTeacher.strand || 'TVL-ICT';

  const modalHtml = `
    <form id="teacherAddStudentForm" class="teacher-form teacher-add-student-modal" novalidate autocomplete="off">
      <div class="tas-info-banner">
        <div class="tas-info-icon" aria-hidden="true">
          <i class="fa-solid fa-circle-info"></i>
        </div>
        <div class="tas-info-copy">
          <strong>Advisory Roster Quick-Fill</strong>
          <span>Type a learner's name below to match your uploaded advisory roster and auto-fill their full name, LRN, Gender, and Email.</span>
        </div>
      </div>

      <!-- Section 1: Separated Learner Name Fields with Autocomplete -->
      <div class="tas-section-card">
        <div class="tas-section-head">
          <span class="tas-section-title"><i class="fa-solid fa-id-card-clip" aria-hidden="true"></i> Learner Name</span>
          <span class="tas-section-badge">Roster Search</span>
        </div>
        <div class="tas-autocomplete-wrap">
          <div class="tas-grid-2">
            <div class="tas-field">
              <label for="tAddFirstName" class="tas-label">First Name <span class="tas-required">*</span></label>
              <div class="tas-input-spinner-wrap">
                <input type="text" id="tAddFirstName" name="firstName" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Juan" autocomplete="off" required />
                <i id="tAddNameSpinner" class="fa-solid fa-spinner fa-spin tas-spinner-icon" aria-hidden="true"></i>
              </div>
            </div>
            <div class="tas-field">
              <label for="tAddMiddleName" class="tas-label">Middle Name <span class="tas-optional-tag">Optional</span></label>
              <input type="text" id="tAddMiddleName" name="middleName" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Santos" autocomplete="off" />
            </div>
            <div class="tas-field">
              <label for="tAddLastName" class="tas-label">Last Name <span class="tas-required">*</span></label>
              <input type="text" id="tAddLastName" name="lastName" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters and spaces only (no numbers allowed)" placeholder="e.g. Dela Cruz" autocomplete="off" required />
            </div>
            <div class="tas-field">
              <label for="tAddSuffix" class="tas-label">Suffix <span class="tas-optional-tag">Optional</span></label>
              <input type="text" id="tAddSuffix" name="suffix" list="tAddSuffixOptions" class="form-input" pattern="[A-Za-z0-9\\.\\s]*" placeholder="e.g. Jr., III" autocomplete="off" />
              <datalist id="tAddSuffixOptions">
                <option value="Jr."></option>
                <option value="Sr."></option>
                <option value="II"></option>
                <option value="III"></option>
                <option value="IV"></option>
              </datalist>
            </div>
          </div>
          <!-- Scrollable Autocomplete Dropdown List -->
          <div id="tAddNameDropdown" class="tas-dropdown"></div>
        </div>
      </div>

      <!-- Section 2: Academic Identification & Contact -->
      <div class="tas-section-card">
        <div class="tas-section-head">
          <span class="tas-section-title"><i class="fa-solid fa-address-card" aria-hidden="true"></i> Identification &amp; Contact</span>
        </div>
        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="tAddLrn" class="tas-label">LRN (Learner Ref No.) <span class="tas-required">*</span></label>
            <input type="text" id="tAddLrn" class="form-input" data-type="lrn" inputmode="numeric" maxlength="12" pattern="[0-9]{12}" title="12-digit LRN (numbers only)" placeholder="12-digit LRN (e.g. 123456789012)" required />
          </div>
          <div class="tas-field">
            <label for="tAddGender" class="tas-label">Gender <span class="tas-required">*</span></label>
            <select id="tAddGender" name="gender" class="form-input" required>
              <option value="">Select gender...</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Prefer not to say">Prefer not to say</option>
            </select>
          </div>
        </div>

        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="tAddEmail" class="tas-label">Contact Email <span class="tas-optional-tag">Optional</span></label>
            <input type="email" id="tAddEmail" class="form-input" placeholder="student@gmail.com" />
          </div>
          <div class="tas-field">
            <label for="tAddContactNumber" class="tas-label">Contact Number <span class="tas-optional-tag">Optional</span></label>
            <input type="text" id="tAddContactNumber" class="form-input" placeholder="e.g. 09535146948" maxlength="20" />
          </div>
        </div>

        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="tAddBirthDate" class="tas-label">Birth Date <span class="tas-optional-tag">Optional</span></label>
            <input type="date" id="tAddBirthDate" class="form-input" />
          </div>
          <div class="tas-field">
            <label for="tAddAge" class="tas-label">Age <span class="tas-optional-tag">Optional</span></label>
            <input type="number" id="tAddAge" class="form-input" min="10" max="99" placeholder="e.g. 18" />
          </div>
        </div>

        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="tAddPlaceOfBirth" class="tas-label">Place of Birth <span class="tas-optional-tag">Optional</span></label>
            <input type="text" id="tAddPlaceOfBirth" class="form-input" placeholder="City / Municipality / Province" />
          </div>
          <div class="tas-field">
            <label for="tAddCivilStatus" class="tas-label">Civil Status <span class="tas-optional-tag">Optional</span></label>
            <select id="tAddCivilStatus" class="form-input">
              <option value="">Select civil status...</option>
              <option value="Single">Single</option>
              <option value="Married">Married</option>
              <option value="Widowed">Widowed</option>
              <option value="Separated">Separated</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Section 3: Locked Advisory Class Assignment -->
      <div class="tas-locked-card">
        <div class="tas-section-head">
          <span class="tas-section-title"><i class="fa-solid fa-chalkboard-user" aria-hidden="true"></i> Advisory Assignment</span>
          <span class="tas-locked-pill"><i class="fa-solid fa-lock" aria-hidden="true"></i> Advisory Locked</span>
        </div>
        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="tAddTrack" class="tas-label">Track &amp; Strand</label>
            <input type="text" id="tAddTrack" class="form-input" value="${sanitizeHTML(teacherStrand)}" readonly tabindex="-1" title="Assigned track/strand of your advisory class (locked)" />
          </div>
          <div class="tas-field">
            <label for="tAddSection" class="tas-label">Section</label>
            <input type="text" id="tAddSection" class="form-input" value="${sanitizeHTML(teacherSection)}" readonly tabindex="-1" title="Assigned section of your advisory class (locked)" />
          </div>
        </div>
      </div>

      <div class="tas-footer">
        <button type="button" class="btn btn-secondary tas-btn-cancel" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary tas-btn-submit" id="tAddSubmitBtn"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Add to Roster</button>
      </div>
    </form>
  `;

  let isSubmitting = false;
  window.__teacherSubmitAddStudentForm = async function(e) {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
    const form = document.getElementById('teacherAddStudentForm');
    if (isSubmitting || window.__teacherAddStudentSubmitting || (form && form.dataset.submitting === '1')) {
      return false;
    }
    isSubmitting = true;
    window.__teacherAddStudentSubmitting = true;
    if (form) form.dataset.submitting = '1';

    const firstNameInput = document.getElementById('tAddFirstName');
    const middleNameInput = document.getElementById('tAddMiddleName');
    const lastNameInput = document.getElementById('tAddLastName');
    const suffixInput = document.getElementById('tAddSuffix');
    const lrnInput = document.getElementById('tAddLrn');
    const genderInput = document.getElementById('tAddGender');
    const emailInput = document.getElementById('tAddEmail');
    const contactNumberInput = document.getElementById('tAddContactNumber');
    const birthDateInput = document.getElementById('tAddBirthDate');
    const ageInput = document.getElementById('tAddAge');
    const placeOfBirthInput = document.getElementById('tAddPlaceOfBirth');
    const civilStatusInput = document.getElementById('tAddCivilStatus');

    const firstName = (firstNameInput?.value || '').trim();
    const middleName = (middleNameInput?.value || '').trim();
    const lastName = (lastNameInput?.value || '').trim();
    const rawSuffix = (suffixInput?.value || '').trim();
    const suffix = rawSuffix === 'None' ? '' : rawSuffix;
    const fullName = [firstName, middleName, lastName, suffix].filter(Boolean).join(' ');

    const lrn = (lrnInput?.value || '').trim();
    const gender = (genderInput?.value || '').trim();
    const track = teacherStrand;
    const section = teacherSection;
    const company = 'Not assigned';
    const email = (emailInput?.value || '').trim();
    const contactNumber = (contactNumberInput?.value || '').trim();
    const birthDate = (birthDateInput?.value || '').trim();
    const age = (ageInput?.value || '').trim();
    const placeOfBirth = (placeOfBirthInput?.value || '').trim();
    const civilStatus = (civilStatusInput?.value || '').trim();

    if (!firstName || !lastName || !lrn || !gender) {
      showToast('Please complete required fields (First Name, Last Name, LRN, Gender).', 'warning');
      isSubmitting = false;
      window.__teacherAddStudentSubmitting = false;
      if (form) form.dataset.submitting = '0';
      return false;
    }

    if (/[0-9]/.test(firstName) || /[0-9]/.test(middleName) || /[0-9]/.test(lastName)) {
      showToast('First, middle, and last names cannot contain numbers. Letters only.', 'warning');
      isSubmitting = false;
      window.__teacherAddStudentSubmitting = false;
      if (form) form.dataset.submitting = '0';
      return false;
    }

    if (!/^[0-9]{12}$/.test(lrn)) {
      showToast('LRN must be a 12-digit number (digits only).', 'warning');
      isSubmitting = false;
      window.__teacherAddStudentSubmitting = false;
      if (form) form.dataset.submitting = '0';
      return false;
    }

    const submitBtn = document.getElementById('tAddSubmitBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Adding...';
    }

    const syncId = 'sub_' + lrn + '_' + Date.now();
    let json = null;
    try {
      if (!isOnline()) {
        const localId = 'stud_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
        await saveToQueue(STORES.STUDENT_QUEUE, {
          localId,
          syncId,
          firstName,
          middleName,
          lastName,
          suffix,
          fullName,
          lrn,
          gender,
          track,
          section,
          companyAssignment: company,
          email,
          contactNumber,
          dob: birthDate,
          birthDate,
          age,
          placeOfBirth,
          civilStatus,
          teacherId,
          teacherUsername: teacherUser,
          teacherName,
          actorUsername: teacherUser,
          actorRole: activeTeacher.role || 'teacher',
          actorId: teacherId
        });
        showToast(`You are offline. Student "${fullName}" saved locally and queued for automatic sync.`, 'info');
      } else {
        const resp = await fetch(getApiEndpoint('api/students.php'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncId,
            sync_id: syncId,
            firstName,
            middleName,
            lastName,
            suffix,
            fullName,
            lrn,
            gender,
            track,
            section,
            companyAssignment: company,
            email,
            contactNumber,
            dob: birthDate,
            birthDate,
            age,
            placeOfBirth,
            civilStatus,
            teacherId,
            teacherUsername: teacherUser,
            teacherName,
            actorUsername: teacherUser,
            actorRole: activeTeacher.role || 'teacher',
            actorId: teacherId
          })
        });
        json = await resp.json().catch(() => null);
        if (!resp.ok || (json && json.success === false)) {
          const errorMsg = json?.error || `Server responded with status ${resp.status}`;
          throw new Error(errorMsg);
        }

        await fetch(getApiEndpoint('api/roster-search.php'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lrn, teacher_id: teacherId, actorUsername: teacherUser, actorRole: activeTeacher.role || 'teacher', actorId: teacherId })
        }).catch(() => {});
        showToast(`Student "${fullName}" added to advisory roster!`, 'success');
      }

      try { bumpTeacherSyncSeq(); } catch (e) {}
      const teacherUserLower = String(teacherUser || '').trim().toLowerCase();
      studentProfiles[fullName] = {
        profile: {
          id: json?.data?.id || null,
          firstName,
          middleName,
          lastName,
          suffix,
          fullName,
          lrn,
          gender,
          track,
          section,
          schoolYear: '2026-2027',
          company,
          contact: email,
          email,
          teacherId,
          teacherUsername: teacherUser,
          teacherName,
          _syncedForTeacher: teacherUserLower,
          _syncedForTeacherId: teacherId
        },
        hours: 0,
        documents: [],
        portalAccount: null
      };

      if (teacherUserLower) {
        try {
          localStorage.setItem(`capstone_teacher_synced_students_${teacherUserLower}`, JSON.stringify(studentProfiles));
        } catch (e) {}
      }

      closeModal();
      window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
      try {
        await syncTeacherDataFromDatabase(activeTeacher, true);
        if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
      } catch (e) {}
    } catch (err) {
      showToast(err.message || 'Failed to add student to roster.', 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-user-plus"></i> Add to Roster';
      }
    } finally {
      isSubmitting = false;
      window.__teacherAddStudentSubmitting = false;
      if (form) form.dataset.submitting = '0';
    }
    return false;
  };

  const initListeners = () => {
    const form = document.getElementById('teacherAddStudentForm');
    const firstNameInput = document.getElementById('tAddFirstName');
    const middleNameInput = document.getElementById('tAddMiddleName');
    const lastNameInput = document.getElementById('tAddLastName');
    const suffixInput = document.getElementById('tAddSuffix');
    const lrnInput = document.getElementById('tAddLrn');
    const genderInput = document.getElementById('tAddGender');
    const emailInput = document.getElementById('tAddEmail');
    const dropdown = document.getElementById('tAddNameDropdown');
    const spinner = document.getElementById('tAddNameSpinner');

    let debounceTimer = null;
    const searchInputs = [firstNameInput, lastNameInput, middleNameInput].filter(Boolean);

    if (searchInputs.length > 0 && dropdown) {
      const handleAutocompleteInput = (activeInput) => {
        const query = activeInput.value.trim();

        if (debounceTimer) clearTimeout(debounceTimer);

        if (query.length < 1) {
          dropdown.style.display = 'none';
          dropdown.innerHTML = '';
          return;
        }

        if (spinner) spinner.style.display = 'block';

        debounceTimer = setTimeout(async () => {
          try {
            const url = `api/roster-search.php?q=${encodeURIComponent(query)}&teacher_id=${encodeURIComponent(teacherId)}&teacher_username=${encodeURIComponent(teacherUser)}`;
            const resp = await fetch(url);
            const json = await resp.json();
            if (spinner) spinner.style.display = 'none';

            const matches = (json && json.success && Array.isArray(json.data)) ? json.data : [];

            if (matches.length > 0) {
              dropdown.innerHTML = matches.map(item => `
                <div class="roster-autocomplete-row">
                  <div>
                    <strong class="roster-autocomplete-name">${sanitizeHTML(item.fullName)}</strong>
                    <div class="roster-autocomplete-meta">
                      <span class="roster-autocomplete-lrn"><i class="fa-solid fa-id-card"></i> ${sanitizeHTML(item.lrn)}</span>
                      ${item.email ? `<span><i class="fa-solid fa-envelope"></i> ${sanitizeHTML(item.email)}</span>` : ''}
                    </div>
                  </div>
                  <span class="roster-autocomplete-select">Select</span>
                </div>
              `).join('');

              dropdown.style.display = 'block';

              dropdown.querySelectorAll('.roster-autocomplete-row').forEach((el, idx) => {
                el.addEventListener('click', () => {
                  const selected = matches[idx];
                  if (selected) {
                    const parts = parseStudentNameParts(selected.fullName);
                    if (firstNameInput) firstNameInput.value = selected.firstName || parts.firstName;
                    if (middleNameInput) middleNameInput.value = selected.middleName || parts.middleName;
                    if (lastNameInput) lastNameInput.value = selected.lastName || parts.lastName;
                    if (suffixInput) suffixInput.value = selected.suffix || parts.suffix;
                    if (lrnInput) lrnInput.value = selected.lrn;
                    if (genderInput && selected.gender) genderInput.value = selected.gender;
                    if (emailInput) emailInput.value = selected.email || `${selected.fullName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@gmail.com`;
                    const cNumEl = document.getElementById('tAddContactNumber');
                    const dobEl = document.getElementById('tAddBirthDate');
                    const ageEl = document.getElementById('tAddAge');
                    const pobEl = document.getElementById('tAddPlaceOfBirth');
                    const civEl = document.getElementById('tAddCivilStatus');
                    if (cNumEl) cNumEl.value = selected.contactNumber || '';
                    if (dobEl) dobEl.value = selected.birthDate || selected.dob || '';
                    if (ageEl) ageEl.value = selected.age !== undefined && selected.age !== null && selected.age !== '' ? String(selected.age) : '';
                    if (pobEl) pobEl.value = selected.placeOfBirth || '';
                    if (civEl && selected.civilStatus) civEl.value = selected.civilStatus;
                  }
                  dropdown.style.display = 'none';
                  dropdown.innerHTML = '';
                });
              });
            } else {
              dropdown.innerHTML = `
                <div class="tas-dropdown-empty">
                  <i class="fa-solid fa-circle-exclamation" style="color:#f59e0b; font-size:14px;"></i>
                  <span>No match found in your uploaded roster.</span>
                </div>
              `;
              dropdown.style.display = 'block';
            }
          } catch (err) {
            if (spinner) spinner.style.display = 'none';
            dropdown.style.display = 'none';
          }
        }, 200);
      };

      searchInputs.forEach(inp => {
        inp.addEventListener('input', () => handleAutocompleteInput(inp));
      });

      document.addEventListener('click', (e) => {
        const clickedInsideInput = searchInputs.some(inp => inp.contains(e.target));
        if (!clickedInsideInput && !dropdown.contains(e.target)) {
          dropdown.style.display = 'none';
        }
      });
    }

    if (form && !form.dataset.bound) {
      form.dataset.bound = '1';
      form.addEventListener('submit', (e) => {
        if (e) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        window.__teacherSubmitAddStudentForm(e);
        return false;
      });
    }

    const submitBtn = document.getElementById('tAddSubmitBtn');
    if (submitBtn && !submitBtn.dataset.bound) {
      submitBtn.dataset.bound = '1';
      submitBtn.addEventListener('click', (e) => {
        if (isSubmitting || window.__teacherAddStudentSubmitting) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return false;
        }
      });
    }
  };

  openModal('Add New Student to Advisory Roster', modalHtml, initListeners);
};

window.exportTeacherStudentList = function() {
  const headers = ['Submission Timestamp', 'First Name', 'Last Name', 'Learner Reference Number (LRN)', 'Contact Email', 'Birthdate', 'Age', 'Place of Birth', 'Sex', 'Civil Status', 'Contact Number'];
  const bannerRows = [['TAGOLOAN SENIOR HIGH SCHOOL', '', '', '', '', '', '', '', '', '', ''], ['WORK IMMERSION | STUDENT INFORMATION DATABASE', '', '', '', '', '', '', '', '', '', ''], ['Official student information collected through the Work Immersion Data Information Collection Form', '', '', '', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', '', '', '', '']];
  const sampleRows = [
    ['2026-12-08 10:10:29', 'Juan', 'Dela Cruz', '123456789001', 'juan.delacruz@gmail.com', '2005-03-15', '21', 'Tagoloan, Misamis Oriental', 'M', 'Single', '09171234567'],
    ['2026-12-08 10:11:05', 'Maria', 'Santos', '123456789002', 'maria.santos@gmail.com', '2006-07-22', '20', 'Cagayan de Oro City', 'F', 'Single', '09181234568']
  ];

  const csvContent = [...bannerRows, headers, ...sampleRows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_Work_Immersion_Student_Database_Template.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Downloaded Work Immersion Student Information Database template.', 'success');
};

window.showTeacherBulkImport = function() {
  openModal('Import Students from Excel Roster', `
    <div class="space-y-4" style="max-width:960px; padding:8px;">
      <div style="background:rgba(16,185,129,0.06); padding:12px 14px; border-radius:8px; border:1px solid rgba(16,185,129,0.2);">
        <p style="margin:0; font-size:12.5px; color:#065f46; line-height:1.4;">
          <i class="fa-solid fa-file-excel" style="color:#10b981; margin-right:4px;"></i>
          <strong>Option B - Bulk Excel Import:</strong> Upload your Work Immersion Google Form / Excel workbook (.xlsx) or CSV file (<code>Timestamp</code>, <code>First Name</code>, <code>Last Name</code>, <code>LRN</code>, <code>Contact Email</code>, <code>Birth Date</code>, <code>Age</code>, <code>Place Of Birth</code>, <code>SEX (Gender)</code>, <code>Civil Status</code>, <code>Contact Number</code>).
          Overview and Form Field Guide sheets are skipped automatically while all fields are validated and previewed before import.
        </p>
      </div>

      <div style="border:2px dashed #93c5fd; border-radius:12px; padding:26px 16px; text-align:center; background:#f8fafc; transition:all 0.2s ease; cursor:pointer; user-select:none;" id="bulkUploadDropZone">
        <i class="fa-solid fa-cloud-arrow-up" id="bulkUploadIcon" style="font-size:38px; color:#2563eb; margin-bottom:8px; display:inline-block; transition:transform 0.2s ease;"></i>
        <p style="margin:0 0 4px 0; font-weight:700; color:#1e293b; font-size:14px;" id="bulkUploadDropTitle">Drag & Drop your Excel or CSV file here</p>
        <p style="margin:0 0 14px 0; font-size:12px; color:#64748b;">Supports .xlsx, .xls, and .csv formatted roster files</p>
        
        <div style="display:flex; justify-content:center; align-items:center; margin:4px 0 8px 0;">
          <button type="button" id="btnChooseExcelFile" style="display:inline-flex; align-items:center; justify-content:center; gap:8px; border:1.5px solid #2563eb; background:#ffffff; color:#2563eb; font-weight:600; font-size:13px; padding:8px 22px; border-radius:8px; cursor:pointer; box-shadow:0 1px 3px rgba(37,99,235,0.08); transition:all 0.15s ease;">
            <i class="fa-solid fa-folder-open"></i> Choose File
          </button>
        </div>

        <input type="file" id="bulkRosterFile" accept=".xlsx, .csv, .xls" style="display:none;" />

        <div id="bulkRosterSelectedInfo" style="margin-top:10px; font-size:12.5px; color:#64748b; display:flex; align-items:center; justify-content:center;">
          <span id="bulkRosterFileName">No file chosen</span>
        </div>
      </div>

      <!-- Preview Table Container -->
      <div id="bulkImportPreviewContainer" style="display:none; margin-top:14px;">
        <div id="bulkImportSummaryBadge" style="padding:10px 14px; border-radius:8px; font-size:13px; margin-bottom:10px;"></div>
        <div style="max-height:260px; overflow:auto; border:1px solid #e2e8f0; border-radius:8px;">
          <table style="width:100%; min-width:920px; border-collapse:collapse; font-size:12px; text-align:left;">
            <thead style="background:#f1f5f9; position:sticky; top:0;">
              <tr>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">#</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">First Name</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Last Name</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">LRN</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Contact Email</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Birth Date</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Age</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Place Of Birth</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Sex</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Civil Status</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Contact Number</th>
                <th style="padding:8px 10px; border-bottom:1px solid #cbd5e1; white-space:nowrap;">Validation Status</th>
              </tr>
            </thead>
            <tbody id="bulkImportPreviewRows"></tbody>
          </table>
        </div>
      </div>

      <div id="bulkUploadResult" style="display:none; padding:12px; border-radius:8px; font-size:13px;"></div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:18px; padding-top:12px; border-top:1px solid #f1f5f9;">
        <button type="button" class="btn btn-secondary btn-small" onclick="window.viewTeacherUploadedExcelRoster()" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-file-excel" style="color:#10b981;"></i> View Uploaded Excel
        </button>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="button" class="btn btn-primary" id="btnProcessBulkImport" onclick="window.processBulkStudentImport()">
            <i class="fa-solid fa-magnifying-glass"></i> Preview & Validate Roster
          </button>
        </div>
      </div>
    </div>
  `);

  setTimeout(() => {
    window.__teacherUploadedSelectedFile = null;
    window.__teacherBulkPreviewMode = false;
    const dropZone = document.getElementById('bulkUploadDropZone');
    const fileInput = document.getElementById('bulkRosterFile');
    const chooseBtn = document.getElementById('btnChooseExcelFile');
    const selectedInfo = document.getElementById('bulkRosterSelectedInfo');
    const uploadIcon = document.getElementById('bulkUploadIcon');
    const dropTitle = document.getElementById('bulkUploadDropTitle');

    if (!dropZone || !fileInput) return;

    function handleFile(file) {
      if (!file) return;
      window.__teacherUploadedSelectedFile = file;
      window.__teacherBulkPreviewMode = false;
      const sizeKb = (file.size / 1024).toFixed(1);
      if (selectedInfo) {
        selectedInfo.innerHTML = `
          <div style="display:inline-flex; align-items:center; gap:8px; background:#ecfdf5; border:1px solid #a7f3d0; padding:5px 14px; border-radius:20px; color:#15803d; font-weight:600; font-size:12px; max-width:90%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            <i class="fa-solid fa-file-excel" style="color:#16a34a; font-size:14px;"></i>
            <span>${sanitizeHTML(file.name)} (${sizeKb} KB)</span>
            <i class="fa-solid fa-circle-check" style="color:#16a34a;"></i>
          </div>
        `;
      }
      if (dropTitle) dropTitle.textContent = 'File selected — ready to preview';
      dropZone.style.borderColor = '#10b981';
      dropZone.style.background = '#f0fdf4';
      if (uploadIcon) {
        uploadIcon.className = 'fa-solid fa-circle-check';
        uploadIcon.style.color = '#10b981';
      }

      const btn = document.getElementById('btnProcessBulkImport');
      if (btn) {
        btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Preview & Validate Roster';
      }
    }

    if (chooseBtn) {
      chooseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
      });
    }

    dropZone.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFile(fileInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.style.borderColor = '#2563eb';
        dropZone.style.background = '#eff6ff';
      });
    });

    ['dragleave', 'dragend'].forEach(eventName => {
      dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.__teacherUploadedSelectedFile) {
          dropZone.style.borderColor = '#93c5fd';
          dropZone.style.background = '#f8fafc';
        }
      });
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length > 0) {
        const droppedFile = dt.files[0];
        const ext = droppedFile.name.split('.').pop().toLowerCase();
        if (!['xlsx', 'xls', 'csv'].includes(ext)) {
          showToast('Please drop a valid .xlsx, .xls, or .csv file.', 'warning');
          return;
        }
        try { fileInput.files = dt.files; } catch (err) {}
        handleFile(droppedFile);
      }
    });
  }, 100);
};

window.processBulkStudentImport = async function() {
  const input = document.getElementById('bulkRosterFile');
  const btn = document.getElementById('btnProcessBulkImport');
  const resultDiv = document.getElementById('bulkUploadResult');
  const previewContainer = document.getElementById('bulkImportPreviewContainer');
  const previewRowsTbody = document.getElementById('bulkImportPreviewRows');
  const summaryBadge = document.getElementById('bulkImportSummaryBadge');

  const file = (input && input.files && input.files[0]) || window.__teacherUploadedSelectedFile;
  if (!file) {
    showToast('Please select or drop an Excel (.xlsx) or CSV file to upload.', 'warning');
    return;
  }

  let sessionUser = {};
  try { sessionUser = JSON.parse(sessionStorage.getItem('user') || '{}') || {}; } catch (e) {}
  const activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || sessionUser || {};
  const teacherUser = String(activeTeacher.username || '').trim();
  const teacherId = Number(activeTeacher.id || activeTeacher.userId || activeTeacher.dbId || 0);
  const teacherName = String(activeTeacher.displayName || activeTeacher.fullName || activeTeacher.full_name || '').trim();
  const teacherRole = String(activeTeacher.role || 'teacher').toLowerCase();
  const actorQuery = `actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}&actorId=${encodeURIComponent(teacherId)}&_t=${Date.now()}`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('teacher_id', teacherId);
  formData.append('teacher_username', teacherUser);
  formData.append('teacher_name', teacherName);
  formData.append('actorUsername', teacherUser);
  formData.append('actorRole', teacherRole);
  formData.append('actorId', teacherId);

  if (!window.__teacherBulkPreviewMode) {
    formData.append('preview', '1');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Validating...';
    }

    try {
      const response = await fetch(getApiEndpoint(`api/roster-import.php?preview=1&${actorQuery}`), {
        method: 'POST',
        credentials: 'include',
        body: formData
      });

      const json = await response.json();

      if (json && json.success && json.data) {
        const d = json.data;
        window.__teacherBulkPreviewMode = true;
        window.__teacherBulkPreviewRows = Array.isArray(d.rows) ? d.rows : [];

        if (previewContainer && previewRowsTbody && summaryBadge) {
          previewContainer.style.display = 'block';
          summaryBadge.style.background = '#eff6ff';
          summaryBadge.style.border = '1px solid #bfdbfe';
          summaryBadge.style.color = '#1e40af';
          summaryBadge.innerHTML = `
            <strong>Validation Results:</strong>
            <span style="color:#16a34a;margin-left:8px;"><i class="fa-solid fa-circle-check"></i> ${d.newCount || 0} New</span>
            <span style="color:#2563eb;margin-left:8px;"><i class="fa-solid fa-arrows-rotate"></i> ${d.updateCount || 0} Updates</span>
            <span style="color:#dc2626;margin-left:8px;"><i class="fa-solid fa-circle-exclamation"></i> ${d.invalidCount || 0} Skipped/Duplicate</span>
          `;

          const rows = d.rows || [];
          previewRowsTbody.innerHTML = rows.map((r) => {
            const badgeColor = r.status === 'new' ? '#16a34a' : r.status === 'update' ? '#2563eb' : '#dc2626';
            const badgeBg = r.status === 'new' ? '#dcfce7' : r.status === 'update' ? '#dbeafe' : '#fee2e2';
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:6px 10px;white-space:nowrap;">${r.row}</td>
                <td style="padding:6px 10px;font-weight:600;white-space:nowrap;">${sanitizeHTML(r.firstName || r.name || '—')}</td>
                <td style="padding:6px 10px;font-weight:600;white-space:nowrap;">${sanitizeHTML(r.lastName || '—')}</td>
                <td style="padding:6px 10px;font-family:monospace;white-space:nowrap;">${sanitizeHTML(r.lrn || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.email || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.birthDate || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.age !== undefined && r.age !== null && r.age !== '' ? String(r.age) : '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.placeOfBirth || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.gender || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">${sanitizeHTML(r.civilStatus || '—')}</td>
                <td style="padding:6px 10px;font-family:monospace;white-space:nowrap;">${sanitizeHTML(r.contact || '—')}</td>
                <td style="padding:6px 10px;white-space:nowrap;">
                  <span style="background:${badgeBg};color:${badgeColor};padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;">
                    ${sanitizeHTML(r.reason || r.status)}
                  </span>
                </td>
              </tr>
            `;
          }).join('');
        }

        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fa-solid fa-users-viewfinder"></i> Import All Students Instantly';
          btn.className = 'btn btn-primary';
          btn.style.background = '#16a34a';
          btn.style.borderColor = '#16a34a';
        }
        showToast(`Roster validated: ${d.newCount || 0} new, ${d.updateCount || 0} to update. Click "Import All" to proceed.`, 'info');
        return;
      } else {
        throw new Error(json?.error || 'Validation failed.');
      }
    } catch (valErr) {
      
      if (!isOnline()) {
        try {
          const queueId = 'import_' + Date.now();
          await saveToQueue(STORES.STUDENT_QUEUE, {
            localId: queueId,
            fileName: file.name,
            teacherId,
            teacherUsername: teacherUser,
            status: 'pending_import',
            createdAt: new Date().toISOString()
          });
          showToast('You are offline. Roster file queued for automatic import when online.', 'info');
          closeModal();
          return;
        } catch (qErr) {}
      }
      showToast(valErr.message || 'Validation error.', 'danger');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Retry Validation';
      }
      return;
    }
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Importing all students...';
  }

  try {
    const response = await fetch(getApiEndpoint(`api/roster-import.php?${actorQuery}`), {
      method: 'POST',
      credentials: 'include',
      body: formData
    });

    const json = await response.json();

    if (json && json.success) {
      const d = json.data || {};
      const importedList = Array.isArray(d.importedRows) ? d.importedRows : [];
      if (importedList.length > 0) {
        cacheImportedRosterStudents(importedList, teacherUser, { username: teacherUser, id: teacherId, displayName: teacherName });
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }
      window.__teacherBulkPreviewRows = [];
      window.__teacherBulkPreviewMode = false;
      const firstSkipReason = Array.isArray(d.skippedRows) && d.skippedRows[0]?.reason ? ` (${d.skippedRows[0].reason})` : '';
      const summaryMsg = `Successfully imported: ${d.added || 0} added, ${d.updated || 0} updated, ${d.skipped || 0} skipped.${firstSkipReason}`;
      showToast(summaryMsg, (d.added > 0 || d.updated > 0) ? 'success' : 'warning');

      if (resultDiv) {
        resultDiv.style.display = 'block';
        resultDiv.style.background = (d.added > 0 || d.updated > 0) ? '#f0fdf4' : '#fffbeb';
        resultDiv.style.border = (d.added > 0 || d.updated > 0) ? '1px solid #bbf7d0' : '1px solid #fde68a';
        resultDiv.style.color = (d.added > 0 || d.updated > 0) ? '#166534' : '#92400e';
        resultDiv.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Import Complete:</strong> ${sanitizeHTML(summaryMsg)}`;
      }

      setTimeout(async () => {
        closeModal();
        try {
          await syncTeacherDataFromDatabase(activeTeacher, true);
        } catch (e) {}
        window.dispatchEvent(new CustomEvent('teacher-data-updated'));
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }, 1400);
    } else {
      const errMsg = json?.error || 'Failed to import roster file.';
      showToast(errMsg, 'danger');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-upload"></i> Try Again';
      }
    }
  } catch (err) {
    const errorDetail = err?.message || 'Network error during roster import.';
    showToast(errorDetail, 'danger');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-upload"></i> Try Again';
    }
  }
};

window.showTeacherOfflineQueueModal = async function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  const [studentQueue, attQueue] = await Promise.all([
    getQueue(STORES.STUDENT_QUEUE).catch(() => []),
    getQueue(STORES.ATTENDANCE_QUEUE).catch(() => [])
  ]);

  const teacherStudents = (studentQueue || []).filter(s => !s.teacherUsername || s.teacherUsername === teacherUser);
  const teacherAtt = (attQueue || []).filter(a => !a.teacherUsername || a.teacherUsername === teacherUser);
  const total = teacherStudents.length + teacherAtt.length;

  let listHtml = '';
  if (total === 0) {
    listHtml = `
      <div style="text-align:center;padding:24px;">
        <i class="fa-solid fa-circle-check" style="font-size:32px;color:#16a34a;margin-bottom:8px;display:block;"></i>
        <p style="color:#64748b;font-size:13px;margin:0;">No offline advisory records or imports are currently pending synchronization.</p>
      </div>
    `;
  } else {
    listHtml = `
      <div class="space-y-3" style="max-height:360px;overflow-y:auto;padding:4px;">
        ${teacherStudents.length ? `
          <h5 style="margin:0 0 6px 0;font-size:12.5px;font-weight:700;color:#1e293b;"><i class="fa-solid fa-user-plus" style="color:#2563eb;margin-right:6px;"></i>Queued Student Roster Records (${teacherStudents.length})</h5>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;">
            ${teacherStudents.map(s => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;justify-content:space-between;align-items:center;">
                <div>
                  <strong style="font-size:13px;color:#0f172a;display:block;">${sanitizeHTML(s.fullName || s.fileName || 'New Student')}</strong>
                  <span style="font-size:11.5px;color:#64748b;">LRN: ${sanitizeHTML(s.lrn || '—')} &bull; Section: ${sanitizeHTML(s.section || 'A')}</span>
                </div>
                <span class="teacher-badge info" style="font-size:11px;">${sanitizeHTML(s.syncStatus || 'Pending')}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${teacherAtt.length ? `
          <h5 style="margin:0 0 6px 0;font-size:12.5px;font-weight:700;color:#1e293b;"><i class="fa-solid fa-camera" style="color:#10b981;margin-right:6px;"></i>Offline Attendance Sessions (${teacherAtt.length})</h5>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${teacherAtt.map(a => `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:10px;">
                  ${a.photoData ? `<img src="${a.photoData}" style="width:38px;height:38px;border-radius:6px;object-fit:cover;" />` : ''}
                  <div>
                    <strong style="font-size:13px;color:#0f172a;display:block;">${sanitizeHTML(a.studentName || 'Student')}</strong>
                    <span style="font-size:11.5px;color:#64748b;">${sanitizeHTML(a.date || '—')} (${sanitizeHTML(a.timeIn || '—')})</span>
                  </div>
                </div>
                <span class="teacher-badge success" style="font-size:11px;">${sanitizeHTML(a.syncStatus || 'Pending')}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  openModal('Offline Records & Sync Queue', `
    <div class="space-y-4" style="max-width:540px;padding:4px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12.5px;color:#1e40af;font-weight:600;"><i class="fa-solid fa-cloud-arrow-up" style="margin-right:6px;"></i>Storage: Persistent IndexedDB</span>
        <button type="button" class="btn btn-primary btn-small" onclick="window.triggerSync().then(() => { window.showTeacherOfflineQueueModal(); })">
          <i class="fa-solid fa-rotate"></i> Sync All Now
        </button>
      </div>

      ${listHtml}

      <div style="display:flex;justify-content:flex-end;margin-top:14px;border-top:1px solid #f1f5f9;padding-top:10px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.viewTeacherUploadedExcelRoster = async function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';
  const teacherId = currentTeacher.id || 2;

  openModal('Uploaded Advisory Roster (Excel)', `
    <div style="padding: 24px; text-align: center; max-width: 500px;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: #2563eb; margin-bottom: 12px; display: block;"></i>
      <p style="color: #64748b; font-size: 13.5px; margin: 0;">Loading uploaded Excel roster records...</p>
    </div>
  `);

  try {
    const url = `api/roster-search.php?all=1&teacher_id=${encodeURIComponent(teacherId)}&teacher_username=${encodeURIComponent(teacherUser)}`;
    const resp = await fetch(url);
    const json = await resp.json();

    const payload = (json && json.success) ? json.data : {};
    const records = Array.isArray(payload.records) ? payload.records : (Array.isArray(payload) ? payload : []);
    const fileMeta = payload.fileMeta || null;

    renderTeacherUploadedRosterModal(records, fileMeta);
  } catch (err) {
    openModal('Uploaded Advisory Roster (Excel)', `
      <div style="padding: 16px; text-align: center; max-width: 500px;">
        <p style="color: #ef4444; font-size: 13.5px; margin-bottom: 12px;">
          <i class="fa-solid fa-circle-exclamation"></i> Failed to retrieve uploaded roster records.
        </p>
        <button type="button" class="btn btn-secondary btn-small" onclick="window.showTeacherBulkImport()">
          <i class="fa-solid fa-arrow-left"></i> Back to Upload
        </button>
      </div>
    `);
  }
};

function renderTeacherUploadedRosterModal(records, fileMeta) {
  const total = records.length;
  const fileName = fileMeta?.fileName || (records.length > 0 ? 'Uploaded_Teacher_Roster.xlsx' : 'No File Uploaded');
  const fileUrl = fileMeta?.fileUrl ? getApiEndpoint(fileMeta.fileUrl) : '';
  const uploadDate = fileMeta?.uploadedAt ? new Date(fileMeta.uploadedAt).toLocaleString() : (records[0]?.createdAt ? new Date(records[0].createdAt).toLocaleString() : 'Recently active');

  const content = `
    <div style="padding: 4px 2px; max-width: 720px;" class="space-y-4">
      <!-- File Metadata Header Card -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="width: 42px; height: 42px; border-radius: 8px; background: #ecfdf5; border: 1px solid #a7f3d0; display: flex; align-items: center; justify-content: center; color: #10b981; font-size: 22px; flex-shrink: 0;">
            <i class="fa-solid fa-file-excel"></i>
          </div>
          <div>
            <strong style="font-size: 14px; color: #1e293b; display: block;">${sanitizeHTML(fileName)}</strong>
            <span style="font-size: 12px; color: #64748b;">Uploaded: ${sanitizeHTML(uploadDate)} &bull; <strong>${total}</strong> student record(s)</span>
          </div>
        </div>

        <div style="display: flex; gap: 8px; align-items: center;">
          ${fileUrl ? `
            <a href="${fileUrl}" download="${sanitizeHTML(fileName)}" class="btn btn-secondary btn-small" style="display: inline-flex; align-items: center; gap: 6px; text-decoration: none; font-size: 12.5px;">
              <i class="fa-solid fa-download" style="color: #2563eb;"></i> Download File
            </a>
          ` : ''}
          ${total > 0 ? `
            <button type="button" class="btn btn-danger btn-small" onclick="window.deleteEntireUploadedRoster()" style="display: inline-flex; align-items: center; gap: 6px; background: #dc2626; color: #ffffff; border-color: #dc2626; font-size: 12.5px;">
              <i class="fa-solid fa-trash-can"></i> Delete All Records
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Search bar when list is long -->
      ${total > 3 ? `
        <div style="position: relative;">
          <input type="text" id="uploadedRosterSearchInput" class="form-input" placeholder="Search uploaded students by name or LRN..." style="padding-left: 32px; font-size: 13px;" oninput="window.filterUploadedRosterRows()" />
          <i class="fa-solid fa-magnifying-glass" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 13px;"></i>
        </div>
      ` : ''}

      <!-- Table of Students in the Excel File -->
      ${total === 0 ? `
        <div style="text-align: center; padding: 32px 16px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px;">
          <i class="fa-solid fa-file-excel" style="font-size: 36px; color: #94a3b8; margin-bottom: 8px; display: block;"></i>
          <h4 style="margin: 0 0 4px 0; color: #1e293b; font-size: 14.5px;">No Uploaded Excel Roster Found</h4>
          <p style="margin: 0 0 14px 0; font-size: 12.5px; color: #64748b;">Upload a new Excel (.xlsx) or CSV file to populate student autocomplete.</p>
          <button type="button" class="btn btn-primary btn-small" onclick="window.showTeacherBulkImport()">
            <i class="fa-solid fa-upload"></i> Upload Excel Roster
          </button>
        </div>
      ` : `
        <div style="max-height: 290px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
          <table class="w-full text-sm" style="width: 100%; min-width: 920px; border-collapse: collapse; text-align: left;">
            <thead style="position: sticky; top: 0; background: #f1f5f9; z-index: 1;">
              <tr style="border-bottom: 1px solid #cbd5e1;">
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">#</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Learner Full Name / LRN</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Gmail / Email</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Birth Date</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Age</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Place of Birth</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Sex</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Civil Status</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Contact No.</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; white-space: nowrap;">Status</th>
                <th style="padding: 8px 12px; font-size: 12px; color: #475569; text-align: center; white-space: nowrap;">Action</th>
              </tr>
            </thead>
            <tbody id="uploadedRosterTableBody">
              ${records.map((r, idx) => `
                <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s ease;" class="uploaded-roster-row" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#ffffff'">
                  <td style="padding: 8px 12px; color: #94a3b8; font-size: 12px; white-space: nowrap;">${idx + 1}</td>
                  <td style="padding: 8px 12px; font-weight: 600; color: #1e293b; white-space: nowrap;">
                    <div>${sanitizeHTML(r.fullName)}</div>
                    <div style="font-size: 11px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #2563eb;">${sanitizeHTML(r.lrn || '—')}</span></div>
                  </td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.email || '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.birthDate || r.dob || '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.age !== undefined && r.age !== null && r.age !== '' ? String(r.age) : '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.placeOfBirth || '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.gender || '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; white-space: nowrap;">${sanitizeHTML(r.civilStatus || '—')}</td>
                  <td style="padding: 8px 12px; color: #475569; font-size: 12px; font-family: monospace; white-space: nowrap;">${sanitizeHTML(r.contactNumber || '—')}</td>
                  <td style="padding: 8px 12px; white-space: nowrap;">
                    <span class="teacher-badge ${r.isClaimed ? 'success' : 'warning'}" style="font-size: 11px; padding: 2px 8px;">
                      ${r.isClaimed ? 'Claimed' : 'Unclaimed'}
                    </span>
                  </td>
                  <td style="padding: 8px 12px; text-align: center; white-space: nowrap;">
                    <button type="button" class="btn btn-danger btn-small" onclick="window.deleteUploadedRosterItem(${r.id}, '${sanitizeHTML(r.fullName)}')" title="Delete this student from uploaded Excel" style="padding: 4px 8px; background: #fee2e2; color: #dc2626; border: 1px solid #fca5a5; border-radius: 5px;">
                      <i class="fa-solid fa-trash-can"></i>
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}

      <!-- Modal Footer -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f1f5f9; padding-top: 14px; margin-top: 14px;">
        <button type="button" class="btn btn-secondary btn-small" onclick="window.showTeacherBulkImport()">
          <i class="fa-solid fa-arrow-left"></i> Back to Upload
        </button>
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal('Uploaded Advisory Roster (Excel)', content);
}

window.filterUploadedRosterRows = function() {
  const query = (document.getElementById('uploadedRosterSearchInput')?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll('.uploaded-roster-row');
  rows.forEach(r => {
    const text = r.textContent.toLowerCase();
    r.style.display = text.includes(query) ? '' : 'none';
  });
};

window.deleteUploadedRosterItem = async function(id, name) {
  const confirmed = await openAppConfirm({
    title: 'Delete Roster Record',
    message: `Delete "${name}" from your uploaded Excel roster records?`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!confirmed) {
    return;
  }
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1' };
  try {
    const resp = await fetch(`api/roster-search.php?id=${encodeURIComponent(id)}&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}`, {
      method: 'DELETE'
    });
    const json = await resp.json();
    if (json && json.success) {
      showToast(`Removed "${name}" from uploaded Excel roster.`, 'success');
      window.viewTeacherUploadedExcelRoster();
    } else {
      showToast(json?.error || 'Failed to delete record.', 'error');
    }
  } catch (err) {
    showToast('Error deleting roster record.', 'error');
  }
};

window.deleteEntireUploadedRoster = async function() {
  const confirmed = await openAppConfirm({
    title: 'Clear Uploaded Roster',
    message: 'Are you sure you want to delete all uploaded Excel roster records and file for your account? This will clear all autocomplete entries from this upload.',
    confirmLabel: 'Delete All',
    danger: true
  });
  if (!confirmed) {
    return;
  }
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1' };
  try {
    const resp = await fetch(`api/roster-search.php?action=clear_all&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}&teacher_username=${encodeURIComponent(currentTeacher.username || 'teacher1')}`, {
      method: 'DELETE'
    });
    const json = await resp.json();
    if (json && json.success) {
      showToast(json.data?.message || 'Uploaded Excel roster records deleted successfully.', 'success');
      window.viewTeacherUploadedExcelRoster();
    } else {
      showToast(json?.error || 'Failed to delete uploaded roster.', 'error');
    }
  } catch (err) {
    showToast('Error clearing uploaded roster.', 'error');
  }
};

if (!window.openTeacherStudentDossier || !window.__openTeacherStudentDossierOfficial) {
  window.openTeacherStudentDossier = function(studentName) {
    if (typeof window.__openTeacherStudentDossierOfficial === 'function') {
      return window.__openTeacherStudentDossierOfficial(studentName);
    }
    const data = studentProfiles[studentName] || {};
    const profile = data.profile || {};
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const sNorm = norm(studentName);

    fetch(`api/files.php`).then(r => r.json()).then(json => {
      const files = (json.success && Array.isArray(json.data)) ? json.data : [];
      const studentFiles = files.filter(f => {
        const fName = norm(f.studentName || f.student_name);
        const fUser = norm(f.userId || f.user_id || f.username);
        return sNorm && (fName === sNorm || fUser === sNorm);
      });
      const approvedDocs = studentFiles.filter(d => String(d.status || '').toLowerCase() === 'approved').length;
      const hours = data.hours || 0;

      openModal(`Student Dossier: ${studentName}`, `
        <div class="space-y-4" style="padding:4px; max-width:650px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; background:#f8fafc; padding:12px; border-radius:8px;">
            <div><p style="font-size:12px; color:#64748b; margin:0;">Learner Name</p><strong>${studentName}</strong></div>
            <div><p style="font-size:12px; color:#64748b; margin:0;">LRN</p><strong>${profile.lrn || 'N/A'}</strong></div>
            <div><p style="font-size:12px; color:#64748b; margin:0;">Track & Section</p><strong>${profile.track || 'TVL-ICT'} - ${profile.section || 'A'}</strong></div>
            <div><p style="font-size:12px; color:#64748b; margin:0;">Company Assignment</p><strong>${profile.company || 'Not assigned'}</strong></div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; text-align:center;">
            <div style="background:#eff6ff; padding:10px; border-radius:8px;"><p style="font-size:11px; color:#1e40af; margin:0;">Immersion Hours</p><h4 style="margin:4px 0 0 0; color:#1d4ed8;">${hours} / 80 hrs</h4></div>
            <div style="background:#f0fdf4; padding:10px; border-radius:8px;"><p style="font-size:11px; color:#166534; margin:0;">Doc Compliance</p><h4 style="margin:4px 0 0 0; color:#15803d;">${approvedDocs}/8 Docs</h4></div>
            <div style="background:#faf5ff; padding:10px; border-radius:8px;"><p style="font-size:11px; color:#6b21a8; margin:0;">Account Status</p><h4 style="margin:4px 0 0 0; color:#7e22ce;">${data.portalAccount ? 'Active' : 'Enrolled'}</h4></div>
          </div>

          <h4 style="margin-top:16px; margin-bottom:8px;">Compliance Documents in Database</h4>
          <div style="max-height:200px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:6px;">
            <table class="w-full text-sm" style="width:100%; border-collapse:collapse;">
              <thead><tr style="background:#f1f5f9; text-align:left;"><th style="padding:8px;">Document</th><th style="padding:8px;">Status</th><th style="padding:8px;">Action</th></tr></thead>
              <tbody>
                ${studentFiles.length > 0 ? studentFiles.map(f => `
                  <tr style="border-top:1px solid #f1f5f9;">
                    <td style="padding:8px;"><strong>${f.documentName || f.file_name}</strong></td>
                    <td style="padding:8px;"><span class="teacher-badge ${f.status === 'approved' ? 'success' : 'warning'}">${f.status || 'pending'}</span></td>
                    <td style="padding:8px;"><button class="btn btn-secondary btn-small" onclick="window.open('${f.fileUrl ? getApiEndpoint(f.fileUrl) : '#'}', '_blank')"><i class="fa-solid fa-eye"></i> View</button></td>
                  </tr>
                `).join('') : `<tr><td colspan="3" style="padding:12px; text-align:center; color:#94a3b8;">No uploaded documents found in database.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `);
    }).catch(() => {
      openModal(`Student Dossier: ${studentName}`, `<p>Student record loaded from database.</p>`);
    });
  };
}

window.createStudentAccount = async function(studentName) {
  const cleanName = String(studentName || '').trim();
  if (!cleanName) return;

  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  // 1. Fetch exact student record from backend database for real LRN and registered email
  let dbStudent = null;
  try {
    const res = await fetch(`api/students.php?name=${encodeURIComponent(cleanName)}`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      dbStudent = json.data[0];
    }
  } catch (e) {}

  const student = studentProfiles[cleanName] || {};
  const profile = student.profile || {};

  // Auto-fill LRN
  let lrn = dbStudent?.lrn || profile.lrn || student.lrn || '';

  // Auto-fill registered Email
  let email = dbStudent?.email || profile.email || student.email || '';
  if (!email || email.includes('@tshs.edu.ph')) {
    try {
      const storedRoster = JSON.parse(localStorage.getItem(`capstone_teacher_roster_${teacherUser}`) || '[]');
      const matchedRoster = storedRoster.find(r => (r.fullName || r.full_name || r.name || '').toLowerCase() === cleanName.toLowerCase());
      if (matchedRoster && (matchedRoster.gmail || matchedRoster.email)) {
        email = matchedRoster.gmail || matchedRoster.email;
      }
    } catch (e) {}
  }
  if (email && !email.includes('@')) {
    email = email + '@gmail.com';
  }

  // Auto-fill Username
  const username = (dbStudent?.portal_username || cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.')).replace(/^\.+|\.+$/g, '');

  // Auto-fill complex password (ready to use)
  const defaultPassword = generateComplexPassword();

  const track = dbStudent?.track || dbStudent?.strand || profile.track || student.track || 'TVL-ICT';
  const section = dbStudent?.section || profile.section || student.section || 'A';
  const company = dbStudent?.company_assignment || profile.company || student.company || 'Not assigned';

  openModal(`Create Portal Account for ${sanitizeHTML(cleanName)}`, `
    <form id="createStudentAccForm" class="teacher-form teacher-add-student-modal teacher-create-account-modal">
      <div class="tas-info-banner tas-info-banner--success">
        <div class="tas-info-icon" aria-hidden="true">
          <i class="fa-solid fa-envelope-circle-check"></i>
        </div>
        <div class="tas-info-copy">
          <strong>Gmail Credentials Notification Active</strong>
          <span>When submitted, the student's username and login password will be automatically dispatched to their registered email inbox via secure live SMTP.</span>
        </div>
      </div>

      <div class="tas-section-card">
        <div class="tas-section-head">
          <span class="tas-section-title"><i class="fa-solid fa-id-card" aria-hidden="true"></i> Learner Account Identity</span>
          <span class="tas-section-badge">${sanitizeHTML(track)} &bull; Sec. ${sanitizeHTML(section)}</span>
        </div>

        <div class="tas-grid-2">
          <div class="tas-field">
            <label for="accLrn" class="tas-label">LRN (12 Digits) <span class="tas-required">*</span></label>
            <input type="text" id="accLrn" class="form-input" value="${sanitizeHTML(lrn)}" maxlength="12" pattern="[0-9]{12}" title="12-digit Learner Reference Number" placeholder="12-digit LRN" required />
          </div>
          <div class="tas-field">
            <label for="accUsername" class="tas-label">Login Username <span class="tas-required">*</span></label>
            <input type="text" id="accUsername" class="form-input" value="${sanitizeHTML(username)}" placeholder="e.g. juan.dela.cruz" required />
          </div>
        </div>

        <div class="tas-field">
          <label for="accEmail" class="tas-label">Email Address <span class="tas-required">*</span></label>
          <input type="email" id="accEmail" class="form-input" value="${sanitizeHTML(email)}" placeholder="student@gmail.com or user@deped.gov.ph" required />
          <span class="tas-field-hint">Credentials will be delivered directly to this inbox.</span>
        </div>
      </div>

      <div class="tas-section-card">
        <div class="tas-section-head">
          <span class="tas-section-title"><i class="fa-solid fa-key" aria-hidden="true"></i> Portal Security</span>
          <button type="button" id="btnTeacherGenStudentPass" class="btn btn-secondary btn-small tas-gen-pass-btn">
            <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Auto-Generate
          </button>
        </div>

        <div class="tas-field">
          <label for="accPassword" class="tas-label">Assign Password <span class="tas-required">*</span></label>
          <input type="text" id="accPassword" class="form-input" value="${sanitizeHTML(defaultPassword)}" minlength="4" title="Must be at least 4 characters" required />
          <span class="tas-field-hint">Minimum 4 characters.</span>
        </div>
      </div>

      <div class="tas-footer">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="createAccSubmitBtn" class="btn btn-primary">
          <i class="fa-solid fa-paper-plane" aria-hidden="true"></i> Create &amp; Send Email
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('createStudentAccForm');
    const genBtn = document.getElementById('btnTeacherGenStudentPass');
    const passEl = document.getElementById('accPassword');
    if (genBtn && passEl) {
      genBtn.addEventListener('click', () => {
        passEl.value = generateComplexPassword();
      });
    }
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const uLrn = document.getElementById('accLrn')?.value.trim() || lrn;
        const uName = document.getElementById('accUsername')?.value.trim();
        const uEmail = document.getElementById('accEmail')?.value.trim();
        const uPassword = document.getElementById('accPassword')?.value.trim();
        const submitBtn = document.getElementById('createAccSubmitBtn');

        if (!uEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(uEmail)) {
          showToast('Please enter a valid email address (e.g. name@deped.gov.ph or name@gmail.com).', 'error');
          document.getElementById('accEmail')?.focus();
          return;
        }

        const pwErr = validateComplexPassword(uPassword);
        if (pwErr) {
          showToast(pwErr, 'error');
          document.getElementById('accPassword')?.focus();
          return;
        }

        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating & Sending to Gmail...';
        }

        try {
          const parsedParts = parseStudentNameParts(cleanName);
          const created = await createUser({
            fullName: cleanName,
            firstName: dbStudent?.first_name || dbStudent?.firstName || profile.firstName || parsedParts.firstName,
            middleName: dbStudent?.middle_name || dbStudent?.middleName || profile.middleName || parsedParts.middleName,
            lastName: dbStudent?.last_name || dbStudent?.lastName || profile.lastName || parsedParts.lastName,
            suffix: dbStudent?.suffix || profile.suffix || parsedParts.suffix,
            username: uName,
            email: uEmail,
            role: 'student',
            password: uPassword,
            status: 'active',
            lrn: uLrn,
            track: track,
            section: section,
            companyAssignment: company,
            teacherId: currentTeacher.id || 2,
            teacherUsername: currentTeacher.username || 'teacher1',
            teacherName: currentTeacher.name || currentTeacher.fullName || 'Mrs. Maria dela Cruz',
            sendEmail: true,
            actorUsername: currentTeacher.username || 'teacher1',
            actorRole: currentTeacher.role || 'teacher',
            actorId: currentTeacher.id || 2
          }, currentTeacher);

          if (studentProfiles[cleanName]) {
            studentProfiles[cleanName].portalAccount = { active: true, username: uName };
            if (!studentProfiles[cleanName].profile) studentProfiles[cleanName].profile = {};
            studentProfiles[cleanName].profile.email = uEmail;
            studentProfiles[cleanName].profile.lrn = uLrn;
          }

          try {
            const tUser = currentTeacher.username || 'teacher1';
            localStorage.setItem(`capstone_teacher_synced_students_${tUser}`, JSON.stringify(studentProfiles));
          } catch (e) {}

          if (created && created.emailWarning) {
            showToast(`Account created, but email dispatch warning: ${created.emailWarning}`, 'warning');
          } else {
            showToast(`Account created! Login details and password dispatched to ${uEmail}.`, 'success');
          }

          closeModal();
          window.dispatchEvent(new CustomEvent('teacher-data-updated'));
          if (typeof window.syncTeacherDataFromDatabase === 'function') {
            await window.syncTeacherDataFromDatabase(currentTeacher, true);
          }
          if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        } catch (err) {
          showToast(err.message || 'Failed to create student account.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Create & Send to Gmail';
          }
        }
      });
    }
  }, 100);
};

window.resetStudentPassword = function(studentName) {
  const defaultResetPassword = generateComplexPassword();
  openModal(`Reset Password for ${studentName}`, `
    <form id="resetPasswordForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <label style="font-weight:600; font-size:13px; margin:0;">Enter New Password for ${sanitizeHTML(studentName)}</label>
          <button type="button" id="btnGenResetStudentPass" class="btn btn-secondary btn-small" style="font-size:11.5px; padding:3px 8px;">
            <i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Generate
          </button>
        </div>
        <input type="text" id="resetNewPassword" class="form-input" value="${sanitizeHTML(defaultResetPassword)}" minlength="4" required />
        <span style="font-size:11.5px; color:#64748b; margin-top:3px; display:block;">Minimum 4 characters.</span>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Reset Password</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('resetPasswordForm');
    const genBtn = document.getElementById('btnGenResetStudentPass');
    const passEl = document.getElementById('resetNewPassword');
    if (genBtn && passEl) {
      genBtn.addEventListener('click', () => {
        passEl.value = generateComplexPassword();
      });
    }
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const password = document.getElementById('resetNewPassword')?.value.trim() || '';
        const pwErr = validateComplexPassword(password);
        if (pwErr) {
          showToast(pwErr, 'error');
          return;
        }
        const username = studentName.toLowerCase().replace(/[^a-z0-9]/g, '.');

        try {
          const res = await fetch(`api/users.php?username=${encodeURIComponent(username)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json.success === false) {
            showToast(json.error || 'Failed to reset password.', 'error');
            return;
          }
        } catch (err) {}

        showToast(`Password for ${studentName} reset to "${password}" successfully!`, 'success');
        closeModal();
      });
    }
  }, 100);
};

window.confirmDeleteStudentAccount = function(studentName) {
  const cleanName = String(studentName || '').trim();
  if (!cleanName) return;

  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', name: 'Mrs. Maria dela Cruz' };
  const teacherUser = currentTeacher.username || 'teacher1';

  const studentData = studentProfiles[cleanName] || {};
  const profile = studentData.profile || {};
  const lrn = profile.lrn || '';
  const track = profile.track || 'TVL-ICT';
  const section = profile.section || 'A';
  const company = profile.company || profile.company_assignment || 'Not assigned';
  const hasAccount = !!studentData.portalAccount;
  const username = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.');

  if (window.__teacherDeleteCountdownTimer) {
    clearInterval(window.__teacherDeleteCountdownTimer);
    window.__teacherDeleteCountdownTimer = null;
  }

  openModal(`Delete Student Account — ${sanitizeHTML(cleanName)}`, `
    <div style="padding: 4px 2px;">
      <div style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:8px; padding:12px 16px; margin-bottom:14px;">
        <div style="display:flex; gap:12px; align-items:flex-start;">
          <i class="fa-solid fa-triangle-exclamation" style="color:#dc2626; font-size:18px; margin-top:2px; flex-shrink:0;"></i>
          <div>
            <strong style="color:#991b1b; font-size:13.5px; display:block;">Permanent Deletion Warning</strong>
            <p style="color:#b91c1c; font-size:12px; margin:4px 0 0 0; line-height:1.45;">
              Are you sure you want to delete <strong>${sanitizeHTML(cleanName)}</strong>? This will remove the student from your advisory roster and permanently erase their portal account credentials, journals, attendance, and compliance records.
            </p>
          </div>
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; margin-bottom:14px; font-size:13px; line-height:1.6;">
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Learner Name:</span>
          <strong>${sanitizeHTML(cleanName)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">LRN:</span>
          <span style="font-family:monospace; font-weight:600; color:#2563eb;">${sanitizeHTML(lrn || 'N/A')}</span>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Track & Section:</span>
          <span>${sanitizeHTML(track)} - ${sanitizeHTML(section)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px; margin-bottom:6px;">
          <span style="color:#64748b;">Host Company:</span>
          <span>${sanitizeHTML(company)}</span>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span style="color:#64748b;">Account Status:</span>
          <span style="font-weight:600; color:${hasAccount ? '#16a34a' : '#dc2626'};">${hasAccount ? 'Active Portal Account' : 'No Account Created'}</span>
        </div>
      </div>

      <div id="teacherDeleteTimerNotice" style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; margin-bottom:16px; display:flex; align-items:center; gap:10px; font-size:12.5px; color:#92400e; transition:all 0.3s ease;">
        <i class="fa-solid fa-stopwatch" style="color:#d97706; font-size:16px; flex-shrink:0;"></i>
        <span>Safety cooldown active: Please review for <strong id="teacherDeleteSeconds">3</strong> second(s) before deleting.</span>
      </div>

      <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #f1f5f9; padding-top:14px;">
        <button type="button" class="btn btn-secondary" id="btnCancelTeacherDelete" onclick="closeModal()">Cancel</button>
        <button type="button" class="btn btn-danger" id="btnConfirmTeacherDelete" disabled style="background:#ef4444; color:#ffffff; font-weight:700; opacity:0.6; cursor:not-allowed; display:inline-flex; align-items:center; gap:8px; padding:9px 18px; border:none; border-radius:6px; transition:all 0.2s ease;">
          <i class="fa-solid fa-clock"></i> <span id="teacherDeleteBtnText">Delete Account (3s)</span>
        </button>
      </div>
    </div>
  `);

  setTimeout(() => {
    let countdown = 3;
    const btnConfirm = document.getElementById('btnConfirmTeacherDelete');
    const textSpan = document.getElementById('teacherDeleteBtnText');
    const secondsNotice = document.getElementById('teacherDeleteSeconds');
    const timerNotice = document.getElementById('teacherDeleteTimerNotice');
    const cancelBtn = document.getElementById('btnCancelTeacherDelete');

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }
        closeModal();
      });
    }

    window.__teacherDeleteCountdownTimer = setInterval(() => {
      
      if (!document.getElementById('btnConfirmTeacherDelete')) {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;
        return;
      }

      countdown -= 1;
      if (countdown > 0) {
        if (textSpan) textSpan.textContent = `Delete Account (${countdown}s)`;
        if (secondsNotice) secondsNotice.textContent = String(countdown);
      } else {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;

        if (btnConfirm) {
          btnConfirm.disabled = false;
          btnConfirm.style.background = '#dc2626';
          btnConfirm.style.opacity = '1';
          btnConfirm.style.cursor = 'pointer';
          btnConfirm.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.45)';
          btnConfirm.innerHTML = '<i class="fa-solid fa-trash-can"></i> Permanently Delete Account';
        }

        if (timerNotice) {
          timerNotice.style.background = '#fef2f2';
          timerNotice.style.borderColor = '#fecaca';
          timerNotice.style.color = '#991b1b';
          timerNotice.innerHTML = '<i class="fa-solid fa-circle-exclamation" style="color:#dc2626; font-size:15px; flex-shrink:0;"></i> <span>Confirmation unlocked. Click button below to permanently delete this student.</span>';
        }
      }
    }, 1000);

    if (btnConfirm) {
      btnConfirm.addEventListener('click', async () => {
        if (btnConfirm.disabled) return;
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }

        btnConfirm.disabled = true;
        btnConfirm.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Deleting Account & Roster...';

        try {
          
          try {
            await deleteUser(username, currentTeacher);
          } catch (e) {}
          try {
            await deleteUser(cleanName, currentTeacher);
          } catch (e) {}

          try {
            await fetch(getApiEndpoint(`api/students.php?name=${encodeURIComponent(cleanName)}&lrn=${encodeURIComponent(lrn)}&username=${encodeURIComponent(username)}&teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(currentTeacher.id || 2)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=teacher&actorId=${encodeURIComponent(currentTeacher.id || 2)}`), {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: cleanName,
                fullName: cleanName,
                lrn,
                username,
                teacher_username: teacherUser,
                teacher_id: currentTeacher.id || 2,
                actorUsername: teacherUser,
                actorRole: 'teacher',
                actorId: currentTeacher.id || 2
              })
            });
          } catch (e) {}

          purgeLocalStudentCaches([{ name: cleanName, fullName: cleanName, username, lrn }], studentProfiles, teacherUser);

          delete studentProfiles[cleanName];
          for (const k of Object.keys(studentProfiles)) {
            if (k.trim().toLowerCase() === cleanName.toLowerCase()) {
              delete studentProfiles[k];
            }
          }

          try {
            const rawUsers = localStorage.getItem('capstone_users');
            if (rawUsers) {
              const usersArr = JSON.parse(rawUsers);
              if (Array.isArray(usersArr)) {
                const cName = cleanName.toLowerCase();
                const uName = username.toLowerCase();
                const filtered = usersArr.filter(u => {
                  const fName = (u.fullName || u.full_name || '').toLowerCase().trim();
                  const fUser = (u.username || '').toLowerCase().trim();
                  return fName !== cName && fUser !== uName && fUser !== cName.replace(/[^a-z0-9]/g, '.');
                });
                localStorage.setItem('capstone_users', JSON.stringify(filtered));
              }
            }
          } catch (e) {}

          try {
            const rawCache = localStorage.getItem(`capstone_teacher_synced_students_${teacherUser}`);
            if (rawCache) {
              const cached = JSON.parse(rawCache);
              for (const k of Object.keys(cached)) {
                if (k.trim().toLowerCase() === cleanName.toLowerCase()) {
                  delete cached[k];
                }
              }
              localStorage.setItem(`capstone_teacher_synced_students_${teacherUser}`, JSON.stringify(cached));
            } else {
              localStorage.setItem(`capstone_teacher_synced_students_${teacherUser}`, JSON.stringify(studentProfiles));
            }
          } catch (e) {}

          try {
            const rawRoster = localStorage.getItem(`capstone_teacher_roster_${teacherUser}`);
            if (rawRoster) {
              const rosterArr = JSON.parse(rawRoster);
              if (Array.isArray(rosterArr)) {
                const filtered = rosterArr.filter(r => (r.fullName || r.full_name || r.name || '').toLowerCase().trim() !== cleanName.toLowerCase());
                localStorage.setItem(`capstone_teacher_roster_${teacherUser}`, JSON.stringify(filtered));
              }
            }
          } catch (e) {}

          closeModal();
          showToast(`Student "${cleanName}" and account successfully deleted.`, 'success');

          try {
            await syncTeacherDataFromDatabase(currentTeacher, true);
          } catch (e) {}
          window.dispatchEvent(new CustomEvent('teacher-data-updated'));
          if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        } catch (err) {
          closeModal();
          showToast(`Error deleting student: ${err.message || 'Server error'}`, 'error');
        }
      });
    }
  }, 100);
};

window.toggleSelectAllTeacherStudents = function(masterCb) {
  const isChecked = !!(masterCb && masterCb.checked);
  const checkboxes = document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb');
  checkboxes.forEach(cb => {
    const row = cb.closest('tr');
    if (!row || row.style.display !== 'none') {
      cb.checked = isChecked;
    }
  });
  window.handleTeacherStudentCbChange();
};

window.handleTeacherStudentCbChange = function() {
  const checkboxes = Array.from(document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb'));
  const selected = checkboxes.filter(cb => cb.checked);
  const bar = document.getElementById('teacherBulkActionBar');
  const countEl = document.getElementById('teacherSelectedCount');
  const btnCountEl = document.getElementById('teacherSelectedBtnCount');
  const masterCb = document.getElementById('selectAllTeacherStudents');

  if (masterCb) {
    masterCb.checked = checkboxes.length > 0 && selected.length === checkboxes.length;
    masterCb.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
  }

  if (bar) {
    if (selected.length > 0) {
      bar.style.display = 'flex';
      if (countEl) countEl.textContent = String(selected.length);
      if (btnCountEl) btnCountEl.textContent = String(selected.length);
    } else {
      bar.style.display = 'none';
    }
  }
};

window.clearTeacherStudentSelection = function() {
  const checkboxes = document.querySelectorAll('#teacherStudentTableBody .teacher-student-cb');
  checkboxes.forEach(cb => { cb.checked = false; });
  const masterCb = document.getElementById('selectAllTeacherStudents');
  if (masterCb) {
    masterCb.checked = false;
    masterCb.indeterminate = false;
  }
  const bar = document.getElementById('teacherBulkActionBar');
  if (bar) bar.style.display = 'none';
};

window.confirmDeleteSelectedStudents = openTeacherBulkDeleteStudentsModal;

window.showViewAllStudentsModal = function() {
  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', displayName: 'Mrs. Maria dela Cruz' };
  const allNames = getTeacherAdvisoryStudentNames(currentTeacher);

  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student' && !isDummyStudent(u.username, u.fullName || u.full_name)
    );
  } catch (e) {
    liveUsers = [];
  }

  const studentList = allNames.map(name => {
    const data = studentProfiles[name] || {};
    const matchedUser = liveUsers.find(u =>
      (u.fullName || u.full_name || '').toLowerCase() === name.toLowerCase() ||
      (u.username || '').toLowerCase() === name.toLowerCase().replace(/\s+/g, '.')
    );
    const docs = data.documents || [];
    const approvedDocs = docs.filter(d => d.status === 'approved').length;
    const hours = Number(data.hours || 0);
    const hasAccount = !!matchedUser || !!data.portalAccount;
    const accountStatus = matchedUser ? (matchedUser.status ? (matchedUser.status.charAt(0).toUpperCase() + matchedUser.status.slice(1)) : 'Active') : (data.portalAccount ? 'Active' : 'No Account');

    const ev = (typeof getStudentEvaluations === 'function' ? getStudentEvaluations() : {})[name] || data.evaluation || {};
    const supScore = ev.supervisorScore ? Number(ev.supervisorScore) : null;
    const teachScore = ev.teacherScore ? Number(ev.teacherScore) : null;
    const gpa = ev.finalGrade || ((supScore !== null && teachScore !== null) ? ((supScore * 0.6) + (teachScore * 0.4)).toFixed(1) : null);

    return {
      name,
      username: matchedUser?.username || data.portalAccount?.username || data.profile?.username || '',
      userId: matchedUser?.id || data.profile?.userId || '',
      profileId: data.profile?.id || data.id || '',
      email: matchedUser?.email || data.profile?.email || `${name.toLowerCase().replace(/\s+/g, '.')}@tshs.edu.ph`,
      lrn: matchedUser?.lrn || data.profile?.lrn || '',
      track: matchedUser?.track || data.profile?.track || '',
      section: matchedUser?.section || data.profile?.section || '',
      company: matchedUser?.companyAssignment || matchedUser?.company || data.profile?.company || 'Not assigned',
      hours,
      documentCompliance: `${approvedDocs}/8`,
      hasAccount,
      accountStatus
    };
  });

  const totalCount = studentList.length;
  const activeCount = studentList.filter(s => s.hasAccount).length;
  const noAccountCount = totalCount - activeCount;

  openModal(`All Assigned Students (${totalCount})`, `
    <div style="padding: 4px 2px; max-width: 920px;">
      <!-- Summary Chips & Fast Search -->
      <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px;">
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <span style="background:#eff6ff; color:#1d4ed8; font-weight:700; font-size:12px; padding:5px 12px; border-radius:20px; border:1px solid #bfdbfe;">
            Total: ${totalCount} Students
          </span>
          <span style="background:#ecfdf5; color:#15803d; font-weight:700; font-size:12px; padding:5px 12px; border-radius:20px; border:1px solid #a7f3d0;">
            Active Accounts: ${activeCount}
          </span>
          <span style="background:#fef2f2; color:#b91c1c; font-weight:700; font-size:12px; padding:5px 12px; border-radius:20px; border:1px solid #fecaca;">
            No Account: ${noAccountCount}
          </span>
        </div>

        <div style="position: relative; width: 280px;">
          <i class="fa-solid fa-magnifying-glass" style="position: absolute; left: 12px; top: 11px; color: #94a3b8; font-size: 13px;"></i>
          <input type="text" id="modalStudentSearchInput" placeholder="Filter by name, LRN, track, company..." oninput="window.filterModalStudentsList()" style="width: 100%; padding: 7px 12px 7px 32px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 13px;" />
        </div>
      </div>

      <!-- Action Bar inside Modal -->
      <div style="display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 12px;">
        <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #334155; cursor: pointer; user-select: none;">
          <input type="checkbox" id="modalSelectAllStudents" onchange="window.toggleModalSelectAllStudents(this)" style="cursor: pointer; width: 16px; height: 16px;" />
          <span>Select All (<span id="modalSelectedCounter">0</span> selected)</span>
        </label>

        <button type="button" class="btn btn-danger btn-small" id="btnModalDeleteSelected" onclick="window.handleModalBulkDeleteClick()" disabled style="background:#dc2626; color:#fff; border-color:#dc2626; opacity:0.5; cursor:not-allowed; display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-trash-can"></i> Delete Selected (<span id="btnModalDeleteCount">0</span>)
        </button>
      </div>

      <!-- Scrollable Students Table inside Modal -->
      <div style="max-height: 440px; overflow-y: auto; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
        <table class="teacher-table" style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <thead style="position: sticky; top: 0; z-index: 2; background: #f1f5f9;">
            <tr>
              <th style="width: 40px; text-align: center;"></th>
              <th>Student</th>
              <th>Track & Section</th>
              <th>Company</th>
              <th>Hours</th>
              <th>Docs</th>
              <th>Account</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody id="modalStudentTableBody">
            ${studentList.map(s => `
              <tr class="modal-student-row" data-name="${sanitizeHTML(s.name)}" data-lrn="${sanitizeHTML(s.lrn)}">
                <td style="text-align: center;">
                  <input type="checkbox" class="modal-student-cb" data-student-name="${sanitizeHTML(s.name)}" data-lrn="${sanitizeHTML(s.lrn)}" data-username="${sanitizeHTML(s.username || '')}" data-user-id="${sanitizeHTML(String(s.userId || ''))}" data-profile-id="${sanitizeHTML(String(s.profileId || ''))}" onchange="window.updateModalStudentSelection()" style="cursor: pointer; width: 15px; height: 15px;" />
                </td>
                <td>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: #e0e7ff; color: #3730a3; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 11px;">
                      ${s.name.charAt(0)}
                    </div>
                    <div>
                      <strong style="color: #0f172a; display: block;">${sanitizeHTML(s.name)}</strong>
                      <div style="font-size: 11px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #2563eb;">${sanitizeHTML(s.lrn || '—')}</span></div>
                    </div>
                  </div>
                </td>
                <td>${sanitizeHTML(s.track)} - ${sanitizeHTML(s.section)}</td>
                <td style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${sanitizeHTML(s.company)}</td>
                <td><strong>${s.hours}h</strong></td>
                <td><span class="teacher-badge ${s.documentCompliance === '8/8' ? 'success' : 'warning'}">${sanitizeHTML(s.documentCompliance)}</span></td>
                <td><span class="teacher-badge ${s.accountStatus === 'Active' ? 'success' : 'danger'}">${sanitizeHTML(s.accountStatus)}</span></td>
                <td style="text-align: right;">
                  <div style="display: inline-flex; gap: 6px;">
                    <button type="button" class="btn btn-secondary btn-small" onclick="closeModal(); window.openTeacherStudentDossier('${sanitizeHTML(s.name)}')" title="View Details" style="display:inline-flex; align-items:center; gap:4px;">
                      <i class="fa-solid fa-eye"></i> View
                    </button>
                    <button type="button" class="btn btn-danger btn-small" onclick="closeModal(); window.confirmDeleteStudentAccount('${sanitizeHTML(s.name)}')" title="Delete Account" style="background:#dc2626; color:#ffffff; border-color:#dc2626;">
                      <i class="fa-solid fa-trash-can"></i>
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 10px; border-top: 1px solid #f1f5f9;">
        <span style="font-size: 12px; color: #64748b;">Check students on the left to multi-delete accounts, or click the red trash icon to delete 1 by 1.</span>
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.filterModalStudentsList = function() {
  const query = (document.getElementById('modalStudentSearchInput')?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll('#modalStudentTableBody tr.modal-student-row');
  rows.forEach(r => {
    const text = r.textContent.toLowerCase();
    r.style.display = text.includes(query) ? '' : 'none';
  });
};

window.toggleModalSelectAllStudents = function(masterCb) {
  const isChecked = !!(masterCb && masterCb.checked);
  const checkboxes = document.querySelectorAll('#modalStudentTableBody .modal-student-cb');
  checkboxes.forEach(cb => {
    const row = cb.closest('tr');
    if (!row || row.style.display !== 'none') {
      cb.checked = isChecked;
    }
  });
  window.updateModalStudentSelection();
};

window.updateModalStudentSelection = function() {
  const checkboxes = Array.from(document.querySelectorAll('#modalStudentTableBody .modal-student-cb'));
  const selected = checkboxes.filter(cb => cb.checked);
  const btn = document.getElementById('btnModalDeleteSelected');
  const countEl = document.getElementById('modalSelectedCounter');
  const btnCountEl = document.getElementById('btnModalDeleteCount');
  const masterCb = document.getElementById('modalSelectAllStudents');

  if (masterCb) {
    masterCb.checked = checkboxes.length > 0 && selected.length === checkboxes.length;
    masterCb.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
  }

  if (countEl) countEl.textContent = String(selected.length);
  if (btnCountEl) btnCountEl.textContent = String(selected.length);

  if (btn) {
    if (selected.length > 0) {
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
    } else {
      btn.disabled = true;
      btn.style.opacity = '0.5';
      btn.style.cursor = 'not-allowed';
    }
  }
};

window.handleModalBulkDeleteClick = function() {
  const list = collectCheckedStudents('#modalStudentTableBody .modal-student-cb:checked');

  if (list.length === 0) {
    showToast('Please select at least one student to delete.', 'warning');
    return;
  }

  closeModal();
  setTimeout(() => {
    window.confirmDeleteSelectedStudents(list);
  }, 150);
};

window.openTeacherAssignCompanyModal = async function(studentName) {
  const activeActor = window.__teacherActiveUser || window.currentUser || window.__capstoneCurrentUser || null;
  if (isMonitorRoleUser(activeActor)) {
    showToast('Teacher Monitors cannot assign host companies.', 'warning');
    return;
  }
  const cleanName = String(studentName || '').trim();
  openModal(`Deploy Student \u2014 ${cleanName}`, `<div style="padding:28px; text-align:center;"><i class="fa-solid fa-spinner fa-spin fa-2x text-blue-600 mb-2"></i><p style="margin:0; color:#64748b; font-size:13px;">Loading partner industries and student record...</p></div>`);

  try {
    const [partnersRes, studentRes, monitorsRes] = await Promise.all([
      fetch('api/partners.php').then(r => r.json()).catch(() => ({ data: [] })),
      fetch(`api/students.php?name=${encodeURIComponent(cleanName)}`).then(r => r.json()).catch(() => ({ data: [] })),
      fetch('api/users.php?role=teacher_monitor').then(r => r.json()).catch(() => ({ data: [] }))
    ]);

    let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser;
    if (!activeTeacher) {
      try { activeTeacher = JSON.parse(sessionStorage.getItem('user')); } catch (e) {}
    }
    const currentTeacherUser = activeTeacher?.username || '';
    const currentTeacherId = activeTeacher?.id || 0;
    const currentTeacherName = activeTeacher?.displayName || activeTeacher?.name || activeTeacher?.fullName || 'Teacher Adviser';

    let partners = Array.isArray(partnersRes) ? partnersRes : (partnersRes?.data || []);
    if (!partners || partners.length === 0) {
      try {
        const stored = JSON.parse(localStorage.getItem('capstone_partners') || localStorage.getItem('partners') || '[]');
        if (Array.isArray(stored) && stored.length > 0) partners = stored;
      } catch (e) {}
    }

    const studentDataArr = Array.isArray(studentRes) ? studentRes : (studentRes?.data || []);
    let studentProfileEntry = studentProfiles[cleanName];
    if (!studentProfileEntry) {
      const matchKey = Object.keys(studentProfiles).find(k => k.toLowerCase().trim() === cleanName.toLowerCase().trim());
      if (matchKey) studentProfileEntry = studentProfiles[matchKey];
    }
    let liveStudent = null;
    if (Array.isArray(window.__teacherLiveStudents)) {
      liveStudent = window.__teacherLiveStudents.find(s => (s.full_name || s.name || '').toLowerCase().trim() === cleanName.toLowerCase().trim());
    }

    const studentRecord = studentDataArr[0] || liveStudent || studentProfileEntry?.profile || { full_name: cleanName, lrn: '123456789012', track: 'TVL-ICT', section: 'A', company_assignment: '' };
    window.__teacherAssignCurrentStudent = studentRecord;

    const currentCompanyRaw = studentRecord.company_assignment || studentRecord.companyAssignment || studentRecord.company || studentProfileEntry?.profile?.company || '';
    const currentCompany = ['not assigned', 'unassigned', '—', 'none', 'null'].includes(String(currentCompanyRaw).toLowerCase().trim()) ? '' : currentCompanyRaw;
    const currentSupervisorId = studentRecord.supervisor_id || studentRecord.supervisorId || '';
    const currentSupervisorName = studentRecord.supervisor_name || studentRecord.supervisorName || '';
    const currentMonitorId = studentRecord.monitor_id || studentRecord.monitorId || '';
    const currentMonitorUsername = studentRecord.monitor_username || studentRecord.monitorUsername || '';
    const currentMonitorName = studentRecord.monitor_name || studentRecord.monitorName || '';
    const studentTrack = studentRecord.track || studentRecord.strand || 'TVL-ICT';
    const approvedDocs = studentRecord.approved_documents_count || 0;
    const isDocCleared = approvedDocs >= 3;

    // Store active company-assignable teacher monitors (company-matched dynamically on selection)
    let monitorsList = Array.isArray(monitorsRes) ? monitorsRes : (monitorsRes?.data || []);
    if (!monitorsList.length) {
      try {
        const localUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
        monitorsList = localUsers.filter(u =>
          ['teacher', 'adviser', 'monitor', 'teacher_monitor'].includes(String(u.role || '').toLowerCase()) ||
          String(u.subRole || u.sub_role || '').toLowerCase() === 'monitor'
        );
      } catch (e) {}
    }
    window.__teacherAssignMonitorsList = Array.isArray(monitorsList) ? monitorsList : [];

    // Filter to active partners (or current assigned company)
    const activePartners = partners.filter(p => {
      const pName = p.company_name || p.companyName || p.name || '';
      const isSelected = Boolean(currentCompany && pName.toLowerCase().trim() === currentCompany.toLowerCase().trim());
      if (isSelected) return true; // keep current company for view/reassign
      const activeFlag = p.is_active === undefined || p.is_active === null || p.is_active === 1 || p.is_active === '1' || p.is_active === true;
      const moa = String(p.moaStatus || p.moa_status || 'active').toLowerCase();
      return activeFlag && moa !== 'expired';
    });

    // Build partner options with strand compatibility & capacity status
    const partnerOptions = activePartners.map(p => {
      const pName = p.company_name || p.companyName || p.name || '';
      const isSelected = Boolean(currentCompany && pName.toLowerCase().trim() === currentCompany.toLowerCase().trim());
      const available = Number(p.slots_available !== undefined ? p.slots_available : (p.slotsAvailable || 0));
      const taken = Number(p.slots_taken !== undefined ? p.slots_taken : (p.slotsTaken || 0));
      const remaining = Number(p.slotsRemaining !== undefined ? p.slotsRemaining : Math.max(0, available - taken));
      const isFull = available > 0 && remaining <= 0;
      
      const compatibleStrands = String(p.compatibleStrands || p.compatible_strands || '').toLowerCase();
      const trackShort = studentTrack.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const isMatch = compatibleStrands.includes(trackShort) || 
                      compatibleStrands.includes('all') || 
                      (trackShort.includes('ict') && compatibleStrands.includes('ict')) ||
                      (trackShort.includes('stem') && compatibleStrands.includes('stem')) ||
                      (trackShort.includes('abm') && compatibleStrands.includes('abm')) ||
                      (trackShort.includes('humss') && compatibleStrands.includes('humss'));

      const matchPrefix = isMatch ? '[Recommended Match]' : '[General]';
      const capText = available > 0 ? `${remaining} slot${remaining === 1 ? '' : 's'} left (${taken}/${available})` : 'Open Capacity';
      const fullWarning = isFull ? ' - FULL' : '';
      const rawContact = p.contactPerson || p.contact_person || '';
      const rawMoa = String(p.moaStatus || p.moa_status || 'Active');
      const moaDisplay = rawMoa.charAt(0).toUpperCase() + rawMoa.slice(1).toLowerCase();

      return `
        <option value="${sanitizeHTML(pName)}" data-id="${p.id}" data-sector="${sanitizeHTML(p.industrySector || p.industry_sector || 'General')}" data-address="${sanitizeHTML(p.address || 'Facility Address')}" data-contact="${sanitizeHTML(rawContact || 'Supervisor')} (${sanitizeHTML(p.contactNumber || p.contact_number || 'N/A')})" data-raw-contact="${sanitizeHTML(rawContact)}" data-full="${isFull ? '1' : '0'}" data-capacity="${sanitizeHTML(capText)}" data-moa="${sanitizeHTML(moaDisplay)}" ${isSelected ? 'selected' : ''}>
          ${matchPrefix} ${sanitizeHTML(pName)} &bull; ${capText}${fullWarning}
        </option>
      `;
    }).join('');

    const modalBody = `
      <div style="padding:4px; max-width:640px; margin:0 auto; box-sizing:border-box;">
        
        <!-- Intern Card Summary -->
        <div style="background:var(--c-surface, #ffffff); border:1px solid var(--c-border-strong, #cbd5e1); border-radius:10px; padding:16px; margin-bottom:16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:12px;">
              <div style="width:44px; height:44px; border-radius:50%; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:18px; border:2px solid #bfdbfe; flex-shrink:0;">
                <i class="fa-solid fa-user-graduate"></i>
              </div>
              <div>
                <h4 style="margin:0 0 4px 0; font-size:16px; font-weight:700; color:var(--c-text, #0f172a);">${sanitizeHTML(studentRecord.full_name || cleanName)}</h4>
                <div style="font-size:12px; color:var(--c-text-muted, #64748b); display:flex; flex-wrap:wrap; gap:10px;">
                  <span><strong>LRN:</strong> <code style="font-family:monospace; color:var(--c-text, #334155); font-weight:600;">${sanitizeHTML(studentRecord.lrn || 'N/A')}</code></span>
                  <span><strong>Track/Strand:</strong> <span class="badge" style="background:#f1f5f9; color:#1e293b; padding:2px 6px; border-radius:4px; font-weight:600;">${sanitizeHTML(studentTrack)}</span></span>
                  <span><strong>Section:</strong> <span class="badge" style="background:#f1f5f9; color:#1e293b; padding:2px 6px; border-radius:4px; font-weight:600;">${sanitizeHTML(studentRecord.section || 'Sakay')}</span></span>
                  ${currentSupervisorName ? `<span><strong>Assigned Supervisor:</strong> <span class="badge" style="background:#f0fdf4; color:#166534; padding:2px 6px; border-radius:4px; font-weight:600;"><i class="fa-solid fa-user-tie"></i> ${sanitizeHTML(currentSupervisorName)}</span></span>` : ''}
                  ${currentMonitorName ? `<span><strong>Teacher Monitor:</strong> <span class="badge" style="background:#eff6ff; color:#1d4ed8; padding:2px 6px; border-radius:4px; font-weight:600;"><i class="fa-solid fa-chalkboard-user"></i> ${sanitizeHTML(currentMonitorName)}</span></span>` : ''}
                </div>
              </div>
            </div>
            <div>
              <span class="badge ${currentCompany ? 'badge-primary' : 'badge-warning'}" style="font-size:11.5px; padding:4px 10px; font-weight:700; display:inline-flex; align-items:center; gap:5px; border-radius:20px;">
                <i class="fa-solid ${currentCompany ? 'fa-building-circle-check' : 'fa-hourglass-half'}"></i>
                ${currentCompany ? sanitizeHTML(currentCompany) : 'Unassigned'}
              </span>
            </div>
          </div>
        </div>

        <!-- Clearance Warning if documents are incomplete -->
        ${!isDocCleared ? `
          <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.3); border-radius:8px; padding:10px 14px; margin-bottom:14px; font-size:12.5px; color:#92400e; display:flex; align-items:flex-start; gap:8px;">
            <i class="fa-solid fa-triangle-exclamation" style="margin-top:2px; flex-shrink:0;"></i>
            <div>
              <strong>Pre-Immersion Clearance Notice:</strong> Mandatory pre-immersion clearance documents (${approvedDocs}/8 approved) are recommended prior to deployment. You may authorize placement with Coordinator Override below.
            </div>
          </div>
        ` : ''}

        <!-- Assignment Form -->
        <form id="teacherAssignCompanyForm" style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <label style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:700; color:var(--c-text, #1e293b); margin-bottom:6px;">
              <i class="fa-solid fa-building" style="color:#2563eb;"></i> Select Accredited Partner Industry <span style="color:#ef4444;">*</span>
            </label>
            <select id="teacherAssignPartnerSelect" class="form-input" style="width:100%; font-size:13px; padding:9px 12px; border-radius:8px; height:40px;" onchange="window.updateTeacherAssignPreview()">
              <option value="">-- Select Accredited Partner Industry --</option>
              ${partnerOptions}
            </select>
          </div>

          <!-- Supervisor Selection Option (Scoped to Selected Company Only) -->
          <div id="teacherAssignSupervisorWrap" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:13px; font-weight:700; color:var(--c-text, #1e293b); margin-bottom:6px;">
              <span style="display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-user-tie" style="color:#2563eb;"></i> Select Workplace Supervisor <span style="color:#ef4444;">*</span>
              </span>
              <span id="teacherAssignSupervisorBadge" style="font-size:10.5px; font-weight:600; color:#2563eb; background:#eff6ff; border:1px solid #bfdbfe; padding:2px 8px; border-radius:99px;">
                Company Supervisors Only
              </span>
            </label>
            <select id="teacherAssignSupervisorSelect" class="form-input" style="width:100%; font-size:13px; padding:9px 12px; border-radius:8px; height:40px;" disabled onchange="window.updateTeacherAssignSubmitState()">
              <option value="">-- Select Company First --</option>
            </select>
            <div id="teacherAssignSupervisorNotice" style="font-size:11.5px; color:#64748b; margin-top:5px; line-height:1.4;">
              <i class="fa-solid fa-circle-info"></i> Please select a host company to view supervisors assigned to that company.
            </div>
          </div>

          <!-- Teacher Monitor Display (Auto-Assigned Strictly from Selected Company) -->
          <div id="teacherAssignMonitorWrap" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
            <label style="display:flex; align-items:center; justify-content:space-between; font-size:13px; font-weight:700; color:var(--c-text, #1e293b); margin-bottom:6px;">
              <span style="display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-chalkboard-user" style="color:#0f766e;"></i> Assigned Teacher Monitor <span style="color:#ef4444;">*</span>
              </span>
              <span style="font-size:10.5px; font-weight:600; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:2px 8px; border-radius:99px;">
                Auto by Company
              </span>
            </label>
            <select id="teacherAssignMonitorSelect" class="form-input" style="width:100%; font-size:13px; padding:9px 12px; border-radius:8px; height:40px;" disabled onchange="window.updateTeacherAssignSubmitState()">
              <option value="" selected disabled>-- Select Company First --</option>
            </select>
            <div id="teacherAssignMonitorNotice" style="font-size:11.5px; color:#64748b; margin-top:5px; line-height:1.4;">
              <i class="fa-solid fa-circle-info"></i> Auto-filled from the monitoring teacher assigned to the selected company.
            </div>
          </div>

          <!-- Dynamic Partner Preview Card -->
          <div id="teacherAssignPartnerDetails" style="background:rgba(37,99,235,0.05); border:1px solid rgba(37,99,235,0.2); border-radius:8px; padding:12px 16px; font-size:12.5px; color:var(--c-text, #334155); display:none;">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-briefcase" style="color:#2563eb;"></i> Sector</span>
                <strong id="assignPartnerSector">—</strong>
              </div>
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-user-tie" style="color:#2563eb;"></i> Workplace Contact</span>
                <strong id="assignPartnerContact">—</strong>
              </div>
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-users" style="color:#2563eb;"></i> Available Slot Capacity</span>
                <strong id="assignPartnerCapacity">—</strong>
              </div>
              <div>
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-file-contract" style="color:#2563eb;"></i> MOA Status</span>
                <strong id="assignPartnerMoa">—</strong>
              </div>
              <div style="grid-column:span 2;">
                <span style="display:block; font-size:11px; color:#64748b; font-weight:600;"><i class="fa-solid fa-location-dot" style="color:#2563eb;"></i> Facility Address</span>
                <strong id="assignPartnerAddress">—</strong>
              </div>
            </div>
            <div id="assignPartnerCapacityWarning" style="display:none; margin-top:10px; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:8px 12px; font-size:12px; color:#b91c1c;">
              <i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i>
              <strong>Capacity Notice:</strong> This partner industry has reached or exceeded its slot quota. Deploying additional students requires coordinator capacity override.
            </div>
          </div>

          <!-- Coordinator Override Checkbox -->
          <div style="background:var(--c-surface, #ffffff); border:1px solid var(--c-border-strong, #cbd5e1); border-radius:8px; padding:10px 14px;">
            <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; color:var(--c-text, #475569); cursor:pointer;">
              <input type="checkbox" id="teacherAssignBypassClearance" ${isDocCleared ? '' : 'checked'} style="cursor:pointer; width:16px; height:16px;" />
              <span>Authorize deployment with coordinator placement approval</span>
            </label>
          </div>

          <!-- Action Buttons -->
          <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid var(--c-border, #e2e8f0); padding-top:14px; margin-top:4px;">
            <button type="button" class="btn btn-secondary" onclick="closeModal()" style="padding:8px 16px; font-size:13px; font-weight:600; border-radius:7px;">Cancel</button>
            <button type="submit" id="teacherConfirmPlacementBtn" class="btn btn-primary" ${currentCompany ? '' : 'disabled'} style="background:#2563eb; color:#ffffff; padding:8px 20px; font-size:13px; font-weight:600; border-radius:7px; display:inline-flex; align-items:center; gap:6px; box-shadow:0 1px 3px rgba(37,99,235,0.3); ${currentCompany ? '' : 'opacity:0.5; cursor:not-allowed;'}">
              <i class="fa-solid fa-floppy-disk"></i> Confirm Placement
            </button>
          </div>
        </form>
      </div>
    `;

    openModal(`Deploy Student \u2014 ${cleanName}`, modalBody);
    setTimeout(() => {
      if (typeof window.updateTeacherAssignPreview === 'function') {
        window.updateTeacherAssignPreview();
      }
      const assignForm = document.getElementById('teacherAssignCompanyForm');
      if (assignForm) {
        assignForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const partnerSel = document.getElementById('teacherAssignPartnerSelect');
          const selectedCompany = partnerSel ? partnerSel.value.trim() : '';
          if (!selectedCompany) {
            showToast('Please select an accredited partner industry before deploying the student.', 'warning');
            if (partnerSel) partnerSel.focus();
            window.updateTeacherAssignSubmitState();
            return;
          }
          const supSel = document.getElementById('teacherAssignSupervisorSelect');
          const selectedSup = supSel && !supSel.disabled ? supSel.value.trim() : '';
          if (!selectedSup) {
            showToast('Please select a workplace supervisor before deploying the student.', 'warning');
            if (supSel && !supSel.disabled) supSel.focus();
            window.updateTeacherAssignSubmitState();
            return;
          }
          const monSel = document.getElementById('teacherAssignMonitorSelect');
          const selectedMon = monSel ? monSel.value.trim() : '';
          if (!selectedMon || selectedMon === 'SELF') {
            showToast('No Teacher Monitor is assigned to this company. Assign a monitoring teacher in User Accounts first.', 'warning');
            if (monSel && !monSel.disabled) monSel.focus();
            window.updateTeacherAssignSubmitState();
            return;
          }
          const submitBtn = document.getElementById('teacherConfirmPlacementBtn');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving Placement...';
          }
          await window.submitTeacherCompanyAssignment(studentRecord.id || null, cleanName);
        });
      }
    }, 50);

  } catch(e) {
    showToast('Failed to load partner industries.', 'error');
    closeModal();
  }
};

window.updateTeacherAssignSubmitState = function() {
  const companyVal = (document.getElementById('teacherAssignPartnerSelect')?.value || '').trim();
  const supSelect = document.getElementById('teacherAssignSupervisorSelect');
  const supVal = (supSelect && !supSelect.disabled ? (supSelect.value || '') : '').trim();
  const monVal = (document.getElementById('teacherAssignMonitorSelect')?.value || '').trim();
  const canConfirm = Boolean(companyVal && supVal && monVal && monVal !== 'SELF');
  const confirmBtn = document.getElementById('teacherConfirmPlacementBtn');
  if (confirmBtn) {
    confirmBtn.disabled = !canConfirm;
    confirmBtn.style.opacity = canConfirm ? '1' : '0.5';
    confirmBtn.style.cursor = canConfirm ? 'pointer' : 'not-allowed';
  }
};

window.updateTeacherAssignPreview = async function() {
  const sel = document.getElementById('teacherAssignPartnerSelect');
  const details = document.getElementById('teacherAssignPartnerDetails');
  const supSelect = document.getElementById('teacherAssignSupervisorSelect');
  const supNotice = document.getElementById('teacherAssignSupervisorNotice');
  const monSelect = document.getElementById('teacherAssignMonitorSelect');
  const monNotice = document.getElementById('teacherAssignMonitorNotice');
  if (!sel) return;

  const opt = sel.options[sel.selectedIndex];
  const companyVal = sel.value ? sel.value.trim() : '';
  window.updateTeacherAssignSubmitState();

  if (!opt || !companyVal) {
    if (details) details.style.display = 'none';
    if (supSelect) {
      supSelect.disabled = true;
      supSelect.innerHTML = '<option value="">-- Select Company First --</option>';
    }
    if (supNotice) {
      supNotice.innerHTML = '<span style="color:#64748b;"><i class="fa-solid fa-circle-info"></i> Please select a host company to view supervisors assigned to that company.</span>';
    }
    syncMonitorSelectForCompany(monSelect, monNotice, [], '');
    window.updateTeacherAssignSubmitState();
    return;
  }

  // Update Dynamic Partner Preview Card
  if (details) {
    document.getElementById('assignPartnerSector').textContent = opt.getAttribute('data-sector') || 'General';
    document.getElementById('assignPartnerContact').textContent = opt.getAttribute('data-contact') || 'Assigned Workplace Supervisor';
    document.getElementById('assignPartnerAddress').textContent = opt.getAttribute('data-address') || 'Partner Facility';
    
    const capEl = document.getElementById('assignPartnerCapacity');
    if (capEl) capEl.textContent = opt.getAttribute('data-capacity') || 'Open Capacity';

    const moaEl = document.getElementById('assignPartnerMoa');
    if (moaEl) moaEl.textContent = opt.getAttribute('data-moa') || 'Active';

    const capWarnEl = document.getElementById('assignPartnerCapacityWarning');
    if (capWarnEl) {
      const isFull = opt.getAttribute('data-full') === '1';
      capWarnEl.style.display = isFull ? 'block' : 'none';
    }

    details.style.display = 'block';
  }

  // Automatically assign strictly the monitoring teacher assigned to the selected company
  const currentRecord = window.__teacherAssignCurrentStudent || {};
  syncMonitorSelectForCompany(
    monSelect,
    monNotice,
    Array.isArray(window.__teacherAssignMonitorsList) ? window.__teacherAssignMonitorsList : [],
    companyVal,
    {
      id: currentRecord.monitor_id || currentRecord.monitorId || '',
      username: currentRecord.monitor_username || currentRecord.monitorUsername || '',
      name: currentRecord.monitor_name || currentRecord.monitorName || ''
    }
  );
  window.updateTeacherAssignSubmitState();

  // Fetch supervisors specifically for this selected company ONLY
  if (supSelect) {
    supSelect.disabled = true;
    supSelect.innerHTML = `<option value="">Loading supervisors for ${sanitizeHTML(companyVal)}...</option>`;
    if (supNotice) {
      supNotice.innerHTML = `<span style="color:#2563eb;"><i class="fa-solid fa-spinner fa-spin"></i> Fetching supervisors on ${sanitizeHTML(companyVal)}...</span>`;
    }

    try {
      // GET request specifically filtered for the selected company
      const res = await fetch(`api/users.php?role=supervisor&company=${encodeURIComponent(companyVal)}`);
      const data = await res.json().catch(() => null);
      let allSupList = Array.isArray(data) ? data : (data?.data || []);

      // Fallback check on partners API if users API returned empty
      if (!allSupList.length) {
        try {
          const pSupRes = await fetch(`api/partners.php?action=supervisors&company=${encodeURIComponent(companyVal)}`);
          const pSupData = await pSupRes.json().catch(() => null);
          const pList = Array.isArray(pSupData) ? pSupData : (pSupData?.data || []);
          if (pList.length) allSupList = pList;
        } catch (pe) {}
      }

      // Filter strictly: ensure only active supervisors whose assigned company matches this company are included
      const normCompanyKey = normalizeCompanyMatchKey(companyVal);
      const companySupList = (allSupList || []).filter(s => {
        if (!s || typeof s !== 'object') return false;
        const st = String(s.status || 'active').trim().toLowerCase();
        if (['inactive', 'deleted', 'suspended'].includes(st)) return false;
        return parseCompanyAssignmentsList(s).some(c => normalizeCompanyMatchKey(c) === normCompanyKey);
      });
      const currentSupId = currentRecord.supervisor_id || currentRecord.supervisorId || '';
      const currentSupName = (currentRecord.supervisor_name || currentRecord.supervisorName || '').trim().toLowerCase();

      if (companySupList.length > 0) {
        supSelect.disabled = false;
        let html = `<option value="">-- Choose Supervisor from ${sanitizeHTML(companyVal)} (${companySupList.length} Available) --</option>`;
        companySupList.forEach(s => {
          const sId = s.id;
          const sFullName = s.fullName || s.full_name || s.name || s.username;
          const sUsername = s.username || '';
          const sEmail = s.email || '';
          const isSelected = (currentSupId && String(currentSupId) === String(sId)) || 
                             (currentSupName && currentSupName === sFullName.toLowerCase().trim());
          html += `<option value="${sId}" data-id="${sId}" data-username="${sanitizeHTML(sUsername)}" data-name="${sanitizeHTML(sFullName)}" ${isSelected ? 'selected' : ''}>
            ${sanitizeHTML(sFullName)} (${sanitizeHTML(sUsername)}${sEmail ? ' &bull; ' + sanitizeHTML(sEmail) : ''})
          </option>`;
        });
        supSelect.innerHTML = html;

        if (supNotice) {
          supNotice.innerHTML = `<span style="color:#16a34a;"><i class="fa-solid fa-circle-check"></i> Found <strong>${companySupList.length}</strong> supervisor account(s) on <strong>${sanitizeHTML(companyVal)}</strong>.</span>`;
        }
      } else {
        // No supervisor account found for this company
        supSelect.disabled = false;
        const rawContact = opt.getAttribute('data-raw-contact') || '';
        let html = `<option value="">-- No supervisor account registered for ${sanitizeHTML(companyVal)} --</option>`;
        if (rawContact) {
          html += `<option value="__CONTACT__" data-id="" data-username="" data-name="${sanitizeHTML(rawContact)}" selected>${sanitizeHTML(rawContact)} (Host Company Contact Person)</option>`;
        }
        supSelect.innerHTML = html;

        if (supNotice) {
          supNotice.innerHTML = `<span style="color:#d97706;"><i class="fa-solid fa-triangle-exclamation"></i> No supervisor accounts found for <strong>${sanitizeHTML(companyVal)}</strong>. ${rawContact ? `Student can be placed under company contact <strong>${sanitizeHTML(rawContact)}</strong>.` : 'You may assign a supervisor once their account is registered.'}</span>`;
        }
      }
    } catch (err) {
      console.warn('Failed to fetch company supervisors:', err);
      supSelect.disabled = false;
      supSelect.innerHTML = '<option value="">-- Unable to load supervisors --</option>';
      if (supNotice) {
        supNotice.innerHTML = '<span style="color:#ef4444;"><i class="fa-solid fa-circle-xmark"></i> Failed to retrieve supervisors for this company.</span>';
      }
    } finally {
      window.updateTeacherAssignSubmitState();
    }
  } else {
    window.updateTeacherAssignSubmitState();
  }
};

window.submitTeacherCompanyAssignment = async function(studentId, studentName) {
  const sel = document.getElementById('teacherAssignPartnerSelect');
  const companyVal = sel ? sel.value.trim() : '';
  if (!companyVal) {
    showToast('Please select an accredited partner industry before deploying the student.', 'warning');
    if (sel) sel.focus();
    const submitBtn = document.getElementById('teacherConfirmPlacementBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';
      submitBtn.style.cursor = 'not-allowed';
      submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Confirm Placement';
    }
    return;
  }
  const bypass = !!document.getElementById('teacherAssignBypassClearance')?.checked;
  const supSelect = document.getElementById('teacherAssignSupervisorSelect');
  const selectedSupOpt = supSelect && supSelect.selectedIndex >= 0 ? supSelect.options[supSelect.selectedIndex] : null;
  const supVal = selectedSupOpt ? String(selectedSupOpt.value || '').trim() : '';

  const monSelect = document.getElementById('teacherAssignMonitorSelect');
  const selectedMonOpt = monSelect && monSelect.selectedIndex >= 0 ? monSelect.options[monSelect.selectedIndex] : null;
  const monVal = selectedMonOpt ? String(selectedMonOpt.value || '').trim() : '';

  let supervisorId = null;
  let supervisorUsername = null;
  let supervisorName = null;

  if (companyVal && supVal) {
    if (supVal === '__CONTACT__') {
      supervisorName = (selectedSupOpt.getAttribute('data-name') || '').trim();
    } else {
      supervisorId = selectedSupOpt.getAttribute('data-id') || supVal || null;
      supervisorUsername = selectedSupOpt.getAttribute('data-username') || null;
      supervisorName = selectedSupOpt.getAttribute('data-name') || null;
    }
  }

  if (!supVal || (!supervisorId && !supervisorName)) {
    showToast('Please select a workplace supervisor before deploying the student.', 'warning');
    if (supSelect && !supSelect.disabled) supSelect.focus();
    const submitBtn = document.getElementById('teacherConfirmPlacementBtn');
    if (submitBtn) {
      submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Confirm Placement';
    }
    window.updateTeacherAssignSubmitState();
    return;
  }

  let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser;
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
    showToast('No Teacher Monitor is assigned to this company. Assign a monitoring teacher in User Accounts first.', 'warning');
    if (monSelect && !monSelect.disabled) monSelect.focus();
    const submitBtn = document.getElementById('teacherConfirmPlacementBtn');
    if (submitBtn) {
      submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Confirm Placement';
    }
    window.updateTeacherAssignSubmitState();
    return;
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
        action: 'deploy',
        id: studentId || null,
        fullName: studentName,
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
      if (studentProfiles[studentName]) {
        if (!studentProfiles[studentName].profile) studentProfiles[studentName].profile = {};
        studentProfiles[studentName].profile.company = companyVal || 'Not assigned';
        studentProfiles[studentName].profile.supervisorId = supervisorId;
        studentProfiles[studentName].profile.supervisor_id = supervisorId;
        studentProfiles[studentName].profile.supervisorName = supervisorName;
        studentProfiles[studentName].profile.supervisor_name = supervisorName;
        studentProfiles[studentName].profile.supervisorUsername = supervisorUsername;
        studentProfiles[studentName].profile.supervisor_username = supervisorUsername;
        studentProfiles[studentName].profile.monitorId = monitorId;
        studentProfiles[studentName].profile.monitor_id = monitorId;
        studentProfiles[studentName].profile.monitorName = monitorName;
        studentProfiles[studentName].profile.monitor_name = monitorName;
        studentProfiles[studentName].profile.monitorUsername = monitorUsername;
        studentProfiles[studentName].profile.monitor_username = monitorUsername;
        studentProfiles[studentName].placementStatus = companyVal ? 'assigned' : 'unassigned';
      }
      Object.keys(studentProfiles).forEach(k => {
        if (k.toLowerCase().trim() === studentName.toLowerCase().trim()) {
          if (!studentProfiles[k].profile) studentProfiles[k].profile = {};
          studentProfiles[k].profile.company = companyVal || 'Not assigned';
          studentProfiles[k].profile.supervisorId = supervisorId;
          studentProfiles[k].profile.supervisor_id = supervisorId;
          studentProfiles[k].profile.supervisorName = supervisorName;
          studentProfiles[k].profile.supervisor_name = supervisorName;
          studentProfiles[k].profile.supervisorUsername = supervisorUsername;
          studentProfiles[k].profile.supervisor_username = supervisorUsername;
          studentProfiles[k].profile.monitorId = monitorId;
          studentProfiles[k].profile.monitor_id = monitorId;
          studentProfiles[k].profile.monitorName = monitorName;
          studentProfiles[k].profile.monitor_name = monitorName;
          studentProfiles[k].profile.monitorUsername = monitorUsername;
          studentProfiles[k].profile.monitor_username = monitorUsername;
          studentProfiles[k].placementStatus = companyVal ? 'assigned' : 'unassigned';
        }
      });

      if (Array.isArray(window.__teacherLiveStudents)) {
        const normTarget = String(studentName || '').toLowerCase().trim();
        const found = window.__teacherLiveStudents.find(s =>
          (studentId && (Number(s.id) === Number(studentId) || Number(s.user_id) === Number(studentId)))
          || (normTarget && String(s.full_name || s.name || '').toLowerCase().trim() === normTarget)
        );
        if (found) {
          found.company_assignment = companyVal || '';
          found.companyAssignment = companyVal || '';
          found.supervisor_id = supervisorId;
          found.supervisorId = supervisorId;
          found.supervisor_name = supervisorName;
          found.supervisorName = supervisorName;
          found.supervisor_username = supervisorUsername;
          found.supervisorUsername = supervisorUsername;
          found.monitor_id = monitorId;
          found.monitorId = monitorId;
          found.monitor_name = monitorName;
          found.monitorName = monitorName;
          found.monitor_username = monitorUsername;
          found.monitorUsername = monitorUsername;
          found.placement_status = companyVal ? 'assigned' : 'unassigned';
        }
      }

      try {
        notifyStudentDeployed({
          studentId: studentId || null,
          studentName: studentName,
          companyName: companyVal,
          supervisorId: supervisorId,
          supervisorName: supervisorName,
          supervisorUsername: supervisorUsername,
          monitorId: monitorId,
          monitorName: monitorName,
          monitorUsername: monitorUsername
        }, { username: teacherUser, role: teacherRole, id: teacherId, name: teacherName });
      } catch (ne) {}

      try {
        const capstoneUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
        let usersChanged = false;
        const normStudentName = String(studentName || '').toLowerCase().trim();
        capstoneUsers.forEach(u => {
          if (String(u.role || '').toLowerCase() !== 'student') return;
          const uName = String(u.fullName || u.full_name || '').toLowerCase().trim();
          if ((studentId && (u.student_id === studentId || u.studentProfileId === studentId)) || (normStudentName && uName === normStudentName)) {
            u.companyAssignment = companyVal || '';
            u.company_assignment = companyVal || '';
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
            usersChanged = true;
          }
        });
        if (usersChanged) {
          localStorage.setItem('capstone_users', JSON.stringify(capstoneUsers));
        }
      } catch (cuErr) {}

      try {
        const teacherKey = String(teacherUser || '').trim().toLowerCase();
        if (teacherKey) {
          localStorage.setItem(`capstone_teacher_synced_students_${teacherKey}`, JSON.stringify(studentProfiles));
        }
      } catch (e) {}

      const msg = companyVal 
        ? `Student assigned to ${companyVal}${supervisorName ? ` (Supervisor: ${supervisorName})` : ''}${monitorName ? ` (Monitor: ${monitorName})` : ''} successfully.` 
        : 'Student assignment cleared (Awaiting Placement).';
      showToast(msg, 'success');
      closeModal();

      window.dispatchEvent(new CustomEvent('teacher-data-updated'));
      if (typeof window.syncTeacherDataFromDatabase === 'function') {
        window.syncTeacherDataFromDatabase(activeTeacher, true);
      }
      if (typeof window.renderTeacherRosterTable === 'function') {
        window.renderTeacherRosterTable();
      }
      if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    } else {
      throw new Error(json?.error || 'Failed to update company assignment.');
    }
  } catch (err) {
    console.error('Error assigning company:', err);
    showToast(err.message || 'Error assigning company.', 'error');
    const submitBtn = document.getElementById('teacherConfirmPlacementBtn');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Confirm Placement';
    }
  }
};

window.openTeacherReassignAdviserModal = async function(explicitNames = null) {
  let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || null;
  if (!activeTeacher) {
    try { activeTeacher = JSON.parse(sessionStorage.getItem('user') || '{}'); } catch (e) { activeTeacher = {}; }
  }
  if (isMonitorRoleUser(activeTeacher)) {
    showToast('Only teacher advisers can reassign students to another adviser.', 'warning');
    return;
  }

  let targetNames = [];
  if (Array.isArray(explicitNames)) {
    targetNames = explicitNames.map(n => String(n || '').trim()).filter(Boolean);
  } else if (typeof explicitNames === 'string' && explicitNames.trim()) {
    targetNames = [explicitNames.trim()];
  } else if (typeof document !== 'undefined') {
    const checked = Array.from(document.querySelectorAll('#teacherMasterRosterTableBody .teacher-master-student-cb:checked, input.teacher-master-student-cb:checked, input.teacher-student-checkbox:checked'));
    targetNames = Array.from(new Set(checked.map(cb => String(cb.getAttribute('data-student-name') || cb.value || '').trim()).filter(Boolean)));
  }

  if (!targetNames.length) {
    showToast('Please select at least one student to reassign.', 'warning');
    return;
  }

  const selfId = Number(activeTeacher?.id || activeTeacher?.userId || activeTeacher?.dbId || 0);
  const selfUser = String(activeTeacher?.username || '').trim().toLowerCase();
  const selfName = String(activeTeacher?.displayName || activeTeacher?.fullName || activeTeacher?.full_name || '').trim().toLowerCase();

  let advisers = [];
  try {
    const authQs = `actorUsername=${encodeURIComponent(activeTeacher?.username || '')}&actorRole=${encodeURIComponent(activeTeacher?.role || 'teacher')}`;
    const res = await fetch(getApiEndpoint(`api/users.php?role=teacher,adviser&status=active&${authQs}`), { credentials: 'include' });
    const json = await res.json().catch(() => null);
    if (json && json.success && Array.isArray(json.data)) {
      advisers = json.data;
    }
  } catch (e) {}

  if (!advisers.length) {
    try {
      const cached = JSON.parse(localStorage.getItem('capstone_users') || '[]');
      if (Array.isArray(cached)) advisers = cached;
    } catch (e) {}
  }

  const eligibleAdvisers = advisers.filter((u) => {
    if (!u || typeof u !== 'object') return false;
    const role = String(u.role || '').trim().toLowerCase();
    const subRole = String(u.subRole || u.sub_role || '').trim().toLowerCase();
    const st = String(u.status || 'active').trim().toLowerCase();
    if (st !== 'active') return false;
    if (!['teacher', 'adviser', 'teacher_adviser', 'teacher adviser'].includes(role) || subRole === 'monitor') return false;
    const uid = Number(u.id || u.userId || 0);
    const uname = String(u.username || '').trim().toLowerCase();
    const fname = String(u.fullName || u.full_name || '').trim().toLowerCase();
    if ((selfId > 0 && uid === selfId) || (selfUser && uname === selfUser) || (!selfId && !selfUser && selfName && fname === selfName)) {
      return false;
    }
    return true;
  });

  const payloadStudents = targetNames.map((name) => {
    const entry = studentProfiles[name] || {};
    const prof = entry.profile || {};
    return {
      id: prof.id || prof.studentId || 0,
      userId: prof.userId || 0,
      fullName: prof.fullName || name,
      lrn: prof.lrn || '',
      username: entry.portalAccount?.username || prof.portalUsername || ''
    };
  });
  window.__pendingReassignAdviserStudents = payloadStudents;

  const isSingle = payloadStudents.length === 1;
  const studentListHtml = isSingle
    ? `<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px;">
        <div>
          <strong style="font-size:15px; color:#0f172a; display:block;">${sanitizeHTML(payloadStudents[0].fullName)}</strong>
          <span style="font-size:13px; color:#64748b;">${payloadStudents[0].lrn ? `LRN: ${sanitizeHTML(payloadStudents[0].lrn)}` : 'Student Intern'}</span>
        </div>
        <span class="teacher-badge info" style="font-size:12px;">1 Student</span>
      </div>`
    : `<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong style="font-size:14px; color:#0f172a;">Selected Students</strong>
          <span class="teacher-badge info" style="font-size:12px;">${payloadStudents.length} Students</span>
        </div>
        <div style="max-height:140px; overflow-y:auto; display:flex; flex-direction:column; gap:4px; font-size:13.5px; color:#334155;">
          ${payloadStudents.map((s, idx) => `<div>${idx + 1}. <strong>${sanitizeHTML(s.fullName)}</strong>${s.lrn ? ` <span style="color:#64748b;">(${sanitizeHTML(s.lrn)})</span>` : ''}</div>`).join('')}
        </div>
      </div>`;

  const optionsHtml = eligibleAdvisers.length
    ? eligibleAdvisers.map((adv) => {
        const advName = adv.fullName || adv.full_name || adv.username || 'Teacher Adviser';
        const metaParts = [adv.track || adv.strand || '', adv.sectionAssignment || adv.section || ''].filter(Boolean);
        const label = metaParts.length ? `${advName} (${metaParts.join(' - ')})` : `${advName} (@${adv.username})`;
        return `<option value="${Number(adv.id) || ''}" data-username="${sanitizeHTML(adv.username || '')}" data-name="${sanitizeHTML(advName)}">${sanitizeHTML(label)}</option>`;
      }).join('')
    : '';

  openModal(isSingle ? `Reassign Adviser — ${payloadStudents[0].fullName}` : `Reassign ${payloadStudents.length} Students to Another Adviser`, `
    <form id="teacherReassignAdviserForm" onsubmit="window.submitTeacherReassignAdviser(event)" style="display:flex; flex-direction:column; gap:16px; padding:4px 2px;">
      <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:12px 14px; display:flex; align-items:flex-start; gap:10px;">
        <i class="fa-solid fa-people-arrows" style="color:#2563eb; font-size:18px; margin-top:2px;"></i>
        <p style="margin:0; font-size:13.5px; color:#1e3a8a; line-height:1.45;">
          Transferring ${isSingle ? 'this student' : 'these students'} moves their roster entry, submitted documents, and DTR records to the newly selected Teacher Adviser. Once all students are reassigned, an administrator can safely delete an adviser account if needed.
        </p>
      </div>

      ${studentListHtml}

      <div style="display:flex; flex-direction:column; gap:6px;">
        <label for="teacherReassignAdviserSelect" style="font-size:14px; font-weight:700; color:#1e293b;">
          New Teacher Adviser <span style="color:#dc2626;">*</span>
        </label>
        <select id="teacherReassignAdviserSelect" class="form-input" required ${eligibleAdvisers.length ? '' : 'disabled'} style="padding:10px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:14.5px;">
          ${eligibleAdvisers.length
            ? `<option value="" disabled selected>-- Select Target Teacher Adviser --</option>${optionsHtml}`
            : '<option value="" disabled selected>-- No other active Teacher Advisers available --</option>'}
        </select>
        ${!eligibleAdvisers.length ? '<span style="font-size:12.5px; color:#dc2626;">Ask an administrator to create or activate another Teacher Adviser account first.</span>' : ''}
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; padding-top:10px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="teacherConfirmReassignAdviserBtn" class="btn btn-primary" ${eligibleAdvisers.length ? '' : 'disabled'} style="display:inline-flex; align-items:center; gap:6px; font-weight:700;">
          <i class="fa-solid fa-people-arrows"></i> Confirm Reassignment
        </button>
      </div>
    </form>
  `);
};

window.submitTeacherReassignAdviser = async function(event) {
  if (event && event.preventDefault) event.preventDefault();
  const selectEl = document.getElementById('teacherReassignAdviserSelect');
  const submitBtn = document.getElementById('teacherConfirmReassignAdviserBtn');
  const students = Array.isArray(window.__pendingReassignAdviserStudents) ? window.__pendingReassignAdviserStudents : [];
  if (!selectEl || !selectEl.value || !students.length) {
    showToast('Please select a target Teacher Adviser.', 'warning');
    return;
  }

  const chosenOpt = selectEl.options[selectEl.selectedIndex];
  const targetAdviserId = Number(selectEl.value) || 0;
  const targetAdviserUsername = chosenOpt?.getAttribute('data-username') || '';
  const targetAdviserName = chosenOpt?.getAttribute('data-name') || chosenOpt?.textContent || 'New Adviser';

  let activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || null;
  if (!activeTeacher) {
    try { activeTeacher = JSON.parse(sessionStorage.getItem('user') || '{}'); } catch (e) { activeTeacher = {}; }
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Reassigning...';
  }

  try {
    const res = await fetch(getApiEndpoint('api/students.php'), {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reassign_adviser',
        students,
        targetAdviserId,
        targetAdviserUsername,
        actorUsername: activeTeacher?.username || '',
        actorRole: activeTeacher?.role || 'teacher',
        actorId: activeTeacher?.id || activeTeacher?.userId || null
      })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || !json.success) {
      throw new Error(json?.error || `Failed to reassign adviser (HTTP ${res.status}).`);
    }

    const movedNamesLower = new Set(students.map(s => String(s.fullName || '').trim().toLowerCase()).filter(Boolean));
    for (const key of Object.keys(studentProfiles)) {
      if (movedNamesLower.has(String(key || '').trim().toLowerCase())) {
        delete studentProfiles[key];
      }
    }

    const teacherUserKey = String(activeTeacher?.username || '').trim().toLowerCase();
    if (teacherUserKey) {
      try {
        const cacheKey = `capstone_teacher_synced_students_${teacherUserKey}`;
        const cachedObj = JSON.parse(localStorage.getItem(cacheKey) || '{}');
        if (cachedObj && typeof cachedObj === 'object') {
          for (const k of Object.keys(cachedObj)) {
            if (movedNamesLower.has(String(k || '').trim().toLowerCase())) {
              delete cachedObj[k];
            }
          }
          localStorage.setItem(cacheKey, JSON.stringify(cachedObj));
        }
      } catch (e) {}
    }

    try {
      const cachedUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]');
      if (Array.isArray(cachedUsers)) {
        let changed = false;
        const newSec = json.data?.targetAdviser?.section || '';
        cachedUsers.forEach((u) => {
          const fn = String(u.fullName || u.full_name || '').trim().toLowerCase();
          if (movedNamesLower.has(fn)) {
            u.teacherId = targetAdviserId;
            u.teacher_id = targetAdviserId;
            u.teacherUsername = targetAdviserUsername;
            u.teacher_username = targetAdviserUsername;
            u.teacherName = targetAdviserName;
            u.teacher_name = targetAdviserName;
            if (newSec) {
              u.section = newSec;
              u.sectionAssignment = newSec;
            }
            changed = true;
          }
        });
        if (changed) localStorage.setItem('capstone_users', JSON.stringify(cachedUsers));
      }
    } catch (e) {}

    window.__pendingReassignAdviserStudents = [];
    const count = Number(json.data?.reassignedCount || students.length);
    showToast(`${count} student${count === 1 ? '' : 's'} reassigned to ${targetAdviserName}.`, 'success');
    closeModal();

    if (typeof window.clearTeacherMasterStudentSelection === 'function') {
      window.clearTeacherMasterStudentSelection();
    }
    window.dispatchEvent(new CustomEvent('teacher-data-updated'));
    if (typeof syncTeacherDataFromDatabase === 'function') {
      await syncTeacherDataFromDatabase(activeTeacher, true).catch(() => {});
    }
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    console.error('Error reassigning adviser:', err);
    showToast(err.message || 'Unable to reassign adviser.', 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-people-arrows"></i> Confirm Reassignment';
    }
  }
};

}
initTeacherStudentActions();

