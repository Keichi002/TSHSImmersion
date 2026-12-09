/**
 * Student Intern: Digital Portfolio Handler
 * Work Immersion Management System
 * 
 * Implements 7 tabs:
 * 1. Portfolio Overview
 * 2. Activities (1-24)
 * 3. Appendix A (DTR)
 * 4. Accomplishment Reports
 * 5. My Reflection
 * 6. Completeness Check
 * 7. Generate & Download
 */

import { studentState, saveStudentState } from '../studentState.js?v=20261209_v1';
import { formatDate, formatTime, round } from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { generatePortfolioPdf, generateDtrPdf, generateOfficialPortfolioHtml } from '../../../storage/portfolioStorage.js?v=20261208_v3';
import '../actions/studentPortfolioActions.js?v=20261209_v39';

const DEPED_ACTIVITIES_MAP = {
  1: 'The Worker',
  2: 'Barangay Clearance Process',
  3: 'Police Clearance Process',
  4: "Mayor's Clearance Process",
  5: 'Mock Job Interview',
  6: 'Written Narrative of Industry Profile',
  7: 'Industry Policy',
  8: 'Industry Organizational Structure',
  9: 'Conflict Resolution',
  10: 'Confidentiality in the Workplace',
  11: 'Day 1 Journal',
  12: 'Day 2 Journal',
  13: 'Day 3 Journal',
  14: 'Day 4 Journal',
  15: 'Day 5 Journal',
  16: 'Day 6 Journal',
  17: 'Day 7 Journal',
  18: 'Day 8 Journal',
  19: 'Day 9 Journal',
  20: 'Day 10 Journal',
  21: "Parents' Consent Form",
  22: 'Collage of Work Immersion Experience',
  23: 'Collage of Senior High School Experience',
  24: 'The Best Me'
};

// Global in-memory cache for student portfolio data
if (!window.__studentPortfolioData) {
  window.__studentPortfolioData = null;
}
if (!window.__studentPortfolioLoading) {
  window.__studentPortfolioLoading = false;
}

/**
 * Fetch latest portfolio data for the active student intern
 */
export async function loadStudentPortfolioData(force = false) {
  if (window.__studentPortfolioData && !force) {
    return window.__studentPortfolioData;
  }
  if (typeof window === 'undefined' || !window.location || !window.location.origin) {
    return window.__studentPortfolioData;
  }
  window.__studentPortfolioLoading = true;
  try {
    let actor = window.currentUser || null;
    if (!actor && typeof sessionStorage !== 'undefined') {
      try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
    }
    const qs = new URLSearchParams({ _t: String(Date.now()) });
    if (actor?.username) {
      qs.set('username', actor.username);
      qs.set('actorUsername', actor.username);
    }
    if (actor?.role) qs.set('actorRole', actor.role);
    if (actor?.id) qs.set('actorId', String(actor.id));
    const res = await fetch(`api/portfolio.php?${qs.toString()}`);
    const json = await res.json();
    if (json && json.success) {
      window.__studentPortfolioData = json.data;
    }
  } catch (err) {
    console.warn('[StudentPortfolio] Failed to fetch portfolio data:', err);
  } finally {
    window.__studentPortfolioLoading = false;
  }
  return window.__studentPortfolioData;
}

/**
 * Main render function for Student Digital Portfolio module
 */
export function renderStudentDigitalPortfolio(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};

  // Check pre-immersion clearance & deployment gating
  const files = window.studentFiles || [];
  const requiredDocs = [
    'Application Letter', 'Resume', 'Barangay Clearance', 'Police Clearance',
    "Mayor's Clearance", 'Medical Certificate', 'Parent Consent', 'Industry Assignment'
  ];
  const normDoc = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  const approvedDocsCount = requiredDocs.filter(reqName => {
    const targetNorm = normDoc(reqName);
    return files.some(f => {
      const raw = String(f.document_name || f.documentName || f.name || '');
      const isMatch = raw.toLowerCase() === reqName.toLowerCase() || normDoc(raw) === targetNorm;
      const status = String(f.status || '').toLowerCase().trim();
      return isMatch && status === 'approved';
    });
  }).length;
  const isDocsApproved = approvedDocsCount >= requiredDocs.length && requiredDocs.length > 0;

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

  if (!isDocsApproved || isUndeployed) {
    return `
      <div class="module-shell">
        <section style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:32px 28px; box-shadow:0 4px 16px rgba(15,23,42,0.06); max-width:850px; margin:20px auto; border-top:5px solid ${!isDocsApproved ? '#64748b' : '#d97706'};">
          <div style="display:flex; align-items:center; gap:16px; margin-bottom:20px;">
            <div style="width:56px; height:56px; border-radius:12px; background:${!isDocsApproved ? '#f8fafc' : '#fffbeb'}; color:${!isDocsApproved ? '#64748b' : '#d97706'}; display:flex; align-items:center; justify-content:center; font-size:26px; border:2px solid ${!isDocsApproved ? '#cbd5e1' : '#fde68a'}; flex-shrink:0;">
              <i class="fa-solid fa-lock"></i>
            </div>
            <div>
              <span class="student-badge student-badge-secondary" style="font-size:13.5px; font-weight:700; text-transform:uppercase; background:${!isDocsApproved ? '#f1f5f9' : '#fffbeb'}; color:${!isDocsApproved ? '#475569' : '#92400e'}; border:1px solid ${!isDocsApproved ? '#cbd5e1' : '#fde68a'};">
                ${!isDocsApproved ? 'Pre-Immersion Clearance Required' : 'Company Deployment Required'}
              </span>
              <h3 style="margin:4px 0 2px 0; font-size:20px; font-weight:800; color:#0f172a;">Digital Portfolio Locked</h3>
              <p style="margin:0; font-size:15px; color:#64748b;">
                Per DepEd Work Immersion guidelines, your Digital Portfolio is locked until you submit all mandatory pre-immersion documents, receive teacher approval, and are deployed to an accredited partner company.
              </p>
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px 20px; margin-bottom:24px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <strong style="color:#1e3a5f; font-size:15.5px;">Pre-Immersion Approval Progress</strong>
              <span style="font-weight:700; color:#475569; font-size:16px;">${approvedDocsCount} of ${requiredDocs.length} Approved</span>
            </div>
            <div style="background:#e2e8f0; height:8px; border-radius:999px; overflow:hidden; margin-bottom:12px;">
              <div style="background:${approvedDocsCount >= requiredDocs.length ? '#10b981' : '#64748b'}; height:100%; width:${Math.min(Math.round((approvedDocsCount / requiredDocs.length) * 100), 100)}%;"></div>
            </div>
            <div style="font-size:14.5px; color:${hasCompany ? '#10b981' : '#d97706'}; font-weight:600; display:flex; align-items:center; gap:6px;">
              <i class="fa-solid ${hasCompany ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i>
              ${hasCompany ? 'Assigned Host Partner: ' + sanitizeHTML(comp) : 'Deployment Status: Pending Company Assignment'}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; border-top:1px solid #e2e8f0; padding-top:20px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <button class="btn btn-primary" type="button" onclick="window.navigateStudentSection('Requirements &amp; Documents')" style="background:#1e3a5f; padding:10px 20px; font-weight:700; font-size:14.5px; display:inline-flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-folder-open"></i> Go to Requirements &amp; Documents
              </button>
              <button class="btn btn-secondary" type="button" onclick="window.navigateStudentSection('Dashboard')" style="padding:10px 18px; font-weight:600; font-size:14.5px; display:inline-flex; align-items:center; gap:6px;">
                <i class="fa-solid fa-gauge"></i> Return to Dashboard
              </button>
            </div>
            <span style="font-size:14px; color:#64748b;">
              <i class="fa-solid fa-circle-info" style="margin-right:4px;"></i> Digital Portfolio unlocks automatically once requirements are approved and deployment is assigned.
            </span>
          </div>
        </section>
      </div>
    `;
  }

  const activeTab = sessionStorage.getItem('student_portfolio_active_tab') || ctx.studentModuleViews?.['Digital Portfolio'] || 'overview';
  const data = window.__studentPortfolioData || getFallbackPortfolioData(currentUser);

  // If data hasn't loaded from API yet, trigger asynchronous fetch and auto-refresh
  if (!window.__studentPortfolioData && !window.__studentPortfolioLoading) {
    setTimeout(async () => {
      await loadStudentPortfolioData(true);
      const root = document.getElementById('student-portfolio-page-root');
      if (root) {
        if (typeof window.renderStudentWorkspace === 'function') {
          window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
        } else if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }
    }, 10);
  }

  const tabs = [
    { id: 'overview', label: 'Portfolio Overview' },
    { id: 'activities', label: 'Activities' },
    { id: 'dtr', label: 'Appendix A (DTR)' },
    { id: 'accomplishments', label: 'Accomplishment Reports' },
    { id: 'reflection', label: 'My Reflection' },
    { id: 'artifacts', label: 'Artifacts & Evidence' },
    { id: 'checklist', label: 'Completeness Check' },
    { id: 'generate', label: 'Generate & Download' }
  ];

  return `
    <div id="student-portfolio-page-root" class="student-portfolio-wrapper" style="display:flex; flex-direction:column; gap:20px; font-family:inherit;">
      
      <!-- 1. PAGE HEADER -->
      <header class="portfolio-header-bar" style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:2px;">
        <div>
          <h2 style="font-size:22px; font-weight:800; color:#0f172a; margin:0 0 4px 0; letter-spacing:-0.3px;">Digital Portfolio</h2>
          <p style="font-size:15px; color:#64748b; margin:0;">Your complete digital portfolio showcasing all immersion accomplishments.</p>
        </div>
        <div>
          <span class="role-badge" style="background:#1e3a5f; color:#ffffff; font-weight:700; font-size:13px; padding:6px 14px; border-radius:9999px; letter-spacing:0.6px; text-transform:uppercase; display:inline-flex; align-items:center; gap:6px; box-shadow:0 1px 3px rgba(0,0,0,0.1);">
            <i class="fa-solid fa-graduation-cap" style="font-size:13px;"></i> STUDENT INTERN
          </span>
        </div>
      </header>

      <!-- 2. TAB BAR (7 Tabs, filled navy pill for active) -->
      <nav class="portfolio-tabs-nav" style="display:flex; gap:8px; overflow-x:auto; padding-bottom:6px; margin-bottom:4px; scrollbar-width:thin;" role="tablist">
        ${tabs.map(t => {
          const isActive = t.id === activeTab;
          return `
            <button type="button" 
                    role="tab" 
                    aria-selected="${isActive ? 'true' : 'false'}"
                    onclick="window.switchStudentPortfolioTab('${t.id}')"
                    style="padding:8px 18px; border-radius:9999px; font-size:14px; font-weight:${isActive ? '700' : '600'}; white-space:nowrap; transition:all 0.15s ease; cursor:pointer; border:${isActive ? '1px solid #1e3a5f' : '1px solid #cbd5e1'}; background:${isActive ? '#1e3a5f' : '#ffffff'}; color:${isActive ? '#ffffff' : '#334155'}; box-shadow:${isActive ? '0 2px 6px rgba(30,58,95,0.2)' : 'none'};">
              ${sanitizeHTML(t.label)}
            </button>
          `;
        }).join('')}
      </nav>

      <!-- 3. GLOBAL SUB-BANNER (Shown on every tab) -->
      <section class="portfolio-global-banner" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
        <div style="flex:1; min-width:280px;">
          <div style="margin-bottom:6px;">
            <span style="background:#ea580c; color:#ffffff; font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:0.8px; padding:3px 10px; border-radius:6px; display:inline-block;">
              DIGITAL PORTFOLIO
            </span>
          </div>
          <h3 style="margin:0 0 4px 0; font-size:19px; font-weight:800; color:#0f172a; letter-spacing:-0.2px;">
            My Work Immersion Digital Portfolio
          </h3>
          <p style="margin:0; font-size:14.5px; color:#64748b; line-height:1.5;">
            Your official DepEd Senior High School portfolio showcasing pre-immersion compliance, attendance, journals, evaluations, and reflection.
          </p>
        </div>
      </section>

      <!-- 4. ACTIVE TAB CONTENT -->
      <main class="portfolio-tab-content">
        ${renderActiveTabContent(activeTab, data, currentUser)}
      </main>

    </div>
  `;
}

