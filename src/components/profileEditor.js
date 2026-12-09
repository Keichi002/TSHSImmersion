import { apiRequest } from '../storage/apiClient.js?v=20260921_v2';
import { avatarDataUri } from '../utils/icons.js?v=20260922_v1';
import {
  sanitizeHTML,
  showToast,
  openModal,
  closeModal,
  setSession,
  validateComplexPassword
} from '../utils/security.js?v=20261209_v32';
import { renderThemeSettingsCard } from '../utils/theme.js?v=20261205_v9';

const ADMIN_PROFILE_STORAGE_KEY = 'capstone_admin_profile';

function getActiveUserFallback(passedUser = null) {
  return passedUser || window.currentUser || window.__capstoneCurrentUser || null;
}

function getEffectiveRole(user) {
  const r = String(user?.role || '').toLowerCase().trim();
  const sr = String(user?.sub_role || user?.subRole || '').toLowerCase().trim();
  if (r === 'monitor' || sr === 'monitor') return 'monitor';
  return r || 'student';
}

function getRoleDisplayLabel(user) {
  const role = getEffectiveRole(user);
  if (role === 'admin') return 'System Administrator';
  if (role === 'monitor') return 'Teacher Monitor';
  if (role === 'teacher' || role === 'adviser') return 'Teacher Adviser';
  if (role === 'supervisor') return 'Industry Supervisor';
  return 'Student Intern';
}

function readLocalRoleProfile(user) {
  const role = getEffectiveRole(user);
  const uname = String(user?.username || '').toLowerCase().trim();
  if (!uname) return {};
  try {
    if (role === 'admin') {
      return JSON.parse(localStorage.getItem(ADMIN_PROFILE_STORAGE_KEY) || '{}') || {};
    }
    if (role === 'teacher' || role === 'adviser' || role === 'monitor') {
      return JSON.parse(localStorage.getItem(`capstone_teacher_profile_${uname}`) || '{}') || {};
    }
    if (role === 'supervisor') {
      return JSON.parse(localStorage.getItem(`capstone_supervisor_profile_${uname}`) || '{}') || {};
    }
    if (role === 'student') {
      return JSON.parse(localStorage.getItem(`capstone_student_profile_${uname}`) || '{}') || {};
    }
  } catch (e) {}
  return {};
}

function writeLocalRoleProfile(user, patch) {
  const role = getEffectiveRole(user);
  const uname = String(user?.username || '').toLowerCase().trim();
  if (!uname) return;
  try {
    const existing = readLocalRoleProfile(user);
    const merged = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    if (role === 'admin') {
      localStorage.setItem(ADMIN_PROFILE_STORAGE_KEY, JSON.stringify(merged));
    } else if (role === 'teacher' || role === 'adviser' || role === 'monitor') {
      localStorage.setItem(`capstone_teacher_profile_${uname}`, JSON.stringify(merged));
    } else if (role === 'supervisor') {
      localStorage.setItem(`capstone_supervisor_profile_${uname}`, JSON.stringify(merged));
    } else if (role === 'student') {
      localStorage.setItem(`capstone_student_profile_${uname}`, JSON.stringify(merged));
    }
  } catch (e) {}
}

function splitNameParts(user, savedLocal) {
  const suffixes = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V', 'PhD', 'MD'];
  let first = String(user?.firstName || user?.first_name || savedLocal?.firstName || '').trim();
  let middle = String(user?.middleName || user?.middle_name || savedLocal?.middleName || '').trim();
  let last = String(user?.lastName || user?.last_name || savedLocal?.lastName || '').trim();
  let suffix = String(user?.suffix || savedLocal?.suffix || '').trim();

  if (!first && !last) {
    const rawFull = String(
      savedLocal?.fullName ||
      user?.fullName ||
      user?.full_name ||
      user?.displayName ||
      user?.username ||
      ''
    ).trim();
    const parts = rawFull.split(/\s+/).filter(Boolean);
    if (parts.length > 0) {
      const maybeSuffix = parts[parts.length - 1];
      if (suffixes.some(s => s.replace('.', '').toLowerCase() === maybeSuffix.replace('.', '').toLowerCase())) {
        suffix = parts.pop() || '';
      }
      if (parts.length === 1) {
        first = parts[0];
      } else if (parts.length === 2) {
        first = parts[0];
        last = parts[1];
      } else if (parts.length >= 3) {
        first = parts[0];
        last = parts[parts.length - 1];
        middle = parts.slice(1, -1).join(' ');
      }
    }
  }
  return { first, middle, last, suffix: suffix || 'None' };
}

