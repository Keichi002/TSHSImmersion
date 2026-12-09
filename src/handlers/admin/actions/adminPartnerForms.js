import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus, normalizeMoaStatusCode, computeAutoMoaStatus, isPartnerMoaExpired, invalidatePartnersCache } from '../../../storage/partnerStorage.js?v=20261208_v14';
import { getAllUsers } from '../../../storage/userStorage.js?v=20261209_v33';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord } from '../../../storage/academicStorage.js?v=20261208_v4';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer } from '../../../storage/transferStorage.js';
import { logAction } from '../../../storage/auditStorage.js';
import { escapeHtml, updateAdminSection, refreshAdminWorkspace } from '../adminTables.js?v=20261209_v33';
import { showToast, openInteractiveModal, clearFormErrors, showFormErrors } from '../adminModals.js?v=20261209_v32';

function getUser() { return window.currentUser || null; }

/**
 * =========================================================================
 * 1. ADD / EDIT PARTNER INDUSTRY MODAL
 * =========================================================================
 */
export const openIndustryForm = (mode = 'create', initialValues = {}) => {
  const companyName = initialValues.companyName || '';
  const industrySector = initialValues.industrySector || '';
  const slots = initialValues.slots || '6';
  const address = initialValues.address || '';
  const contactPerson = initialValues.contactPerson || '';
  const position = initialValues.position || '';
  const email = initialValues.email || '';
  const phone = initialValues.phone || '';
  const nowObj = new Date();
  const defaultToday = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}-${String(nowObj.getDate()).padStart(2, '0')}`;
  const nextYearObj = new Date(nowObj.getTime() + 365 * 24 * 60 * 60 * 1000);
  const defaultNextYear = `${nextYearObj.getFullYear()}-${String(nextYearObj.getMonth() + 1).padStart(2, '0')}-${String(nextYearObj.getDate()).padStart(2, '0')}`;
  const dateSigned = initialValues.dateSigned ? String(initialValues.dateSigned).slice(0, 10) : (mode === 'create' ? defaultToday : '');
  const expirationDate = initialValues.expirationDate ? String(initialValues.expirationDate).slice(0, 10) : (mode === 'create' ? defaultNextYear : '');
  const initialIsExpired = isPartnerMoaExpired(expirationDate);
  const editingId = initialValues._storageId || initialValues.id || null;
  const editingOrigName = String(companyName || '').trim().toLowerCase();

  const content = `
    <div class="user-modal-wrapper modal-lg">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(13, 148, 136, 0.12); color: #0d9488;">
          <i class="fa-solid fa-building-circle-check"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit Partner Industry' : 'Add Partner Host Industry'}</h4>
          <p>${mode === 'edit' ? 'Update company profile, slot allocation, and contact information.' : 'Register an accredited immersion partner and configure deployment slot capacity.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminPartnerIndustryForm" class="user-modal-form" novalidate>
        <!-- Section 1: Company Profile & Sector -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building"></i> Company Overview &amp; Industry Sector
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="partnerCompanyName">Company / Host Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="partnerCompanyName" name="companyName" class="user-input-field" value="${escapeHtml(companyName)}" placeholder="e.g. Partner Company Name, Inc." required />
                <i class="fa-solid fa-building input-icon"></i>
              </div>
              <span class="user-field-hint">Official registered name of the partner industry or organization</span>
            </div>

            <div class="user-field-group">
              <label for="partnerIndustrySector">Industry Sector <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="partnerIndustrySector" name="industrySector" class="user-input-field" value="${escapeHtml(industrySector)}" placeholder="e.g. Information Technology" required />
                <i class="fa-solid fa-briefcase input-icon"></i>
              </div>
              <span class="user-field-hint">Field of specialization</span>
            </div>

            <div class="user-field-group">
              <label for="partnerSlots">Deployment Slot Capacity <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="number" id="partnerSlots" name="slots" class="user-input-field" value="${escapeHtml(slots)}" min="1" max="100" placeholder="6" required />
                <i class="fa-solid fa-users-gear input-icon"></i>
              </div>
              <span class="user-field-hint">Number of student intern slots available</span>
            </div>
          </div>
        </div>

        <!-- Section 2: Worksite Location -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-location-dot"></i> Worksite Location &amp; Facility
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="partnerAddress">Worksite Address <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="partnerAddress" name="address" class="user-input-field" value="${escapeHtml(address)}" placeholder="e.g. Zone 2, Poblacion, Tagoloan, Misamis Oriental" required />
                <i class="fa-solid fa-map-pin input-icon"></i>
              </div>
              <span class="user-field-hint">Physical premises where students will report for immersion</span>
            </div>
          </div>
        </div>

        <!-- Section 3: Partner Contact Liaison -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-user-tie"></i> Industry Contact Person &amp; Liaison
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="partnerContactPerson">Contact Person <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="partnerContactPerson" name="contactPerson" data-type="name" pattern="[A-Za-zÀ-ÿ\\s\\.\\-\\']*" title="Letters only (no numbers allowed)" class="user-input-field" value="${escapeHtml(contactPerson)}" placeholder="Full name of liaison" required />
                <i class="fa-solid fa-user-tie input-icon"></i>
              </div>
              <span class="user-field-hint">HR Head, Supervisor, or Immersion Focal</span>
            </div>

            <div class="user-field-group">
              <label for="partnerEmail">Email Address <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="email" id="partnerEmail" name="email" class="user-input-field" value="${escapeHtml(email)}" placeholder="company@domain.com" required />
                <i class="fa-solid fa-envelope input-icon"></i>
              </div>
              <span class="user-field-hint">For official communications &amp; notices</span>
            </div>

            <div class="user-field-group">
              <label for="partnerPhone">Contact Number</label>
              <div class="user-input-icon-wrap">
                <input type="tel" id="partnerPhone" name="phone" data-type="phone" inputmode="numeric" maxlength="11" pattern="[0-9]{11}" title="Phone numbers only (11 digits)" class="user-input-field" value="${escapeHtml(phone)}" placeholder="e.g. 09171234567" />
                <i class="fa-solid fa-phone input-icon"></i>
              </div>
              <span class="user-field-hint">11-digit mobile or landline</span>
            </div>

            <div class="user-field-group">
              <label for="partnerDateSigned">MOA Signing Date</label>
              <div class="user-input-icon-wrap">
                <input type="date" id="partnerDateSigned" name="dateSigned" class="user-input-field" value="${escapeHtml(dateSigned)}" />
                <i class="fa-solid fa-calendar-check input-icon"></i>
              </div>
              <span class="user-field-hint">Date the MOA agreement was signed</span>
            </div>

            <div class="user-field-group">
              <label for="partnerExpirationDate">MOA Expiration Date</label>
              <div class="user-input-icon-wrap">
                <input type="date" id="partnerExpirationDate" name="expirationDate" class="user-input-field" value="${escapeHtml(expirationDate)}" />
                <i class="fa-solid fa-calendar-xmark input-icon"></i>
              </div>
              <span class="user-field-hint">Status automatically turns Expired after this date</span>
            </div>

            <div class="user-field-group full-width">
              <label for="partnerMoaFile">MOA Contract Document (Optional &bull; PDF, DOCX, XLSX, or Image)</label>
              <input type="file" id="partnerMoaFile" name="moaFile" class="user-input-field" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp" style="padding:7px 12px; height:auto;" />
              <span class="user-field-hint">Upload the signed MOA document (PDF, Word, Excel, or scanned image) to view anytime in MOA Overview.${initialValues.moaFileName ? ` Current file: <strong>${escapeHtml(initialValues.moaFileName)}</strong>` : ''}</span>
            </div>

            <div class="user-field-group full-width">
              <div id="partnerAutoMoaPreview" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 14px; border-radius:8px; border:1px solid ${initialIsExpired ? '#fecaca' : '#bbf7d0'}; background:${initialIsExpired ? '#fef2f2' : '#f0fdf4'}; color:${initialIsExpired ? '#991b1b' : '#166534'}; font-size:13.5px;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <i class="fa-solid ${initialIsExpired ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i>
                  <span><strong>Automatic MOA Status:</strong> ${initialIsExpired ? 'Expired (Expiration date has passed)' : 'Active (Valid MOA — Deployments Permitted)'}</span>
                </div>
                <span style="font-size:12px; opacity:0.8;">Auto-computed from expiration date</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-plus'}"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Create Partner Industry'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit Partner Industry' : 'Add Partner Industry', content, () => {
    const form = document.getElementById('adminPartnerIndustryForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    // Clear input error styling as user types
    form?.querySelectorAll('input, select').forEach((input) => {
      input.addEventListener('input', () => {
        input.classList.remove('admin-input-error');
        const err = input.closest('.user-field-group')?.querySelector('.admin-field-error');
        if (err) err.remove();
      });
    });

    const expDateInput = document.getElementById('partnerExpirationDate');
    const previewBox = document.getElementById('partnerAutoMoaPreview');
    const syncAutoMoaPreview = () => {
      if (!previewBox) return;
      const expired = isPartnerMoaExpired(expDateInput?.value || '');
      previewBox.style.borderColor = expired ? '#fecaca' : '#bbf7d0';
      previewBox.style.background = expired ? '#fef2f2' : '#f0fdf4';
      previewBox.style.color = expired ? '#991b1b' : '#166534';
      previewBox.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px;">
          <i class="fa-solid ${expired ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i>
          <span><strong>Automatic MOA Status:</strong> ${expired ? 'Expired (Expiration date has passed)' : 'Active (Valid MOA — Deployments Permitted)'}</span>
        </div>
        <span style="font-size:12px; opacity:0.8;">Auto-computed from expiration date</span>
      `;
    };
    if (expDateInput) {
      expDateInput.addEventListener('input', syncAutoMoaPreview);
      expDateInput.addEventListener('change', syncAutoMoaPreview);
    }

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearFormErrors(form);
      const values = Object.fromEntries(new FormData(form).entries());

      const rawCompanyName = String(values.companyName || '').trim();
      const sector = String(values.industrySector || '').trim();
      const slots = String(values.slots || '').trim();
      const address = String(values.address || '').trim();
      const contactPerson = String(values.contactPerson || '').trim();
      const email = String(values.email || '').trim().toLowerCase();
      const phone = String(values.phone || '').trim();

      const errors = [];
      if (!rawCompanyName) {
        errors.push({ field: 'companyName', message: 'Company / Host name is required.' });
      }
      if (!sector) {
        errors.push({ field: 'industrySector', message: 'Industry sector is required.' });
      }
      if (!slots || isNaN(Number(slots)) || Number(slots) < 1) {
        errors.push({ field: 'slots', message: 'Deployment slot capacity must be at least 1.' });
      }
      if (!address) {
        errors.push({ field: 'address', message: 'Worksite address is required.' });
      }
      if (!contactPerson) {
        errors.push({ field: 'contactPerson', message: 'Contact person is required.' });
      } else if (/\d/.test(contactPerson)) {
        errors.push({ field: 'contactPerson', message: 'Contact person name cannot contain numbers. Letters only.' });
      }
      if (!email) {
        errors.push({ field: 'email', message: 'Email address is required.' });
      }

      // Check duplicate company name against latest database state (case-insensitive & trimmed)
      let allPartners = [];
      try {
        allPartners = await getAllPartners();
      } catch (e) {
        allPartners = [];
      }

      if (rawCompanyName) {
        const normName = rawCompanyName.toLowerCase().replace(/\s+/g, ' ');
        const dupPartner = (allPartners || []).find((p) => {
          const pName = String(p.companyName || p.company_name || '').trim().toLowerCase().replace(/\s+/g, ' ');
          if (!pName) return false;

          // Exclude self when editing:
          if (mode === 'edit') {
            const pId = p.id;
            if (editingId && String(pId) === String(editingId)) return false;
            if (editingOrigName && pName === editingOrigName.replace(/\s+/g, ' ')) return false;
          }

          return pName === normName;
        });

        if (dupPartner) {
          const dupDisplay = dupPartner.companyName || dupPartner.company_name || rawCompanyName;
          errors.push({
            field: 'companyName',
            message: `The partner company "${dupDisplay}" already exists.`
          });
        }
      }

      if (errors.length > 0) {
        showFormErrors(form, errors);
        const firstErr = errors[0];
        showToast(firstErr.message, 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      try {
        const currentUser = getUser();
        const rawDateSigned = String(values.dateSigned || '').trim() || null;
        const rawExpirationDate = String(values.expirationDate || '').trim() || null;
        const autoMoaStatus = computeAutoMoaStatus(rawExpirationDate);
        const partnerData = {
          companyName: rawCompanyName,
          industrySector: sector,
          slotsAvailable: Number(slots) || 6,
          address: address,
          contactPerson: contactPerson,
          contactPosition: values.position || '',
          email: email,
          contactNumber: phone,
          dateSigned: rawDateSigned,
          expirationDate: rawExpirationDate,
          moaStatus: autoMoaStatus,
          isActive: true
        };

        let savedPartner = null;
        if (mode === 'edit' && editingId) {
          savedPartner = await updatePartner(editingId, partnerData, currentUser);
        } else {
          savedPartner = await createPartner(partnerData, currentUser);
        }

        const moaFileInput = document.getElementById('partnerMoaFile');
        const resolvedPartnerId = savedPartner?.id || editingId;
        if (moaFileInput && moaFileInput.files && moaFileInput.files[0] && resolvedPartnerId) {
          const moaFd = new FormData();
          moaFd.append('partner_id', String(resolvedPartnerId));
          moaFd.append('company_name', rawCompanyName);
          moaFd.append('moa_file', moaFileInput.files[0]);
          if (currentUser?.username) moaFd.append('actorUsername', currentUser.username);
          if (currentUser?.role) moaFd.append('actorRole', currentUser.role);
          if (currentUser?.id) moaFd.append('actorId', String(currentUser.id));
          const upRes = await fetch(getApiEndpoint('api/moa.php?action=upload_partner_moa'), {
            method: 'POST',
            credentials: 'include',
            body: moaFd
          });
          const upJson = await upRes.json().catch(() => null);
          if (!upRes.ok || !upJson || !upJson.success) {
            throw new Error(upJson?.error || 'Partner saved, but MOA document upload failed.');
          }
          if (upJson.data?.partner) {
            savedPartner = upJson.data.partner;
          }
          invalidatePartnersCache();
        }

        updateAdminSection(currentUser, 'Partner Industries & MOA', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const nextRow = [
            rawCompanyName,
            sector || '—',
            slots || '6',
            address || '—',
            contactPerson || '—',
            email || '—',
            phone || '—',
            formatMoaStatus(partnerData.moaStatus),
            'Edit'
          ];
          nextRow._id = savedPartner?.id || editingId || null;
          nextRow._partner = savedPartner || partnerData;
          if (mode === 'edit') {
            sectionData.table.rows = rows.map((row) => (String(row[0]).trim().toLowerCase() === editingOrigName ? nextRow : row));
          } else {
            sectionData.table.rows = [nextRow, ...rows];
          }
        });

        logAction(mode === 'edit' ? 'Edited partner industry' : 'Added partner industry', currentUser, 'partner', null, `Company: ${rawCompanyName}`).catch(() => {});
        closeModal();
        showToast(mode === 'edit' ? 'Partner industry updated successfully.' : 'Partner industry registered successfully.', 'success');
        refreshAdminWorkspace();
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-plus'}"></i> ${mode === 'edit' ? 'Save Changes' : 'Create Partner Industry'}`;
        }
        const fieldName = err.field || 'companyName';
        showFormErrors(form, [{ field: fieldName, message: err.message || 'Failed to save partner industry.' }]);
        showToast(err.message || 'Failed to save partner industry.', 'error');
      }
    });
  });
};

