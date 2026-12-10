import studentConfig from './config/student.js?v=20261209_v1';
import teacherConfig from './config/teacher.js?v=20261209_v1';
import monitorConfig from './config/monitor.js?v=20261209_v1';
import supervisorConfig from './config/supervisor.js?v=20261209_v1';
import adminConfig from './config/admin.js?v=20261209_v23';
import { BRIDGE_EVENTS, onBridgeEvent } from './storage/connectivityBridge.js?v=20261209_v29';


import { sanitizeHTML, checkRateLimit, recordAttempt, setSession, getSession, clearSession, validateInput, openModal, closeModal, showToast } from './utils/security.js?v=20261209_v32';

import {
  handleStudentAction,
  renderStudentWorkspace,
  isStudentJournalFormActive,
  checkStudentInfoSheetStatus,
  resetStudentState,
  loadStudentState,
  saveStudentState,
  syncStudentDataFromDatabase
} from './handlers/studentHandler.js?v=20261210_v59';

import {
  handleTeacherAction,
  renderTeacherWorkspace,
  syncTeacherDataFromDatabase,
  clearTeacherInMemoryCache
} from './handlers/teacherHandler.js?v=20261210_v59';

import {
  handleSupervisorAction,
  renderSupervisorWorkspace,
  syncSupervisorDataFromDatabase,
  bindSupervisorWorkspaceActions
} from './handlers/supervisorHandler.js?v=20261210_v58';

import {
  handleAdminAction,
  loadAdminKpis,
  setAdminContext,
  ensureDatabaseReady,
  renderAdminWorkspace,
  bindAdminWorkspaceActions
} from './handlers/adminHandler.js?v=20261210_v56';
import './handlers/admin/adminExports.js?v=20261208_v6';

import {
  initNavigation,
  resetNavState,
  getActionForSection,
  updateNavActiveState,
  closeMobileSidebar,
  navigateToSection,
  buildSidebarBrand,
  renderNav,
  syncSectionFromHash
} from './components/navigation.js?v=20261210_v52';

import {
  initializeNotifications,
  fetchLiveNotifications,
  renderNotificationsDropdown,
  closeNotificationDropdown,
  openNotificationDropdown,
  toggleNotificationDropdown,
  markAllNotificationsRead,
  setNotificationUser
} from './components/notifications.js?v=20261210_v56';

import {
  initProfileMenu,
  renderProfileMenu,
  openProfileMenu,
  closeProfileMenu,
  toggleProfileMenu,
  handleProfileAction,
  setProfileMenuUser
} from './components/profileMenu.js?v=20261209_v36';

import { logAction } from './storage/auditStorage.js?v=20260922_v1';
import { getAllUsers } from './storage/userStorage.js?v=20261209_v33';
import { ensureSchemaVersion } from './storage/localStore.js?v=20261207_v1';
import { initThemeControls, restoreUserTheme, resetThemeToLight, syncThemeFromServer } from './utils/theme.js?v=20261205_v9';

import { initConnectivityMonitor } from './storage/connectivityMonitor.js?v=20260922_v1';
import { initSyncEngine } from './storage/syncEngine.js?v=20260922_v1';
import { initInputRestrictions } from './utils/inputRestrictions.js?v=20261206_v3';

ensureSchemaVersion();
initConnectivityMonitor();
initSyncEngine();
initInputRestrictions();

const DEMO_USERS = {
  admin: { username: 'admin', password: '', role: 'admin', displayName: 'Admin', config: adminConfig },
  teacher1: { username: 'teacher1', password: '', role: 'teacher', displayName: 'Mrs. Teacher', config: teacherConfig },
  monitor1: { username: 'monitor1', password: '', role: 'monitor', displayName: 'Teacher Monitor', config: monitorConfig },
  supervisor1: { username: 'supervisor1', password: '', role: 'supervisor', displayName: 'Mr. Supervisor', config: supervisorConfig }
};

let currentUser = null;
window.currentUser = null;
window.__capstoneCurrentUser = null;
let currentSection = 'Dashboard';
window.currentSection = 'Dashboard';
let currentAction = null;
let showAppTimeout = null;
let isLoggedOut = false;

const $ = id => document.getElementById(id);

const loginPage = $('loginPage');
const appPage = $('appPage');
const loginForm = $('loginForm');
const loginMessage = $('loginMessage');
const usernameInput = $('username');
const passwordInput = $('password');
const sectionTitle = $('sectionTitle');
const roleBadge = $('roleBadge');
const kpiGrid = $('kpiGrid');
const actionCards = $('actionCards');
const workspaceContent = $('workspaceContent');
const mainNav = $('mainNav');
const sidebar = $('sidebar');
const sidebarOverlay = $('sidebarOverlay');
const menuToggle = $('menuToggle');
const logoutBtn = $('logoutBtn');

