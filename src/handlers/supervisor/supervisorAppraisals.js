import { sanitizeHTML, openModal, closeModal, showToast } from '../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { supervisorState } from './supervisorState.js?v=20261207_v24';
import { getStudentById, getAppraisalForStudent, renderSectionShell, renderStatusBadge } from './supervisorSections.js?v=20261209_v32';
import { collectSchoolYearOptions, resolveRecordSchoolYear, matchesYearFilter, renderYearOptionsHtml } from '../../utils/yearFilter.js?v=20261207_v24';

const SUPERVISOR_COMPETENCY_DOMAINS = [
  'Nature of the Business',
  'Products & Services',
  'Target Clientele',
  'Organizational Structure',
  'Company Rules & Regulations',
  'Safety & Quality Control',
  'Daily Time Record (DTR)',
  'Daily Journal',
  'Hands-on Work Performance',
  'Overall Punctuality',
  'Overall Grooming',
  'Overall Behavior'
];

const ENDORSEMENT_OPTIONS = [
  'Highly Recommended for Employment / Hiring',
  'Recommended for Advanced Internship',
  'Satisfactory Immersion Completed'
];

export function getSupervisorEvaluationLockState(student, appraisal = null) {
  const isSealed = appraisal?.status === 'sealed' || appraisal?.status === 'submitted';
  if (isSealed) {
    return { locked: false, missing: [], checklist: student?.evaluationChecklist || null };
  }
  const rendered = Number(student?.renderedHours) || 0;
  const serverMissing = Array.isArray(student?.evaluationMissing) ? student.evaluationMissing.filter(Boolean) : [];
  const serverEligible = student?.evaluationEligible;

  if (serverEligible === false || serverMissing.length > 0) {
    return {
      locked: true,
      missing: serverMissing.length ? serverMissing : [`Immersion Hours (${rendered}/80 hrs)`],
      checklist: student?.evaluationChecklist || null
    };
  }
  if (serverEligible === true) {
    return { locked: false, missing: [], checklist: student?.evaluationChecklist || null };
  }
  if (rendered < 80) {
    return {
      locked: true,
      missing: [`Immersion Hours (${rendered}/80 hrs)`],
      checklist: student?.evaluationChecklist || null
    };
  }
  return { locked: false, missing: [], checklist: student?.evaluationChecklist || null };
}