/**
 * =========================================================================
 * 2. ADD / EDIT ACADEMIC RECORD MODAL
 * =========================================================================
 */
export const openAcademicForm = (mode = 'create', initialValues = {}) => {
  const strandCode = initialValues.strandCode || 'TVL-ICT';
  const strandName = initialValues.strandName || '';
  const sectionName = initialValues.sectionName || '';
  const teacherName = mode === 'edit' ? (initialValues.teacherName || initialValues.teacher || '') : '';
  const schoolYear = initialValues.schoolYear || '2026-2027';
  const requiredHours = initialValues.requiredHours || '80';
  const status = initialValues.status || 'active';

  const content = `
    <div class="user-modal-wrapper">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(37, 99, 235, 0.12); color: #2563eb;">
          <i class="fa-solid fa-graduation-cap"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit Academic Record' : 'Add Academic Record / Section'}</h4>
          <p>${mode === 'edit' ? 'Modify track strand curriculum and section configuration.' : 'Configure strand, section roster, school year, and required immersion hours.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminAcademicRecordForm" class="user-modal-form" novalidate>
        <!-- Section 1: Track / Strand & Curriculum -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-book-bookmark"></i> Track / Strand &amp; Curriculum
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="acadStrandCode">Track / Strand Code <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="acadStrandCode" name="strandCode" class="user-input-field" value="${escapeHtml(strandCode)}" placeholder="e.g. TVL-ICT, STEM" required />
                <i class="fa-solid fa-bookmark input-icon"></i>
              </div>
              <span class="user-field-hint">e.g. TVL-ICT, STEM, ABM, HUMSS</span>
            </div>

            <div class="user-field-group">
              <label for="acadStrandName">Strand Full Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="acadStrandName" name="strandName" class="user-input-field" value="${escapeHtml(strandName)}" placeholder="e.g. Information and Communications Technology" required />
                <i class="fa-solid fa-book-open-reader input-icon"></i>
              </div>
              <span class="user-field-hint">Official DepEd curriculum title</span>
            </div>
          </div>
        </div>

        <!-- Section 2: Section & School Year -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-chalkboard-user"></i> Section &amp; School Year
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="acadSectionName">Section Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="acadSectionName" name="sectionName" class="user-input-field" value="${escapeHtml(sectionName)}" placeholder="e.g. ICT-1 or ICT A" required />
                <i class="fa-solid fa-users-rectangle input-icon"></i>
              </div>
              <span class="user-field-hint">Class section designation</span>
            </div>

            <div class="user-field-group">
              <label for="acadSchoolYear">School Year <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="acadSchoolYear" name="schoolYear" class="user-input-field" value="${escapeHtml(schoolYear)}" placeholder="2026-2027" required />
                <i class="fa-solid fa-calendar-days input-icon"></i>
              </div>
              <span class="user-field-hint">Academic term (e.g. 2026-2027)</span>
            </div>

            <div class="user-field-group">
              <label for="acadRequiredHours">Required Immersion Hours <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="number" id="acadRequiredHours" name="requiredHours" class="user-input-field" value="${escapeHtml(requiredHours)}" min="40" max="320" placeholder="80" required />
                <i class="fa-solid fa-clock input-icon"></i>
              </div>
              <span class="user-field-hint">DepEd standard: 80 hours (customizable)</span>
            </div>

            <div class="user-field-group">
              <label for="acadStatus">Status <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="acadStatus" name="status" class="user-input-field">
                  <option value="active" ${status === 'active' || status === 'Active' ? 'selected' : ''}>Active (Enrollments Open)</option>
                  <option value="inactive" ${status === 'inactive' || status === 'Inactive' ? 'selected' : ''}>Inactive (Archived)</option>
                </select>
                <i class="fa-solid fa-toggle-on input-icon"></i>
              </div>
              <span class="user-field-hint">Active sections appear in rosters</span>
            </div>
          </div>

          <!-- Section 3: Teacher Adviser (Optional, Never Auto-Assigned) -->
          <div class="user-form-section" style="margin-top: 14px; margin-bottom: 0;">
            <div class="user-form-section-title">
              <i class="fa-solid fa-user-tie"></i> Teacher Adviser (Optional)
            </div>
            <div class="user-form-grid">
              <div class="user-field-group full-width">
                <label for="acadTeacherName">Assigned Teacher Adviser</label>
                <div class="user-input-icon-wrap">
                  <select id="acadTeacherName" name="teacherName" class="user-input-field" style="width:100%; padding:10px 14px 10px 38px; border-radius:8px; height:42px;">
                    <option value="" ${!teacherName ? 'selected' : ''}>-- Unassigned (Do not auto-assign) --</option>
                    ${teacherName ? `<option value="${escapeHtml(teacherName)}" selected>${escapeHtml(teacherName)}</option>` : ''}
                  </select>
                  <i class="fa-solid fa-chalkboard-user input-icon"></i>
                </div>
                <span class="user-field-hint">Optional: Leave as Unassigned or manually select a Teacher Adviser. Adding an academic record will never auto-assign a teacher.</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-plus'}"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Create Academic Record'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit Academic Record' : 'Add Academic Record', content, () => {
    const form = document.getElementById('adminAcademicRecordForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    const strandCodeInput = document.getElementById('acadStrandCode');
    const strandNameInput = document.getElementById('acadStrandName');
    const sectionInput = document.getElementById('acadSectionName');
    const teacherSelect = document.getElementById('acadTeacherName');

    const populateTeacherOptions = async () => {
      if (!teacherSelect) return;
      try {
        const usersList = await getAllUsers().catch(() => []);
        const currentSelected = String(teacherSelect.value || teacherName || '').trim();
        const activeTeachers = (Array.isArray(usersList) ? usersList : []).filter(u =>
          u &&
          ['teacher', 'adviser'].includes(String(u.role || '').toLowerCase()) &&
          !['deleted', 'inactive'].includes(String(u.status || 'active').toLowerCase())
        );

        const seenNames = new Set();
        const opts = ['<option value="">-- Unassigned (Do not auto-assign) --</option>'];
        let matchedCurrent = false;

        activeTeachers.forEach(u => {
          const fullName = String(u.fullName || u.name || u.full_name || '').trim();
          if (!fullName) return;
          const key = fullName.toLowerCase();
          if (seenNames.has(key)) return;
          seenNames.add(key);

          const uTrack = String(u.track || u.strand || '').trim();
          const uSec = String(u.sectionAssignment || u.section_assignment || u.section || '').trim();
          const contextTag = [uTrack, uSec ? `Sec. ${uSec}` : ''].filter(Boolean).join(' • ');
          const isSel = currentSelected && currentSelected.toLowerCase() === key;
          if (isSel) matchedCurrent = true;
          opts.push(`<option value="${escapeHtml(fullName)}" ${isSel ? 'selected' : ''}>${escapeHtml(fullName)}${contextTag ? ` (${escapeHtml(contextTag)})` : ''}</option>`);
        });

        if (currentSelected && !matchedCurrent) {
          opts.push(`<option value="${escapeHtml(currentSelected)}" selected>${escapeHtml(currentSelected)}</option>`);
        }
        teacherSelect.innerHTML = opts.join('');
      } catch (e) {}
    };
    populateTeacherOptions();

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const strandCodeVal = strandCodeInput?.value.trim();
      const strandNameVal = strandNameInput?.value.trim();
      const sectionNameVal = sectionInput?.value.trim();
      const schoolYearVal = document.getElementById('acadSchoolYear')?.value.trim() || '2026-2027';
      const requiredHoursVal = document.getElementById('acadRequiredHours')?.value.trim() || '80';
      const statusVal = document.getElementById('acadStatus')?.value || 'active';
      const teacherNameVal = (teacherSelect?.value || '').trim();

      if (!strandCodeVal || !strandNameVal || !sectionNameVal) {
        showToast('Please fill in Track/Strand Code, Strand Name, and Section Name.', 'warning');
        return;
      }

      // Strict client-side duplicate prevention
      let existingRecords = [];
      try {
        existingRecords = await getAllAcademicRecords();
        const isDuplicate = (existingRecords || []).some(r => {
          if (!r) return false;
          if (mode === 'edit' && initialValues.id && String(r.id) === String(initialValues.id)) return false;
          const sMatch = String(r.strandCode || r.strand_code || '').trim().toLowerCase() === strandCodeVal.toLowerCase();
          const secMatch = String(r.sectionName || r.section_name || '').trim().toLowerCase() === sectionNameVal.toLowerCase();
          const syMatch = String(r.schoolYear || r.school_year || '').trim().toLowerCase() === schoolYearVal.toLowerCase();
          return sMatch && secMatch && syMatch;
        });

        if (isDuplicate) {
          showToast(`Section "${sectionNameVal}" already exists under ${strandCodeVal} for school year ${schoolYearVal}.`, 'error');
          return;
        }
      } catch (e) {}

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      setTimeout(async () => {
        const currentUser = getUser();

        let savedRecord = null;
        try {
          const acadData = {
            strandCode: strandCodeVal,
            strandName: strandNameVal,
            sectionName: sectionNameVal,
            teacherName: teacherNameVal,
            schoolYear: schoolYearVal,
            requiredHours: parseInt(requiredHoursVal, 10) || 80,
            status: statusVal
          };

          if (mode === 'edit' && initialValues.id) {
            savedRecord = await updateAcademicRecord(initialValues.id, acadData, currentUser);
          } else {
            savedRecord = await createAcademicRecord(acadData, currentUser);
          }
        } catch (e) {
          console.warn('Academic storage sync error:', e);
          showToast(e.message || 'Failed to save academic record.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `<i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-plus'}"></i> ${mode === 'edit' ? 'Save Changes' : 'Create Academic Record'}`;
          }
          return;
        }

        const effectiveId = savedRecord?.id || initialValues.id || Date.now();
        const resolvedTeacherName = String(savedRecord?.teacherName ?? teacherNameVal ?? '').trim();

        updateAdminSection(currentUser, 'Academic Setup', (sectionData) => {
          let rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const nextRow = [
            strandCodeVal,
            strandNameVal,
            sectionNameVal,
            schoolYearVal,
            `${requiredHoursVal} hrs`,
            statusVal === 'active' ? 'Active' : 'Inactive',
            'Edit'
          ];
          nextRow._academic = {
            id: effectiveId,
            strandCode: strandCodeVal,
            strandName: strandNameVal,
            sectionName: sectionNameVal,
            teacherName: resolvedTeacherName,
            schoolYear: schoolYearVal,
            requiredHours: parseInt(requiredHoursVal, 10) || 80,
            status: statusVal
          };
          nextRow._id = effectiveId;

          // Remove any existing duplicate entries for this strand + section + school year
          rows = rows.filter(r => {
            const rCode = String(r._academic?.strandCode || r[0] || '').trim().toLowerCase();
            const rSec = String(r._academic?.sectionName || r[2] || '').trim().toLowerCase();
            const rSy = String(r._academic?.schoolYear || r[3] || '').trim().toLowerCase();
            const isMatch = (rCode === strandCodeVal.toLowerCase()) && (rSec === sectionNameVal.toLowerCase()) && (rSy === schoolYearVal.toLowerCase());
            return !isMatch;
          });

          sectionData.table.rows = [nextRow, ...rows];
        });

        logAction(mode === 'edit' ? 'Edited academic record' : 'Added academic record', currentUser, 'academic', effectiveId, `Strand: ${strandCodeVal} - ${sectionNameVal}`).catch(() => {});
        closeModal();
        showToast(mode === 'edit' ? 'Academic record updated successfully.' : 'Academic record created successfully.', 'success');
        refreshAdminWorkspace();
        if (typeof window.adminRefreshAcademicStrandFilter === 'function') {
          window.adminRefreshAcademicStrandFilter();
        }
      }, 600);
    });
  });
};