initNavigation({
  getUser: () => currentUser,
  getSection: () => currentSection,
  setSection: (sec) => {
    currentSection = sec;
    window.currentSection = sec;
    if (currentUser?.role === 'supervisor') {
      window.__supervisorActiveSection = sec;
    }
    if (['teacher', 'adviser', 'monitor'].includes(currentUser?.role)) {
      window.__teacherActiveSection = sec;
    }
    if (currentUser?.username) {
      try {
        sessionStorage.setItem(`capstone_active_section_${currentUser.username}`, sec);
      } catch (e) {}
    }
  },
  getAction: () => currentAction,
  setAction: (act) => { currentAction = act; },
  renderDashboard: () => renderDashboard()
});

async function loadTeacherStudentData() {
  if (!currentUser || !['teacher', 'adviser', 'monitor'].includes(currentUser.role)) return;
  const subRole = String(currentUser.subRole || currentUser.sub_role || '').toLowerCase().trim();
  if (currentUser.role === 'monitor' || subRole === 'monitor') return;

  try {
    const users = await getAllUsers();
    const tUser = (currentUser.username || '').toLowerCase();
    const tId = Number(currentUser.id) || 0;
    const tName = (currentUser.displayName || currentUser.fullName || currentUser.full_name || '').toLowerCase();
    const tSection = (currentUser.sectionAssignment || currentUser.section || currentUser.advisorySection || '').toLowerCase();
    const students = users.filter((u) => {
      if (u.role !== 'student') return false;
      const uTeacher = (u.teacherUsername || '').toLowerCase();
      const uTeacherId = Number(u.teacherId || 0);
      const uTeacherName = (u.teacherName || '').toLowerCase();
      const uSection = (u.sectionAssignment || u.section || '').toLowerCase();
      const matchSection = (tSection && uSection && tSection === uSection);
      return (tUser && uTeacher === tUser) || (tId > 0 && uTeacherId === tId) || (tName && uTeacherName === tName) || matchSection;
    });

    if (currentUser.config?.sections?.['Student Management']?.students) {
      currentUser.config.sections['Student Management'].students = students.map((student) => ({
        name: student.fullName || student.full_name || 'Unknown',
        track: student.track || 'N/A',
        progress: '—',
        status: (student.status || 'active') === 'active' ? 'On Track' : 'Inactive',
        company: student.companyAssignment || '—',
      }));
    }

    if (currentUser.config?.sections?.['Document Management']?.documents) {
      currentUser.config.sections['Document Management'].documents = students.map((student) => ({
        student: student.fullName || student.full_name || 'Unknown',
        document: '—',
        status: 'Pending',
        remarks: 'Awaiting submission',
      }));
    }
  } catch (error) {
    console.warn('Unable to load teacher students:', error);
  }
}

