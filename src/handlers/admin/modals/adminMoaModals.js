import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal, openAppConfirm } from '../../../utils/security.js?v=20261209_v32';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../../storage/userStorage.js?v=20261209_v33';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus, normalizeMoaStatusCode, isPartnerMoaExpired, invalidatePartnersCache } from '../../../storage/partnerStorage.js?v=20261210_v51';
import { getAllTracks, getTrackById, createTrack } from '../../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../../storage/auditStorage.js';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../../storage/academicStorage.js?v=20261208_v4';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../../storage/dtrStorage.js?v=20261208_v3';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../../storage/systemSettingsStorage.js?v=20261210_v52';
import { renderThemeSettingsCard } from '../../../utils/theme.js';
import { faIcon, resolveIconKey, avatarDataUri } from '../../../utils/icons.js';
import { escapeHtml } from '../adminTables.js?v=20261210_v52';
import {
  showToast,
  clearFormErrors,
  showFormErrors,
  openInteractiveModal,
  openConfirmModal,
  openFormModal
} from './adminBaseModals.js?v=20261210_v52';

const esc = escapeHtml;

function getUser() { return window.currentUser || null; }
function refreshDashboard() { if (typeof window.refreshAdminDashboard === 'function') window.refreshAdminDashboard(); }


window.adminOpenMoaSignatoriesModal = async function(partnerId) {
  let partners = [];
  try {
    partners = await getAllPartners();
  } catch (e) {
    partners = [];
  }

  const selectedPartnerId = partnerId || (partners.length > 0 ? (partners[0].id || 1) : 1);

  const partnerSelectOptions = (partners || []).map(p => `
    <option value="${esc(String(p.id))}" ${String(p.id) === String(selectedPartnerId) ? 'selected' : ''}>
      ${esc(p.companyName || p.name || 'Partner #' + p.id)}
    </option>
  `).join('');

  openModal('MOA Signatories &amp; Government ID Records', `
    <div style="max-width:760px; padding:4px;">
      <div style="background:rgba(30,58,95,0.06); padding:12px 14px; border-radius:8px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <label style="font-weight:700; font-size:14.5px; color:#1e293b; margin:0;">Partner Industry:</label>
          <select id="moaPartnerSelect" style="padding:6px 10px; border-radius:6px; border:1px solid #cbd5e1; font-size:14.5px; font-weight:600; background:#fff;" onchange="window.adminReloadMoaList(this.value)">
            ${partnerSelectOptions}
          </select>
        </div>
        <button type="button" class="admin-btn admin-btn-primary" onclick="window.adminShowAddSignatoryForm()" style="font-size:14px; padding:6px 12px; display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-user-plus"></i> Add Signatory
        </button>
      </div>

      <!-- Add Signatory Sub-form (Hidden initially) -->
      <div id="moaAddSignatoryBox" style="display:none; background:#ffffff; border:1.5px solid #e2e8f0; border-radius:12px; padding:18px; margin-bottom:18px; box-shadow:0 4px 16px -2px rgba(15,23,42,0.08);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
          <h5 style="margin:0; font-size:15.5px; font-weight:700; color:#1e3a5f; display:flex; align-items:center; gap:8px;">
            <i class="fa-solid fa-file-signature text-emerald-600"></i> Register Accredited Partner Signatory
          </h5>
          <span style="font-size:13.5px; color:#64748b;">Notarized Authority Record</span>
        </div>
        <form id="moaSignatoryForm" enctype="multipart/form-data" class="space-y-3">
          <input type="hidden" id="moaSignatoryPartnerId" value="${selectedPartnerId}">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Signatory Full Name *</label>
              <input type="text" id="moaSignatoryName" class="form-input" style="width:100%; height:38px; padding:0 12px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box;" placeholder="e.g. Engr. Mark L. Santos" required>
            </div>
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Position / Title *</label>
              <input type="text" id="moaPosition" class="form-input" style="width:100%; height:38px; padding:0 12px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box;" placeholder="e.g. Plant Director / HR Head" required>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Tax Identification Number (TIN)</label>
              <input type="text" id="moaTin" class="form-input" style="width:100%; height:38px; padding:0 12px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box;" placeholder="000-000-000-000">
            </div>
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Government ID Type</label>
              <select id="moaGovIdType" style="width:100%; height:38px; padding:0 10px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; background:#fff; box-sizing:border-box;">
                <option value="Philippine Passport">Philippine Passport</option>
                <option value="Driver's License">Driver's License</option>
                <option value="PhilID / National ID" selected>PhilID / National ID</option>
                <option value="SSS / UMID">SSS / UMID</option>
                <option value="PRC ID">PRC ID</option>
              </select>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Government ID Number</label>
              <input type="text" id="moaGovIdNumber" class="form-input" style="width:100%; height:38px; padding:0 12px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box;" placeholder="e.g. 1234-5678-9012-3456">
            </div>
            <div>
              <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Gov ID Scanned Document</label>
              <input type="file" id="moaGovIdFile" name="gov_id_image" accept="image/*,application/pdf" style="width:100%; font-size:13.5px; padding-top:4px;">
            </div>
          </div>
          <div>
            <label style="font-size:13.5px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">Official Business Address</label>
            <input type="text" id="moaAddress" class="form-input" style="width:100%; height:38px; padding:0 12px; font-size:14.5px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box;" placeholder="Worksite facility address">
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px; padding-top:10px; border-top:1px solid #f1f5f9;">
            <button type="button" class="user-btn-cancel" onclick="document.getElementById('moaAddSignatoryBox').style.display='none'">Cancel</button>
            <button type="submit" class="user-btn-submit" style="padding:7px 16px; font-size:14px;"><i class="fa-solid fa-floppy-disk"></i> Save Signatory</button>
          </div>
        </form>
      </div>

      <!-- Signatories List -->
      <div id="moaSignatoriesListWrap">
        <div style="text-align:center; padding:20px; color:#64748b;"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Loading signatories...</div>
      </div>

      <div style="display:flex; justify-content:flex-end; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);

  setTimeout(() => {
    window.adminReloadMoaList(selectedPartnerId);

    const form = document.getElementById('moaSignatoryForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pId = document.getElementById('moaPartnerSelect')?.value || selectedPartnerId;
        const formData = new FormData();
        formData.append('partner_id', pId);
        formData.append('signatory_name', document.getElementById('moaSignatoryName')?.value || '');
        formData.append('position', document.getElementById('moaPosition')?.value || '');
        formData.append('tin', document.getElementById('moaTin')?.value || '');
        formData.append('gov_id_type', document.getElementById('moaGovIdType')?.value || '');
        formData.append('gov_id_number', document.getElementById('moaGovIdNumber')?.value || '');
        formData.append('address', document.getElementById('moaAddress')?.value || '');

        const fileInput = document.getElementById('moaGovIdFile');
        if (fileInput && fileInput.files && fileInput.files[0]) {
          formData.append('gov_id_image', fileInput.files[0]);
        }

        try {
          const res = await fetch('api/moa.php', { method: 'POST', body: formData });
          const json = await res.json();
          if (json && json.success) {
            showToast('Signatory added successfully!', 'success');
            document.getElementById('moaAddSignatoryBox').style.display = 'none';
            form.reset();
            window.adminReloadMoaList(pId);
          } else {
            showToast('Error: ' + (json?.error || 'Failed to save'), 'error');
          }
        } catch (err) {
          showToast('Failed to save signatory: ' + err.message, 'error');
        }
      });
    }
  }, 100);
};

window.adminShowAddSignatoryForm = function() {
  const box = document.getElementById('moaAddSignatoryBox');
  if (box) {
    box.style.display = box.style.display === 'none' ? 'block' : 'none';
  }
};

window.adminReloadMoaList = async function(partnerId) {
  const wrap = document.getElementById('moaSignatoriesListWrap');
  if (!wrap) return;
  wrap.innerHTML = `<div style="text-align:center; padding:16px; color:#64748b;"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Loading signatories...</div>`;

  try {
    const res = await fetch(`api/moa.php?partner_id=${encodeURIComponent(partnerId)}`);
    const json = await res.json();
    const list = (json?.success && Array.isArray(json.data)) ? json.data : [];

    if (!list.length) {
      wrap.innerHTML = `
        <div style="padding:20px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; text-align:center; color:#64748b;">
          <i class="fa-solid fa-file-circle-exclamation" style="font-size:24px; color:#94a3b8; margin-bottom:8px; display:block;"></i>
          No signatories registered for this partner company yet. Click <strong>Add Signatory</strong> to register one with Gov ID.
        </div>
      `;
      return;
    }

    wrap.innerHTML = `
      <table class="admin-table" style="width:100%; font-size:14px; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
        <thead style="background:#f1f5f9;">
          <tr>
            <th style="padding:8px 10px; text-align:left;">Signatory Name</th>
            <th style="padding:8px 10px; text-align:left;">Position</th>
            <th style="padding:8px 10px; text-align:left;">TIN</th>
            <th style="padding:8px 10px; text-align:left;">Gov ID Type &amp; Number</th>
            <th style="padding:8px 10px; text-align:center;">ID Scanned Image</th>
            <th style="padding:8px 10px; text-align:center;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(s => `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:8px 10px; font-weight:600; color:#1e293b;">${esc(s.signatoryName)}</td>
              <td style="padding:8px 10px;">${esc(s.position || '—')}</td>
              <td style="padding:8px 10px; font-family:monospace;">${esc(s.tin || '—')}</td>
              <td style="padding:8px 10px;">
                <span class="admin-badge admin-badge-neutral">${esc(s.govIdType || 'Government ID')}</span>
                <div style="font-size:13px; color:#64748b; margin-top:2px;">${esc(s.govIdNumber || '—')}</div>
              </td>
              <td style="padding:8px 10px; text-align:center;">
                ${s.govIdImageUrl ? `
                  <a href="${esc(getApiEndpoint(s.govIdImageUrl))}" target="_blank" class="admin-btn admin-btn-secondary" style="font-size:13px; padding:3px 8px; display:inline-flex; align-items:center; gap:4px; text-decoration:none;">
                    <i class="fa-solid fa-id-card"></i> View ID
                  </a>
                ` : '<span style="color:#94a3b8; font-size:13px;">No Upload</span>'}
              </td>
              <td style="padding:8px 10px; text-align:center;">
                <button type="button" class="admin-btn admin-btn-danger" style="font-size:13px; padding:3px 8px;" onclick="window.adminDeleteMoaSignatory(${s.id}, ${partnerId})">
                  <i class="fa-solid fa-trash-can"></i>
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    wrap.innerHTML = `<div style="padding:16px; background:#fef2f2; border:1px solid #fca5a5; border-radius:8px; color:#b91c1c;">Failed to load signatories.</div>`;
  }
};

