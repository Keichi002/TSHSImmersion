import { apiRequest, getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, showToast, sanitizeHTML, openAppConfirm } from '../../utils/security.js?v=20261209_v32';

let svAdminRecords = [];
let svAdminStatusFilter = '';
let svAdminSearchQuery = '';
let svAdminLoading = false;
let svAdminErrorMsg = '';

function getAdminActor() {
  let stored = null;
  try {
    stored = JSON.parse(sessionStorage.getItem('user') || 'null');
  } catch (e) {}
  const user = window.currentUser || window.__adminCtx || window.__capstoneCurrentUser || stored || {};
  return {
    username: String(user?.username || 'admin').trim(),
    role: String(user?.role || 'admin').trim().toLowerCase(),
    id: user?.dbId || user?.id || ''
  };
}

function buildSvAdminUrl(action, extraParams = {}) {
  const actor = getAdminActor();
  const qs = new URLSearchParams();
  if (action) qs.set('action', action);
  if (actor.username) qs.set('actorUsername', actor.username);
  if (actor.role) qs.set('actorRole', actor.role);
  if (actor.id) qs.set('actorId', String(actor.id));
  Object.entries(extraParams || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  });
  return `api/supervisor-verification.php?${qs.toString()}`;
}

function buildSvAdminHeaders(extra = {}) {
  const actor = getAdminActor();
  return {
    ...extra,
    ...(actor.username ? { 'X-Actor-Username': actor.username } : {}),
    ...(actor.role ? { 'X-Actor-Role': actor.role } : {}),
    ...(actor.id ? { 'X-Actor-Id': String(actor.id) } : {})
  };
}

function resolveDocUrl(rawUrl) {
  if (!rawUrl) return '';
  let resolved = getApiEndpoint(rawUrl);
  const actor = getAdminActor();
  const sep = resolved.includes('?') ? '&' : '?';
  const params = [];
  if (actor.username) params.push(`actorUsername=${encodeURIComponent(actor.username)}`);
  if (actor.role) params.push(`actorRole=${encodeURIComponent(actor.role)}`);
  if (actor.id) params.push(`actorId=${encodeURIComponent(actor.id)}`);
  return params.length ? `${resolved}${sep}${params.join('&')}` : resolved;
}

function renderSvStatusBadge(status) {
  const st = String(status || 'draft').toLowerCase();
  if (st === 'submitted') {
    return '<span class="asv-status-badge asv-status-submitted"><i class="fa-solid fa-clock"></i> For Review</span>';
  }
  if (st === 'verified') {
    return '<span class="asv-status-badge asv-status-verified"><i class="fa-solid fa-circle-check"></i> Verified</span>';
  }
  if (st === 'returned') {
    return '<span class="asv-status-badge asv-status-returned"><i class="fa-solid fa-rotate-left"></i> Returned</span>';
  }
  return '<span class="asv-status-badge asv-status-draft"><i class="fa-solid fa-pen"></i> Draft</span>';
}