function buildUserFromSession(saved) {
  if (!saved || !saved.username) return null;
  const role = String(saved.role || '').toLowerCase().trim();
  const subRole = String(saved.sub_role || saved.subRole || '').toLowerCase().trim();
  const configMap = {
    admin: adminConfig,
    teacher: teacherConfig,
    adviser: teacherConfig,
    monitor: monitorConfig,
    student: studentConfig,
    supervisor: supervisorConfig,
  };
  const demo = DEMO_USERS[saved.username];
  const effectiveRole = (['monitor', 'teacher_monitor', 'teacher monitor'].includes(role) || subRole === 'monitor') ? 'monitor' : role;
  const roleConfig = configMap[effectiveRole] || (demo?.role ? configMap[demo.role] : null) || studentConfig;

  const clonedConfig = JSON.parse(JSON.stringify(roleConfig));

  const fullName = saved.displayName || saved.fullName || saved.full_name || demo?.displayName || saved.username;
  const username = saved.username;
  const email = saved.email || (saved.username ? `${saved.username}@tshs.edu.ph` : `${role}@tshs.edu.ph`);

  if (role === 'student') {
    if (clonedConfig.sections?.Profile) {
      let savedStudentProf = null;
      try {
        const raw = localStorage.getItem(`capstone_student_profile_${username}`);
        if (raw) savedStudentProf = JSON.parse(raw);
      } catch (e) {}

      clonedConfig.sections.Profile.fullName = savedStudentProf?.fullName || saved.fullName || saved.displayName || fullName || '';
      clonedConfig.sections.Profile.username = username;
      clonedConfig.sections.Profile.email = savedStudentProf?.email || saved.email || email || '';
      clonedConfig.sections.Profile.lrn = savedStudentProf?.lrn || saved.lrn || '';
      clonedConfig.sections.Profile.track = saved.track || saved.strand || savedStudentProf?.track || 'TVL-ICT';
      clonedConfig.sections.Profile.strand = saved.strand || saved.track || savedStudentProf?.strand || 'TVL-ICT';
      clonedConfig.sections.Profile.section = saved.section || saved.sectionAssignment || savedStudentProf?.section || '';
      clonedConfig.sections.Profile.dob = saved.dob || savedStudentProf?.dob || '';
      clonedConfig.sections.Profile.gender = saved.gender || savedStudentProf?.gender || '';
      clonedConfig.sections.Profile.address = saved.address || savedStudentProf?.address || '';
      clonedConfig.sections.Profile.contact = saved.contactNumber || saved.contact || savedStudentProf?.contact || '';
      clonedConfig.sections.Profile.guardian = saved.guardian || savedStudentProf?.guardian || '';
      clonedConfig.sections.Profile.guardianContact = saved.guardianContact || savedStudentProf?.guardianContact || '';
      clonedConfig.sections.Profile.schoolYear = saved.schoolYear || saved.school_year || savedStudentProf?.schoolYear || '2026-2027';
      clonedConfig.sections.Profile.company = saved.companyAssignment || saved.company || savedStudentProf?.company || '';
      clonedConfig.sections.Profile.coordinator = saved.teacherName || saved.coordinator || savedStudentProf?.coordinator || '';
      clonedConfig.sections.Profile.teacherAdviser = saved.teacherName || saved.teacherAdviser || savedStudentProf?.teacherAdviser || '';
      clonedConfig.sections.Profile.companyAddress = savedStudentProf?.companyAddress || saved.companyAddress || '';
      clonedConfig.sections.Profile.workplaceSupervisor = savedStudentProf?.workplaceSupervisor || saved.workplaceSupervisor || '';
      let studentPhoto = savedStudentProf?.photo || saved.photo || '';
      if (studentPhoto && (studentPhoto.includes('TEST_') || (studentPhoto.startsWith('data:image') && studentPhoto.length < 100))) {
        studentPhoto = '';
      }
      clonedConfig.sections.Profile.photo = studentPhoto;
    }
    if (clonedConfig.sections?.Evaluations && !clonedConfig.sections?.Evaluation) {
      clonedConfig.sections.Evaluation = clonedConfig.sections.Evaluations;
    }
  } else if (role === 'teacher' || role === 'adviser' || role === 'monitor') {
    if (clonedConfig.sections?.Profile) {
      let savedTeacherProf = null;
      try {
        const raw = localStorage.getItem(`capstone_teacher_profile_${username}`);
        if (raw) savedTeacherProf = JSON.parse(raw);
      } catch (e) {}

      clonedConfig.sections.Profile.name = savedTeacherProf?.name || fullName;
      clonedConfig.sections.Profile.email = savedTeacherProf?.email || email;
      clonedConfig.sections.Profile.advisorySection = saved.sectionAssignment || saved.section || saved.advisorySection || savedTeacherProf?.advisorySection || '';
      clonedConfig.sections.Profile.strand = saved.track || saved.strand || savedTeacherProf?.strand || 'ICT';
      clonedConfig.sections.Profile.track = clonedConfig.sections.Profile.strand;
      clonedConfig.sections.Profile.department = savedTeacherProf?.department || 'Senior High School TVL';
      clonedConfig.sections.Profile.contact = savedTeacherProf?.contact || '0917-000-2222';
      clonedConfig.sections.Profile.photo = savedTeacherProf?.photo || '';
    }
  }

  return {
    ...saved,
    username,
    role: effectiveRole,
    sub_role: subRole || null,
    subRole: subRole || null,
    displayName: fullName,
    email,
    photo: clonedConfig.sections?.Profile?.photo || saved.photo || '',
    config: clonedConfig,
  };
}

