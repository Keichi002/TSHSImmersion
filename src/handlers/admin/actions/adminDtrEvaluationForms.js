import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord } from '../../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation } from '../../../storage/evaluationStorage.js?v=20261207_v24';
import { logAction } from '../../../storage/auditStorage.js';
import { escapeHtml, updateAdminSection, refreshAdminWorkspace } from '../adminTables.js?v=20261209_v32';
import { showToast, openInteractiveModal } from '../adminModals.js?v=20261209_v32';

function getUser() { return window.currentUser || null; }

/**
 * =========================================================================
 * 1. ADD / EDIT DTR ENTRY MODAL
 * =========================================================================
 */
export const openDtrForm = (mode = 'create', initialValues = {}) => {
  const studentName = initialValues.studentName || '';
  const studentId = initialValues.studentId || '';
  const shiftDate = initialValues.shiftDate || new Date().toISOString().split('T')[0];
  const hostCompany = initialValues.hostCompany || '';
  const timeIn = initialValues.timeIn || '08:00';
  const timeOut = initialValues.timeOut || '17:00';
  const hours = initialValues.hours || '8';
  const tasksCompleted = initialValues.tasksCompleted || '';
  const skillsLearned = initialValues.skillsLearned || '';
  const reflection = initialValues.reflection || '';

  const content = `
    <div class="user-modal-wrapper modal-lg">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(16, 185, 129, 0.12); color: #10b981;">
          <i class="fa-solid fa-business-time"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit DTR Entry' : 'Manual DTR Shift Entry'}</h4>
          <p>${mode === 'edit' ? 'Update attendance logs, rendered hours, and student work accomplishments.' : 'Encode an official immersion attendance session and verified work log for an assigned intern.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminDtrEntryForm" class="user-modal-form" novalidate>
        <!-- Section 1: Student Intern & Placement -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-user-graduate"></i> Student Intern &amp; Host Placement
          </div>
          <div class="user-form-grid">
            <div class="user-field-group" style="position: relative;">
              <label for="dtrStudentName">Student Full Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap" style="position: relative;">
                <input type="text" id="dtrStudentName" name="studentName" class="user-input-field" value="${escapeHtml(studentName)}" placeholder="Search student name from rosters..." autocomplete="off" required />
                <span id="dtrNameSearchSpinner" style="display:none; position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #64748b; font-size: 14.5px;">
                  <i class="fa-solid fa-spinner fa-spin"></i>
                </span>
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <div id="dtrStudentDropdown" style="display:none; position: absolute; top: calc(100% + 2px); left: 0; right: 0; max-height: 200px; overflow-y: auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15); z-index: 10000; padding: 4px 0;"></div>
              <span class="user-field-hint">Auto-searches across all teacher rosters &amp; deployments</span>
            </div>

            <div class="user-field-group">
              <label for="dtrStudentId">Student ID / LRN <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="dtrStudentId" name="studentId" class="user-input-field" value="${escapeHtml(studentId)}" placeholder="e.g. 123456789012" required />
                <i class="fa-solid fa-id-card input-icon"></i>
              </div>
              <span class="user-field-hint">12-digit Learner Reference Number</span>
            </div>

            <div class="user-field-group full-width">
              <label for="dtrHostCompany">Host Partner Company <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="dtrHostCompany" name="hostCompany" class="user-input-field" value="${escapeHtml(hostCompany)}" placeholder="e.g. Partner Company Name" required />
                <i class="fa-solid fa-building input-icon"></i>
              </div>
              <span class="user-field-hint">Assigned deployment host establishment</span>
            </div>
          </div>
        </div>

        <!-- Section 2: Shift Schedule & Timestamps -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-clock"></i> Shift Schedule &amp; Timestamps
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="dtrShiftDate">Shift Date <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="date" id="dtrShiftDate" name="shiftDate" class="user-input-field" value="${escapeHtml(shiftDate)}" required />
              </div>
            </div>

            <div class="user-field-group">
              <label for="dtrTimeIn">Time In <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="time" id="dtrTimeIn" name="timeIn" class="user-input-field" value="${escapeHtml(timeIn)}" required />
              </div>
            </div>

            <div class="user-field-group">
              <label for="dtrTimeOut">Time Out <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="time" id="dtrTimeOut" name="timeOut" class="user-input-field" value="${escapeHtml(timeOut)}" required />
              </div>
            </div>

            <div class="user-field-group">
              <label for="dtrHours">Total Hours Rendered <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="number" id="dtrHours" name="hours" class="user-input-field" value="${escapeHtml(hours)}" min="1" max="14" required />
                <i class="fa-solid fa-stopwatch input-icon"></i>
              </div>
              <span class="user-field-hint">Automatically calculated from In/Out times</span>
            </div>
          </div>
        </div>

        <!-- Section 3: Work Accomplishments & Journal -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-list-check"></i> Work Accomplishments &amp; Learning Log
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="dtrTasksCompleted">Tasks Completed <span class="required-star">*</span></label>
              <textarea id="dtrTasksCompleted" name="tasksCompleted" class="user-input-field" rows="3" placeholder="Describe the specific duties, equipment operated, and tasks accomplished..." style="min-height: 80px;" required>${escapeHtml(tasksCompleted)}</textarea>
              <span class="user-field-hint">Key activities performed during this shift</span>
            </div>

            <div class="user-field-group">
              <label for="dtrSkillsLearned">Technical Skills Applied</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="dtrSkillsLearned" name="skillsLearned" class="user-input-field" value="${escapeHtml(skillsLearned)}" placeholder="e.g. LAN cabling, diagnostic tools" />
                <i class="fa-solid fa-wrench input-icon"></i>
              </div>
            </div>

            <div class="user-field-group">
              <label for="dtrReflection">Student Reflection</label>
              <div class="user-input-icon-wrap">
                <input type="text" id="dtrReflection" name="reflection" class="user-input-field" value="${escapeHtml(reflection)}" placeholder="e.g. Learned workplace safety standards" />
                <i class="fa-solid fa-lightbulb input-icon"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-plus'}"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Create DTR Entry'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit DTR Entry' : 'Add DTR Entry', content, () => {
    const form = document.getElementById('adminDtrEntryForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    // Setup Student Autocomplete & Auto-Fill for DTR
    const nameInput = document.getElementById('dtrStudentName');
    const dropdown = document.getElementById('dtrStudentDropdown');
    const spinner = document.getElementById('dtrNameSearchSpinner');
    const idInput = document.getElementById('dtrStudentId');
    const companyInput = document.getElementById('dtrHostCompany');

    let debounceTimer = null;
    let isSelected = false;

    const performSearch = async (query) => {
      if (!query || query.length < 1) {
        if (dropdown) dropdown.style.display = 'none';
        return;
      }
      if (spinner) spinner.style.display = 'block';

      try {
        const res = await apiRequest(`api/roster-search.php?scope=all&role=admin&q=${encodeURIComponent(query)}`);
        const matches = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        if (spinner) spinner.style.display = 'none';
        if (!dropdown) return;

        if (matches.length === 0) {
          dropdown.innerHTML = `<div style="padding: 10px 12px; color: #94a3b8; font-size: 13.5px; text-align: center;"><i class="fa-solid fa-user-slash mr-1"></i> No matching student found</div>`;
          dropdown.style.display = 'block';
          return;
        }

        dropdown.innerHTML = matches.map((student, idx) => `
          <div class="dtr-autocomplete-item" data-idx="${idx}" style="padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; border-bottom: 1px solid #f1f5f9;">
            <div>
              <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${escapeHtml(student.fullName)}</div>
              <div style="font-size: 13px; color: #64748b;">${escapeHtml(student.strand || 'TVL-ICT')} &bull; ${escapeHtml(student.hostCompany || 'Unassigned')}</div>
            </div>
            <span style="font-size: 12.5px; font-family: monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 4px;">LRN: ${escapeHtml(student.lrn || '')}</span>
          </div>
        `).join('');

        dropdown.style.display = 'block';

        dropdown.querySelectorAll('.dtr-autocomplete-item').forEach(item => {
          item.addEventListener('mouseenter', () => item.style.background = '#f8fafc');
          item.addEventListener('mouseleave', () => item.style.background = '#ffffff');
          item.addEventListener('click', () => {
            const selected = matches[parseInt(item.dataset.idx, 10)];
            if (selected) {
              isSelected = true;
              nameInput.value = selected.fullName;
              if (idInput) idInput.value = selected.lrn || '';
              if (companyInput && selected.hostCompany && selected.hostCompany !== 'Unassigned') {
                companyInput.value = selected.hostCompany;
              }
              dropdown.style.display = 'none';
            }
          });
        });
      } catch (err) {
        if (spinner) spinner.style.display = 'none';
      }
    };

    if (nameInput) {
      nameInput.addEventListener('input', () => {
        isSelected = false;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => performSearch(nameInput.value.trim()), 200);
      });
      nameInput.addEventListener('focus', () => {
        if (nameInput.value.trim().length >= 1 && !isSelected) {
          performSearch(nameInput.value.trim());
        }
      });
      document.addEventListener('click', (e) => {
        if (!nameInput.contains(e.target) && !dropdown?.contains(e.target)) {
          if (dropdown) dropdown.style.display = 'none';
        }
      });
    }

    // Auto-calculate shift hours
    const timeInEl = document.getElementById('dtrTimeIn');
    const timeOutEl = document.getElementById('dtrTimeOut');
    const hoursEl = document.getElementById('dtrHours');
    let hoursEdited = false;

    if (hoursEl) {
      hoursEl.addEventListener('input', () => {
        hoursEdited = hoursEl.value.trim() !== '';
      });
    }

    const calcHours = () => {
      if (timeInEl?.value && timeOutEl?.value) {
        const [inH, inM] = timeInEl.value.split(':').map(Number);
        const [outH, outM] = timeOutEl.value.split(':').map(Number);
        const diff = (outH * 60 + outM) - (inH * 60 + inM);
        if (diff > 0 && hoursEl && !hoursEdited) {
          hoursEl.value = Math.round(diff / 60);
        }
      }
    };

    timeInEl?.addEventListener('change', calcHours);
    timeOutEl?.addEventListener('change', calcHours);

    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());

      if (!values.studentName?.toString().trim()) {
        showToast('Student name is required.', 'warning');
        return;
      }
      if (!values.tasksCompleted?.toString().trim()) {
        showToast('Tasks completed is required.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      setTimeout(async () => {
        const currentUser = getUser();
        try {
          await createDtrRecord({
            studentName: values.studentName,
            studentId: values.studentId,
            shiftDate: values.shiftDate,
            hostCompany: values.hostCompany,
            timeIn: values.timeIn,
            timeOut: values.timeOut,
            hours: values.hours,
            tasksCompleted: values.tasksCompleted,
            skillsLearned: values.skillsLearned || '',
            reflection: values.reflection || '',
            status: 'approved',
            teacherVerified: true
          }, currentUser);
        } catch (e) {
          console.warn('DTR storage sync:', e);
        }

        updateAdminSection(currentUser, 'DTR & Accomplishment Reports', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const nextRow = [
            values.studentName,
            values.studentId,
            values.shiftDate,
            values.hostCompany,
            `${values.timeIn} - ${values.timeOut}`,
            `${values.hours}h`,
            values.tasksCompleted,
            values.skillsLearned || '—',
            values.reflection || '—',
            '—',
            '—',
            'Approved',
            'View'
          ];
          sectionData.table.rows = [nextRow, ...rows];
        });

        logAction('Added DTR entry', currentUser, 'attendance', null, `Student: ${values.studentName}`).catch(() => {});
        closeModal();
        showToast('DTR entry created successfully.', 'success');
        refreshAdminWorkspace();
      }, 600);
    });
  });
};

/**
 * =========================================================================
 * 2. ADD / EDIT PERFORMANCE EVALUATION MODAL (DepEd 60/40)
 * =========================================================================
 */
export const openEvaluationForm = (mode = 'create', initialValues = {}) => {
  const studentName = initialValues.studentName || '';
  const studentId = initialValues.studentId || '';
  const strand = initialValues.strand || 'TVL-ICT';
  const hostCompany = initialValues.hostCompany || '';
  const hoursRendered = (initialValues.hoursRendered !== undefined && initialValues.hoursRendered !== null && String(initialValues.hoursRendered).trim() !== '') ? String(initialValues.hoursRendered) : '';
  const supervisorRating = initialValues.supervisorRating || '9.0';
  const teacherRating = initialValues.teacherRating || '9.0';

  const content = `
    <div class="user-modal-wrapper modal-lg">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(217, 119, 6, 0.12); color: #d97706;">
          <i class="fa-solid fa-award"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit Performance Evaluation' : 'Add Student Performance Evaluation'}</h4>
          <p>${mode === 'edit' ? 'Update official immersion ratings and DepEd 60/40 weighted grade.' : 'Encode DepEd 60/40 Work Immersion evaluation scores and calculate final grade.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminEvaluationForm" class="user-modal-form" novalidate>
        <!-- Section 1: Trainee Dossier -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-user-graduate"></i> Intern Trainee &amp; Host Placement
          </div>
          <div class="user-form-grid">
            <div class="user-field-group" style="position: relative;">
              <label for="evalStudentName">Student Full Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap" style="position: relative;">
                <input type="text" id="evalStudentName" name="studentName" class="user-input-field" value="${escapeHtml(studentName)}" placeholder="Search student name from rosters..." autocomplete="off" required />
                <span id="evalNameSearchSpinner" style="display:none; position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #64748b; font-size: 14.5px;">
                  <i class="fa-solid fa-spinner fa-spin"></i>
                </span>
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <div id="evalStudentDropdown" style="display:none; position: absolute; top: calc(100% + 2px); left: 0; right: 0; max-height: 200px; overflow-y: auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15); z-index: 10000; padding: 4px 0;"></div>
              <span class="user-field-hint">Auto-searches across all teacher rosters &amp; placements</span>
            </div>

            <div class="user-field-group">
              <label for="evalStudentId">Student ID / LRN <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="evalStudentId" name="studentId" class="user-input-field" value="${escapeHtml(studentId)}" placeholder="e.g. 123456789012" required />
                <i class="fa-solid fa-id-card input-icon"></i>
              </div>
              <span class="user-field-hint">12-digit Learner Reference Number</span>
            </div>

            <div class="user-field-group">
              <label for="evalStrand">Senior High Strand <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="evalStrand" name="strand" class="user-input-field" required>
                  <option value="TVL-ICT" ${strand === 'TVL-ICT' ? 'selected' : ''}>TVL-ICT (Information &amp; Communications Tech)</option>
                  <option value="STEM" ${strand === 'STEM' ? 'selected' : ''}>STEM (Science, Tech, Eng &amp; Math)</option>
                  <option value="ABM" ${strand === 'ABM' ? 'selected' : ''}>ABM (Accountancy, Business &amp; Management)</option>
                  <option value="HUMSS" ${strand === 'HUMSS' ? 'selected' : ''}>HUMSS (Humanities &amp; Social Sciences)</option>
                  <option value="GAS" ${strand === 'GAS' ? 'selected' : ''}>GAS (General Academic Strand)</option>
                  <option value="TVL-HE" ${strand === 'TVL-HE' ? 'selected' : ''}>TVL-HE (Home Economics)</option>
                </select>
                <i class="fa-solid fa-graduation-cap input-icon"></i>
              </div>
            </div>

            <div class="user-field-group">
              <label for="evalHostCompany">Host Partner Company <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="evalHostCompany" name="hostCompany" class="user-input-field" value="${escapeHtml(hostCompany)}" placeholder="e.g. Partner Company Name" required />
                <i class="fa-solid fa-building input-icon"></i>
              </div>
            </div>

            <div class="user-field-group full-width">
              <label for="evalHoursRendered">Hours Rendered <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="number" id="evalHoursRendered" name="hoursRendered" class="user-input-field" value="${escapeHtml(hoursRendered)}" min="0" max="320" placeholder="80" required />
                <i class="fa-solid fa-business-time input-icon"></i>
              </div>
              <span class="user-field-hint">Total verified immersion hours rendered</span>
            </div>
          </div>
        </div>

        <!-- Section 2: DepEd 60/40 Weights & Live Calculator -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-star-half-stroke"></i> Immersion Evaluation &amp; Grading Weights
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <div class="label-with-action">
                <label for="evalSupervisorRating" style="margin:0;">Supervisor Rating (1-10) <span class="required-star">*</span></label>
                <span class="modal-preset-chip" style="font-size: 12.5px; padding: 2px 8px; background: rgba(217, 119, 6, 0.1); color: #d97706; border-color: rgba(217, 119, 6, 0.2);">60% Weight</span>
              </div>
              <div class="user-input-icon-wrap">
                <input type="number" id="evalSupervisorRating" name="supervisorRating" class="user-input-field" value="${escapeHtml(supervisorRating)}" min="0" max="10" step="0.01" placeholder="e.g. 9.5" required />
                <i class="fa-solid fa-building-user input-icon"></i>
              </div>
              <span class="user-field-hint">Official workplace supervisor evaluation score</span>
            </div>

            <div class="user-field-group">
              <div class="label-with-action">
                <label for="evalTeacherRating" style="margin:0;">Teacher Rating (1-10) <span class="required-star">*</span></label>
                <span class="modal-preset-chip" style="font-size: 12.5px; padding: 2px 8px; background: rgba(37, 99, 235, 0.1); color: #2563eb; border-color: rgba(37, 99, 235, 0.2);">40% Weight</span>
              </div>
              <div class="user-input-icon-wrap">
                <input type="number" id="evalTeacherRating" name="teacherRating" class="user-input-field" value="${escapeHtml(teacherRating)}" min="0" max="10" step="0.01" placeholder="e.g. 9.0" required />
                <i class="fa-solid fa-chalkboard-user input-icon"></i>
              </div>
              <span class="user-field-hint">Work immersion coordinator portfolio &amp; academic rating</span>
            </div>
          </div>

          <!-- Real-time Live Weighted Grade Preview Card -->
          <div id="evalGradeLiveCard" style="margin-top: 14px; background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 12px; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <div style="width: 40px; height: 40px; border-radius: 10px; background: #e0f2fe; color: #0284c7; display: grid; place-items: center; font-size: 18px;">
                <i class="fa-solid fa-calculator"></i>
              </div>
              <div>
                <div style="font-size: 13.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Calculated Final Grade</div>
                <div style="font-size: 13.5px; color: #334155; margin-top: 2px;">(Supervisor &times; 60%) + (Teacher &times; 40%)</div>
              </div>
            </div>
            <div style="text-align: right;">
              <span id="evalCalculatedGradeBadge" style="font-size: 24px; font-weight: 800; color: #0f172a; font-variant-numeric: tabular-nums;">9.00</span>
              <span style="font-size: 14.5px; color: #64748b; margin-left: 2px;">/ 10.0</span>
              <div id="evalGradePill" style="font-size: 13.5px; font-weight: 700; color: #059669; margin-top: 2px;">Outstanding (Passed)</div>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-check'}"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Create Evaluation'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit Evaluation' : 'Add Evaluation', content, () => {
    const form = document.getElementById('adminEvaluationForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    // Live Grade Calculator
    const supInput = document.getElementById('evalSupervisorRating');
    const tchInput = document.getElementById('evalTeacherRating');
    const gradeBadge = document.getElementById('evalCalculatedGradeBadge');
    const gradePill = document.getElementById('evalGradePill');

    const updateGrade = () => {
      const sVal = parseFloat(supInput?.value) || 0;
      const tVal = parseFloat(tchInput?.value) || 0;
      const finalGrade = (sVal * 0.6) + (tVal * 0.4);
      if (gradeBadge) gradeBadge.textContent = finalGrade.toFixed(2);
      if (gradePill) {
        if (finalGrade >= 9.0) {
          gradePill.textContent = 'Outstanding (Passed)';
          gradePill.style.color = '#059669';
        } else if (finalGrade >= 8.5) {
          gradePill.textContent = 'Very Satisfactory (Passed)';
          gradePill.style.color = '#2563eb';
        } else if (finalGrade >= 7.5) {
          gradePill.textContent = 'Satisfactory (Passed)';
          gradePill.style.color = '#d97706';
        } else {
          gradePill.textContent = 'Needs Improvement';
          gradePill.style.color = '#ef4444';
        }
      }
    };

    supInput?.addEventListener('input', updateGrade);
    tchInput?.addEventListener('input', updateGrade);
    updateGrade();

    // Setup Student Autocomplete
    const nameInput = document.getElementById('evalStudentName');
    const dropdown = document.getElementById('evalStudentDropdown');
    const spinner = document.getElementById('evalNameSearchSpinner');
    const idInput = document.getElementById('evalStudentId');
    const strandSelect = document.getElementById('evalStrand');
    const companyInput = document.getElementById('evalHostCompany');
    const hoursInput = document.getElementById('evalHoursRendered');

    if (hoursInput && !hoursInput.value && (initialValues.studentId || initialValues.studentName)) {
      const lookupQ = String(initialValues.studentId || initialValues.studentName || '').trim();
      if (lookupQ) {
        apiRequest(`api/roster-search.php?scope=all&role=admin&q=${encodeURIComponent(lookupQ)}`)
          .then((res) => {
            const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
            const hit = list.find(s =>
              (initialValues.studentId && String(s.lrn || '').trim() === String(initialValues.studentId).trim()) ||
              (initialValues.studentName && String(s.fullName || '').trim().toLowerCase() === String(initialValues.studentName).trim().toLowerCase())
            );
            if (hit && hoursInput && !hoursInput.value && hit.hoursRendered !== undefined) {
              hoursInput.value = String(hit.hoursRendered);
            }
          })
          .catch(() => {});
      }
    }

    let debounceTimer = null;
    let isSelected = false;

    const performSearch = async (query) => {
      if (!query || query.length < 1) {
        if (dropdown) dropdown.style.display = 'none';
        return;
      }
      if (spinner) spinner.style.display = 'block';

      try {
        const res = await apiRequest(`api/roster-search.php?scope=all&role=admin&q=${encodeURIComponent(query)}`);
        const matches = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        if (spinner) spinner.style.display = 'none';
        if (!dropdown) return;

        if (matches.length === 0) {
          dropdown.innerHTML = `<div style="padding: 10px 12px; color: #94a3b8; font-size: 13.5px; text-align: center;"><i class="fa-solid fa-user-slash mr-1"></i> No matching student found</div>`;
          dropdown.style.display = 'block';
          return;
        }

        dropdown.innerHTML = matches.map((student, idx) => `
          <div class="eval-autocomplete-item" data-idx="${idx}" style="padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; border-bottom: 1px solid #f1f5f9;">
            <div>
              <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${escapeHtml(student.fullName)}</div>
              <div style="font-size: 13px; color: #64748b;">${escapeHtml(student.strand || 'TVL-ICT')} &bull; ${escapeHtml(student.hostCompany || 'Unassigned')}</div>
            </div>
            <span style="font-size: 12.5px; font-family: monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 4px;">LRN: ${escapeHtml(student.lrn || '')}</span>
          </div>
        `).join('');

        dropdown.style.display = 'block';

        dropdown.querySelectorAll('.eval-autocomplete-item').forEach(item => {
          item.addEventListener('mouseenter', () => item.style.background = '#f8fafc');
          item.addEventListener('mouseleave', () => item.style.background = '#ffffff');
          item.addEventListener('click', () => {
            const selected = matches[parseInt(item.dataset.idx, 10)];
            if (selected) {
              isSelected = true;
              nameInput.value = selected.fullName;
              if (idInput) idInput.value = selected.lrn || '';
              if (strandSelect && selected.strand) strandSelect.value = selected.strand;
              if (companyInput && selected.hostCompany && selected.hostCompany !== 'Unassigned') {
                companyInput.value = selected.hostCompany;
              }
              if (hoursInput && selected.hoursRendered !== undefined && selected.hoursRendered !== null) {
                hoursInput.value = String(selected.hoursRendered);
              }
              dropdown.style.display = 'none';
            }
          });
        });
      } catch (err) {
        if (spinner) spinner.style.display = 'none';
      }
    };

    if (nameInput) {
      nameInput.addEventListener('input', () => {
        isSelected = false;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => performSearch(nameInput.value.trim()), 200);
      });
      nameInput.addEventListener('focus', () => {
        if (nameInput.value.trim().length >= 1 && !isSelected) {
          performSearch(nameInput.value.trim());
        }
      });
      document.addEventListener('click', (e) => {
        if (!nameInput.contains(e.target) && !dropdown?.contains(e.target)) {
          if (dropdown) dropdown.style.display = 'none';
        }
      });
    }

    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());

      if (!values.studentName?.toString().trim()) {
        showToast('Student name is required.', 'warning');
        return;
      }
      if (!values.hostCompany?.toString().trim()) {
        showToast('Host company is required.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      setTimeout(async () => {
        const currentUser = getUser();
        const sVal = parseFloat(values.supervisorRating) || 0;
        const tVal = parseFloat(values.teacherRating) || 0;
        const finalGrade = ((sVal * 0.6) + (tVal * 0.4)).toFixed(2);

        try {
          const evalData = {
            studentName: values.studentName,
            studentId: values.studentId,
            strand: values.strand || 'TVL-ICT',
            hostCompany: values.hostCompany,
            hoursRendered: Number(values.hoursRendered) || 0,
            supervisorRating: sVal,
            teacherRating: tVal,
            finalGrade: parseFloat(finalGrade),
            status: 'evaluated'
          };

          if (mode === 'edit' && initialValues.id) {
            await updateEvaluation(initialValues.id, evalData, currentUser);
          } else {
            await createEvaluation(evalData, currentUser);
          }
        } catch (e) {
          console.warn('Evaluation storage sync:', e);
        }

        updateAdminSection(currentUser, 'Reports & Analytics', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const nextRow = [
            values.studentName,
            values.studentId,
            values.strand || 'TVL-ICT',
            values.hostCompany,
            `${values.hoursRendered || 0}h`,
            `${sVal.toFixed(1)} / 10`,
            `${tVal.toFixed(1)} / 10`,
            `${finalGrade} / 10`,
            'Passed',
            'View'
          ];
          sectionData.table.rows = [nextRow, ...rows];
        });

        logAction(mode === 'edit' ? 'Edited student evaluation' : 'Added student evaluation', currentUser, 'evaluation', null, `Student: ${values.studentName} - Grade: ${finalGrade}`).catch(() => {});
        closeModal();
        showToast('Evaluation record saved successfully.', 'success');
        refreshAdminWorkspace();
      }, 600);
    });
  });
};
