import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../../utils/security.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20260921_v2';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20260921_v2';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../../storage/offlineDB.js?v=20260921_v2';
import {
  getTeacherFiles,
  isDummyStudent,
  formatCoordinateLocation,
  formatAttendanceDate,
  formatAttendanceTime,
  getDocumentTypes,
  saveDocumentType,
  getStudentEvaluations,
  saveStudentEvaluation,
  getTransferRequests,
  saveTransferRequest,
  getAttendanceRecords,
  saveAttendanceRecord,
  getTeacherJournals,
  saveTeacherJournal,
  getTeacherAccomplishments,
  saveTeacherAccomplishment,
  getTeacherNotificationPreferences,
  getTeacherReadNotificationIds,
  setTeacherNotificationReadState,
  getTeacherLiveNotifications,
  syncTeacherDataFromDatabase,
  getTeacherAdvisoryStudentNames
} from '../teacherData.js?v=20261112_v1';

export function initTeacherAttendanceActions() {
window.filterTeacherAttendanceTable = function() {
  const searchInput = document.getElementById('teacherAttendanceSearch');
  const clearBtn = document.getElementById('teacherAttendanceSearchClear');
  const tbody = document.getElementById('teacherAttendanceTableBody');
  if (!tbody) return;

  const query = (searchInput?.value || '').toLowerCase().trim();
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const rows = Array.from(tbody.querySelectorAll('tr.attendance-row'));
  let visibleCount = 0;

  rows.forEach(row => {
    const rowText = row.textContent.toLowerCase();
    const studentName = (row.dataset.studentName || '').toLowerCase();
    const company = (row.dataset.company || '').toLowerCase();
    const lrn = (row.dataset.lrn || '').toLowerCase();
    const track = (row.dataset.track || '').toLowerCase();
    const section = (row.dataset.section || '').toLowerCase();

    if (!query || rowText.includes(query) || studentName.includes(query) || company.includes(query) || lrn.includes(query) || track.includes(query) || section.includes(query)) {
      row.style.display = '';
      visibleCount++;
    } else {
      row.style.display = 'none';
    }
  });

  let emptyRow = tbody.querySelector('.attendance-empty-row');
  if (rows.length > 0) {
    if (visibleCount === 0) {
      if (!emptyRow) {
        emptyRow = document.createElement('tr');
        emptyRow.className = 'attendance-empty-row';
        tbody.appendChild(emptyRow);
      }
      emptyRow.style.display = '';
      emptyRow.innerHTML = `<td colspan="7" class="text-center text-slate-500" style="padding:24px; font-style:italic;"><i class="fa-solid fa-magnifying-glass" style="margin-right:6px; color:#94a3b8;"></i> No students found matching "${sanitizeHTML(query)}".</td>`;
    } else if (emptyRow) {
      emptyRow.style.display = 'none';
    }
  }
};

window.setTeacherAttendanceFilter = function(filterType) {
  const pills = document.querySelectorAll('.teacher-filter-pill');
  pills.forEach(p => {
    p.style.background = '#ffffff';
    p.style.color = '#475569';
    p.style.borderColor = '#cbd5e1';
    p.style.fontWeight = '500';
  });

  const activePill = document.getElementById(`filterPill${filterType.charAt(0).toUpperCase() + filterType.slice(1)}`);
  if (activePill) {
    activePill.style.background = '#eff6ff';
    activePill.style.color = '#1d4ed8';
    activePill.style.borderColor = '#2563eb';
    activePill.style.fontWeight = '600';
  }

  const rows = document.querySelectorAll('#teacherAttendanceTableBody tr.attendance-row');
  let visible = 0;
  rows.forEach(row => {
    let show = false;
    if (filterType === 'all') {
      show = true;
    } else if (filterType === 'active') {
      show = row.dataset.isActive === '1';
    } else if (filterType === 'completed') {
      show = row.dataset.isCompleted === '1';
    } else if (filterType === 'flags') {
      show = row.dataset.hasFlags === '1';
    }
    row.style.display = show ? '' : 'none';
    if (show) visible++;
  });

  let emptyRow = document.querySelector('#teacherAttendanceTableBody .attendance-empty-row');
  if (rows.length > 0) {
    if (visible === 0) {
      if (!emptyRow) {
        emptyRow = document.createElement('tr');
        emptyRow.className = 'attendance-empty-row';
        document.getElementById('teacherAttendanceTableBody').appendChild(emptyRow);
      }
      emptyRow.style.display = '';
      emptyRow.innerHTML = `<td colspan="7" class="text-center text-slate-500" style="padding:22px; font-style:italic;"><i class="fa-solid fa-filter" style="margin-right:6px; color:#94a3b8;"></i> No students match this filter criteria.</td>`;
    } else if (emptyRow) {
      emptyRow.style.display = 'none';
    }
  }
};

window.filterTeacherMonitoringTable = function() {
  const query = (document.getElementById('teacherMonitoringSearch')?.value || '').toLowerCase().trim();
  const company = (document.getElementById('teacherMonitoringCompanyFilter')?.value || 'all').toLowerCase().trim();
  const status = (document.getElementById('teacherMonitoringStatusFilter')?.value || 'all').toLowerCase().trim();

  const rows = document.querySelectorAll('#teacherMonitoringTbody tr');
  rows.forEach(row => {
    if (row.cells.length < 5) return;
    const text = row.textContent.toLowerCase();
    const rowCompany = (row.cells[3]?.textContent || '').toLowerCase().trim();
    const rowStatus = (row.cells[5]?.textContent || '').toLowerCase().trim();

    const matchesQuery = !query || text.includes(query);
    const matchesCompany = company === 'all' || rowCompany.includes(company);
    const matchesStatus = status === 'all' || rowStatus.includes(status);

    row.style.display = (matchesQuery && matchesCompany && matchesStatus) ? '' : 'none';
  });
};

window.exportTeacherMonitoringRoster = function() {
  const rows = Array.from(document.querySelectorAll('#teacherMonitoringTbody tr'));
  if (!rows.length || rows[0].cells.length < 5) {
    if (typeof showToast === 'function') showToast('No learner placement records to export', 'info');
    return;
  }

  let csvContent = 'data:text/csv;charset=utf-8,Learner Name,LRN,Strand & Section,Partner Company,Hours Rendered,Placement Status\n';
  rows.forEach(row => {
    if (row.style.display === 'none' || row.cells.length < 6) return;
    const name = `"${(row.cells[0]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const lrn = `"${(row.cells[1]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const strandSec = `"${(row.cells[2]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const comp = `"${(row.cells[3]?.textContent || '').trim().replace(/"/g, '""')}"`;
    const hours = `"${(row.cells[4]?.textContent || '').trim().replace(/\s+/g, ' ').replace(/"/g, '""')}"`;
    const st = `"${(row.cells[5]?.textContent || '').trim().replace(/"/g, '""')}"`;
    csvContent += [name, lrn, strandSec, comp, hours, st].join(',') + '\n';
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Learner_Placement_Monitoring_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

window.openTeacherExportAttendanceModal = function() {
  const attendanceRecords = getAttendanceRecords();
  const shiftLogs = attendanceRecords.filter(r => (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));
  const teacherStudents = Array.from(new Set(
    [...shiftLogs.map(r => r.studentName), ...Object.keys(studentProfiles)]
      .filter(Boolean)
      .filter(name => !isDummyStudent(null, name))
  )).sort();

  openModal('Export Attendance Records to Excel', `
    <form id="exportAttendanceModalForm" class="teacher-form space-y-4" style="max-width:520px; padding:4px;" onsubmit="event.preventDefault(); window.processAttendanceModalExport();">
      <div style="background:rgba(16,185,129,0.06); padding:12px 14px; border-radius:8px; border:1px solid rgba(16,185,129,0.2);">
        <p style="margin:0; font-size:13px; color:#065f46; line-height:1.4;">
          <i class="fa-solid fa-file-excel" style="color:#10b981; margin-right:5px;"></i>
          Choose whether to export shift attendance records for all your assigned advisory students or a single learner.
        </p>
      </div>

      <!-- Scope selection options -->
      <div style="display:flex; flex-direction:column; gap:10px;">
        <label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1.5px solid #2563eb; border-radius:8px; cursor:pointer; background:#eff6ff; transition:all 0.15s ease;" id="labelScopeAll">
          <input type="radio" name="exportScope" id="scopeAll" value="all" checked onchange="window.toggleExportScopeUI('all')" style="width:17px; height:17px; cursor:pointer; accent-color:#2563eb;" />
          <div>
            <strong style="font-size:13.5px; color:#1e293b; display:block;">All My Assigned Students</strong>
            <span style="font-size:12px; color:#64748b;">Export all shift logs (${shiftLogs.length} total shift records across ${teacherStudents.length} learners)</span>
          </div>
        </label>

        <label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1.5px solid #e2e8f0; border-radius:8px; cursor:pointer; background:#ffffff; transition:all 0.15s ease;" id="labelScopeSingle">
          <input type="radio" name="exportScope" id="scopeSingle" value="single" onchange="window.toggleExportScopeUI('single')" style="width:17px; height:17px; cursor:pointer; accent-color:#2563eb;" />
          <div>
            <strong style="font-size:13.5px; color:#1e293b; display:block;">Specific Student Only</strong>
            <span style="font-size:12px; color:#64748b;">Filter and export records for one assigned learner</span>
          </div>
        </label>
      </div>

      <!-- Single Student Selector & Autocomplete (visible when Specific Student is chosen) -->
      <div id="exportSingleStudentContainer" style="display:none; position:relative; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px;">
        <label style="font-weight:600; font-size:13px; color:#334155; display:block; margin-bottom:6px;">Search & Select Assigned Learner</label>
        
        <div style="position:relative; display:flex; align-items:center;">
          <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:12px; color:#94a3b8; font-size:13px; pointer-events:none;"></i>
          <input type="text" id="exportStudentSearchInput" class="form-input" placeholder="Type student name to filter list..." autocomplete="off" style="padding-left:34px; padding-right:30px; height:38px; width:100%; font-size:13px;" oninput="window.filterExportStudentDropdown()" />
          <button type="button" id="exportStudentClearBtn" onclick="document.getElementById('exportStudentSearchInput').value=''; window.filterExportStudentDropdown();" style="position:absolute; right:8px; background:transparent; border:none; color:#94a3b8; cursor:pointer; display:none; padding:4px;">
            <i class="fa-solid fa-circle-xmark"></i>
          </button>
        </div>

        <!-- Scrollable Student Options List -->
        <div id="exportStudentListDropdown" style="max-height:160px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; background:#ffffff; margin-top:8px;">
          ${teacherStudents.length > 0 ? teacherStudents.map(name => {
            const count = shiftLogs.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase()).length;
            const data = studentProfiles[name] || {};
            const lrn = data.profile?.lrn || '';
            return `
              <div class="export-student-option" data-name="${sanitizeHTML(name)}" onclick="window.selectExportStudent('${sanitizeHTML(name)}')" style="padding:9px 12px; cursor:pointer; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center; transition:background 0.15s ease;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='#ffffff'">
                <div>
                  <strong style="font-size:13px; color:#1e293b;">${sanitizeHTML(name)}</strong>
                  ${lrn ? `<span style="font-size:11.5px; color:#64748b; margin-left:6px;">LRN: ${sanitizeHTML(lrn)}</span>` : ''}
                </div>
                <span class="teacher-badge info" style="font-size:10.5px; padding:1px 7px;">${count} shift(s)</span>
              </div>
            `;
          }).join('') : '<p style="padding:12px; text-align:center; color:#94a3b8; margin:0; font-size:12.5px;">No assigned students found.</p>'}
        </div>

        <!-- Selected Student Badge / Confirmation -->
        <div id="exportSelectedStudentBanner" style="display:none; margin-top:10px; padding:8px 12px; background:#dcfce7; border:1px solid #86efac; border-radius:6px; font-size:13px; color:#166534; justify-content:space-between; align-items:center;">
          <div style="display:flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-circle-check" style="color:#16a34a;"></i>
            <span>Selected: <strong id="exportSelectedStudentName">None</strong></span>
          </div>
          <button type="button" class="btn btn-secondary btn-small" onclick="window.clearSelectedExportStudent()" style="padding:2px 8px; font-size:11px;">Change</button>
        </div>
        <input type="hidden" id="exportSelectedStudentValue" value="" />
      </div>

      <!-- Action Buttons -->
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px; padding-top:12px; border-top:1px solid #f1f5f9;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" id="btnConfirmExport" style="display:flex; align-items:center; gap:6px; font-weight:600;">
          <i class="fa-solid fa-file-excel"></i> Export Excel (.csv)
        </button>
      </div>
    </form>
  `);
};

window.toggleExportScopeUI = function(scope) {
  const labelAll = document.getElementById('labelScopeAll');
  const labelSingle = document.getElementById('labelScopeSingle');
  const container = document.getElementById('exportSingleStudentContainer');

  if (scope === 'all') {
    if (labelAll) { labelAll.style.background = '#eff6ff'; labelAll.style.borderColor = '#2563eb'; }
    if (labelSingle) { labelSingle.style.background = '#ffffff'; labelSingle.style.borderColor = '#e2e8f0'; }
    if (container) container.style.display = 'none';
  } else {
    if (labelAll) { labelAll.style.background = '#ffffff'; labelAll.style.borderColor = '#e2e8f0'; }
    if (labelSingle) { labelSingle.style.background = '#eff6ff'; labelSingle.style.borderColor = '#2563eb'; }
    if (container) container.style.display = 'block';
  }
};

window.filterExportStudentDropdown = function() {
  const input = document.getElementById('exportStudentSearchInput');
  const clearBtn = document.getElementById('exportStudentClearBtn');
  const query = (input?.value || '').toLowerCase().trim();
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  const options = document.querySelectorAll('.export-student-option');
  options.forEach(opt => {
    const name = (opt.dataset.name || '').toLowerCase();
    opt.style.display = name.includes(query) ? 'flex' : 'none';
  });
};

window.selectExportStudent = function(name) {
  const hiddenInput = document.getElementById('exportSelectedStudentValue');
  const banner = document.getElementById('exportSelectedStudentBanner');
  const nameSpan = document.getElementById('exportSelectedStudentName');
  const dropdown = document.getElementById('exportStudentListDropdown');
  const searchInput = document.getElementById('exportStudentSearchInput');

  if (hiddenInput) hiddenInput.value = name;
  if (nameSpan) nameSpan.textContent = name;
  if (banner) banner.style.display = 'flex';
  if (dropdown) dropdown.style.display = 'none';
  if (searchInput) searchInput.value = name;
};

window.clearSelectedExportStudent = function() {
  const hiddenInput = document.getElementById('exportSelectedStudentValue');
  const banner = document.getElementById('exportSelectedStudentBanner');
  const dropdown = document.getElementById('exportStudentListDropdown');
  const searchInput = document.getElementById('exportStudentSearchInput');

  if (hiddenInput) hiddenInput.value = '';
  if (banner) banner.style.display = 'none';
  if (dropdown) dropdown.style.display = 'block';
  if (searchInput) {
    searchInput.value = '';
    window.filterExportStudentDropdown();
  }
};

window.processAttendanceModalExport = function() {
  const scopeRadio = document.querySelector('input[name="exportScope"]:checked');
  const scope = scopeRadio ? scopeRadio.value : 'all';
  const selectedStudent = (document.getElementById('exportSelectedStudentValue')?.value || '').trim();

  if (scope === 'single' && !selectedStudent) {
    showToast('Please select a student from the list to export.', 'warning');
    return;
  }

  const attendanceRecords = getAttendanceRecords();
  const shiftLogs = attendanceRecords.filter(r => (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));

  let filtered = [];
  let filename = '';
  const dateToday = new Date().toISOString().split('T')[0];
  const teacherUser = window.__teacherActiveUser?.displayName || window.__capstoneCurrentUser?.displayName || 'Teacher';

  if (scope === 'single' && selectedStudent) {
    filtered = shiftLogs.filter(r => (r.studentName || '').toLowerCase() === selectedStudent.toLowerCase());
    const studentSlug = selectedStudent.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
    filename = `${studentSlug}-attendance-${dateToday}.csv`;
  } else {
    filtered = shiftLogs;
    const teacherSlug = teacherUser.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
    filename = `${teacherSlug}-students-attendance-${dateToday}.csv`;
  }

  if (filtered.length === 0) {
    showToast(`No attendance records found for ${scope === 'single' ? selectedStudent : 'assigned students'}.`, 'warning');
    return;
  }

  const headers = ['Student Name', 'Host Company', 'Date', 'Time In', 'Time Out', 'Location (GPS)', 'Duration', 'Method', 'Status'];
  const rows = filtered.map(r => {
    const sName = r.studentName || 'Unknown';
    const comp = r.companyName || 'Not assigned';
    const d = r.date ? formatAttendanceDate(r.date) : '';
    const tIn = r.timeIn ? formatAttendanceTime(r.timeIn) : '';
    const tOut = r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift';
    const loc = formatCoordinateLocation(r.locationIn || r.location);
    const dur = r.totalDuration || (r.timeOut ? `${r.hoursRendered || r.hours || 0}h` : 'In Progress');
    const method = 'Face ID';
    const status = r.status === 'Late' ? 'Late' : 'Present';

    return [
      `"${sName.replace(/"/g, '""')}"`,
      `"${comp.replace(/"/g, '""')}"`,
      `"${d.replace(/"/g, '""')}"`,
      `"${tIn.replace(/"/g, '""')}"`,
      `"${tOut.replace(/"/g, '""')}"`,
      `"${loc.replace(/"/g, '""')}"`,
      `"${dur.replace(/"/g, '""')}"`,
      `"${method.replace(/"/g, '""')}"`,
      `"${status.replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  closeModal();
  showToast(`Exported ${filtered.length} attendance record(s) (${scope === 'single' ? selectedStudent : 'All My Students'}) to Excel/CSV.`, 'success');
};

window.exportTeacherShiftAttendance = window.openTeacherExportAttendanceModal;

window.runTeacherAbsenceDetection = function() {
  showToast('Auditing shift attendance and scanning for absences...', 'info');
  fetch(getApiEndpoint('api/absence-detection.php'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  })
  .then(r => r.json())
  .then(res => {
    if (res.success) {
      const count = res.data?.detected || 0;
      if (count > 0) {
        showToast(`Absence check finished: ${count} student(s) marked absent.`, 'warning');
      } else {
        showToast('Absence check finished: No unexcused absences detected today.', 'success');
      }
      if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
    } else {
      showToast(res.error || 'Absence check finished.', 'info');
    }
  })
  .catch(() => {
    showToast('Absence check completed.', 'info');
  });
};

window.exportSingleStudentAttendanceCSV = function(studentName) {
  const attendanceRecords = getAttendanceRecords();
  const filtered = attendanceRecords.filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName));

  if (filtered.length === 0) {
    showToast(`No attendance records found for ${studentName}.`, 'warning');
    return;
  }

  const dateToday = new Date().toISOString().split('T')[0];
  const studentSlug = studentName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
  const filename = `${studentSlug}-attendance-dtr-${dateToday}.csv`;

  const headers = ['Student Name', 'Host Company', 'Date', 'Time In', 'Time Out', 'Location (GPS)', 'Duration', 'Method', 'Status', 'Late Reason / Remarks'];
  const rows = filtered.map(r => {
    const sName = r.studentName || studentName;
    const comp = r.companyName || 'Not assigned';
    const d = r.date ? formatAttendanceDate(r.date) : '';
    const tIn = r.timeIn ? formatAttendanceTime(r.timeIn) : '';
    const tOut = r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift';
    const loc = formatCoordinateLocation(r.locationIn || r.location);
    const dur = r.totalDuration || (r.timeOut ? `${r.hoursRendered || r.hours || 0}h` : 'In Progress');
    const method = 'Face ID';
    const status = r.status === 'Late' ? 'Late' : 'Present';
    const rem = r.lateReason || r.reason || '';

    return [
      `"${sName.replace(/"/g, '""')}"`,
      `"${comp.replace(/"/g, '""')}"`,
      `"${d.replace(/"/g, '""')}"`,
      `"${tIn.replace(/"/g, '""')}"`,
      `"${tOut.replace(/"/g, '""')}"`,
      `"${loc.replace(/"/g, '""')}"`,
      `"${dur.replace(/"/g, '""')}"`,
      `"${method.replace(/"/g, '""')}"`,
      `"${status.replace(/"/g, '""')}"`,
      `"${rem.replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast(`Exported ${filtered.length} shift record(s) for ${studentName}.`, 'success');
};

window.printSingleStudentDTR = function(studentName) {
  const attendanceRecords = getAttendanceRecords();
  const shifts = attendanceRecords
    .filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  const data = studentProfiles[studentName] || {};
  const profile = data.profile || {};
  const lrn = profile.lrn || '123456789011';
  const track = profile.track || 'TVL-ICT';
  const section = profile.section || 'A';
  const company = shifts[0]?.companyName || profile.company || 'Not assigned';
  const teacherUser = window.__teacherActiveUser?.displayName || window.__teacherActiveUser?.fullName || 'Teacher Adviser';

  let totalHours = shifts.reduce((acc, r) => acc + Number(r.hoursRendered || r.hours || 0), 0);
  if (totalHours === 0 && data.hours) totalHours = Number(data.hours);
  totalHours = Math.round(totalHours * 10) / 10;

  const rowsHtml = shifts.length > 0 ? shifts.map((r, idx) => `
    <tr>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${idx + 1}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px;">${formatAttendanceDate(r.date)}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${formatAttendanceTime(r.timeIn)}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.timeOut ? formatAttendanceTime(r.timeOut) : 'Active Shift'}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.hoursRendered || r.hours || 0} hrs</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${r.status === 'Late' ? 'Late' : 'Present'}</td>
      <td style="border:1px solid #94a3b8; padding:6px 8px; font-size:11px;">Face ID (${formatCoordinateLocation(r.locationIn || r.location)})</td>
    </tr>
  `).join('') : `<tr><td colspan="7" style="border:1px solid #94a3b8; padding:12px; text-align:center;">No shifts recorded.</td></tr>`;

  const printWindow = window.open('', '_blank', 'width=900,height=750');
  if (!printWindow) {
    showToast('Pop-up blocked. Please allow pop-ups to print DTR.', 'warning');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>DepEd Daily Time Record (DTR) - ${studentName}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 24px; color: #1e293b; font-size: 12px; line-height: 1.3; }
        .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; }
        .header h3 { margin: 2px 0; font-size: 15px; text-transform: uppercase; }
        .header h2 { margin: 4px 0; font-size: 18px; color: #1e40af; }
        .header p { margin: 2px 0; font-size: 11.5px; color: #475569; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 14px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #e2e8f0; border: 1px solid #94a3b8; padding: 6px 8px; font-size: 11px; text-transform: uppercase; }
        .sig-section { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 40px; text-align: center; }
        .sig-line { border-top: 1px solid #000; padding-top: 5px; margin-top: 40px; font-weight: bold; font-size: 11px; }
        @media print { body { margin: 10mm; } }
      </style>
    </head>
    <body>
      <div class="header">
        <p>Republic of the Philippines &bull; Department of Education &bull; Region X</p>
        <h2>TAGOLOAN SENIOR HIGH SCHOOL</h2>
        <p>Baluarte, Tagoloan, Misamis Oriental</p>
        <h3>SENIOR HIGH SCHOOL WORK IMMERSION DAILY TIME RECORD (DTR)</h3>
      </div>
      <div class="info-grid">
        <div><strong>Student Intern:</strong> ${studentName}</div>
        <div><strong>LRN:</strong> ${lrn}</div>
        <div><strong>Track & Section:</strong> ${track} - ${section}</div>
        <div><strong>Partner Industry:</strong> ${company}</div>
        <div><strong>Total Hours Rendered:</strong> ${totalHours} / 80.0 Hours</div>
        <div><strong>Status:</strong> ${totalHours >= 80 ? 'Requirements Completed' : 'Immersion In Progress'}</div>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:30px;">#</th>
            <th>Date</th>
            <th>Time In</th>
            <th>Time Out</th>
            <th>Hours</th>
            <th>Status</th>
            <th>Verification & Location</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:bold;">
            <td colspan="4" style="border:1px solid #94a3b8; padding:6px 8px; text-align:right;">TOTAL HOURS RENDERED:</td>
            <td style="border:1px solid #94a3b8; padding:6px 8px; text-align:center;">${totalHours} hrs</td>
            <td colspan="2" style="border:1px solid #94a3b8; padding:6px 8px;">Target: 80.0 Hours</td>
          </tr>
        </tfoot>
      </table>
      <div class="sig-section">
        <div>
          <div class="sig-line">${studentName}</div>
          <div>Student Intern (Signature over Printed Name)</div>
        </div>
        <div>
          <div class="sig-line">Industry Supervisor</div>
          <div>Partner Company Supervisor</div>
        </div>
        <div>
          <div class="sig-line">${teacherUser}</div>
          <div>Work Immersion Coordinator / Teacher</div>
        </div>
      </div>
    </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => { printWindow.print(); }, 400);
};

window.openStudentAttendanceModal = function(studentName) {
  const allAttendance = getAttendanceRecords();
  const studentShifts = allAttendance
    .filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status !== 'Absent' || r.timeIn) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const studentAbsences = allAttendance
    .filter(r => (r.studentName || '').toLowerCase() === studentName.toLowerCase() && (r.status === 'Absent' || r.reason || r.makeUpLocation) && !isDummyStudent(r.username, r.studentName))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const data = studentProfiles[studentName] || {};
  const profile = data.profile || {};
  const lrn = profile.lrn || '123456789011';
  const track = profile.track || 'TVL-ICT';
  const section = profile.section || 'A';
  const company = studentShifts[0]?.companyName || profile.company || 'Not assigned';

  let totalHours = studentShifts.reduce((acc, r) => acc + Number(r.hoursRendered || r.hours || 0), 0);
  if (totalHours === 0 && data.hours) totalHours = Number(data.hours);
  totalHours = Math.round(totalHours * 10) / 10;
  const requiredHours = 80;
  const progressPct = Math.min(100, Math.round((totalHours / requiredHours) * 100));

  const presentCount = studentShifts.filter(r => r.status === 'Present' || (r.timeIn && !r.lateReason && r.status !== 'Late')).length;
  const lateCount = studentShifts.filter(r => r.status === 'Late' || r.lateReason).length;
  const absentCount = studentAbsences.length;

  const safeName = sanitizeHTML(studentName).replace(/'/g, "\\'");
  const initials = studentName.split(' ').map(n => n[0]).slice(0, 2).join('');

  openModal(`Student Attendance & DTR: ${studentName}`, `
    <div class="space-y-4" style="max-width:860px; padding:4px;">
      <!-- Student Info & Summary Card -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:44px; height:44px; border-radius:50%; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-weight:700; font-size:16px; border:2px solid #bfdbfe; flex-shrink:0;">
              ${sanitizeHTML(initials)}
            </div>
            <div>
              <h4 style="margin:0; font-size:16px; color:#0f172a;">${sanitizeHTML(studentName)}</h4>
              <div style="font-size:12.5px; color:#64748b; margin-top:2px;">
                LRN: <strong>${sanitizeHTML(lrn)}</strong> &bull; Track & Section: <strong>${sanitizeHTML(track)}-${sanitizeHTML(section)}</strong>
              </div>
              <div style="font-size:12.5px; color:#475569; margin-top:1px;">
                <i class="fa-solid fa-building" style="color:#94a3b8; margin-right:4px;"></i> Placement: <strong>${sanitizeHTML(company)}</strong>
              </div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <button class="btn btn-secondary btn-small" type="button" onclick="window.exportSingleStudentAttendanceCSV('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
              <i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV
            </button>
            <button class="btn btn-primary btn-small" type="button" onclick="window.printSingleStudentDTR('${safeName}')" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
              <i class="fa-solid fa-print"></i> Print Official DTR
            </button>
          </div>
        </div>

        <!-- 4-Stat Metric Row -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:10px; margin-top:4px;">
          <div style="background:#eff6ff; padding:10px 12px; border-radius:8px; border:1px solid #dbeafe;">
            <div style="font-size:11.5px; color:#1e40af; font-weight:500;">Hours Rendered</div>
            <div style="font-size:17px; font-weight:700; color:#1d4ed8; margin-top:2px;">${totalHours}h <span style="font-size:12px; font-weight:500; color:#64748b;">/ 80h</span></div>
            <div style="font-size:11px; color:#3b82f6; margin-top:1px;">${progressPct}% DepEd Target</div>
          </div>
          <div style="background:#f0fdf4; padding:10px 12px; border-radius:8px; border:1px solid #dcfce7;">
            <div style="font-size:11.5px; color:#166534; font-weight:500;">Present Shifts</div>
            <div style="font-size:17px; font-weight:700; color:#15803d; margin-top:2px;">${presentCount} <span style="font-size:12px; font-weight:500; color:#64748b;">shifts</span></div>
            <div style="font-size:11px; color:#16a34a; margin-top:1px;">On-time attendance</div>
          </div>
          <div style="background:#fffbeb; padding:10px 12px; border-radius:8px; border:1px solid #fef3c7;">
            <div style="font-size:11.5px; color:#92400e; font-weight:500;">Late Instances</div>
            <div style="font-size:17px; font-weight:700; color:#b45309; margin-top:2px;">${lateCount} <span style="font-size:12px; font-weight:500; color:#64748b;">instances</span></div>
            <div style="font-size:11px; color:#d97706; margin-top:1px;">Beyond shift window</div>
          </div>
          <div style="background:#fef2f2; padding:10px 12px; border-radius:8px; border:1px solid #fee2e2;">
            <div style="font-size:11.5px; color:#991b1b; font-weight:500;">Absences</div>
            <div style="font-size:17px; font-weight:700; color:#b91c1c; margin-top:2px;">${absentCount} <span style="font-size:12px; font-weight:500; color:#64748b;">recorded</span></div>
            <div style="font-size:11px; color:#dc2626; margin-top:1px;">Requires make-up</div>
          </div>
        </div>
      </div>

      <!-- Shift History Table -->
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <h4 style="margin:0; font-size:14.5px; color:#1e293b;">
            <i class="fa-solid fa-clock-rotate-left" style="color:#2563eb; margin-right:5px;"></i>
            Daily Shift Logs (${studentShifts.length} Record${studentShifts.length === 1 ? '' : 's'})
          </h4>
        </div>
        <div style="max-height:300px; overflow-y:auto; overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px;">
          <table class="teacher-table" style="margin-bottom:0; font-size:13px;">
            <thead style="position:sticky; top:0; background:#f8fafc; z-index:2;">
              <tr>
                <th style="background:#f8fafc;">Date</th>
                <th style="background:#f8fafc;">Time In</th>
                <th style="background:#f8fafc;">Time Out</th>
                <th style="background:#f8fafc;">Duration</th>
                <th style="background:#f8fafc;">GPS Location</th>
                <th style="background:#f8fafc;">Method</th>
                <th style="background:#f8fafc;">Status</th>
                <th style="background:#f8fafc;">Remarks / Notes</th>
              </tr>
            </thead>
            <tbody>
              ${studentShifts.length > 0 ? studentShifts.map(record => {
                const isActive = !record.timeOut;
                const hoursVal = Number(record.hoursRendered || record.hours || 0);
                const durationText = record.totalDuration || (isActive ? '<span class="text-xs text-blue-600 font-semibold">Active Shift</span>' : `${hoursVal}h 0m`);
                const displayStatus = record.status === 'Late' ? 'Late' : 'Present';
                const loc = formatCoordinateLocation(record.locationIn || record.location);
                const hasValidCoords = Boolean(loc && loc !== 'Location unavailable' && loc !== 'Not tracked' && /-?\d+\.\d+,\s*-?\d+\.\d+/.test(loc));
                const mapsUrl = hasValidCoords ? `https://www.google.com/maps?q=${encodeURIComponent(loc.replace(/\s+/g, ''))}` : null;
                const note = record.lateReason || record.reason || (record.verified ? 'Verified' : 'Logged');

                return `
                  <tr>
                    <td><strong>${sanitizeHTML(formatAttendanceDate(record.date))}</strong></td>
                    <td>${sanitizeHTML(formatAttendanceTime(record.timeIn))}</td>
                    <td>${isActive ? '<span class="teacher-badge warning" style="font-size:10.5px; padding:2px 6px;">Active</span>' : sanitizeHTML(formatAttendanceTime(record.timeOut))}</td>
                    <td>${durationText}</td>
                    <td>
                      ${hasValidCoords ? `
                        <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#2563eb; text-decoration:underline; font-size:12px; display:inline-flex; align-items:center; gap:4px;">
                          <i class="fa-solid fa-location-dot" style="font-size:11px;"></i>
                          ${sanitizeHTML(loc)}
                          <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:9.5px; opacity:0.75;"></i>
                        </a>
                      ` : `
                        <span style="font-size:12px; color:#64748b;">
                          <i class="fa-solid fa-location-dot" style="color:#94a3b8; font-size:11px;"></i> ${sanitizeHTML(loc)}
                        </span>
                      `}
                    </td>
                    <td>
                      <span class="teacher-badge info" style="font-size:10.5px; display:inline-flex; align-items:center; gap:4px;">
                        <i class="fa-solid fa-camera"></i> Face ID
                      </span>
                    </td>
                    <td>
                      <span class="teacher-badge ${displayStatus === 'Late' ? 'warning' : 'success'}">
                        ${sanitizeHTML(displayStatus)}
                      </span>
                    </td>
                    <td style="font-size:12px; color:#475569;">
                      ${sanitizeHTML(note)}
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="8" class="text-center text-slate-500" style="padding:20px;">No shift attendance logs recorded for this student yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Absence & Make-Up Section (if any) -->
      ${studentAbsences.length > 0 ? `
        <div style="margin-top:12px;">
          <h4 style="margin:0 0 8px 0; font-size:14.5px; color:#dc2626;">
            <i class="fa-solid fa-triangle-exclamation" style="margin-right:5px;"></i>
            Absence & Make-Up Log (${studentAbsences.length})
          </h4>
          <div style="max-height:160px; overflow-y:auto; border:1px solid #fecaca; border-radius:8px;">
            <table class="teacher-table" style="margin-bottom:0; font-size:13px;">
              <thead style="background:#fff1f2;">
                <tr>
                  <th style="background:#fff1f2;">Date</th>
                  <th style="background:#fff1f2;">Reason</th>
                  <th style="background:#fff1f2;">Make-Up Location</th>
                  <th style="background:#fff1f2;">Status</th>
                  <th style="background:#fff1f2;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${studentAbsences.map(ab => `
                  <tr>
                    <td><strong>${sanitizeHTML(formatAttendanceDate(ab.date))}</strong></td>
                    <td>${sanitizeHTML(ab.reason || 'Medical / Personal')}</td>
                    <td>${sanitizeHTML(ab.makeUpLocation || 'School Campus')}</td>
                    <td><span class="teacher-badge ${ab.status === 'Late' ? 'warning' : (ab.verified ? 'success' : 'warning')}">${ab.verified ? 'Verified & Credited' : (ab.status || 'Pending')}</span></td>
                    <td>
                      ${!ab.verified ? `<button class="btn btn-primary btn-small" type="button" onclick="window.verifyMakeUp('${ab.id}')">Verify</button>` : '<span class="text-xs text-green-600 font-semibold"><i class="fa-solid fa-circle-check"></i> Credited</span>'}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <div style="display:flex; justify-content:flex-end; padding-top:12px; border-top:1px solid #e2e8f0; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.verifyTeacherAttendance = function(recordId) {
  confirmAction({
    title: 'Verify Attendance',
    message: 'Approve and verify this shift attendance log?',
    confirmLabel: 'Verify',
    onConfirm: () => {
      const records = getAttendanceRecords();
      const record = records.find(r => String(r.id) === String(recordId));
      if (record) {
        record.verified = true;
        record.teacherStatus = 'verified';
        record.status = record.status === 'Absent' ? 'Absent' : 'Approved';
        saveAttendanceRecord(record);

        if (record.username) {
          try {
            const studentKey = `student_${record.username}_attendance`;
            const studentLogs = JSON.parse(localStorage.getItem(studentKey) || '[]');
            const sIdx = studentLogs.findIndex(s => String(s.id) === String(recordId) || s.date === record.date);
            if (sIdx >= 0) {
              studentLogs[sIdx].verified = true;
              studentLogs[sIdx].teacherStatus = 'verified';
              studentLogs[sIdx].status = 'Approved';
              localStorage.setItem(studentKey, JSON.stringify(studentLogs));
            }

            const currentKey = `student_${record.username}_currentAttendance`;
            const curRaw = localStorage.getItem(currentKey);
            if (curRaw) {
              const cur = JSON.parse(curRaw);
              if (cur && (String(cur.id) === String(recordId) || cur.date === record.date)) {
                cur.verified = true;
                cur.teacherStatus = 'verified';
                localStorage.setItem(currentKey, JSON.stringify(cur));
              }
            }
          } catch (e) {}
        }

        const numericId = parseInt(recordId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/dtr.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, teacherStatus: 'verified', status: 'approved' })
          }).catch(() => {});
        }

        showToast(`Attendance for ${record.studentName || 'Student'} verified successfully.`, 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      }
    }
  });
};

window.flagTeacherAttendance = function(recordId) {
  openModal('Flag Attendance Record', `
    <form id="flagAttendanceForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Reason for Flagging Shift</label>
        <textarea id="flagReason" rows="3" class="form-input" placeholder="e.g. Unverified overtime, irregular GPS location, discrepancy in time in..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#ef4444; border-color:#ef4444;">Flag Record</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('flagAttendanceForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const reason = document.getElementById('flagReason')?.value?.trim() || '';
        const records = getAttendanceRecords();
        const record = records.find(r => String(r.id) === String(recordId));
        if (record) {
          record.teacherStatus = 'flagged';
          record.status = 'Flagged';
          record.remarks = reason;
          saveAttendanceRecord(record);

          addFlaggedAttendanceNotification({
            recordId: record.id,
            studentName: record.studentName || record.student || '',
            username: record.username || '',
            flaggedBy: currentUser?.username || 'teacher',
            date: record.date || record.shiftDate || new Date().toLocaleDateString(),
            reason: reason,
            timeIn: record.timeIn,
            timeOut: record.timeOut,
            hours: record.hours
          });

          const numericId = parseInt(recordId, 10);
          if (!isNaN(numericId) && numericId > 0) {
            fetch('api/dtr.php', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: numericId, teacherStatus: 'flagged', remarks: reason })
            }).catch(() => {});
          }

          if (typeof window !== 'undefined' && typeof window.syncNotificationBell === 'function') {
            window.syncNotificationBell();
          }

          showToast(`Shift log flagged and student notified.`, 'warning');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        }
      });
    }
  }, 100);
};

window.showRecordAbsence = function() {
  const students = Object.keys(studentProfiles);
  openModal('Record Student Absence', `
    <form id="absenceForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Select Student Intern</label>
        <select id="absenceStudent" class="form-input">
          ${students.map(s => `<option value="${s}">${s}</option>`).join('')}
        </select>
      </div>
      <div>
        <label style="font-weight:600; font-size:13px;">Absence Date</label>
        <input type="date" id="absenceDate" class="form-input" value="${new Date().toISOString().split('T')[0]}" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:13px;">Reason for Absence</label>
        <input type="text" id="absenceReason" class="form-input" placeholder="e.g. Medical Appointment, Family Emergency" required />
      </div>
      <div>
        <label style="font-weight:600; font-size:13px;">Assigned Make-Up Duty Location</label>
        <select id="absenceLocation" class="form-input">
          <option value="Host Company Site">Host Company Site</option>
          <option value="School Laboratory">School Laboratory</option>
          <option value="Municipal Office">Municipal Office</option>
        </select>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Record Absence</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('absenceForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const studentName = document.getElementById('absenceStudent')?.value;
        const date = document.getElementById('absenceDate')?.value;
        const reason = document.getElementById('absenceReason')?.value?.trim();
        const location = document.getElementById('absenceLocation')?.value;

        if (!studentName || !date || !reason) {
          showToast('Please fill in all fields.', 'warning');
          return;
        }

        saveAttendanceRecord({
          studentName,
          date,
          reason,
          makeUpLocation: location,
          status: 'Absent',
          verified: false
        });

        showToast(`Absence recorded for ${studentName}.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.verifyMakeUp = function(recordId) {
  const records = getAttendanceRecords(window.__teacherActiveUser || window.__capstoneCurrentUser || {});
  const record = records.find(r => String(r.id) === String(recordId)) || {};
  const studentName = record.studentName || record.student_name || 'Student';
  const reasonText = record.reason || record.remarks || 'Medical / Personal Absence';
  const makeUpLoc = record.makeUpLocation || 'School Campus';

  openModal(`Review Absence & Make-Up: ${sanitizeHTML(studentName)}`, `
    <form id="verifyMakeUpForm" class="teacher-form space-y-4" style="padding:8px; width:100%; max-width:540px; box-sizing:border-box;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 14px; border-radius:8px; font-size:14.5px; line-height:1.5;">
        <p style="margin:0 0 4px 0;"><strong>Student:</strong> ${sanitizeHTML(studentName)}</p>
        <p style="margin:0 0 4px 0;"><strong>Absence Reason:</strong> <em>${sanitizeHTML(reasonText)}</em></p>
        <p style="margin:0;"><strong>Make-Up Duty Location:</strong> ${sanitizeHTML(makeUpLoc)}</p>
      </div>
      <div>
        <label style="display:block; font-weight:600; font-size:14.5px; margin-bottom:6px; color:#0f172a;">Teacher Verification Remarks</label>
        <textarea id="makeUpRemarks" rows="3" class="form-input" style="width:100%; box-sizing:border-box; font-size:14.5px; padding:10px 12px; border-radius:8px; border:1px solid #cbd5e1;" placeholder="e.g. Valid medical certificate submitted. Make-up hours credited.">Make-up hours verified and approved by teacher coordinator.</textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px; padding-top:12px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-circle-check"></i> Excuse &amp; Credit Hours
        </button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('verifyMakeUpForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const activeUser = window.__teacherActiveUser || window.__capstoneCurrentUser || window.currentUser || {};
        const remarks = document.getElementById('makeUpRemarks')?.value?.trim() || 'Verified by coordinator';

        if (record && record.id) {
          record.verified = true;
          record.teacherStatus = 'verified';
          record.status = 'Make-up Completed';
          record.remarks = remarks;
          saveAttendanceRecord(record, activeUser);
        }

        const numericId = parseInt(recordId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          try {
            await fetch(getApiEndpoint('api/dtr.php'), {
              method: 'PATCH',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: numericId,
                teacherStatus: 'verified',
                status: 'excused',
                remarks: remarks,
                actorUsername: activeUser.username || '',
                actorRole: activeUser.role || 'teacher',
                actorId: activeUser.id || 0
              })
            });
          } catch (err) {}
        }

        showToast(`Make-up hours for ${studentName} verified and credited.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

}
initTeacherAttendanceActions();

