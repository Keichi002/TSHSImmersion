import { sanitizeHTML, showToast } from '../utils/security.js?v=20261209_v32';
import { faIcon, navIcon } from '../utils/icons.js?v=20261209_v1';

let navContext = window.__capstoneNavContext || {
  getUser: () => window.currentUser || null,
  getSection: () => window.currentSection || 'Dashboard',
  setSection: (sec) => { window.currentSection = sec; },
  renderDashboard: () => { if (typeof window.renderDashboard === 'function') window.renderDashboard(); },
  getAction: () => null,
  setAction: () => {}
};
window.__capstoneNavContext = navContext;

function getNavContext() {
  return window.__capstoneNavContext || navContext;
}

let navigationInProgress = false;
let navRenderedRole = null;
let navRenderedSections = null;

export function initNavigation(context = {}) {
  navContext = { ...navContext, ...context };
  window.__capstoneNavContext = navContext;
}

export function resetNavState() {
  navRenderedRole = null;
  navRenderedSections = null;
  const mainNav = document.getElementById('mainNav');
  const workspaceContent = document.getElementById('workspaceContent');
  const kpiGrid = document.getElementById('kpiGrid');
  const actionCards = document.getElementById('actionCards');
  const sidebar = document.getElementById('sidebar');

  if (mainNav) mainNav.innerHTML = '';
  if (workspaceContent) workspaceContent.innerHTML = '';
  if (kpiGrid) {
    kpiGrid.innerHTML = '';
    kpiGrid.classList.add('hidden');
  }
  if (actionCards) {
    actionCards.innerHTML = '';
    actionCards.classList.add('hidden');
  }
  if (sidebar) {
    const brand = sidebar.querySelector('.sidebar-brand');
    if (brand) brand.remove();
  }
}

export function getActionForSection(section) {
  const currentUser = navContext.getUser();
  if (!currentUser || !currentUser.config) return null;
  
  const role = currentUser.role;
  let actionMap = {};
  
  if (role === 'supervisor') {
    actionMap = {
      'View Trainees': 'Assigned Students',
      'Validate DTR': 'Attendance Monitoring',
      'Give Rating': 'Student Evaluation',
      'Send Feedback': 'Student Evaluation',
    };
  } else {
    // Teacher, Admin, Student
    actionMap = {
      'Monitor Students': 'Student Management',
      'Review Documents': 'Document Management',
      'Validate DTR': 'Attendance Monitoring',
      'Grade Assessment': 'Student Evaluation',
      'View Reports': 'Daily Learning Journal',
      'Manage Partners': 'Partners',
      'Manage Accounts': 'Accounts',
      'View Analytics': 'Analytics',
      'Audit Logs': 'Audit',
    };
  }
  
  const reverseMap = Object.entries(actionMap).reduce((acc, [action, sect]) => {
    acc[sect] = action;
    return acc;
  }, {});
  
  return reverseMap[section] || null;
}

export function updateNavActiveState() {
  const mainNav = document.getElementById('mainNav');
  if (!mainNav) return;
  const currentSection = navContext.getSection();
  const buttons = Array.from(mainNav.querySelectorAll('button[data-section]'));
  buttons.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.section === currentSection);
  });
}

export function closeMobileSidebar() {
  const sidebar = document.getElementById('sidebar');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.remove('open');
  if (sidebarOverlay) {
    sidebarOverlay.classList.add('hidden');
    sidebarOverlay.setAttribute('aria-hidden', 'true');
  }
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.remove('mobile-sidebar-open');
  }
}

function slugify(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
}