function resolveUserPhoto(user, savedLocal) {
  const role = getEffectiveRole(user);
  const candidates = role === 'student'
    ? [
        window.__studentLiveProfile?.photo,
        savedLocal?.photo,
        user?.photo,
        user?.config?.sections?.Profile?.photo,
        window.__studentLiveProfile?.face_photo,
        user?.face_photo,
        user?.facePhoto
      ]
    : [
        user?.photo,
        savedLocal?.photo,
        user?.config?.sections?.Profile?.photo
      ];

  for (const c of candidates) {
    if (typeof c === 'string' && c.trim() !== '' && !c.includes('TEST_') && (!c.startsWith('data:image') || c.length >= 100)) {
      return c;
    }
  }
  return '';
}

function parseMonitoredCompanies(user) {
  if (Array.isArray(user?.companyAssignments) && user.companyAssignments.length > 0) {
    return user.companyAssignments.filter(Boolean);
  }
  const raw = String(user?.companyAssignment || user?.company || '').trim();
  if (!raw || ['unassigned', 'not assigned', 'none', 'null'].includes(raw.toLowerCase())) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(x => String(x || '').trim()).filter(Boolean);
    } catch (e) {}
  }
  return [raw];
}

function compressAvatarImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        let width = img.width;
        let height = img.height;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => reject(new Error('Could not decode image.'));
      img.src = ev.target.result;
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function buildRoleAssignmentItems(user, role, savedLocal) {
  const esc = sanitizeHTML;
  if (role === 'admin') {
    const department = savedLocal?.department || user?.department || 'Senior High School Department';
    const office = savedLocal?.office || user?.office || 'Administration & Immersion Office';
    return [
      { label: 'Access Level', value: 'Full System Administrator' },
      { label: 'Department', value: esc(department) },
      { label: 'Office Location', value: esc(office) },
      { label: 'System Account ID', value: esc(String(user?.dbId || user?.id || '1')) }
    ];
  }
  if (role === 'teacher' || role === 'adviser' || role === 'monitor') {
    const department = savedLocal?.department || 'Senior High School Department';
    const track = user?.track || user?.strand || savedLocal?.track || 'Not Assigned';
    const section = user?.sectionAssignment || user?.section || user?.advisorySection || savedLocal?.section || 'Not Assigned';
    const hours = savedLocal?.consultationHours || 'Mon - Fri, 8:00 AM - 5:00 PM';
    const companies = parseMonitoredCompanies(user);
    const items = [
      { label: 'Faculty Role', value: role === 'monitor' ? 'Teacher Monitor' : 'Teacher Adviser' },
      { label: 'Department', value: esc(department) }
    ];
    if (role !== 'monitor') {
      items.push({ label: 'Track / Strand', value: esc(track) });
      items.push({ label: 'Advisory Section', value: esc(section) });
    }
    items.push({
      label: 'Monitored Companies',
      value: companies.length > 0 ? esc(companies.join(', ')) : 'None assigned'
    });
    items.push({ label: 'Consultation Hours', value: esc(hours) });
    return items;
  }
  if (role === 'supervisor') {
    const company = user?.companyAssignment || user?.company || user?.config?.sections?.['Dashboard Overview']?.welcome?.company || 'Partner Enterprise';
    const position = savedLocal?.position || user?.position || user?.contactPosition || 'Industry Work Immersion Supervisor';
    return [
      { label: 'Portal Role', value: 'Industry Supervisor' },
      { label: 'Host Partner Company', value: esc(company) },
      { label: 'Position / Designation', value: esc(position) },
      { label: 'System Account ID', value: esc(String(user?.dbId || user?.id || 'N/A')) }
    ];
  }
  const prof = user?.config?.sections?.Profile || {};
  return [
    { label: 'LRN', value: esc(prof.lrn || user?.lrn || 'Not set') },
    { label: 'Track / Strand', value: esc(prof.track || user?.track || 'Not set') },
    { label: 'Section', value: esc(prof.section || user?.section || 'Not set') },
    { label: 'Host Company', value: esc(prof.company || user?.companyAssignment || 'Not assigned yet') },
    { label: 'WI Coordinator', value: esc(prof.coordinator || prof.teacherAdviser || user?.teacherName || 'Not assigned yet') }
  ];
}