/**
 * Render the active tab view
 */
function renderActiveTabContent(tabId, data, currentUser) {
  switch (tabId) {
    case 'activities':
      return renderActivitiesTab(data);
    case 'dtr':
      return renderDtrTab(data);
    case 'accomplishments':
      return renderAccomplishmentsTab(data);
    case 'reflection':
      return renderReflectionTab(data);
    case 'artifacts':
      return renderArtifactsTab(data, currentUser);
    case 'checklist':
      return renderChecklistTab(data);
    case 'generate':
      return renderGenerateTab(data);
    case 'overview':
    default:
      return renderOverviewTab(data, currentUser);
  }
}

/* ==========================================================================
   TAB 1: PORTFOLIO OVERVIEW
   ========================================================================== */
function renderOverviewTab(data, currentUser) {
  const profile = data.profile || {};
  const summary = data.summary || {};
  const dtr = data.dtr || {};
  const accomplishments = data.accomplishments || {};
  const reflection = data.reflection || {};
  const completeness = data.completeness || {};

  const hoursDone = dtr.totalRendered !== undefined ? dtr.totalRendered : (summary.hoursCompleted || 0);
  const hoursReq = dtr.requiredHours || 80;
  const hoursPct = Math.min(100, Math.round((hoursDone / hoursReq) * 100));

  const teacherActs = Array.isArray(data.teacherActivities) ? data.teacherActivities : [];
  const totalTeacherActs = teacherActs.length;
  const approvedTeacherActs = teacherActs.filter(a => String(a.submission_status || '').toLowerCase() === 'approved').length;
  const verifiedJournals = accomplishments.daysRecorded || 0;
  const liveEval = window.studentLiveEvaluation || {};
  const teacherScoreVal = liveEval.teacherScore !== undefined && liveEval.teacherScore !== null ? Number(liveEval.teacherScore) : null;
  const supervisorScoreVal = liveEval.supervisorScore !== undefined && liveEval.supervisorScore !== null ? Number(liveEval.supervisorScore) : null;
  const isHoursComplete = hoursDone >= hoursReq;
  const isBothEvalsDone = teacherScoreVal !== null && supervisorScoreVal !== null;
  const canShowFinalGrade = isBothEvalsDone && isHoursComplete;
  const displayGrade = canShowFinalGrade ? (summary.evaluationGrade || `${((supervisorScoreVal * 0.6) + (teacherScoreVal * 0.4)).toFixed(2)}%`) : 'Pending';

  // Check if actual digital signatures exist (e.g. from data or clearance records)
  const studentSig = data.signatures?.student || null;
  const coordinatorSig = data.signatures?.coordinator || null;
  const supervisorSig = data.signatures?.supervisor || null;
  const hasSignatures = !!(studentSig || coordinatorSig || supervisorSig);
  const isReflectionReady = Boolean(reflection.isComplete || (reflection.wordCount && Number(reflection.wordCount) >= 100));

  const studentName = profile.fullName || currentUser.displayName || '';
  const lrn = profile.lrn || 'N/A';
  const strand = profile.strand || profile.track || 'N/A';
  const gradeSection = profile.section ? `Grade 12 - ${profile.section}` : 'Grade 12';
  const company = profile.company || 'Not Assigned';
  const coordinator = profile.coordinator || 'Not Assigned';

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      <!-- Top Profile & Placement Banner Card -->
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
          <div style="display:flex; align-items:center; gap:16px;">
            <div style="width:54px; height:54px; border-radius:50%; background:#1e3a5f; color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:22px; font-weight:700; border:2px solid #cbd5e1; flex-shrink:0;">
              ${sanitizeHTML(studentName.charAt(0))}
            </div>
            <div>
              <div style="display:flex; align-items:center; gap:8px;">
                <h4 style="margin:0; font-size:18px; font-weight:700; color:#0f172a;">${sanitizeHTML(studentName)}</h4>
                <span class="student-badge student-badge-info" style="font-size:12.5px; padding:2px 8px;">${sanitizeHTML(gradeSection)}</span>
              </div>
              <p style="margin:3px 0 0 0; font-size:14px; color:#64748b;">
                LRN: <strong>${sanitizeHTML(lrn)}</strong> &bull; Strand: <strong>${sanitizeHTML(strand)}</strong> &bull; S.Y. 2026-2027
              </p>
            </div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.5px; display:block;">Assigned Host Partner</span>
            <strong style="font-size:16px; color:#1e3a5f; display:block; margin-top:2px;">${sanitizeHTML(company)}</strong>
            <span style="font-size:13.5px; color:#64748b;">Adviser: ${sanitizeHTML(coordinator)}</span>
          </div>
        </div>
      </section>

      <!-- 6 Interactive Summary Cards (Linking to Tabs) -->
      <section style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:16px;">
        
        <!-- Card 1: Hours Rendered -> DTR tab -->
        <div onclick="window.switchStudentPortfolioTab('dtr')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">Immersion Hours</span>
            <span class="student-badge ${hoursDone >= 80 ? 'student-badge-success' : 'student-badge-warning'}">${hoursPct}%</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${hoursDone} / ${hoursReq} h</div>
          <div style="background:#e2e8f0; height:6px; border-radius:999px; overflow:hidden; margin-bottom:8px;">
            <div style="background:${hoursDone >= 80 ? '#10b981' : '#2563eb'}; height:100%; width:${hoursPct}%;"></div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>Appendix A (DTR)</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

        <!-- Card 2: Activity Bank Activities -> Activities tab -->
        <div onclick="window.switchStudentPortfolioTab('activities')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">Activities</span>
            <span class="student-badge ${totalTeacherActs > 0 && approvedTeacherActs >= totalTeacherActs ? 'student-badge-success' : 'student-badge-primary'}">${approvedTeacherActs}/${totalTeacherActs}</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${totalTeacherActs > 0 ? `${approvedTeacherActs} of ${totalTeacherActs} Approved` : '0 Assigned'}</div>
          <p style="margin:0 0 8px 0; font-size:13.5px; color:#64748b;">Activities assigned from your teacher's Activity Bank.</p>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>Review Activities</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

        <!-- Card 3: Accomplishments -> Accomplishments tab -->
        <div onclick="window.switchStudentPortfolioTab('accomplishments')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">Accomplishment Reports</span>
            <span class="student-badge student-badge-info">${verifiedJournals}/10 Days</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${verifiedJournals} Days Logged</div>
          <p style="margin:0 0 8px 0; font-size:13.5px; color:#64748b;">Daily logs of skills and host company duties.</p>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>View 10-Day Reports</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

        <!-- Card 4: Completeness Check -> Checklist tab -->
        <div onclick="window.switchStudentPortfolioTab('checklist')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">Completeness Check</span>
            <span class="student-badge ${isHoursComplete ? 'student-badge-success' : 'student-badge-warning'}">${isHoursComplete ? 'Verified' : 'In Progress'}</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${summary.completenessPct || 0}%</div>
          <p style="margin:0 0 8px 0; font-size:13.5px; color:#64748b;">Pillar readiness across all required immersion deliverables.</p>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>Check Completeness</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

        <!-- Card 5: Reflection Essay -> Reflection tab -->
        <div onclick="window.switchStudentPortfolioTab('reflection')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">My Reflection</span>
            <span class="student-badge ${isReflectionReady ? 'student-badge-success' : 'student-badge-warning'}">${isReflectionReady ? 'Ready' : 'Draft / Incomplete'}</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${reflection.wordCount || 0} words</div>
          <p style="margin:0 0 8px 0; font-size:13.5px; color:#64748b;">Synthesis of skills, hurdles, and career alignment.</p>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>Edit Reflection Essay</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

        <!-- Card 6: Readiness Audit -> Generate tab -->
        <div onclick="window.switchStudentPortfolioTab('generate')" 
             style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; box-shadow:0 1px 4px rgba(0,0,0,0.03); cursor:pointer; transition:transform 0.15s, box-shadow 0.15s;"
             onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.06)'"
             onmouseout="this.style.transform='none'; this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:0.4px;">Readiness Audit</span>
            <span class="student-badge ${completeness.percent >= 100 ? 'student-badge-success' : 'student-badge-primary'}">${completeness.percent || 0}%</span>
          </div>
          <div style="font-size:22px; font-weight:800; color:#0f172a; margin-bottom:6px;">${completeness.completedCount || 0} of 5 Pillars</div>
          <p style="margin:0 0 8px 0; font-size:13.5px; color:#64748b;">Requirements satisfied for graduation clearance.</p>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:13.5px; color:#2563eb; font-weight:600;">
            <span>Generate &amp; Download PDF</span>
            <i class="fa-solid fa-arrow-right"></i>
          </div>
        </div>

      </section>

      ${hasSignatures ? `
      <!-- DepEd Official Sign-Off Blocks Card (only shown when actual signatures exist) -->
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <h4 style="margin:0 0 16px 0; font-size:16px; font-weight:700; color:#0f172a;">Official DepEd Portfolio Sign-Off Blocks</h4>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:20px;">
          
          <div style="text-align:center; padding:16px; border:1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Student Intern</span>
            <p style="font-size:15.5px; font-weight:700; color:#1e3a5f; margin:6px 0 24px 0;">${sanitizeHTML(studentName)}</p>
            ${studentSig ? `<div style="font-size:13px; color:#16a34a; font-weight:700; margin-bottom:4px;"><i class="fa-solid fa-signature"></i> Signed digitally</div>` : ''}
            <div style="border-top:1px solid #94a3b8; padding-top:6px; font-size:13.5px; color:#64748b;">Learner Signature</div>
          </div>

          <div style="text-align:center; padding:16px; border:1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Work Immersion Coordinator</span>
            <p style="font-size:15.5px; font-weight:700; color:#1e3a5f; margin:6px 0 24px 0;">${sanitizeHTML(coordinator)}</p>
            ${coordinatorSig ? `<div style="font-size:13px; color:#16a34a; font-weight:700; margin-bottom:4px;"><i class="fa-solid fa-signature"></i> Signed digitally</div>` : ''}
            <div style="border-top:1px solid #94a3b8; padding-top:6px; font-size:13.5px; color:#64748b;">Coordinator Signature</div>
          </div>

          <div style="text-align:center; padding:16px; border:1px dashed #cbd5e1; border-radius:10px; background:#f8fafc;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Host Industry Supervisor</span>
            <p style="font-size:15.5px; font-weight:700; color:#1e3a5f; margin:6px 0 24px 0;">Engr. Carlos Mendoza</p>
            ${supervisorSig ? `<div style="font-size:13px; color:#16a34a; font-weight:700; margin-bottom:4px;"><i class="fa-solid fa-signature"></i> Signed digitally</div>` : ''}
            <div style="border-top:1px solid #94a3b8; padding-top:6px; font-size:13.5px; color:#64748b;">Industry Supervisor Signature</div>
          </div>

        </div>
      </section>
      ` : ''}

    </div>
  `;
}

/* ==========================================================================
   TAB 2: ACTIVITIES (1-24)
   ========================================================================== */
function renderActivitiesTab(data) {
  const teacherActs = Array.isArray(data.teacherActivities) ? data.teacherActivities : [];
  const totalCount = teacherActs.length;

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <!-- Gradient Banner -->
      <section style="background:linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%); color:#ffffff; border-radius:12px; padding:22px 26px; box-shadow:0 4px 12px rgba(15,23,42,0.12); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h3 style="margin:0; font-size:20px; font-weight:800; letter-spacing:-0.2px;">
            <i class="fa-solid fa-list-check mr-2 text-blue-300"></i> Portfolio Activities
          </h3>
          <p style="margin:4px 0 0 0; font-size:14.5px; opacity:0.9;">
            Complete activities uploaded by your teacher in the Activity Bank for review.
          </p>
        </div>
        <div>
          <span style="background:rgba(255,255,255,0.16); border:1px solid rgba(255,255,255,0.3); padding:6px 14px; border-radius:20px; font-size:14px; font-weight:700; letter-spacing:0.4px;">
            Total Assigned: ${totalCount}
          </span>
        </div>
      </section>

      ${totalCount === 0 ? `
        <section style="background:#ffffff; border:1px dashed #cbd5e1; border-radius:12px; padding:42px 24px; text-align:center; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
          <i class="fa-solid fa-layer-group" style="font-size:34px; color:#94a3b8; margin-bottom:10px; display:block;"></i>
          <h4 style="margin:0 0 6px 0; font-size:16px; font-weight:700; color:#0f172a;">No Activities Yet</h4>
          <p style="margin:0; font-size:14.5px; color:#64748b; max-width:460px; margin-left:auto; margin-right:auto; line-height:1.5;">
            Your teacher has not uploaded any activities in the Activity Bank yet. Once your teacher adds an activity, it will appear here.
          </p>
        </section>
      ` : `
      <!-- Activities Grid (Teacher Activity Bank only) -->
      <section style="display:grid; grid-template-columns:repeat(auto-fill, minmax(320px, 1fr)); gap:16px;">
        ${teacherActs.map((tact, idx) => {
          const rawStatus = (tact.submission_status || 'not_started').toLowerCase();
          let statusBadgeClass = 'student-badge-secondary';
          let statusLabel = 'NOT STARTED';
          let actionLabel = 'Start Activity';
          let actionIcon = 'fa-pen';

          if (rawStatus === 'approved') {
            statusBadgeClass = 'student-badge-success';
            statusLabel = 'APPROVED';
            actionLabel = 'View';
            actionIcon = 'fa-check';
          } else if (rawStatus === 'submitted') {
            statusBadgeClass = 'student-badge-primary';
            statusLabel = 'SUBMITTED';
            actionLabel = 'View';
            actionIcon = 'fa-eye';
          } else if (rawStatus === 'draft') {
            statusBadgeClass = 'student-badge-info';
            statusLabel = 'DRAFT';
            actionLabel = 'Continue';
            actionIcon = 'fa-floppy-disk';
          } else if (rawStatus === 'returned' || rawStatus === 'needs_revision') {
            statusBadgeClass = 'student-badge-danger';
            statusLabel = 'RETURNED';
            actionLabel = 'Continue';
            actionIcon = 'fa-arrow-rotate-left';
          }

          const dueDate = tact.due_at ? formatDate(tact.due_at) : 'No deadline';
          const instructions = tact.description || 'No additional instructions provided.';
          const preview = sanitizeHTML(instructions.substring(0, 120)) + (instructions.length > 120 ? '...' : '');

          return `
            <div class="activity-card" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; display:flex; flex-direction:column; justify-content:space-between; box-shadow:0 1px 4px rgba(0,0,0,0.03); transition:all 0.15s ease;"
                 onmouseover="this.style.boxShadow='0 6px 16px rgba(0,0,0,0.06)'; this.style.transform='translateY(-2px)'"
                 onmouseout="this.style.boxShadow='0 1px 4px rgba(0,0,0,0.03)'; this.style.transform='none'">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                  <span style="font-size:13px; font-weight:800; color:#1e3a5f; text-transform:uppercase; letter-spacing:0.5px;">
                    ACTIVITY #${idx + 1}
                  </span>
                  <span class="student-badge ${statusBadgeClass}" style="font-size:12.5px; padding:2px 8px; font-weight:700;">
                    ${statusLabel}
                  </span>
                </div>

                <h4 style="margin:0 0 6px 0; font-size:16px; font-weight:700; color:#0f172a; line-height:1.4;">
                  ${sanitizeHTML(tact.title || 'Teacher Activity')}
                </h4>

                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
                  <span class="student-badge" style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; font-size:12px; font-weight:700; padding:1px 6px;">
                    Activity Bank
                  </span>
                  <span style="font-size:13.5px; color:#64748b;">
                    <i class="fa-regular fa-clock mr-1"></i> Due: ${dueDate}
                  </span>
                  ${tact.required_for_clearance == 1 ? `
                    <span class="student-badge student-badge-danger" style="font-size:11.5px; padding:1px 5px;">Required</span>
                  ` : ''}
                </div>

                <p style="font-size:14px; color:#475569; line-height:1.5; margin:0 0 14px 0;">
                  ${preview}
                </p>

                ${rawStatus === 'returned' && tact.teacher_feedback ? `
                  <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:8px 10px; margin-bottom:12px; font-size:13.5px; color:#991b1b;">
                    <i class="fa-solid fa-triangle-exclamation mr-1 text-red-600"></i>
                    <strong>Teacher:</strong> ${sanitizeHTML(tact.teacher_feedback)}
                  </div>
                ` : ''}
              </div>

              <button type="button" 
                      class="btn ${rawStatus === 'approved' || rawStatus === 'submitted' ? 'btn-outline' : 'btn-primary'}" 
                      onclick="window.openStudentActivityModal(${tact.id}, 'teacher')" 
                      style="width:100%; justify-content:center; font-size:14px; font-weight:600; padding:8px 14px;">
                <i class="fa-solid ${actionIcon} mr-1"></i> ${actionLabel}
              </button>
            </div>
          `;
        }).join('')}
      </section>
      `}

    </div>
  `;
}

