/**
 * DepEd Work Immersion Portal — Supervisor Personal Information & ID Verification Sheet
 * RA 10173 (Philippine Data Privacy Act of 2012) compliant.
 * All globals prefixed with: supervisorVerification...
 * Storage keys prefixed with: supervisorVerification_...
 * CSS classes prefixed with: .sv-...
 */

import { sanitizeHTML, showToast, openAppConfirm } from '../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../utils/icons.js?v=20261008_v2';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';

const gWindow = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
gWindow.__supervisorVerificationState = gWindow.__supervisorVerificationState || null;
gWindow.__supervisorVerificationDirty = false;
gWindow.__supervisorVerificationUnsavedDraft = gWindow.__supervisorVerificationUnsavedDraft || {};

function getSvDraftStorageKey(username) {
  const uname = String(username || gWindow.__supervisorVerificationUsername || gWindow.currentUser?.username || 'supervisor').trim().toLowerCase();
  return `sv_unsaved_draft_${uname || 'supervisor'}`;
}

function readSvUnsavedDraft(username) {
  const key = getSvDraftStorageKey(username);
  if (gWindow.__supervisorVerificationUnsavedDraft && gWindow.__supervisorVerificationUnsavedDraft[key]) {
    return gWindow.__supervisorVerificationUnsavedDraft[key];
  }
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {}
  return null;
}

function writeSvUnsavedDraft(username) {
  if (typeof document === 'undefined' || !document.getElementById('sv-main-form')) return;
  const key = getSvDraftStorageKey(username);
  const snapshot = {
    first_name: document.getElementById('sv-first-name')?.value ?? '',
    middle_name: document.getElementById('sv-middle-name')?.value ?? '',
    last_name: document.getElementById('sv-last-name')?.value ?? '',
    suffix: document.getElementById('sv-suffix')?.value ?? 'None',
    date_of_birth: document.getElementById('sv-dob')?.value ?? '',
    sex: document.getElementById('sv-sex')?.value ?? '',
    civil_status: document.getElementById('sv-civil-status')?.value ?? '',
    citizenship: document.getElementById('sv-citizenship')?.value ?? '',
    tin: document.getElementById('sv-tin')?.value ?? '',
    id_type: document.getElementById('sv-id-type')?.value ?? '',
    id_number: document.getElementById('sv-id-number')?.value ?? '',
    id_expiry_date: document.getElementById('sv-id-expiry')?.value ?? '',
    id_no_expiry: Boolean(document.getElementById('sv-no-expiry')?.checked),
    issuing_authority: document.getElementById('sv-issuing-authority')?.value ?? '',
    consent: Boolean(document.getElementById('sv-consent-check')?.checked)
  };
  gWindow.__supervisorVerificationUnsavedDraft = gWindow.__supervisorVerificationUnsavedDraft || {};
  gWindow.__supervisorVerificationUnsavedDraft[key] = snapshot;
  try {
    sessionStorage.setItem(key, JSON.stringify(snapshot));
  } catch (e) {}
}

function clearSvUnsavedDraft(username) {
  const key = getSvDraftStorageKey(username);
  if (gWindow.__supervisorVerificationUnsavedDraft) {
    delete gWindow.__supervisorVerificationUnsavedDraft[key];
  }
  try {
    sessionStorage.removeItem(key);
  } catch (e) {}
}

function getSvActorMeta(passedUser = null) {
  let storedUser = null;
  try {
    storedUser = JSON.parse(sessionStorage.getItem('user') || 'null');
  } catch (e) {}
  const user = passedUser || gWindow.__supervisorCtx || gWindow.currentUser || gWindow.__capstoneCurrentUser || storedUser || {};
  const actorUsername = String(user?.username || gWindow.__supervisorVerificationUsername || '').trim();
  const actorRole = String(user?.role || 'supervisor').trim().toLowerCase();
  const actorId = user?.dbId || user?.id || '';
  return { actorUsername, actorRole, actorId };
}

function buildSvApiUrl(action, extraParams = {}, passedUser = null) {
  const { actorUsername, actorRole, actorId } = getSvActorMeta(passedUser);
  const qs = new URLSearchParams();
  if (action) qs.set('action', action);
  if (actorUsername) qs.set('actorUsername', actorUsername);
  if (actorRole) qs.set('actorRole', actorRole);
  if (actorId) qs.set('actorId', String(actorId));
  Object.entries(extraParams || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  });
  return `api/supervisor-verification.php?${qs.toString()}`;
}

function buildSvActorHeaders(extraHeaders = {}, passedUser = null) {
  const { actorUsername, actorRole, actorId } = getSvActorMeta(passedUser);
  const headers = { ...extraHeaders };
  if (actorUsername) headers['X-Actor-Username'] = actorUsername;
  if (actorRole) headers['X-Actor-Role'] = actorRole;
  if (actorId) headers['X-Actor-Id'] = String(actorId);
  return headers;
}

async function parseSvJsonResponse(res, fallbackMsg) {
  const text = await res.text();
  let json = null;
  if (text && text.trim()) {
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error(fallbackMsg);
    }
  }
  if (!res.ok || !json || !json.success) {
    throw new Error(json?.error || json?.message || fallbackMsg);
  }
  return json;
}

// Auto-fill map for issuing authorities
const SV_ISSUING_AUTHORITIES = {
  'Philippine Identification Card (PhilSys National ID)': 'Philippine Statistics Authority (PSA)',
  "Driver's License": 'Land Transportation Office (LTO)',
  'Passport': 'Department of Foreign Affairs (DFA)',
  'UMID': 'Social Security System (SSS) / GSIS',
  'PRC ID': 'Professional Regulation Commission (PRC)',
  'Postal ID': 'Philippine Postal Corporation (PHLPost)',
  "Voter's ID": 'Commission on Elections (COMELEC)',
  'SSS ID': 'Social Security System (SSS)',
  'GSIS ID': 'Government Service Insurance System (GSIS)'
};

/**
 * Main render function for the supervisor profile sheet.
 */