export function renderUnifiedProfilePage(passedUser, options = {}) {
  const currentUser = getActiveUserFallback(passedUser);
  if (!currentUser) return '';

  const role = getEffectiveRole(currentUser);
  const roleLabel = getRoleDisplayLabel(currentUser);
  const savedLocal = readLocalRoleProfile(currentUser);
  const names = splitNameParts(currentUser, savedLocal);
  const fullName = [names.first, names.middle, names.last, names.suffix !== 'None' ? names.suffix : ''].filter(Boolean).join(' ')
    || currentUser.displayName
    || currentUser.fullName
    || currentUser.username
    || 'User';
  const username = currentUser.username || '';
  const email = currentUser.email || savedLocal?.email || currentUser.config?.sections?.Profile?.email || '';
  const phone = currentUser.contactNumber || currentUser.contact_number || savedLocal?.phone || currentUser.config?.sections?.Profile?.contact || '';
  const currentPhoto = resolveUserPhoto(currentUser, savedLocal);
  const defaultAvatar = avatarDataUri(fullName, 160);
  const avatarSrc = currentPhoto || defaultAvatar;

  const isEditOpen = Boolean(window.__upfEditMode && window.__upfEditUser === username);
  window.__upfTempPhoto = currentPhoto;
  window.__upfResetToDefault = false;

  const isStudent = role === 'student';
  const isSupervisor = role === 'supervisor';
  const isFaculty = role === 'teacher' || role === 'adviser' || role === 'monitor';
  const isAdmin = role === 'admin';

  const departmentVal = savedLocal?.department || (isAdmin ? 'Senior High School Department' : 'Senior High School Department');
  const officeVal = savedLocal?.office || (isAdmin ? 'Administration & Immersion Office' : 'Senior High Building, Room 204');
  const hoursVal = savedLocal?.consultationHours || 'Monday - Friday, 8:00 AM - 5:00 PM';
  const positionVal = savedLocal?.position || currentUser?.position || 'Industry Work Immersion Supervisor';

  const subtitleText = isAdmin
    ? (savedLocal?.department || 'Tagoloan Senior High School — Portal Administration')
    : (isSupervisor
        ? (currentUser.companyAssignment || currentUser.company || 'Accredited Host Company')
        : (isStudent
            ? `${currentUser.track || currentUser.config?.sections?.Profile?.track || 'SHS'} • ${currentUser.section || currentUser.config?.sections?.Profile?.section || 'Grade 12'}`
            : `Tagoloan Senior High School • ${roleLabel}`));

  const roleDetails = buildRoleAssignmentItems(currentUser, role, savedLocal);

  const editFormExtraFields = isAdmin
    ? `
      <div class="upf-field">
        <label for="upfDepartment">Department</label>
        <input id="upfDepartment" name="department" type="text" class="upf-input" value="${sanitizeHTML(departmentVal)}" placeholder="e.g. Senior High School Department" />
      </div>
      <div class="upf-field">
        <label for="upfOffice">Office / Room</label>
        <input id="upfOffice" name="office" type="text" class="upf-input" value="${sanitizeHTML(officeVal)}" placeholder="e.g. Administration Office" />
      </div>
    `
    : (isFaculty
        ? `
      <div class="upf-field">
        <label for="upfDepartment">Department</label>
        <input id="upfDepartment" name="department" type="text" class="upf-input" value="${sanitizeHTML(departmentVal)}" placeholder="e.g. TVL / Academic Department" />
      </div>
      <div class="upf-field">
        <label for="upfConsultationHours">Consultation Hours</label>
        <input id="upfConsultationHours" name="consultationHours" type="text" class="upf-input" value="${sanitizeHTML(hoursVal)}" placeholder="e.g. Monday - Friday, 8:00 AM - 5:00 PM" />
      </div>
    `
        : (isSupervisor
            ? `
      <div class="upf-field upf-field-full">
        <label for="upfPosition">Position / Designation</label>
        <input id="upfPosition" name="position" type="text" class="upf-input" value="${sanitizeHTML(positionVal)}" placeholder="e.g. HR Manager / Site Supervisor" />
      </div>
    `
            : ''));

  const studentFaceQuickBtn = isStudent
    ? `<button type="button" class="upf-btn-secondary" onclick="if (window.studentEnrollFacialBiometrics) window.studentEnrollFacialBiometrics();">
         <i class="fa-solid fa-camera"></i> Register / Update Attendance Face
       </button>`
    : '';

  const html = `
    <div class="unified-profile-page" id="unifiedProfilePage">
      <!-- Full-Page Profile Hero Banner -->
      <section class="upf-hero">
        <div class="upf-hero-left">
          <div class="upf-avatar-wrap">
            <img id="upfHeroAvatar" src="${sanitizeHTML(avatarSrc)}" alt="${sanitizeHTML(fullName)}" onerror="this.onerror=null; this.src='${defaultAvatar}';" />
            <button type="button" class="upf-avatar-cam" onclick="window.upfOpenInlineEdit(true)" title="Edit profile & photo">
              <i class="fa-solid fa-camera"></i>
            </button>
          </div>
          <div class="upf-hero-info">
            <div class="upf-badge-row">
              <span class="upf-role-pill">${sanitizeHTML(roleLabel)}</span>
              <span class="upf-status-pill"><i class="fa-solid fa-circle-check"></i> Active</span>
            </div>
            <h3 id="upfHeroName">${sanitizeHTML(fullName)}</h3>
            <p class="upf-hero-sub">${sanitizeHTML(subtitleText)}</p>
          </div>
        </div>
        <div class="upf-hero-actions">
          <button type="button" id="upfEditProfileToggleBtn" class="upf-btn-primary" onclick="window.upfToggleInlineEdit()">
            <i class="fa-solid fa-user-pen"></i>
            <span>${isEditOpen ? 'Close Edit Form' : 'Edit Profile'}</span>
          </button>
          <button type="button" class="upf-btn-secondary" data-profile-action="change-password">
            <i class="fa-solid fa-key"></i>
            <span>Change Password</span>
          </button>
        </div>
      </section>

      <!-- Inline Edit Profile Form (Inside My Profile Page — No Pop-Out Modal) -->
      <section id="upfEditProfileCard" class="upf-card upf-edit-card ${isEditOpen ? '' : 'hidden'}">
        <div class="upf-card-head">
          <div>
            <h4><i class="fa-solid fa-user-pen"></i> Edit Profile Information</h4>
            <p>Update your personal details, contact channels, and profile photo directly on this page.</p>
          </div>
          <button type="button" class="upf-btn-ghost" onclick="window.upfToggleInlineEdit(false)">
            <i class="fa-solid fa-xmark"></i> Close
          </button>
        </div>

        <form id="upfEditProfileForm" class="upf-form" novalidate>
          <!-- Photo Uploader -->
          <div class="upf-photo-uploader">
            <div class="upf-photo-preview-box">
              <img id="upfEditPhotoPreview" src="${sanitizeHTML(avatarSrc)}" alt="Profile Preview" onerror="this.onerror=null; this.src='${defaultAvatar}';" />
            </div>
            <div class="upf-photo-controls">
              <label for="upfPhotoInput">Profile Picture</label>
              <div class="upf-photo-actions">
                <input type="file" id="upfPhotoInput" accept="image/*" class="upf-file-input" />
                <button type="button" id="upfResetPhotoBtn" class="upf-btn-secondary upf-btn-sm">
                  <i class="fa-solid fa-rotate-left"></i> Use Default Avatar
                </button>
                ${studentFaceQuickBtn}
              </div>
              <span class="upf-field-hint">Supported: PNG, JPG, JPEG, WEBP (max 4 MB). Automatically optimized on save.</span>
            </div>
          </div>

          <div class="upf-form-grid">
            <div class="upf-field">
              <label for="upfFirstName">First Name <span class="upf-req">*</span></label>
              <input id="upfFirstName" name="firstName" type="text" class="upf-input" value="${sanitizeHTML(names.first)}" placeholder="First name" required />
            </div>
            <div class="upf-field">
              <label for="upfMiddleName">Middle Name</label>
              <input id="upfMiddleName" name="middleName" type="text" class="upf-input" value="${sanitizeHTML(names.middle)}" placeholder="Optional" />
            </div>
            <div class="upf-field">
              <label for="upfLastName">Last Name <span class="upf-req">*</span></label>
              <input id="upfLastName" name="lastName" type="text" class="upf-input" value="${sanitizeHTML(names.last)}" placeholder="Last name" required />
            </div>
            <div class="upf-field">
              <label for="upfSuffix">Suffix</label>
              <select id="upfSuffix" name="suffix" class="upf-input">
                <option value="None" ${names.suffix === 'None' || !names.suffix ? 'selected' : ''}>None</option>
                <option value="Jr." ${names.suffix === 'Jr.' ? 'selected' : ''}>Jr.</option>
                <option value="Sr." ${names.suffix === 'Sr.' ? 'selected' : ''}>Sr.</option>
                <option value="II" ${names.suffix === 'II' ? 'selected' : ''}>II</option>
                <option value="III" ${names.suffix === 'III' ? 'selected' : ''}>III</option>
                <option value="IV" ${names.suffix === 'IV' ? 'selected' : ''}>IV</option>
                <option value="V" ${names.suffix === 'V' ? 'selected' : ''}>V</option>
              </select>
            </div>
            <div class="upf-field">
              <label for="upfEmail">Email Address <span class="upf-req">*</span></label>
              <input id="upfEmail" name="email" type="email" class="upf-input" value="${sanitizeHTML(email)}" placeholder="name@domain.com" required />
            </div>
            <div class="upf-field">
              <label for="upfPhone">Contact Number</label>
              <input id="upfPhone" name="contactNumber" type="tel" class="upf-input" value="${sanitizeHTML(phone)}" placeholder="e.g. 09171234567" />
            </div>
            ${editFormExtraFields}
          </div>

          <div class="upf-form-footer">
            <button type="button" class="upf-btn-secondary" onclick="window.upfToggleInlineEdit(false)">Cancel</button>
            <button type="submit" id="upfSaveBtn" class="upf-btn-primary">
              <i class="fa-solid fa-floppy-disk"></i> Save Profile Changes
            </button>
          </div>
        </form>
      </section>

      <!-- Account & Role Information Cards -->
      <div class="upf-grid">
        <section class="upf-card">
          <div class="upf-card-head">
            <h4><i class="fa-solid fa-id-card"></i> Account Information</h4>
            <span class="upf-chip">Personal Details</span>
          </div>
          <div class="upf-kv-list">
            <div class="upf-kv-row"><span>Full Name</span><strong>${sanitizeHTML(fullName)}</strong></div>
            <div class="upf-kv-row"><span>Username</span><strong>${sanitizeHTML(username || '—')}</strong></div>
            <div class="upf-kv-row"><span>Email Address</span><strong>${sanitizeHTML(email || 'Not specified')}</strong></div>
            <div class="upf-kv-row"><span>Contact Number</span><strong>${sanitizeHTML(phone || 'Not specified')}</strong></div>
            <div class="upf-kv-row"><span>Account Status</span><strong class="upf-text-success">Active</strong></div>
          </div>
        </section>

        <section class="upf-card">
          <div class="upf-card-head">
            <h4><i class="fa-solid fa-briefcase"></i> Role &amp; Assignment Details</h4>
            <span class="upf-chip">${sanitizeHTML(roleLabel)}</span>
          </div>
          <div class="upf-kv-list">
            ${roleDetails.map(d => `<div class="upf-kv-row"><span>${d.label}</span><strong>${d.value}</strong></div>`).join('')}
          </div>
        </section>
      </div>

      ${options.extraHtml || ''}

      ${options.includeThemeCard !== false ? renderThemeSettingsCard({ cardClass: 'upf-card upf-theme-card' }) : ''}
    </div>
  `;

  if (typeof window !== 'undefined') {
    setTimeout(() => {
      bindUnifiedProfileEvents(currentUser, defaultAvatar);
    }, 10);
  }

  return html;
}

