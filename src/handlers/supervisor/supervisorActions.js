import { openModal, closeModal, sanitizeHTML, showToast, confirmAction, validateComplexPassword } from '../../utils/security.js?v=20261208_v1';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { getUserByUsername, updateUser } from '../../storage/userStorage.js?v=20261205_v2';
import {
  getAssignedStudents,
  getAllDtrRecords,
  getJournals,
  saveJournalRemarks,
  getMilestones,
  approveMilestone,
  getAppraisals,
  saveAppraisalDraft,
  sealAppraisal,
  getRecentActivity,
  getSupervisorKpis
} from '../../storage/supervisorStorage.js?v=20261208_v3';
import { SUPERVISOR_COMPETENCY_DOMAINS, ENDORSEMENT_OPTIONS, renderSupervisorAppraisals, renderAppraisalForm, getSupervisorEvaluationLockState } from './supervisorAppraisals.js?v=20261209_v1';
import {
  renderSectionShell,
  renderKpiCard,
  renderStatusBadge,
  renderGeofenceIndicator,
  getStudentById,
  getAppraisalForStudent,
  getDtrForStudent,
  getJournalsForStudent,
  getMilestonesForStudent
} from './supervisorSections.js?v=20261209_v1';
import { supervisorState } from './supervisorState.js?v=20261207_v24';
import { renderSupervisorWorkspace } from './supervisorWorkspace.js?v=20261209_v1';
import { matchesYearFilter } from '../../utils/yearFilter.js?v=20261207_v24';
import { getMoaSubmissions, receiveMoaSubmission } from '../../storage/moaStorage.js';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import {
  BRIDGE_EVENTS,
  emitBridgeEvent,
  validateAction,
  notifySupervisorEvalSealed,
  syncStudentHoursCache
} from '../../storage/connectivityBridge.js';


let isSyncingSupervisorData = false;
let lastSupervisorSyncTime = 0;

function shouldSkipSupervisorAutoRender() {
  const activeSection = String(window.__supervisorActiveSection || '').trim();
  if (activeSection === 'Profile' || activeSection === 'Settings') {
    return true;
  }
  if (window.__supervisorVerificationDirty || window.__upfEditMode) {
    return true;
  }
  const modalBackdrop = document.getElementById('modalBackdrop');
  if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) {
    return true;
  }
  const content = document.getElementById('workspaceContent');
  const activeEl = document.activeElement;
  if (
    content &&
    activeEl &&
    content.contains(activeEl) &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(activeEl.tagName || '').toUpperCase())
  ) {
    return true;
  }
  return false;
}

export async function syncSupervisorDataFromDatabase(currentUser, force = false) {
  const now = Date.now();
  if (!force && (isSyncingSupervisorData || (now - lastSupervisorSyncTime < 15000))) {
    return;
  }
  isSyncingSupervisorData = true;
  lastSupervisorSyncTime = now;

  try {
    await loadSupervisorState();
    if (window.__supervisorCtx && window.__supervisorCtx.role === 'supervisor') {
      const content = document.getElementById('workspaceContent');
      if (content && window.__supervisorCtx?.role === 'supervisor') {
        if (shouldSkipSupervisorAutoRender() && content.innerHTML.trim() !== '') {
          return;
        }
        content.innerHTML = renderSupervisorWorkspace(window.__supervisorCtx, window.__supervisorActiveSection || 'Dashboard Overview');
        if (typeof window.__supervisorBindActions === 'function') {
          window.__supervisorBindActions();
        }
      }
    }
  } catch (err) {
    console.warn('[Supervisor Sync Error]', err);
  } finally {
    isSyncingSupervisorData = false;
  }
}

async function loadSupervisorState() {
  const ctxUser = window.__supervisorCtx || window.currentUser || null;
  const [students, dtrRecords, journals, milestones, appraisals, activity, moaData] = await Promise.all([
    getAssignedStudents(),
    getAllDtrRecords(),
    getJournals(),
    getMilestones(),
    getAppraisals(),
    getRecentActivity(),
    getMoaSubmissions(ctxUser).catch(() => ({ submissions: [] }))
  ]);
  supervisorState.students = Array.isArray(students) ? students : [];
  supervisorState.dtrRecords = Array.isArray(dtrRecords) ? dtrRecords : [];
  supervisorState.journals = Array.isArray(journals) ? journals : [];
  supervisorState.milestones = Array.isArray(milestones) ? milestones : [];
  supervisorState.appraisals = Array.isArray(appraisals) ? appraisals : [];
  supervisorState.moaSubmissions = Array.isArray(moaData?.submissions) ? moaData.submissions : [];
  supervisorState.activity = Array.isArray(activity) ? activity : [];
}

export function handleSupervisorAction(action, currentUser, currentSection) {
  const actionMap = {
    'Verify DTR Attendance': 'Attendance DTR Verification',
    'View Attendance': 'Attendance DTR Verification',
    'Review Daily Journals': 'Accomplishment Report',
    'View Trainees': 'Assigned Student',
    'Validate DTR': 'Attendance DTR Verification',
    'Appraise Students': 'Evaluation & Feedback',
    'Evaluate Students': 'Evaluation & Feedback'
  };
  return actionMap[action] || null;
}