export function renderSupervisorIdVerificationSheet(currentUser) {
  try {
    const rawUsername = String(currentUser?.username || 'supervisor').trim();
    gWindow.__supervisorVerificationUsername = rawUsername;
    const username = sanitizeHTML(rawUsername);
    const companyName = sanitizeHTML(currentUser?.companyAssignment || currentUser?.company || 'Partner Enterprise');

    // Trigger asynchronous data load once root is rendered
    setTimeout(() => {
      gWindow.supervisorVerificationLoadData(currentUser);
    }, 10);

    return `
      <div id="sv-sheet-root" class="sv-wrapper">
        <!-- HEADER CARD -->
        <article class="sv-card sv-header-card">
          <div>
            <h2 class="sv-title">
              <i class="fa-solid fa-id-card text-blue-900 mr-2"></i>
              Supervisor Personal Information &amp; ID Verification Sheet
            </h2>
            <p class="sv-subtitle">
              Accredited Supervisor Profile for <strong>${companyName}</strong>, DepEd Work Immersion Management
            </p>
          </div>
          <div class="sv-header-meta">
            <div id="sv-header-status-badge">
              <span class="sv-badge sv-badge-pending">
                <i class="fa-solid fa-clock"></i> ID VERIFICATION PENDING
              </span>
            </div>
            <div class="sv-user-tag">
              <i class="fa-solid fa-user-tie mr-1"></i> User: <strong>${username}</strong>
            </div>
          </div>
        </article>

        <!-- PRIVACY NOTICE CARD (RA 10173) -->
        <section class="sv-privacy-notice">
          <p class="sv-privacy-text">
            <strong><i class="fa-solid fa-shield-halved mr-1"></i> Data Privacy Notice (RA 10173):</strong>
            All personal information, Tax Identification Numbers (TIN), and official government-issued identification cards collected on this sheet are encrypted using AES-256 and processed solely for legitimate verification and DepEd Senior High School Work Immersion partnership accreditation. Access is strictly restricted to authorized school coordinators and system administrators.
          </p>
          <label class="sv-consent-row">
            <input type="checkbox" id="sv-consent-check" class="sv-checkbox" onchange="window.supervisorVerificationOnFieldChange()" />
            <span>I agree that my information will be used only to verify my identity as a work immersion supervisor. <span class="sv-req">*</span></span>
          </label>
        </section>

        <!-- RETURNED REMARKS (HIDDEN BY DEFAULT) -->
        <div id="sv-returned-banner" class="sv-returned-box hidden">
          <i class="fa-solid fa-triangle-exclamation"></i>
          <div>
            <h4 class="sv-returned-title">Verification Sheet Returned for Revision</h4>
            <p id="sv-returned-remarks-text" class="sv-returned-text"></p>
          </div>
        </div>

        <!-- FORM CONTENT CONTAINER -->
        <form id="sv-main-form" onsubmit="event.preventDefault();" style="display:flex; flex-direction:column; gap:24px;">

          <!-- SECTION 1: PERSONAL BACKGROUND DETAILS -->
          <article class="sv-card">
            <div class="sv-section-title-row">
              <h3 class="sv-section-title">
                <i class="fa-solid fa-user"></i> Section 1: Personal Background Details
              </h3>
              <span class="sv-badge sv-badge-accreditation">Required Accreditation Fields</span>
            </div>

            <div style="display:flex; flex-direction:column; gap:16px;">
              <!-- Name Row -->
              <div class="sv-grid-4">
                <div class="sv-form-group">
                  <label class="sv-label">First Name <span class="sv-req">*</span></label>
                  <input type="text" id="sv-first-name" class="sv-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters only (no numbers allowed)" placeholder="e.g. Juan" oninput="window.supervisorVerificationOnFieldChange()" />
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Middle Name</label>
                  <input type="text" id="sv-middle-name" class="sv-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters only (no numbers allowed)" placeholder="e.g. Santos" oninput="window.supervisorVerificationOnFieldChange()" />
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Last Name <span class="sv-req">*</span></label>
                  <input type="text" id="sv-last-name" class="sv-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters only (no numbers allowed)" placeholder="e.g. Dela Cruz" oninput="window.supervisorVerificationOnFieldChange()" />
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Suffix / Extension</label>
                  <select id="sv-suffix" class="sv-input" onchange="window.supervisorVerificationOnFieldChange()">
                    <option value="None">None</option>
                    <option value="Jr.">Jr.</option>
                    <option value="Sr.">Sr.</option>
                    <option value="II">II</option>
                    <option value="III">III</option>
                    <option value="IV">IV</option>
                  </select>
                </div>
              </div>

              <!-- Demographics Row -->
              <div class="sv-grid-4">
                <div class="sv-form-group">
                  <label class="sv-label">Date of Birth <span class="sv-req">*</span></label>
                  <input type="date" id="sv-dob" class="sv-input" onchange="window.supervisorVerificationCalculateAge(); window.supervisorVerificationOnFieldChange();" />
                  <p class="sv-hint">Must be at least 18 years old.</p>
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Age (Years)</label>
                  <input type="text" id="sv-age" class="sv-input" readonly placeholder="Calculated from DOB" />
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Sex / Gender <span class="sv-req">*</span></label>
                  <select id="sv-sex" class="sv-input" onchange="window.supervisorVerificationOnFieldChange()">
                    <option value="">-- Select Sex --</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Civil Status <span class="sv-req">*</span></label>
                  <select id="sv-civil-status" class="sv-input" onchange="window.supervisorVerificationOnFieldChange()">
                    <option value="">-- Select Status --</option>
                    <option value="Single">Single</option>
                    <option value="Married">Married</option>
                    <option value="Widowed">Widowed</option>
                    <option value="Separated">Separated</option>
                  </select>
                </div>
              </div>

              <!-- Citizenship -->
              <div class="sv-grid-2">
                <div class="sv-form-group">
                  <label class="sv-label">Citizenship <span class="sv-req">*</span></label>
                  <input type="text" id="sv-citizenship" class="sv-input" value="Filipino" oninput="window.supervisorVerificationOnFieldChange()" />
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Host Company Assignment</label>
                  <input type="text" class="sv-input" readonly value="${companyName}" />
                </div>
              </div>
            </div>
          </article>

          <!-- SECTION 2: TAX IDENTIFICATION & GOVERNMENT ID -->
          <article class="sv-card">
            <div class="sv-section-title-row">
              <h3 class="sv-section-title">
                <i class="fa-solid fa-file-invoice"></i> Section 2: Tax Identification (TIN) &amp; Government ID Verification
              </h3>
              <span class="sv-badge sv-badge-accreditation">
                <i class="fa-solid fa-certificate mr-1 text-blue-600"></i> Official Immersion Accreditation
              </span>
            </div>

            <div style="display:flex; flex-direction:column; gap:16px;">
              <!-- TIN and ID Type -->
              <div class="sv-grid-2">
                <div class="sv-form-group">
                  <label class="sv-label">Tax Identification Number (TIN) <span class="sv-req">*</span></label>
                  <input type="text" id="sv-tin" class="sv-input" placeholder="000-000-000-000" maxlength="15" oninput="window.supervisorVerificationFormatTin(this); window.supervisorVerificationOnFieldChange();" />
                  <p class="sv-hint">Official 9-digit or 12-digit Bureau of Internal Revenue (BIR) TIN.</p>
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Government-Issued ID Type <span class="sv-req">*</span></label>
                  <select id="sv-id-type" class="sv-input" onchange="window.supervisorVerificationOnIdTypeChange(); window.supervisorVerificationOnFieldChange();">
                    <option value="">-- Select Official ID --</option>
                    <option value="Philippine Identification Card (PhilSys National ID)">Philippine Identification Card (PhilSys National ID)</option>
                    <option value="Driver's License">Driver's License</option>
                    <option value="Passport">Passport</option>
                    <option value="UMID">UMID (Unified Multi-Purpose ID)</option>
                    <option value="PRC ID">PRC Professional ID</option>
                    <option value="Postal ID">Postal ID</option>
                    <option value="Voter's ID">Voter's ID</option>
                    <option value="SSS ID">SSS ID</option>
                    <option value="GSIS ID">GSIS ID</option>
                    <option value="Other">Other Government ID</option>
                  </select>
                  <p class="sv-hint">Select the official government-issued ID presented.</p>
                </div>
              </div>

              <!-- ID Number, Expiry, Authority -->
              <div class="sv-grid-3">
                <div class="sv-form-group">
                  <label class="sv-label">Government ID Card Number <span class="sv-req">*</span></label>
                  <input type="text" id="sv-id-number" class="sv-input" placeholder="Enter ID Reference Number" maxlength="30" oninput="window.supervisorVerificationOnFieldChange()" />
                  <p class="sv-hint">Enter reference number printed on the ID.</p>
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">ID Validity / Expiry Date <span class="sv-req">*</span></label>
                  <input type="date" id="sv-id-expiry" class="sv-input" onchange="window.supervisorVerificationCheckExpiry(); window.supervisorVerificationOnFieldChange();" />
                  <label style="display:flex; align-items:center; gap:6px; font-size:13.5px; color:#475569; margin-top:4px; cursor:pointer;">
                    <input type="checkbox" id="sv-no-expiry" onchange="window.supervisorVerificationToggleNoExpiry(this); window.supervisorVerificationOnFieldChange();" />
                    <span>No expiry date (e.g., PhilSys National ID)</span>
                  </label>
                </div>
                <div class="sv-form-group">
                  <label class="sv-label">Issuing Agency / Authority</label>
                  <input type="text" id="sv-issuing-authority" class="sv-input" placeholder="e.g. PSA, LTO, DFA" oninput="window.supervisorVerificationOnFieldChange()" />
                  <p class="sv-hint">Auto-filled based on selected ID type.</p>
                </div>
              </div>

              <!-- Upload Document Boxes -->
              <div>
                <label class="sv-label" style="display:block; margin-bottom:6px;">
                  Upload Official Government ID Documents <span class="sv-req">*</span>
                </label>
                <div class="sv-upload-grid">
                  <!-- Front ID Box -->
                  <div id="sv-front-box" class="sv-upload-box">
                    <div class="sv-upload-header">
                      <span class="sv-upload-title"><i class="fa-solid fa-id-card-clip mr-1 text-slate-500"></i> Front of Government ID</span>
                      <span id="sv-front-badge" class="sv-doc-badge sv-doc-badge-missing">NOT ATTACHED</span>
                    </div>

                    <div id="sv-front-preview" class="sv-preview-pane">
                      <i class="fa-solid fa-cloud-arrow-up" style="font-size:32px; color:#94a3b8;"></i>
                      <span style="font-size:14px; font-weight:600; color:#475569;">Click to upload Front of ID</span>
                      <p class="sv-hint">Clear photo or scanned image (JPG, PNG, PDF). Max 10 MB.</p>
                    </div>

                    <input type="file" id="sv-front-file-input" accept="image/jpeg,image/png,application/pdf" class="hidden" onchange="window.supervisorVerificationUploadFile(this, 'front')" />

                    <div id="sv-front-actions" class="sv-upload-actions">
                      <button type="button" class="sv-btn sv-btn-outline" onclick="document.getElementById('sv-front-file-input').click()">
                        <i class="fa-solid fa-upload"></i> Upload Front
                      </button>
                    </div>
                  </div>

                  <!-- Back ID Box -->
                  <div id="sv-back-box" class="sv-upload-box">
                    <div class="sv-upload-header">
                      <span class="sv-upload-title"><i class="fa-solid fa-barcode mr-1 text-slate-500"></i> Back of Government ID</span>
                      <span id="sv-back-badge" class="sv-doc-badge sv-doc-badge-missing">NOT ATTACHED</span>
                    </div>

                    <div id="sv-back-preview" class="sv-preview-pane">
                      <i class="fa-solid fa-cloud-arrow-up" style="font-size:32px; color:#94a3b8;"></i>
                      <span style="font-size:14px; font-weight:600; color:#475569;">Click to upload Back of ID</span>
                      <p class="sv-hint">Barcode, QR, or signature side (JPG, PNG, PDF). Max 10 MB.</p>
                    </div>

                    <input type="file" id="sv-back-file-input" accept="image/jpeg,image/png,application/pdf" class="hidden" onchange="window.supervisorVerificationUploadFile(this, 'back')" />

                    <div id="sv-back-actions" class="sv-upload-actions">
                      <button type="button" class="sv-btn sv-btn-outline" onclick="document.getElementById('sv-back-file-input').click()">
                        <i class="fa-solid fa-upload"></i> Upload Back
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </article>

          <!-- VERIFICATION WARNING BOX (YELLOW CARD) -->
          <article class="sv-verification-card">
            <div class="sv-verification-header">
              <div class="sv-warn-icon">
                <i class="fa-solid fa-triangle-exclamation"></i>
              </div>
              <div>
                <h4 class="sv-warn-title">Government ID Verification Required</h4>
                <p id="sv-verify-instruction-text" class="sv-warn-desc">
                  Upload your front &amp; back ID documents and enter your official TIN and ID number, then click verify.
                </p>
              </div>
            </div>

            <!-- 4-Item Live Checklist -->
            <div class="sv-checklist-grid">
              <div id="sv-check-tin" class="sv-check-item">
                <i class="fa-solid fa-circle-xmark"></i>
                <div class="sv-check-meta">
                  <span class="sv-check-label">1. BIR TIN</span>
                  <span id="sv-check-tin-text" class="sv-check-val">Not Entered</span>
                </div>
              </div>

              <div id="sv-check-id" class="sv-check-item">
                <i class="fa-solid fa-circle-xmark"></i>
                <div class="sv-check-meta">
                  <span class="sv-check-label">2. ID Number</span>
                  <span id="sv-check-id-text" class="sv-check-val">Not Entered</span>
                </div>
              </div>

              <div id="sv-check-front" class="sv-check-item">
                <i class="fa-solid fa-circle-xmark"></i>
                <div class="sv-check-meta">
                  <span class="sv-check-label">3. Front ID</span>
                  <span id="sv-check-front-text" class="sv-check-val">Missing</span>
                </div>
              </div>

              <div id="sv-check-back" class="sv-check-item">
                <i class="fa-solid fa-circle-xmark"></i>
                <div class="sv-check-meta">
                  <span class="sv-check-label">4. Back ID</span>
                  <span id="sv-check-back-text" class="sv-check-val">Missing</span>
                </div>
              </div>
            </div>

            <!-- Action Buttons -->
            <div class="sv-btn-group">
              <button type="button" id="sv-btn-save-draft" class="sv-btn sv-btn-outline" onclick="window.supervisorVerificationSaveDraft()">
                <i class="fa-solid fa-floppy-disk"></i> Save Draft
              </button>
              ${(() => {
                const cachedStatus = String((typeof window !== 'undefined' && window.__supervisorVerificationState?.status) || '').toLowerCase();
                const btnClass = cachedStatus === 'verified' ? 'sv-btn sv-btn-verified' : 'sv-btn sv-btn-navy';
                const btnLabel = cachedStatus === 'verified'
                  ? '<i class="fa-solid fa-circle-check"></i> Verified'
                  : (cachedStatus === 'submitted'
                    ? '<i class="fa-solid fa-hourglass-half"></i> Submitted for Verification'
                    : '<i class="fa-solid fa-shield-check"></i> Verify ID Authenticity');
                return `<button type="button" id="sv-btn-submit" class="${btnClass}" disabled onclick="window.supervisorVerificationSubmit()">${btnLabel}</button>`;
              })()}
            </div>
          </article>
        </form>
      </div>
    `;
  } catch (err) {
    console.error('[Supervisor Verification Sheet Render Error]', err);
    return `
      <div class="sv-card" style="border-left:4px solid #ef4444; padding:20px;">
        <h4 style="color:#b91c1c; margin:0 0 6px 0;">Failed to load Verification Sheet</h4>
        <p style="color:#64748b; margin:0; font-size:14.5px;">Please refresh your browser. The rest of your supervisor portal remains active.</p>
      </div>
    `;
  }
}