export function navigateToSection(section) {
  const ctx = getNavContext();
  const currentUser = ctx.getUser();
  if (!currentUser) return;
  if (navigationInProgress) {
    console.log('[Navigation] Section transition in progress, queueing:', section);
    return;
  }

  const validSections = Array.isArray(currentUser.config?.nav) ? currentUser.config.nav : [];
  if (currentUser.role === 'student') {
    if (section === 'Requirements' || section === 'Documents') {
      section = 'Requirements & Documents';
    }
    if (section === 'Help' || section === 'Guidelines') {
      section = 'Help / Guidelines';
    }
    if (section === 'Evaluation' || section === 'evaluations' || section === 'evaluation' || section === 'Evaluations') {
      section = 'Dashboard';
    }
    if (section === 'Portfolio' || section === 'digital-portfolio' || section === 'digitalportfolio') {
      section = 'Digital Portfolio';
    }

    // GATING: Teacher must approve all mandatory documents and deploy student before restricted access
    // Profile is accessible so the student can complete the Student Information Sheet
    let files = window.studentFiles;
      if (!Array.isArray(files) || !files.length) {
        try {
          const raw = localStorage.getItem(`student_${currentUser.username}_files`);
          if (raw) files = JSON.parse(raw);
        } catch (e) {}
      }
      if (!Array.isArray(files)) files = [];
      const requiredDocs = [
        'Application Letter',
        'Resume',
        'Barangay Clearance',
        'Police Clearance',
        "Mayor's Clearance",
        'Medical Certificate',
        'Parent Consent',
        'Industry Assignment'
      ];
      const normDoc = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
      const approvedCount = requiredDocs.filter(reqName => {
        const targetNorm = normDoc(reqName);
        return files.some(f => {
          const raw = String(f.document_name || f.documentName || f.name || '');
          const isMatch = raw.toLowerCase() === reqName.toLowerCase() || normDoc(raw) === targetNorm;
          const status = String(f.status || '').toLowerCase().trim();
          return isMatch && status === 'approved';
        });
      }).length;
      const allApproved = approvedCount >= requiredDocs.length;

      // Unlocked sections before pre-immersion requirements are approved:
      // Profile (fill Student Information Sheet), Requirements & Documents (upload required documents), Dashboard, Help / Guidelines, Announcements, Notifications, Settings
      const isAllowedBeforeDocs = ['Dashboard', 'Profile', 'Requirements & Documents', 'Help / Guidelines', 'Announcements', 'Notifications', 'Settings'].includes(section);
      let comp = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
      if (!comp || ['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase())) {
        try {
          const sUser = JSON.parse(sessionStorage.getItem('user') || '{}');
          const sComp = String(sUser.companyAssignment || sUser.company || window.__studentLiveProfile?.company_assignment || '').trim();
          if (sComp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(sComp.toLowerCase())) {
            comp = sComp;
          }
        } catch (e) {}
      }
      const hasCompany = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
      const isUndeployed = !hasCompany;
      if (hasCompany && currentUser) {
        currentUser.companyAssignment = comp;
        currentUser.company = comp;
        currentUser.placement_status = 'assigned';
        currentUser.placementStatus = 'assigned';
        try { sessionStorage.setItem('user', JSON.stringify(currentUser)); } catch (e) {}
      }

      if (!allApproved && !isAllowedBeforeDocs) {
        if (typeof showToast === 'function') {
          showToast(`Access Restricted: All mandatory pre-immersion documents must be approved by your teacher before accessing ${section}. (${approvedCount}/${requiredDocs.length} approved)`, 'warning');
        }
        section = 'Requirements & Documents';
      } else if (isUndeployed && !isAllowedBeforeDocs) {
        if (typeof showToast === 'function') {
          showToast(`Access Restricted: You must be assigned and deployed to an accredited partner company before accessing ${section}.`, 'warning');
        }
        section = 'Requirements & Documents';
      }
    }
  if (currentUser.role === 'teacher') {
    if (section === 'DepEd Final Immersion Evaluation & Grading' || section === 'Evaluation & Grading' || section === 'Evaluate & Feedback' || section === 'Immersion Evaluation & Grading') {
      section = 'Monitoring';
    }
  }
  if (currentUser.role === 'admin' && (section === 'DTR & Accomplishment Reports' || slugify(section) === 'dtr-accomplishment-reports')) {
    section = 'Dashboard';
  }
  if (currentUser.role === 'student' && (section === 'Reports' || section === 'Accomplishment Report')) {
    section = 'Daily Learning Journal';
  }
  if (currentUser.role === 'monitor' && (section === 'Submitted Accomplishment report' || section === 'Submitted Accomplishment Reports')) {
    section = 'Daily Learning Journal';
  }
  if (currentUser.role === 'supervisor' && section === 'Accomplishment Report') {
    section = 'Daily Learning Journal';
  }
  const isSupervisorHiddenSection = currentUser.role === 'supervisor' && (section === 'Attendance DTR Verification' || section === 'Attendance Monitoring');
  const isMonitorHiddenSection = ['monitor', 'teacher_monitor', 'teacher monitor'].includes(String(currentUser.role || '').toLowerCase().trim()) && section === 'DTR & Attendance Monitoring';
  if (!validSections.includes(section) && !isSupervisorHiddenSection && !isMonitorHiddenSection && section !== 'Dashboard' && section !== 'Requirements & Documents' && section !== 'Settings' && section !== 'Profile' && section !== 'Help / Guidelines' && section !== 'Evaluations' && section !== 'Evaluation' && section !== 'Daily Learning Journal' && section !== 'Accomplishment Report' && section !== 'Reports' && section !== 'Digital Portfolio') {
    section = 'Dashboard';
  }
  closeMobileSidebar();
  try { window.scrollTo(0, 0); } catch (e) {}
  if (section === 'Digital Portfolio' && ctx.getSection() === 'Digital Portfolio') {
    const wc = document.getElementById('workspaceContent');
    if (wc && wc.children && wc.children.length > 0) {
      updateNavActiveState();
      return;
    }
  }
  navigationInProgress = true;
  ctx.setSection(section);
  ctx.setAction(null);

  // Auto-release safety timeout so navigation never gets permanently locked
  const releaseTimer = setTimeout(() => {
    navigationInProgress = false;
  }, 400);

  try {
    const sectionSlug = slugify(section);
    if (window.location.hash !== `#${sectionSlug}`) {
      history.replaceState(null, '', `#${sectionSlug}`);
    }
  } catch (e) {}

  updateNavActiveState();
  Promise.resolve()
    .then(() => ctx.renderDashboard())
    .finally(() => {
      clearTimeout(releaseTimer);
      navigationInProgress = false;
    })
    .then(() => {
      const skipBgRefreshSections = ['Profile', 'Settings', 'Supervisor ID Verification'];
      if (
        currentUser?.role === 'admin' &&
        !skipBgRefreshSections.includes(section) &&
        typeof window.ensureDatabaseReady === 'function'
      ) {
        window.ensureDatabaseReady(false).then((didSync) => {
          if (!didSync || ctx.getSection() !== section) return;
          const modalBackdrop = document.getElementById('modalBackdrop');
          if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) return;
          const activeEl = document.activeElement;
          const content = document.getElementById('workspaceContent');
          if (content && activeEl && content.contains(activeEl) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(activeEl.tagName || '').toUpperCase())) {
            return;
          }
          if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
        }).catch(() => {});
      }
    })
    .catch((err) => {
      console.error('[Navigation Error]', err);
    });
}

