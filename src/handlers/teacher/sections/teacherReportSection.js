import { sanitizeHTML, showToast } from '../../../utils/security.js?v=20260921_v2';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import {
  getTransferRequests,
  saveTransferRequest,
  getStudentEvaluations,
  getAttendanceRecords,
  getTeacherAdvisoryStudentNames,
  getTeacherAdvisoryStudentsWithAccounts,
  getTeacherFiles,
  formatAttendanceDate
} from '../teacherData.js?v=20261207_v18';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherCompanyChangeRequests(currentUser, sectionData) {
  const requests = getTransferRequests();

  const pending = requests.filter(r => r.status === 'Pending' || r.status === 'pending');
  const approved = requests.filter(r => r.status === 'Approved' || r.status === 'approved');
  const rejected = requests.filter(r => r.status === 'Rejected' || r.status === 'rejected');

  const statusBadge = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'approved') return '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Approved</span>';
    if (s === 'rejected') return '<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Rejected</span>';
    return '<span style="background:#fefce8;color:#92400e;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Pending</span>';
  };

  const renderRequestTable = (rows) => {
    if (!rows.length) return `<div style="text-align:center;padding:32px;color:#94a3b8;">No requests in this category.</div>`;
    return `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">From</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">To</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Reason</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Status</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">
                  ${sanitizeHTML(r.studentName || '—')}
                  <span style="font-size:11px;color:#64748b;display:block;">${sanitizeHTML(r.studentId || r.username || '')}</span>
                </td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(r.currentCompany || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(r.newCompany || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;max-width:180px;">
                  <span style="font-size:12px;color:#374151;">${sanitizeHTML(r.reason || '—')}</span>
                  ${r.justification ? `<p style="margin:2px 0 0;font-size:11px;color:#64748b;">${sanitizeHTML(r.justification)}</p>` : ''}
                </td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${statusBadge(r.status)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                  ${(r.status === 'Pending' || r.status === 'pending') ? `
                    <button type="button" class="btn btn-small btn-primary" style="font-size:11px;padding:4px 10px;"
                      onclick="window.teacherApproveTransfer('${r.id}')">Endorse</button>
                    <button type="button" class="btn btn-small" style="font-size:11px;padding:4px 10px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca;margin-left:4px;"
                      onclick="window.teacherRejectTransfer('${r.id}')">Reject</button>
                  ` : '—'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Total Requests', value: String(requests.length), detail: 'All transfer requests', icon: 'right-left', tone: 'primary' })}
        ${renderMetricCard({ label: 'Pending', value: String(pending.length), detail: 'Awaiting action', icon: 'clock', tone: pending.length > 0 ? 'warning' : 'default' })}
        ${renderMetricCard({ label: 'Endorsed', value: String(approved.length), detail: 'Approved transfers', icon: 'circle-check', tone: 'success' })}
        ${renderMetricCard({ label: 'Rejected', value: String(rejected.length), detail: 'Denied transfers', icon: 'circle-xmark', tone: rejected.length > 0 ? 'danger' : 'default' })}
      </div>

      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;">
        <p style="color:#1e40af;font-size:13px;margin:0;"><i class="fa-solid fa-circle-info" style="margin-right:6px;"></i>
          As teacher coordinator, you may endorse or reject company transfer requests. Final approval is handled by the Administrator.</p>
      </div>

      ${pending.length > 0 ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
            <i class="fa-solid fa-clock" style="color:#f59e0b;"></i> Pending Requests (${pending.length})
          </strong>
          ${renderRequestTable(pending)}
        </div>
      ` : ''}

      ${approved.length > 0 ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
            <i class="fa-solid fa-circle-check" style="color:#10b981;"></i> Endorsed / Approved (${approved.length})
          </strong>
          ${renderRequestTable(approved)}
        </div>
      ` : ''}

      ${rejected.length > 0 ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
            <i class="fa-solid fa-circle-xmark" style="color:#ef4444;"></i> Rejected (${rejected.length})
          </strong>
          ${renderRequestTable(rejected)}
        </div>
      ` : ''}

      ${!requests.length ? `
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:48px;text-align:center;">
          <i class="fa-solid fa-right-left" style="font-size:32px;color:#cbd5e1;margin-bottom:12px;"></i>
          <p style="color:#94a3b8;margin:0;">No company change requests submitted yet.</p>
        </div>
      ` : ''}
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.teacherApproveTransfer = function (id) {
      const requests = getTransferRequests();
      const idx = requests.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Request not found.', 'error');
      requests[idx] = { ...requests[idx], status: 'Approved', remarks: 'Endorsed by teacher coordinator.' };
      localStorage.setItem('capstone_transfer_requests', JSON.stringify(requests));
      showToast('Transfer request endorsed.', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherRejectTransfer = function (id) {
      const requests = getTransferRequests();
      const idx = requests.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Request not found.', 'error');
      requests[idx] = { ...requests[idx], status: 'Rejected', remarks: 'Rejected by teacher coordinator.' };
      localStorage.setItem('capstone_transfer_requests', JSON.stringify(requests));
      showToast('Transfer request rejected.', 'warning');
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('Company Change Requests', sectionData?.intro || '', content);
}

export function renderTeacherReports(currentUser, sectionData) {
  const students = getTeacherAdvisoryStudentsWithAccounts(currentUser);
  const evaluations = getStudentEvaluations();
  const attendance = getAttendanceRecords(currentUser);
  const files = getTeacherFiles(currentUser) || [];

  const activeReport = window.__teacherReportType || 'student_assignment';

  const reportTypes = [
    { id: 'student_assignment', label: 'Student Assignment' },
    { id: 'attendance', label: 'Attendance Report' },
    { id: 'document_compliance', label: 'Document Compliance' },
    { id: 'evaluation_grade', label: 'Grades Report' },
    { id: 'industry', label: 'Industry Report' }
  ];

  const tabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px;">
      ${reportTypes.map(t => `
        <button type="button" onclick="window.teacherSetReportType('${t.id}')"
          style="padding:8px 16px;border-radius:20px;border:1.5px solid ${activeReport === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeReport === t.id ? '#2563eb' : '#fff'};
            color:${activeReport === t.id ? '#fff' : '#374151'};
            font-weight:${activeReport === t.id ? '700' : '500'};font-size:13px;cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const getStudentHours = (name) =>
    attendance.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase() && (r.verified || r.teacherStatus === 'verified'))
      .reduce((sum, r) => sum + (Number(r.hoursRendered || r.hours) || 0), 0);

  let reportContent = '';

  if (activeReport === 'student_assignment') {
    reportContent = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">#</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student Name</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Strand / Section</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Host Company</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${students.map((name, i) => {
            const prof = studentProfiles[name]?.profile || {};
            const ev = evaluations[name] || {};
            const gpaVal = prof.gpa || prof.finalGrade || ev.finalGrade || '—';
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;color:#94a3b8;">${i + 1}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">
                  <div>${sanitizeHTML(name)}</div>
                  <div style="font-size:11px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(prof.lrn || '—')}</span></div>
                </td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.track || '—')} &bull; ${sanitizeHTML(prof.section || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.company || 'Not assigned')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                  ${prof.company
                    ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Deployed</span>'
                    : '<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Unassigned</span>'}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  } else if (activeReport === 'attendance') {
    reportContent = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Verified Hours</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Required Hours</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Completion</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Absences</th>
          </tr>
        </thead>
        <tbody>
          ${students.map(name => {
            const hours = getStudentHours(name);
            const absences = attendance.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase() && r.status === 'Absent').length;
            const pct = Math.min(100, Math.round((hours / 80) * 100));
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(name)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:${pct >= 100 ? '#10b981' : '#2563eb'};">${hours.toFixed(1)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">80</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <div style="flex:1;height:6px;background:#f1f5f9;border-radius:99px;overflow:hidden;">
                      <div style="height:100%;width:${pct}%;background:${pct >= 100 ? '#10b981' : '#2563eb'};border-radius:99px;"></div>
                    </div>
                    <span style="font-size:12px;font-weight:700;color:${pct >= 100 ? '#10b981' : '#64748b'};">${pct}%</span>
                  </div>
                </td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:${absences > 0 ? '#ef4444' : '#64748b'};">${absences}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  } else if (activeReport === 'document_compliance') {
    reportContent = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Submitted</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Approved</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Pending</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Compliance</th>
          </tr>
        </thead>
        <tbody>
          ${students.map(name => {
            const studentFiles = files.filter(f => (f.studentName || f.student_name || '').toLowerCase() === name.toLowerCase());
            const approved = studentFiles.filter(f => f.status === 'approved').length;
            const pending = studentFiles.filter(f => f.status === 'pending' || f.status === 'uploaded' || !f.status).length;
            const pct = studentFiles.length > 0 ? Math.round((approved / Math.max(studentFiles.length, 1)) * 100) : 0;
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(name)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${studentFiles.length}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:#10b981;">${approved}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:${pending > 0 ? '#f59e0b' : '#64748b'};">${pending}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:${pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444'};">${pct}%</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  } else if (activeReport === 'evaluation_grade') {
    reportContent = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Strand</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Supervisor (60%)</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Teacher (40%)</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Final Grade</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Remarks</th>
          </tr>
        </thead>
        <tbody>
          ${students.map(name => {
            const ev = evaluations[name] || {};
            const prof = studentProfiles[name]?.profile || {};
            const supWeighted = ev.supervisorScore ? (Number(ev.supervisorScore) * 0.6).toFixed(2) : '—';
            const teachWeighted = ev.teacherScore ? (Number(ev.teacherScore) * 0.4).toFixed(2) : '—';
            const finalGrade = ev.finalGrade ? Number(ev.finalGrade).toFixed(2) :
              (ev.supervisorScore && ev.teacherScore ? (Number(supWeighted) + Number(teachWeighted)).toFixed(2) : '—');
            const passed = finalGrade !== '—' && Number(finalGrade) >= 75;
            return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(name)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.track || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${sanitizeHTML(String(supWeighted))}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${sanitizeHTML(String(teachWeighted))}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;color:${finalGrade === '—' ? '#94a3b8' : passed ? '#10b981' : '#ef4444'};">${sanitizeHTML(String(finalGrade))}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                  ${finalGrade === '—'
                    ? '<span style="background:#f1f5f9;color:#94a3b8;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Pending</span>'
                    : passed
                      ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Passed</span>'
                      : '<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Failed</span>'}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  } else if (activeReport === 'industry') {
    const companies = {};
    students.forEach(name => {
      const company = studentProfiles[name]?.profile?.company || 'Unassigned';
      if (!companies[company]) companies[company] = [];
      companies[company].push(name);
    });
    reportContent = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Host Company</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;">Students Deployed</th>
            <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Count</th>
          </tr>
        </thead>
        <tbody>
          ${Object.entries(companies).map(([company, names]) => `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(company)}</td>
              <td style="padding:10px 12px;border:1px solid #e2e8f0;">${names.map(n => sanitizeHTML(n)).join(', ')}</td>
              <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;font-weight:700;">${names.length}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
          <strong style="font-size:15px;color:#0f172a;">Advisory Class Reports</strong>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-outline" onclick="window.print()" style="font-size:12px;">
              <i class="fa-solid fa-print"></i> Print
            </button>
          </div>
        </div>
        ${tabsHtml}
        <div style="overflow-x:auto;">
          ${reportContent}
        </div>
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherReportType = window.__teacherReportType || 'student_assignment';
    window.teacherSetReportType = function (type) {
      window.__teacherReportType = type;
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('Reports', sectionData?.intro || '', content);
}