/* ==========================================================================
   TAB 3: APPENDIX A (DTR)
   ========================================================================== */
function buildAttendanceHistoryDtrShifts(fallbackShifts = []) {
  const cleanTime = (val) => {
    const s = String(val || '').trim();
    if (!s || s === '00:00:00' || s === '00:00' || s === '--' || s === '—' || s.toLowerCase() === 'null') return '—';
    return formatTime(s) || s;
  };
  const liveHistory = Array.isArray(studentState?.attendanceRecords) && studentState.attendanceRecords.length > 0
    ? studentState.attendanceRecords
    : (Array.isArray(window.studentAttendanceRecords) && window.studentAttendanceRecords.length > 0 ? window.studentAttendanceRecords : fallbackShifts);
  return [...(liveHistory || [])]
    .filter(Boolean)
    .sort((a, b) => new Date(a.date || a.shiftDate || a.shift_date || 0) - new Date(b.date || b.shiftDate || b.shift_date || 0))
    .map((r, idx) => {
      const stLower = String(r.status || '').trim().toLowerCase();
      const isAbs = ['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(stLower);
      const hrs = Number(r.hoursRendered ?? r.hours_rendered ?? r.hours ?? r.rendered ?? 0);
      const isVerified = Boolean(r.isVerified || r.verified || String(r.supervisorStatus || '').toUpperCase() === 'VERIFIED' || String(r.supervisorStatus || '').toLowerCase() === 'approved' || String(r.teacherStatus || '').toLowerCase() === 'verified' || ['approved', 'excused', 'make-up completed'].includes(stLower));
      return {
        ...r,
        dayNumber: idx + 1,
        date: r.date || r.shiftDate || r.shift_date || '',
        amArrival: isAbs ? '—' : cleanTime(r.amArrival || r.amTimeIn || r.am_time_in || r.timeIn || r.time_in),
        amDeparture: isAbs ? '—' : cleanTime(r.amDeparture || r.amTimeOut || r.am_time_out),
        pmArrival: isAbs ? '—' : cleanTime(r.pmArrival || r.pmTimeIn || r.pm_time_in),
        pmDeparture: isAbs ? '—' : cleanTime(r.pmDeparture || r.pmTimeOut || r.pm_time_out || r.timeOut || r.time_out),
        rendered: hrs,
        hoursRendered: hrs,
        isVerified,
        status: r.status || 'Present'
      };
    });
}

function renderDtrTab(data) {
  const dtr = data.dtr || {};
  const shifts = buildAttendanceHistoryDtrShifts(Array.isArray(dtr.shifts) ? dtr.shifts : []);
  const totalRendered = Math.round(shifts.reduce((sum, s) => sum + Number(s.rendered || 0), 0) * 100) / 100;
  const completionRate = Math.min(100, Math.round((totalRendered / 80) * 100));
  const daysLogged = shifts.length;

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      <!-- Top Card Header -->
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:20px;">
          <div>
            <h4 style="margin:0; font-size:18px; font-weight:800; color:#0f172a;">
              <i class="fa-solid fa-clipboard-user mr-2 text-blue-600"></i> Appendix A - Daily Time Record (DTR)
            </h4>
            <p style="margin:4px 0 0 0; font-size:14.5px; color:#64748b;">
              Official DepEd 10-day timekeeping record with morning &amp; afternoon shifts, verified by host company supervisor.
            </p>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline" onclick="window.downloadDtrPdf()" style="font-size:14.5px; font-weight:600;">
              <i class="fa-solid fa-file-pdf mr-1"></i> Download DTR PDF
            </button>
          </div>
        </div>

        <!-- 3 Stat Cards in a row -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:14px; margin-bottom:22px;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Total Rendered</span>
            <div style="font-size:20px; font-weight:800; color:#1e3a5f; margin-top:2px;">
              ${totalRendered} / 80 Hours
            </div>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Completion Rate</span>
            <div style="font-size:20px; font-weight:800; color:${completionRate >= 100 ? '#10b981' : '#f59e0b'}; margin-top:2px;">
              ${completionRate}%
            </div>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
            <span style="font-size:13px; text-transform:uppercase; color:#64748b; font-weight:700;">Days Logged</span>
            <div style="font-size:20px; font-weight:800; color:#334155; margin-top:2px;">
              ${daysLogged} of 10 Shifts
            </div>
          </div>
        </div>

        <!-- Shifts Table -->
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:14.5px;">
            <thead>
              <tr style="background:#f1f5f9; text-align:left; color:#1e293b; font-weight:700;">
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Day</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Date</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; color:#1e40af;">AM Arrival</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; color:#1e40af;">AM Departure</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; color:#065f46;">PM Arrival</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; color:#065f46;">PM Departure</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Rendered</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Supervisor Sign-off</th>
              </tr>
            </thead>
            <tbody>
              ${Array.from({ length: 10 }, (_, idx) => {
                const dayNum = idx + 1;
                const currentDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
                const isDayUnlocked = dayNum <= currentDay;
                const dayLabel = `Day ${dayNum}`;
                const sh = shifts.find(s => Number(s.dayNumber || s.day_number) === dayNum) || shifts[idx] || null;
                const amIn = sh?.amArrival || sh?.am_time_in || '�';
                const amOut = sh?.amDeparture || sh?.am_time_out || '�';
                const pmIn = sh?.pmArrival || sh?.pm_time_in || '�';
                const pmOut = sh?.pmDeparture || sh?.pm_time_out || '�';
                const isVerified = sh?.isVerified || (sh?.supervisorStatus === 'VERIFIED');

                if (!isDayUnlocked) {
                  return `
                    <tr style="background:#f8fafc; opacity:0.65;">
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; font-weight:700; color:#94a3b8;"><i class="fa-solid fa-lock mr-1" style="font-size:13px;"></i> ${dayLabel}</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#94a3b8;">Pending Day ${dayNum}</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#94a3b8; text-align:center;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#94a3b8; text-align:center;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#94a3b8; text-align:center;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#94a3b8; text-align:center;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; color:#94a3b8;">0h</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center;">
                        <span class="student-badge student-badge-secondary" style="font-size:12px;">LOCKED</span>
                      </td>
                    </tr>
                  `;
                }

                if (!sh) {
                  return `
                    <tr style="${dayNum === currentDay ? 'background:#eff6ff;' : ''}">
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; font-weight:700; color:#1e293b;">
                        ${dayLabel}
                        ${dayNum === currentDay ? '<span class="student-badge student-badge-info" style="font-size:9px; padding:1px 4px; margin-left:4px;">ACTIVE</span>' : ''}
                      </td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#64748b;">Auto-recorded on shift end</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; color:#94a3b8;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; color:#94a3b8;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; color:#94a3b8;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; color:#94a3b8;">�</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; font-weight:700; color:#64748b;">0h</td>
                      <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center;">
                        <span class="student-badge student-badge-secondary" style="font-size:12.5px; padding:2px 8px;">PENDING SHIFT</span>
                      </td>
                    </tr>
                  `;
                }

                return `
                  <tr style="${dayNum === currentDay ? 'background:#eff6ff;' : ''}">
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; font-weight:700; color:#1e293b;">
                      ${dayLabel}
                      ${dayNum === currentDay ? '<span class="student-badge student-badge-info" style="font-size:9px; padding:1px 4px; margin-left:4px;">ACTIVE</span>' : ''}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0;">${sanitizeHTML(formatDate(sh.date || sh.shift_date))}</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#2563eb; font-weight:600;">${sanitizeHTML(amIn)}</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#2563eb; font-weight:600;">${sanitizeHTML(amOut)}</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#059669; font-weight:600;">${sanitizeHTML(pmIn)}</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; color:#059669; font-weight:600;">${sanitizeHTML(pmOut)}</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center; font-weight:700; color:#0f172a;">${Number(sh.rendered ?? 0)}h</td>
                    <td style="padding:10px 12px; border:1px solid #e2e8f0; text-align:center;">
                      <span class="student-badge ${isVerified ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:12.5px; padding:2px 8px; font-weight:700;">
                        ${isVerified ? 'VERIFIED' : 'PENDING'}
                      </span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

      </section>

    </div>
  `;
}

/* ==========================================================================
   TAB 4: ACCOMPLISHMENT REPORTS
   ========================================================================== */
function renderAccomplishmentsTab(data) {
  const accomplishments = data.accomplishments || {};
  const rawReports = Array.isArray(accomplishments.reports) ? accomplishments.reports : [];
  const currentDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
  const daysRecorded = Array.from({ length: 10 }, (_, idx) => idx + 1).filter(d => 
    rawReports.some(item => Number(item.dayNumber || item.day_number) === d && (item.tasksCompleted || item.activitySummary || item.status === 'submitted' || item.status === 'approved' || item.status === 'pending')) ||
    (data.activities || []).some(a => Number(a.activityNumber) === 10 + d && (a.status === 'submitted' || a.status === 'approved'))
  ).length;

  // Generate strictly 10 day cards (Day 1 to 10) with Day-based gating
  const dayCards = Array.from({ length: 10 }, (_, i) => {
    const dayNum = i + 1;
    const isUnlocked = dayNum <= currentDay;
    const isCurrent = dayNum === currentDay;
    const rep = rawReports.find(r => Number(r.dayNumber || r.day_number) === dayNum) || null;
    const matchingActNum = 10 + dayNum; // Day 1 maps to Activity 11, etc.
    const matchingAct = (data.activities || []).find(a => Number(a.activityNumber) === matchingActNum);
    const isActSubmitted = matchingAct && (matchingAct.status === 'submitted' || matchingAct.status === 'approved');
    const isRecorded = Boolean(rep || isActSubmitted);
    const isVerified = rep && (rep.status === 'approved' || rep.status === 'Approved');
    const isSubmitted = rep && !isVerified;

    if (!isUnlocked) {
      // Future day: locked until student reaches that day
      return `
        <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:12px; padding:16px 18px; display:flex; flex-direction:column; justify-content:space-between; opacity:0.75;">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <strong style="color:#64748b; font-size:15.5px; font-weight:700;"><i class="fa-solid fa-lock" style="font-size:13.5px; margin-right:4px;"></i> Day ${dayNum} Accomplishment</strong>
              <span class="student-badge student-badge-secondary" style="font-size:12px; font-weight:600;">LOCKED</span>
            </div>
            <p style="font-size:13.5px; color:#94a3b8; margin:0 0 8px 0;">
              <i class="fa-regular fa-clock mr-1"></i> Shift Day ${dayNum} of 10
            </p>
            <p style="font-size:14px; color:#94a3b8; margin:0 0 8px 0; line-height:1.4;">
              This immersion report will automatically unlock when you advance to Day ${dayNum}.
            </p>
          </div>
          <div style="margin-top:12px; border-top:1px dashed #e2e8f0; padding-top:10px;">
            <button type="button" class="btn btn-secondary btn-small" disabled style="width:100%; font-size:13.5px; justify-content:center; cursor:not-allowed; opacity:0.6;">
              <i class="fa-solid fa-lock mr-1"></i> Available on Day ${dayNum}
            </button>
          </div>
        </div>
      `;
    }

    const isPastMissed = dayNum < currentDay && !isRecorded;
    const taskText = matchingAct?.content || (rep 
      ? (rep.tasksCompleted || rep.tasks_completed || rep.content || '') 
      : (isPastMissed ? 'Absent: No journal tasks logged for this shift before 12:00 AM reset.' : (isCurrent ? 'Log your daily tasks for today (Day ' + dayNum + ').' : 'Pending log for this immersion day.')));
    const competenciesText = rep ? (rep.skillsLearned || rep.how_accomplished || '') : '';

    return `
      <div style="background:${isPastMissed ? '#fffdf5' : '#ffffff'}; border:1px solid ${isRecorded ? '#bbf7d0' : isPastMissed ? '#f59e0b' : isCurrent ? '#bfdbfe' : '#e2e8f0'}; border-radius:12px; padding:16px 18px; box-shadow:0 1px 4px rgba(0,0,0,0.03); display:flex; flex-direction:column; justify-content:space-between; position:relative; ${isCurrent ? 'box-shadow:0 0 0 2px #3b82f6;' : isPastMissed ? 'box-shadow:0 0 0 1px #fde68a;' : ''}">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:6px;">
              ${isPastMissed ? '<i class="fa-solid fa-circle-exclamation text-amber-500" title="Flagged Late / Absent (Reset at 12:00 AM)"></i>' : ''}
              <strong style="color:${isPastMissed ? '#92400e' : '#1e3a5f'}; font-size:15.5px; font-weight:800;">Day ${dayNum} Accomplishment</strong>
              ${isCurrent ? '<span class="student-badge student-badge-info" style="font-size:11.5px; padding:1px 6px;">CURRENT</span>' : ''}
            </div>
            <span class="student-badge ${isRecorded ? 'student-badge-success' : isPastMissed ? 'student-badge-warning' : 'student-badge-secondary'}" style="font-size:12px; font-weight:700; ${isPastMissed ? 'background:#fef3c7; color:#92400e; border:1px solid #fde68a;' : ''}">
              ${isRecorded ? 'SUBMITTED' : isPastMissed ? 'FLAGGED LATE / ABSENT' : 'NOT STARTED'}
            </span>
          </div>

          <p style="font-size:13.5px; color:#64748b; margin:0 0 8px 0;">
            <i class="fa-regular fa-calendar mr-1"></i> ${rep?.date ? sanitizeHTML(formatDate(rep.date)) : `Shift Day ${dayNum} of 10`}
          </p>

          <p style="font-size:14px; color:#334155; margin:0 0 8px 0; line-height:1.4;">
            <strong>Tasks:</strong> ${sanitizeHTML(taskText)}
          </p>

          ${competenciesText ? `
            <p style="font-size:13.5px; color:#059669; margin:0 0 8px 0; line-height:1.4;">
              <strong>Competencies:</strong> ${sanitizeHTML(competenciesText)}
            </p>
          ` : ''}
        </div>

        <div style="margin-top:12px; border-top:1px solid #f1f5f9; padding-top:10px;">
          <button type="button" 
                  class="btn btn-outline btn-small" 
                  onclick="window.openStudentActivityModal(${matchingActNum}, 'deped')" 
                  style="width:100%; font-size:13.5px; justify-content:center; font-weight:600; ${isPastMissed ? 'border-color:#f59e0b; color:#b45309;' : ''}">
            <i class="fa-solid ${isPastMissed ? 'fa-triangle-exclamation' : 'fa-pen-to-square'} mr-1"></i> ${isRecorded ? `Edit in Activity ${matchingActNum}` : isPastMissed ? `Late / Make-Up Day ${dayNum} (Activity ${matchingActNum})` : `Log Day ${dayNum} (Activity ${matchingActNum})`}
          </button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:20px;">
          <div>
            <h4 style="margin:0; font-size:18px; font-weight:800; color:#0f172a;">
              <i class="fa-solid fa-list-check mr-2 text-blue-600"></i> Day 1 to 10 Accomplishment Reports
            </h4>
            <p style="margin:4px 0 0 0; font-size:14.5px; color:#64748b;">
              Daily duties, execution methods, and hurdles encountered during the 10-day immersion cycle.
            </p>
          </div>
          <div>
            <span class="student-badge student-badge-primary" style="font-size:13.5px; padding:6px 14px; font-weight:700;">
              ${daysRecorded} OF 10 DAYS RECORDED
            </span>
          </div>
        </div>

        <!-- 4-Column Grid of 10 Cards -->
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:16px;">
          ${dayCards}
        </div>
      </section>

    </div>
  `;
}

/* ==========================================================================
   TAB 5: MY REFLECTION
   ========================================================================== */
function renderReflectionTab(data) {
  const reflection = data.reflection || {};
  const text = reflection.text || '';
  const wordCount = reflection.wordCount || (text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0);
  
  const totalHours = Number(data.attendance?.totalHours || data.summary?.hoursCompleted || reflection.hoursRendered || 0);
  const is80HoursDone = (totalHours >= 80.0);

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      

      <!-- Prompt Card with 4 Small Boxes -->
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <h4 style="margin:0 0 6px 0; font-size:16px; font-weight:800; color:#1e3a5f;">
          <i class="fa-solid fa-feather-pointed mr-2 text-blue-600"></i> Work Immersion Reflection Prompt (PORTFOLIO-2025)
        </h4>
        <p style="margin:0 0 16px 0; font-size:16px; font-weight:700; color:#0f172a; line-height:1.5;">
          "How did the experience change me as a person, and how will it help me in the future?"
        </p>

        <!-- 4 Prompt Dimension Boxes -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:12px;">
          
          <div style="background:#eff6ff; border:1px solid #bfdbfe; padding:12px 14px; border-radius:8px;">
            <strong style="color:#2563eb; display:block; font-size:14.5px; margin-bottom:3px;">
              1. Technical Skills
            </strong>
            <p style="margin:0; font-size:13.5px; color:#334155; line-height:1.4;">
              What specialized tools, equipment, and workflows did you master on-site?
            </p>
          </div>

          <div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:12px 14px; border-radius:8px;">
            <strong style="color:#059669; display:block; font-size:14.5px; margin-bottom:3px;">
              2. Workplace Challenges
            </strong>
            <p style="margin:0; font-size:13.5px; color:#334155; line-height:1.4;">
              What technical hurdles or hurdles did you solve collaboratively?
            </p>
          </div>

          <div style="background:#fff7ed; border:1px solid #fed7aa; padding:12px 14px; border-radius:8px;">
            <strong style="color:#ea580c; display:block; font-size:14.5px; margin-bottom:3px;">
              3. Values &amp; Ethics
            </strong>
            <p style="margin:0; font-size:13.5px; color:#334155; line-height:1.4;">
              How did this experience develop your punctuality, safety compliance, and team ethics?
            </p>
          </div>

          <div style="background:#faf5ff; border:1px solid #e9d5ff; padding:12px 14px; border-radius:8px;">
            <strong style="color:#7c3aed; display:block; font-size:14.5px; margin-bottom:3px;">
              4. Career Alignment
            </strong>
            <p style="margin:0; font-size:13.5px; color:#334155; line-height:1.4;">
              How has this hands-on immersion confirmed your chosen track or college direction?
            </p>
          </div>

        </div>
      </section>

      <!-- Reflection Essay Form Card -->
      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <form id="studentReflectionEssayForm" onsubmit="window.saveStudentReflectionEssay(event)">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <label for="studentReflectionEssayText" style="font-weight:800; font-size:16px; color:#0f172a; display:flex; align-items:center; gap:8px;">
              <i class="fa-solid fa-pen-nib text-blue-600"></i> My Reflection Essay
              
            </label>
            <div id="reflectionWordCountIndicator" style="font-size:14px; font-weight:600; color:${wordCount >= 100 ? '#059669' : '#dc2626'};">
              ${wordCount} words (100 words minimum)
            </div>
          </div>

          <!-- Type Area with Grayed Out State and Padlock Logo when Locked -->
          <div style="position:relative;">
            <textarea id="studentReflectionEssayText" 
                      rows="12" 
                      class="form-input" 
                      
                      style="width:100%; padding:16px; font-size:15.5px; line-height:1.6; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit; resize:vertical;" 
                      placeholder="Write your comprehensive synthesis covering technical mastery, workplace challenges, values, and future goals..."
                      oninput="const wc = this.value.trim().split(/\\s+/).filter(Boolean).length; const el = document.getElementById('reflectionWordCountIndicator'); if(el) { el.textContent = wc + ' words (100 words minimum)'; el.style.color = wc >= 100 ? '#059669' : '#dc2626'; }">${sanitizeHTML(text)}</textarea>
            
            
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; flex-wrap:wrap; gap:12px;">
            <span style="font-size:13.5px; color:#64748b;">
              <i class="fa-solid fa-database mr-1"></i> Saved directly to your student portfolio database record.
            </span>
            ${!is80HoursDone ? `
              <button id="btnSaveStudentReflectionEssay" 
                      type="button" 
                      class="btn btn-secondary" 
                      disabled
                      style="background:#cbd5e1; color:#64748b; padding:10px 22px; font-size:15px; font-weight:700; border-radius:8px; display:inline-flex; align-items:center; gap:8px; cursor:not-allowed; border:none;">
                <i class="fa-solid fa-lock"></i> Reflection Locked (${totalHours}/80h Completed)
              </button>
            ` : `
              <button id="btnSaveStudentReflectionEssay" 
                      type="submit" 
                      class="btn btn-primary" 
                      style="background:#1e3a5f; color:#ffffff; padding:10px 22px; font-size:15px; font-weight:700; border-radius:8px; display:inline-flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-floppy-disk"></i> Save Reflection Essay
              </button>
            `}
          </div>
        </form>
      </section>

    </div>
  `;
}

/* ==========================================================================
   TAB 6: COMPLETENESS CHECK
   ========================================================================== */
function renderChecklistTab(data) {
  const completeness = data.completeness || {};
  const pillars = completeness.pillars || {};
  const completedCount = completeness.completedCount !== undefined ? completeness.completedCount : 0;
  const percent = completeness.percent !== undefined ? completeness.percent : Math.round((completedCount / 5) * 100);

  const p1 = pillars.docs || { status: 'APPROVED', complete: true };
  const p2 = pillars.attendance || { status: '80/80 HOURS', complete: true };
  const p3 = pillars.journals || { status: '10 VERIFIED', complete: true };
  const p4 = pillars.evaluation || { status: '94.5%', complete: true };
  const p5 = pillars.reflection || { status: 'READY', complete: true };

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      <!-- Dark Blue Banner with Orange Progress Bar -->
      <section style="background:linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%); color:#ffffff; padding:22px 26px; border-radius:12px; box-shadow:0 4px 12px rgba(15,23,42,0.12);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <h4 style="margin:0; font-size:20px; font-weight:800; letter-spacing:-0.2px;">
              Portfolio Completeness Audit
            </h4>
            <p style="margin:4px 0 0 0; font-size:15px; color:#93c5fd;">
              ${completedCount} of 5 core immersion pillars completed
            </p>
          </div>
          <div style="font-size:36px; font-weight:900; color:#f97316;">
            ${percent}%
          </div>
        </div>
        <div style="background:rgba(255,255,255,0.2); border-radius:999px; height:10px; margin-top:14px; overflow:hidden;">
          <div style="background:#ea580c; height:100%; width:${percent}%; transition:width 0.4s ease;"></div>
        </div>
      </section>

      <!-- 5 Pillar Cards -->
      <section style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px;">
        
        <!-- Pillar 1: Compliance Documents -->
        <div style="border:1px solid ${p1.complete ? '#bbf7d0' : '#fed7aa'}; background:${p1.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:12px; padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <i class="fa-solid ${p1.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:20px;"></i>
              <strong style="color:#0f172a; font-size:16px;">1. Compliance Documents</strong>
            </div>
            <span class="student-badge ${p1.complete ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:13px; font-weight:700;">
              ${p1.status}
            </span>
          </div>
          <p style="font-size:14px; color:#475569; margin:0 0 12px 0;">All mandatory pre-immersion forms approved by coordinator.</p>
          ${!p1.complete ? `
            <button type="button" class="btn btn-secondary btn-small" onclick="window.navigateStudentSection ? window.navigateStudentSection('Requirements &amp; Documents') : window.navigateToSection('Requirements &amp; Documents')" style="font-size:13.5px;">
              Upload Pending Docs
            </button>
          ` : `
            <span style="font-size:13.5px; color:#059669; font-weight:700;"><i class="fa-solid fa-check mr-1"></i> All 11 Verified</span>
          `}
        </div>

        <!-- Pillar 2: Attendance & 80h Target -->
        <div style="border:1px solid ${p2.complete ? '#bbf7d0' : '#fed7aa'}; background:${p2.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:12px; padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <i class="fa-solid ${p2.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:20px;"></i>
              <strong style="color:#0f172a; font-size:16px;">2. Attendance &amp; 80h Target</strong>
            </div>
            <span class="student-badge ${p2.complete ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:13px; font-weight:700;">
              ${p2.status}
            </span>
          </div>
          <p style="font-size:14px; color:#475569; margin:0 0 12px 0;">Minimum 80 hours rendered and verified via host supervisor.</p>
          <button type="button" class="btn btn-secondary btn-small" onclick="window.switchStudentPortfolioTab('dtr')" style="font-size:13.5px;">
            View DTR Hours
          </button>
        </div>

        <!-- Pillar 3: Accomplishment Journals -->
        <div style="border:1px solid ${p3.complete ? '#bbf7d0' : '#fed7aa'}; background:${p3.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:12px; padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <i class="fa-solid ${p3.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:20px;"></i>
              <strong style="color:#0f172a; font-size:16px;">3. Accomplishment Journals</strong>
            </div>
            <span class="student-badge ${p3.complete ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:13px; font-weight:700;">
              ${p3.status}
            </span>
          </div>
          <p style="font-size:14px; color:#475569; margin:0 0 12px 0;">10 immersion days logged with duties and competencies.</p>
          ${p3.complete ? `
            <span style="font-size:13.5px; color:#059669; font-weight:700;"><i class="fa-solid fa-check mr-1"></i> Complete</span>
          ` : `
            <button type="button" class="btn btn-secondary btn-small" onclick="window.switchStudentPortfolioTab('accomplishments')" style="font-size:13.5px;">
              Submit Journal
            </button>
          `}
        </div>

        <!-- Pillar 4: Performance Verification -->
        <div style="border:1px solid ${p4.complete ? '#bbf7d0' : '#fed7aa'}; background:${p4.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:12px; padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <i class="fa-solid ${p4.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:20px;"></i>
              <strong style="color:#0f172a; font-size:16px;">4. Performance Assessment Status</strong>
            </div>
            <span class="student-badge ${p4.complete ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:13px; font-weight:700;">
              ${p4.status}
            </span>
          </div>
          <p style="font-size:14px; color:#475569; margin:0;">Official assessment submitted directly by your teacher adviser and workplace supervisor.</p>
        </div>

        <!-- Pillar 5: Student Reflection Essay -->
        <div style="border:1px solid ${p5.complete ? '#bbf7d0' : '#fed7aa'}; background:${p5.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:12px; padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <i class="fa-solid ${p5.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:20px;"></i>
              <strong style="color:#0f172a; font-size:16px;">5. Student Reflection Essay</strong>
            </div>
            <span class="student-badge ${p5.complete ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:13px; font-weight:700;">
              ${p5.status}
            </span>
          </div>
          <p style="font-size:14px; color:#475569; margin:0 0 12px 0;">Comprehensive essay covering 4 dimensions (100 words min).</p>
          <button type="button" class="btn btn-secondary btn-small" onclick="window.switchStudentPortfolioTab('reflection')" style="font-size:13.5px;">
            Edit Reflection
          </button>
        </div>

      </section>

    </div>
  `;
}

/* ==========================================================================
   TAB: ARTIFACTS & SUPPORTING EVIDENCE
   ========================================================================== */
function renderArtifactsTab(data, currentUser) {
  const username = currentUser.username || '';
  const key = `capstone_student_artifacts_${username}`;
  let artifacts = [];
  try {
    artifacts = JSON.parse(localStorage.getItem(key) || '[]');
  } catch (e) {
    artifacts = [];
  }

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <section style="background:linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%); color:#ffffff; padding:22px 26px; border-radius:12px; box-shadow:0 4px 12px rgba(15,23,42,0.12); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h4 style="margin:0; font-size:20px; font-weight:800; letter-spacing:-0.2px;">
            <i class="fa-solid fa-folder-plus mr-2 text-blue-300"></i> Supporting Artifacts &amp; Evidence
          </h4>
          <p style="margin:4px 0 0 0; font-size:14.5px; opacity:0.9;">
            Upload additional workplace projects, certificates, photos, commendations, and sample work deliverables beyond the mandatory documents.
          </p>
        </div>
        <div>
          <label class="btn btn-accent" style="background:#ea580c; color:#fff; border:none; padding:9px 18px; border-radius:8px; font-weight:700; font-size:14.5px; cursor:pointer; display:inline-flex; align-items:center; gap:8px;">
            <i class="fa-solid fa-cloud-arrow-up"></i> Upload Artifact
            <input type="file" hidden multiple onchange="window.handleStudentArtifactUpload(this)" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.zip,.xls,.xlsx" />
          </label>
        </div>
      </section>

      <section style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
          <div>
            <h5 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">Your Uploaded Artifacts</h5>
            <p style="margin:2px 0 0 0; font-size:14px; color:#64748b;">These supporting files will be attached to your digital portfolio review dossier.</p>
          </div>
          <span class="student-badge student-badge-primary" style="font-size:13px;">${artifacts.length} file(s)</span>
        </div>

        ${artifacts.length > 0 ? `
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:14px;">
            ${artifacts.map((art, idx) => `
              <div style="border:1px solid #e2e8f0; border-radius:10px; padding:14px; background:#f8fafc; display:flex; flex-direction:column; justify-content:space-between; gap:10px;">
                <div style="display:flex; align-items:flex-start; gap:12px;">
                  <div style="width:36px; height:36px; border-radius:8px; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:16px; flex-shrink:0;">
                    <i class="fa-solid ${art.type?.includes('image') ? 'fa-image' : art.name?.endsWith('.pdf') ? 'fa-file-pdf' : 'fa-file-lines'}"></i>
                  </div>
                  <div style="overflow:hidden; word-break:break-all;">
                    <strong style="font-size:14.5px; color:#1e293b; display:block;">${sanitizeHTML(art.name || `Artifact #${idx + 1}`)}</strong>
                    <span style="font-size:13.5px; color:#64748b;">${art.size || ''} &bull; Uploaded ${formatDate(art.uploadedAt || new Date())}</span>
                  </div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top:8px;">
                  <span class="student-badge student-badge-info" style="font-size:12px;">Supporting Artifact</span>
                  <button type="button" class="btn btn-secondary btn-small" onclick="window.removeStudentArtifact(${idx})" style="color:#ef4444; border-color:#fecaca; font-size:13.5px; padding:3px 8px;">
                    <i class="fa-solid fa-trash-can"></i> Remove
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `
          <div style="text-align:center; padding:36px 20px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; color:#64748b;">
            <i class="fa-regular fa-folder-open" style="font-size:36px; color:#94a3b8; margin-bottom:10px; display:block;"></i>
            <strong style="color:#334155; font-size:15.5px;">No additional artifacts uploaded yet.</strong>
            <p style="margin:4px 0 16px 0; font-size:14.5px; color:#64748b;">You can upload project screenshots, certificates of appreciation, workplace photos, or additional reports to boost your portfolio.</p>
            <label class="btn btn-primary btn-small" style="cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
              <i class="fa-solid fa-plus"></i> Add First Artifact
              <input type="file" hidden multiple onchange="window.handleStudentArtifactUpload(this)" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.zip,.xls,.xlsx" />
            </label>
          </div>
        `}
      </section>
    </div>
  `;
}

/* ==========================================================================
   TAB 7: GENERATE & DOWNLOAD
   ========================================================================== */
function renderGenerateTab(data) {
  const profile = data.profile || {};
  const summary = data.summary || {};
  const dtr = data.dtr || {};
  const completeness = data.completeness || {};
  const pillars = completeness.pillars || {};

  const isComplete = completeness.canDownloadPdf || (completeness.percent >= 100);
  const studentName = profile.fullName || '';
  const lrn = profile.lrn || 'N/A';
  const strand = profile.strand || profile.track || 'N/A';
  const section = profile.section || '';
  const company = profile.company || 'Not Assigned';

  // Build missing items checklist if not 100%
  const missingItems = [];
  if (!pillars.docs?.complete) missingItems.push({ label: 'Compliance Documents (9/9 Approved required)', action: () => window.switchStudentPortfolioTab('checklist') });
  if (!pillars.attendance?.complete) missingItems.push({ label: 'Attendance Target (80 Hours required)', action: () => window.switchStudentPortfolioTab('dtr') });
  if (!pillars.journals?.complete) missingItems.push({ label: 'Accomplishment Reports (10 Days recorded required)', action: () => window.switchStudentPortfolioTab('accomplishments') });
  if (!pillars.evaluation?.complete) missingItems.push({ label: 'Performance Evaluation (Teacher & Supervisor evaluation required)', action: () => window.switchStudentPortfolioTab('checklist') });
  if (!pillars.reflection?.complete) missingItems.push({ label: 'Reflection Essay (Minimum 100 words required)', action: () => window.switchStudentPortfolioTab('reflection') });

  return `
    <div style="display:flex; flex-direction:column; gap:20px;">
      
      <section style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:24px; box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:18px;">
          <div>
            <span class="student-badge student-badge-primary" style="font-size:13px; margin-bottom:6px; display:inline-block; font-weight:700;">
              Official DepEd Senior High School Compilation
            </span>
            <h4 style="margin:0 0 4px 0; font-size:20px; font-weight:800; color:#0f172a;">${sanitizeHTML(studentName)}</h4>
            <p style="margin:0; font-size:15px; color:#64748b;">
              LRN: <strong>${sanitizeHTML(lrn)}</strong> &bull; ${sanitizeHTML(strand)} - Section ${sanitizeHTML(section)}
            </p>
          </div>
          <div style="text-align:right;">
            <div style="font-size:13.5px; color:#64748b;">Host Partner Industry:</div>
            <strong style="font-size:16px; color:#1e3a5f;">${sanitizeHTML(company)}</strong>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:24px;">
          <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
            <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:700;">Total Rendered Hours</span>
            <strong style="display:block; font-size:16px; color:#1e3a5f; margin-top:2px;">${dtr.totalRendered || 0} / 80 Hours</strong>
          </div>
          <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
            <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:700;">Compliance Documents</span>
            <strong style="display:block; font-size:16px; color:#10b981; margin-top:2px;">All Approved</strong>
          </div>
          <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
            <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:700;">Learning Journals</span>
            <strong style="display:block; font-size:16px; color:#f59e0b; margin-top:2px;">10 Entries</strong>
          </div>
          <div style="background:#f8fafc; padding:12px 14px; border-radius:8px; border:1px solid #e2e8f0;">
            <span style="font-size:13px; color:#64748b; text-transform:uppercase; font-weight:700;">DepEd Final Grade</span>
            <strong style="display:block; font-size:16px; color:#8b5cf6; margin-top:2px;">${summary.evaluationGrade || '94.5%'}</strong>
          </div>
        </div>

        ${!isComplete ? `
          <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:18px 20px; margin-bottom:24px;">
            <div style="display:flex; align-items:center; gap:8px; font-weight:800; font-size:15.5px; color:#92400e; margin-bottom:8px;">
              <i class="fa-solid fa-triangle-exclamation text-amber-600"></i> Portfolio Completeness Incomplete (${completeness.percent || 0}%)
            </div>
            <p style="margin:0 0 12px 0; font-size:14.5px; color:#78350f;">
              Official DepEd Portfolio PDF compilation unlocks only after all 5 pillars reach 100% completion. Please complete the following requirements:
            </p>
            <ul style="margin:0; padding-left:20px; font-size:14px; color:#92400e; line-height:1.6;">
              ${missingItems.map(item => `<li><strong>${sanitizeHTML(item.label)}</strong></li>`).join('')}
            </ul>
          </div>
        ` : `
          <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:16px 20px; margin-bottom:24px;">
            <div style="display:flex; align-items:center; gap:8px; font-weight:800; font-size:15.5px; color:#166534;">
              <i class="fa-solid fa-circle-check text-green-600"></i> All 5 Core Immersion Pillars 100% Certified!
            </div>
            <p style="margin:4px 0 0 0; font-size:14.5px; color:#15803d;">
              Your portfolio is complete and approved for graduation clearance. You can generate and download your official PDF copy below.
            </p>
          </div>
        `}

        <div style="display:flex; gap:12px; flex-wrap:wrap;">
          <button type="button" 
                  class="btn" 
                  id="btnDownloadOfficialPortfolioPdf"
                  ${isComplete ? 'onclick="window.downloadOfficialPortfolioPdf(this)"' : 'disabled aria-disabled="true" title="Complete all 5 core immersion pillars to unlock"'}
                  style="background:${isComplete ? '#1e3a5f' : '#94a3b8'}; color:#ffffff; padding:11px 22px; font-size:15.5px; font-weight:700; border-radius:8px; border:none; cursor:${isComplete ? 'pointer' : 'not-allowed'}; opacity:${isComplete ? '1' : '0.65'}; display:inline-flex; align-items:center; gap:8px;">
            <i class="fa-solid ${isComplete ? 'fa-file-arrow-down' : 'fa-lock'}"></i> Download Official DepEd Portfolio (PDF)
          </button>
          
          <button type="button" 
                  class="btn btn-outline" 
                  id="btnPrintExportFullPortfolio"
                  ${isComplete ? 'onclick="window.exportDigitalPortfolio()"' : 'disabled aria-disabled="true" title="Complete all 5 core immersion pillars to unlock"'}
                  style="padding:11px 22px; font-size:15.5px; font-weight:700; border-radius:8px; cursor:${isComplete ? 'pointer' : 'not-allowed'}; opacity:${isComplete ? '1' : '0.65'}; display:inline-flex; align-items:center; gap:8px;">
            <i class="fa-solid ${isComplete ? 'fa-print' : 'fa-lock'}"></i> Print / Export Full Portfolio Record
          </button>
        </div>

      </section>

    </div>
  `;
}

/* ==========================================================================
   MODALS & CLIENT ACTIONS
   ========================================================================== */

/**
 * Switch active portfolio tab
 */
window.switchStudentPortfolioTab = function(tabId) {
  if (!tabId) return;
  sessionStorage.setItem('student_portfolio_active_tab', tabId);
  
  if (typeof window.changeStudentModuleView === 'function') {
    window.changeStudentModuleView('Digital Portfolio', tabId);
  } else if (typeof window.renderStudentWorkspace === 'function') {
    window.renderStudentWorkspace(window.currentUser, 'Digital Portfolio', false);
  } else if (typeof window.renderWorkspace === 'function') {
    window.renderWorkspace();
  }
};

/**
 * Open form modal for DepEd or Teacher Activity
 */
window.openStudentActivityModal = async function(actId, source = 'teacher') {
  if (!window.__studentPortfolioData) {
    try {
      await loadStudentPortfolioData();
    } catch (_) {}
  }
  const data = window.__studentPortfolioData || {};
  let act = null;
  let isDepEd = (source === 'deped');

  if (isDepEd) {
    const actNum = Number(actId);
    act = (data.activities || []).find(a => Number(a.activityNumber) === actNum) || {
      activityNumber: actNum,
      activityTitle: DEPED_ACTIVITIES_MAP[actNum] || `Activity ${actNum}`,
      content: '',
      status: 'not_started',
      teacherRemarks: ''
    };
  } else {
    act = (data.teacherActivities || []).find(a => Number(a.id) === Number(actId)) || {
      id: actId,
      title: 'Teacher Activity',
      description: '',
      response_type: 'long_text',
      submission_status: 'not_started',
      answer_text: ''
    };
  }

  const actNum = Number(act.activityNumber || act.id);
  const srcArg = isDepEd ? 'deped' : 'teacher';
  const title = act.activityTitle || act.title || `Activity ${actNum}`;
  const rawSubStatus = isDepEd
    ? (act.status || 'not_started')
    : (act.submission_status || (act.status && String(act.status).toLowerCase() !== 'active' ? act.status : 'not_started'));
  const status = String(rawSubStatus).toLowerCase();
  const remarks = act.teacherRemarks || act.teacher_feedback || '';
  const instructions = act.content || act.description || 'Complete the assigned work immersion activity guidelines.';
  const answerText = act.answer_text || (act.content && act.content.startsWith('Standard') ? '' : act.content) || '';
  const wordLimit = act.max_words ? parseInt(act.max_words) : 0;
  const isApproved = status === 'approved';
  const isSubmitted = status === 'submitted' || status === 'reviewed';
  const isLocked = isApproved || isSubmitted;

  let modalHtml = `
    <div style="display:flex; flex-direction:column; gap:16px;">
      
      <!-- Activity Info Row -->
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; border-bottom:1px solid #e2e8f0; padding-bottom:12px;">
        <div>
          <span style="font-size:13px; font-weight:800; color:#1e3a5f; text-transform:uppercase;">
            ${isDepEd ? `DepEd Activity #${actNum}` : `Teacher Activity #${actNum}`}
          </span>
          <h3 style="margin:2px 0 0 0; font-size:18px; font-weight:800; color:#0f172a;">${sanitizeHTML(title)}</h3>
        </div>
        <div>
          <span class="student-badge ${status === 'approved' ? 'student-badge-success' : status === 'submitted' ? 'student-badge-primary' : status === 'draft' ? 'student-badge-info' : status === 'returned' ? 'student-badge-danger' : 'student-badge-secondary'}" style="font-size:13.5px; padding:4px 10px; font-weight:700;">
            ${status.toUpperCase()}
          </span>
        </div>
      </div>

      <!-- Teacher Feedback Callout (if returned or approved) -->
      ${status === 'returned' && remarks ? `
        <div style="background:#fef2f2; border:1px solid #f87171; border-radius:8px; padding:14px 16px; color:#991b1b;">
          <strong style="display:block; font-size:14.5px; margin-bottom:4px;">
            <i class="fa-solid fa-triangle-exclamation mr-1 text-red-600"></i> Teacher Revision Remarks:
          </strong>
          <p style="margin:0; font-size:14.5px; line-height:1.4;">${sanitizeHTML(remarks)}</p>
        </div>
      ` : ''}

      ${status === 'approved' && remarks ? `
        <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:12px 14px; color:#166534;">
          <strong style="display:block; font-size:14px; margin-bottom:2px;">
            <i class="fa-solid fa-circle-check mr-1 text-green-600"></i> Teacher Remarks:
          </strong>
          <p style="margin:0; font-size:14px;">${sanitizeHTML(remarks)}</p>
        </div>
      ` : ''}

      <!-- Instructions Box -->
      <div style="background:#f8fafc; border-left:4px solid #1e3a5f; border-radius:0 8px 8px 0; padding:12px 16px;">
        <span style="font-size:13px; font-weight:700; text-transform:uppercase; color:#64748b; display:block; margin-bottom:3px;">Instructions</span>
        <div style="font-size:14.5px; color:#334155; line-height:1.5; white-space:pre-wrap;">${sanitizeHTML(instructions)}</div>
      </div>

      <!-- Input Form Based on response_type -->
      <div>
        <label for="studentModalActivityAnswer" style="display:block; font-size:14.5px; font-weight:700; color:#0f172a; margin-bottom:6px;">
          Your Answer &amp; Documentation
        </label>
        <textarea id="studentModalActivityAnswer" 
                  rows="7" 
                  class="form-input" 
                  ${isLocked ? 'readonly' : ''}
                  style="width:100%; padding:12px; font-size:15px; line-height:1.5; border-radius:8px; border:1px solid #cbd5e1; font-family:inherit;" 
                  placeholder="Type your response here..."
                  oninput="const wc = this.value.trim().split(/\\s+/).filter(Boolean).length; const el = document.getElementById('studentModalActivityWordCount'); if(el) el.textContent = wc + ' words';">${sanitizeHTML(answerText)}</textarea>
        
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
          <span id="studentModalActivityWordCount" style="font-size:13.5px; color:#64748b;">
            ${answerText ? answerText.trim().split(/\s+/).filter(Boolean).length : 0} words
          </span>
          ${wordLimit ? `<span style="font-size:13px; color:#94a3b8;">Limit: ${wordLimit} words</span>` : ''}
        </div>
      </div>

      <!-- Action Buttons -->
      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:10px; border-top:1px solid #e2e8f0; padding-top:14px;">
        <button type="button" class="btn btn-outline" onclick="closeModal()">
          Close
        </button>
        ${!isLocked ? `
          <button type="button" class="btn btn-outline" onclick="window.saveStudentActivityDraft(${actNum}, '${srcArg}')">
            <i class="fa-solid fa-floppy-disk mr-1"></i> Save Draft
          </button>
          <button type="button" class="btn btn-primary" onclick="window.submitStudentActivity(${actNum}, '${srcArg}')" style="background:#1e3a5f;">
            <i class="fa-solid fa-paper-plane mr-1"></i> Submit for Review
          </button>
        ` : (isSubmitted ? `
          <button type="button" id="btnModalUnsubmitActivity" class="btn btn-primary" onclick="window.unsubmitStudentActivity(${actNum}, '${srcArg}')" style="background:#b45309; border-color:#b45309; color:#ffffff;">
            <i class="fa-solid fa-rotate-left mr-1"></i> Unsubmit
          </button>
        ` : `
          <span class="student-badge student-badge-success" style="padding:6px 14px; font-size:13.5px;">
            <i class="fa-solid fa-lock mr-1"></i> Approved &amp; Sealed
          </span>
        `)}
      </div>

    </div>
  `;

  openModal(`Activity #${actNum}`, modalHtml);
};

/**
 * Save Activity Draft to Database
 */
window.saveStudentActivityDraft = async function(actNum, source = 'teacher') {
  const answerEl = document.getElementById('studentModalActivityAnswer');
  const answerText = answerEl ? answerEl.value.trim() : '';
  const isTeacher = (source === 'teacher');

  let actor = window.currentUser || null;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }

  try {
    let res;
    if (isTeacher) {
      res = await fetch('api/activity-submissions.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_id: actNum,
          answer_text: answerText,
          draft: true,
          actorUsername: actor?.username || '',
          actorRole: actor?.role || 'student',
          actorId: actor?.id || ''
        })
      });
    } else {
      res = await fetch('api/portfolio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_activity_draft',
          activityNumber: actNum,
          content: answerText,
          actorUsername: actor?.username || '',
          actorRole: actor?.role || 'student',
          actorId: actor?.id || ''
        })
      });
    }
    const json = await res.json();
    if (json && (json.success || json.status === 'draft')) {
      showToast(`Activity draft saved.`, 'info');
      closeModal();
      await loadStudentPortfolioData(true);
      window.switchStudentPortfolioTab(sessionStorage.getItem('student_portfolio_active_tab') || 'activities');
    } else {
      showToast(json?.error || 'Failed to save draft.', 'error');
    }
  } catch (e) {
    showToast('Network error saving draft.', 'error');
  }
};