async function startAppFromAuth(userData, isFreshLogin = false) {
  try {
    window.__isFreshLogin = isFreshLogin;
    let user = buildUserFromSession(userData);
    if (!user && userData && userData.username) {
      const uRole = (userData.role || 'student').toLowerCase();
      const uSub = String(userData.sub_role || userData.subRole || '').toLowerCase();
      user = {
        ...userData,
        role: (['monitor', 'teacher_monitor', 'teacher monitor'].includes(uRole) || uSub === 'monitor') ? 'monitor' : uRole,
        displayName: userData.displayName || userData.fullName || userData.username
      };
    }
    if (!user) {
      console.warn('[startAppFromAuth] Invalid user payload:', userData);
      return;
    }
    isLoggedOut = false;
    currentUser = user;
    window.currentUser = user;
    window.__capstoneCurrentUser = user;
    setNotificationUser(user);
    setProfileMenuUser(user);

    // Restore this user's specific saved theme preference (and sync with server DB)
    try {
      restoreUserTheme(user.username, userData.themeConfig || user.themeConfig || null);
      syncThemeFromServer(user.username).catch(() => {});
    } catch (e) {}

    try {
      setSession('user', userData);
    } catch(e) {}


    const toSlug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const navList = Array.isArray(user.config?.nav) ? user.config.nav : [];
    const validSections = [...navList];
    if (!validSections.includes('Dashboard')) validSections.unshift('Dashboard');
    if (!validSections.includes('Profile')) validSections.push('Profile');
    if (!validSections.includes('Settings')) validSections.push('Settings');
    if (user.role === 'student') {
      if (!validSections.includes('Requirements & Documents')) validSections.push('Requirements & Documents');
      if (!validSections.includes('Evaluations')) validSections.push('Evaluations');
      if (!validSections.includes('Evaluation')) validSections.push('Evaluation');
    }
    if (user.role === 'supervisor') {
      if (!validSections.includes('Attendance DTR Verification')) validSections.push('Attendance DTR Verification');
    }
    if (['monitor', 'teacher_monitor', 'teacher monitor'].includes(String(user.role || '').toLowerCase().trim())) {
      if (!validSections.includes('DTR & Attendance Monitoring')) validSections.push('DTR & Attendance Monitoring');
    }

    let restoredSection = null;

    if (!isFreshLogin) {
      // 1. Try URL hash first
      if (window.location.hash) {
        const hashClean = window.location.hash.replace(/^#/, '').toLowerCase().trim();
        if (hashClean) {
          restoredSection = validSections.find(s => toSlug(s) === hashClean);

          if (!restoredSection) {
            if (user.role === 'student') {
              if (hashClean === 'requirements' || hashClean === 'documents') restoredSection = 'Requirements & Documents';
              else if (hashClean === 'portfolio' || hashClean === 'digitalportfolio' || hashClean === 'digital-portfolio') restoredSection = 'Digital Portfolio';
              else if (hashClean === 'evaluation' || hashClean === 'evaluations') restoredSection = 'Evaluations';
              else if (hashClean === 'reports' || hashClean === 'journal' || hashClean === 'journals' || hashClean === 'accomplishment-report' || hashClean === 'daily-learning-journal') restoredSection = 'Daily Learning Journal';
            } else if (['teacher', 'adviser', 'monitor'].includes(user.role)) {
              if (hashClean === 'portfolio' || hashClean === 'digital-portfolio' || hashClean === 'clearance') restoredSection = 'Digital Portfolio Progress & Clearance';
              else if (hashClean === 'attendance' || hashClean === 'dtr') restoredSection = 'DTR & Attendance Monitoring';
              else if (hashClean === 'documents' || hashClean === 'compliance') restoredSection = 'Document Compliance & Review';
              else if (hashClean === 'students' || hashClean === 'student-management') restoredSection = 'Student Management';
              else if (hashClean === 'monitoring') restoredSection = 'Monitoring';
              else if (hashClean === 'moa') restoredSection = 'MOA';
              else if (hashClean === 'evaluations' || hashClean === 'grading') restoredSection = 'Immersion Evaluation & Grading';
              else if (hashClean === 'journals' || hashClean === 'daily-learning-journal' || hashClean === 'submitted-accomplishment-report') restoredSection = user.role === 'monitor' ? 'Daily Learning Journal' : 'Daily Learning Journals';
              else if (hashClean === 'activity-bank' || hashClean === 'activitybank' || hashClean === 'activities') restoredSection = 'Activity Bank';
            } else if (user.role === 'supervisor') {
              if (hashClean === 'moa') restoredSection = 'MOA';
              else if (hashClean === 'journals' || hashClean === 'accomplishment-report' || hashClean === 'daily-learning-journal') restoredSection = 'Daily Learning Journal';
            }
          }
        }
      }

      // 2. Try sessionStorage if URL hash was not matched
      if (!restoredSection) {
        try {
          const stored = sessionStorage.getItem(`capstone_active_section_${user.username}`);
          if (stored && validSections.includes(stored)) {
            restoredSection = stored;
          }
        } catch (e) {}
      }
    } else {
      // Fresh login - clear stored section
      try {
        sessionStorage.removeItem(`capstone_active_section_${user.username}`);
      } catch (e) {}
    }

    if (!restoredSection) {
      restoredSection = (user.role === 'supervisor' && validSections.includes('Dashboard Overview')) ? 'Dashboard Overview' : 'Dashboard';
    }

    currentSection = restoredSection;
    window.currentSection = currentSection;
    currentAction = null;
    resetNavState();
    resetStudentState();

    try {
      if (currentSection !== 'Dashboard' && currentSection !== 'Dashboard Overview') {
        const targetSlug = toSlug(currentSection);
        if (window.location.hash !== `#${targetSlug}`) {
          history.replaceState(null, '', `#${targetSlug}`);
        }
      } else {
        const fallbackHash = currentSection === 'Dashboard Overview' ? '#dashboard-overview' : '#dashboard';
        if (window.location.hash && window.location.hash !== fallbackHash) {
          history.replaceState(null, '', fallbackHash);
        }
      }
      sessionStorage.setItem(`capstone_active_section_${user.username}`, currentSection);
    } catch (e) {}

    if (currentUser.role === 'student') {
      loadStudentState();
      syncStudentDataFromDatabase(currentUser).then(() => {
        if (typeof getCurrentImmersionDay === 'function') {
          window.__studentCurrentDay = getCurrentImmersionDay(studentState.attendanceRecords, studentState.reports);
        }
        if (!isProfileOrFormEditActive()) renderWorkspace();
        if (typeof renderProfileMenu === 'function') {
          renderProfileMenu();
        }
      }).catch(() => {});
      checkStudentInfoSheetStatus(currentUser).then((isComplete) => {
        if (!isComplete && currentSection === 'Dashboard') {
          renderDashboard();
        }
      }).catch(() => {});
    }
    const isTeacherOrMonitor = ['teacher', 'adviser', 'monitor'].includes(currentUser.role);
    window.__supervisorCtx = currentUser.role === 'supervisor' ? currentUser : null;
    window.__supervisorActiveSection = currentUser.role === 'supervisor' ? currentSection : null;
    window.__teacherActiveUser = isTeacherOrMonitor ? currentUser : null;
    window.__teacherActiveSection = isTeacherOrMonitor ? currentSection : null;
    window.__studentCompliant = true;
    window.__studentComplianceMissing = [];
    if (user.role === 'admin') {
      logAction('Login', user, 'auth', null).catch(() => {});
    }

    await showApp();
  } catch (err) {
    console.error('[startAppFromAuth Error]', err);
    window.__capstoneDashboardRendered = false;
    if (typeof window.__capstoneShowRecoveryBanner === 'function') {
      window.__capstoneShowRecoveryBanner(err?.message || 'Workspace failed to initialize. Please reload.');
    }
    throw err;
  }
}

window.__capstoneStartApp = startAppFromAuth;
window.addEventListener('capstone:login', (event) => {
  startAppFromAuth(event.detail, true);
});
function isProfileOrFormEditActive() {
  if (currentSection === 'Profile' || currentSection === 'Settings') return true;
  if (typeof window !== 'undefined' && window.__upfEditMode) return true;
  if (typeof document !== 'undefined') {
    const editCard = document.getElementById('upfEditProfileCard');
    if (editCard && !editCard.classList.contains('hidden')) return true;
    const modalEl = document.getElementById('modal');
    if (modalEl && !modalEl.classList.contains('hidden')) return true;
    const modalBackdrop = document.getElementById('modalBackdrop');
    if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) return true;
    const workspace = document.getElementById('workspaceContent');
    const activeEl = document.activeElement;
    if (
      workspace &&
      activeEl &&
      workspace.contains(activeEl) &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(activeEl.tagName || '').toUpperCase())
    ) {
      return true;
    }
  }
  return false;
}
window.isProfileFormActive = isProfileOrFormEditActive;

