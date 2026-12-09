import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261209_v44';
import {
  STUDENT_DOCUMENTS,
  getDownloadUrl,
  getDocumentSummary,
  round,
  slugify,
  renderStudentLoadingState,
  formatDate,
  formatTime,
  getHoursFromRecord,
  getStudentProgressMetrics,
  getStudentKpis,
  renderProgressBar,
  getJournalStatusBadge,
  getJournalStatusLabel,
  getJournalStats,
  getHoursFromRange
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261209_v44';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261207_v2';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';

export function renderStudentAttendance(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const assignedCompany = String(currentUser.companyAssignment || currentUser.company || currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || window.__studentLiveProfile?.company_assignment || '').trim();
  const hasCompany = Boolean(assignedCompany && !['not assigned', 'unassigned', 'none', 'null', ''].includes(assignedCompany.toLowerCase()));
  const isUndeployed = !hasCompany;
  const currentSection = ctx.currentSection || window.currentSection || 'Dashboard';
  const section = currentSection;
  const sectionInfo = ctx.sectionInfo || currentUser?.config?.sections?.[section] || {};
  const studentAttendanceRecords = ctx.studentAttendanceRecords || studentState.attendanceRecords || [];
  const studentReports = ctx.studentReports || studentState.reports || [];
  const studentOpenAttendance = ctx.studentOpenAttendance !== undefined ? ctx.studentOpenAttendance : studentState.openAttendance;
  const studentModuleViews = ctx.studentModuleViews || studentState.moduleViews || {};
  const studentJournalView = ctx.studentJournalView || studentState.journalView || 'management';
  const studentJournalDraft = ctx.studentJournalDraft || studentState.journalDraft || null;
  const studentJournalEditId = ctx.studentJournalEditId || studentState.journalEditId || null;
  const studentJournalSearch = ctx.studentJournalSearch || studentState.journalSearch || '';
  const studentJournalStatusFilter = ctx.studentJournalStatusFilter || studentState.journalStatusFilter || 'all';
  const studentJournalDateFilter = ctx.studentJournalDateFilter || studentState.journalDateFilter || '';
  const studentJournalSort = ctx.studentJournalSort || studentState.journalSort || 'newest';
  const studentJournalPage = ctx.studentJournalPage || studentState.journalPage || 1;
  const studentDocumentQuery = ctx.studentDocumentQuery || studentState.documentQuery || '';
  const studentDocumentStatusFilter = ctx.studentDocumentStatusFilter || studentState.documentStatusFilter || 'all';
  const studentDocumentSort = ctx.studentDocumentSort || studentState.documentSort || 'name';
  const studentDocumentPage = ctx.studentDocumentPage || studentState.documentPage || 1;
  const studentAttendanceQuery = ctx.studentAttendanceQuery || studentState.attendanceQuery || '';
  const studentAttendanceStatusFilter = ctx.studentAttendanceStatusFilter || studentState.attendanceStatusFilter || 'all';
  const studentAttendanceSort = ctx.studentAttendanceSort || studentState.attendanceSort || 'newest';
  let studentAttendancePage = ctx.studentAttendancePage || studentState.attendancePage || 1;
  let html = '';
      const attendanceRecords = [...(studentAttendanceRecords || [])].sort((a, b) => new Date(b.date || b.timeIn || 0) - new Date(a.date || a.timeIn || 0));
      const attendanceView = studentModuleViews.Attendance || 'log';
      const current = studentOpenAttendance;
      const filteredRecords = attendanceRecords.filter((record) => {
        const query = studentAttendanceQuery.trim().toLowerCase();
        const matchesQuery = !query || String(record.locationIn || '').toLowerCase().includes(query) || String(formatDate(record.date)).toLowerCase().includes(query);
        const recStatus = String(record.status || '').trim().toLowerCase();
        const attFilter = String(studentAttendanceStatusFilter || 'all').trim().toLowerCase();
        const matchesStatus = attFilter === 'all'
          ? true
          : attFilter === 'active'
            ? Boolean(record.timeIn && !record.timeOut && !['absent', 'excused'].includes(recStatus))
            : recStatus === attFilter;
        return matchesQuery && matchesStatus;
      }).sort((a, b) => {
        if (studentAttendanceSort === 'hours') return getHoursFromRecord(b) - getHoursFromRecord(a);
        if (studentAttendanceSort === 'oldest') return new Date(a.date || a.timeIn || 0) - new Date(b.date || b.timeIn || 0);
        return new Date(b.date || b.timeIn || 0) - new Date(a.date || a.timeIn || 0);
      });
      const pageSize = 10;
      const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
      if (studentAttendancePage > totalPages) studentAttendancePage = totalPages;
      const startIndex = (studentAttendancePage - 1) * pageSize;
      const pageRecords = filteredRecords.slice(startIndex, startIndex + pageSize);
      const totalHours = Math.round(attendanceRecords.reduce((sum, record) => sum + getHoursFromRecord(record), 0) * 100) / 100;
      const attendanceRate = attendanceRecords.length ? Math.round((attendanceRecords.filter((record) => getHoursFromRecord(record) >= 4).length / attendanceRecords.length) * 100) : 0;

      html += `
        <div class="module-shell">
          <section class="module-page-header">
            <div>
              <p class="eyebrow">Attendance</p>
              <h3>Attendance Monitoring</h3>
              <p class="muted">Manage your daily time in and time out flow while keeping your hours rendered visible.</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              ${(window.__studentOfflineQueue && window.__studentOfflineQueue.length > 0) ? `
              <button class="btn btn-secondary btn-small" type="button" onclick="window.viewStudentOfflineQueueModal()" style="display:inline-flex;align-items:center;gap:6px;">
                <i class="fa-solid fa-cloud-arrow-up" style="color:#2563eb;"></i> Sync Attendance
                <span style="background:#ef4444;color:#fff;border-radius:999px;font-size:12px;font-weight:700;padding:1px 6px;min-width:18px;text-align:center;">${window.__studentOfflineQueue.length}</span>
              </button>
              ` : ''}
            </div>
          </section>
          <div class="attendance-grid">
          ${attendanceView === 'history' ? `<section class="attendance-history-card" style="grid-column: 1 / -1; width: 100%;">
            <div class="section-heading-row">
              <h4>Attendance History</h4>
              <span class="student-badge student-badge-info">History</span>
            </div>

            <div class="student-toolbar" style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 16px;">
              <input id="studentAttendanceSearch" type="text" class="form-input" placeholder="Search by date or location" value="${sanitizeHTML(studentAttendanceQuery)}" style="flex: 1 1 260px; min-width: 200px;" />
              <select id="studentAttendanceStatus" class="form-input" style="flex: 0 1 180px; min-width: 140px;">
                <option value="all" ${studentAttendanceStatusFilter === 'all' ? 'selected' : ''}>All sessions</option>
                <option value="active" ${studentAttendanceStatusFilter === 'active' ? 'selected' : ''}>Active only</option>
                <option value="present" ${studentAttendanceStatusFilter === 'present' ? 'selected' : ''}>Present</option>
                <option value="late" ${studentAttendanceStatusFilter === 'late' ? 'selected' : ''}>Late</option>
                <option value="absent" ${studentAttendanceStatusFilter === 'absent' ? 'selected' : ''}>Absent</option>
                <option value="excused" ${studentAttendanceStatusFilter === 'excused' ? 'selected' : ''}>Excused</option>
              </select>
              <select id="studentAttendanceSort" class="form-input" style="flex: 0 1 180px; min-width: 140px;">
                <option value="newest" ${studentAttendanceSort === 'newest' ? 'selected' : ''}>Newest first</option>
                <option value="oldest" ${studentAttendanceSort === 'oldest' ? 'selected' : ''}>Oldest first</option>
                <option value="hours" ${studentAttendanceSort === 'hours' ? 'selected' : ''}>Hours</option>
              </select>
            </div>
            <div class="table-container student-attendance-scroll-wrap" style="width: 100%; max-height: 380px; overflow-y: auto; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
              <table class="data-table" style="width: 100%; border-collapse: separate; border-spacing: 0;">
                <thead style="position: sticky; top: 0; z-index: 2;">
                  <tr>
                    <th class="table-header" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Date</th>
                    <th class="table-header" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Time In</th>
                    <th class="table-header" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Time Out</th>
                    <th class="table-header" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Hours</th>
                    <th class="table-header" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Location</th>
                    <th class="table-header text-center" style="position: sticky; top: 0; background: #fafbfc; border-bottom: 2px solid #e2e8f0; z-index: 2;">Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageRecords.length ? pageRecords.map(record => {
                    const statusLower = String(record.status || '').trim().toLowerCase();
                    const isAbsenceStatus = ['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(statusLower);
                    const rawTimeIn = String(record.timeIn || record.time_in || '').trim();
                    const hasValidIn = Boolean(rawTimeIn && rawTimeIn !== '00:00:00' && rawTimeIn !== '00:00' && rawTimeIn !== '--' && rawTimeIn !== '—');
                    const rawTimeOut = String(record.timeOut || record.time_out || '').trim();
                    const hasValidOut = Boolean(rawTimeOut && rawTimeOut !== '00:00:00' && rawTimeOut !== '00:00' && rawTimeOut !== '--' && rawTimeOut !== '—');
                    const timeInDisplay = (isAbsenceStatus || !hasValidIn) ? '—' : sanitizeHTML(formatTime(rawTimeIn));
                    const timeOutDisplay = isAbsenceStatus
                      ? '—'
                      : (hasValidOut ? sanitizeHTML(formatTime(rawTimeOut)) : (hasValidIn ? '<span class="muted">Active Session</span>' : '—'));
                    const isLateOrFlagged = record.status === 'Late' || record.status === 'Flagged' || record.teacherStatus === 'flagged' || record.supervisorStatus === 'flagged';
                    const reasonText = (record.lateReason || record.late_reason || record.reason || '').trim();
                    const isEarlyLeaveRec = Boolean(record.earlyLeave || record.early_leave || record.earlyLeaveReason || /\bearly leave\b/i.test(String(record.remarks || '')));
                    const earlyLeaveReasonText = (record.earlyLeaveReason || record.early_leave_reason || (String(record.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i)?.[1] || '')).trim();
                    const isEarlyVerified = Boolean(record.verified || String(record.teacherStatus || '').toLowerCase() === 'verified' || String(record.supervisorStatus || '').toLowerCase() === 'approved' || String(record.status || '').toLowerCase() === 'approved');
                    const recDate = record.date || record.shiftDate || '';
                    return `
                    <tr class="table-row">
                      <td class="table-cell" data-label="Date"><strong>${sanitizeHTML(formatDate(record.date))}</strong></td>
                      <td class="table-cell" data-label="Time In">${timeInDisplay}</td>
                      <td class="table-cell" data-label="Time Out">${timeOutDisplay}</td>
                      <td class="table-cell" data-label="Hours"><strong>${sanitizeHTML(String(getHoursFromRecord(record)))}h</strong></td>
                      <td class="table-cell" data-label="Location">${sanitizeHTML(record.locationIn || record.location || '—')}</td>
                      <td class="table-cell text-center" data-label="Status">
                        <div class="attendance-status-stack" style="display:flex; flex-direction:column; align-items:center; gap:4px;">
                          <span class="student-badge ${record.status === 'Verified' || record.status === 'Present' || record.status === 'approved' || record.status === 'Approved' ? 'student-badge-success' : record.status === 'Late' ? 'student-badge-warning' : record.status === 'Absent' || record.status === 'Flagged' ? 'student-badge-danger' : 'student-badge-info'}">
                            ${sanitizeHTML(record.status || (record.timeOut ? 'Present' : 'Active'))}
                          </span>
                          ${isEarlyLeaveRec ? `
                            <div style="font-size:12.5px; color:${isEarlyVerified ? '#166534' : '#92400e'}; max-width:220px; text-align:left; background:${isEarlyVerified ? '#f0fdf4' : '#fffbeb'}; border:1px solid ${isEarlyVerified ? '#bbf7d0' : '#fde68a'}; border-radius:4px; padding:3px 6px; line-height:1.25; word-break:break-word;">
                              <div style="font-weight:700;"><i class="fa-solid fa-person-walking-arrow-right mr-1"></i>Early Leave (${isEarlyVerified ? 'Verified' : 'Pending Verification'})</div>
                              ${earlyLeaveReasonText ? `<div>Reason: ${sanitizeHTML(earlyLeaveReasonText)}</div>` : ''}
                            </div>
                          ` : ''}
                          ${isLateOrFlagged ? (
                            reasonText ? `
                              <div style="font-size:13px; color:#475569; max-width:200px; text-align:left; background:#fffbeb; border:1px solid #fef3c7; border-radius:4px; padding:3px 6px; line-height:1.2; word-break:break-word;">
                                <span style="font-weight:600; color:#b45309;"><i class="fa-solid fa-comment-dots mr-1"></i>Reason:</span> ${sanitizeHTML(reasonText)}
                                <button type="button" class="btn btn-secondary btn-small" style="display:inline-block; margin-top:2px; font-size:12px; padding:1px 5px;" onclick="window.openLateReasonModalForRecord(${record.id || 0}, '${recDate}')"><i class="fa-solid fa-pen"></i> Edit</button>
                              </div>
                            ` : `
                              <button type="button" class="btn btn-warning btn-small" style="font-size:12.5px; padding:2px 7px; font-weight:600; display:inline-flex; align-items:center; gap:3px; background:#f59e0b; color:#fff; border:none; border-radius:4px; cursor:pointer;" onclick="window.openLateReasonModalForRecord(${record.id || 0}, '${recDate}')">
                                <i class="fa-solid fa-pen"></i> Submit Reason
                              </button>
                            `
                          ) : ''}
                          ${(record.needsTimeoutReason || record.isAutoTimedOut || (typeof record.remarks === 'string' && record.remarks.includes('Auto-timed out'))) ? (
                            (record.timeoutReason || record.timeout_reason) ? `
                              <div style="font-size:13px; color:#166534; max-width:200px; text-align:left; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:4px; padding:3px 6px; line-height:1.2; word-break:break-word;">
                                <span style="font-weight:600; color:#166534;"><i class="fa-solid fa-clock-rotate-left mr-1"></i>Time-Out Reason:</span> ${sanitizeHTML(record.timeoutReason || record.timeout_reason)}
                              </div>
                            ` : `
                              <button type="button" class="btn btn-warning btn-small" style="font-size:12.5px; padding:2px 7px; font-weight:600; display:inline-flex; align-items:center; gap:3px; background:#f59e0b; color:#fff; border:none; border-radius:4px; cursor:pointer;" onclick="window.openForgotTimeoutModal(${record.id || 0}, '${recDate}')">
                                <i class="fa-solid fa-triangle-exclamation"></i> Time-Out Reason
                              </button>
                            `
                          ) : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                  }).join('') : '<tr class="table-row"><td class="table-cell" colspan="6"><div class="student-empty-state"><strong>No attendance entries match your filters.</strong><p>Try a broader search or log a new session.</p></div></td></tr>'}
                </tbody>
              </table>
            </div>
            <div class="student-pagination">
              <span>Page ${studentAttendancePage} of ${totalPages}</span>
              <div class="student-pagination-actions">
                <button class="btn btn-secondary btn-small" type="button" ${studentAttendancePage <= 1 ? 'disabled' : ''} onclick="window.changeStudentAttendancePage(${studentAttendancePage - 1})">Previous</button>
                <button class="btn btn-primary btn-small" type="button" ${studentAttendancePage >= totalPages ? 'disabled' : ''} onclick="window.changeStudentAttendancePage(${studentAttendancePage + 1})">Next</button>
              </div>
            </div>
          </section>` : (() => {
            const phNow = (typeof window.getPhilippinesTime === 'function') ? window.getPhilippinesTime() : new Date();
            const dayOfWeek = phNow.getDay(); // 0 = Sun, 6 = Sat
            const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
            const currentTimeSec = (phNow.getHours() * 3600) + (phNow.getMinutes() * 60) + phNow.getSeconds();
            const shiftEndTimeStr = currentUser.shiftEndTime || currentUser.config?.sections?.Profile?.shiftEndTime || '17:00:00';
            const shiftStartTimeStr = currentUser.shiftStartTime || currentUser.config?.sections?.Profile?.shiftStartTime || '08:00:00';
            const startParts = shiftStartTimeStr.split(':').map(Number);
            const shiftStartSec = (Number.isFinite(startParts[0]) ? startParts[0] : 8) * 3600 + (Number.isFinite(startParts[1]) ? startParts[1] : 0) * 60;
            const endParts = shiftEndTimeStr.split(':').map(Number);
            const shiftEndSec = (Number.isFinite(endParts[0]) ? endParts[0] : 17) * 3600 + (Number.isFinite(endParts[1]) ? endParts[1] : 0) * 60;
            const isBeforeShift = currentTimeSec < shiftStartSec;
            const isPastShiftEnd = currentTimeSec >= shiftEndSec;

            const todayStr = (typeof window.getPhilippinesDateString === 'function') ? window.getPhilippinesDateString(phNow) : phNow.toISOString().split('T')[0];
            const isTodayAttRec = (r) => r && (r.date === todayStr || r.shiftDate === todayStr || String(r.timeIn || '').startsWith(todayStr));
            const openTodayFromList = (studentAttendanceRecords || []).find(r => isTodayAttRec(r) && !!r.timeIn && !r.timeOut);
            const activeShift = (current && isTodayAttRec(current)) ? current : (current || openTodayFromList || null);
            const alreadyCompletedToday = (studentAttendanceRecords || []).some(r => isTodayAttRec(r) && !!r.timeOut);
            const absentTodayRec = (studentAttendanceRecords || []).find(r => isTodayAttRec(r) && String(r.status || '').trim().toLowerCase() === 'absent') || null;
            const isAbsentToday = !activeShift && !alreadyCompletedToday && Boolean(absentTodayRec);
            const uname = String(currentUser.username || '').trim().toLowerCase();
            const isFaceRegistered = Boolean(
              window.__studentFaceInfoCache?.[uname]?.registered ||
              window.__studentLiveProfile?.has_face_registered ||
              window.__studentLiveProfile?.face_descriptor ||
              (typeof localStorage !== 'undefined' && localStorage.getItem(`capstone_student_face_registered_${uname}`) === 'true')
            );

            return `<section class="attendance-card">
            <div class="section-heading-row">
              <div style="display:flex; align-items:center; gap:8px;">
                <h4 style="margin:0;">Today's Attendance</h4>
                <span class="student-badge student-badge-info" style="font-size:13px; font-weight:700;">Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} of 10</span>
              </div>
              <span class="student-badge ${activeShift ? 'student-badge-warning' : (alreadyCompletedToday ? 'student-badge-success' : (isAbsentToday ? 'student-badge-danger' : (isPastShiftEnd && !isWeekend && !isUndeployed ? 'student-badge-secondary' : 'student-badge-success')))}">${activeShift ? 'Active Shift' : (alreadyCompletedToday ? 'Completed' : (isAbsentToday ? 'Absent' : (isPastShiftEnd && !isWeekend && !isUndeployed ? 'Shift Closed' : 'Ready')))}</span>
            </div>
            <p class="muted">Log your daily attendance securely for Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} with biometric Face Capture (80%–100% profile match).</p>
            
            <div style="background:var(--bg-subtle, #f8fafc);border:1px solid var(--border-color, #e2e8f0);border-radius:12px;padding:16px;margin:16px 0;">
              ${activeShift ? `
                <div style="display:flex;flex-direction:column;gap:8px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="color:var(--text-muted, #64748b);font-size:15px;">Status:</span>
                    <strong style="color:${(activeShift.status === 'Late' || activeShift.status === 'Flagged') ? '#d97706' : '#16a34a'};display:inline-flex;align-items:center;gap:6px;">
                      <i class="fa-solid ${(activeShift.status === 'Late' || activeShift.status === 'Flagged') ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i> ${sanitizeHTML(activeShift.status || 'Present')}
                    </strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="color:var(--text-muted, #64748b);font-size:15px;">Time In:</span>
                    <strong style="color:var(--text-main, #0f172a);">${formatTime(activeShift.timeIn)}</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="color:var(--text-muted, #64748b);font-size:15px;">Verification:</span>
                    <span class="student-badge student-badge-success" style="font-size:13px;display:inline-flex;align-items:center;gap:4px;">
                      <i class="fa-solid fa-shield-halved"></i> Biometric Face Capture
                    </span>
                  </div>
                  ${(activeShift.status === 'Late' || activeShift.status === 'Flagged') ? (() => {
                    const curReason = (activeShift.lateReason || activeShift.late_reason || activeShift.reason || '').trim();
                    const activeShiftDate = activeShift.date || activeShift.shiftDate || todayStr;
                    return `
                      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:9px 12px;margin-top:4px;font-size:14px;color:#92400e;">
                        <div style="display:flex;justify-content:space-between;align-items:center;">
                          <div style="font-weight:700;display:flex;align-items:center;gap:5px;">
                            <i class="fa-solid fa-clock-rotate-left" style="color:#d97706;"></i> Late Time-In Explanation
                          </div>
                          <button type="button" class="btn btn-warning btn-small" style="padding:2px 8px;font-size:13px;font-weight:600;" onclick="window.openLateReasonModalForRecord(${activeShift.id || 0}, '${activeShiftDate}')">
                            ${curReason ? '<i class=\"fa-solid fa-pen\"></i> Edit Reason' : '<i class=\"fa-solid fa-pen\"></i> Submit Reason'}
                          </button>
                        </div>
                        ${curReason ? `<div style="margin-top:4px;color:#78350f;"><strong>Reason:</strong> ${sanitizeHTML(curReason)}</div>` : ''}
                      </div>
                    `;
                  })() : ''}
                </div>
                <div style="margin-top:16px;">
                  ${(() => {
                    const currentHour = phNow.getHours();
                    const currentMinute = phNow.getMinutes();
                    const isShiftCompletedTime = currentTimeSec >= shiftEndSec;
                    if (isShiftCompletedTime) {
                      return `
                        <button class="btn btn-primary" onclick="window.handleStudentTimeOut()" style="width:100%;justify-content:center;background:#ea580c;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;">
                          <i class="fa-solid fa-camera"></i> Timed Out
                        </button>
                      `;
                    }
                    return `
                      <div style="margin-bottom:8px;font-size:13.5px;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:6px 10px;display:flex;align-items:center;gap:6px;">
                        <i class="fa-solid fa-clock" style="color:#d97706;"></i>
                        <span>Shift ends at 5:00 PM (8 hrs/day). Early leave will record time out before scheduled end.</span>
                      </div>
                      <button class="btn btn-warning" onclick="window.handleStudentEarlyLeave()" style="width:100%;justify-content:center;background:#f59e0b;border:none;color:#fff;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;border-radius:8px;">
                        <i class="fa-solid fa-person-walking-arrow-right"></i> Early Leave
                      </button>
                    `;
                  })()}
                </div>
              ` : alreadyCompletedToday ? (() => {
                const todayRec = (studentAttendanceRecords || []).find(r => isTodayAttRec(r) && !!r.timeOut) || (studentAttendanceRecords || []).find(isTodayAttRec);
                const todayStatus = todayRec?.status || 'Present';
                const todayHrs = todayRec ? getHoursFromRecord(todayRec) : 0;
                return `
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span style="color:var(--text-muted, #64748b);font-size:15px;">Status:</span>
                      <strong style="color:${(todayStatus === 'Late' || todayStatus === 'Flagged') ? '#d97706' : '#16a34a'};display:inline-flex;align-items:center;gap:6px;">
                        <i class="fa-solid ${(todayStatus === 'Late' || todayStatus === 'Flagged') ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i> ${sanitizeHTML(todayStatus)} (Completed)
                      </strong>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span style="color:var(--text-muted, #64748b);font-size:15px;">Time In:</span>
                      <strong style="color:var(--text-main, #0f172a);">${todayRec?.timeIn ? sanitizeHTML(formatTime(todayRec.timeIn)) : '—'}</strong>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span style="color:var(--text-muted, #64748b);font-size:15px;">Time Out:</span>
                      <strong style="color:var(--text-main, #0f172a);">${todayRec?.timeOut ? sanitizeHTML(formatTime(todayRec.timeOut)) : '—'}</strong>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <span style="color:var(--text-muted, #64748b);font-size:15px;">Hours Rendered:</span>
                      <strong style="color:#16a34a;">${sanitizeHTML(String(todayHrs))}h</strong>
                    </div>
                  </div>
                `;
              })() : `
                <div style="display:flex;flex-direction:column;gap:8px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="color:var(--text-muted, #64748b);font-size:15px;">Status:</span>
                    ${isAbsentToday ? `
                      <span class="student-badge student-badge-danger" style="font-weight:600;background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;"><i class="fa-solid fa-triangle-exclamation mr-1"></i> Absent</span>
                    ` : isPastShiftEnd && !isWeekend && !isUndeployed ? `
                      <span class="student-badge student-badge-secondary" style="font-weight:600;">Shift Closed</span>
                    ` : `
                      ${(window.__studentIsLate || window.__studentLateReasonRequired) ? `
                      <span class="student-badge student-badge-warning" style="font-weight:700;background:#fef3c7;color:#b45309;border:1px solid #fde68a;"><i class="fa-solid fa-clock mr-1"></i> Late (${window.__studentMinutesLate || '15+'}m)</span>
                    ` : `
                      <span class="student-badge student-badge-secondary" style="font-weight:600;">Not Timed In</span>
                    `}
                    `}
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="color:var(--text-muted, #64748b);font-size:15px;">Security:</span>
                    <span style="font-size:13.5px;color:${isFaceRegistered ? '#16a34a' : '#d97706'};display:inline-flex;align-items:center;gap:4px;font-weight:600;">
                      <i class="fa-solid ${isFaceRegistered ? 'fa-face-smile' : 'fa-camera'}"></i> ${isFaceRegistered ? 'Face Capture (80%–100% Match)' : 'Profile Face Not Registered'}
                    </span>
                  </div>
                </div>
                <div style="margin-top:16px;">
                  ${(() => {
                    if (isUndeployed) {
                      return `
                        <div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#991b1b;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-triangle-exclamation" style="margin-top:2px;font-size:15.5px;"></i>
                          <div>
                            <strong>Deployment Required:</strong> You have not been deployed to a partner company yet. Please contact your Work Immersion Teacher to assign your company placement before recording attendance.
                          </div>
                        </div>
                        <button class="btn btn-secondary" type="button" onclick="showToast('Cannot Time In: You must be deployed to an accredited partner company first. Please contact your Work Immersion teacher.', 'error')" style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#cbd5e1;color:#475569;cursor:not-allowed;">
                          <i class="fa-solid fa-lock"></i> Time In Locked (Undeployed)
                        </button>
                      `;
                    }

                    if (alreadyCompletedToday) {
                      const todayRec = (studentAttendanceRecords || []).find(r => (r.date === todayStr || String(r.timeIn || '').startsWith(todayStr)));
                      const isTodayLate = todayRec && (todayRec.status === 'Late' || todayRec.status === 'Flagged');
                      const todayReason = isTodayLate ? (todayRec.lateReason || todayRec.late_reason || todayRec.reason || '').trim() : '';
                      const isTodayEarlyLeave = Boolean(todayRec && (todayRec.earlyLeave || todayRec.early_leave || todayRec.earlyLeaveReason || /\bearly leave\b/i.test(String(todayRec.remarks || ''))));
                      const todayEarlyReason = (todayRec?.earlyLeaveReason || todayRec?.early_leave_reason || (String(todayRec?.remarks || '').match(/\bEarly Leave:\s*([^|\r\n]+)/i)?.[1] || '')).trim();
                      const isTodayVerified = Boolean(todayRec?.verified || String(todayRec?.teacherStatus || '').toLowerCase() === 'verified' || String(todayRec?.supervisorStatus || '').toLowerCase() === 'approved' || String(todayRec?.status || '').toLowerCase() === 'approved');
                      const todayDateStr = todayRec ? (todayRec.date || todayStr) : todayStr;
                      return `
                        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#166534;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-circle-check" style="margin-top:2px;font-size:15.5px;color:#16a34a;"></i>
                          <div>
                            <strong>${isTodayEarlyLeave ? 'Early Leave Submitted &amp; Shift Closed:' : 'Shift Completed for Today:'}</strong> You have recorded both Time In and Time Out for today's immersion session.
                          </div>
                        </div>
                        ${isTodayEarlyLeave ? `
                          <div style="background:${isTodayVerified ? '#f0fdf4' : '#fffbeb'};border:1px solid ${isTodayVerified ? '#86efac' : '#fde68a'};border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:${isTodayVerified ? '#166534' : '#92400e'};">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                              <strong style="display:inline-flex;align-items:center;gap:5px;"><i class="fa-solid fa-person-walking-arrow-right" style="color:${isTodayVerified ? '#16a34a' : '#d97706'};"></i> Early Leave Logged</strong>
                              <span class="student-badge ${isTodayVerified ? 'student-badge-success' : 'student-badge-warning'}" style="font-size:12px;">${isTodayVerified ? 'Verified' : 'Pending Verification'}</span>
                            </div>
                            ${todayEarlyReason ? `<div style="margin-top:4px;"><strong>Reason:</strong> ${sanitizeHTML(todayEarlyReason)}</div>` : ''}
                          </div>
                        ` : ''}
                        ${isTodayLate ? `
                          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:#92400e;">
                            <div style="display:flex;justify-content:space-between;align-items:center;">
                              <strong style="display:inline-flex;align-items:center;gap:5px;"><i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i> Flagged Late for Today</strong>
                              <button type="button" class="btn btn-warning btn-small" style="padding:2px 8px;font-size:13px;font-weight:600;" onclick="window.openLateReasonModalForRecord(${todayRec ? (todayRec.id || 0) : 0}, '${todayDateStr}')">
                                ${todayReason ? '<i class=\"fa-solid fa-pen\"></i> Edit Reason' : '<i class=\"fa-solid fa-pen\"></i> Submit Reason'}
                              </button>
                            </div>
                            ${todayReason ? `<div style="margin-top:4px;"><strong>Reason:</strong> ${sanitizeHTML(todayReason)}</div>` : ''}
                          </div>
                        ` : ''}
                        ${(todayRec && (todayRec.isAutoTimedOut || todayRec.needsTimeoutReason || (typeof todayRec.remarks === 'string' && todayRec.remarks.includes('Auto-timed out')))) ? `
                          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:#92400e;">
                            <div style="display:flex;justify-content:space-between;align-items:center;">
                              <strong style="display:inline-flex;align-items:center;gap:5px;">
                                <i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i> Auto-Timed Out (Forgot to Time Out)
                              </strong>
                              <button type="button" class="btn btn-warning btn-small" style="padding:2px 8px;font-size:13px;font-weight:600;" onclick="window.openForgotTimeoutModal(${todayRec.id || 0}, '${todayDateStr}')">
                                ${(todayRec.timeoutReason || todayRec.timeout_reason) ? '<i class=\"fa-solid fa-pen\"></i> Edit Reason' : '<i class=\"fa-solid fa-pen\"></i> Submit Reason'}
                              </button>
                            </div>
                            ${(todayRec.timeoutReason || todayRec.timeout_reason) ? `
                              <div style="margin-top:4px;color:#78350f;"><strong>Reason:</strong> ${sanitizeHTML(todayRec.timeoutReason || todayRec.timeout_reason)}</div>
                            ` : `
                              <p style="margin:4px 0 0 0;font-size:13.5px;color:#b45309;">Your shift auto-timed out at 5:00 PM after the 30-minute grace window. Please provide your reason for missing time-out.</p>
                            `}
                          </div>
                        ` : ''}
                        <button class="btn btn-secondary" type="button" disabled style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#cbd5e1;color:#475569;cursor:not-allowed;">
                          <i class="fa-solid fa-lock"></i> Attendance Completed Today
                        </button>
                      `;
                    }

                    if (isWeekend) {
                      return `
                        <div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#991b1b;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-calendar-xmark" style="margin-top:2px;font-size:15.5px;"></i>
                          <div>
                            <strong>Weekend Attendance Closed:</strong> Work immersion shifts are scheduled Monday through Friday only. Attendance recording is closed on weekends.
                          </div>
                        </div>
                        <button class="btn btn-secondary" type="button" disabled style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#cbd5e1;color:#475569;cursor:not-allowed;">
                          <i class="fa-solid fa-lock"></i> Time In Closed (Weekend)
                        </button>
                      `;
                    }

                    if (isAbsentToday) {
                      const absentReason = absentTodayRec ? (absentTodayRec.absenceReason || absentTodayRec.absence_reason || absentTodayRec.lateReason || absentTodayRec.late_reason || absentTodayRec.reason || '').trim() : '';
                      return `
                        <div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#92400e;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-triangle-exclamation" style="margin-top:2px;font-size:15.5px;color:#dc2626;"></i>
                          <div>
                            <strong>Recorded Absent:</strong> Today's attendance record is marked Absent. You may submit an explanation for coordinator review.
                          </div>
                        </div>
                        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:#92400e;">
                          <div style="display:flex;justify-content:space-between;align-items:center;">
                            <strong style="display:inline-flex;align-items:center;gap:5px;"><i class="fa-solid fa-triangle-exclamation" style="color:#d97706;"></i> Absence Reason</strong>
                            <button type="button" class="btn btn-warning btn-small" style="padding:2px 8px;font-size:13px;font-weight:600;" onclick="window.openLateReasonModalForRecord(${absentTodayRec ? (absentTodayRec.id || 0) : 0}, '${todayStr}')">
                              ${absentReason ? '<i class=\"fa-solid fa-pen\"></i> Edit Reason' : '<i class=\"fa-solid fa-pen\"></i> Submit Reason'}
                            </button>
                          </div>
                          ${absentReason ? `<div style="margin-top:4px;"><strong>Reason:</strong> ${sanitizeHTML(absentReason)}</div>` : ''}
                        </div>
                        <button class="btn btn-secondary" type="button" disabled style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;cursor:not-allowed;">
                          <i class="fa-solid fa-user-xmark"></i> Marked Absent
                        </button>
                      `;
                    }

                    if (isPastShiftEnd) {
                      return `
                        <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#475569;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-clock" style="margin-top:2px;font-size:15.5px;color:#64748b;"></i>
                          <div>
                            <strong>Shift Closed:</strong> Scheduled shift hours ended at ${formatTime('1970-01-01T' + shiftEndTimeStr)} for today. Time In is closed.
                          </div>
                        </div>
                        <button class="btn btn-secondary" type="button" disabled style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#cbd5e1;color:#475569;cursor:not-allowed;">
                          <i class="fa-solid fa-lock"></i> Time In Closed (Shift Ended)
                        </button>
                      `;
                    }

                    if (isBeforeShift) {
                      return `
                        <div style="background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:12px 14px;margin-bottom:10px;font-size:14px;color:#92400e;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-clock" style="margin-top:2px;font-size:15.5px;"></i>
                          <div>
                            <strong>Early Clock-In Closed:</strong> Scheduled shift hours begin at ${formatTime('1970-01-01T' + shiftStartTimeStr)}. Time In is not open yet.
                          </div>
                        </div>
                        <button class="btn btn-secondary" type="button" disabled style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#cbd5e1;color:#475569;cursor:not-allowed;">
                          <i class="fa-solid fa-lock"></i> Time In Closed (Shift Starts at ${formatTime('1970-01-01T' + shiftStartTimeStr)})
                        </button>
                      `;
                    }

                    if (window.__studentLateReasonRequired) {
                      return `
                        <div style="background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:#92400e;display:flex;align-items:flex-start;gap:8px;">
                          <i class="fa-solid fa-clock" style="margin-top:1px;color:#d97706;"></i>
                          <span>You are ${window.__studentMinutesLate || 15} minutes late past scheduled start (${formatTime('1970-01-01T' + shiftStartTimeStr)}). You can still time in — please specify your reason to proceed.</span>
                        </div>
                        <button class="btn btn-warning" type="button" onclick="window.openLateReasonModal()" style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#f59e0b;color:#fff;border:none;border-radius:8px;">
                          <i class="fa-solid fa-pen"></i> Specify Late Reason &amp; Time In
                        </button>
                      `;
                    }

                    if (!isFaceRegistered) {
                      return `
                        <div style="background:#fffbeb;border:1.5px solid #fde68a;border-radius:10px;padding:12px 14px;margin-bottom:12px;font-size:14px;color:#92400e;display:flex;align-items:flex-start;gap:10px;">
                          <i class="fa-solid fa-triangle-exclamation" style="margin-top:2px;font-size:16px;color:#d97706;flex-shrink:0;"></i>
                          <div>
                            <strong>Profile Face Registration Required:</strong>
                            Please register your face in your Profile before clocking in. Face Capture requires an 80% to 100% match against your registered profile scan.
                            <div style="margin-top:6px;">
                              <button type="button" class="btn btn-warning btn-small" onclick="if(window.navigateToStudentSection){window.navigateToStudentSection('profile');}else if(window.studentEnrollFacialBiometrics){window.studentEnrollFacialBiometrics();}" style="font-size:13.5px;padding:4px 10px;font-weight:700;">
                                <i class="fa-solid fa-camera"></i> Register Face in Profile
                              </button>
                            </div>
                          </div>
                        </div>
                        <button class="btn btn-primary" onclick="window.handleStudentTimeIn()" style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;">
                          <i class="fa-solid fa-camera"></i> Face Capture Time In
                        </button>
                      `;
                    }

                    if (window.__studentSubmittedLateReason) {
                      return `
                        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:14px;color:#166534;">
                          <strong>Late Reason Recorded:</strong> ${sanitizeHTML(String(window.__studentSubmittedLateReason))}
                        </div>
                        <button class="btn btn-warning" onclick="window.handleStudentTimeIn()" style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;background:#f59e0b;color:#fff;border:none;border-radius:8px;">
                          <i class="fa-solid fa-camera"></i> Face Capture Time In (Late)
                        </button>
                      `;
                    }

                    return `
                      <button class="btn btn-primary" onclick="window.handleStudentTimeIn()" style="width:100%;justify-content:center;padding:12px;font-weight:700;display:inline-flex;align-items:center;gap:8px;">
                        <i class="fa-solid fa-camera"></i> Face Capture Time In
                      </button>
                    `;
                  })()}
                </div>
              `}
            </div>

            <div class="student-metric-grid">
              <div class="student-metric-card"><strong>${totalHours}h</strong><span>Total rendered</span></div>
              <div class="student-metric-card"><strong>${attendanceRate}%</strong><span>Attendance rate</span></div>
              <div class="student-metric-card"><strong>${attendanceRecords.length}</strong><span>Sessions logged</span></div>
            </div>
          </section>`;
        })()}
          </div>
        </div>
      `;
  return html;
}