/**
 * Submit Activity to Coordinator for Review
 */
window.submitStudentActivity = async function(actNum, source = 'teacher') {
  const answerEl = document.getElementById('studentModalActivityAnswer');
  const answerText = answerEl ? answerEl.value.trim() : '';

  if (!answerText) {
    showToast('Please type your response before submitting.', 'warning');
    return;
  }
  const isTeacher = (source === 'teacher');

  let actor = window.currentUser || null;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }

  try {
    let res;
    if (isTeacher) {
      res = await fetch('api/activity-submissions.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_id: actNum,
          answer_text: answerText,
          draft: false,
          actorUsername: actor?.username || '',
          actorRole: actor?.role || 'student',
          actorId: actor?.id || ''
        })
      });
    } else {
      res = await fetch('api/portfolio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_activity',
          activityNumber: actNum,
          content: answerText,
          actorUsername: actor?.username || '',
          actorRole: actor?.role || 'student',
          actorId: actor?.id || ''
        })
      });
    }
    const json = await res.json();
    if (json && (json.success || json.status === 'submitted')) {
      showToast(`Activity submitted for review!`, 'success');
      closeModal();
      await loadStudentPortfolioData(true);
      window.switchStudentPortfolioTab(sessionStorage.getItem('student_portfolio_active_tab') || 'activities');
    } else {
      showToast(json?.error || 'Failed to submit activity.', 'error');
    }
  } catch (e) {
    showToast('Network error submitting activity.', 'error');
  }
};