window.addEventListener('teacher-data-updated', () => {
  if (currentUser && ['teacher', 'adviser', 'monitor'].includes(currentUser.role)) {
    if (isProfileOrFormEditActive()) return;
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  }
});
window.addEventListener('student-data-updated', () => {
  if (currentUser && currentUser.role === 'student') {
    if (currentSection === 'Digital Portfolio') return;
    if (isStudentJournalFormActive() || isProfileOrFormEditActive()) return;
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  }
});

function resetLoginButton() {
  const loginBtn = loginForm?.querySelector('button[type="submit"]');
  if (loginBtn) {
    loginBtn.disabled = false;
    loginBtn.classList.remove('loading');
    loginBtn.innerHTML = 'Sign In';
  }
}

async function showApp() {
  resetLoginButton();
  const lm = document.getElementById('loginMessage') || loginMessage;
  if (lm) lm.textContent = '';
  try {
    document.documentElement.classList.add('has-active-session');
  } catch (e) {}
  
  const lp = document.getElementById('loginPage') || loginPage;
  const ap = document.getElementById('appPage') || appPage;
  if (lp) lp.classList.add('hidden');
  if (ap) ap.classList.remove('hidden');
  
  window.__capstoneDashboardRendered = false;

  const loadingSkeleton = document.getElementById('loadingSkeleton');
  const actualContent = document.getElementById('actualContent');

  if (loadingSkeleton) {
    loadingSkeleton.classList.remove('hidden');
    loadingSkeleton.style.opacity = '1';
  }
  if (actualContent) actualContent.classList.add('hidden');

  const revealActualContent = () => {
    if (isLoggedOut || !window.__capstoneDashboardRendered) return;
    const recoveryCard = document.getElementById('capstoneBootRecoveryCard');
    if (recoveryCard) recoveryCard.remove();
    if (loadingSkeleton) {
      loadingSkeleton.style.transition = 'opacity 0.25s ease';
      loadingSkeleton.style.opacity = '0';
      setTimeout(() => {
        if (!isLoggedOut) {
          loadingSkeleton.classList.add('hidden');
          loadingSkeleton.style.opacity = '1';
        }
      }, 250);
    }
    if (actualContent) actualContent.classList.remove('hidden');

    const wc = document.getElementById('workspaceContent');
    if (wc && !wc.children.length && currentUser) {
      renderDashboard();
    }
    window.__isFreshLogin = false;
  };

  try {
    if (roleBadge && currentUser?.config?.name) {
      roleBadge.textContent = currentUser.config.name;
    }

    if (currentUser?.role === 'admin') {
      setAdminContext(currentUser, () => renderDashboard());
    }

    renderNav();
    renderProfileMenu();
    initProfileMenu();
    try {
      initializeNotifications();
    } catch (notifErr) {
      console.warn('Notifications init warning:', notifErr);
    }
    renderDashboard();

    window.__capstoneDashboardRendered = true;
    const delay = window.__isFreshLogin ? 600 : 120;
    if (showAppTimeout) clearTimeout(showAppTimeout);
    showAppTimeout = setTimeout(revealActualContent, delay);

    fetchLiveNotifications().catch(() => {});

    if (!window.__notificationsLivePollInterval) {
      window.__notificationsLivePollInterval = setInterval(() => {
        if (currentUser && !isLoggedOut && !document.hidden) {
          fetchLiveNotifications().catch(() => {});
        }
      }, 10000);
    }

    if (currentUser?.role === 'admin') {
      ensureDatabaseReady(false).then(() => {
        if (!isProfileOrFormEditActive()) renderDashboard();
      }).catch(() => {});
    } else if (['teacher', 'adviser', 'monitor'].includes(currentUser?.role)) {
      syncTeacherDataFromDatabase(currentUser, true)
        .then(() => loadTeacherStudentData())
        .then(() => {
          if (!isProfileOrFormEditActive()) renderDashboard();
        })
        .catch(() => {});
      if (!window.__teacherLivePollInterval) {
        window.__teacherLivePollInterval = setInterval(() => {
          if (currentUser && !isLoggedOut && !document.hidden && ['teacher', 'adviser', 'monitor'].includes(currentUser?.role)) {
            syncTeacherDataFromDatabase(currentUser, false).catch(() => {});
          }
        }, 20000);
      }
    } else if (currentUser?.role === 'supervisor') {
      syncSupervisorDataFromDatabase(currentUser, true)
        .then(() => {
          if (!isProfileOrFormEditActive()) renderDashboard();
        })
        .catch(() => {});
      if (!window.__supervisorLivePollInterval) {
        window.__supervisorLivePollInterval = setInterval(() => {
          if (currentUser && !isLoggedOut && !document.hidden && currentUser?.role === 'supervisor') {
            syncSupervisorDataFromDatabase(currentUser, false).catch(() => {});
          }
        }, 20000);
      }
    } else if (currentUser?.role === 'student') {
      syncStudentDataFromDatabase(currentUser)
        .then(() => {
          if (typeof getCurrentImmersionDay === 'function') {
            window.__studentCurrentDay = getCurrentImmersionDay(studentState.attendanceRecords, studentState.reports);
          }
          if (currentSection !== 'Digital Portfolio' && !isStudentJournalFormActive() && !isProfileOrFormEditActive()) renderWorkspace();
        })
        .catch(() => {});
      if (!window.__studentLivePollInterval) {
        window.__studentLivePollInterval = setInterval(() => {
          if (currentUser && !isLoggedOut && !document.hidden && currentUser?.role === 'student') {
            syncStudentDataFromDatabase(currentUser).catch(() => {});
          }
        }, 20000);
      }
    }
  } catch (err) {
    console.warn('showApp init warning:', err);
    if (!window.__capstoneDashboardRendered && typeof window.__capstoneShowRecoveryBanner === 'function') {
      window.__capstoneShowRecoveryBanner(err?.message || 'Workspace render encountered an error. Please reload.');
    }
  }
}