/**
 * Loads saved supervisor sheet data from the API.
 */
gWindow.supervisorVerificationLoadData = async function(currentUser) {
  if (typeof window === 'undefined' || !window.location?.origin?.startsWith('http')) return;
  const activeUsername = String(currentUser?.username || gWindow.__supervisorVerificationUsername || gWindow.currentUser?.username || '').trim();
  if (activeUsername) {
    gWindow.__supervisorVerificationUsername = activeUsername;
  }
  try {
    const res = await fetch(buildSvApiUrl('get_my_sheet', { include_sensitive: '1', _t: Date.now() }, currentUser), {
      method: 'GET'
    });
    const json = await parseSvJsonResponse(res, 'Error fetching verification data');

    const d = json.data || {};
    window.__supervisorVerificationState = d;

    const unsavedDraft = !d.is_locked ? readSvUnsavedDraft(activeUsername) : null;
    const activeElId = document.activeElement?.id || '';

    // Populate Fields (skip actively focused input and overlay unsaved draft if present)
    const setVal = (id, serverVal, draftKey) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (activeElId === id && el.value !== '') return;
      if (unsavedDraft && draftKey && Object.prototype.hasOwnProperty.call(unsavedDraft, draftKey)) {
        el.value = unsavedDraft[draftKey] ?? '';
        return;
      }
      if (serverVal !== null && serverVal !== undefined) el.value = serverVal;
    };

    setVal('sv-first-name', d.first_name, 'first_name');
    setVal('sv-middle-name', d.middle_name, 'middle_name');
    setVal('sv-last-name', d.last_name, 'last_name');
    setVal('sv-suffix', d.suffix || 'None', 'suffix');
    setVal('sv-dob', d.date_of_birth, 'date_of_birth');
    setVal('sv-sex', d.sex, 'sex');
    setVal('sv-civil-status', d.civil_status, 'civil_status');
    setVal('sv-citizenship', d.citizenship || 'Filipino', 'citizenship');
    setVal('sv-tin', d.tin_plain || d.tin_masked || '', 'tin');
    setVal('sv-id-type', d.id_type, 'id_type');
    setVal('sv-id-number', d.id_number_plain || d.id_number_masked || '', 'id_number');
    setVal('sv-id-expiry', d.id_expiry_date, 'id_expiry_date');
    setVal('sv-issuing-authority', d.issuing_authority, 'issuing_authority');

    const consentCheck = document.getElementById('sv-consent-check');
    if (consentCheck) {
      consentCheck.checked = unsavedDraft && Object.prototype.hasOwnProperty.call(unsavedDraft, 'consent')
        ? Boolean(unsavedDraft.consent)
        : Boolean(d.consent_at);
    }

    const noExpiryCheck = document.getElementById('sv-no-expiry');
    if (noExpiryCheck) {
      noExpiryCheck.checked = unsavedDraft && Object.prototype.hasOwnProperty.call(unsavedDraft, 'id_no_expiry')
        ? Boolean(unsavedDraft.id_no_expiry)
        : Boolean(d.id_no_expiry);
      gWindow.supervisorVerificationToggleNoExpiry(noExpiryCheck);
    }

    if (document.getElementById('sv-dob')?.value) {
      gWindow.supervisorVerificationCalculateAge();
    }

    // Populate File Slots
    if (d.has_front && d.front_url) {
      gWindow.supervisorVerificationRenderUploadedFile('front', d.front_url, d.front_filename);
    }
    if (d.has_back && d.back_url) {
      gWindow.supervisorVerificationRenderUploadedFile('back', d.back_url, d.back_filename);
    }

    // Update Header Status Badge
    gWindow.supervisorVerificationUpdateStatusBadge(d.status);

    // If returned, show reviewer remarks
    const retBanner = document.getElementById('sv-returned-banner');
    const retText = document.getElementById('sv-returned-remarks-text');
    if (d.status === 'returned' && d.reviewer_remarks && retBanner && retText) {
      retText.textContent = d.reviewer_remarks;
      retBanner.classList.remove('hidden');
    }

    // Check locking (read-only if submitted or verified) and sync button state
    gWindow.supervisorVerificationSetLocked(Boolean(d.is_locked), d.status);

    // Re-evaluate live checklist
    gWindow.supervisorVerificationEvaluateChecklist();

  } catch (err) {
    console.error('[Supervisor Verification Load Error]', err);
  }
};