window.adminDeleteMoaSignatory = async function(id, partnerId) {
  const confirmed = await openAppConfirm({
    title: 'Delete MOA Signatory',
    message: 'Are you sure you want to delete this MOA signatory?',
    confirmLabel: 'Delete',
    danger: true
  });
  if (!confirmed) return;
  try {
    const res = await fetch(`api/moa.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const json = await res.json();
    if (json && json.success) {
      showToast('Signatory removed.', 'success');
      window.adminReloadMoaList(partnerId);
    } else {
      showToast('Error removing signatory', 'error');
    }
  } catch (e) {
    showToast('Failed to delete signatory: ' + e.message, 'error');
  }
};

function buildAdminMoaQuery(url) {
  let u = getUser() || window.__adminActiveUser || window.__capstoneCurrentUser || null;
  if (!u || !u.username) {
    try {
      u = JSON.parse(sessionStorage.getItem('user') || 'null') || u;
    } catch (e) {}
  }
  u = u || {};
  const sep = url.includes('?') ? '&' : '?';
  const qs = new URLSearchParams();
  if (u.username) qs.set('actorUsername', u.username);
  if (u.role) qs.set('actorRole', u.role);
  if (u.id || u.userId) qs.set('actorId', String(u.id || u.userId));
  const q = qs.toString();
  return getApiEndpoint(q ? `${url}${sep}${q}` : url);
}

function normalizeMoaCompanyKey(name = '') {
  return String(name || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getMoaFileExt(name = '') {
  const parts = String(name || '').trim().toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

function formatMoaFileSize(bytes = 0) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function getMoaViewButtonInfo(fileName = '') {
  const ext = getMoaFileExt(fileName);
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) {
    return { icon: 'fa-file-image', label: 'View Image' };
  }
  if (['xlsx', 'xls', 'csv'].includes(ext)) {
    return { icon: 'fa-file-excel', label: 'View Spreadsheet' };
  }
  if (['doc', 'docx'].includes(ext)) {
    return { icon: 'fa-file-word', label: 'View Document' };
  }
  if (ext === 'pdf') {
    return { icon: 'fa-file-pdf', label: 'View PDF' };
  }
  return { icon: 'fa-eye', label: 'View File' };
}

window.adminPreviewMoaFile = async function(submissionId, fileName = 'MOA File', fileUrl = '', backPartnerId = '', backCompanyName = '') {
  const displayName = String(fileName || 'Submitted MOA File');
  const ext = getMoaFileExt(displayName);
  const rawSub = String(submissionId || '').trim();
  const isPartnerFileRef = rawSub.startsWith('partner:');
  const resolvedPartnerFileId = isPartnerFileRef ? rawSub.slice(8) : '';
  const previewEndpoint = resolvedPartnerFileId
    ? `api/moa.php?action=preview&partner_id=${encodeURIComponent(resolvedPartnerFileId)}`
    : (rawSub ? `api/moa.php?action=preview&submission_id=${encodeURIComponent(rawSub)}` : '');
  const fallbackDownload = resolvedPartnerFileId
    ? `api/moa.php?action=download&partner_id=${encodeURIComponent(resolvedPartnerFileId)}`
    : (rawSub ? `api/moa.php?action=download&submission_id=${encodeURIComponent(rawSub)}` : '');
  const directUrl = fileUrl ? buildAdminMoaQuery(fileUrl) : (fallbackDownload ? buildAdminMoaQuery(fallbackDownload) : '');

  const backBtnHtml = backPartnerId || backCompanyName
    ? `<button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminViewMoaModal('${esc(String(backPartnerId || ''))}', '${esc(String(backCompanyName || ''))}')"><i class="fa-solid fa-arrow-left"></i> Back to MOA Overview</button>`
    : '';

  openInteractiveModal(`MOA Document Viewer — ${displayName}`, `
    <div class="admin-moa-preview-modal">
      <div class="admin-moa-preview-toolbar">
        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
          <i class="fa-solid ${getMoaViewButtonInfo(displayName).icon}" style="font-size:18px; color:var(--c-info, #2563eb);"></i>
          <strong style="font-size:14.5px; overflow-wrap:anywhere;">${esc(displayName)}</strong>
        </div>
        <div class="admin-moa-doc-actions">
          ${backBtnHtml}
          ${directUrl ? `<a href="${esc(directUrl)}" target="_blank" rel="noopener" class="admin-btn admin-btn-secondary"><i class="fa-solid fa-up-right-from-square"></i> Open in New Tab</a>` : ''}
          ${directUrl ? `<a href="${esc(directUrl)}" download="${esc(displayName)}" class="admin-btn admin-btn-primary"><i class="fa-solid fa-download"></i> Download</a>` : ''}
        </div>
      </div>
      <div id="adminMoaPreviewStage" class="admin-moa-preview-stage">
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:48px 16px; gap:10px; color:var(--c-text-muted, #64748b);">
          <i class="fa-solid fa-spinner fa-spin" style="font-size:26px; color:var(--c-info, #2563eb);"></i>
          <span>Loading MOA preview...</span>
        </div>
      </div>
    </div>
  `);

  const stage = document.getElementById('adminMoaPreviewStage');
  if (!stage) return;

  if (!previewEndpoint) {
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) && directUrl) {
      stage.innerHTML = `<img src="${esc(directUrl)}" alt="${esc(displayName)}" class="admin-moa-preview-img" />`;
    } else if (ext === 'pdf' && directUrl) {
      stage.innerHTML = `<iframe src="${esc(directUrl)}" title="${esc(displayName)}" class="admin-moa-preview-frame"></iframe>`;
    } else {
      stage.innerHTML = `<div style="text-align:center; padding:36px 16px; color:var(--c-text-muted, #64748b);"><p style="margin:0 0 12px;">Use Open in New Tab or Download above to inspect this file.</p></div>`;
    }
    return;
  }

  try {
    const res = await fetch(buildAdminMoaQuery(previewEndpoint), {
      credentials: 'include'
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || !json.success || !json.data) {
      throw new Error(json?.error || `HTTP ${res.status}`);
    }

    const d = json.data;
    const previewFileUrl = buildAdminMoaQuery(d.fileUrl || fileUrl || fallbackDownload);
    if (d.kind === 'image') {
      stage.innerHTML = `<img src="${esc(previewFileUrl)}" alt="${esc(displayName)}" class="admin-moa-preview-img" />`;
      return;
    }
    if (d.kind === 'pdf') {
      stage.innerHTML = `<iframe src="${esc(previewFileUrl)}" title="${esc(displayName)}" class="admin-moa-preview-frame"></iframe>`;
      return;
    }
    if (d.kind === 'spreadsheet') {
      const sheets = Array.isArray(d.sheets) ? d.sheets : [];
      if (!sheets.length) {
        stage.innerHTML = `<div style="text-align:center; padding:32px; color:var(--c-text-muted, #64748b);">No populated rows found in this spreadsheet.</div>`;
        return;
      }
      window.__adminMoaPreviewSheets = sheets;
      const renderSheetTable = (sheetIdx) => {
        const sheet = sheets[sheetIdx] || sheets[0];
        const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
        if (!rows.length) return `<p style="color:var(--c-text-muted, #64748b); margin:8px 0;">Worksheet "${esc(sheet.name)}" is empty.</p>`;
        const maxCols = Math.max(1, ...rows.map(r => (Array.isArray(r) ? r.length : 0)));
        const headerRow = rows[0] || [];
        const bodyRows = rows.slice(1);
        return `
          <div style="font-size:12.5px; color:var(--c-text-muted, #64748b); margin-bottom:8px;">
            Showing ${rows.length} of ${sheet.totalRows || rows.length} row(s) in <strong>${esc(sheet.name)}</strong>
          </div>
          <div class="admin-moa-xlsx-table-wrap">
            <table class="admin-moa-xlsx-table">
              <thead>
                <tr>
                  <th style="width:40px; text-align:center;">#</th>
                  ${Array.from({ length: maxCols }, (_, ci) => `<th>${esc(String(headerRow[ci] ?? `Col ${ci + 1}`))}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${bodyRows.length ? bodyRows.map((row, ri) => `
                  <tr>
                    <td style="text-align:center; color:var(--c-text-muted, #64748b);">${ri + 2}</td>
                    ${Array.from({ length: maxCols }, (_, ci) => `<td>${esc(String((Array.isArray(row) ? row[ci] : '') ?? ''))}</td>`).join('')}
                  </tr>
                `).join('') : `<tr><td colspan="${maxCols + 1}" style="text-align:center; color:var(--c-text-muted, #64748b);">Header row only</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      };
      stage.innerHTML = `
        ${sheets.length > 1 ? `
          <div class="admin-moa-sheet-tabs">
            ${sheets.map((sh, idx) => `<button type="button" class="admin-moa-sheet-tab ${idx === 0 ? 'is-active' : ''}" data-sheet-idx="${idx}">${esc(sh.name || `Sheet ${idx + 1}`)}</button>`).join('')}
          </div>
        ` : ''}
        <div id="adminMoaSheetContent">${renderSheetTable(0)}</div>
      `;
      stage.querySelectorAll('.admin-moa-sheet-tab').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          stage.querySelectorAll('.admin-moa-sheet-tab').forEach(b => b.classList.remove('is-active'));
          tabBtn.classList.add('is-active');
          const idx = Number(tabBtn.getAttribute('data-sheet-idx') || 0);
          const cont = document.getElementById('adminMoaSheetContent');
          if (cont) cont.innerHTML = renderSheetTable(idx);
        });
      });
      return;
    }
    if (d.kind === 'docx') {
      const paras = Array.isArray(d.paragraphs) ? d.paragraphs : [];
      stage.innerHTML = `
        <div class="admin-moa-docx-reader">
          ${paras.length
            ? paras.map(p => `<p>${esc(p)}</p>`).join('')
            : '<p style="color:var(--c-text-muted, #64748b);">No readable text paragraphs found in this document. Use Download above to open the full formatted file.</p>'}
        </div>
      `;
      return;
    }
    stage.innerHTML = `
      <div style="text-align:center; padding:42px 18px; color:var(--c-text-muted, #64748b);">
        <i class="fa-solid fa-file-lines" style="font-size:36px; margin-bottom:10px; display:block; color:var(--c-info, #2563eb);"></i>
        <p style="margin:0 0 14px; font-size:14.5px;">${esc(d.message || 'Inline preview unavailable for this file format.')}</p>
        <a href="${esc(previewFileUrl)}" download="${esc(displayName)}" class="admin-btn admin-btn-primary"><i class="fa-solid fa-download"></i> Download ${esc(displayName)}</a>
      </div>
    `;
  } catch (err) {
    stage.innerHTML = `
      <div style="text-align:center; padding:42px 18px; color:#dc2626;">
        <i class="fa-solid fa-circle-exclamation" style="font-size:32px; margin-bottom:10px; display:block;"></i>
        <p style="margin:0 0 14px; font-size:14.5px;">Unable to load inline preview (${esc(err?.message || 'Error')}).</p>
        ${directUrl ? `<a href="${esc(directUrl)}" download="${esc(displayName)}" class="admin-btn admin-btn-primary"><i class="fa-solid fa-download"></i> Download File Instead</a>` : ''}
      </div>
    `;
  }
};

window.adminViewMoaModal = async function(partnerId, companyName) {
  let partner = null;
  try {
    partner = await getPartnerById(partnerId);
  } catch (e) {
    partner = null;
  }

  if (!partner) {
    try {
      const all = await getAllPartners(null, true);
      const normTarget = normalizeMoaCompanyKey(companyName);
      partner = all.find(p => String(p.id) === String(partnerId) || (p.companyName && normTarget && normalizeMoaCompanyKey(p.companyName) === normTarget));
    } catch (e) {}
  }

  const name = partner?.companyName || companyName || 'Partner Industry';
  const sector = partner?.industrySector || partner?.industryType || 'Enterprise / Commercial';
  const address = partner?.address || 'Tagoloan, Misamis Oriental';
  const contactPerson = partner?.contactPerson || 'N/A';
  const contactNumber = partner?.contactNumber || 'N/A';
  const email = partner?.email || 'N/A';
  const slotsTotal = partner?.slotsAvailable ?? 10;
  const slotsTaken = partner?.slotsTaken ?? 0;
  const slotsRem = Math.max(0, slotsTotal - slotsTaken);
  const dateSigned = partner?.dateSigned || 'Not recorded';
  const expirationDate = partner?.expirationDate || 'Not recorded';
  const isExpired = isPartnerMoaExpired(partner?.expirationDate);
  const statusLabel = isExpired ? 'Expired' : 'Active';
  const badgeCls = isExpired ? 'admin-badge-danger' : 'admin-badge-success';

  let partnerSubmissions = [];
  try {
    const subRes = await fetch(buildAdminMoaQuery('api/moa.php?action=submissions'), { credentials: 'include' });
    const subJson = await subRes.json().catch(() => null);
    const allSubs = Array.isArray(subJson?.data?.submissions) ? subJson.data.submissions : [];
    const availComps = Array.isArray(subJson?.data?.availableCompanies) ? subJson.data.availableCompanies : [];
    const targetPid = Number(partner?.id || partnerId || 0);
    const targetNameNorm = normalizeMoaCompanyKey(name);
    if ((!partner || !partner.moaFileUrl) && availComps.length > 0) {
      const matchedPartner = availComps.find((c) => {
        const cPid = Number(c.id || 0);
        const cComp = normalizeMoaCompanyKey(c.companyName || c.name || '');
        return (targetPid > 0 && cPid === targetPid) || (targetNameNorm && cComp === targetNameNorm);
      });
      if (matchedPartner) {
        partner = { ...(partner || {}), ...matchedPartner };
      }
    }
    const resolvedTargetPid = Number(partner?.id || targetPid || 0);
    partnerSubmissions = allSubs.filter((sub) => {
      const sPid = Number(sub.partnerId || 0);
      const sComp = normalizeMoaCompanyKey(sub.companyName || '');
      return (resolvedTargetPid > 0 && sPid === resolvedTargetPid) || (targetNameNorm && sComp === targetNameNorm);
    });
  } catch (e) {
    partnerSubmissions = [];
  }

  const uploadedDocsHtml = (() => {
    const items = [];
    const resolvedPid = Number(partner?.id || partnerId || 0);
    if (partner?.moaFileUrl) {
      items.push({
        id: resolvedPid > 0 ? `partner:${resolvedPid}` : null,
        title: 'Partner Contract Document (MOA)',
        fileName: partner.moaFileName || 'Contract.pdf',
        fileUrl: partner.moaFileUrl,
        fileSize: Number(partner.moaFileSize || 0),
        senderName: 'Administrator / Partner Record',
        status: statusLabel,
        createdAt: dateSigned
      });
    }
    partnerSubmissions.forEach((sub) => {
      items.push(sub);
    });

    const uploadControlHtml = resolvedPid > 0 ? `
      <div style="margin-top:12px; padding-top:12px; border-top:1px dashed var(--c-border, #cbd5e1); display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:210px;">
          <input type="file" id="adminDirectMoaUploadInput" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp" style="font-size:13px; max-width:100%;" />
        </div>
        <button type="button" id="adminDirectMoaUploadBtn" class="admin-btn admin-btn-secondary" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-upload"></i> ${partner?.moaFileUrl ? 'Replace MOA File' : 'Upload MOA File'}
        </button>
      </div>
    ` : '';

    if (!items.length) {
      return `
        <div class="admin-moa-docs-card">
          <div class="admin-panel-head" style="margin-bottom:8px;">
            <strong>Submitted MOA Documents</strong>
            <span class="admin-pill">0 files</span>
          </div>
          <p style="margin:0; font-size:13.5px; color:var(--c-text-muted, #64748b); font-style:italic;">
            No uploaded MOA file submitted for this partner company yet.
          </p>
          ${uploadControlHtml}
        </div>
      `;
    }
    return `
      <div class="admin-moa-docs-card">
        <div class="admin-panel-head" style="margin-bottom:10px;">
          <strong>Submitted MOA Documents</strong>
          <span class="admin-pill">${items.length} ${items.length === 1 ? 'document' : 'documents'}</span>
        </div>
        <div class="admin-moa-docs-list">
          ${items.map((sub) => {
            const hasFile = Boolean(sub.fileUrl || sub.fileName);
            const fName = sub.fileName || `${sub.title || 'MOA_Document'}.pdf`;
            const viewMeta = getMoaViewButtonInfo(fName);
            const sizeLabel = formatMoaFileSize(sub.fileSize);
            const downloadHref = sub.fileUrl ? buildAdminMoaQuery(sub.fileUrl) : '';
            const safeSubId = esc(String(sub.id || ''));
            const safeFname = esc(fName).replace(/'/g, '&#39;');
            const safeUrl = esc(String(sub.fileUrl || '')).replace(/'/g, '&#39;');
            const safeBackPid = esc(String(partner?.id || partnerId || '')).replace(/'/g, '&#39;');
            const safeBackName = esc(String(name || '')).replace(/'/g, '&#39;');
            const subDate = sub.createdAt ? String(sub.createdAt).split(' ')[0] : '';
            const stLower = String(sub.status || '').toLowerCase();
            const isReceivedOrActive = stLower === 'received' || stLower === 'active';
            const badgeText = stLower === 'received' ? 'Received' : (stLower === 'active' ? 'On File' : (stLower === 'expired' ? 'Expired' : 'Sent'));
            return `
              <div class="admin-moa-doc-item">
                <div class="admin-moa-doc-info">
                  <div class="admin-moa-doc-icon"><i class="fa-solid ${hasFile ? viewMeta.icon : 'fa-file-contract'}"></i></div>
                  <div style="min-width:0;">
                    <strong style="display:block; font-size:14.5px; color:var(--c-text, #0f172a);">${esc(sub.title || 'Memorandum of Agreement')}</strong>
                    <div style="font-size:12.5px; color:var(--c-text-muted, #64748b); margin-top:2px;">
                      <span>From: <strong>${esc(sub.senderName || sub.senderUsername || 'Coordinator')}</strong></span>
                      ${subDate ? ` &bull; <span>${esc(subDate)}</span>` : ''}
                      &bull; <span class="admin-badge ${isReceivedOrActive ? 'admin-badge-success' : 'admin-badge-info'}" style="font-size:11.5px; padding:2px 7px;">${esc(badgeText)}</span>
                    </div>
                    ${hasFile ? `
                      <div style="font-size:12.5px; color:var(--c-info, #2563eb); margin-top:4px; overflow-wrap:anywhere;">
                        <i class="fa-solid fa-paperclip"></i> ${esc(fName)}${sizeLabel ? ` (${esc(sizeLabel)})` : ''}
                      </div>
                    ` : '<div style="font-size:12px; color:var(--c-text-muted, #94a3b8); margin-top:4px;">Notice sent without file attachment</div>'}
                  </div>
                </div>
                <div class="admin-moa-doc-actions">
                  ${hasFile ? `
                    <button type="button" class="admin-btn admin-btn-primary" onclick="window.adminPreviewMoaFile('${safeSubId}', '${safeFname}', '${safeUrl}', '${safeBackPid}', '${safeBackName}')">
                      <i class="fa-solid ${viewMeta.icon}"></i> ${esc(viewMeta.label)}
                    </button>
                    ${downloadHref ? `<a href="${esc(downloadHref)}" download="${esc(fName)}" class="admin-btn admin-btn-secondary" title="Download ${esc(fName)}"><i class="fa-solid fa-download"></i></a>` : ''}
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${uploadControlHtml}
      </div>
    `;
  })();

  const content = `
    <div class="admin-moa-modal">
      ${isExpired ? `
        <div style="background: #fef2f2; border: 1px solid #f87171; border-radius: 8px; padding: 12px 16px; color: #991b1b; display: flex; align-items: flex-start; gap: 12px;">
          <i class="fa-solid fa-triangle-exclamation" style="font-size: 20px; color: #dc2626; margin-top: 2px;"></i>
          <div>
            <strong style="font-size: 15px; display: block;">Memorandum of Agreement Expired</strong>
            <p style="margin: 2px 0 0; font-size: 13.5px; line-height: 1.4; color: #b91c1c;">
              This partner company's MOA is expired. System policy currently <strong>blocks all new student deployments and transfer requests</strong> to this company until renewed.
            </p>
          </div>
        </div>
      ` : ''}

      <div style="background: var(--c-surface-alt, #f8fafc); border: 1px solid var(--c-border, #e2e8f0); border-radius: 12px; padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; gap:10px;">
          <div>
            <h4 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--c-text, #0f172a);">${esc(name)}</h4>
            <span style="font-size: 13.5px; color: var(--c-text-muted, #64748b);"><i class="fa-solid fa-industry"></i> ${esc(sector)}</span>
          </div>
          <span class="admin-badge ${badgeCls}" style="font-size: 13.5px; font-weight: 700; padding: 4px 10px;">
            ${esc(statusLabel)}
          </span>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; font-size: 14px; border-top: 1px solid var(--c-border, #e2e8f0); padding-top: 12px;">
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">Company Address</span>
            <strong style="color: var(--c-text, #1e293b);">${esc(address)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">Focal Contact Person</span>
            <strong style="color: var(--c-text, #1e293b);">${esc(contactPerson)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">Contact Number</span>
            <strong style="color: var(--c-text, #1e293b);">${esc(contactNumber)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">Official Email</span>
            <strong style="color: var(--c-text, #1e293b);">${esc(email)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">MOA Date Signed</span>
            <strong style="color: var(--c-text, #1e293b);">${esc(dateSigned)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">MOA Expiration Date</span>
            <strong style="color: ${isExpired ? '#dc2626' : 'var(--c-text, #1e293b)'};">${esc(expirationDate)}</strong>
          </div>
          <div>
            <span style="color: var(--c-text-muted, #64748b); font-size: 13px; display: block;">Slot Capacity &amp; Allocation</span>
            <strong style="color: var(--c-text, #1e293b);">${slotsTaken} / ${slotsTotal} slots deployed (${slotsRem} open)</strong>
          </div>
        </div>
      </div>

      ${uploadedDocsHtml}

      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <button type="button" class="admin-btn admin-btn-secondary" onclick="window.adminOpenMoaSignatoriesModal(${partner?.id || partnerId})" style="display: inline-flex; align-items: center; gap: 6px;">
          <i class="fa-solid fa-users-viewfinder"></i> Manage Signatories &amp; IDs
        </button>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="admin-btn admin-btn-primary" onclick="window.showManagePartner ? window.showManagePartner(${partner?.id || partnerId}, '${esc(name)}') : null" style="display: inline-flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-pen-to-square"></i> Edit MOA Dates
          </button>
          <button type="button" class="admin-btn admin-btn-secondary" data-admin-cancel-modal onclick="closeModal()">Close</button>
        </div>
      </div>
    </div>
  `;

  openInteractiveModal(`MOA Overview — ${name}`, content, () => {
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
    const uploadBtn = document.getElementById('adminDirectMoaUploadBtn');
    const fileInput = document.getElementById('adminDirectMoaUploadInput');
    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener('click', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) {
          showToast('Please select a MOA document file to upload.', 'warning');
          return;
        }
        if (file.size > 10 * 1024 * 1024) {
          showToast('MOA document file must be 10 MB or smaller.', 'warning');
          return;
        }
        const resolvedPid = Number(partner?.id || partnerId || 0);
        if (resolvedPid <= 0) {
          showToast('Unable to identify partner company record for upload.', 'error');
          return;
        }
        let u = getUser() || window.__adminActiveUser || window.__capstoneCurrentUser || null;
        if (!u || !u.username) {
          try {
            u = JSON.parse(sessionStorage.getItem('user') || 'null') || u;
          } catch (e) {}
        }
        const originalHtml = uploadBtn.innerHTML;
        uploadBtn.disabled = true;
        uploadBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
        try {
          const fd = new FormData();
          fd.append('partner_id', String(resolvedPid));
          fd.append('company_name', name);
          fd.append('moa_file', file);
          if (u?.username) fd.append('actorUsername', u.username);
          if (u?.role) fd.append('actorRole', u.role);
          if (u?.id || u?.userId) fd.append('actorId', String(u.id || u.userId));

          const upRes = await fetch(buildAdminMoaQuery('api/moa.php?action=upload_partner_moa'), {
            method: 'POST',
            credentials: 'include',
            body: fd
          });
          const upJson = await upRes.json().catch(() => null);
          if (!upRes.ok || !upJson || !upJson.success) {
            throw new Error(upJson?.error || 'Failed to upload MOA contract document.');
          }
          invalidatePartnersCache();
          showToast('MOA contract document uploaded successfully.', 'success');
          refreshDashboard();
          window.adminViewMoaModal(resolvedPid, name);
        } catch (err) {
          uploadBtn.disabled = false;
          uploadBtn.innerHTML = originalHtml;
          showToast(err?.message || 'Failed to upload MOA contract document.', 'error');
        }
      });
    }
  });
};

let partnerStudentsModalRequestSeq = 0;

window.adminViewPartnerStudentsModal = async function(partnerId, companyName) {
  const reqSeq = ++partnerStudentsModalRequestSeq;
  const initialName = String(companyName || 'Partner Company').trim() || 'Partner Company';

  const loadingHtml = `
    <div class="partner-students-modal" style="padding: 4px;">
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 44px 16px; gap: 12px; color: #64748b;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 24px; color: #182f4c;"></i>
        <div style="font-size: 15px; font-weight: 600; color: #334155;">Loading students assigned to ${esc(initialName)}...</div>
      </div>
    </div>
  `;

  openInteractiveModal(`Assigned Students — ${initialName}`, loadingHtml);

  let partner = null;
  try {
    if (partnerId) {
      partner = await getPartnerById(partnerId);
    }
  } catch (e) {
    partner = null;
  }

  if (!partner) {
    try {
      const allPartners = await getAllPartners();
      const normInitial = initialName.toLowerCase();
      partner = (allPartners || []).find(p =>
        (partnerId && String(p.id) === String(partnerId)) ||
        (String(p.companyName || p.company_name || '').trim().toLowerCase() === normInitial)
      ) || null;
    } catch (e) {
      partner = null;
    }
  }

  const resolvedPartnerId = partner?.id ?? partnerId ?? '';
  const resolvedName = String(partner?.companyName || partner?.company_name || initialName).trim() || initialName;
  const normTargetName = resolvedName.toLowerCase();
  const sector = partner?.industrySector || partner?.industry_sector || partner?.industryType || 'Partner Industry';
  const address = partner?.worksiteAddress || partner?.address || 'Tagoloan, Misamis Oriental';
  const contactPerson = String(partner?.contactPerson || partner?.contact_person || '').trim();
  const slotsTotal = Number(partner?.slotsAvailable ?? partner?.slots_available ?? 0) || 0;
  const isExpired = isPartnerMoaExpired(partner?.expirationDate);
  const statusLabel = isExpired ? 'Expired MOA' : 'Active MOA';
  const statusBadgeCls = isExpired ? 'admin-badge-danger' : 'admin-badge-success';

  let students = [];
  let fetchFailed = false;

  try {
    const res = await apiRequest(`api/students.php?company=${encodeURIComponent(resolvedName)}&_t=${Date.now()}`);
    if (res && res.success && Array.isArray(res.data)) {
      students = res.data.filter(s => {
        const sCompany = String(s.company_assignment || s.companyAssignment || '').trim().toLowerCase();
        if (sCompany && !['not assigned', 'unassigned', 'none', 'null'].includes(sCompany)) {
          return sCompany === normTargetName;
        }
        const sPartnerId = s.partner_id ?? s.partnerId ?? '';
        return resolvedPartnerId !== '' && sPartnerId !== '' && String(sPartnerId) === String(resolvedPartnerId);
      });
    } else {
      fetchFailed = true;
    }
  } catch (e) {
    fetchFailed = true;
  }

  if (fetchFailed) {
    try {
      const allUsers = await getAllUsers();
      students = (allUsers || [])
        .filter(u => {
          const role = String(u.role || '').toLowerCase();
          const comp = String(u.companyAssignment || u.company_assignment || u.company || '').trim().toLowerCase();
          return role === 'student' && comp === normTargetName;
        })
        .map(u => ({
          id: u.id,
          full_name: u.fullName || u.full_name || u.name || 'Student',
          lrn: u.lrn || '',
          strand: u.strand || u.track || '',
          track: u.track || u.strand || '',
          section: u.section || u.sectionAssignment || '',
          supervisor_name: u.supervisorName || u.supervisor_name || '',
          teacher_name: u.teacherName || u.teacher_name || '',
          photo: u.photo || '',
          status: u.status || 'active'
        }));
      fetchFailed = false;
    } catch (e) {}
  }

  if (reqSeq !== partnerStudentsModalRequestSeq) return;
  const modalEl = document.getElementById('modal');
  if (modalEl && modalEl.classList.contains('hidden')) return;

  students.sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));

  const assignedCount = students.length;
  const slotSummary = slotsTotal > 0
    ? `${assignedCount} / ${slotsTotal} Slots Occupied`
    : `${assignedCount} ${assignedCount === 1 ? 'Student' : 'Students'} Assigned`;

  const renderStudentRows = (list) => list.map((s) => {
    const fullName = String(s.full_name || s.fullName || s.name || 'Unnamed Student').trim();
    const initials = fullName.split(/\s+/).filter(Boolean).map(p => p[0]).join('').substring(0, 2).toUpperCase() || 'ST';
    const lrn = String(s.lrn || '').trim() || '—';
    const strand = String(s.strand || s.track || '').trim() || 'Unassigned';
    const section = String(s.section || '').trim();
    const strandSectionText = section ? `${strand} • ${section}` : strand;
    const rawSupervisor = String(s.supervisor_name || s.supervisorName || '').trim();
    const supervisorDisplay = rawSupervisor
      ? `<span style="font-weight: 600; color: #1e293b;"><i class="fa-solid fa-user-tie" style="font-size: 13px; color: #0f766e; margin-right: 5px;"></i>${esc(rawSupervisor)}</span>`
      : (contactPerson
        ? `<span style="color: #475569;"><i class="fa-regular fa-user" style="font-size: 13px; color: #64748b; margin-right: 5px;"></i>${esc(contactPerson)} <span style="font-size: 12.5px; color: #94a3b8;">(Company Focal)</span></span>`
        : `<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>`);
    const teacherName = String(s.teacher_name || s.teacherName || '').trim();
    const photo = String(s.photo || '').trim();
    const hasPhoto = photo && (!photo.startsWith('data:image') || photo.length >= 100);
    const avatarHtml = hasPhoto
      ? `<div class="table-user-avatar" style="padding:0; overflow:hidden; flex-shrink:0;"><img src="${esc(photo)}" alt="${esc(fullName)}" data-initials="${esc(initials)}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" onerror="this.parentElement.textContent=this.dataset.initials||'ST'; this.parentElement.style.padding='';" /></div>`
      : `<div class="table-user-avatar" style="flex-shrink:0;">${esc(initials)}</div>`;
    const rawStatus = String(s.status || s.placement_status || 'Active').trim();
    const statusText = rawStatus ? (rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase()) : 'Active';
    const statusLower = statusText.toLowerCase();
    const rowBadgeCls = (statusLower.includes('active') || statusLower.includes('assigned') || statusLower.includes('completed'))
      ? 'admin-badge-success'
      : (statusLower.includes('pending') ? 'admin-badge-warning' : 'admin-badge-neutral');

    const searchIndex = `${fullName} ${lrn} ${strand} ${section} ${rawSupervisor || contactPerson} ${teacherName}`.toLowerCase();

    return `
      <tr class="partner-student-item-row" data-search="${esc(searchIndex)}">
        <td>
          <div class="table-user-name-cell">
            ${avatarHtml}
            <div>
              <strong class="user-display-name">${esc(fullName)}</strong>
              ${teacherName ? `<span style="display:block; font-size:13px; color:#64748b; margin-top:2px;"><i class="fa-solid fa-chalkboard-user" style="font-size:12px; color:#64748b;"></i> Adviser: ${esc(teacherName)}</span>` : ''}
            </div>
          </div>
        </td>
        <td>
          <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13.5px; font-weight: 600; color: #1e293b; background: #f1f5f9; padding: 3px 8px; border-radius: 6px; display: inline-block; white-space: nowrap;">
            ${esc(lrn)}
          </span>
        </td>
        <td>
          <span class="acad-strand-badge" style="white-space: nowrap;">
            <i class="fa-solid fa-graduation-cap" style="font-size: 12px; color: #182f4c;"></i> ${esc(strandSectionText)}
          </span>
        </td>
        <td>${supervisorDisplay}</td>
        <td><span class="admin-badge ${rowBadgeCls}">${esc(statusText)}</span></td>
      </tr>
    `;
  }).join('');

  const content = `
    <div class="partner-students-modal" style="padding: 2px;">
      <div class="partner-students-summary" style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div style="display: flex; align-items: center; gap: 12px; min-width: 220px;">
          <div class="table-user-avatar" style="width: 42px; height: 42px; font-size: 16px; background: linear-gradient(135deg, #182f4c 0%, #152a45 100%); color: #fff; flex-shrink: 0;">
            <i class="fa-regular fa-building"></i>
          </div>
          <div>
            <h4 style="margin: 0; font-size: 16px; font-weight: 700; color: #0f172a;">${esc(resolvedName)}</h4>
            <div style="font-size: 13.5px; color: #64748b; margin-top: 2px; display: flex; flex-wrap: wrap; gap: 10px;">
              <span><i class="fa-solid fa-industry" style="margin-right: 4px;"></i>${esc(sector)}</span>
              <span><i class="fa-solid fa-location-dot" style="margin-right: 4px;"></i>${esc(address)}</span>
            </div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="acad-hours-badge" style="font-size: 13.5px; font-weight: 700; padding: 5px 10px;">
            <i class="fa-solid fa-users" style="color: #182f4c; margin-right: 4px;"></i> ${esc(slotSummary)}
          </span>
          <span class="admin-badge ${statusBadgeCls}" style="font-size: 13.5px; font-weight: 700; padding: 5px 10px;">
            ${esc(statusLabel)}
          </span>
        </div>
      </div>

      ${students.length > 0 ? `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;">
          <div style="position: relative; flex: 1; min-width: 220px; max-width: 380px;">
            <i class="fa-solid fa-magnifying-glass" style="position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 13.5px; pointer-events: none;"></i>
            <input id="partnerStudentsSearchInput" type="search" placeholder="Filter by name, LRN, strand, section, or supervisor..." style="width: 100%; padding: 7px 12px 7px 32px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; color: #1e293b; background: #fff; box-sizing: border-box;" />
          </div>
          <span id="partnerStudentsCountLabel" style="font-size: 13.5px; color: #64748b; font-weight: 600;">
            Showing ${assignedCount} of ${assignedCount} assigned ${assignedCount === 1 ? 'student' : 'students'}
          </span>
        </div>

        <div class="admin-table-wrap" style="border: 1px solid #e2e8f0; border-radius: 10px; overflow-x: auto; max-height: 52vh; overflow-y: auto; margin-bottom: 14px;">
          <table style="width: 100%; min-width: 640px;">
            <thead>
              <tr>
                <th>Student Intern</th>
                <th>LRN</th>
                <th>Strand &amp; Section</th>
                <th>Workplace Supervisor</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="partnerStudentsTableBody">
              ${renderStudentRows(students)}
            </tbody>
          </table>
          <div id="partnerStudentsNoMatch" style="display: none; padding: 28px 16px; text-align: center; color: #64748b; font-size: 14.5px;">
            No matching students found for your search.
          </div>
        </div>
      ` : `
        <div style="border: 1px dashed #cbd5e1; border-radius: 10px; padding: 36px 20px; text-align: center; background: #f8fafc; margin-bottom: 14px;">
          <div style="width: 48px; height: 48px; border-radius: 50%; background: #e2e8f0; color: #475569; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; margin-bottom: 10px;">
            <i class="fa-solid fa-user-graduate"></i>
          </div>
          <h4 style="margin: 0 0 6px; font-size: 15.5px; font-weight: 700; color: #1e293b;">No Students Currently Assigned</h4>
          <p style="margin: 0; font-size: 14px; color: #64748b; max-width: 420px; margin-inline: auto; line-height: 1.5;">
            There are currently no student interns deployed to <strong>${esc(resolvedName)}</strong>. Once students are assigned to this partner company, their LRN, strand &amp; section, and workplace supervisor will appear here.
          </p>
        </div>
      `}

      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <button type="button" class="admin-btn admin-btn-secondary" data-partner-id="${esc(String(resolvedPartnerId))}" data-company-name="${esc(resolvedName)}" onclick="window.adminViewMoaModal && window.adminViewMoaModal(this.dataset.partnerId, this.dataset.companyName)" style="display: inline-flex; align-items: center; gap: 6px;">
          <i class="fa-solid fa-file-contract"></i> View MOA Details
        </button>
        <button type="button" class="admin-btn admin-btn-primary" data-admin-cancel-modal onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openInteractiveModal(`Assigned Students — ${resolvedName}`, content, () => {
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));
    const searchInput = document.getElementById('partnerStudentsSearchInput');
    const tbody = document.getElementById('partnerStudentsTableBody');
    const countLabel = document.getElementById('partnerStudentsCountLabel');
    const noMatchEl = document.getElementById('partnerStudentsNoMatch');
    if (searchInput && tbody) {
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim().toLowerCase();
        const rows = Array.from(tbody.querySelectorAll('.partner-student-item-row'));
        let visible = 0;
        rows.forEach((tr) => {
          const hay = tr.getAttribute('data-search') || '';
          const match = !q || hay.includes(q);
          tr.style.display = match ? '' : 'none';
          if (match) visible++;
        });
        if (countLabel) {
          countLabel.textContent = `Showing ${visible} of ${rows.length} assigned ${rows.length === 1 ? 'student' : 'students'}`;
        }
        if (noMatchEl) {
          noMatchEl.style.display = visible === 0 ? 'block' : 'none';
        }
      });
    }
  });
};

export function initAdminMoaModals() {
  
}

