import { avatarDataUri } from '../utils/icons.js?v=20260922_v1';
import { showToast, openModal, closeModal, sanitizeHTML, setSession, validateComplexPassword } from '../utils/security.js?v=20261205_v2';
import { openUnifiedChangePasswordModal } from './profileEditor.js?v=20261206_v2';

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
  const activeRole = String(activeUser.role || '').toLowerCase();
  const activeSubRole = String(activeUser.sub_role || activeUser.subRole || '').toLowerCase();
  const fullName = activeUser.displayName || activeUser.fullName || ((profile.firstName || profile.lastName) ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : activeUser.username);
  const roleLabel = activeRole === 'admin'
    ? 'Administrator'
    : (activeRole === 'monitor' || activeSubRole === 'monitor'
        ? 'Teacher Monitor'
        : (activeRole === 'teacher' || activeRole === 'adviser'
            ? 'Teacher Adviser'
            : (activeRole === 'supervisor' ? 'Industry Supervisor' : 'Student')));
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
      } else if (activeUser.role === 'teacher' || activeUser.role === 'adviser' || activeUser.role === 'monitor') {
        const saved = localStorage.getItem(`capstone_teacher_profile_${activeUser.username.toLowerCase()}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.photo && (!parsed.photo.startsWith('data:image') || parsed.photo.length >= 100)) {
            customPhoto = parsed.photo;
          }
        }
      } else if (activeUser.role === 'supervisor') {
        const saved = localStorage.getItem(`capstone_supervisor_profile_${activeUser.username.toLowerCase()}`);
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

  const changePasswordBtn = document.querySelector('[data-profile-action="change-password"]');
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
      try { closeModal(); } catch (e) {}
      if (typeof window !== 'undefined') {
        window.__upfEditMode = false;
      }
      navigateToSection('Profile');
      break;
    }
    case 'edit-profile': {
      try { closeModal(); } catch (e) {}
      const activeUser = getUser();
      if (typeof window !== 'undefined') {
        window.__upfEditMode = true;
        window.__upfEditUser = activeUser?.username || '';
      }
      navigateToSection('Profile');
      break;
    }
    case 'change-password': {
      openUnifiedChangePasswordModal(getUser());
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