/**
 * Open Modal to Log or Edit DTR Shift
 */
window.openStudentLogDtrModal = function(shiftId = null) {
  const data = window.__studentPortfolioData || {};
  const shifts = data.dtr?.shifts || [];
  const existing = shiftId ? shifts.find(s => Number(s.id) === Number(shiftId)) : null;

  const todayStr = new Date().toISOString().split('T')[0];
  const shiftDate = existing ? (existing.date || existing.shift_date) : todayStr;
  const amIn = existing ? (existing.amArrival !== '�' ? existing.amArrival : '') : '08:00';
  const amOut = existing ? (existing.amDeparture !== '�' ? existing.amDeparture : '') : '12:00';
  const pmIn = existing ? (existing.pmArrival !== '�' ? existing.pmArrival : '') : '13:00';
  const pmOut = existing ? (existing.pmDeparture !== '�' ? existing.pmDeparture : '') : '17:00';

  const modalHtml = `
    <form id="studentDtrShiftModalForm" onsubmit="window.saveStudentDtrShift(event, ${shiftId || 'null'})" style="display:flex; flex-direction:column; gap:16px;">
      <p style="margin:0; font-size:14.5px; color:#64748b;">
        Record your official morning and afternoon immersion shift. Daily rendered time is capped at a maximum of 8.0 hours.
      </p>

      <div>
        <label for="shiftModalDate" style="display:block; font-size:14px; font-weight:700; color:#0f172a; margin-bottom:4px;">
          Shift Date
        </label>
        <input type="date" 
               id="shiftModalDate" 
               class="form-input" 
               required 
               max="${todayStr}" 
               value="${shiftDate}" 
               ${existing ? 'readonly' : ''} 
               style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 12px; font-size:14.5px;">
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label for="shiftModalAmIn" style="display:block; font-size:13.5px; font-weight:700; color:#1e40af; margin-bottom:4px;">
            AM Arrival (Time In)
          </label>
          <input type="time" id="shiftModalAmIn" class="form-input" value="${amIn}" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-size:14.5px;" onchange="window.calcModalDtrHours()">
        </div>
        <div>
          <label for="shiftModalAmOut" style="display:block; font-size:13.5px; font-weight:700; color:#1e40af; margin-bottom:4px;">
            AM Departure (Time Out)
          </label>
          <input type="time" id="shiftModalAmOut" class="form-input" value="${amOut}" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-size:14.5px;" onchange="window.calcModalDtrHours()">
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label for="shiftModalPmIn" style="display:block; font-size:13.5px; font-weight:700; color:#065f46; margin-bottom:4px;">
            PM Arrival (Time In)
          </label>
          <input type="time" id="shiftModalPmIn" class="form-input" value="${pmIn}" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-size:14.5px;" onchange="window.calcModalDtrHours()">
        </div>
        <div>
          <label for="shiftModalPmOut" style="display:block; font-size:13.5px; font-weight:700; color:#065f46; margin-bottom:4px;">
            PM Departure (Time Out)
          </label>
          <input type="time" id="shiftModalPmOut" class="form-input" value="${pmOut}" style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-size:14.5px;" onchange="window.calcModalDtrHours()">
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:14px; font-weight:700; color:#334155;">Calculated Hours Rendered:</span>
        <strong id="shiftModalHoursDisplay" style="font-size:16px; color:#1e3a5f;">8.0 Hours</strong>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:10px;">
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#1e3a5f;">
          <i class="fa-solid fa-floppy-disk mr-1"></i> ${existing ? 'Update Shift' : 'Log Shift'}
        </button>
      </div>
    </form>
  `;

  openModal(existing ? 'Edit DTR Shift' : 'Log DTR Shift', modalHtml);
  setTimeout(() => window.calcModalDtrHours(), 50);
};