function formatDateTimeLabel(val) {
  if (!val) return '—';
  const d = new Date(String(val).replace(' ', 'T'));
  if (isNaN(d.getTime())) return sanitizeHTML(val);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function renderSvAdminListContent() {
  const statsContainer = document.getElementById('adminSvStatsGrid');
  const tableContainer = document.getElementById('adminSvTableWrap');
  if (!tableContainer) return;

  const totalCount = svAdminRecords.length;
  const submittedCount = svAdminRecords.filter(r => String(r.status).toLowerCase() === 'submitted').length;
  const verifiedCount = svAdminRecords.filter(r => String(r.status).toLowerCase() === 'verified').length;
  const returnedCount = svAdminRecords.filter(r => String(r.status).toLowerCase() === 'returned').length;

  if (statsContainer) {
    const cards = [
      { label: 'Pending Review', value: submittedCount, icon: 'fa-hourglass-half', bg: '#eff6ff', color: '#2563eb' },
      { label: 'Verified Supervisors', value: verifiedCount, icon: 'fa-circle-check', bg: '#ecfdf5', color: '#059669' },
      { label: 'Returned for Revision', value: returnedCount, icon: 'fa-rotate-left', bg: '#fef2f2', color: '#dc2626' },
      { label: 'Total Submissions', value: totalCount, icon: 'fa-id-card', bg: '#f8fafc', color: '#475569' }
    ];
    statsContainer.innerHTML = cards.map(c => `
      <article class="admin-stat-card" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:20px 16px;">
        <div class="admin-stat-icon" style="margin:0 auto 10px auto; display:flex; align-items:center; justify-content:center; width:44px; height:44px; border-radius:10px; background:${c.bg}; color:${c.color}; font-size:18px;">
          <i class="fa-solid ${c.icon}"></i>
        </div>
        <p class="admin-stat-label" style="margin:0 0 6px 0; font-size:14px; font-weight:500;">${sanitizeHTML(c.label)}</p>
        <h4 style="margin:0; font-size:26px; font-weight:700; line-height:1.1;">${c.value}</h4>
      </article>
    `).join('');
  }

  if (svAdminLoading) {
    tableContainer.innerHTML = `
      <div style="padding:36px 20px; text-align:center; color:#64748b;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size:22px; margin-bottom:8px;"></i>
        <div>Loading supervisor ID verification submissions...</div>
      </div>
    `;
    return;
  }

  if (svAdminErrorMsg) {
    tableContainer.innerHTML = `
      <div class="admin-empty-state" style="padding:32px 20px; text-align:center;">
        <i class="fa-solid fa-triangle-exclamation" style="font-size:28px; color:#dc2626; margin-bottom:10px;"></i>
        <div class="asv-primary-text" style="color:#b91c1c; margin-bottom:4px;">Unable to load supervisor ID verification</div>
        <div class="asv-sub-text" style="margin-bottom:16px;">${sanitizeHTML(svAdminErrorMsg)}</div>
        <button type="button" class="asv-btn asv-btn-secondary" onclick="window.adminLoadSupervisorVerifications()">
          <i class="fa-solid fa-arrows-rotate"></i> Try Again
        </button>
      </div>
    `;
    return;
  }

  const query = svAdminSearchQuery.trim().toLowerCase();
  const statusF = svAdminStatusFilter.trim().toLowerCase();
  const filtered = svAdminRecords.filter(r => {
    if (statusF && String(r.status || '').toLowerCase() !== statusF) return false;
    if (!query) return true;
    const hay = `${r.full_name || ''} ${r.username || ''} ${r.company || ''} ${r.email || ''} ${r.id_type || ''}`.toLowerCase();
    return hay.includes(query);
  });

  if (!filtered.length) {
    tableContainer.innerHTML = `
      <div class="admin-empty-state" style="padding:36px 20px; text-align:center;">
        <i class="fa-solid fa-id-card" style="font-size:28px; color:#94a3b8; margin-bottom:10px;"></i>
        <div style="font-weight:600; margin-bottom:4px;">No Supervisor Verification Records Found</div>
        <div style="font-size:13.5px; color:#64748b;">When supervisors submit their Personal Information &amp; Government ID sheets, they will appear here for review.</div>
      </div>
    `;
    return;
  }

  tableContainer.innerHTML = `
    <div class="asv-table-scroll">
      <table class="asv-table">
        <thead>
          <tr>
            <th>Supervisor</th>
            <th>Host Company</th>
            <th>ID Type &amp; Masked Ref</th>
            <th>Documents</th>
            <th>Submitted</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map(r => `
            <tr>
              <td>
                <div class="asv-primary-text">${sanitizeHTML(r.full_name || r.username)}</div>
                <div class="asv-sub-text">@${sanitizeHTML(r.username || '')}${r.email ? ` &bull; ${sanitizeHTML(r.email)}` : ''}</div>
              </td>
              <td>${sanitizeHTML(r.company || 'Partner Enterprise')}</td>
              <td>
                <div class="asv-primary-text" style="font-size:14px; font-weight:600;">${sanitizeHTML(r.id_type || 'Not Specified')}</div>
                <div class="asv-sub-text">ID: ${sanitizeHTML(r.id_number_masked || '—')} &bull; TIN: ${sanitizeHTML(r.tin_masked || '—')}</div>
              </td>
              <td>
                <div class="asv-doc-pills">
                  <span class="asv-doc-pill ${r.has_front ? 'asv-doc-pill-ok' : 'asv-doc-pill-miss'}">
                    Front: ${r.has_front ? 'Yes' : 'No'}
                  </span>
                  <span class="asv-doc-pill ${r.has_back ? 'asv-doc-pill-ok' : 'asv-doc-pill-miss'}">
                    Back: ${r.has_back ? 'Yes' : 'No'}
                  </span>
                </div>
              </td>
              <td class="asv-sub-text" style="font-size:13.5px;">${formatDateTimeLabel(r.submitted_at)}</td>
              <td>${renderSvStatusBadge(r.status)}</td>
              <td>
                <button type="button" class="asv-btn asv-btn-sm ${String(r.status).toLowerCase() === 'submitted' ? 'asv-btn-primary' : 'asv-btn-secondary'}" onclick="window.adminOpenSupervisorVerificationModal(${Number(r.id)})">
                  <i class="fa-solid fa-eye"></i> ${String(r.status).toLowerCase() === 'submitted' ? 'Review & Verify' : 'Inspect'}
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

export async function loadAdminSupervisorVerifications() {
  svAdminLoading = true;
  svAdminErrorMsg = '';
  renderSvAdminListContent();
  try {
    const endpoint = getApiEndpoint(buildSvAdminUrl('admin_list', { _t: Date.now() }));
    const res = await fetch(endpoint, {
      method: 'GET',
      credentials: 'include'
    });
    const rawText = await res.text();
    let json = null;
    if (rawText && rawText.trim()) {
      try {
        json = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error(`Invalid server response (HTTP ${res.status}).`);
      }
    }
    if (!res.ok || !json || !json.success) {
      throw new Error(json?.error || json?.message || `Unable to load verification submissions (HTTP ${res.status}).`);
    }
    svAdminRecords = Array.isArray(json.data) ? json.data : [];
  } catch (err) {
    svAdminErrorMsg = err?.message || 'Unable to connect to supervisor verification service.';
    showToast(svAdminErrorMsg, 'error');
  } finally {
    svAdminLoading = false;
    renderSvAdminListContent();
  }
}

function renderDocPreviewCard(label, url) {
  if (!url) {
    return `
      <div class="asv-doc-card" style="justify-content:center; align-items:center; text-align:center; padding:24px;">
        <i class="fa-solid fa-image" style="font-size:26px; opacity:0.5;"></i>
        <div class="asv-primary-text" style="font-size:14px;">${sanitizeHTML(label)}</div>
        <div class="asv-sub-text">No document uploaded</div>
      </div>
    `;
  }
  const resolved = resolveDocUrl(url);
  const isPdf = resolved.toLowerCase().includes('.pdf');
  return `
    <div class="asv-doc-card">
      <div class="asv-doc-card-head">
        <strong style="font-size:14px;">${sanitizeHTML(label)}</strong>
        <a href="${sanitizeHTML(resolved)}" target="_blank" rel="noopener noreferrer" class="asv-btn asv-btn-secondary asv-btn-sm">
          <i class="fa-solid fa-up-right-from-square"></i> Open Full
        </a>
      </div>
      ${isPdf
        ? `<div style="padding:22px; text-align:center; border-radius:8px; color:#dc2626;"><i class="fa-solid fa-file-pdf" style="font-size:34px;"></i><div class="asv-sub-text" style="margin-top:8px;">PDF Document (click Open Full)</div></div>`
        : `<img src="${sanitizeHTML(resolved)}" alt="${sanitizeHTML(label)}" class="asv-doc-card-img" />`
      }
    </div>
  `;
}

if (typeof window !== 'undefined') {
  window.closeModal = window.closeModal || closeModal;
  window.adminLoadSupervisorVerifications = loadAdminSupervisorVerifications;

  window.adminOnSvFilterChange = function() {
    svAdminStatusFilter = document.getElementById('adminSvStatusFilter')?.value || '';
    svAdminSearchQuery = document.getElementById('adminSvSearchInput')?.value || '';
    renderSvAdminListContent();
  };

  window.adminOpenSupervisorVerificationModal = function(recordId) {
    const rec = svAdminRecords.find(r => Number(r.id) === Number(recordId));
    if (!rec) {
      showToast('Verification record not found.', 'error');
      return;
    }
    const statusLower = String(rec.status || '').toLowerCase();
    const bodyHtml = `
      <div class="asv-modal-body">
        <div class="asv-modal-hero">
          <div>
            <div class="asv-modal-name">${sanitizeHTML(rec.full_name || rec.username)}</div>
            <div class="asv-modal-meta">@${sanitizeHTML(rec.username || '')} &bull; ${sanitizeHTML(rec.company || 'Partner Enterprise')}</div>
          </div>
          ${renderSvStatusBadge(rec.status)}
        </div>

        <div class="asv-info-grid">
          <div class="asv-info-tile"><span class="asv-info-label">Date of Birth</span><strong class="asv-info-val">${sanitizeHTML(rec.date_of_birth || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">Sex / Civil Status</span><strong class="asv-info-val">${sanitizeHTML([rec.sex, rec.civil_status].filter(Boolean).join(' • ') || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">Citizenship</span><strong class="asv-info-val">${sanitizeHTML(rec.citizenship || 'Filipino')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">BIR TIN (Masked)</span><strong class="asv-info-val">${sanitizeHTML(rec.tin_masked || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">ID Type</span><strong class="asv-info-val">${sanitizeHTML(rec.id_type || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">ID Number (Masked)</span><strong class="asv-info-val">${sanitizeHTML(rec.id_number_masked || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">ID Expiry</span><strong class="asv-info-val">${rec.id_no_expiry ? 'No Expiry' : sanitizeHTML(rec.id_expiry_date || '—')}</strong></div>
          <div class="asv-info-tile"><span class="asv-info-label">Issuing Authority</span><strong class="asv-info-val">${sanitizeHTML(rec.issuing_authority || '—')}</strong></div>
        </div>

        <div class="asv-docs-grid">
          ${renderDocPreviewCard('Front of Government ID', rec.front_url)}
          ${renderDocPreviewCard('Back of Government ID', rec.back_url)}
        </div>

        <div>
          <label for="adminSvReviewRemarks" class="asv-remarks-label">
            Reviewer Remarks <span style="font-weight:400; opacity:0.75;">(Required if returning for revision)</span>
          </label>
          <textarea id="adminSvReviewRemarks" rows="3" class="asv-textarea" placeholder="Enter verification notes or reason for returning...">${sanitizeHTML(rec.reviewer_remarks || '')}</textarea>
        </div>

        <div class="asv-modal-footer">
          <button type="button" class="asv-btn asv-btn-danger-soft" onclick="window.adminPurgeSupervisorVerification(${Number(rec.id)})">
            <i class="fa-solid fa-trash-can"></i> Purge ID Files
          </button>
          <div class="asv-modal-actions-right">
            <button type="button" class="asv-btn asv-btn-secondary" onclick="closeModal()">Close</button>
            <button type="button" id="adminSvReturnBtn" class="asv-btn asv-btn-amber" onclick="window.adminSubmitSupervisorVerificationDecision(${Number(rec.id)}, 'return')">
              <i class="fa-solid fa-rotate-left"></i> Return for Revision
            </button>
            ${statusLower !== 'verified' ? `
              <button type="button" id="adminSvVerifyBtn" class="asv-btn asv-btn-success" onclick="window.adminSubmitSupervisorVerificationDecision(${Number(rec.id)}, 'verify')">
                <i class="fa-solid fa-circle-check"></i> Verify &amp; Accredit ID
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
    openModal('Supervisor ID Verification Review', bodyHtml);
  };

  window.adminSubmitSupervisorVerificationDecision = async function(recordId, decision) {
    const remarks = document.getElementById('adminSvReviewRemarks')?.value?.trim() || '';
    if (decision === 'return' && !remarks) {
      showToast('Please enter reviewer remarks before returning for revision.', 'warning');
      return;
    }

    const verifyBtn = document.getElementById('adminSvVerifyBtn');
    const returnBtn = document.getElementById('adminSvReturnBtn');
    if (verifyBtn) verifyBtn.disabled = true;
    if (returnBtn) returnBtn.disabled = true;

    try {
      const actor = getAdminActor();
      const json = await apiRequest(buildSvAdminUrl('review'), {
        method: 'POST',
        headers: buildSvAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'review',
          verification_id: recordId,
          decision,
          remarks,
          actorUsername: actor.username,
          actorRole: actor.role,
          actorId: actor.id
        })
      });
      if (!json || !json.success) {
        throw new Error(json?.error || json?.message || 'Unable to submit verification review.');
      }
      showToast(json.data?.message || 'Verification decision saved.', 'success');
      closeModal();
      await loadAdminSupervisorVerifications();
    } catch (err) {
      showToast(err.message || 'Failed to update verification status.', 'error');
      if (verifyBtn) verifyBtn.disabled = false;
      if (returnBtn) returnBtn.disabled = false;
    }
  };

  window.adminPurgeSupervisorVerification = async function(recordId) {
    const confirmed = await openAppConfirm({
      title: 'Purge Verification Files',
      message: 'Permanently purge encrypted ID files and verification record? This cannot be undone.',
      confirmLabel: 'Purge Permanently',
      danger: true
    });
    if (!confirmed) {
      return;
    }
    try {
      const actor = getAdminActor();
      const json = await apiRequest(buildSvAdminUrl('purge'), {
        method: 'POST',
        headers: buildSvAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          action: 'purge',
          verification_id: recordId,
          actorUsername: actor.username,
          actorRole: actor.role,
          actorId: actor.id
        })
      });
      if (!json || !json.success) {
        throw new Error(json?.error || json?.message || 'Purge failed.');
      }
      showToast('Supervisor ID files purged cleanly.', 'success');
      closeModal();
      await loadAdminSupervisorVerifications();
    } catch (err) {
      showToast(err.message || 'Unable to purge verification record.', 'error');
    }
  };
}

