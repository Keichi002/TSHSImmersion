import { openModal, sanitizeHTML } from './security.js?v=20261209_v32';

/**
 * Find a journal or accomplishment report by string-normalized id, dbId, or journalId.
 */
export function findJournalById(list, targetId) {
  if (!Array.isArray(list) || targetId == null || targetId === '') return null;
  const key = String(targetId);
  return list.find((item) =>
    item && (
      String(item.id) === key ||
      (item.dbId != null && String(item.dbId) === key) ||
      (item.journalId != null && String(item.journalId) === key)
    )
  ) || null;
}

/**
 * Format a uniform reporting period label ("Day X — Date", Date, or "Daily Report").
 */
export function formatJournalPeriod(entry = {}, formatDateFn = null) {
  if (entry.period) return String(entry.period);
  const rawDay = entry.dayNumber ?? entry.day_number;
  const dayLabel = rawDay ? `Day ${rawDay}` : '';
  const rawDate = entry.date || entry.entryDate || entry.journal_date || '';
  const dateLabel = rawDate
    ? (typeof formatDateFn === 'function' ? formatDateFn(rawDate) : String(rawDate))
    : '';
  return [dayLabel, dateLabel].filter(Boolean).join(' — ') || 'Daily Learning Journal';
}

/**
 * Render the unified view-only Daily Learning Journals table shared by Teacher, Monitor, and Supervisor.
 */