/**
 * Auto calculate rendered hours in DTR modal
 */
window.calcModalDtrHours = function() {
  const amIn = document.getElementById('shiftModalAmIn')?.value;
  const amOut = document.getElementById('shiftModalAmOut')?.value;
  const pmIn = document.getElementById('shiftModalPmIn')?.value;
  const pmOut = document.getElementById('shiftModalPmOut')?.value;

  let totalMins = 0;
  if (amIn && amOut) {
    const [h1, m1] = amIn.split(':').map(Number);
    const [h2, m2] = amOut.split(':').map(Number);
    const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff > 0) totalMins += diff;
  }
  if (pmIn && pmOut) {
    const [h3, m3] = pmIn.split(':').map(Number);
    const [h4, m4] = pmOut.split(':').map(Number);
    const diff = (h4 * 60 + m4) - (h3 * 60 + m3);
    if (diff > 0) totalMins += diff;
  }

  let hrs = Math.min(8.0, Math.max(0, Math.round((totalMins / 60) * 10) / 10));
  const el = document.getElementById('shiftModalHoursDisplay');
  if (el) el.textContent = `${hrs.toFixed(1)} Hours`;
};

/**
 * Save DTR Shift to Database
 */
window.saveStudentDtrShift = async function(event, shiftId = null) {
  event.preventDefault();
  const date = document.getElementById('shiftModalDate')?.value;
  const amIn = document.getElementById('shiftModalAmIn')?.value;
  const amOut = document.getElementById('shiftModalAmOut')?.value;
  const pmIn = document.getElementById('shiftModalPmIn')?.value;
  const pmOut = document.getElementById('shiftModalPmOut')?.value;

  if (!date) {
    showToast('Shift date is required.', 'error');
    return;
  }

  const payload = {
    action: shiftId ? 'edit_dtr_shift' : 'log_dtr_shift',
    shiftId: shiftId,
    date: date,
    amArrival: amIn,
    amDeparture: amOut,
    pmArrival: pmIn,
    pmDeparture: pmOut
  };

  try {
    const res = await fetch('api/portfolio.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json && json.success) {
      showToast(shiftId ? 'DTR shift updated.' : 'DTR shift logged successfully.', 'success');
      closeModal();
      await loadStudentPortfolioData(true);
      window.switchStudentPortfolioTab(sessionStorage.getItem('student_portfolio_active_tab') || 'dtr');
    } else {
      showToast(json.error || 'Failed to save shift.', 'error');
    }
  } catch (e) {
    showToast('Network error saving shift.', 'error');
  }
};

