import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';
import {
  getTeacherJournals,
  saveTeacherJournal,
  getTeacherAccomplishments,
  saveTeacherAccomplishment,
  getTeacherAdvisoryStudentNames
} from '../teacherData.js?v=20261210_v51';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherDailyJournals(currentUser, sectionData) {
  const journals = getTeacherJournals();
  const activeView = window.__teacherJournalView || 'pending';

  const pending = journals.filter(j => j.status === 'pending' || !j.status);
  const approved = journals.filter(j => j.status === 'approved');
  const returned = journals.filter(j => j.status === 'returned');

  const tabs = [
    { id: 'pending', label: `Pending Review (${pending.length})` },
    { id: 'approved', label: `Approved (${approved.length})` },
    { id: 'returned', label: `Returned (${returned.length})` }
  ];

  const tabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
      ${tabs.map(t => `
        <button type="button" onclick="window.teacherSetJournalView('${t.id}')"
          style="padding:8px 16px;border-radius:20px;border:1.5px solid ${activeView === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeView === t.id ? '#2563eb' : '#fff'};
            color:${activeView === t.id ? '#fff' : '#374151'};
            font-weight:${activeView === t.id ? '700' : '500'};font-size:13px;cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const renderJournalTable = (rows) => {
    if (!rows.length) return `<div style="text-align:center;padding:32px;color:#94a3b8;">No journal entries in this category.</div>`;
    return `
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${rows.map(j => `
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;">
              <div>
                <strong style="font-size:14px;color:#0f172a;">${sanitizeHTML(j.studentName || '—')}</strong>
                <span style="margin-left:8px;font-size:11px;color:#64748b;">${sanitizeHTML(j.date || '')}</span>
                <p style="margin:4px 0;font-size:13px;color:#374151;"><strong>Company:</strong> ${sanitizeHTML(j.companyName || '—')}</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                ${j.status === 'pending' || !j.status ? `
                  <button type="button" class="btn btn-small btn-primary" style="font-size:11px;"
                    onclick="window.teacherApproveJournal('${j.id}')">Approve</button>
                  <button type="button" class="btn btn-small" style="font-size:11px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca;"
                    onclick="window.teacherReturnJournal('${j.id}')">Return</button>
                ` : j.status === 'approved' ? `
                  <span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:3px 10px;border-radius:99px;font-size:11px;">Approved</span>
                ` : `
                  <span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:3px 10px;border-radius:99px;font-size:11px;">Returned</span>
                `}
              </div>
            </div>
            <div style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div style="background:#fff;border-radius:6px;padding:10px;border:1px solid #e2e8f0;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">Tasks Completed</p>
                <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(j.tasksCompleted || '—')}</p>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;border:1px solid #e2e8f0;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">Skills Applied</p>
                <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(j.skillsApplied || '—')}</p>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;border:1px solid #e2e8f0;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">Reflection</p>
                <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(j.reflection || '—')}</p>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;border:1px solid #e2e8f0;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">Supervisor Remarks</p>
                <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(j.supervisorRemarks || '—')}</p>
              </div>
            </div>
            ${j.teacherRemarks ? `
              <div style="margin-top:8px;background:#eff6ff;border-radius:6px;padding:10px;border:1px solid #bfdbfe;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#2563eb;text-transform:uppercase;">Teacher Remarks</p>
                <p style="margin:0;font-size:13px;color:#1e40af;">${sanitizeHTML(j.teacherRemarks)}</p>
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  };

  let activeRows;
  if (activeView === 'pending') activeRows = pending;
  else if (activeView === 'approved') activeRows = approved;
  else activeRows = returned;

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Pending Review', value: String(pending.length), detail: 'Awaiting feedback', icon: 'clock', tone: pending.length > 0 ? 'warning' : 'success' })}
        ${renderMetricCard({ label: 'Approved', value: String(approved.length), detail: 'Verified journals', icon: 'circle-check', tone: 'success' })}
        ${renderMetricCard({ label: 'Returned', value: String(returned.length), detail: 'Needs revision', icon: 'rotate-left', tone: 'danger' })}
        ${renderMetricCard({ label: 'Total Entries', value: String(journals.length), detail: 'All journal entries', icon: 'book-open', tone: 'primary' })}
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">Daily Learning Journals</strong>
        ${tabsHtml}
        ${renderJournalTable(activeRows)}
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherJournalView = window.__teacherJournalView || 'pending';
    window.teacherSetJournalView = function (view) {
      window.__teacherJournalView = view;
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherApproveJournal = function (id) {
      const list = getTeacherJournals();
      const idx = list.findIndex(j => String(j.id) === String(id));
      if (idx < 0) return showToast('Journal not found.', 'error');
      list[idx] = { ...list[idx], status: 'approved', teacherRemarks: list[idx].teacherRemarks || 'Reviewed and approved.' };
      localStorage.setItem('capstone_teacher_journals', JSON.stringify(list));
      showToast('Journal approved.', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherReturnJournal = function (id) {
      const list = getTeacherJournals();
      const idx = list.findIndex(j => String(j.id) === String(id));
      if (idx < 0) return showToast('Journal not found.', 'error');
      list[idx] = { ...list[idx], status: 'returned', teacherRemarks: 'Please revise and resubmit.' };
      localStorage.setItem('capstone_teacher_journals', JSON.stringify(list));
      showToast('Journal returned for revision.', 'warning');
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('Daily Learning Journals', sectionData?.intro || '', content);
}

export function renderTeacherAccomplishmentReports(currentUser, sectionData) {
  const reports = getTeacherAccomplishments();
  const pending = reports.filter(r => r.status === 'pending' || !r.status);
  const approved = reports.filter(r => r.status === 'approved');
  const returned = reports.filter(r => r.status === 'returned');

  const renderReportRows = (rows) => {
    if (!rows.length) return `<div style="text-align:center;padding:32px;color:#94a3b8;">No accomplishment reports in this category.</div>`;
    return `
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${rows.map(r => `
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;">
              <div>
                <strong style="font-size:14px;color:#0f172a;">${sanitizeHTML(r.studentName || '—')}</strong>
                <span style="margin-left:8px;font-size:12px;font-weight:600;color:#2563eb;background:#eff6ff;padding:2px 8px;border-radius:4px;">${sanitizeHTML(r.period || '—')}</span>
                <span style="margin-left:6px;font-size:11px;color:#64748b;">${sanitizeHTML(r.version || 'v1')}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                ${r.status === 'pending' || !r.status ? `
                  <button type="button" class="btn btn-small btn-primary" style="font-size:11px;"
                    onclick="window.teacherApproveReport('${r.id}')">Approve</button>
                  <button type="button" class="btn btn-small" style="font-size:11px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca;"
                    onclick="window.teacherReturnReport('${r.id}')">Return</button>
                ` : r.status === 'approved' ? `
                  <span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:3px 10px;border-radius:99px;font-size:11px;">Approved</span>
                ` : `
                  <span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:3px 10px;border-radius:99px;font-size:11px;">Returned</span>
                `}
              </div>
            </div>
            <div style="margin-top:10px;background:#fff;border-radius:6px;padding:12px;border:1px solid #e2e8f0;">
              <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">Tasks &amp; Accomplishments</p>
              <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(r.tasks || '—')}</p>
            </div>
            ${r.remarks ? `
              <div style="margin-top:8px;background:#eff6ff;border-radius:6px;padding:10px;border:1px solid #bfdbfe;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#2563eb;text-transform:uppercase;">Remarks</p>
                <p style="margin:0;font-size:13px;color:#1e40af;">${sanitizeHTML(r.remarks)}</p>
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  };

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Pending', value: String(pending.length), detail: 'Awaiting review', icon: 'clock', tone: pending.length > 0 ? 'warning' : 'success' })}
        ${renderMetricCard({ label: 'Approved', value: String(approved.length), detail: 'Verified reports', icon: 'circle-check', tone: 'success' })}
        ${renderMetricCard({ label: 'Returned', value: String(returned.length), detail: 'Needs revision', icon: 'rotate-left', tone: 'danger' })}
        ${renderMetricCard({ label: 'Total Reports', value: String(reports.length), detail: 'All milestone reports', icon: 'file-lines', tone: 'primary' })}
      </div>

      ${pending.length > 0 ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
            <i class="fa-solid fa-clock" style="color:#f59e0b;"></i> Pending Review (${pending.length})
          </strong>
          ${renderReportRows(pending)}
        </div>
      ` : ''}

      ${approved.length > 0 ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
            <i class="fa-solid fa-circle-check" style="color:#10b981;"></i> Approved (${approved.length})
          </strong>
          ${renderReportRows(approved)}
        </div>
      ` : ''}

      ${!pending.length && !approved.length && !returned.length ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:48px;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <i class="fa-solid fa-file-circle-check" style="font-size:32px;color:#cbd5e1;margin-bottom:12px;"></i>
          <p style="color:#94a3b8;margin:0;">No accomplishment reports submitted yet.</p>
        </div>
      ` : ''}
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.teacherApproveReport = function (id) {
      const list = getTeacherAccomplishments();
      const idx = list.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Report not found.', 'error');
      list[idx] = { ...list[idx], status: 'approved', remarks: list[idx].remarks || 'Well-structured milestone report.' };
      localStorage.setItem('capstone_teacher_accomplishments', JSON.stringify(list));
      showToast('Accomplishment report approved.', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherReturnReport = function (id) {
      const list = getTeacherAccomplishments();
      const idx = list.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Report not found.', 'error');
      list[idx] = { ...list[idx], status: 'returned', remarks: 'Please revise and resubmit.' };
      localStorage.setItem('capstone_teacher_accomplishments', JSON.stringify(list));
      showToast('Report returned for revision.', 'warning');
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('Accomplishment Reports', sectionData?.intro || '', content);
}
