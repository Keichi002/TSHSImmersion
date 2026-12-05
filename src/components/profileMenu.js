import { avatarDataUri } from '../utils/icons.js?v=20260922_v1';
import { showToast, openModal, closeModal, sanitizeHTML, setSession, validateComplexPassword } from '../utils/security.js?v=20260922_v1';

let currentUser = null;
export function setProfileMenuUser(u) { currentUser = u; }
function getUser() { return currentUser || window.currentUser || null; }
function navigateToSection(sec) { if (typeof window.navigateToSection === 'function') window.navigateToSection(sec); }
function handleLogout() { if (typeof window.handleLogout === 'function') window.handleLogout(); }


let isProfileMenuOpen = false;
let profileMenuInitialized = false;
const ADMIN_PROFILE_STORAGE_KEY = 'capstone_admin_profile';

function getAdminProfile() {
  try {
    const saved = localStorage.getItem(ADMIN_PROFILE_STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return {
    firstName: '',
    lastName: '',
    email: currentUser?.email || '',
    phone: '0917-000-9090',
    department: 'Senior High School Department',
    createdAt: '2026-06-01T08:00:00'
  };
}

function saveAdminProfile(profile) {
  localStorage.setItem(ADMIN_PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

function openProfileMenu() {
  const dropdown = document.getElementById('profileMenuDropdown');
  const btn = document.getElementById('profileMenuBtn');
  if (!dropdown) return;
  isProfileMenuOpen = true;
  dropdown.classList.remove('hidden');
  dropdown.classList.add('is-open');
  if (btn) btn.setAttribute('aria-expanded', 'true');
}

function closeProfileMenu() {
  const dropdown = document.getElementById('profileMenuDropdown');
  const btn = document.getElementById('profileMenuBtn');
  if (!dropdown) return;
  isProfileMenuOpen = false;
  dropdown.classList.remove('is-open');
  dropdown.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleProfileMenu() {
  const dropdown = document.getElementById('profileMenuDropdown');
  const isOpen = isProfileMenuOpen || (dropdown && dropdown.classList.contains('is-open') && !dropdown.classList.contains('hidden'));
  if (isOpen) {
    closeProfileMenu();
  } else {
    openProfileMenu();
  }
}

function renderProfileMenu() {
  const activeUser = currentUser || window.currentUser;
  if (!activeUser) return;
  const profile = getAdminProfile();
  const fullName = activeUser.displayName || profile.firstName + ' ' + profile.lastName || activeUser.username;
  const rawRoleLabel = activeUser.config?.name || (activeUser.role === 'student' ? 'Student' : 'Administrator');
  const roleLabel = (rawRoleLabel === 'Student Intern' || activeUser.role === 'student') ? 'Student' : rawRoleLabel;
  const avatarImg = document.getElementById('profileMenuAvatarImg');
  const avatarImgLg = document.getElementById('profileMenuAvatarLg');
  const nameEl = document.getElementById('profileMenuName');
  const roleEl = document.getElementById('profileMenuRole');
  const fullNameEl = document.getElementById('profileMenuFullName');
  const roleBadgeEl = document.getElementById('profileMenuRoleBadge');

  if (nameEl) nameEl.textContent = fullName;
  if (roleEl) roleEl.textContent = roleLabel;
  if (fullNameEl) fullNameEl.textContent = fullName;
  if (roleBadgeEl) roleBadgeEl.textContent = roleLabel;

  
  
  let customPhoto = activeUser.photo || activeUser.config?.sections?.Profile?.photo || '';
  if (customPhoto && (customPhoto.includes('TEST_') || (customPhoto.startsWith('data:image') && customPhoto.length < 100))) {
    customPhoto = '';
  }
  if (!customPhoto && activeUser.username) {
    try {
      if (activeUser.role === 'admin') {
        const saved = localStorage.getItem(ADMIN_PROFILE_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.photo && (!parsed.photo.startsWith('data:image') || parsed.photo.length >= 100)) {
            customPhoto = parsed.photo;
          }
        }
      } else if (activeUser.role === 'teacher') {
        const saved = localStorage.getItem(`capstone_teacher_profile_${activeUser.username}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.photo && (!parsed.photo.startsWith('data:image') || parsed.photo.length >= 100)) {
            customPhoto = parsed.photo;
          }
        }
      } else if (activeUser.role === 'student') {
        const saved = localStorage.getItem(`capstone_student_profile_${activeUser.username}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.photo && !parsed.photo.includes('TEST_') && (!parsed.photo.startsWith('data:image') || parsed.photo.length >= 100)) {
            customPhoto = parsed.photo;
          } else if (parsed?.photo && parsed.photo.includes('TEST_')) {
            localStorage.removeItem(`capstone_student_profile_${activeUser.username}`);
          }
        }
      }
    } catch (e) {}
  }

  const uname = String(activeUser.username || '').trim().toLowerCase();
  const liveProfMatches = window.__studentLiveProfile && (
    (window.__studentLiveProfile.portal_username && String(window.__studentLiveProfile.portal_username).toLowerCase() === uname) ||
    (window.__studentLiveProfile.user_id && Number(window.__studentLiveProfile.user_id) === Number(activeUser.id)) ||
    (window.__studentLiveProfile.id && Number(window.__studentLiveProfile.id) === Number(activeUser.studentProfileId)) ||
    (window.__studentLiveProfile.email && activeUser.email && String(window.__studentLiveProfile.email).toLowerCase() === String(activeUser.email).toLowerCase())
  );
  let facePhotoFallback = '';
  if (activeUser.role === 'student') {
    if (liveProfMatches) {
      if (!window.__studentLiveProfile?.photo && !window.__studentLiveProfile?.face_photo) {
        customPhoto = '';
        facePhotoFallback = '';
      } else {
        customPhoto = window.__studentLiveProfile?.photo || '';
        facePhotoFallback = window.__studentLiveProfile?.face_photo || '';
      }
    } else {
      facePhotoFallback = activeUser.face_photo || activeUser.facePhoto || '';
    }
  }

  const defaultAvatarSm = avatarDataUri(fullName, 80);
  const defaultAvatarLg = avatarDataUri(fullName, 120);
  const avatarUri = customPhoto || facePhotoFallback || defaultAvatarSm;
  if (avatarImg) {
    avatarImg.src = avatarUri;
    avatarImg.onerror = function() { this.onerror = null; this.src = defaultAvatarSm; };
    avatarImg.style.objectFit = 'cover';
  }
  if (avatarImgLg) {
    avatarImgLg.src = customPhoto || facePhotoFallback || defaultAvatarLg;
    avatarImgLg.onerror = function() { this.onerror = null; this.src = defaultAvatarLg; };
    avatarImgLg.style.objectFit = 'cover';
  }

  const editProfileBtn = document.querySelector('[data-profile-action="edit-profile"]');
  const changePasswordBtn = document.querySelector('[data-profile-action="change-password"]');
  if (editProfileBtn) {
    editProfileBtn.classList.remove('hidden');
    editProfileBtn.style.display = '';
  }
  if (changePasswordBtn) {
    changePasswordBtn.classList.remove('hidden');
    changePasswordBtn.style.display = '';
  }
}

window.renderProfileMenu = renderProfileMenu;

function initProfileMenu() {
  const btn = document.getElementById('profileMenuBtn');
  if (btn && !btn.__profileMenuBound) {
    btn.__profileMenuBound = true;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleProfileMenu();
    });
  }

  if (profileMenuInitialized) return;

  document.addEventListener('click', (event) => {
    if (event.target.closest('#profileMenuBtn')) return;
    const actionBtn = event.target.closest('[data-profile-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.profileAction;
      handleProfileAction(action);
      return;
    }
    const shell = document.getElementById('profileMenuShell');
    if (!shell || shell.contains(event.target)) return;
    closeProfileMenu();
  });

  profileMenuInitialized = true;
}

window.toggleProfileMenu = toggleProfileMenu;
window.openProfileMenu = openProfileMenu;
window.closeProfileMenu = closeProfileMenu;
window.initProfileMenu = initProfileMenu;

function handleProfileAction(action) {
  closeProfileMenu();

  switch (action) {
    case 'my-profile': {
      navigateToSection('Profile');
      break;
    }
    case 'edit-profile': {
      if (currentUser?.role === 'student' && window.showStudentEditProfileModal) {
        window.showStudentEditProfileModal();
        break;
      }
      if (currentUser?.role === 'teacher' && window.showTeacherEditProfile) {
        window.showTeacherEditProfile();
        break;
      }
      const profile = getAdminProfile();
      const parts = String(currentUser.displayName || '').split(' ');
      let tempAdminPhoto = currentUser.photo || profile.photo || '';
      const currentAvatarUri = tempAdminPhoto || avatarDataUri(currentUser.displayName || 'System Administrator', 140);

      openModal('Edit Profile', `
        <div class="admin-modal-body">
          <h4>Edit Profile</h4>
          <p>Update your account information and profile picture.</p>
          <form id="adminEditProfileForm" class="admin-form" novalidate>
            <!-- Profile Photo Upload -->
            <div style="display:flex; align-items:center; gap:16px; background:#f8fafc; padding:12px 14px; border-radius:10px; border:1px solid #e2e8f0; margin-bottom:14px;">
              <div style="position:relative; width:64px; height:64px; border-radius:50%; overflow:hidden; border:2px solid #182f4c; flex-shrink:0; background:#e2e8f0; display:flex; align-items:center; justify-content:center;">
                <img id="adminEditAvatarPreview" src="${sanitizeHTML(currentAvatarUri)}" alt="Avatar Preview" style="width:100%; height:100%; object-fit:cover;" />
              </div>
              <div style="flex:1;">
                <label style="font-weight:600; font-size:14px; margin-bottom:4px; display:block; color:#1e293b;">Change Profile Photo</label>
                <input type="file" id="adminProfilePhotoFileInput" accept="image/*" class="form-input" style="font-size:13.5px; padding:4px 6px;" />
                <div style="margin-top:4px;">
                  <button type="button" class="btn btn-secondary btn-small" id="adminResetPhotoBtn" style="font-size:12.5px; padding:2px 8px;">
                    <i class="fa-solid fa-rotate-left"></i> Default Avatar
                  </button>
                </div>
              </div>
            </div>

            <label><span>First name</span><input name="firstName" type="text" value="${sanitizeHTML(profile.firstName || parts[0] || '')}" required /></label>
            <label><span>Last name</span><input name="lastName" type="text" value="${sanitizeHTML(profile.lastName || parts.slice(1).join(' ') || '')}" required /></label>
            <label><span>Email</span><input name="email" type="email" value="${sanitizeHTML(profile.email || currentUser.email || '')}" required /></label>
            <label><span>Phone</span><input name="phone" type="tel" value="${sanitizeHTML(profile.phone || '0917-000-9090')}" /></label>
            <div class="admin-action-row">
              <button class="admin-btn admin-btn-primary" type="submit">Save Changes</button>
              <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
            </div>
          </form>
        </div>
      `, () => {
        document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);

        const photoInput = document.getElementById('adminProfilePhotoFileInput');
        const photoPreview = document.getElementById('adminEditAvatarPreview');
        const resetPhotoBtn = document.getElementById('adminResetPhotoBtn');

        if (photoInput) {
          photoInput.addEventListener('change', function() {
            const file = this.files?.[0];
            if (!file) return;
            if (!file.type.startsWith('image/')) {
              showToast('Please select a valid image file (PNG, JPG, JPEG).', 'warning');
              return;
            }
            if (file.size > 4 * 1024 * 1024) {
              showToast('Image is too large. Max 4MB.', 'warning');
              return;
            }
            const reader = new FileReader();
            reader.onload = function(e) {
              const base64 = e.target.result;
              const img = new Image();
              img.onload = function() {
                const canvas = document.createElement('canvas');
                const maxDim = 320;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                  if (width > maxDim) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                  }
                } else {
                  if (height > maxDim) {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                  }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const compressed = canvas.toDataURL('image/jpeg', 0.85);
                tempAdminPhoto = compressed;
                if (photoPreview) photoPreview.src = compressed;
              };
              img.src = base64;
            };
            reader.readAsDataURL(file);
          });
        }

        if (resetPhotoBtn) {
          resetPhotoBtn.addEventListener('click', () => {
            tempAdminPhoto = '';
            if (photoPreview) {
              photoPreview.src = avatarDataUri(currentUser.displayName || 'System Administrator', 140);
            }
          });
        }

        document.getElementById('adminEditProfileForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.target;
          const firstName = form.firstName.value.trim();
          const lastName = form.lastName.value.trim();
          const email = form.email.value.trim();
          const phone = form.phone.value.trim();

          if (!firstName || !lastName) {
            showToast('First and last name are required.', 'warning');
            return;
          }
          if (!email) {
            showToast('Email is required.', 'warning');
            return;
          }

          const fullName = firstName + ' ' + lastName;
          const newProfile = { ...profile, firstName, lastName, email, phone, photo: tempAdminPhoto };
          saveAdminProfile(newProfile);

          currentUser.displayName = fullName;
          currentUser.fullName = fullName;
          currentUser.email = email;
          currentUser.photo = tempAdminPhoto;

          try {
            await fetch(`api/users.php?username=${encodeURIComponent(currentUser.username || 'admin')}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fullName,
                email,
                contactNumber: phone,
                photo: tempAdminPhoto || ''
              })
            });
          } catch (err) {}

          renderProfileMenu();
          closeModal();
          showToast('Admin profile updated and synchronized with database.', 'success');
        });
      });
      break;
    }
    case 'change-password': {
      const activeUser = currentUser || window.currentUser;
      if (!activeUser || !activeUser.username) {
        showToast('Please log in to change your password.', 'warning');
        break;
      }
      openModal('Change Password', `
        <div class="admin-modal-body">
          <h4>Change Password</h4>
          <p>Update your password used to log into the Work Immersion portal.</p>
          <form id="adminChangePasswordForm" class="admin-form" novalidate>
            <label><span>Current Password</span><input name="currentPassword" type="password" placeholder="Enter current password" required /></label>
            <label><span>New Password</span><input name="newPassword" type="password" minlength="8" placeholder="Enter new complex password (min 8 chars)" required /></label>
            <label><span>Confirm New Password</span><input name="confirmPassword" type="password" minlength="8" placeholder="Re-enter new password" required /></label>
            <div class="admin-field-hint">Must be at least 8 characters with uppercase, lowercase, a number, and a special character. Confirmation must match.</div>
            <div class="admin-action-row">
              <button class="admin-btn admin-btn-primary" type="submit">Update Password</button>
              <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
            </div>
          </form>
        </div>
      `, () => {
        document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
        document.getElementById('adminChangePasswordForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.target;
          const currentPassword = form.currentPassword.value.trim();
          const newPassword = form.newPassword.value.trim();
          const confirmPassword = form.confirmPassword.value.trim();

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

          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';
          }

          try {
            const res = await fetch(`api/users.php?username=${encodeURIComponent(activeUser.username)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                password: newPassword,
                currentPassword: currentPassword
              })
            });
            const json = await res.json();
            if (json && json.success) {
              delete activeUser.password;
              try { setSession('user', activeUser); } catch(err) {}
              closeModal();
              showToast('Password updated successfully in the system database.', 'success');
            } else {
              showToast(json?.error || 'Unable to update password.', 'error');
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Update Password';
              }
            }
          } catch (err) {
            showToast(err.message || 'Network error updating password.', 'error');
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = 'Update Password';
            }
          }
        });
      });
      break;
    }
    case 'settings': {
      navigateToSection('Settings');
      break;
    }
    case 'sign-out':
      handleLogout();
      break;
  }
}


export {
  getAdminProfile,
  saveAdminProfile,
  openProfileMenu,
  closeProfileMenu,
  toggleProfileMenu,
  renderProfileMenu,
  initProfileMenu,
  handleProfileAction
};