/**
 * =========================================================================
 * 3. ADD / EDIT HOST COMPANY TRANSFER REQUEST MODAL
 * =========================================================================
 */
export const openTransferForm = (mode = 'create', initialValues = {}) => {
  const studentName = initialValues.studentName || '';
  const studentId = initialValues.studentId || '';
  const strand = initialValues.strand || 'TVL-ICT';
  const currentCompany = initialValues.currentCompany || '';
  const requestedCompany = initialValues.requestedCompany || '';
  const reason = initialValues.reason || '';

  const content = `
    <div class="user-modal-wrapper modal-lg">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(124, 58, 237, 0.12); color: #7c3aed;">
          <i class="fa-solid fa-arrows-split-up-and-left"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit Transfer Request' : 'Create Host Transfer Request'}</h4>
          <p>${mode === 'edit' ? 'Update host company transfer details and request justification.' : 'Create an official host company reassignment request for a student intern.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminTransferForm" class="user-modal-form" novalidate>
        <!-- Section 1: Student Information -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-user-graduate"></i> Student Intern Identification
          </div>
          <div class="user-form-grid">
            <div class="user-field-group" style="position: relative;">
              <label for="transferStudentName">Student Full Name <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap" style="position: relative;">
                <input type="text" id="transferStudentName" name="studentName" class="user-input-field" value="${escapeHtml(studentName)}" placeholder="Search student name from rosters..." autocomplete="off" required />
                <span id="transferNameSearchSpinner" style="display:none; position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: #64748b; font-size: 14.5px;">
                  <i class="fa-solid fa-spinner fa-spin"></i>
                </span>
                <i class="fa-solid fa-user input-icon"></i>
              </div>
              <div id="transferStudentDropdown" style="display:none; position: absolute; top: calc(100% + 2px); left: 0; right: 0; max-height: 200px; overflow-y: auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15); z-index: 10000; padding: 4px 0;"></div>
              <span class="user-field-hint">Auto-searches registered students across all rosters</span>
            </div>

            <div class="user-field-group">
              <label for="transferStudentId">Student ID / LRN <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="transferStudentId" name="studentId" class="user-input-field" value="${escapeHtml(studentId)}" placeholder="e.g. 123456789012" required />
                <i class="fa-solid fa-id-card input-icon"></i>
              </div>
              <span class="user-field-hint">12-digit Learner Reference Number</span>
            </div>

            <div class="user-field-group full-width">
              <label for="transferStrand">Senior High Strand <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="transferStrand" name="strand" class="user-input-field">
                  <option value="TVL-ICT" ${strand === 'TVL-ICT' ? 'selected' : ''}>TVL - Information &amp; Communications Technology (ICT)</option>
                  <option value="STEM" ${strand === 'STEM' ? 'selected' : ''}>Science, Technology, Engineering &amp; Mathematics (STEM)</option>
                  <option value="ABM" ${strand === 'ABM' ? 'selected' : ''}>Accountancy, Business &amp; Management (ABM)</option>
                  <option value="HUMSS" ${strand === 'HUMSS' ? 'selected' : ''}>Humanities &amp; Social Sciences (HUMSS)</option>
                  <option value="GAS" ${strand === 'GAS' ? 'selected' : ''}>General Academic Strand (GAS)</option>
                  <option value="TVL-HE" ${strand === 'TVL-HE' ? 'selected' : ''}>TVL - Home Economics (HE)</option>
                </select>
                <i class="fa-solid fa-graduation-cap input-icon"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- Section 2: Reassignment Route -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-building-circle-arrow-right"></i> Host Company Reassignment Route
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="transferCurrentCompany">Current Host Company <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="transferCurrentCompany" name="currentCompany" class="user-input-field" value="${escapeHtml(currentCompany)}" placeholder="e.g. Current Host Company" required />
                <i class="fa-solid fa-building input-icon"></i>
              </div>
              <span class="user-field-hint">Existing assigned deployment partner</span>
            </div>

            <div class="user-field-group">
              <label for="transferRequestedCompany">Requested Host Company <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="transferRequestedCompany" name="requestedCompany" class="user-input-field" value="${escapeHtml(requestedCompany)}" placeholder="e.g. Tagoloan Municipal Hall" required />
                <i class="fa-solid fa-building-circle-check input-icon"></i>
              </div>
              <span class="user-field-hint">Target partner organization</span>
            </div>
          </div>
        </div>

        <!-- Section 3: Justification & Reason -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-clipboard-list"></i> Transfer Justification &amp; Reason
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="transferReason">Reason for Transfer Request <span class="required-star">*</span></label>
              <textarea id="transferReason" name="reason" class="user-input-field" rows="3" placeholder="Explain reason for host company reassignment (e.g. Proximity to residence, schedule conflict, career alignment)..." style="min-height: 85px;" required>${escapeHtml(reason)}</textarea>
              <span class="user-field-hint">Formal explanation required for DepEd accreditation records</span>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid fa-paper-plane"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Create Transfer Request'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit Transfer Request' : 'Add Transfer Request', content, () => {
    const form = document.getElementById('adminTransferForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    // Setup Student Autocomplete
    const nameInput = document.getElementById('transferStudentName');
    const dropdown = document.getElementById('transferStudentDropdown');
    const spinner = document.getElementById('transferNameSearchSpinner');
    const idInput = document.getElementById('transferStudentId');
    const currentCompanyInput = document.getElementById('transferCurrentCompany');
    const strandSelect = document.getElementById('transferStrand');

    let debounceTimer = null;
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        const query = nameInput.value.trim();
        if (query.length < 1) {
          if (dropdown) dropdown.style.display = 'none';
          return;
        }
        if (spinner) spinner.style.display = 'block';

        debounceTimer = setTimeout(async () => {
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
              <div class="transfer-autocomplete-item" data-idx="${idx}" style="padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; border-bottom: 1px solid #f1f5f9;">
                <div>
                  <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${escapeHtml(student.fullName)}</div>
                  <div style="font-size: 13px; color: #64748b;">${escapeHtml(student.strand || 'TVL-ICT')} &bull; Host: ${escapeHtml(student.hostCompany || 'Unassigned')}</div>
                </div>
                <span style="font-size: 12.5px; font-family: monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 4px;">LRN: ${escapeHtml(student.lrn || '')}</span>
              </div>
            `).join('');

            dropdown.style.display = 'block';

            dropdown.querySelectorAll('.transfer-autocomplete-item').forEach(item => {
              item.addEventListener('mouseenter', () => item.style.background = '#f8fafc');
              item.addEventListener('mouseleave', () => item.style.background = '#ffffff');
              item.addEventListener('click', () => {
                const selected = matches[parseInt(item.dataset.idx, 10)];
                if (selected) {
                  nameInput.value = selected.fullName || '';
                  if (idInput) idInput.value = selected.lrn || '';
                  if (currentCompanyInput && selected.hostCompany && selected.hostCompany !== 'Unassigned') {
                    currentCompanyInput.value = selected.hostCompany;
                  }
                  if (strandSelect && selected.strand) {
                    strandSelect.value = selected.strand;
                  }
                  dropdown.style.display = 'none';
                }
              });
            });
          } catch (err) {
            if (spinner) spinner.style.display = 'none';
          }
        }, 200);
      });

      document.addEventListener('click', (e) => {
        if (!nameInput.contains(e.target) && !dropdown?.contains(e.target)) {
          if (dropdown) dropdown.style.display = 'none';
        }
      });
    }

    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const studentNameVal = document.getElementById('transferStudentName')?.value.trim();
      const studentIdVal = document.getElementById('transferStudentId')?.value.trim();
      const strandVal = document.getElementById('transferStrand')?.value || 'TVL-ICT';
      const currentCompanyVal = document.getElementById('transferCurrentCompany')?.value.trim();
      const requestedCompanyVal = document.getElementById('transferRequestedCompany')?.value.trim();
      const reasonVal = document.getElementById('transferReason')?.value.trim();

      if (!studentNameVal || !studentIdVal || !currentCompanyVal || !requestedCompanyVal || !reasonVal) {
        showToast('Please fill in all required fields.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      try {
        const transferData = {
          studentName: studentNameVal,
          studentId: studentIdVal,
          strand: strandVal,
          currentCompany: currentCompanyVal,
          requestedCompany: requestedCompanyVal,
          reason: reasonVal,
          dateSubmitted: new Date().toISOString().split('T')[0],
          status: 'pending'
        };

        const currentUser = getUser();
        if (mode === 'edit' && initialValues.id) {
          await updateTransfer(initialValues.id, transferData, currentUser);
        } else {
          await createTransfer(transferData, currentUser);
        }

        updateAdminSection(currentUser, 'Host Company Change Requests', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const initials = studentNameVal.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() || 'ST';
          const nextRow = [
            {
              html: `<div class="table-user-name-cell"><div class="table-user-avatar">${initials}</div><div><strong class="user-display-name">${escapeHtml(studentNameVal)}</strong><span class="user-subtext">${escapeHtml(strandVal)} &bull; ID: ${escapeHtml(studentIdVal)}</span></div></div>`
            },
            {
              html: `<div class="transfer-route-cell"><span class="from-company"><i class="fa-regular fa-building"></i> ${escapeHtml(currentCompanyVal)}</span><i class="fa-solid fa-arrow-right-long route-arrow"></i><span class="to-company"><i class="fa-solid fa-building-circle-check"></i> ${escapeHtml(requestedCompanyVal)}</span></div>`
            },
            {
              html: `<div class="transfer-reason-cell"><div class="transfer-reason-body">${escapeHtml(reasonVal)}</div><button type="button" class="transfer-view-reason-btn" onclick="window.viewTransferReason('${escapeHtml(studentNameVal)}', '${escapeHtml(strandVal)}', '${escapeHtml(studentIdVal)}', '${escapeHtml(currentCompanyVal)}', '${escapeHtml(requestedCompanyVal)}', '${escapeHtml(reasonVal)}', '${new Date().toISOString().split('T')[0]}', 'Pending')"><i class="fa-solid fa-circle-info"></i> View Reason</button></div>`
            },
            new Date().toISOString().split('T')[0],
            'Pending',
            'Manage'
          ];
          if (mode === 'edit') {
            sectionData.table.rows = rows.map(r => (typeof r[0] === 'string' ? r[0] : r[0]?.html)?.includes(initialValues.studentName) ? nextRow : r);
          } else {
            sectionData.table.rows = [nextRow, ...rows];
          }
        });

        logAction(mode === 'edit' ? 'Edited transfer request' : 'Added transfer request', currentUser, 'transfer', null, `Student: ${studentNameVal}`).catch(() => {});
        closeModal();
        showToast(mode === 'edit' ? 'Transfer request updated.' : 'Transfer request created successfully.', 'success');
        refreshAdminWorkspace();
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> ${mode === 'edit' ? 'Save Changes' : 'Create Transfer Request'}`;
        }
        showToast(err.message || 'Unable to save transfer request.', 'error');
      }
    });
  });
};