/**
 * Updates header status badge.
 */
gWindow.supervisorVerificationUpdateStatusBadge = function(status) {
  const badgeWrap = document.getElementById('sv-header-status-badge');
  if (!badgeWrap) return;

  const st = String(status || 'pending').toLowerCase();
  if (st === 'submitted') {
    badgeWrap.innerHTML = `
      <span class="sv-badge sv-badge-submitted">
        <i class="fa-solid fa-paper-plane mr-1"></i> SUBMITTED - FOR REVIEW
      </span>
    `;
  } else if (st === 'verified') {
    badgeWrap.innerHTML = `
      <span class="sv-badge sv-badge-verified">
        <i class="fa-solid fa-circle-check mr-1"></i> VERIFIED
      </span>
    `;
  } else if (st === 'returned') {
    badgeWrap.innerHTML = `
      <span class="sv-badge sv-badge-returned">
        <i class="fa-solid fa-rotate-left mr-1"></i> RETURNED
      </span>
    `;
  } else {
    badgeWrap.innerHTML = `
      <span class="sv-badge sv-badge-pending">
        <i class="fa-solid fa-clock mr-1"></i> ID VERIFICATION PENDING
      </span>
    `;
  }
};

/**
 * Formats TIN dynamically as 000-000-000-000.
 */