function bindUnifiedProfileEvents(currentUser, defaultAvatar) {
  const card = document.getElementById('upfEditProfileCard');
  const toggleBtn = document.getElementById('upfEditProfileToggleBtn');
  const form = document.getElementById('upfEditProfileForm');
  const photoInput = document.getElementById('upfPhotoInput');
  const photoPreview = document.getElementById('upfEditPhotoPreview');
  const resetPhotoBtn = document.getElementById('upfResetPhotoBtn');

  window.upfToggleInlineEdit = function (forceState = null) {
    if (!card) return;
    const shouldOpen = forceState !== null ? Boolean(forceState) : card.classList.contains('hidden');
    card.classList.toggle('hidden', !shouldOpen);
    window.__upfEditMode = shouldOpen;
    window.__upfEditUser = currentUser?.username || '';
    if (toggleBtn) {
      toggleBtn.innerHTML = shouldOpen
        ? '<i class="fa-solid fa-xmark"></i><span>Close Edit Form</span>'
        : '<i class="fa-solid fa-user-pen"></i><span>Edit Profile</span>';
    }
    if (shouldOpen) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  window.upfOpenInlineEdit = function (focusPhoto = false) {
    window.upfToggleInlineEdit(true);
    if (focusPhoto && photoInput) {
      setTimeout(() => photoInput.focus(), 180);
    }
  };

  if (photoInput && photoInput.dataset.bound !== '1') {
    photoInput.dataset.bound = '1';
    photoInput.addEventListener('change', async function () {
      const file = this.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        showToast('Please select a valid image file (PNG, JPG, JPEG, WEBP).', 'warning');
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        showToast('Image is too large. Maximum size is 4 MB.', 'warning');
        return;
      }
      try {
        const compressed = await compressAvatarImage(file);
        window.__upfTempPhoto = compressed;
        window.__upfResetToDefault = false;
        if (photoPreview) photoPreview.src = compressed;
      } catch (e) {
        showToast('Unable to process the selected image.', 'error');
      }
    });
  }

  if (resetPhotoBtn && resetPhotoBtn.dataset.bound !== '1') {
    resetPhotoBtn.dataset.bound = '1';
    resetPhotoBtn.addEventListener('click', () => {
      window.__upfTempPhoto = '';
      window.__upfResetToDefault = true;
      if (photoPreview) photoPreview.src = defaultAvatar;
      if (photoInput) photoInput.value = '';
    });
  }

  if (form && form.dataset.bound !== '1') {
    form.dataset.bound = '1';
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const firstName = document.getElementById('upfFirstName')?.value.trim() || '';
      const middleName = document.getElementById('upfMiddleName')?.value.trim() || '';
      const lastName = document.getElementById('upfLastName')?.value.trim() || '';
      const rawSuffix = document.getElementById('upfSuffix')?.value.trim() || '';
      const suffix = rawSuffix === 'None' ? '' : rawSuffix;
      const email = document.getElementById('upfEmail')?.value.trim() || '';
      const contactNumber = document.getElementById('upfPhone')?.value.trim() || '';
      const department = document.getElementById('upfDepartment')?.value.trim() || '';
      const office = document.getElementById('upfOffice')?.value.trim() || '';
      const consultationHours = document.getElementById('upfConsultationHours')?.value.trim() || '';
      const position = document.getElementById('upfPosition')?.value.trim() || '';

      if (!firstName || !lastName) {
        showToast('First name and last name are required.', 'warning');
        return;
      }
      if (/\d/.test(firstName) || /\d/.test(middleName) || /\d/.test(lastName)) {
        showToast('Names cannot contain numbers.', 'warning');
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Please enter a valid email address.', 'warning');
        return;
      }

      const fullName = [firstName, middleName, lastName, suffix].filter(Boolean).join(' ');
      const saveBtn = document.getElementById('upfSaveBtn');
      const prevBtnHtml = saveBtn ? saveBtn.innerHTML : '';
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      const actorUsername = currentUser?.username || '';
      const actorRole = getEffectiveRole(currentUser);
      const actorId = currentUser?.dbId || currentUser?.id || '';
      const targetKey = actorId || actorUsername;

      const bodyPayload = {
        firstName,
        middleName,
        lastName,
        suffix,
        fullName,
        email,
        contactNumber,
        actorUsername,
        actorRole,
        actorId
      };
      if (window.__upfResetToDefault) {
        bodyPayload.photo = '__CLEAR__';
      } else if (window.__upfTempPhoto && window.__upfTempPhoto !== resolveUserPhoto(currentUser, readLocalRoleProfile(currentUser))) {
        bodyPayload.photo = window.__upfTempPhoto;
      }

      try {
        const qs = new URLSearchParams();
        if (actorId) qs.set('id', String(actorId));
        else qs.set('username', actorUsername);
        qs.set('actorUsername', actorUsername);
        qs.set('actorRole', actorRole);
        if (actorId) qs.set('actorId', String(actorId));

        const res = await apiRequest(`api/users.php?${qs.toString()}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Actor-Username': actorUsername,
            'X-Actor-Role': actorRole
          },
          body: JSON.stringify(bodyPayload)
        });

        if (!res || !res.success) {
          throw new Error(res?.error || res?.message || 'Unable to save profile changes.');
        }

        const updatedRecord = res.data || {};
        const finalPhoto = window.__upfResetToDefault
          ? ''
          : (updatedRecord.photo || window.__upfTempPhoto || '');

        writeLocalRoleProfile(currentUser, {
          firstName,
          middleName,
          lastName,
          suffix: rawSuffix,
          fullName,
          email,
          phone: contactNumber,
          contact: contactNumber,
          ...(department ? { department } : {}),
          ...(office ? { office } : {}),
          ...(consultationHours ? { consultationHours } : {}),
          ...(position ? { position } : {}),
          photo: finalPhoto
        });

        Object.assign(currentUser, {
          firstName: updatedRecord.firstName ?? firstName,
          middleName: updatedRecord.middleName ?? middleName,
          lastName: updatedRecord.lastName ?? lastName,
          suffix: updatedRecord.suffix ?? suffix,
          fullName: updatedRecord.fullName || fullName,
          displayName: updatedRecord.fullName || fullName,
          email: updatedRecord.email || email,
          contactNumber: updatedRecord.contactNumber ?? contactNumber,
          contact_number: updatedRecord.contactNumber ?? contactNumber,
          photo: finalPhoto
        });
        if (currentUser.config?.sections?.Profile) {
          Object.assign(currentUser.config.sections.Profile, {
            firstName: currentUser.firstName,
            middleName: currentUser.middleName,
            lastName: currentUser.lastName,
            suffix: currentUser.suffix,
            fullName: currentUser.fullName,
            name: currentUser.fullName,
            email: currentUser.email,
            contact: currentUser.contactNumber,
            phone: currentUser.contactNumber,
            photo: finalPhoto
          });
        }
        if (window.currentUser && window.currentUser !== currentUser) {
          Object.assign(window.currentUser, currentUser);
        }
        if (actorRole === 'student') {
          if (window.__studentLiveProfile) {
            window.__studentLiveProfile.full_name = currentUser.fullName;
            window.__studentLiveProfile.fullName = currentUser.fullName;
            window.__studentLiveProfile.first_name = currentUser.firstName || '';
            window.__studentLiveProfile.firstName = currentUser.firstName || '';
            window.__studentLiveProfile.middle_name = currentUser.middleName || '';
            window.__studentLiveProfile.middleName = currentUser.middleName || '';
            window.__studentLiveProfile.last_name = currentUser.lastName || '';
            window.__studentLiveProfile.lastName = currentUser.lastName || '';
            window.__studentLiveProfile.suffix = currentUser.suffix || '';
            window.__studentLiveProfile.email = currentUser.email;
            window.__studentLiveProfile.contact_number = currentUser.contactNumber;
            window.__studentLiveProfile.photo = finalPhoto;
          }
          // Invalidate cached Student Info Sheet prefill/data so next open reflects updated Profile details immediately
          window.__studentInfoSheetPrefill = null;
          window.__studentInfoSheetData = null;
        }
        try {
          setSession('user', currentUser);
        } catch (err) {}

        window.__upfEditMode = false;
        if (typeof window.renderProfileMenu === 'function') {
          window.renderProfileMenu();
        }
        if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
        showToast('Profile updated successfully!', 'success');
      } catch (err) {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = prevBtnHtml;
        }
        showToast(err.message || 'Unable to save profile changes.', 'error');
      }
    });
  }
}

export function openUnifiedChangePasswordModal(passedUser = null) {
  const activeUser = getActiveUserFallback(passedUser);
  if (!activeUser || !activeUser.username) {
    showToast('Please log in to change your password.', 'warning');
    return;
  }

  openModal('Change Password', `
    <div class="upf-pw-modal-body">
      <p class="upf-pw-modal-sub">Update the password used to sign in to your account (<strong>${sanitizeHTML(activeUser.username)}</strong>).</p>
      <form id="unifiedChangePasswordForm" class="upf-pw-form" novalidate>
        <div class="upf-field">
          <label for="upfCurrentPassword">Current Password</label>
          <div class="upf-pw-input-wrap">
            <input id="upfCurrentPassword" name="currentPassword" type="password" class="upf-input" placeholder="Enter current password" required autocomplete="current-password" />
            <button type="button" class="upf-pw-eye" data-target="upfCurrentPassword" aria-label="Show password"><i class="fa-solid fa-eye"></i></button>
          </div>
        </div>
        <div class="upf-field">
          <label for="upfNewPassword">New Password</label>
          <div class="upf-pw-input-wrap">
            <input id="upfNewPassword" name="newPassword" type="password" minlength="4" class="upf-input" placeholder="Minimum 4 characters" required autocomplete="new-password" />
            <button type="button" class="upf-pw-eye" data-target="upfNewPassword" aria-label="Show password"><i class="fa-solid fa-eye"></i></button>
          </div>
        </div>
        <div class="upf-field">
          <label for="upfConfirmPassword">Confirm New Password</label>
          <div class="upf-pw-input-wrap">
            <input id="upfConfirmPassword" name="confirmPassword" type="password" minlength="4" class="upf-input" placeholder="Re-enter new password" required autocomplete="new-password" />
            <button type="button" class="upf-pw-eye" data-target="upfConfirmPassword" aria-label="Show password"><i class="fa-solid fa-eye"></i></button>
          </div>
        </div>
        <div class="upf-field-hint">Must be at least 4 characters.</div>
        <div class="upf-form-footer">
          <button type="button" class="upf-btn-secondary" data-upf-pw-cancel>Cancel</button>
          <button type="submit" id="upfSavePasswordBtn" class="upf-btn-primary">
            <i class="fa-solid fa-key"></i> Update Password
          </button>
        </div>
      </form>
    </div>
  `, () => {
    document.querySelector('[data-upf-pw-cancel]')?.addEventListener('click', closeModal);
    document.querySelectorAll('#unifiedChangePasswordForm .upf-pw-eye').forEach((eyeBtn) => {
      eyeBtn.addEventListener('click', () => {
        const input = document.getElementById(eyeBtn.dataset.target);
        if (!input) return;
        const hidden = input.type === 'password';
        input.type = hidden ? 'text' : 'password';
        eyeBtn.innerHTML = hidden ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
        eyeBtn.setAttribute('aria-label', hidden ? 'Hide password' : 'Show password');
      });
    });

    document.getElementById('unifiedChangePasswordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentPassword = document.getElementById('upfCurrentPassword')?.value.trim() || '';
      const newPassword = document.getElementById('upfNewPassword')?.value.trim() || '';
      const confirmPassword = document.getElementById('upfConfirmPassword')?.value.trim() || '';

      if (!currentPassword || !newPassword || !confirmPassword) {
        showToast('All password fields are required.', 'warning');
        return;
      }
      const pwError = validateComplexPassword(newPassword);
      if (pwError) {
        showToast(pwError, 'warning');
        return;
      }
      if (newPassword !== confirmPassword) {
        showToast('New password and confirmation do not match.', 'warning');
        return;
      }

      const submitBtn = document.getElementById('upfSavePasswordBtn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';
      }

      try {
        const actorUsername = activeUser.username || '';
        const actorRole = getEffectiveRole(activeUser);
        const actorId = activeUser.dbId || activeUser.id || '';

        const qs = new URLSearchParams();
        if (actorId) qs.set('id', String(actorId));
        else qs.set('username', actorUsername);
        qs.set('actorUsername', actorUsername);
        qs.set('actorRole', actorRole);
        if (actorId) qs.set('actorId', String(actorId));

        const json = await apiRequest(`api/users.php?${qs.toString()}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Actor-Username': actorUsername,
            'X-Actor-Role': actorRole
          },
          body: JSON.stringify({
            password: newPassword,
            currentPassword,
            actorUsername,
            actorRole,
            actorId
          })
        });

        if (json && json.success) {
          delete activeUser.password;
          try { setSession('user', activeUser); } catch (err) {}
          closeModal();
          showToast('Password updated successfully in the database.', 'success');
        } else {
          throw new Error(json?.error || json?.message || 'Unable to update password.');
        }
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-key"></i> Update Password';
        }
        showToast(err.message || 'Unable to update password.', 'error');
      }
    });
  });
}
