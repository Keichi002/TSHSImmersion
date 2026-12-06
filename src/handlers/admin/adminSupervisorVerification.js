import { apiRequest, getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, showToast, sanitizeHTML } from '../../utils/security.js?v=20261205_v2';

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
    return '<span class="admin-status admin-status-pending" style="background:#dbeafe; color:#1d4ed8; border:1px solid #bfdbfe;"><i class="fa-solid fa-clock"></i> For Review</span>';
  }
  if (st === 'verified') {
    return '<span class="admin-status admin-status-active" style="background:#dcfce7; color:#15803d; border:1px solid #bbf7d0;"><i class="fa-solid fa-circle-check"></i> Verified</span>';
  }
  if (st === 'returned') {
    return '<span class="admin-status admin-status-inactive" style="background:#fee2e2; color:#b91c1c; border:1px solid #fecaca;"><i class="fa-solid fa-rotate-left"></i> Returned</span>';
  }
  return '<span class="admin-status" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;"><i class="fa-solid fa-pen"></i> Draft</span>';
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
        <div style="font-weight:700; color:#b91c1c; margin-bottom:4px;">Unable to load supervisor ID verification</div>
        <div style="font-size:13.5px; color:#64748b; margin-bottom:14px;">${sanitizeHTML(svAdminErrorMsg)}</div>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminLoadSupervisorVerifications()">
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
    <div style="overflow-x:auto;">
      <table class="admin-table" style="width:100%; border-collapse:collapse;">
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
                <div style="font-weight:700;">${sanitizeHTML(r.full_name || r.username)}</div>
                <div style="font-size:12.5px; color:#64748b;">@${sanitizeHTML(r.username || '')}${r.email ? ` &bull; ${sanitizeHTML(r.email)}` : ''}</div>
              </td>
              <td>${sanitizeHTML(r.company || 'Partner Enterprise')}</td>
              <td>
                <div style="font-weight:600;">${sanitizeHTML(r.id_type || 'Not Specified')}</div>
                <div style="font-size:12.5px; color:#64748b;">ID: ${sanitizeHTML(r.id_number_masked || '—')} &bull; TIN: ${sanitizeHTML(r.tin_masked || '—')}</div>
              </td>
              <td>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <span style="font-size:12px; padding:2px 8px; border-radius:999px; font-weight:600; ${r.has_front ? 'background:#dcfce7; color:#15803d;' : 'background:#fee2e2; color:#b91c1c;'}">
                    Front: ${r.has_front ? 'Yes' : 'No'}
                  </span>
                  <span style="font-size:12px; padding:2px 8px; border-radius:999px; font-weight:600; ${r.has_back ? 'background:#dcfce7; color:#15803d;' : 'background:#fee2e2; color:#b91c1c;'}">
                    Back: ${r.has_back ? 'Yes' : 'No'}
                  </span>
                </div>
              </td>
              <td style="font-size:13px;">${formatDateTimeLabel(r.submitted_at)}</td>
              <td>${renderSvStatusBadge(r.status)}</td>
              <td>
                <button type="button" class="admin-btn admin-btn-primary" style="padding:6px 12px; font-size:13px;" onclick="window.adminOpenSupervisorVerificationModal(${Number(r.id)})">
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
      <div style="border:1px dashed #cbd5e1; border-radius:10px; padding:18px; text-align:center; color:#64748b;">
        <i class="fa-solid fa-image" style="font-size:24px; margin-bottom:6px;"></i>
        <div style="font-weight:600;">${sanitizeHTML(label)}</div>
        <div style="font-size:12.5px;">No document uploaded</div>
      </div>
    `;
  }
  const resolved = resolveDocUrl(url);
  const isPdf = resolved.toLowerCase().includes('.pdf');
  return `
    <div style="border:1px solid #cbd5e1; border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:10px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="font-size:13.5px;">${sanitizeHTML(label)}</strong>
        <a href="${sanitizeHTML(resolved)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn-secondary" style="padding:4px 10px; font-size:12.5px; text-decoration:none;">
          <i class="fa-solid fa-up-right-from-square"></i> Open Full
        </a>
      </div>
      ${isPdf
        ? `<div style="padding:20px; text-align:center; background:#f8fafc; border-radius:8px; color:#dc2626;"><i class="fa-solid fa-file-pdf" style="font-size:32px;"></i><div style="margin-top:6px; font-size:13px; color:#334155;">PDF Document (click Open Full)</div></div>`
        : `<img src="${sanitizeHTML(resolved)}" alt="${sanitizeHTML(label)}" style="width:100%; max-height:240px; object-fit:contain; border-radius:8px; background:#0f172a10;" />`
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
      <div style="display:flex; flex-direction:column; gap:16px; max-height:76vh; overflow-y:auto; padding-right:4px;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; padding:12px 14px; border-radius:10px; border:1px solid #cbd5e1;">
          <div>
            <div style="font-size:16px; font-weight:700;">${sanitizeHTML(rec.full_name || rec.username)}</div>
            <div style="font-size:13px; color:#64748b;">@${sanitizeHTML(rec.username || '')} &bull; ${sanitizeHTML(rec.company || 'Partner Enterprise')}</div>
          </div>
          ${renderSvStatusBadge(rec.status)}
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:10px; font-size:13.5px;">
          <div><span style="color:#64748b; display:block; font-size:12px;">Date of Birth</span><strong>${sanitizeHTML(rec.date_of_birth || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">Sex / Civil Status</span><strong>${sanitizeHTML([rec.sex, rec.civil_status].filter(Boolean).join(' • ') || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">Citizenship</span><strong>${sanitizeHTML(rec.citizenship || 'Filipino')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">BIR TIN (Masked)</span><strong>${sanitizeHTML(rec.tin_masked || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">ID Type</span><strong>${sanitizeHTML(rec.id_type || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">ID Number (Masked)</span><strong>${sanitizeHTML(rec.id_number_masked || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">ID Expiry</span><strong>${rec.id_no_expiry ? 'No Expiry' : sanitizeHTML(rec.id_expiry_date || '—')}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:12px;">Issuing Authority</span><strong>${sanitizeHTML(rec.issuing_authority || '—')}</strong></div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:12px;">
          ${renderDocPreviewCard('Front of Government ID', rec.front_url)}
          ${renderDocPreviewCard('Back of Government ID', rec.back_url)}
        </div>

        <div>
          <label for="adminSvReviewRemarks" style="display:block; font-size:13.5px; font-weight:600; margin-bottom:6px;">
            Reviewer Remarks <span style="font-weight:400; color:#64748b;">(Required if returning for revision)</span>
          </label>
          <textarea id="adminSvReviewRemarks" rows="3" style="width:100%; padding:10px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px;" placeholder="Enter verification notes or reason for returning...">${sanitizeHTML(rec.reviewer_remarks || '')}</textarea>
        </div>

        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; border-top:1px solid #e2e8f0; padding-top:12px;">
          <button type="button" class="admin-btn admin-btn-secondary" style="color:#dc2626;" onclick="window.adminPurgeSupervisorVerification(${Number(rec.id)})">
            <i class="fa-solid fa-trash-can"></i> Purge ID Files
          </button>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="admin-btn admin-btn-secondary" onclick="closeModal()">Close</button>
            <button type="button" id="adminSvReturnBtn" class="admin-btn" style="background:#f59e0b; color:#ffffff; border:none;" onclick="window.adminSubmitSupervisorVerificationDecision(${Number(rec.id)}, 'return')">
              <i class="fa-solid fa-rotate-left"></i> Return for Revision
            </button>
            ${statusLower !== 'verified' ? `
              <button type="button" id="adminSvVerifyBtn" class="admin-btn admin-btn-primary" style="background:#059669; border-color:#059669;" onclick="window.adminSubmitSupervisorVerificationDecision(${Number(rec.id)}, 'verify')">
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
    if (!confirm('Permanently purge encrypted ID files and verification record? This cannot be undone.')) {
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

      <section class="admin-panel-card" style="padding:18px;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:16px;">
          <div style="display:flex; flex-wrap:wrap; gap:10px; flex:1; min-width:240px;">
            <input
              id="adminSvSearchInput"
              type="search"
              placeholder="Search supervisor name, username, company..."
              value="${sanitizeHTML(svAdminSearchQuery)}"
              oninput="window.adminOnSvFilterChange()"
              style="flex:1; min-width:200px; padding:8px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px;"
            />
            <select
              id="adminSvStatusFilter"
              onchange="window.adminOnSvFilterChange()"
              style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:14px;"
            >
              <option value="" ${svAdminStatusFilter === '' ? 'selected' : ''}>All Statuses</option>
              <option value="submitted" ${svAdminStatusFilter === 'submitted' ? 'selected' : ''}>Submitted (For Review)</option>
              <option value="verified" ${svAdminStatusFilter === 'verified' ? 'selected' : ''}>Verified</option>
              <option value="returned" ${svAdminStatusFilter === 'returned' ? 'selected' : ''}>Returned</option>
              <option value="draft" ${svAdminStatusFilter === 'draft' ? 'selected' : ''}>Draft</option>
            </select>
          </div>
          <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminLoadSupervisorVerifications()">
            <i class="fa-solid fa-arrows-rotate"></i> Refresh
          </button>
        </div>

        <div id="adminSvTableWrap"></div>
      </section>
    </div>
  `;
}