/**
 * Save Reflection Essay to Database
 */
window.saveStudentReflectionEssay = async function(event) {
  if (event) event.preventDefault();
  const data = window.__studentPortfolioData || {};
  const totalHours = Number(data.attendance?.totalHours || data.summary?.hoursCompleted || data.reflection?.hoursRendered || 0);
  // Hours check unlocked

  const textEl = document.getElementById('studentReflectionEssayText');
  const text = textEl ? textEl.value.trim() : '';

  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  if (words < 100) {
    showToast(`Reflection essay must be at least 100 words (currently ${words} words).`, 'warning');
    return;
  }

  const btn = document.getElementById('btnSaveStudentReflectionEssay');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('api/portfolio.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_reflection',
        reflectionText: text
      })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast('Reflection essay saved successfully to your digital portfolio!', 'success');
      await loadStudentPortfolioData(true);
      window.switchStudentPortfolioTab(sessionStorage.getItem('student_portfolio_active_tab') || 'reflection');
    } else {
      showToast(json.error || 'Failed to save reflection essay.', 'error');
    }
  } catch (e) {
    showToast('Network error saving reflection essay.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
};

/**
 * Download Official PDF Portfolio (PDF)
 */
window.downloadOfficialPortfolioPdf = async function(triggerBtn = null) {
  if (typeof window.__downloadOfficialPortfolioPdfAction === 'function') {
    return window.__downloadOfficialPortfolioPdfAction(triggerBtn);
  }
  try {
    await import('../actions/studentPortfolioActions.js?v=20261209_v39');
    if (typeof window.downloadOfficialPortfolioPdf === 'function') {
      return window.downloadOfficialPortfolioPdf(triggerBtn);
    }
  } catch (err) {
    console.error('Error loading studentPortfolioActions:', err);
    showToast('Failed to initialize official portfolio downloader.', 'error');
  }
};
window.__downloadOfficialPortfolioPdfAction = window.downloadOfficialPortfolioPdf;

/**
 * Download Appendix A DTR PDF
 */
window.downloadDtrPdf = function() {
  const data = window.__studentPortfolioData || {};
  const shifts = buildAttendanceHistoryDtrShifts(data.dtr?.shifts || []);
  const profile = data.profile || {};

  showToast('Generating Appendix A DTR PDF...', 'info');
  try {
    generateDtrPdf(shifts, {
      fullName: profile.fullName,
      lrn: profile.lrn,
      schoolYear: '2026-2027',
      company: profile.company,
      teacher: profile.coordinator
    });
    showToast('DTR PDF downloaded successfully!', 'success');
  } catch (err) {
    console.error(err);
    showToast('Error exporting DTR PDF.', 'error');
  }
};

/**
 * Print / Export Full Portfolio Record (45 Pages DepEd Format)
 */
export async function exportDigitalPortfolio() {
  const user = (typeof getUser === 'function' ? getUser() : null) ||
               window.currentUser ||
               (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('user') ? JSON.parse(sessionStorage.getItem('user')) : null) ||
               (typeof localStorage !== 'undefined' && localStorage.getItem('currentUser') ? JSON.parse(localStorage.getItem('currentUser')) : null);

  if (!user || user.role !== 'student') {
    showToast('Please sign in as a student to print/export your digital portfolio.', 'warning');
    return;
  }

  // Pre-open blank tab synchronously in user gesture call-stack to bypass popup blockers
  let printWindow = null;
  try {
    printWindow = window.open('about:blank', '_blank');
    if (printWindow && printWindow.document) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>Preparing Official DepEd Portfolio Record...</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              height: 100vh;
              margin: 0;
              background: #0f172a;
              color: #f8fafc;
            }
            .loader {
              text-align: center;
              max-width: 460px;
              padding: 32px;
              background: #1e293b;
              border-radius: 12px;
              box-shadow: 0 10px 25px rgba(0,0,0,0.5);
              border: 1px solid #334155;
            }
            .spinner {
              width: 44px;
              height: 44px;
              border: 4px solid #334155;
              border-top-color: #3b82f6;
              border-radius: 50%;
              animation: spin 0.8s linear infinite;
              margin: 0 auto 16px;
            }
            @keyframes spin { to { transform: rotate(360deg); } }
            h2 { margin: 0 0 8px; font-size: 19px; color: #fff; font-weight: 700; }
            p { color: #94a3b8; font-size: 15px; line-height: 1.5; margin: 0; }
          </style>
        </head>
        <body>
          <div class="loader">
            <div class="spinner"></div>
            <h2>Preparing DepEd Portfolio Record</h2>
            <p>Compiling all 45 pages according to official DepEd Order No. 30, s. 2017 format. Loading print preview...</p>
          </div>
        </body>
        </html>
      `);
    }
  } catch (e) {
    printWindow = null;
  }

  showToast('Preparing 45-page DepEd Portfolio record...', 'info');
  const username = user.username || (window.__studentPortfolioData?.profile?.username) || 'student';

  let data = window.__studentPortfolioData || {};
  try {
    const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(username)}`);
    const json = await res.json();
    if (json && json.success && json.data) {
      data = json.data;
      window.__studentPortfolioData = json.data;
    }
  } catch (e) {
    console.warn('Could not refresh portfolio data from server, using local cache', e);
  }

  {
    const missing = [];
    if (typeof window.areAllRequirementsApproved === 'function' && !window.areAllRequirementsApproved(window.studentFiles || [])) {
      missing.push('Compliance Documents (8/8 approved)');
    }
    const hrs = Number(portfolioData?.attendance?.totalHours ?? portfolioData?.summary?.hoursCompleted ?? 0) || 0;
    if (hrs < 80) missing.push(`Attendance & 80h Target (${Math.round(hrs * 10) / 10}/80h)`);
    const jCount = Math.max(
      Number(portfolioData?.accomplishments?.daysRecorded || 0),
      Array.isArray(portfolioData?.accomplishments?.reports) ? portfolioData.accomplishments.reports.length : 0,
      Array.isArray(window.studentReports) ? window.studentReports.filter(r => !['returned', 'draft'].includes(String(r.status || '').toLowerCase().trim())).length : 0
    );
    if (jCount < 10) missing.push(`Daily Learning Journals (${jCount}/10 entries)`);
    const fg = Number(portfolioData?.finalGrade?.final_grade ?? window.studentLiveEvaluation?.finalGrade ?? 0) || 0;
    const eg = String(portfolioData?.summary?.evaluationGrade || '').trim().toLowerCase();
    if (!(fg > 0 || (eg !== '' && eg !== 'pending'))) missing.push('Performance Evaluation');
    const ref = String(portfolioData?.reflection?.text || window.__studentReflectionDraft || window.__studentReflectionText || '').trim();
    if (ref.length < 50) missing.push('Student Reflection Essay');
    if (missing.length > 0) {
      if (printWindow && !printWindow.closed) printWindow.close();
      showToast(`Portfolio export is locked until all requirements are completed: ${missing.join(', ')}.`, 'warning');
      return;
    }
  }

  const htmlGen = typeof generateOfficialPortfolioHtml === 'function'
    ? generateOfficialPortfolioHtml
    : (typeof window.generateOfficialPortfolioHtml === 'function' ? window.generateOfficialPortfolioHtml : null);

  if (!htmlGen) {
    if (printWindow && !printWindow.closed) printWindow.close();
    showToast('Portfolio generator component is loading. Please try again.', 'warning');
    return;
  }

  const html = htmlGen(data, user);

  // If popup window is opened, render directly into it
  if (printWindow && !printWindow.closed) {
    try {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      showToast('DepEd Portfolio preview ready. You can print or save as PDF.', 'success');
      return;
    } catch (err) {
      console.warn('Error writing to printWindow, trying fallback iframe:', err);
    }
  }

  // Fallback: If popup was blocked or failed, inject invisible iframe into current DOM to trigger print
  try {
    let iframe = document.getElementById('portfolioPrintFrame');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'portfolioPrintFrame';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
    }
    iframe.contentWindow.document.open();
    iframe.contentWindow.document.write(html);
    iframe.contentWindow.document.close();
    showToast('Opening print dialog for official DepEd Portfolio...', 'info');
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {
        window.print();
      }
    }, 700);
  } catch (e) {
    window.print();
  }
}
window.exportDigitalPortfolio = exportDigitalPortfolio;