function openStudentDossier(studentId) {
  const student = getStudentById(studentId);
  if (!student) {
    showToast('Student not found.', 'error');
    return;
  }
  const dtrRecords = getDtrForStudent(studentId);
  const journals = getJournalsForStudent(studentId);
  const milestones = getMilestonesForStudent(studentId);
  const appraisal = getAppraisalForStudent(studentId);
  const approvedHours = dtrRecords.filter((r) => r.verificationStatus === 'Approved').reduce((sum, r) => sum + Number(r.hours || 0), 0);

  openModal(`360° Student Intern Dossier — ${student.name}`, `
    <div class="supervisor-dossier">
      <div class="supervisor-dossier-header">
        <div class="supervisor-appraisal-avatar">
          <img src="${sanitizeHTML(student.photo || avatarDataUri(student.name, 80))}" alt="${sanitizeHTML(student.name)}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;" onerror="this.onerror=null;this.src='${avatarDataUri(student.name, 80)}'" />
        </div>
        <div class="supervisor-dossier-meta">
          <h4>${sanitizeHTML(student.name)}</h4>
          <p class="supervisor-muted">${sanitizeHTML(student.email || '—')}</p>
          <p class="supervisor-muted">${sanitizeHTML(student.strand || '—')} &bull; Section ${sanitizeHTML(student.section || '—')}</p>
        </div>
      </div>

      <div class="supervisor-dossier-grid">
        <div class="supervisor-dossier-section">
          <h5>${faIcon('user', 'solid')} Student Identity</h5>
          <div class="supervisor-detail-list">
            <div><span>Learner ID / LRN</span><strong>${sanitizeHTML(student.lrn || '—')}</strong></div>
            <div><span>Teacher Adviser</span><strong>${sanitizeHTML(student.teacherAdviser || '—')}</strong></div>
            <div><span>Host Company</span><strong>${sanitizeHTML(student.hostCompany || '—')}</strong></div>
            <div><span>Rendered Hours</span><strong>${sanitizeHTML(String(student.renderedHours || 0))} / ${sanitizeHTML(String(student.requiredHours || 80))} hrs</strong></div>
            <div><span>Placement Status</span><strong>${sanitizeHTML((Number(student.renderedHours) >= (Number(student.requiredHours) || 80) && Number(student.renderedHours) > 0) ? 'Completed' : (Number(student.renderedHours) > 0 ? 'Active' : 'Assigned'))}</strong></div>
            <div><span>Student Info Sheet</span><strong class="supervisor-info-sheet-status ${student.hasInfoSheet ? 'is-submitted' : 'is-missing'}">${student.hasInfoSheet ? 'Submitted' : 'Not Yet Submitted'}</strong></div>
          </div>
        </div>

        <div class="supervisor-dossier-section">
          <h5>${faIcon('clipboard-check', 'solid')} DTR Progress</h5>
          <div class="supervisor-detail-list">
            <div><span>Total DTR Records</span><strong>${dtrRecords.length}</strong></div>
            <div><span>Approved Shifts</span><strong>${dtrRecords.filter((r) => r.verificationStatus === 'Approved').length}</strong></div>
            <div><span>Pending Shifts</span><strong>${dtrRecords.filter((r) => r.verificationStatus === 'Pending').length}</strong></div>
            <div><span>Approved Hours</span><strong>${approvedHours}h</strong></div>
          </div>
        </div>

        <div class="supervisor-dossier-section">
          <h5>${faIcon('book-open', 'solid')} Accomplishment Reports</h5>
          <div class="supervisor-detail-list">
            <div><span>Total Journal Entries</span><strong>${journals.length}</strong></div>
            <div><span>Total Milestone Reports</span><strong>${milestones.length}</strong></div>
          </div>
        </div>

        <div class="supervisor-dossier-section supervisor-dossier-section--wide">
          <h5>${faIcon('clipboard-user', 'solid')} Evaluation Status</h5>
          <div class="supervisor-detail-list">
            <div><span>Status</span><strong>${appraisal ? (appraisal.status === 'sealed' ? 'Sealed' : 'Pending') : 'Not Started'}</strong></div>
            ${appraisal ? `
              <div><span>Raw Score</span><strong>${appraisal.rawScore} / 120</strong></div>
              <div><span>60% Weighted Score</span><strong>${appraisal.weightedScore}</strong></div>
              <div><span>Endorsement</span><strong>${sanitizeHTML(appraisal.endorsement || '—')}</strong></div>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="supervisor-action-row">
        ${(() => {
          const isSealedDossier = appraisal && appraisal.status === 'sealed';
          const dossierLock = getSupervisorEvaluationLockState(student, appraisal);
          if (isSealedDossier) {
            return `<button class="btn btn-primary" type="button" onclick="window.supervisorViewSealedModal('${sanitizeHTML(student.id)}')">${faIcon('certificate', 'solid')} View Sealed Certificate</button>`;
          }
          if (dossierLock.locked) {
            return `<button class="btn btn-secondary" type="button" title="${sanitizeHTML('Locked: ' + dossierLock.missing.join(', '))}" onclick="window.supervisorOpenAppraisal('${sanitizeHTML(student.id)}')" style="opacity: 0.78;">${faIcon('lock', 'solid')} Evaluation Locked</button>`;
          }
          return `<button class="btn btn-primary" type="button" onclick="window.supervisorOpenAppraisal('${sanitizeHTML(student.id)}')">${faIcon('clipboard-user', 'solid')} Open Evaluation</button>`;
        })()}

        <button class="btn btn-secondary" type="button" onclick="window.viewStudentInfoSheet('${sanitizeHTML(student.dbId || student.id || student.name)}', '${sanitizeHTML(student.name)}', { lrn: '${sanitizeHTML(student.lrn || '')}', username: '${sanitizeHTML(student.username || '')}', email: '${sanitizeHTML(student.email || '')}' })">${faIcon('id-card', 'solid')} View Info Sheet</button>
        <button class="btn btn-secondary" type="button" onclick="window.supervisorViewStudentActivities('${sanitizeHTML(student.dbId || student.id || student.name)}', '${sanitizeHTML(student.name)}')">${faIcon('book-bookmark', 'solid')} Activities</button>




        <button class="btn btn-secondary" type="button" onclick="closeModal()">${faIcon('xmark', 'solid')} Close</button>
      </div>
    </div>
  `);
}




window.supervisorNavigate = function (section) {
  if (section !== 'Attendance DTR Verification') {
    supervisorState.selectedDtrStudent = '';
    window.__supervisorSelectedDtrStudent = '';
  }
  if (typeof window.navigateToSection === 'function') {
    window.navigateToSection(section);
  } else {
    refreshSupervisorWorkspace(section);
  }
};

window.supervisorSetJournalTab = async function (tab) {
  supervisorState.journalTab = tab;
  await refreshSupervisorWorkspace('Accomplishment Report');
};

window.supervisorOpenDossier = function (studentId) {
  openStudentDossier(studentId);
};

window.supervisorOpenAppraisal = function (studentId) {
  if (typeof window.supervisorOpenAppraisalModal === 'function') {
    window.supervisorOpenAppraisalModal(studentId);
  } else {
    closeModal();
    supervisorState.appraisalStudentId = studentId;
    refreshSupervisorWorkspace('Supervisor Appraisals');
  }
};

window.supervisorFilterDtrForStudent = async function (studentName) {
  closeModal();
  const cleanName = String(studentName || '').trim();
  if (cleanName) {
    window.__supervisorSelectedDtrStudent = cleanName;
    supervisorState.selectedDtrStudent = cleanName;
    window.__supervisorDtrSearch = '';
    supervisorState.dtrSearch = '';
  } else {
    window.__supervisorSelectedDtrStudent = '';
    supervisorState.selectedDtrStudent = '';
  }
  window.supervisorNavigate('Attendance DTR Verification');
};

window.supervisorClearDtrStudent = function (goBackToAssigned = false) {
  window.__supervisorSelectedDtrStudent = '';
  supervisorState.selectedDtrStudent = '';
  window.__supervisorDtrSearch = '';
  supervisorState.dtrSearch = '';
  if (goBackToAssigned) {
    window.supervisorNavigate('Assigned Student');
  } else {
    refreshSupervisorWorkspace('Attendance DTR Verification');
  }
};

window.supervisorViewSealedModal = function (studentId) {
  const student = getStudentById(studentId);
  const appraisal = getAppraisalForStudent(studentId);
  if (!student || !appraisal) {
    showToast('Evaluation record not found for this trainee.', 'warning');
    return;
  }

  const ratings = appraisal.ratings || {};
  const rawScore = appraisal.rawScore || 0;
  const weightedScore = appraisal.weightedScore || 0;
  const percentage = ((rawScore / 120) * 100).toFixed(2);
  const sealedDate = appraisal.sealedAt || new Date().toISOString().split('T')[0];

  openModal(`Official Sealed Evaluation: ${sanitizeHTML(student.name)}`, `
    <div class="supervisor-sealed-modal" style="max-width: 680px; font-family: inherit; color: #1e293b;">
      <!-- Header Banner -->
      <div style="text-align: center; border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 16px;">
        <p style="margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; font-weight: 600;">Republic of the Philippines &bull; Department of Education</p>
        <h3 style="margin: 4px 0; font-size: 16px; font-weight: 700; color: #0f172a;">Senior High School Work Immersion Program</h3>
        <h4 style="margin: 0; font-size: 15px; font-weight: 600; color: #0284c7;">Official Industry Supervisor Performance Evaluation (60% Weight)</h4>
      </div>

      <!-- Student & Appraisal Summary Card -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; background: #f8fafc; padding: 14px; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 16px;">
        <div>
          <span style="font-size: 13px; color: #64748b; font-weight: 600; display: block;">TRAINEE INTERN</span>
          <strong style="font-size: 15.5px; color: #0f172a;">${sanitizeHTML(student.name)}</strong>
          <p style="margin: 2px 0 0 0; font-size: 13.5px; color: #475569;">LRN: ${sanitizeHTML(student.lrn || '—')}</p>
          <p style="margin: 2px 0 0 0; font-size: 13.5px; color: #475569;">Strand: ${sanitizeHTML(student.strand || '—')} &bull; ${sanitizeHTML(student.section || '—')}</p>
        </div>
        <div>
          <span style="font-size: 13px; color: #64748b; font-weight: 600; display: block;">HOST PARTNER COMPANY</span>
          <strong style="font-size: 15px; color: #0f172a;">${sanitizeHTML(student.hostCompany || student.company || 'Not assigned')}</strong>
          <p style="margin: 2px 0 0 0; font-size: 13.5px; color: #475569;">Hours Rendered: ${sanitizeHTML(String(student.renderedHours ?? 0))} / 80 hrs</p>
          <p style="margin: 2px 0 0 0; font-size: 13.5px; color: #10b981; font-weight: 600;">${faIcon('circle-check', 'solid')} Sealed & Certified on ${sanitizeHTML(sealedDate)}</p>
        </div>
      </div>

      <!-- Scoreboard Highlights -->
      <div style="display: flex; gap: 10px; margin-bottom: 16px; flex-wrap: wrap;">
        <div style="flex: 1; min-width: 130px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 10px; text-align: center;">
          <span style="font-size: 13px; color: #166534; font-weight: 600; display: block;">Total Raw Score</span>
          <strong style="font-size: 20px; color: #15803d;">${rawScore}</strong>
          <small style="display: block; color: #166534; font-size: 12.5px;">out of 120 pts</small>
        </div>
        <div style="flex: 1; min-width: 130px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 10px; text-align: center;">
          <span style="font-size: 13px; color: #1e40af; font-weight: 600; display: block;">Percentage Scale</span>
          <strong style="font-size: 20px; color: #1d4ed8;">${percentage}%</strong>
          <small style="display: block; color: #1e40af; font-size: 12.5px;">Equivalent Rating</small>
        </div>
        <div style="flex: 1; min-width: 130px; background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 8px; padding: 10px; text-align: center;">
          <span style="font-size: 13px; color: #6b21a8; font-weight: 600; display: block;">60% Component Score</span>
          <strong style="font-size: 20px; color: #7e22ce;">${weightedScore}</strong>
          <small style="display: block; color: #6b21a8; font-size: 12.5px;">For Teacher Grading</small>
        </div>
      </div>

      <!-- 12-Competency Score Breakdown Table -->
      <div style="margin-bottom: 16px;">
        <h5 style="margin: 0 0 8px 0; font-size: 14.5px; font-weight: 700; color: #1e293b; display: flex; align-items: center; gap: 6px;">
          ${faIcon('list-check', 'solid')} 12 Core Competency Domain Ratings
        </h5>
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
            <thead>
              <tr style="background: #f1f5f9; text-align: left; color: #475569; font-weight: 600;">
                <th style="padding: 6px 10px; width: 35px;">#</th>
                <th style="padding: 6px 10px;">Competency Domain</th>
                <th style="padding: 6px 10px; text-align: center; width: 75px;">Rating (1-10)</th>
                <th style="padding: 6px 10px; text-align: right; width: 95px;">Proficiency</th>
              </tr>
            </thead>
            <tbody>
              ${SUPERVISOR_COMPETENCY_DOMAINS.map((domain, index) => {
                const score = ratings[index + 1] || 0;
                const proficiency = score >= 10 ? 'Outstanding' : score >= 8 ? 'Very Satisfactory' : score >= 6 ? 'Satisfactory' : 'Developing';
                const badgeColor = score >= 9 ? '#15803d' : score >= 8 ? '#0284c7' : '#d97706';
                return `
                  <tr style="border-top: 1px solid #f1f5f9; ${index % 2 === 1 ? 'background: #fafbfc;' : ''}">
                    <td style="padding: 6px 10px; font-weight: 600; color: #64748b;">${index + 1}</td>
                    <td style="padding: 6px 10px; color: #1e293b; font-weight: 500;">${sanitizeHTML(domain)}</td>
                    <td style="padding: 6px 10px; text-align: center; font-weight: 700; color: ${badgeColor};">${score} / 10</td>
                    <td style="padding: 6px 10px; text-align: right; color: ${badgeColor}; font-size: 13px; font-weight: 600;">${proficiency}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Industry Endorsement & Comments -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 16px;">
        <div style="margin-bottom: 8px;">
          <span style="font-size: 13px; color: #64748b; font-weight: 600; display: block;">INDUSTRY REHIRE / EMPLOYMENT ENDORSEMENT</span>
          <strong style="font-size: 14.5px; color: #0f172a; display: flex; align-items: center; gap: 6px; margin-top: 2px;">
            ${faIcon('handshake', 'solid')} ${sanitizeHTML(appraisal.endorsement || 'Satisfactory Immersion Completed')}
          </strong>
        </div>
        <div>
          <span style="font-size: 13px; color: #64748b; font-weight: 600; display: block;">SUPERVISOR REMARKS & COMMENDATIONS</span>
          <p style="margin: 3px 0 0 0; font-size: 13.5px; color: #334155; line-height: 1.45; font-style: italic;">
            "${sanitizeHTML(appraisal.feedback || 'Demonstrated excellent workplace competence and dependable performance.')}"
          </p>
        </div>
      </div>

      <!-- Official Digital Seal & Sign-off -->
      <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: 1px solid #e2e8f0; flex-wrap: wrap; gap: 12px;">
        <div>
          <p style="margin: 0; font-size: 13px; color: #64748b;">Digitally Certified & Sealed by:</p>
          <strong style="font-size: 14px; color: #0f172a;">Industry Immersion Supervisor</strong>
          <span style="font-size: 13px; color: #64748b; display: block;">${sanitizeHTML(student.hostCompany || 'Host Company')}</span>
        </div>
        <div style="text-align: right;">
          <span class="supervisor-badge supervisor-badge-success" style="padding: 5px 12px; font-size: 13.5px;">
            ${faIcon('stamp', 'solid')} OFFICIAL SEAL VERIFIED
          </span>
          <p style="margin: 2px 0 0 0; font-size: 12.5px; color: #94a3b8;">Recorded in School Immersion Database</p>
        </div>
      </div>

      <!-- Modal Actions -->
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; padding-top: 10px; border-top: 1px solid #f1f5f9;">


        <button class="btn btn-secondary" type="button" onclick="closeModal()">${faIcon('xmark', 'solid')} Close</button>
        <button class="btn btn-primary" type="button" onclick="window.print()">${faIcon('print', 'solid')} Print Evaluation</button>
      </div>
    </div>
  `);
};

window.supervisorToggleNotifPref = async function (checkbox, label) {
  const ctx = window.__supervisorCtx;
  if (!ctx) return;
  const sectionData = ctx.config?.sections?.Settings || {};
  const preferences = Array.isArray(sectionData.preferences) ? sectionData.preferences : [];
  const pref = preferences.find(p => p.label === label);
  if (pref) {
    pref.enabled = checkbox.checked;
  } else {
    preferences.push({ label, enabled: checkbox.checked });
  }
  localStorage.setItem(`supervisor_notif_prefs_${ctx.username}`, JSON.stringify(preferences));
  showToast(`${label} notifications ${checkbox.checked ? 'enabled' : 'disabled'}.`, 'info');
};

// Supervisor DTR view is read-only; verification and hour adjustments belong to Teacher/Admin coordinators.


window.supervisorSaveJournalRemarks = async function (journalId) {
  const textarea = document.getElementById(`journalRemarks-${journalId}`);
  const remarks = textarea?.value?.trim() || '';
  if (!remarks) {
    showToast('Please enter guidance remarks before saving.', 'warning');
    return;
  }
  try {
    await saveJournalRemarks(journalId, remarks);
    showToast('Supervisor guidance remarks saved.', 'success');
    await refreshSupervisorWorkspace('Accomplishment Report');
  } catch (error) {
    showToast(error.message || 'Unable to save remarks.', 'error');
  }
};

window.supervisorApproveMilestone = async function (milestoneId) {
  try {
    await approveMilestone(milestoneId);
    showToast('Milestone report approved.', 'success');
    await refreshSupervisorWorkspace('Accomplishment Report');
  } catch (error) {
    showToast(error.message || 'Unable to approve milestone.', 'error');
  }
};

window.supervisorViewPhoto = function (photoName, studentName) {
  openModal(`Workplace Photo — ${studentName}`, `
    <div class="supervisor-photo-modal">
      <p class="supervisor-muted">Workplace photo attachment from the student's daily journal.</p>
      <div class="supervisor-photo-placeholder">
        ${faIcon('image', 'solid')}
        <p><strong>${sanitizeHTML(photoName)}</strong></p>
        <p class="supervisor-muted">This is a frontend/demo attachment. In production, this would display the actual workplace photo uploaded by the student.</p>
      </div>
      <div class="supervisor-action-row">


        <button class="btn btn-secondary" type="button" onclick="closeModal()">${faIcon('xmark', 'solid')} Close</button>
      </div>
    </div>
  `);
};

window.supervisorUpdateAppraisalScore = function (changedInput) {
  if (changedInput && changedInput.name) {
    const groupName = changedInput.name;
    const allInGroup = document.querySelectorAll(`input[name="${groupName}"]`);
    allInGroup.forEach(inp => {
      const parentLabel = inp.closest('.supervisor-rating-option');
      if (parentLabel) {
        parentLabel.classList.toggle('selected', inp.checked);
      }
    });
  } else {
    
    for (let i = 1; i <= 12; i += 1) {
      const allInGroup = document.querySelectorAll(`input[name="supRating-${i}"]`);
      allInGroup.forEach(inp => {
        const parentLabel = inp.closest('.supervisor-rating-option');
        if (parentLabel) {
          parentLabel.classList.toggle('selected', inp.checked);
        }
      });
    }
  }

  const rawScoreEl = document.getElementById('supRawScore');
  const weightedScoreEl = document.getElementById('supWeightedScore');

  let rawScore = 0;
  const currentRatings = {};
  for (let i = 1; i <= 12; i += 1) {
    const selected = document.querySelector(`input[name="supRating-${i}"]:checked`);
    if (selected) {
      const val = Number(selected.value);
      rawScore += val;
      currentRatings[i] = val;
    }
  }
  const weightedScore = Math.round((rawScore / 120) * 60 * 100) / 100;
  if (rawScoreEl) rawScoreEl.textContent = String(rawScore);
  if (weightedScoreEl) weightedScoreEl.textContent = String(weightedScore);

  
  const currentStudentId = supervisorState.appraisalStudentId;
  if (currentStudentId) {
    let existing = getAppraisalForStudent(currentStudentId);
    if (!existing) {
      existing = {
        id: `ap-${Date.now()}`,
        studentId: currentStudentId,
        studentName: getStudentById(currentStudentId)?.name || 'Unknown Student',
        ratings: currentRatings,
        rawScore,
        weightedScore,
        endorsement: '',
        feedback: '',
        status: 'pending',
        sealedAt: null
      };
      supervisorState.appraisals.push(existing);
    } else {
      existing.ratings = currentRatings;
      existing.rawScore = rawScore;
      existing.weightedScore = weightedScore;
    }
    const endorsement = document.getElementById('supEndorsement')?.value || existing?.endorsement || '';
    const feedback = document.getElementById('supFeedback')?.value || existing?.feedback || '';
    existing.endorsement = endorsement;
    existing.feedback = feedback;

    saveAppraisalDraft(currentStudentId, {
      ratings: currentRatings,
      rawScore,
      weightedScore,
      endorsement,
      feedback
    }).catch(() => {});
  }
};

window.supervisorSaveDraftModal = async function (studentId) {
  const student = getStudentById(studentId);
  if (!student) {
    showToast('Student intern not found.', 'error');
    return;
  }

  const lockState = getSupervisorEvaluationLockState(student, getAppraisalForStudent(studentId));
  if (lockState.locked) {
    showToast(`Evaluation locked until ${student.name} completes all requirements: ${lockState.missing[0] || ''}`, 'warning');
    return;
  }

  const ratings = {};
  let rawScore = 0;
  for (let i = 1; i <= 12; i += 1) {
    const selected = document.querySelector(`input[name="supRating-${i}"]:checked`);
    if (selected) {
      const val = Number(selected.value);
      ratings[i] = val;
      rawScore += val;
    }
  }

  const weightedScore = Math.round((rawScore / 120) * 60 * 100) / 100;
  const endorsement = document.getElementById('supEndorsement')?.value || '';
  const whatWentWell = document.getElementById('supWhatWentWell')?.value?.trim() || '';
  const whatNeedsImprovement = document.getElementById('supWhatNeedsImprovement')?.value?.trim() || '';
  const feedback = document.getElementById('supFeedback')?.value?.trim() || '';

  try {
    await saveAppraisalDraft(studentId, {
      ratings,
      rawScore,
      weightedScore,
      endorsement,
      feedback,
      whatWentWell,
      whatNeedsImprovement,
      what_went_well: whatWentWell,
      what_needs_improvement: whatNeedsImprovement,
      feedback_overall: feedback
    });
    closeModal();
    showToast('Draft evaluation saved.', 'success');
    await refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Evaluation & Feedback');
  } catch (error) {
    showToast(error.message || 'Unable to save draft.', 'error');
  }
};

window.supervisorSealAppraisal = async function (studentId) {
  const student = getStudentById(studentId);
  if (!student) {
    showToast('Student not found.', 'error');
    return;
  }

  // DepEd Error Prevention Guard: Supervisor cannot evaluate a student not assigned to their company
  const currentSupCompany = (window.__supervisorCtx?.companyAssignment || window.__supervisorCtx?.company || '').toLowerCase().trim();
  const studentCompany = (student.hostCompany || student.company || '').toLowerCase().trim();
  if (currentSupCompany && studentCompany && currentSupCompany !== studentCompany) {
    showToast(`Access Denied: You cannot evaluate ${student.name}. This student is assigned to "${student.hostCompany}", not your company.`, 'error');
    return;
  }

  const lockState = getSupervisorEvaluationLockState(student, getAppraisalForStudent(studentId));
  if (lockState.locked) {
    showToast(`Evaluation locked until ${student.name} completes all requirements: ${lockState.missing[0] || ''}`, 'warning');
    return;
  }


  
  const ratings = {};
  let rawScore = 0;
  for (let i = 1; i <= 12; i += 1) {
    const selected = document.querySelector(`input[name="supRating-${i}"]:checked`);
    if (!selected) {
      showToast(`Please rate all 12 competency domains. Missing: ${SUPERVISOR_COMPETENCY_DOMAINS[i - 1]}`, 'warning');
      return;
    }
    ratings[i] = Number(selected.value);
    rawScore += Number(selected.value);
  }

  const weightedScore = Math.round((rawScore / 120) * 60 * 100) / 100;
  const endorsement = document.getElementById('supEndorsement')?.value || '';
  const whatWentWell = document.getElementById('supWhatWentWell')?.value?.trim() || '';
  const whatNeedsImprovement = document.getElementById('supWhatNeedsImprovement')?.value?.trim() || '';
  const feedback = document.getElementById('supFeedback')?.value?.trim() || '';

  if (!endorsement) {
    showToast('Please select an endorsement option.', 'warning');
    return;
  }
  if (!feedback) {
    showToast('Please provide supervisor feedback comments.', 'warning');
    return;
  }

  confirmAction({
    title: 'Seal & Submit Evaluation',
    message: `Seal the official 60% evaluation for ${student.name}? Raw Score: ${rawScore}/120, Weighted Score: ${weightedScore}. This records the official evaluation and cannot be edited afterward.`,
    confirmLabel: 'Seal & Submit',
    onConfirm: async () => {
      try {
        await saveAppraisalDraft(studentId, {
          ratings,
          rawScore,
          weightedScore,
          endorsement,
          feedback,
          whatWentWell,
          whatNeedsImprovement,
          what_went_well: whatWentWell,
          what_needs_improvement: whatNeedsImprovement,
          feedback_overall: feedback
        });
        await sealAppraisal(studentId);
        closeModal();
        showToast(`Evaluation for ${student.name} sealed and recorded.`, 'success');

        // — Bridge: notify Teacher, Student, Admin of the sealed 60% evaluation —
        // This also triggers final grade computation if teacher 40% already exists.
        await notifySupervisorEvalSealed(
          student.dbId || student.userId || studentId,
          student.name,
          weightedScore,
          window.__supervisorCtx
        );

        await refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Evaluation & Feedback');
      } catch (error) {
        showToast(error.message || 'Unable to seal evaluation.', 'error');
      }
    }
  });
};


window.supervisorSaveProfile = async function (form) {
  const ctx = window.__supervisorCtx;
  if (!ctx || ctx.role !== 'supervisor') return;
  const name = document.getElementById('supProfileName')?.value.trim();
  const email = document.getElementById('supProfileEmail')?.value.trim();
  if (!name) return showToast('Display name is required.', 'warning');
  try {
    const record = await getUserByUsername(ctx.username, ctx);
    if (!record) return showToast('Account not found.', 'error');
    await updateUser(record.id, { fullName: name, email: email || '' }, ctx);
    ctx.displayName = name;
    if (form) form.reset();
    showToast('Profile saved successfully.', 'success');
  } catch (error) {
    showToast(error.message || 'Unable to save profile.', 'error');
  }
};

window.supervisorUpdatePassword = async function (form) {
  const ctx = window.__supervisorCtx;
  if (!ctx || ctx.role !== 'supervisor') return;
  const currentPassword = document.getElementById('supCurrentPassword')?.value.trim();
  const newPassword = document.getElementById('supNewPassword')?.value.trim();
  const confirmPassword = document.getElementById('supConfirmPassword')?.value.trim();
  if (!currentPassword || !newPassword || !confirmPassword) return showToast('Please enter all password fields.', 'warning');
  const pwErr = validateComplexPassword(newPassword);
  if (pwErr) return showToast(pwErr, 'warning');
  if (newPassword !== confirmPassword) return showToast('New password and confirmation do not match.', 'warning');
  try {
    const record = await getUserByUsername(ctx.username, ctx);
    if (!record) return showToast('Account not found.', 'error');
    await updateUser(record.id, { password: newPassword, currentPassword }, ctx);
    if (form) form.reset();
    showToast('Password updated successfully.', 'success');
  } catch (error) {
    showToast(error.message || 'Unable to update password.', 'error');
  }
};




function refreshSupervisorWorkspace(section) {
  const ctx = window.__supervisorCtx;
  if (!ctx || ctx.role !== 'supervisor') return;
  const html = renderSupervisorWorkspace(ctx, section);
  const content = document.getElementById('workspaceContent');
  if (content && window.__supervisorCtx?.role === 'supervisor') content.innerHTML = html;
  if (typeof window.__supervisorBindActions === 'function') {
    window.__supervisorBindActions();
  }
}


export function bindSupervisorWorkspaceActions() {
  const studentSearch = document.getElementById('supervisorStudentSearch');
  const placementFilter = document.getElementById('supervisorPlacementFilter');
  const studentYearFilter = document.getElementById('supervisorStudentYearFilter');

  const filterStudentsTable = () => {
    const query = (studentSearch?.value || '').trim().toLowerCase();
    const placement = (placementFilter?.value || 'all').toLowerCase();
    const yearVal = (studentYearFilter?.value || window.__supervisorStudentYear || supervisorState.studentYearFilter || 'all').toLowerCase();
    const rows = Array.from(document.querySelectorAll('.supervisor-table tbody tr'));
    let visibleCount = 0;

    rows.forEach(tr => {
      if (tr.querySelector('.supervisor-empty-cell')) return;
      const text = tr.textContent.toLowerCase();
      const statusBadge = tr.querySelector('.supervisor-badge')?.textContent.toLowerCase() || '';
      const rowYear = (tr.getAttribute('data-year') || '').toLowerCase();

      const matchesQuery = !query || text.includes(query);
      const matchesPlacement = placement === 'all' || statusBadge.includes(placement);
      const matchesYear = matchesYearFilter(yearVal, rowYear);

      if (matchesQuery && matchesPlacement && matchesYear) {
        tr.style.display = '';
        visibleCount++;
      } else {
        tr.style.display = 'none';
      }
    });

    const totalBadge = document.querySelector('.supervisor-card-header .supervisor-badge');
    if (totalBadge) {
      if (!totalBadge.dataset.origTotal) {
        totalBadge.dataset.origTotal = totalBadge.textContent;
      }
      totalBadge.textContent = (query || placement !== 'all' || yearVal !== 'all') ? (visibleCount + ' Found') : (totalBadge.dataset.origTotal || (rows.length + ' Total'));
    }
  };

  if (studentSearch) {
    if (window.__supervisorStudentSearch) {
      studentSearch.value = window.__supervisorStudentSearch;
    }
    studentSearch.addEventListener('input', (event) => {
      window.__supervisorStudentSearch = event.target.value;
      filterStudentsTable();
    });
  }

  if (placementFilter) {
    if (window.__supervisorPlacementFilter) {
      placementFilter.value = window.__supervisorPlacementFilter;
    }
    placementFilter.addEventListener('change', (event) => {
      window.__supervisorPlacementFilter = event.target.value;
      filterStudentsTable();
    });
  }

  if (studentYearFilter) {
    if (window.__supervisorStudentYear) {
      studentYearFilter.value = window.__supervisorStudentYear;
    }
    studentYearFilter.addEventListener('change', (event) => {
      window.__supervisorStudentYear = event.target.value;
      supervisorState.studentYearFilter = event.target.value;
      refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Assigned Student');
    });
  }

  const dtrSearch = document.getElementById('supervisorDtrSearch');
  const dtrStatus = document.getElementById('supervisorDtrStatus');
  const dtrYear = document.getElementById('supervisorDtrYear');

  const filterDtrTable = () => {
    const query = (dtrSearch?.value || '').trim().toLowerCase();
    const status = (dtrStatus?.value || 'all').toLowerCase();
    const yearVal = (dtrYear?.value || window.__supervisorDtrYear || supervisorState.dtrYearFilter || 'all').toLowerCase();
    const rows = Array.from(document.querySelectorAll('.supervisor-table tbody tr'));

    rows.forEach(tr => {
      if (tr.querySelector('.supervisor-empty-cell')) return;
      const text = tr.textContent.toLowerCase();
      const badges = Array.from(tr.querySelectorAll('.supervisor-badge')).map(b => b.textContent.toLowerCase());
      const rowYear = (tr.getAttribute('data-year') || '').toLowerCase();

      const normalizedStatus = status.replace(/_/g, ' ');
      const matchesQuery = !query || text.includes(query);
      const matchesStatus = status === 'all' || badges.some(b => b.includes(normalizedStatus));
      const matchesYear = matchesYearFilter(yearVal, rowYear);

      if (matchesQuery && matchesStatus && matchesYear) {
        tr.style.display = '';
      } else {
        tr.style.display = 'none';
      }
    });
  };

  if (dtrSearch) {
    if (window.__supervisorDtrSearch) {
      dtrSearch.value = window.__supervisorDtrSearch;
    }
    dtrSearch.addEventListener('input', (event) => {
      window.__supervisorDtrSearch = event.target.value;
      filterDtrTable();
    });
  }

  if (dtrStatus) {
    if (window.__supervisorDtrStatus) {
      dtrStatus.value = window.__supervisorDtrStatus;
    }
    dtrStatus.addEventListener('change', (event) => {
      window.__supervisorDtrStatus = event.target.value;
      filterDtrTable();
    });
  }

  if (dtrYear) {
    if (window.__supervisorDtrYear) {
      dtrYear.value = window.__supervisorDtrYear;
    }
    dtrYear.addEventListener('change', (event) => {
      window.__supervisorDtrYear = event.target.value;
      supervisorState.dtrYearFilter = event.target.value;
      refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Attendance DTR Verification');
    });
  }
}

window.supervisorSetJournalYear = function (yearVal) {
  window.__supervisorJournalYear = yearVal || 'all';
  supervisorState.journalYearFilter = yearVal || 'all';
  refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Accomplishment Report');
};

window.supervisorFilterAccomplishments = function () {
  const searchEl = document.getElementById('supervisorAccompSearch');
  const yearEl = document.getElementById('supervisorJournalYear');
  const query = String(searchEl?.value || '').trim().toLowerCase();
  window.__supervisorAccompSearch = searchEl?.value || '';
  const yearVal = String(yearEl?.value || window.__supervisorJournalYear || supervisorState.journalYearFilter || 'all').trim().toLowerCase();

  document.querySelectorAll('#supervisorAccompTableBody tr.supervisor-accomp-row').forEach((tr) => {
    const ry = String(tr.getAttribute('data-year') || '').toLowerCase();
    const rt = String(tr.textContent || '').toLowerCase();
    tr.style.display = ((!query || rt.includes(query)) && matchesYearFilter(yearVal, ry)) ? '' : 'none';
  });
};

window.supervisorViewAccomplishmentReport = function (journalId) {
  const journals = Array.isArray(supervisorState.journals) ? supervisorState.journals : [];
  const j = journals.find((x) => String(x.id) === String(journalId) || String(x.dbId) === String(journalId));
  if (!j) {
    showToast('Accomplishment report record could not be found.', 'warning');
    return;
  }

  const students = Array.isArray(supervisorState.students) ? supervisorState.students : [];
  const jIdNorm = String(j.studentId || '').replace(/^st-/, '').trim().toLowerCase();
  const jNameNorm = String(j.studentName || '').trim().toLowerCase();
  const jUserNorm = String(j.username || '').trim().toLowerCase();
  const stu = students.find((s) =>
    (j.studentId && String(s.id) === String(j.studentId)) ||
    (jIdNorm && String(s.dbId || '') === jIdNorm) ||
    (jUserNorm && String(s.username || '').trim().toLowerCase() === jUserNorm) ||
    (jNameNorm && String(s.name || '').trim().toLowerCase() === jNameNorm)
  ) || null;

  const studentName = j.studentName || stu?.name || 'Student';
  const lrn = stu?.lrn || '—';
  const company = j.companyName || stu?.hostCompany || '—';
  const parsedDate = j.entryDate ? new Date(j.entryDate) : null;
  const formattedDate = parsedDate && !isNaN(parsedDate.getTime())
    ? parsedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : (j.entryDate || '');
  const dayLabel = j.dayNumber ? `Day ${j.dayNumber}` : '';
  const period = [dayLabel, formattedDate].filter(Boolean).join(' — ') || 'Daily Report';
  const tasks = j.tasksCompleted || j.reflectiveLearning || '—';
  const skills = j.skillsApplied || '';
  const reflection = j.reflectiveLearning || '';
  const remarks = j.guidanceRemarks || j.teacherRemarks || '';
  const hours = Number(j.hoursRendered) || 0;
  const photoLabel = Array.isArray(j.photoAttachment)
    ? j.photoAttachment.filter(Boolean).join(', ')
    : String(j.photoAttachment || '').trim();

  openModal(`Accomplishment Report — ${sanitizeHTML(studentName)}`, `
    <div class="teacher-accomplishment-detail-modal">
      <div class="tad-hero">
        <div>
          <h4 class="tad-period-title">${sanitizeHTML(period)}</h4>
          <div class="tad-meta-chips">
            <span class="tad-meta-chip"><i class="fa-solid fa-user-graduate" style="color:var(--c-info, #2563eb);"></i> <strong>${sanitizeHTML(studentName)}</strong></span>
            <span class="tad-meta-chip"><i class="fa-solid fa-id-card" style="color:var(--c-text-muted, #64748b);"></i> LRN: <strong>${sanitizeHTML(lrn)}</strong></span>
            ${company && company !== '—' ? `<span class="tad-meta-chip"><i class="fa-solid fa-building" style="color:var(--c-text-muted, #64748b);"></i> ${sanitizeHTML(company)}</span>` : ''}
            ${hours > 0 ? `<span class="tad-meta-chip"><i class="fa-solid fa-clock" style="color:var(--c-success, #16a34a);"></i> <strong>${sanitizeHTML(String(hours))}h</strong> rendered</span>` : ''}
          </div>
        </div>
      </div>

      <div class="tad-section">
        <p class="tad-section-label"><i class="fa-solid fa-list-check" style="color:var(--c-info, #2563eb);"></i> Summary of Tasks Accomplished</p>
        <p class="tad-section-box">${sanitizeHTML(tasks)}</p>
      </div>

      ${skills ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-screwdriver-wrench" style="color:#10b981;"></i> Skills Applied</p>
          <p class="tad-section-box is-skills">${sanitizeHTML(skills)}</p>
        </div>
      ` : ''}

      ${reflection && reflection !== tasks ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-lightbulb" style="color:#8b5cf6;"></i> Reflection &amp; Insights</p>
          <p class="tad-section-box is-reflection">${sanitizeHTML(reflection)}</p>
        </div>
      ` : ''}

      ${photoLabel ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-image" style="color:#2563eb;"></i> Workplace Attachment</p>
          <div style="margin-top:4px;">
            <button class="btn btn-secondary btn-small" type="button" onclick="window.supervisorViewPhoto('${sanitizeHTML(photoLabel)}', '${sanitizeHTML(studentName)}')">
              ${faIcon('image', 'solid')} View Workplace Photo (${sanitizeHTML(photoLabel)})
            </button>
          </div>
        </div>
      ` : ''}

      ${remarks ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-comment-dots" style="color:#f59e0b;"></i> Remarks</p>
          <p class="tad-section-box is-remarks">${sanitizeHTML(remarks)}</p>
        </div>
      ` : ''}

      <div class="tad-footer" style="justify-content:flex-end;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.supervisorSetEvalYear = function (yearVal) {
  window.__supervisorEvalYear = yearVal || 'all';
  supervisorState.appraisalYearFilter = yearVal || 'all';
  refreshSupervisorWorkspace(window.__supervisorActiveSection || 'Evaluation & Feedback');
};

window.supervisorSetMoaYear = function (yearVal) {
  window.__supervisorMoaYear = yearVal || 'all';
  supervisorState.moaYearFilter = yearVal || 'all';
  refreshSupervisorWorkspace(window.__supervisorActiveSection || 'MOA');
};
window.__supervisorBindActions = bindSupervisorWorkspaceActions;

window.supervisorViewStudentActivities = async function (studentId, studentName = 'Student Intern') {
  openModal(`Immersion Activities — ${sanitizeHTML(studentName)}`, `
    <div style="padding: 24px; text-align: center;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size: 28px; color: #2563eb;"></i>
      <p style="margin-top: 10px; font-size: 15px; color: #64748b;">Loading immersion activities...</p>
    </div>
  `);

  try {
    const res = await fetch(`api/portfolio-activities.php?studentId=${encodeURIComponent(studentId)}&studentName=${encodeURIComponent(studentName)}`);
    const json = await res.json();
    const activities = json?.data?.activities || json?.activities;
    if (!json || !json.success || !Array.isArray(activities)) {
      openModal(`Immersion Activities — ${sanitizeHTML(studentName)}`, `
        <div style="padding: 24px; text-align: center;">
          <p style="font-size: 15.5px; color: #64748b;">No activities found for this student yet.</p>
          <button class="btn btn-secondary" style="margin-top: 12px;" onclick="closeModal()">Close</button>
        </div>
      `);
      return;
    }

    const approvedCount = json?.data?.approvedCount ?? json?.approvedCount ?? 0;
    const submittedCount = json?.data?.submittedCount ?? json?.submittedCount ?? 0;

    const listHtml = activities.map((act) => {
      const num = act.activity_number || act.activityNumber;
      const title = act.title || act.activityTitle || `Activity ${num}`;
      const status = act.status || 'not_started';
      const stage = act.stage || (num <= 10 ? 'Pre-Immersion' : (num <= 20 ? 'Immersion Proper' : 'Post-Immersion'));
      const statusBadge = (status === 'approved')
        ? '<span style="background: #dcfce7; color: #15803d; font-size: 13px; font-weight: 700; padding: 2px 8px; border-radius: 99px;">Approved</span>'
        : (status === 'submitted')
        ? '<span style="background: #dbeafe; color: #1d4ed8; font-size: 13px; font-weight: 700; padding: 2px 8px; border-radius: 99px;">Submitted</span>'
        : (status === 'returned')
        ? '<span style="background: #fee2e2; color: #b91c1c; font-size: 13px; font-weight: 700; padding: 2px 8px; border-radius: 99px;">Needs Revision</span>'
        : '<span style="background: #f1f5f9; color: #64748b; font-size: 13px; font-weight: 600; padding: 2px 8px; border-radius: 99px;">Not Started</span>';

      const hasContent = Boolean(act.content || act.db_record?.content);
      const submittedAt = act.submitted_at || act.db_record?.submitted_at;
      const teacherRemarks = act.teacher_remarks || act.teacherRemarks || act.db_record?.teacher_remarks;

      return `
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 8px; background: #fff; display: flex; align-items: center; justify-content: space-between; gap: 12px;">
          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
              <span style="font-size: 13.5px; font-weight: 700; color: #2563eb;">#${num}</span>
              <strong style="font-size: 15px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${sanitizeHTML(title)}</strong>
              ${statusBadge}
            </div>
            <div style="font-size: 13.5px; color: #64748b;">
              <span>Stage: ${sanitizeHTML(stage)}</span>
              ${submittedAt ? ` &bull; <span>Submitted: ${new Date(submittedAt).toLocaleDateString()}</span>` : ''}
              ${teacherRemarks ? ` &bull; <span style="color: #475569; font-style: italic;">Teacher Remarks: "${sanitizeHTML(teacherRemarks)}"</span>` : ''}
            </div>
          </div>
          <div style="flex-shrink: 0;">
            ${hasContent ? `
              <span style="font-size: 13.5px; color: #10b981; font-weight: 600;"><i class="fa-solid fa-circle-check"></i> Has Entry</span>
            ` : `
              <span style="font-size: 13.5px; color: #94a3b8;">No Entry</span>
            `}
          </div>
        </div>
      `;
    }).join('');

    openModal(`Immersion Activities — ${sanitizeHTML(studentName)}`, `
      <div style="max-height: 70vh; display: flex; flex-direction: column;">
        <div style="display: flex; gap: 12px; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0;">
          <div style="flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; text-align: center;">
            <span style="font-size: 13px; color: #64748b; text-transform: uppercase; font-weight: 700; display: block;">Approved</span>
            <strong style="font-size: 18px; color: #15803d;">${approvedCount} / 24</strong>
          </div>
          <div style="flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; text-align: center;">
            <span style="font-size: 13px; color: #64748b; text-transform: uppercase; font-weight: 700; display: block;">Submitted</span>
            <strong style="font-size: 18px; color: #1d4ed8;">${submittedCount} / 24</strong>
          </div>
          <div style="flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; text-align: center;">
            <span style="font-size: 13px; color: #64748b; text-transform: uppercase; font-weight: 700; display: block;">Completion</span>
            <strong style="font-size: 18px; color: #0f172a;">${Math.round((approvedCount / 24) * 100)}%</strong>
          </div>
        </div>
        <div style="overflow-y: auto; flex: 1; padding-right: 4px;">
          ${listHtml}
        </div>
        <div style="display: flex; justify-content: flex-end; margin-top: 16px; padding-top: 8px;">
          <button class="btn btn-secondary" type="button" onclick="closeModal()">Close</button>
        </div>
      </div>
    `);
  } catch (err) {
    console.error('Error loading student activities:', err);
    openModal(`Immersion Activities — ${sanitizeHTML(studentName)}`, `
      <div style="padding: 20px; text-align: center;">
        <p style="color: #ef4444; font-size: 15px;">Failed to load activities for this student.</p>
        <button class="btn btn-secondary" style="margin-top: 10px;" onclick="closeModal()">Close</button>
      </div>
    `);
  }
};

window.supervisorRefreshMoa = async function() {
  try {
    await syncSupervisorDataFromDatabase(window.__supervisorCtx || window.currentUser, true);
    showToast('MOA inbox refreshed.', 'success');
  } catch (err) {
    showToast('Failed to refresh MOA inbox: ' + (err.message || 'Network error'), 'error');
  }
};

window.supervisorOpenReceiveMoaModal = function(submissionId) {
  const sub = (supervisorState.moaSubmissions || []).find(m => Number(m.id) === Number(submissionId));
  if (!sub) {
    showToast('MOA submission not found. Try refreshing the page.', 'error');
    return;
  }
  const fileLink = sub.fileUrl ? getApiEndpoint(sub.fileUrl) : '';
  const senderRoleLabel = sub.senderRole === 'monitor' ? 'Teacher Monitor' : 'Teacher';

  openModal('Receive MOA', `
    <form class="sup-receive-moa-form" onsubmit="event.preventDefault(); window.supervisorConfirmReceiveMoa(${Number(sub.id)});">
      <div class="sup-receive-moa-hero">
        <div class="sup-receive-moa-hero-left">
          <div class="sup-receive-moa-hero-icon">
            <i class="fa-solid fa-file-signature"></i>
          </div>
          <div class="sup-receive-moa-hero-text">
            <h4>${sanitizeHTML(sub.title || 'Memorandum of Agreement')}</h4>
            <p>Review submission details and confirm partner receipt</p>
          </div>
        </div>
        <span class="sup-receive-moa-pill">
          <i class="fa-solid fa-clock"></i> Pending Receipt
        </span>
      </div>

      <div class="sup-receive-moa-meta-grid">
        <div class="sup-receive-moa-meta-item">
          <span class="sup-receive-moa-meta-label"><i class="fa-solid fa-building"></i> Partner Company</span>
          <span class="sup-receive-moa-meta-value">${sanitizeHTML(sub.companyName || 'Not specified')}</span>
        </div>
        <div class="sup-receive-moa-meta-item">
          <span class="sup-receive-moa-meta-label"><i class="fa-solid fa-user-tie"></i> Sent By</span>
          <span class="sup-receive-moa-meta-value">${sanitizeHTML(sub.senderName || sub.senderUsername || '')} (${sanitizeHTML(senderRoleLabel)})</span>
        </div>
        ${sub.notes ? `
          <div class="sup-receive-moa-meta-item is-full">
            <span class="sup-receive-moa-meta-label"><i class="fa-solid fa-message"></i> Sender Notes</span>
            <div class="sup-receive-moa-notes-box">${sanitizeHTML(sub.notes)}</div>
          </div>
        ` : ''}
      </div>

      ${sub.fileName && fileLink ? `
        <div class="sup-receive-moa-attachment">
          <div class="sup-receive-moa-attachment-info">
            <div class="sup-receive-moa-attachment-icon">
              <i class="fa-solid fa-file-pdf"></i>
            </div>
            <div style="min-width:0;">
              <div class="sup-receive-moa-attachment-name" title="${sanitizeHTML(sub.fileName)}">${sanitizeHTML(sub.fileName)}</div>
              <div class="sup-receive-moa-attachment-sub">Attached MOA document</div>
            </div>
          </div>
          <a href="${sanitizeHTML(fileLink)}" target="_blank" rel="noopener" class="sup-receive-moa-attachment-btn">
            <i class="fa-solid fa-file-arrow-down"></i> Open File
          </a>
        </div>
      ` : ''}

      <div class="sup-receive-moa-field">
        <label for="supReceiveMoaRemarks" class="sup-receive-moa-label">
          Supervisor Remarks <span>(Optional)</span>
        </label>
        <textarea id="supReceiveMoaRemarks" class="sup-receive-moa-textarea" rows="3" placeholder="e.g. Received and noted for company filing..."></textarea>
      </div>

      <div class="sup-receive-moa-footer">
        <button type="button" class="sup-receive-moa-btn-cancel" onclick="closeModal()">
          <i class="fa-solid fa-xmark"></i> Cancel
        </button>
        <button type="submit" id="supConfirmReceiveMoaBtn" class="sup-receive-moa-btn-confirm">
          <i class="fa-solid fa-circle-check"></i> Confirm Receipt of MOA
        </button>
      </div>
    </form>
  `);
};

window.supervisorConfirmReceiveMoa = async function(submissionId) {
  const btn = document.getElementById('supConfirmReceiveMoaBtn');
  const remarks = (document.getElementById('supReceiveMoaRemarks')?.value || '').trim();
  const ctxUser = window.__supervisorCtx || window.currentUser || null;

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Confirming...';
  }

  try {
    const res = await receiveMoaSubmission(submissionId, remarks, ctxUser);
    if (res?.submission && Array.isArray(supervisorState.moaSubmissions)) {
      supervisorState.moaSubmissions = supervisorState.moaSubmissions.map(m =>
        Number(m.id) === Number(submissionId) ? res.submission : m
      );
    }
    try { localStorage.removeItem('capstone_partners'); } catch (e) {}
    closeModal();
    await syncSupervisorDataFromDatabase(ctxUser, true);
    if (typeof window.fetchLiveNotifications === 'function') {
      window.fetchLiveNotifications(true).catch(() => {});
    }
    showToast(res?.alreadyReceived ? 'This MOA was already marked as received.' : 'MOA marked as received! Sender has been notified.', 'success');
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Confirm Receipt of MOA';
    }
    showToast(err.message || 'Failed to confirm receipt of MOA.', 'error');
  }
};