window.navigateToSection = navigateToSection;
window.navigateStudentSection = navigateToSection;

export function buildSidebarBrand(container) {
  const currentUser = getNavContext().getUser();
  if (!container || !currentUser) return;
  const existingBrand = container.querySelector('.sidebar-brand');
  if (existingBrand) existingBrand.remove();

  const brandRoleName = (currentUser.role === 'student' || currentUser.config?.name === 'Student Intern') ? 'Student' : (currentUser.config?.name || 'Workspace');

  const brand = document.createElement('div');
  brand.className = 'sidebar-brand';
  brand.innerHTML = `
    <div class="sidebar-brand-content">
      <div class="brand-mark">${faIcon('graduation-cap', 'solid')}</div>
      <div class="sidebar-brand-info">
        <strong>${sanitizeHTML(brandRoleName)}</strong>
        <span>${sanitizeHTML(currentUser.displayName || 'Unknown User')}</span>
      </div>
    </div>
    <button type="button" class="sidebar-mobile-close" id="sidebarMobileClose" aria-label="Close menu">
      <i class="fa-solid fa-xmark" aria-hidden="true"></i>
    </button>
  `;

  const closeBtn = brand?.querySelector ? brand.querySelector('#sidebarMobileClose') : null;
  if (closeBtn) {
    closeBtn.addEventListener('click', closeMobileSidebar);
  }

  const nav = container?.querySelector ? container.querySelector('nav') : null;
  if (nav && typeof container.insertBefore === 'function') {
    container.insertBefore(brand, nav);
  } else if (typeof container?.appendChild === 'function') {
    container.appendChild(brand);
  }
}