function handleLogout() {
  openModal('Confirm Logout', `
    <div style="max-width: 400px; margin: 0 auto; padding: 2rem 1rem; text-align: center;">
      <p class="text-lg text-slate-700 mb-8" style="margin: 0 0 2rem 0;">Are you sure you want to log out?</p>
      <div style="display: flex; gap: 1rem; justify-content: center; align-items: center;">
        <button id="cancelLogoutBtn" type="button" class="px-6 py-2.5 text-base bg-slate-400 text-white rounded-lg hover:bg-slate-500 font-medium">Cancel</button>
        <button id="confirmLogoutBtn" type="button" class="px-6 py-2.5 text-base bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium">Logout</button>
      </div>
    </div>
  `);
  
  document.getElementById('cancelLogoutBtn')?.addEventListener('click', closeModal);
  document.getElementById('confirmLogoutBtn')?.addEventListener('click', performLogout);
}
window.handleLogout = handleLogout;

function performLogout() {
  isLoggedOut = true;
  window.__capstoneDashboardRendered = false;
  const recoveryCard = document.getElementById('capstoneBootRecoveryCard');
  if (recoveryCard) recoveryCard.remove();
  if (showAppTimeout) {
    clearTimeout(showAppTimeout);
    showAppTimeout = null;
  }
  if (window.__teacherLivePollInterval) {
    clearInterval(window.__teacherLivePollInterval);
    window.__teacherLivePollInterval = null;
  }
  if (window.__supervisorLivePollInterval) {
    clearInterval(window.__supervisorLivePollInterval);
    window.__supervisorLivePollInterval = null;
  }
  if (window.__notificationsLivePollInterval) {
    clearInterval(window.__notificationsLivePollInterval);
    window.__notificationsLivePollInterval = null;
  }
  if (window.__studentLateCheckInterval) {
    clearInterval(window.__studentLateCheckInterval);
    window.__studentLateCheckInterval = null;
  }
  if (window.__studentLivePollInterval) {
    clearInterval(window.__studentLivePollInterval);
    window.__studentLivePollInterval = null;
  }

  const lp = document.getElementById('loginPage') || loginPage;
  const ap = document.getElementById('appPage') || appPage;
  const loadingSkeleton = document.getElementById('loadingSkeleton');
  const actualContent = document.getElementById('actualContent');

  if (lp) lp.classList.remove('hidden');
  if (ap) ap.classList.add('hidden');

  if (loadingSkeleton) {
    loadingSkeleton.classList.remove('hidden');
    loadingSkeleton.style.opacity = '1';
  }
  if (actualContent) {
    actualContent.classList.add('hidden');
  }

  resetLoginButton();
  const lm = document.getElementById('loginMessage') || loginMessage;
  if (lm) lm.textContent = '';

  // Revert active screen to light mode for the login page
  // (The user's theme preference remains saved in capstone_theme_<username> so it will restore when they log back in)
  try {
    resetThemeToLight();
  } catch (e) {}

  if (currentUser?.role === 'admin') {
    logAction('Logout', currentUser, 'auth', null).catch(() => {});
  }


  try {
    document.documentElement.classList.remove('has-active-session');
    if (currentUser?.username) {
      sessionStorage.removeItem(`capstone_active_section_${currentUser.username}`);
    }
    sessionStorage.removeItem('capstone_teacher_portfolio_subnav');
    sessionStorage.removeItem('capstone_student_current_activity_id');
  } catch (e) {}

  currentUser = null;
  window.currentUser = null;
  window.__capstoneCurrentUser = null;
  window.__studentLiveProfile = null;
  window.__studentFaceInfoCache = null;
  window.__studentInfoSheetComplete = null;
  window.__studentInfoSheetData = null;
  window.__studentReflectionText = null;
  currentSection = 'Dashboard';
  currentAction = null;
  clearSession('user');
  resetNavState();
  resetStudentState();
  clearTeacherInMemoryCache();

  try {
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch (e) {}

  closeModal();
  showToast('You have been safely logged out.');
}

function forceLogoutOnDeactivation(reasonMessage) {
  if (typeof window !== 'undefined' && window.__deactivationLogoutInProgress) return;
  if (typeof window !== 'undefined') {
    window.__deactivationLogoutInProgress = true;
  }
  const msg = String(reasonMessage || '').trim() || 'Your account has been deactivated by an administrator. You have been logged out.';
  try {
    sessionStorage.setItem('capstone_deactivated_notice', msg);
  } catch (e) {}
  try {
    if (currentUser && !isLoggedOut) {
      performLogout();
    } else {
      clearSession('user');
    }
  } catch (e) {}
  try {
    showToast(msg, 'error');
  } catch (e) {}
  setTimeout(() => {
    try {
      window.location.reload();
    } catch (e) {}
  }, 200);
}
if (typeof window !== 'undefined') {
  window.__capstoneForceLogoutOnDeactivation = forceLogoutOnDeactivation;
}

function renderDashboard() {
  if (!currentUser) return;
  if (sectionTitle) sectionTitle.textContent = currentSection === 'Dashboard' ? 'Dashboard' : currentSection;
  if (roleBadge) roleBadge.textContent = currentUser.config?.name || '';
  
  const pageHead = document.querySelector('.page-head');
  if (pageHead) {
    const isTeacherDash = ['teacher', 'adviser', 'monitor'].includes(currentUser.role) && (currentSection === 'Dashboard' || currentSection === 'Dashboard Overview' || !currentSection);
    const isAdminDash = currentUser.role === 'admin' && (currentSection === 'Dashboard' || !currentSection);
    const isSupervisorDash = currentUser.role === 'supervisor' && (currentSection === 'Dashboard' || currentSection === 'Dashboard Overview' || !currentSection);
    const isStudentDash = currentUser.role === 'student' && (currentSection === 'Dashboard' || !currentSection);
    if (isTeacherDash || isAdminDash || isSupervisorDash || isStudentDash) {
      pageHead.style.display = 'none';
      pageHead.classList.add('hidden');
    } else {
      pageHead.style.display = '';
      pageHead.classList.remove('hidden');
    }
  }

  renderProfileMenu();

  renderWorkspace();

  if (kpiGrid) {
    kpiGrid.innerHTML = '';
    kpiGrid.classList.add('hidden');
  }

  if (actionCards) {
    actionCards.innerHTML = '';
    const actions = Array.isArray(currentUser.config?.actions) ? currentUser.config.actions : [];
    if (currentSection !== 'Dashboard' || !actions.length) {
      actionCards.classList.add('hidden');
    } else {
      actionCards.classList.remove('hidden');
      actions.forEach(action => {
        const card = document.createElement('div');
        card.className = `action-card ${action === currentAction ? 'active-action' : ''}`;
        card.textContent = action;
        card.onclick = () => handleDashboardAction(action);
        actionCards.appendChild(card);
      });
    }
  }
}

function renderWorkspace() {
  const wc = document.getElementById('workspaceContent') || workspaceContent;
  if (!wc || !currentUser) return;
  if (currentUser.role === 'student') {
    renderStudentWorkspace(currentUser, currentSection, true);
    return;
  }

  if (currentUser.role === 'supervisor') {
    wc.innerHTML = renderSupervisorWorkspace(currentUser, currentSection);
    bindSupervisorWorkspaceActions();
    return;
  }

  if (['teacher', 'adviser', 'monitor'].includes(currentUser.role)) {
    wc.innerHTML = renderTeacherWorkspace(currentUser, currentSection);
    return;
  }

  if (currentUser.role === 'admin') {
    wc.innerHTML = renderAdminWorkspace(currentUser, currentSection);
    setTimeout(() => bindAdminWorkspaceActions(currentUser), 0);
    return;
  }

  wc.innerHTML = '<p class="text-slate-500">Select a section from the navigation.</p>';
}
window.renderWorkspace = renderWorkspace;
window.__capstoneRenderWorkspace = renderWorkspace;
window.renderDashboard = renderDashboard;
window.selectSection = navigateToSection;

function handleDashboardAction(action) {
  const role = currentUser.role;
  let section = null;

  currentAction = action;

  if (role === 'student') {
    handleStudentAction(action, currentUser);
    return;
  } else if (['teacher', 'adviser', 'monitor'].includes(role)) {
    section = handleTeacherAction(action, currentUser, currentSection);
  } else if (role === 'supervisor') {
    section = handleSupervisorAction(action, currentUser, currentSection);
  } else if (role === 'admin') {
    section = handleAdminAction(action, currentUser, currentSection);
  }

  if (section) {
    const nextAction = getActionForSection(section);
    currentAction = nextAction;
    navigateToSection(section);
  }
}

function initApp() {
  initThemeControls();

  if (menuToggle) {
    menuToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      const isOpen = sidebar ? sidebar.classList.toggle('open') : false;
      if (sidebarOverlay) {
        sidebarOverlay.classList.toggle('hidden', !isOpen);
        sidebarOverlay.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      }
      if (document.body) {
        document.body.classList.toggle('mobile-sidebar-open', isOpen);
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar && sidebar.classList.contains('open')) {
      closeMobileSidebar();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024 && sidebar && sidebar.classList.contains('open')) {
      closeMobileSidebar();
    }
  });

  if (sidebarOverlay) {
    sidebarOverlay.addEventListener('click', closeMobileSidebar);
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', handleLogout);
  }

  window.addEventListener('hashchange', syncSectionFromHash);
  window.addEventListener('admin:refresh-workspace', () => {
    if (currentUser?.role === 'admin') {
      const applyAdminFiltersAndRender = () => {
        renderDashboard();
        if (typeof window.adminRefreshAcademicStrandFilter === 'function') {
          window.adminRefreshAcademicStrandFilter();
        }
        const activeRole = window.__adminActiveRoleFilter || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('capstone_admin_user_role_filter') : null);
        if (activeRole && activeRole !== 'all') {
          const roleSelect = document.querySelector('.admin-role-select[id$="-role-filter"]');
          if (roleSelect) {
            const tableId = roleSelect.id.replace('-role-filter', '');
            if (typeof window.adminTableFilterRole === 'function') {
              window.adminTableFilterRole(tableId, activeRole);
            }
          }
        }
      };
      // Re-render immediately so optimistic status/row updates reflect at 0ms,
      // then force-sync fresh server records bypassing the 20s navigation TTL.
      applyAdminFiltersAndRender();
      ensureDatabaseReady(true).then(() => {
        applyAdminFiltersAndRender();
      }).catch(() => applyAdminFiltersAndRender());
    }
  });

  try {
    const deactivatedNotice = sessionStorage.getItem('capstone_deactivated_notice');
    if (deactivatedNotice) {
      sessionStorage.removeItem('capstone_deactivated_notice');
      const lm = document.getElementById('loginMessage') || loginMessage;
      if (lm) {
        lm.textContent = deactivatedNotice;
        lm.className = 'login-message error';
        lm.style.color = '#dc2626';
      }
      showToast(deactivatedNotice, 'error');
    }
  } catch (e) {}

  onBridgeEvent(BRIDGE_EVENTS.USER_DEACTIVATED, (envelope) => {
    const detail = envelope?.payload || envelope || {};
    const activeUser = currentUser || window.currentUser || getSession('user');
    if (!activeUser || isLoggedOut) return;
    const activeUname = String(activeUser.username || '').trim().toLowerCase();
    const activeId = String(activeUser.dbId || activeUser.id || '');
    const matchUsername = detail.username && String(detail.username).trim().toLowerCase() === activeUname;
    const matchList = Array.isArray(detail.usernames) && detail.usernames.some(u => String(u || '').trim().toLowerCase() === activeUname);
    const matchId = activeId && Array.isArray(detail.userIds) && detail.userIds.some(uid => String(uid) === activeId);
    if (matchUsername || matchList || matchId) {
      forceLogoutOnDeactivation('Your account has been deactivated by an administrator. You have been logged out.');
    }
  });

  const sessionUser = getSession('user');
  if (sessionUser && sessionUser.username) {
    startAppFromAuth(sessionUser);
  }

  window.addEventListener('pageshow', () => {
    if (isLoggedOut) return;
    const saved = getSession('user');
    const navEl = document.getElementById('mainNav');
    if (saved && saved.username && (!window.__capstoneDashboardRendered || !navEl || !navEl.children.length)) {
      startAppFromAuth(saved);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