gWindow.supervisorVerificationFormatTin = function(inputEl) {
  if (!inputEl) return;
  const digits = inputEl.value.replace(/\D/g, '').slice(0, 12);
  let formatted = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && i % 3 === 0) formatted += '-';
    formatted += digits[i];
  }
  inputEl.value = formatted;
};

/**
 * Auto-fills Issuing Authority when ID Type is selected.
 */
gWindow.supervisorVerificationOnIdTypeChange = function() {
  const sel = document.getElementById('sv-id-type');
  const authEl = document.getElementById('sv-issuing-authority');
  if (!sel || !authEl) return;

  const type = sel.value;
  if (SV_ISSUING_AUTHORITIES[type]) {
    authEl.value = SV_ISSUING_AUTHORITIES[type];
  }
};

/**
 * Toggle for "No expiry" checkbox.
 */
gWindow.supervisorVerificationToggleNoExpiry = function(checkEl) {
  const expEl = document.getElementById('sv-id-expiry');
  if (!expEl) return;
  if (checkEl.checked) {
    expEl.value = '';
    expEl.disabled = true;
  } else {
    expEl.disabled = false;
  }
};

/**
 * Calculates supervisor age dynamically from Date of Birth.
 */
gWindow.supervisorVerificationCalculateAge = function() {
  const dobEl = document.getElementById('sv-dob');
  const ageEl = document.getElementById('sv-age');
  if (!dobEl || !ageEl) return;

  const dobStr = dobEl.value;
  if (!dobStr) {
    ageEl.value = '';
    return;
  }

  const birthDate = new Date(dobStr);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  if (age < 0 || isNaN(age)) {
    ageEl.value = 'Invalid Date';
  } else {
    ageEl.value = `${age} years old`;
  }
};

/**
 * Checks if the ID expiry date has passed.
 */