export function renderAdminSupervisorVerificationShell() {
  setTimeout(() => {
    loadAdminSupervisorVerifications();
  }, 15);

  return `
    <div class="admin-dashboard-shell" id="adminSvShell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow"><i class="fa-solid fa-shield-halved"></i> RA 10173 Accreditation Review</p>
          <h3>Supervisor ID Verification</h3>
          <p>Inspect submitted government-issued IDs and masked BIR TINs from accredited industry supervisors before approving or returning for revision.</p>
        </div>
        <div class="admin-hero-badge">ID Review</div>
      </section>

      <div id="adminSvStatsGrid" class="admin-card-grid"></div>

      <section class="admin-panel-card" style="padding:22px;">
        <div class="asv-toolbar">
          <div class="asv-filter-group">
            <input
              id="adminSvSearchInput"
              type="search"
              class="asv-input asv-search-input"
              placeholder="Search supervisor name, username, company..."
              value="${sanitizeHTML(svAdminSearchQuery)}"
              oninput="window.adminOnSvFilterChange()"
            />
            <select
              id="adminSvStatusFilter"
              class="asv-input"
              onchange="window.adminOnSvFilterChange()"
            >
              <option value="" ${svAdminStatusFilter === '' ? 'selected' : ''}>All Statuses</option>
              <option value="submitted" ${svAdminStatusFilter === 'submitted' ? 'selected' : ''}>Submitted (For Review)</option>
              <option value="verified" ${svAdminStatusFilter === 'verified' ? 'selected' : ''}>Verified</option>
              <option value="returned" ${svAdminStatusFilter === 'returned' ? 'selected' : ''}>Returned</option>
              <option value="draft" ${svAdminStatusFilter === 'draft' ? 'selected' : ''}>Draft</option>
            </select>
          </div>
          <button type="button" class="asv-btn asv-btn-secondary" onclick="window.adminLoadSupervisorVerifications()">
            <i class="fa-solid fa-arrows-rotate"></i> Refresh
          </button>
        </div>

        <div id="adminSvTableWrap"></div>
      </section>
    </div>
  `;
}