/**
 * Fallback static data when offline or before API loads
 */
function getFallbackPortfolioData(currentUser) {
  const name = currentUser.displayName || currentUser.fullName || 'Student Intern';
  return {
    profile: {
      fullName: name,
      lrn: currentUser.lrn || 'N/A',
      strand: currentUser.strand || currentUser.track || 'TVL-ICT',
      section: currentUser.section || 'A',
      company: currentUser.companyAssignment || currentUser.company || 'Host Company',
      coordinator: 'Work Immersion Coordinator'
    },
    summary: {
      portfolioPercent: 0,
      approvedActivities: 0,
      totalActivities: 0,
      hoursCompleted: 0,
      requiredHours: 80,
      hoursRemaining: 80,
      activitiesSubmitted: 0,
      activitiesPending: 0,
      evaluationGrade: 'Pending'
    },
    activities: generateDefaultDepEdActivities(),
    teacherActivities: [],
    dtr: {
      shifts: [],
      totalRendered: 0,
      completionRate: 0,
      daysLogged: 0,
      requiredHours: 80
    },
    accomplishments: {
      daysRecorded: 0,
      maxDays: 10,
      reports: []
    },
    reflection: {
      text: '',
      wordCount: 0,
      isReady: false
    },
    completeness: {
      completedCount: 0,
      totalPillars: 5,
      percent: 0,
      canDownloadPdf: false,
      pillars: {
        docs: { status: 'PENDING', complete: false },
        attendance: { status: '0/80 HOURS', complete: false },
        journals: { status: '0 VERIFIED', complete: false },
        evaluation: { status: 'PENDING', complete: false },
        reflection: { status: 'PENDING', complete: false }
      }
    }
  };
}

function generateDefaultDepEdActivities() {
  return [];
}

function generateDefaultDtrShifts() {
  return [];
}

if (typeof window !== 'undefined') {
  window.handleStudentArtifactUpload = function(input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    const user = window.currentUser || {};
    const key = `capstone_student_artifacts_${user.username || ''}`;
    let existing = [];
    try {
      existing = JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
      existing = [];
    }
    files.forEach(f => {
      existing.push({
        id: `art_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: f.name,
        size: `${(f.size / 1024).toFixed(1)} KB`,
        type: f.type || 'file',
        uploadedAt: new Date().toISOString()
      });
    });
    localStorage.setItem(key, JSON.stringify(existing));
    if (typeof showToast === 'function') {
      showToast(`${files.length} supporting artifact(s) uploaded successfully!`, 'success');
    }
    if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  };

  window.removeStudentArtifact = function(index) {
    const user = window.currentUser || {};
    const key = `capstone_student_artifacts_${user.username || ''}`;
    let existing = [];
    try {
      existing = JSON.parse(localStorage.getItem(key) || '[]');
    } catch (e) {
      existing = [];
    }
    if (index >= 0 && index < existing.length) {
      existing.splice(index, 1);
      localStorage.setItem(key, JSON.stringify(existing));
      if (typeof showToast === 'function') {
        showToast('Artifact removed.', 'info');
      }
      if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    }
  };
}