export function renderNav() {
  const mainNav = document.getElementById('mainNav');
  const sidebar = document.getElementById('sidebar');
  const ctx = getNavContext();
  const currentUser = ctx.getUser();
  if (!mainNav || !currentUser) return;

  const sections = Array.isArray(currentUser.config?.nav) ? currentUser.config.nav : [];

  mainNav.innerHTML = '';
  navRenderedRole = currentUser.role;
  navRenderedSections = [...sections];

  if (sidebar) {
    buildSidebarBrand(sidebar);
  }

  const currentSection = ctx.getSection();
  let studentReqsPending = false;
  const requiredDocs = [
    'Application Letter', 'Resume', 'Barangay Clearance', 'Police Clearance',
    "Mayor's Clearance", 'Medical Certificate', 'Parent Consent',
'Industry Assignment'
  ];
  if (currentUser.role === 'student') {
    let files = window.studentFiles;
    if (!Array.isArray(files) || !files.length) {
      try {
        const raw = localStorage.getItem(`student_${currentUser.username}_files`);
        if (raw) files = JSON.parse(raw);
      } catch (e) {}
    }
    if (!Array.isArray(files)) files = [];
    const normDoc = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
    const approvedCount = requiredDocs.filter(reqName => {
      const targetNorm = normDoc(reqName);
      return files.some(f => {
        const raw = String(f.document_name || f.documentName || f.name || '');
        const isMatch = raw.toLowerCase() === reqName.toLowerCase() || normDoc(raw) === targetNorm;
        const status = String(f.status || '').toLowerCase().trim();
        return isMatch && status === 'approved';
      });
    }).length;
    studentReqsPending = approvedCount < requiredDocs.length;
  }

  const isTeacher = ['teacher', 'adviser', 'monitor'].includes(currentUser.role);
  const isMonitorRole = currentUser.role === 'monitor';
  let lastGroup = null;
  const getTeacherGroup = (sec) => {
    if (!isMonitorRole && ['Monitoring', 'MOA'].includes(sec)) {
      return 'Monitoring & MOA';
    }
    if (['Dashboard', 'Student Management', 'Monitoring', 'MOA', 'Document Compliance & Review', 'DTR & Attendance Monitoring', 'Daily Learning Journals', 'Daily Learning Journal', 'Submitted Accomplishment report', 'Submitted Accomplishment Reports', 'Activity Bank'].includes(sec)) {
      return 'Main Monitoring';
    }
    if (['Immersion Evaluation & Grading', 'DepEd Final Immersion Evaluation & Grading', 'Evaluation and Feedback', 'Digital Portfolio Progress & Clearance', 'Class Record'].includes(sec)) {
      return 'Evaluation & Clearance';
    }
    if (['Announcements', 'Reports'].includes(sec)) {
      return 'Communication & Reports';
    }
    return null;
  };

  sections.forEach(section => {
    if (isTeacher) {
      const grp = getTeacherGroup(section);
      if (grp && grp !== lastGroup) {
        lastGroup = grp;
        const header = document.createElement('div');
        header.className = 'nav-group-header';
        header.style.cssText = 'padding: 12px 14px 4px; font-size: 12.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; user-select: none;';
        header.textContent = grp;
        mainNav.appendChild(header);
      }
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    if (btn.dataset) btn.dataset.section = section;
    btn.setAttribute('data-section', section);
    btn.className = section === currentSection ? 'active' : '';

    // Unlocked sections before requirements are approved and company deployment is assigned:
    // Reports, Digital Portfolio, Evaluations, and Attendance remain locked until all mandatory documents are approved AND student is deployed
    const comp = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
    const hasCompany = Boolean(comp && !['not assigned', 'unassigned', 'none', 'null', ''].includes(comp.toLowerCase()));
    const isUndeployed = !hasCompany;
    const unlockedSections = ['Dashboard', 'Profile', 'Requirements & Documents', 'Help / Guidelines', 'Announcements', 'Notifications', 'Settings'];
    const isLocked = currentUser.role === 'student' && (studentReqsPending || isUndeployed) && !unlockedSections.includes(section);
    if (isLocked) {
      btn.style.opacity = '0.65';
      const lockReason = studentReqsPending 
        ? `Pre-immersion clearance required: All ${requiredDocs.length} documents must be approved by your teacher to unlock`
        : `Deployment required: Your teacher coordinator must assign your partner company placement to unlock`;
      btn.title = lockReason;
      btn.innerHTML = `<span class="nav-icon">${navIcon(section, '')}</span><span>${sanitizeHTML(section)}</span><i class="fa-solid fa-lock" style="font-size:13px; margin-left:auto; color:#94a3b8;"></i>`;
    } else {
      btn.innerHTML = `<span class="nav-icon">${navIcon(section, '')}</span><span>${sanitizeHTML(section)}</span>`;
    }

    btn.addEventListener('click', () => navigateToSection(section));
    mainNav.appendChild(btn);
  });
}
window.renderNav = renderNav;

export function syncSectionFromHash() {
  const hash = window.location.hash.replace(/^#/, '').trim();
  if (!hash) return;
  const ctx = getNavContext();
  const currentUser = ctx.getUser();
  if (!currentUser?.config?.nav) return;

  const validSections = [...currentUser.config.nav, 'Settings', 'Profile', 'Dashboard'];
  if (currentUser.role === 'supervisor' && !validSections.includes('Attendance DTR Verification')) {
    validSections.push('Attendance DTR Verification');
  }
  if (['monitor', 'teacher_monitor', 'teacher monitor'].includes(String(currentUser.role || '').toLowerCase().trim()) && !validSections.includes('DTR & Attendance Monitoring')) {
    validSections.push('DTR & Attendance Monitoring');
  }
  const match = validSections.find(section => slugify(section) === hash);
  if (match && match !== ctx.getSection()) {
    navigateToSection(match);
  } else if (!match) {
    const inPageTarget = typeof document !== 'undefined' ? document.getElementById(hash) : null;
    const workspaceEl = typeof document !== 'undefined' ? document.getElementById('workspaceContent') : null;
    if (inPageTarget && workspaceEl && workspaceEl.contains(inPageTarget)) {
      const currentSec = ctx.getSection();
      if (currentSec) {
        try {
          history.replaceState(null, '', `#${slugify(currentSec)}`);
        } catch (e) {}
      }
      if (typeof inPageTarget.scrollIntoView === 'function') {
        inPageTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    const fallbackSection = (currentUser.role === 'supervisor' && validSections.includes('Dashboard Overview')) ? 'Dashboard Overview' : 'Dashboard';
    const fallbackHash = `#${slugify(fallbackSection)}`;
    if (ctx.getSection() !== fallbackSection) {
      navigateToSection(fallbackSection);
    } else if (window.location.hash !== fallbackHash) {
      try {
        history.replaceState(null, '', fallbackHash);
      } catch (e) {}
    }
  }
}
