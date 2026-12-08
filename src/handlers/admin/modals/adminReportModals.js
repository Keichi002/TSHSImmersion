import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../../utils/security.js?v=20261208_v1';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../../storage/userStorage.js';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus } from '../../../storage/partnerStorage.js';
import { getAllTracks, getTrackById, createTrack } from '../../../storage/trackStorage.js';
import { getAllAuditLogs, getAuditLogById, logAction, formatAuditTime, formatAuditStatus } from '../../../storage/auditStorage.js';
import { getAllAcademicRecords, getAcademicRecordById, createAcademicRecord, updateAcademicRecord, deleteAcademicRecord, formatAcademicStatus } from '../../../storage/academicStorage.js?v=20261208_v1';
import { getAllTransfers, getTransferById, createTransfer, updateTransfer, deleteTransfer, formatTransferStatus } from '../../../storage/transferStorage.js';
import { getAllDtrRecords, getDtrRecordById, createDtrRecord, updateDtrRecord, formatDtrStatus } from '../../../storage/dtrStorage.js?v=20261207_v24';
import { getAllEvaluations, getEvaluationById, createEvaluation, updateEvaluation, computeSupervisorRating, computeTeacherRating, computeFinalGrade, formatEvaluationStatus, SUPERVISOR_COMPETENCIES, TEACHER_DOMAINS } from '../../../storage/evaluationStorage.js?v=20261207_v24';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, formatAnnouncementPriority } from '../../../storage/announcementStorage.js?v=20260921_v2';
import { getSystemSettings, saveSystemSettings, resetSystemSettings } from '../../../storage/systemSettingsStorage.js';
import { renderThemeSettingsCard } from '../../../utils/theme.js';
import { faIcon, resolveIconKey, avatarDataUri } from '../../../utils/icons.js';
import { escapeHtml } from '../adminTables.js?v=20261208_v1';
import {
  showToast,
  clearFormErrors,
  showFormErrors,
  openInteractiveModal,
  openConfirmModal,
  openFormModal
} from './adminBaseModals.js';

const esc = escapeHtml;

function getUser() { return window.currentUser || null; }
function refreshDashboard() { if (typeof window.refreshAdminDashboard === 'function') window.refreshAdminDashboard(); }


window.adminOpenAttendanceSettingsModal = async function() {
  openModal('Work Immersion Shift Schedule &amp; Absence Thresholds', `
    <div style="max-width:540px; padding:6px;">
      <div style="background:rgba(30,58,95,0.06); padding:12px; border-radius:8px; margin-bottom:14px;">
        <p style="margin:0; font-size:14.5px; color:#1e293b;">
          <i class="fa-solid fa-sliders"></i> Configure the standard daily immersion shift window, grace period, and automatic absence detection threshold.
        </p>
      </div>
      <form id="attendanceSettingsForm" class="space-y-3">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:14px; font-weight:600; color:#1e293b;">Shift Start Time *</label>
            <input type="time" id="setShiftStart" class="form-input" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;" value="08:00" required>
            <span style="font-size:13px; color:#64748b;">Expected intern time-in</span>
          </div>
          <div>
            <label style="font-size:14px; font-weight:600; color:#1e293b;">Shift End Time *</label>
            <input type="time" id="setShiftEnd" class="form-input" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;" value="17:00" required>
            <span style="font-size:13px; color:#64748b;">Expected intern time-out</span>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:14px; font-weight:600; color:#1e293b;">Grace Period (Minutes)</label>
            <input type="number" id="setGracePeriod" class="form-input" min="0" max="60" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;" value="5" required>
            <span style="font-size:13px; color:#64748b;">Buffer before status is "Late"</span>
          </div>
          <div>
            <label style="font-size:14px; font-weight:600; color:#1e293b;">Late / Absence Threshold (Mins) *</label>
            <input type="number" id="setLateThreshold" class="form-input" min="1" max="180" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;" value="15" required>
            <span style="font-size:13px; color:#64748b;">Auto-marks Absent if no time-in</span>
          </div>
        </div>
        <div>
          <label style="font-size:14px; font-weight:600; color:#1e293b;">Scheduled Immersion Workdays</label>
          <input type="text" id="setWorkdays" class="form-input" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;" value="Mon,Tue,Wed,Thu,Fri" required>
          <span style="font-size:13px; color:#64748b;">Comma-separated 3-letter day codes (e.g. Mon,Tue,Wed,Thu,Fri)</span>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Save Schedule Settings</button>
        </div>
      </form>
    </div>
  `);

  setTimeout(async () => {
    try {
      const res = await fetch('api/settings.php');
      const json = await res.json();
      if (json && json.success && json.data) {
        const d = json.data;
        if (d.shiftStartTime) document.getElementById('setShiftStart').value = d.shiftStartTime.slice(0, 5);
        if (d.shiftEndTime) document.getElementById('setShiftEnd').value = d.shiftEndTime.slice(0, 5);
        if (d.gracePeriodMinutes != null) document.getElementById('setGracePeriod').value = d.gracePeriodMinutes;
        if (d.lateThresholdMinutes != null) document.getElementById('setLateThreshold').value = d.lateThresholdMinutes;
        if (d.workdays) document.getElementById('setWorkdays').value = d.workdays;
      }
    } catch (e) {}

    const form = document.getElementById('attendanceSettingsForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          shiftStartTime: document.getElementById('setShiftStart')?.value + ':00',
          shiftEndTime: document.getElementById('setShiftEnd')?.value + ':00',
          gracePeriodMinutes: parseInt(document.getElementById('setGracePeriod')?.value, 10) || 5,
          lateThresholdMinutes: parseInt(document.getElementById('setLateThreshold')?.value, 10) || 15,
          workdays: document.getElementById('setWorkdays')?.value.trim() || 'Mon,Tue,Wed,Thu,Fri'
        };

        try {
          const res = await fetch('api/settings.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const json = await res.json();
          if (json && json.success) {
            showToast('Shift schedule and absence threshold updated successfully!', 'success');
            closeModal();
          } else {
            showToast('Failed to update settings: ' + (json?.error || 'Unknown error'), 'error');
          }
        } catch (err) {
          showToast('Failed to update settings: ' + err.message, 'error');
        }
      });
    }
  }, 100);
};

window.__adminRawReportData = [];

window.adminGenerateSelectedReport = function() {
  if (typeof window.refreshReportsTable === 'function') {
    return window.refreshReportsTable();
  }
};

window.adminOnReportTypeChange = function() {
  if (typeof window.refreshReportsTable === 'function') {
    return window.refreshReportsTable();
  }
};

window.adminFilterReportRows = function() {
  if (typeof window.refreshReportsTable === 'function') {
    return window.refreshReportsTable();
  }
};

window.adminExportReportPDF = function(btn) {
  if (typeof window.adminExportTablePDF === 'function') {
    window.adminExportTablePDF(btn);
  }
};

window.adminExportReportExcel = function(btn) {
  if (typeof window.adminExportTableExcel === 'function') {
    window.adminExportTableExcel(btn);
  }
};

window.adminPrintSelectedReport = function(btn) {
  if (typeof window.adminPrintTable === 'function') {
    window.adminPrintTable(btn);
  }
};

export function initAdminReportModals() {
  
}

