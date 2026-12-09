import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';
import {
  formatAttendanceDate,
  formatAttendanceTime,
  getAttendanceRecords,
  getTeacherAdvisoryStudentNames,
  getTeacherAdvisoryStudentsWithAccounts,
  saveAttendanceRecord
} from '../teacherData.js?v=20261210_v52';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';

export function renderTeacherAttendanceMonitoring(currentUser, sectionData) {
  const records = getAttendanceRecords(currentUser);
  const students = getTeacherAdvisoryStudentsWithAccounts(currentUser);

  const totalShifts = records.length;
  const pendingCount = records.filter(r => !r.verified && r.teacherStatus !== 'verified').length;
  const verifiedCount = records.filter(r => r.verified || r.teacherStatus === 'verified').length;
  const absentCount = records.filter(r => r.status === 'Absent').length;
  const flaggedCount = records.filter(r => r.teacherStatus === 'flagged').length;
  const totalHours = records.reduce((sum, r) => sum + (Number(r.hoursRendered || r.hours) || 0), 0);

  const activeView = window.__teacherAttView || 'daily';

  const tabs = [
    { id: 'daily', label: 'Daily Attendance' },
    { id: 'flagged', label: 'Flagged Records' },
    { id: 'absences', label: 'Absence Log' },
    { id: 'alerts', label: 'Attendance Alerts' }
  ];

  const tabsHtml = `
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px;">
      ${tabs.map(t => `
        <button type="button" onclick="window.teacherSetAttView('${t.id}')"
          style="padding:8px 16px; border-radius:20px; border:1.5px solid ${activeView === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeView === t.id ? '#2563eb' : '#fff'};
            color:${activeView === t.id ? '#fff' : '#374151'};
            font-weight:${activeView === t.id ? '700' : '500'}; font-size:13px; cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const statusBadge = (record) => {
    const isEarly = Boolean(record.earlyLeave || record.earlyLeaveReason || /\bEarly Leave\b/i.test(String(record.remarks || '')));
    if (record.verified || record.teacherStatus === 'verified') {
      return isEarly
        ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Verified (Early Leave)</span>'
        : '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Verified</span>';
    }
    if (record.teacherStatus === 'flagged') return '<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Flagged</span>';
    if (record.status === 'Absent') return '<span style="background:#fff7ed;color:#f97316;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Absent</span>';
    if (isEarly) return '<span style="background:#fffbeb;color:#d97706;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Early Leave</span>';
    if (record.status === 'Late') return '<span style="background:#fefce8;color:#eab308;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Late</span>';
    return '<span style="background:#eff6ff;color:#2563eb;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Pending</span>';
  };

  const renderTable = (rows, emptyMsg) => {
    if (!rows.length) return `<div style="text-align:center;padding:32px;color:#94a3b8;">${emptyMsg}</div>`;
    return `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Company</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Date</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Time In</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Time Out</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Hours</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Status</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const isEarly = Boolean(r.earlyLeave || r.earlyLeaveReason || /\bEarly Leave\b/i.test(String(r.remarks || '')));
              const earlyReason = (r.earlyLeaveReason || r.early_leave_reason || (String(r.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i)?.[1] || '')).trim();
              const isRowVerified = Boolean(r.verified || String(r.teacherStatus || '').toLowerCase() === 'verified' || ['approved', 'excused', 'make-up completed'].includes(String(r.status || '').trim().toLowerCase()));
              const isAbsent = String(r.status || '').trim().toLowerCase() === 'absent';
              return `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">
                  ${sanitizeHTML(r.studentName || '—')}
                  ${isEarly && earlyReason ? `<div style="margin-top:2px;font-size:11.5px;color:#92400e;font-weight:500;">Early Leave: ${sanitizeHTML(earlyReason)}</div>` : ''}
                </td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;color:#374151;">${sanitizeHTML(r.companyName || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(formatAttendanceDate(r.date))}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(formatAttendanceTime(r.timeIn) || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(formatAttendanceTime(r.timeOut) || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${r.hoursRendered || r.hours || '—'}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${statusBadge(r)}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                  ${(!isRowVerified && !isAbsent) ? `
                    <button type="button" class="btn btn-small btn-primary" style="font-size:11px;padding:4px 10px;"
                      onclick="window.teacherVerifyShift('${r.id}')">${isEarly ? 'Verify Early Leave' : 'Verify'}</button>
                  ` : (isRowVerified ? '<span style="font-size:11px;color:#16a34a;font-weight:600;"><i class="fa-solid fa-circle-check"></i> Verified</span>' : '')}
                  ${!isRowVerified && r.teacherStatus !== 'flagged' ? `
                    <button type="button" class="btn btn-small" style="font-size:11px;padding:4px 10px;background:#fef2f2;color:#ef4444;border:1px solid #fecaca;margin-left:4px;"
                      onclick="window.teacherFlagShift('${r.id}')">Flag</button>
                  ` : ''}
                </td>
              </tr>
            `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  let viewContent = '';
  if (activeView === 'daily') {
    viewContent = renderTable(records, 'No attendance records found for your students.');
  } else if (activeView === 'flagged') {
    const flagged = records.filter(r => r.teacherStatus === 'flagged');
    viewContent = renderTable(flagged, 'No flagged attendance records.');
  } else if (activeView === 'absences') {
    const absences = records.filter(r => r.status === 'Absent');
    viewContent = absences.length ? `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Date</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Reason</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Make-up Location</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${absences.map(r => `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(r.studentName || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(formatAttendanceDate(r.date))}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(r.reason || r.absence_reason || 'Not stated')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(r.makeUpLocation || '—')}</td>
                <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">${statusBadge(r)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    ` : `<div style="text-align:center;padding:32px;color:#94a3b8;">No absence records found.</div>`;
  } else if (activeView === 'alerts') {
    const pending = records.filter(r => !r.verified && r.teacherStatus !== 'verified');
    viewContent = pending.length ? `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${pending.map(r => `
          <div style="padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <strong style="color:#92400e;">${sanitizeHTML(r.studentName || '—')}</strong>
              <p style="margin:2px 0 0;font-size:12px;color:#78350f;">Shift on ${sanitizeHTML(formatAttendanceDate(r.date))} at ${sanitizeHTML(r.companyName || '—')} — pending verification</p>
            </div>
            <button type="button" class="btn btn-small btn-primary" style="font-size:11px;"
              onclick="window.teacherVerifyShift('${r.id}')">Verify Now</button>
          </div>
        `).join('')}
      </div>
    ` : `<div style="text-align:center;padding:32px;color:#94a3b8;">No attendance alerts. All shifts are verified.</div>`;
  }

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">

      <!-- Metrics -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Total Shifts', value: String(totalShifts), detail: 'All logged shifts', icon: 'calendar-check', tone: 'primary' })}
        ${renderMetricCard({ label: 'Pending Review', value: String(pendingCount), detail: 'Awaiting verification', icon: 'clock', tone: pendingCount > 0 ? 'warning' : 'success' })}
        ${renderMetricCard({ label: 'Verified', value: String(verifiedCount), detail: 'Approved shifts', icon: 'circle-check', tone: 'success' })}
        ${renderMetricCard({ label: 'Absences', value: String(absentCount), detail: 'Recorded absences', icon: 'calendar-xmark', tone: absentCount > 0 ? 'danger' : 'default' })}
        ${renderMetricCard({ label: 'Flagged', value: String(flaggedCount), detail: 'Need follow-up', icon: 'triangle-exclamation', tone: flaggedCount > 0 ? 'danger' : 'default' })}
        ${renderMetricCard({ label: 'Total Hours', value: String(totalHours.toFixed(1)), detail: 'Hours across all students', icon: 'hourglass-half', tone: 'info' })}
      </div>

      <!-- View Panel -->
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px;">
          <strong style="font-size:15px;color:#0f172a;">Attendance Records</strong>
        </div>
        ${tabsHtml}
        ${viewContent}
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherAttView = window.__teacherAttView || 'daily';
    window.teacherSetAttView = function (view) {
      window.__teacherAttView = view;
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherVerifyShift = function (id) {
      const records = getAttendanceRecords(currentUser);
      const idx = records.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Record not found.', 'error');
      const updated = {
        ...records[idx],
        verified: true,
        teacherStatus: 'verified',
        status: records[idx].status === 'Absent' ? 'Absent' : 'Approved'
      };
      saveAttendanceRecord(updated, currentUser);

      const numericId = parseInt(id, 10);
      if (!isNaN(numericId) && numericId > 0) {
        const actor = (currentUser && currentUser.username) ? currentUser : (window.__teacherActiveUser || window.__capstoneCurrentUser || {});
        fetch(getApiEndpoint('api/dtr.php'), {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: numericId,
            teacherStatus: 'verified',
            status: 'approved',
            actorUsername: actor.username || '',
            actorRole: actor.role || 'teacher',
            actorId: actor.id || 0
          })
        }).catch(() => {});
      }

      showToast('Shift verified successfully.', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherFlagShift = function (id) {
      const records = getAttendanceRecords(currentUser);
      const idx = records.findIndex(r => String(r.id) === String(id));
      if (idx < 0) return showToast('Record not found.', 'error');
      records[idx] = { ...records[idx], teacherStatus: 'flagged' };
      localStorage.setItem('capstone_attendance_records', JSON.stringify(records));
      showToast('Shift flagged for follow-up.', 'warning');
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('DTR & Attendance Monitoring', sectionData?.intro || '', content);
}