export function renderAccomplishmentTable({
  cardClass = 'teacher-card',
  headerClass = 'teacher-card-header',
  tableWrapClass = 'teacher-table-wrap',
  tableClass = 'teacher-table',
  title = 'Daily Learning Journals',
  searchId,
  searchValue = '',
  onSearch = '',
  yearSelectHtml = '',
  tbodyId,
  rowClass = 'accomp-row',
  reports = [],
  onViewFnName,
  emptyText = 'No daily learning journal entries submitted yet.'
}) {
  const safeSearch = sanitizeHTML(String(searchValue || ''));
  const rowsHtml = reports.length > 0 ? reports.map((report) => {
    const safeYear = sanitizeHTML(String(report.schoolYear || '').toLowerCase());
    const safeId = sanitizeHTML(String(report.id));
    const hiddenAttr = report.visible === false ? ' style="display:none;"' : '';
    return `
      <tr class="${rowClass}" data-year="${safeYear}"${hiddenAttr}>
        <td style="white-space:nowrap;">
          <strong>${sanitizeHTML(report.studentName || 'Student')}</strong>
          <div style="font-size:13px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(report.lrn || '—')}</span></div>
        </td>
        <td style="white-space:nowrap;">${sanitizeHTML(report.period || 'Daily Learning Journal')}</td>
        <td style="max-width:360px; white-space:normal; word-break:break-word; line-height:1.45;">${sanitizeHTML(report.tasks || '—')}</td>
        <td style="white-space:nowrap;">
          <div class="teacher-actions-inline" style="display:inline-flex; align-items:center; gap:6px; flex-wrap:nowrap;">
            <button class="btn btn-secondary btn-small" type="button" onclick="${onViewFnName}('${safeId}')">View</button>
          </div>
        </td>
      </tr>
    `;
  }).join('') : `
    <tr>
      <td colspan="4" class="supervisor-empty-cell" style="text-align:center; padding:28px; color:#94a3b8;">${sanitizeHTML(emptyText)}</td>
    </tr>
  `;

  return `
    <section class="${cardClass}">
      <div class="${headerClass}" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <h4>${sanitizeHTML(title)}</h4>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <input id="${sanitizeHTML(searchId)}" class="form-input" type="text" placeholder="Search student or journal..." value="${safeSearch}" oninput="${onSearch}" style="height:36px; min-width:200px; font-size:14px;" />
          ${yearSelectHtml}
        </div>
      </div>
      <div class="${tableWrapClass}" style="overflow-x:auto;">
        <table class="${tableClass}" style="width:100%; border-collapse:collapse;">
          <thead>
            <tr>
              <th style="white-space:nowrap;">Student</th>
              <th style="white-space:nowrap;">Reporting Period</th>
              <th style="min-width:220px;">Tasks Completed</th>
              <th style="white-space:nowrap;">Actions</th>
            </tr>
          </thead>
          <tbody id="${sanitizeHTML(tbodyId)}">
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/**
 * Open the unified Daily Learning Journal detail modal (supervisor may optionally add/edit remarks; all other roles view-only).
 */
export function openAccomplishmentDetailModal(entry = {}, { backOnClick = '', photoOnClick = '', photoLabel = '', editableRemark = null } = {}) {
  const studentName = entry.studentName || 'Student';
  const lrn = entry.lrn || '—';
  const period = entry.period || 'Daily Learning Journal';
  const tasks = entry.tasks || entry.tasksCompleted || '—';
  const skills = entry.skills || entry.skillsApplied || '';
  const reflection = entry.reflection || entry.reflectiveLearning || '';
  const remarks = entry.remarks || '';
  const company = entry.company || entry.companyName || '';
  const monitorName = entry.monitorName || '';
  const hours = Number(entry.hoursRendered) || 0;
  const version = entry.version || '';

  const chips = [
    `<span class="tad-meta-chip"><i class="fa-solid fa-user-graduate" style="color:var(--c-info, #2563eb);"></i> <strong>${sanitizeHTML(studentName)}</strong></span>`,
    `<span class="tad-meta-chip"><i class="fa-solid fa-id-card" style="color:var(--c-text-muted, #64748b);"></i> LRN: <strong>${sanitizeHTML(lrn)}</strong></span>`,
    monitorName ? `<span class="tad-meta-chip"><i class="fa-solid fa-clipboard-user" style="color:var(--c-success, #16a34a);"></i> Monitor: <strong>${sanitizeHTML(monitorName)}</strong></span>` : '',
    company && company !== '—' ? `<span class="tad-meta-chip"><i class="fa-solid fa-building" style="color:var(--c-text-muted, #64748b);"></i> ${sanitizeHTML(company)}</span>` : '',
    hours > 0 ? `<span class="tad-meta-chip"><i class="fa-solid fa-clock" style="color:var(--c-success, #16a34a);"></i> <strong>${sanitizeHTML(String(hours))}h</strong> rendered</span>` : '',
    version ? `<span class="tad-meta-chip"><i class="fa-solid fa-code-branch" style="color:var(--c-text-muted, #64748b);"></i> ${sanitizeHTML(version)}</span>` : ''
  ].filter(Boolean).join('');

  const section = (icon, color, label, bodyHtml, boxClass = '') => `
    <div class="tad-section">
      <p class="tad-section-label"><i class="fa-solid ${icon}" style="color:${color};"></i> ${label}</p>
      <p class="tad-section-box${boxClass ? ' ' + boxClass : ''}">${bodyHtml}</p>
    </div>
  `;

  const remarksBlock = editableRemark ? `
    <div class="tad-section">
      <p class="tad-section-label"><i class="fa-solid fa-comment-dots" style="color:#f59e0b;"></i> Supervisor Remarks</p>
      <textarea id="journalModalRemarkInput" class="form-input" rows="3" placeholder="Write supervisor remark for this journal entry..." style="width:100%; font-size:14px; resize:vertical;">${sanitizeHTML(editableRemark.value || '')}</textarea>
    </div>
  ` : section('fa-comment-dots', '#f59e0b', 'Supervisor Remarks', sanitizeHTML(remarks || 'No supervisor remarks yet.'), 'is-remarks');

  const safeEditId = editableRemark ? sanitizeHTML(String(editableRemark.id)) : '';

  openModal(`Daily Learning Journal — ${sanitizeHTML(studentName)}`, `
    <div class="teacher-accomplishment-detail-modal">
      <div class="tad-hero">
        <div>
          <h4 class="tad-period-title">${sanitizeHTML(period)}</h4>
          <div class="tad-meta-chips">${chips}</div>
        </div>
      </div>

      ${section('fa-list-check', 'var(--c-info, #2563eb)', 'Tasks Completed', sanitizeHTML(tasks))}
      ${skills ? section('fa-screwdriver-wrench', '#10b981', 'Skills Applied', sanitizeHTML(skills), 'is-skills') : ''}
      ${reflection && reflection !== tasks ? section('fa-lightbulb', '#8b5cf6', 'Reflection &amp; Insights', sanitizeHTML(reflection), 'is-reflection') : ''}
      ${photoOnClick ? `
        <div class="tad-section">
          <p class="tad-section-label"><i class="fa-solid fa-image" style="color:#2563eb;"></i> Workplace Attachment</p>
          <div style="margin-top:4px;">
            <button class="btn btn-secondary btn-small" type="button" onclick="${photoOnClick}">
              <i class="fa-solid fa-image"></i> View Workplace Photo${photoLabel ? ` (${sanitizeHTML(photoLabel)})` : ''}
            </button>
          </div>
        </div>
      ` : ''}
      ${remarksBlock}

      <div class="tad-footer" style="${backOnClick || editableRemark ? '' : 'justify-content:flex-end;'}">
        ${backOnClick ? `<button type="button" class="btn btn-secondary" onclick="${backOnClick}" style="display:inline-flex; align-items:center; gap:6px;"><i class="fa-solid fa-arrow-left"></i> Back</button>` : ''}
        <div class="tad-footer-actions" style="display:flex; gap:8px; flex-wrap:wrap; margin-left:auto;">
          ${editableRemark ? `<button type="button" class="btn btn-primary" onclick="${editableRemark.onSaveFnName}('${safeEditId}')"><i class="fa-solid fa-paper-plane"></i> Save Remark</button>` : ''}
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        </div>
      </div>
    </div>
  `);
}