gWindow.supervisorVerificationCheckExpiry = function() {
  const expEl = document.getElementById('sv-id-expiry');
  const noExp = document.getElementById('sv-no-expiry');
  if (!expEl || noExp?.checked || !expEl.value) return;

  const expDate = new Date(expEl.value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (expDate < today) {
    if (window.showToast) window.showToast('Notice: The selected Government ID has expired.', 'warning');
  }
};

/**
 * Tracks unsaved field edits.
 */
gWindow.supervisorVerificationOnFieldChange = function() {
  window.__supervisorVerificationDirty = true;
  writeSvUnsavedDraft(gWindow.__supervisorVerificationUsername);
  gWindow.supervisorVerificationEvaluateChecklist();
};

/**
 * Evaluates the 4-item live checklist in real-time.
 */
gWindow.supervisorVerificationEvaluateChecklist = function() {
  const state = window.__supervisorVerificationState || {};
  const status = String(state.status || '').toLowerCase();
  const isLockedStatus = Boolean(state.is_locked) || status === 'submitted' || status === 'verified';

  // 1. BIR TIN Check
  const tinVal = (document.getElementById('sv-tin')?.value || '').trim();
  const tinDigits = tinVal.replace(/\D/g, '');
  const isMaskedSavedTin = Boolean(
    (isLockedStatus || state.has_tin) &&
    (state.has_tin || Boolean(state.tin_masked)) &&
    (tinVal === String(state.tin_masked || '').trim() || /[*X•]/i.test(tinVal))
  );
  const isTinValid = tinDigits.length === 9 || tinDigits.length === 12 || isMaskedSavedTin;

  const checkTinEl = document.getElementById('sv-check-tin');
  const checkTinTxt = document.getElementById('sv-check-tin-text');
  if (checkTinEl && checkTinTxt) {
    if (isTinValid) {
      checkTinEl.className = 'sv-check-item sv-done';
      checkTinEl.querySelector('i').className = 'fa-solid fa-circle-check';
      checkTinTxt.textContent = status === 'verified' && isMaskedSavedTin
        ? 'Verified (Masked)'
        : (isMaskedSavedTin ? 'Entered (Masked)' : 'Entered (' + tinDigits.length + ' Digits)');
    } else {
      checkTinEl.className = 'sv-check-item';
      checkTinEl.querySelector('i').className = 'fa-solid fa-circle-xmark';
      checkTinTxt.textContent = tinDigits.length > 0 ? 'Invalid Length' : 'Not Entered';
    }
  }

  // 2. ID Number Check
  const idVal = (document.getElementById('sv-id-number')?.value || '').trim();
  const idType = (document.getElementById('sv-id-type')?.value || '').trim();
  const isMaskedSavedId = Boolean(
    (isLockedStatus || state.has_id_number) &&
    (state.has_id_number || Boolean(state.id_number_masked)) &&
    (idVal === String(state.id_number_masked || '').trim() || /[*X•]/i.test(idVal))
  );
  const isIdValid = Boolean(idType) && ((idVal.length >= 4 && idVal.length <= 30) || isMaskedSavedId);

  const checkIdEl = document.getElementById('sv-check-id');
  const checkIdTxt = document.getElementById('sv-check-id-text');
  if (checkIdEl && checkIdTxt) {
    if (isIdValid) {
      checkIdEl.className = 'sv-check-item sv-done';
      checkIdEl.querySelector('i').className = 'fa-solid fa-circle-check';
      checkIdTxt.textContent = status === 'verified' && isMaskedSavedId
        ? 'Verified (Masked)'
        : (isMaskedSavedId ? 'Entered (Masked)' : 'Entered');
    } else {
      checkIdEl.className = 'sv-check-item';
      checkIdEl.querySelector('i').className = 'fa-solid fa-circle-xmark';
      checkIdTxt.textContent = idVal.length > 0 ? 'Incomplete' : 'Not Entered';
    }
  }

  // 3. Front ID Check
  const isFrontDone = Boolean(state.has_front);
  const checkFrontEl = document.getElementById('sv-check-front');
  const checkFrontTxt = document.getElementById('sv-check-front-text');
  if (checkFrontEl && checkFrontTxt) {
    if (isFrontDone) {
      checkFrontEl.className = 'sv-check-item sv-done';
      checkFrontEl.querySelector('i').className = 'fa-solid fa-circle-check';
      checkFrontTxt.textContent = 'Attached';
    } else {
      checkFrontEl.className = 'sv-check-item';
      checkFrontEl.querySelector('i').className = 'fa-solid fa-circle-xmark';
      checkFrontTxt.textContent = 'Missing';
    }
  }

  // 4. Back ID Check
  const isBackDone = Boolean(state.has_back);
  const checkBackEl = document.getElementById('sv-check-back');
  const checkBackTxt = document.getElementById('sv-check-back-text');
  if (checkBackEl && checkBackTxt) {
    if (isBackDone) {
      checkBackEl.className = 'sv-check-item sv-done';
      checkBackEl.querySelector('i').className = 'fa-solid fa-circle-check';
      checkBackTxt.textContent = 'Attached';
    } else {
      checkBackEl.className = 'sv-check-item';
      checkBackEl.querySelector('i').className = 'fa-solid fa-circle-xmark';
      checkBackTxt.textContent = 'Missing';
    }
  }

  // Validate personal fields
  const fName = (document.getElementById('sv-first-name')?.value || '').trim();
  const lName = (document.getElementById('sv-last-name')?.value || '').trim();
  const dob = document.getElementById('sv-dob')?.value || '';
  const sex = document.getElementById('sv-sex')?.value || '';
  const civil = document.getElementById('sv-civil-status')?.value || '';
  const consent = document.getElementById('sv-consent-check')?.checked || false;

  const isPersonalValid = Boolean(fName && lName && dob && sex && civil && consent);

  // Enable/Disable Verify Authenticity Button
  const submitBtn = document.getElementById('sv-btn-submit');
  if (submitBtn) {
    const allReady = isTinValid && isIdValid && isFrontDone && isBackDone && isPersonalValid;
    submitBtn.disabled = !allReady || isLockedStatus;
  }
};

/**
 * Handles document upload via AJAX.
 */
gWindow.supervisorVerificationUploadFile = async function(inputEl, type) {
  if (!inputEl || !inputEl.files || !inputEl.files[0]) return;
  const file = inputEl.files[0];

  if (file.size > 10 * 1024 * 1024) {
    if (window.showToast) window.showToast('File exceeds 10 MB maximum limit.', 'error');
    inputEl.value = '';
    return;
  }

  const { actorUsername, actorRole, actorId } = getSvActorMeta();
  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);
  formData.append('action', 'upload_document');
  if (actorUsername) formData.append('actorUsername', actorUsername);
  if (actorRole) formData.append('actorRole', actorRole);
  if (actorId) formData.append('actorId', String(actorId));

  try {
    const previewEl = document.getElementById(`sv-${type}-preview`);
    if (previewEl) {
      previewEl.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin" style="font-size:28px; color:#2563eb;"></i>
        <span style="font-size:13.5px; color:#64748b; font-weight:600;">Processing &amp; encrypting document...</span>
      `;
    }

    const res = await fetch(buildSvApiUrl('upload_document'), {
      method: 'POST',
      headers: buildSvActorHeaders(),
      body: formData
    });
    const json = await parseSvJsonResponse(res, 'Upload failed');

    window.__supervisorVerificationState = window.__supervisorVerificationState || {};
    if (type === 'front') {
      window.__supervisorVerificationState.has_front = true;
      window.__supervisorVerificationState.front_url = json.data.view_url;
      window.__supervisorVerificationState.front_filename = json.data.filename;
    } else {
      window.__supervisorVerificationState.has_back = true;
      window.__supervisorVerificationState.back_url = json.data.view_url;
      window.__supervisorVerificationState.back_filename = json.data.filename;
    }

    gWindow.supervisorVerificationRenderUploadedFile(type, json.data.view_url, json.data.filename);
    gWindow.supervisorVerificationEvaluateChecklist();
    if (window.showToast) window.showToast(`${type === 'front' ? 'Front' : 'Back'} ID uploaded successfully.`, 'success');

  } catch (err) {
    console.error('[Upload Error]', err);
    if (window.showToast) window.showToast(err.message || 'Error uploading file.', 'error');
  } finally {
    inputEl.value = '';
  }
};

/**
 * Displays attached document preview with Replace / Remove controls.
 */
gWindow.supervisorVerificationRenderUploadedFile = function(type, fileUrl, filename) {
  const box = document.getElementById(`sv-${type}-box`);
  const badge = document.getElementById(`sv-${type}-badge`);
  const preview = document.getElementById(`sv-${type}-preview`);
  const actions = document.getElementById(`sv-${type}-actions`);
  if (!box || !badge || !preview || !actions) return;

  box.classList.add('sv-attached');
  badge.className = 'sv-doc-badge sv-doc-badge-attached';
  badge.innerHTML = '<i class="fa-solid fa-check mr-1"></i> ATTACHED';

  const isPdf = filename && filename.toLowerCase().endsWith('.pdf');
  if (isPdf) {
    preview.innerHTML = `
      <div class="sv-pdf-icon-card">
        <i class="fa-solid fa-file-pdf"></i>
        <span style="font-size:13.5px; font-weight:700; color:#1e293b;">${sanitizeHTML(filename)}</span>
        <span style="font-size:13px; color:#16a34a; font-weight:600;"><i class="fa-solid fa-shield-check"></i> Verified PDF Document</span>
      </div>
    `;
  } else {
    let resolvedUrl = getApiEndpoint(fileUrl);
    if (resolvedUrl && resolvedUrl.includes('supervisor-verification-file.php')) {
      const { actorUsername, actorId } = getSvActorMeta();
      const sep = resolvedUrl.includes('?') ? '&' : '?';
      const extra = [];
      if (actorUsername) extra.push(`actorUsername=${encodeURIComponent(actorUsername)}`);
      if (actorId) extra.push(`actorId=${encodeURIComponent(actorId)}`);
      if (extra.length) resolvedUrl = `${resolvedUrl}${sep}${extra.join('&')}`;
    }
    preview.innerHTML = `
      <img src="${sanitizeHTML(resolvedUrl)}" alt="${type} ID preview" class="sv-preview-thumb" />
      <span style="font-size:13px; color:#64748b; font-weight:600;">${sanitizeHTML(filename)}</span>
    `;
  }

  const isLocked = window.__supervisorVerificationState?.is_locked;
  actions.innerHTML = `
    <button type="button" class="sv-btn sv-btn-outline" ${isLocked ? 'disabled' : ''} onclick="document.getElementById('sv-${type}-file-input').click()">
      <i class="fa-solid fa-arrows-rotate"></i> Replace
    </button>
    <button type="button" class="sv-btn sv-btn-danger-outline" ${isLocked ? 'disabled' : ''} onclick="gWindow.supervisorVerificationRemoveFile('${type}')">
      <i class="fa-solid fa-trash"></i> Remove
    </button>
  `;
};

/**
 * Removes an uploaded document slot.
 */
gWindow.supervisorVerificationRemoveFile = async function(type) {
  if (window.__supervisorVerificationState?.is_locked) return;
  const confirmed = await openAppConfirm({
    title: 'Remove ID Document',
    message: `Are you sure you want to remove the ${type} ID document?`,
    confirmLabel: 'Remove',
    danger: true
  });
  if (!confirmed) return;

  try {
    const { actorUsername, actorRole, actorId } = getSvActorMeta();
    const res = await fetch(buildSvApiUrl('remove_document'), {
      method: 'POST',
      headers: buildSvActorHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        action: 'remove_document',
        type: type,
        actorUsername,
        actorRole,
        actorId
      })
    });
    await parseSvJsonResponse(res, 'Failed to remove document');

    if (type === 'front') {
      window.__supervisorVerificationState.has_front = false;
      window.__supervisorVerificationState.front_url = '';
    } else {
      window.__supervisorVerificationState.has_back = false;
      window.__supervisorVerificationState.back_url = '';
    }

    const box = document.getElementById(`sv-${type}-box`);
    const badge = document.getElementById(`sv-${type}-badge`);
    const preview = document.getElementById(`sv-${type}-preview`);
    const actions = document.getElementById(`sv-${type}-actions`);

    box.classList.remove('sv-attached');
    badge.className = 'sv-doc-badge sv-doc-badge-missing';
    badge.textContent = 'NOT ATTACHED';

    preview.innerHTML = `
      <i class="fa-solid fa-cloud-arrow-up" style="font-size:32px; color:#94a3b8;"></i>
      <span style="font-size:14px; font-weight:600; color:#475569;">Click to upload ${type === 'front' ? 'Front' : 'Back'} of ID</span>
      <p class="sv-hint">${type === 'front' ? 'Clear photo or scanned image (JPG, PNG, PDF)' : 'Barcode, QR, or signature side (JPG, PNG, PDF)'}. Max 10 MB.</p>
    `;

    actions.innerHTML = `
      <button type="button" class="sv-btn sv-btn-outline" onclick="document.getElementById('sv-${type}-file-input').click()">
        <i class="fa-solid fa-upload"></i> Upload ${type === 'front' ? 'Front' : 'Back'}
      </button>
    `;

    gWindow.supervisorVerificationEvaluateChecklist();
    if (window.showToast) window.showToast(`${type === 'front' ? 'Front' : 'Back'} ID removed.`, 'info');

  } catch (err) {
    console.error('[Remove Error]', err);
    if (window.showToast) window.showToast(err.message || 'Error removing file.', 'error');
  }
};

/**
 * Saves current progress as a draft.
 */
gWindow.supervisorVerificationSaveDraft = async function(options = {}) {
  const { silentSuccess = false } = options || {};
  const { actorUsername, actorRole, actorId } = getSvActorMeta();
  const payload = {
    action: 'save_draft',
    actorUsername,
    actorRole,
    actorId,
    first_name: document.getElementById('sv-first-name')?.value || '',
    middle_name: document.getElementById('sv-middle-name')?.value || '',
    last_name: document.getElementById('sv-last-name')?.value || '',
    suffix: document.getElementById('sv-suffix')?.value || 'None',
    date_of_birth: document.getElementById('sv-dob')?.value || '',
    sex: document.getElementById('sv-sex')?.value || '',
    civil_status: document.getElementById('sv-civil-status')?.value || '',
    citizenship: document.getElementById('sv-citizenship')?.value || 'Filipino',
    tin: document.getElementById('sv-tin')?.value || '',
    id_type: document.getElementById('sv-id-type')?.value || '',
    id_number: document.getElementById('sv-id-number')?.value || '',
    id_expiry_date: document.getElementById('sv-id-expiry')?.value || '',
    id_no_expiry: document.getElementById('sv-no-expiry')?.checked ? 1 : 0,
    issuing_authority: document.getElementById('sv-issuing-authority')?.value || '',
    consent: document.getElementById('sv-consent-check')?.checked ? 1 : 0
  };

  try {
    const res = await fetch(buildSvApiUrl('save_draft'), {
      method: 'POST',
      headers: buildSvActorHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    await parseSvJsonResponse(res, 'Draft save failed');

    window.__supervisorVerificationDirty = false;
    clearSvUnsavedDraft(gWindow.__supervisorVerificationUsername);
    if (!silentSuccess && window.showToast) {
      window.showToast('Verification draft saved successfully.', 'success');
    }
    return true;
  } catch (err) {
    console.error('[Draft Error]', err);
    if (window.showToast) window.showToast(err.message || 'Error saving draft.', 'error');
    return false;
  }
};

/**
 * Submits the sheet for administrator review.
 */
gWindow.supervisorVerificationSubmit = async function() {
  const confirmed = await openAppConfirm({
    title: 'Submit Verification',
    message: 'Submit your Personal Background and Government ID for administrative verification? Once submitted, the sheet will remain locked while under review.',
    confirmLabel: 'Submit Verification'
  });
  if (!confirmed) {
    return;
  }

  const submitBtn = document.getElementById('sv-btn-submit');
  const prevBtnHtml = submitBtn ? submitBtn.innerHTML : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
  }

  try {
    // First save any current changes as draft; abort submit if draft save fails
    const draftOk = await gWindow.supervisorVerificationSaveDraft({ silentSuccess: true });
    if (!draftOk) {
      return;
    }

    const { actorUsername, actorRole, actorId } = getSvActorMeta();
    const res = await fetch(buildSvApiUrl('submit'), {
      method: 'POST',
      headers: buildSvActorHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        action: 'submit',
        actorUsername,
        actorRole,
        actorId
      })
    });
    await parseSvJsonResponse(res, 'Submission failed');

    window.__supervisorVerificationDirty = false;
    clearSvUnsavedDraft(gWindow.__supervisorVerificationUsername);
    window.__supervisorVerificationState = window.__supervisorVerificationState || {};
    window.__supervisorVerificationState.is_locked = true;
    window.__supervisorVerificationState.status = 'submitted';

    gWindow.supervisorVerificationUpdateStatusBadge('submitted');
    gWindow.supervisorVerificationSetLocked(true, 'submitted');

    if (window.showToast) window.showToast('Verification sheet submitted successfully!', 'success');
  } catch (err) {
    console.error('[Submit Error]', err);
    if (window.showToast) window.showToast(err.message || 'Submission error.', 'error');
  } finally {
    if (submitBtn && !window.__supervisorVerificationState?.is_locked) {
      submitBtn.innerHTML = prevBtnHtml;
      gWindow.supervisorVerificationEvaluateChecklist();
    }
  }
};

/**
 * Locks form inputs when submitted or verified.
 */
gWindow.supervisorVerificationSetLocked = function(locked, status) {
  const inputs = document.querySelectorAll('#sv-main-form input, #sv-main-form select, #sv-consent-check');
  inputs.forEach(el => {
    el.disabled = locked;
  });

  const normStatus = String(status || '').toLowerCase();
  const saveBtn = document.getElementById('sv-btn-save-draft');
  const submitBtn = document.getElementById('sv-btn-submit');
  if (saveBtn) saveBtn.disabled = locked;
  if (submitBtn) {
    if (normStatus === 'verified') {
      submitBtn.disabled = true;
      submitBtn.classList.remove('sv-btn-navy');
      submitBtn.classList.add('sv-btn-verified');
      submitBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Verified';
    } else if (normStatus === 'submitted') {
      submitBtn.disabled = true;
      submitBtn.classList.remove('sv-btn-verified');
      submitBtn.classList.add('sv-btn-navy');
      submitBtn.innerHTML = '<i class="fa-solid fa-hourglass-half"></i> Submitted for Verification';
    } else {
      submitBtn.disabled = locked;
      submitBtn.classList.remove('sv-btn-verified');
      submitBtn.classList.add('sv-btn-navy');
      submitBtn.innerHTML = '<i class="fa-solid fa-shield-check"></i> Verify ID Authenticity';
    }
  }

  const instructTxt = document.getElementById('sv-verify-instruction-text');
  if (instructTxt) {
    if (normStatus === 'submitted') {
      instructTxt.innerHTML = '<strong>Your ID has been submitted. An administrator will verify it.</strong>';
    } else if (normStatus === 'verified') {
      instructTxt.innerHTML = '<strong style="color:#047857;"><i class="fa-solid fa-circle-check"></i> Official ID Verification is Complete and Accredited.</strong>';
    }
  }
};

// Warn on window reload if form is dirty
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('beforeunload', function(e) {
    if (window.__supervisorVerificationDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}