function renderSupervisorLockedModalHtml(student, lockState) {
  const missing = lockState?.missing?.length ? lockState.missing : ['All immersion requirements must be completed first.'];
  return `
    <div style="padding: 8px 4px; display: flex; flex-direction: column; gap: 14px;">
      <div style="display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;">
        <span style="width: 36px; height: 36px; border-radius: 10px; background: #fef3c7; color: #b45309; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 16px;">
          ${faIcon('lock', 'solid')}
        </span>
        <div>
          <strong style="display: block; color: #92400e; font-size: 15px; margin-bottom: 4px;">Evaluation Locked Until Completion</strong>
          <p style="margin: 0; color: #78350f; font-size: 13.5px; line-height: 1.5;">
            <strong>${sanitizeHTML(student?.name || 'This learner')}</strong> must finish all required Work Immersion deliverables before the DepEd 60% Supervisor Evaluation can be conducted or submitted.
          </p>
        </div>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
        <strong style="display: block; font-size: 13.5px; color: #334155; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.04em;">Remaining Requirements</strong>
        <ul style="margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; color: #b91c1c; font-size: 13.5px; font-weight: 600;">
          ${missing.map(item => `<li>${sanitizeHTML(item)}</li>`).join('')}
        </ul>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid #e2e8f0;">
        <button class="btn btn-secondary" type="button" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;
}

export function getAppraisalStatus(student, appraisal) {
  const rendered = Number(student?.renderedHours) || 0;
  const isSealed = appraisal?.status === 'sealed' || appraisal?.status === 'submitted';
  if (isSealed && rendered >= 80) {
    return 'Completed';
  }
  if (isSealed && rendered > 0) {
    return 'Submitted';
  }
  const lockState = getSupervisorEvaluationLockState(student, appraisal);
  if (lockState.locked) {
    return 'Locked';
  }
  if (rendered === 0) {
    return 'Not Started';
  }
  if (appraisal?.ratings && Object.values(appraisal.ratings).some(v => Number(v) > 0)) {
    return 'In Progress';
  }
  return 'Not Started';
}

function renderSupervisorAppraisals(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';

  const allStudents = supervisorState.students || [];
  const evalYearFilter = String(window.__supervisorEvalYear || supervisorState.appraisalYearFilter || 'all').trim();
  const evalYears = collectSchoolYearOptions(allStudents, s => {
    const ap = getAppraisalForStudent(s.id);
    return [s.schoolYear, ap?.schoolYear, ap?.sealedAt];
  });
  const students = allStudents.filter(s => {
    const ap = getAppraisalForStudent(s.id);
    return matchesYearFilter(evalYearFilter, s.schoolYear, ap?.schoolYear, ap?.sealedAt, '2026-2027');
  });
  const completedAppraisals = students.filter(s => {
    const ap = getAppraisalForStudent(s.id);
    return getAppraisalStatus(s, ap) === 'Completed';
  }).length;
  const inProgressAppraisals = students.filter(s => {
    const ap = getAppraisalForStudent(s.id);
    return getAppraisalStatus(s, ap) === 'In Progress';
  }).length;
  const notStartedAppraisals = students.length - completedAppraisals - inProgressAppraisals;

  const content = `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Summary Metrics Bar -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px;">
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; display: flex; align-items: center; gap: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
          <div style="width: 40px; height: 40px; border-radius: 8px; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-size: 16px;">
            ${faIcon('users', 'solid')}
          </div>
          <div>
            <span style="font-size: 13.5px; color: #64748b; font-weight: 600; text-transform: uppercase;">Total Trainees</span>
            <strong style="display: block; font-size: 18px; color: #0f172a;">${students.length}</strong>
          </div>
        </div>

        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; display: flex; align-items: center; gap: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
          <div style="width: 40px; height: 40px; border-radius: 8px; background: #ecfdf5; color: #10b981; display: flex; align-items: center; justify-content: center; font-size: 16px;">
            ${faIcon('stamp', 'solid')}
          </div>
          <div>
            <span style="font-size: 13.5px; color: #64748b; font-weight: 600; text-transform: uppercase;">Evaluated &amp; Sealed</span>
            <strong style="display: block; font-size: 18px; color: #047857;">${completedAppraisals}</strong>
          </div>
        </div>

        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; display: flex; align-items: center; gap: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
          <div style="width: 40px; height: 40px; border-radius: 8px; background: #fffbeb; color: #d97706; display: flex; align-items: center; justify-content: center; font-size: 16px;">
            ${faIcon('pen-to-square', 'solid')}
          </div>
          <div>
            <span style="font-size: 13.5px; color: #64748b; font-weight: 600; text-transform: uppercase;">In Progress</span>
            <strong style="display: block; font-size: 18px; color: #b45309;">${inProgressAppraisals}</strong>
          </div>
        </div>

        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; display: flex; align-items: center; gap: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
          <div style="width: 40px; height: 40px; border-radius: 8px; background: #f1f5f9; color: #64748b; display: flex; align-items: center; justify-content: center; font-size: 16px;">
            ${faIcon('clock', 'solid')}
          </div>
          <div>
            <span style="font-size: 13.5px; color: #64748b; font-weight: 600; text-transform: uppercase;">Not Started</span>
            <strong style="display: block; font-size: 18px; color: #475569;">${notStartedAppraisals}</strong>
          </div>
        </div>
      </div>

      <!-- Trainees Appraisal Table Card -->
      <article class="supervisor-card" style="padding: 20px 24px;">
        <div class="supervisor-card-header" style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <h4 style="margin: 0 0 4px 0; font-size: 16px; font-weight: 700; color: #1e293b; display: flex; align-items: center; gap: 8px;">
              ${faIcon('clipboard-user', 'solid')} DepEd 60% Work Immersion Performance Evaluation
            </h4>
            <p style="margin: 0; font-size: 14px; color: #64748b;">
              Evaluate assigned trainees across 12 DepEd competency domains. Click "Evaluate" to open the official evaluation sheet.
            </p>
          </div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <select id="supervisorEvalYearFilter" class="form-input supervisor-select" onchange="window.supervisorSetEvalYear && window.supervisorSetEvalYear(this.value)" title="Filter by School Year" style="min-width:140px; font-weight:600;">
              ${renderYearOptionsHtml(evalYears, evalYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
            </select>
            <span class="supervisor-badge supervisor-badge-primary">${students.length} Trainees</span>
          </div>
        </div>

        <div class="supervisor-table-wrap" style="overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%;">
          <table class="supervisor-table" style="width: 100%; min-width: 100%;">
            <thead>
              <tr>
                <th style="padding: 8px 10px;">Learner Trainee</th>
                <th style="padding: 8px 10px;">Track &amp; Section</th>
                <th style="padding: 8px 10px; text-align: center;">Rendered Hours</th>
                <th style="padding: 8px 10px; text-align: center;">Evaluation Status</th>
                <th style="padding: 8px 10px; text-align: center;">Rating Score</th>
                <th style="padding: 8px 10px; text-align: center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${students.length ? students.map((student) => {
                const sName = student.name || 'Student Intern';
                const initials = sName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST';
                const rendered = Number(student.renderedHours) || 0;
                const required = Number(student.requiredHours) || 80;
                const progressPct = Math.min(100, Math.round((rendered / required) * 100));

                const appraisal = getAppraisalForStudent(student.id);
                const status = getAppraisalStatus(student, appraisal);
                const lockState = getSupervisorEvaluationLockState(student, appraisal);
                const isSealed = status === 'Completed' || (appraisal?.status === 'sealed' || appraisal?.status === 'submitted');
                const rawScore = Number(appraisal?.rawScore) || 0;
                const weightedScore = Number(appraisal?.weightedScore) || 0;
                const percentage = rawScore > 0 ? ((rawScore / 120) * 100).toFixed(1) : '0.0';

                return `
                  <tr>
                    <td>
                      <div class="table-user-name-cell" style="display: flex; align-items: center; gap: 10px;">
                        <div class="table-user-avatar" style="width: 34px; height: 34px; border-radius: 50%; overflow: hidden; background: #2563eb; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 13.5px; font-weight: 700; flex-shrink: 0; padding: 0;">
                          <img src="${sanitizeHTML(student.photo || avatarDataUri(sName, 68))}" alt="${sanitizeHTML(sName)}" style="width: 100%; height: 100%; object-fit: cover; display: block;" onerror="this.onerror=null;this.src='${avatarDataUri(sName, 68)}'" />
                        </div>
                        <div>
                          <strong class="user-display-name" style="color: #0f172a; font-size: 15px; display: block;">${sanitizeHTML(sName)}</strong>
                          <small style="color: #64748b; font-size: 13.5px; display: block;">${sanitizeHTML(student.email || '')}</small>
                          <div style="font-size: 13px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #334155;">${sanitizeHTML(student.lrn || '—')}</span></div>
                        </div>
                      </div>
                    </td>
                    <td>${sanitizeHTML(student.strand || '—')} &bull; ${sanitizeHTML(student.section || '—')}</td>
                    <td style="text-align: center;">
                      <div style="display: flex; flex-direction: column; align-items: center; gap: 3px;">
                        <span style="font-size: 14px; font-weight: 700; color: #1e293b;">${rendered} / ${required} hrs</span>
                        <div style="width: 90px; height: 6px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
                          <div style="width: ${progressPct}%; height: 100%; background: ${progressPct >= 100 ? '#10b981' : '#2563eb'}; border-radius: 99px;"></div>
                        </div>
                      </div>
                    </td>
                    <td style="text-align: center;">
                      ${renderStatusBadge(status === 'Completed' ? 'Completed & Sealed' : status)}
                    </td>
                    <td style="text-align: center;">
                      ${isSealed && weightedScore > 0 ? `
                        <strong style="color: #15803d; font-size: 14.5px;">${weightedScore} pts</strong>
                        <span style="font-size: 13px; color: #64748b; display: block;">(${percentage}%)</span>
                      ` : `
                        <span style="color: #94a3b8; font-style: italic; font-size: 13.5px;">Pending</span>
                      `}
                    </td>
                    <td style="text-align: center; white-space: nowrap; padding-right: 20px;">
                      ${isSealed ? `
                        <div style="display: inline-flex; align-items: center; gap: 6px;">
                          <button class="btn btn-secondary btn-small" type="button" title="View Sealed Certificate" onclick="window.supervisorViewSealedModal('${sanitizeHTML(student.id)}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; font-size: 13.5px;">
                            ${faIcon('certificate', 'solid')} View Certificate
                          </button>
                          <button class="btn btn-outline btn-small" type="button" title="Review Evaluation" onclick="window.supervisorOpenAppraisalModal('${sanitizeHTML(student.id)}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; font-size: 13.5px;">
                            ${faIcon('eye', 'solid')} Review
                          </button>
                        </div>
                      ` : lockState.locked ? `
                        <button class="btn btn-secondary btn-small" type="button" title="${sanitizeHTML('Locked: ' + lockState.missing.join(', '))}" onclick="window.supervisorOpenAppraisalModal('${sanitizeHTML(student.id)}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; font-size: 13.5px; opacity: 0.78;">
                          ${faIcon('lock', 'solid')} Locked
                        </button>
                      ` : `
                        <button class="btn btn-primary btn-small" type="button" title="Evaluate Learner" onclick="window.supervisorOpenAppraisalModal('${sanitizeHTML(student.id)}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 14px; font-size: 13.5px;">
                          ${faIcon('clipboard-user', 'solid')} ${status === 'In Progress' ? 'Resume Evaluation' : 'Evaluate'}
                        </button>
                      `}
                    </td>
                  </tr>
                `;
              }).join('') : `
                <tr>
                  <td colspan="7" class="supervisor-empty-cell" style="padding: 40px 20px; text-align: center;">
                    <div style="max-width: 440px; margin: 0 auto;">
                      <div style="width: 52px; height: 52px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px auto; font-size: 24px;">
                        ${faIcon('clipboard-user', 'solid')}
                      </div>
                      <h4 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #1e293b;">No student interns ready for evaluation yet.</h4>
                      <p style="margin: 0; font-size: 14.5px; color: #64748b; line-height: 1.5;">
                        Trainees deployed to your company will appear here for DepEd 60% performance evaluation.
                      </p>
                    </div>
                  </td>
                </tr>
              `}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  `;

  const activeSectionName = currentUser.config.sections?.['Evaluation & Feedback'] ? 'Evaluation & Feedback' : (currentUser.config.sections?.['Supervisor Evaluations'] ? 'Supervisor Evaluations' : 'Supervisor Appraisals');
  const activeIntro = currentUser.config.sections?.['Evaluation & Feedback']?.intro || currentUser.config.sections?.['Supervisor Evaluations']?.intro || currentUser.config.sections?.['Supervisor Appraisals']?.intro || '';
  return renderSectionShell(activeSectionName, activeIntro, content);
}

/**
 * Render the DepEd 60% Performance Appraisal Form HTML for modal popup
 */
export function renderAppraisalModalContent(student, appraisal) {
  const isSealed = appraisal?.status === 'sealed' || appraisal?.status === 'submitted';
  const status = getAppraisalStatus(student, appraisal);
  const ratings = appraisal?.ratings || {};
  const rawScore = appraisal?.rawScore || 0;
  const weightedScore = appraisal?.weightedScore || 0;
  const endorsement = appraisal?.endorsement || '';
  const feedback = appraisal?.feedback || appraisal?.comments || '';

  return `
    <div class="supervisor-appraisal-modal" style="display: flex; flex-direction: column; gap: 16px; max-width: 920px; width: 100%; max-height: 82vh; overflow-y: auto; padding-right: 4px;">
      
      <!-- Student Profile Card Header -->
      <div style="display: flex; align-items: center; gap: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px;">
        <div style="width: 48px; height: 48px; border-radius: 50%; overflow: hidden; flex-shrink: 0; background: #e2e8f0;">
          <img src="${sanitizeHTML(student.photo || avatarDataUri(student.name, 80))}" alt="${sanitizeHTML(student.name)}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null;this.src='${avatarDataUri(student.name, 80)}'" />
        </div>
        <div style="flex: 1;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <h4 style="margin: 0; font-size: 15.5px; font-weight: 700; color: #0f172a;">${sanitizeHTML(student.name)}</h4>
            ${renderStatusBadge(status === 'Completed' ? 'Completed & Sealed' : status)}
          </div>
          <p class="supervisor-muted" style="margin: 2px 0 0 0; font-size: 13.5px;">
            LRN: <strong style="color: #334155;">${sanitizeHTML(student.lrn || '—')}</strong> &bull; Strand: <strong style="color: #334155;">${sanitizeHTML(student.strand || '—')} &bull; ${sanitizeHTML(student.section || '—')}</strong>
          </p>
          <p class="supervisor-muted" style="margin: 2px 0 0 0; font-size: 13.5px;">
            Host Company: <span style="color: #1e40af; font-weight: 600;">${sanitizeHTML(student.hostCompany || 'Partner Enterprise')}</span> &bull; Rendered Hours: <span style="color: #15803d; font-weight: 700;">${sanitizeHTML(String(student.renderedHours || 0))} / ${sanitizeHTML(String(student.requiredHours || 80))} hrs</span>
          </p>
        </div>
      </div>

      <!-- Live Scoreboard -->
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 10px 14px; text-align: center;">
          <span style="font-size: 13.5px; color: #1e40af; font-weight: 600; display: block;">Total Raw Score</span>
          <strong id="supRawScore" style="font-size: 24px; color: #1d4ed8; line-height: 1.2; display: block; margin: 2px 0;">${rawScore}</strong>
          <small style="font-size: 13px; color: #1e40af;">out of 120 total points</small>
        </div>
        <div style="background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 8px; padding: 10px 14px; text-align: center;">
          <span style="font-size: 13.5px; color: #6b21a8; font-weight: 600; display: block;">60% Weighted Immersion Rating</span>
          <strong id="supWeightedScore" style="font-size: 24px; color: #7e22ce; line-height: 1.2; display: block; margin: 2px 0;">${weightedScore}</strong>
          <small style="font-size: 13px; color: #6b21a8;">(Raw Score / 120) &times; 60%</small>
        </div>
      </div>

      <!-- 12 DepEd Core Competency Domains -->
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid #f1f5f9;">
          <h5 style="margin: 0; font-size: 14.5px; font-weight: 700; color: #1e293b; display: flex; align-items: center; gap: 6px;">
            ${faIcon('list-check', 'solid')} 12 Official DepEd Competency Performance Domains
          </h5>
          <span style="font-size: 13px; color: #64748b; font-weight: 600;">Scale: 10 (Highest) to 6 (Lowest)</span>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px;">
          ${SUPERVISOR_COMPETENCY_DOMAINS.map((domain, index) => {
            const key = index + 1;
            const value = ratings[key] || 0;
            return `
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; flex-wrap: wrap; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 190px;">
                  <span style="font-size: 13.5px; font-weight: 700; color: #2563eb; width: 20px;">${index + 1}.</span>
                  <strong style="font-size: 14px; color: #1e293b;">${sanitizeHTML(domain)}</strong>
                </div>
                <div style="display: flex; gap: 5px;">
                  ${[10, 9, 8, 7, 6].map((rating) => `
                    <label class="supervisor-rating-option ${Number(value) === rating ? 'selected' : ''}" style="cursor: ${isSealed ? 'default' : 'pointer'}; display: flex; align-items: center; justify-content: center; width: 32px; height: 30px; border-radius: 6px; border: 1px solid ${Number(value) === rating ? '#2563eb' : '#cbd5e1'}; background: ${Number(value) === rating ? '#2563eb' : '#ffffff'}; color: ${Number(value) === rating ? '#ffffff' : '#334155'}; font-size: 13.5px; font-weight: 700; transition: all 0.15s;">
                      <input type="radio" name="supRating-${key}" value="${rating}" ${Number(value) === rating ? 'checked' : ''} ${isSealed ? 'disabled' : ''} onchange="window.supervisorUpdateAppraisalScore(this)" style="display: none;" />
                      <span>${rating}</span>
                    </label>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Strengths and Areas of Improvement -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label style="font-size: 13.5px; font-weight: 600; color: #1e293b; display: flex; align-items: center; gap: 5px; margin-bottom: 5px;">
            <i class="fa-solid fa-thumbs-up" style="color: #16a34a;"></i> Commendable Strengths
          </label>
          <textarea id="supWhatWentWell" class="form-input" rows="2" placeholder="Initiative, technical aptitude, work quality..." ${isSealed ? 'disabled' : ''} style="font-size: 13.5px;">${sanitizeHTML(appraisal?.whatWentWell || appraisal?.what_went_well || '')}</textarea>
        </div>
        <div>
          <label style="font-size: 13.5px; font-weight: 600; color: #1e293b; display: flex; align-items: center; gap: 5px; margin-bottom: 5px;">
            <i class="fa-solid fa-wrench" style="color: #d97706;"></i> Areas for Growth
          </label>
          <textarea id="supWhatNeedsImprovement" class="form-input" rows="2" placeholder="Skill enhancement, communication development..." ${isSealed ? 'disabled' : ''} style="font-size: 13.5px;">${sanitizeHTML(appraisal?.whatNeedsImprovement || appraisal?.what_needs_improvement || '')}</textarea>
        </div>
      </div>

      <!-- Endorsement and Feedback -->
      <div style="display: flex; flex-direction: column; gap: 10px;">
        <div>
          <label style="font-size: 13.5px; font-weight: 600; color: #1e293b; display: block; margin-bottom: 4px;">
            ${faIcon('handshake', 'solid')} Industry Rehire / Employment Endorsement <span style="color: #ef4444;">*</span>
          </label>
          <select id="supEndorsement" class="form-input" ${isSealed ? 'disabled' : ''} style="font-size: 14px;">
            <option value="">-- Select Industry Endorsement --</option>
            ${ENDORSEMENT_OPTIONS.map((option) => `
              <option value="${sanitizeHTML(option)}" ${endorsement === option ? 'selected' : ''}>${sanitizeHTML(option)}</option>
            `).join('')}
          </select>
        </div>

        <div>
          <label style="font-size: 13.5px; font-weight: 600; color: #1e293b; display: block; margin-bottom: 4px;">
            ${faIcon('comment-dots', 'solid')} Official Supervisor Feedback &amp; Certification Remarks <span style="color: #ef4444;">*</span>
          </label>
          <textarea id="supFeedback" class="form-input" rows="3" placeholder="Provide final overall evaluation, guidance for the student, and official supervisor remarks..." ${isSealed ? 'disabled' : ''} style="font-size: 14px;">${sanitizeHTML(feedback)}</textarea>
        </div>
      </div>

      <!-- Modal Footer Action Buttons -->
      <div style="display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding-top: 12px; border-top: 1px solid #e2e8f0; margin-top: 4px;">
        <button class="btn btn-secondary" type="button" onclick="closeModal()" style="font-size: 14px;">
          ${faIcon('xmark', 'solid')} Close
        </button>

        ${!isSealed ? `
          <button class="btn btn-outline" type="button" onclick="window.supervisorSaveDraftModal('${sanitizeHTML(student.id)}')" style="font-size: 14px;">
            ${faIcon('floppy-disk', 'solid')} Save Draft
          </button>
          <button class="btn btn-primary" type="button" onclick="window.supervisorSealAppraisal('${sanitizeHTML(student.id)}')" style="display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700;">
            ${faIcon('stamp', 'solid')} Seal &amp; Submit 60% Evaluation
          </button>
        ` : `
          <button class="btn btn-primary" type="button" onclick="closeModal(); window.supervisorViewSealedModal('${sanitizeHTML(student.id)}');" style="display: inline-flex; align-items: center; gap: 6px; font-size: 14px;">
            ${faIcon('certificate', 'solid')} View Sealed Certificate
          </button>
        `}
      </div>
    </div>
  `;
}

// Global modal launcher attached to window
if (typeof window !== 'undefined') {
  window.supervisorOpenAppraisalModal = function (studentId) {
    const student = getStudentById(studentId);
    if (!student) {
      showToast('Student intern not found.', 'error');
      return;
    }

    // DepEd Error Prevention Guard: Supervisor cannot evaluate a student not assigned to their company
    const currentSupCompany = (window.__supervisorCtx?.companyAssignment || window.__supervisorCtx?.company || '').toLowerCase().trim();
    const studentCompany = (student.hostCompany || student.company || '').toLowerCase().trim();
    if (currentSupCompany && studentCompany && currentSupCompany !== studentCompany) {
      showToast(`Access Denied: You cannot evaluate ${student.name}. This student is assigned to "${student.hostCompany}", not your company.`, 'error');
      return;
    }

    const appraisal = getAppraisalForStudent(studentId);
    const lockState = getSupervisorEvaluationLockState(student, appraisal);
    if (lockState.locked) {
      showToast(`Evaluation locked for ${student.name}: ${lockState.missing[0] || 'Incomplete requirements'}`, 'warning');
      openModal(
        `Evaluation Locked — ${sanitizeHTML(student.name)}`,
        renderSupervisorLockedModalHtml(student, lockState)
      );
      return;
    }

    openModal(
      `DepEd 60% Work Immersion Evaluation — ${sanitizeHTML(student.name)}`,
      renderAppraisalModalContent(student, appraisal)
    );
  };


  // Alias supervisorOpenAppraisal to the popup modal function
  window.supervisorOpenAppraisal = window.supervisorOpenAppraisalModal;
}

export {
  SUPERVISOR_COMPETENCY_DOMAINS,
  ENDORSEMENT_OPTIONS,
  renderSupervisorAppraisals,
  renderAppraisalModalContent as renderAppraisalForm
};
