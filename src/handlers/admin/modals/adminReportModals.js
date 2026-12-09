import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { getAllUsers, getUserById, createUser, updateUser, deleteUser, formatRole, formatStatus } from '../../../storage/userStorage.js?v=20261209_v33';
import { getAllPartners, getPartnerById, createPartner, updatePartner, formatMoaStatus } from '../../../storage/partnerStorage.js?v=20261210_v51';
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


window.adminOpenAttendanceSettingsModal = async function() {
  const actorUser = getUser() || window.__adminActiveUser || window.__capstoneCurrentUser || {};
  const buildSettingsUrl = () => {
    const qs = new URLSearchParams();
    if (actorUser.username) qs.set('actorUsername', actorUser.username);
    if (actorUser.role) qs.set('actorRole', actorUser.role);
    if (actorUser.id || actorUser.userId) qs.set('actorId', String(actorUser.id || actorUser.userId));
    return getApiEndpoint(`api/settings.php?${qs.toString()}`);
  };
  const normalizeTimeToHis = (raw, fallback) => {
    const t = String(raw || '').trim();
    if (/^\d{2}:\d{2}:\d{2}$/.test(t)) return t;
    if (/^\d{2}:\d{2}$/.test(t)) return `${t}:00`;
    return fallback;
  };
  const fmtShift12h = (raw) => {
    const m = String(raw || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return raw;
    const h24 = parseInt(m[1], 10);
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${m[2]} ${ampm}`;
  };

  openModal('Work Immersion Shift Schedule & Absence Thresholds', `
    <div class="admin-shift-settings-modal">
      <div class="assm-banner">
        <div class="assm-banner-icon"><i class="fa-solid fa-sliders"></i></div>
        <div>
          <strong class="assm-banner-title">Automated Daily Attendance &amp; Absence Policy</strong>
          <p class="assm-banner-sub">Configure the standard daily immersion shift window, grace period, and automatic absence detection threshold enforced across all trainee logs.</p>
        </div>
      </div>

      <form id="attendanceSettingsForm" class="assm-form">
        <div class="assm-section-card">
          <div class="assm-grid-2">
            <div class="assm-field">
              <label for="setShiftStart" class="assm-label">Shift Start Time <span class="assm-required">*</span></label>
              <input type="time" id="setShiftStart" class="form-input" value="08:00" required />
              <span class="assm-hint">Expected intern time-in</span>
            </div>
            <div class="assm-field">
              <label for="setShiftEnd" class="assm-label">Shift End Time <span class="assm-required">*</span></label>
              <input type="time" id="setShiftEnd" class="form-input" value="17:00" required />
              <span class="assm-hint">Expected intern time-out</span>
            </div>
          </div>

          <div class="assm-grid-2">
            <div class="assm-field">
              <label for="setGracePeriod" class="assm-label">Grace Period (Minutes)</label>
              <input type="number" id="setGracePeriod" class="form-input" min="0" max="60" value="5" required />
              <span class="assm-hint">Buffer minutes before status becomes Late</span>
            </div>
            <div class="assm-field">
              <label for="setLateThreshold" class="assm-label">Late / Absence Threshold (Minutes) <span class="assm-required">*</span></label>
              <input type="number" id="setLateThreshold" class="form-input" min="1" max="120" value="15" required />
              <span class="assm-hint">Auto-marks Absent if no time-in within threshold</span>
            </div>
          </div>

          <div class="assm-field">
            <label for="setWorkdays" class="assm-label">Scheduled Immersion Workdays <span class="assm-required">*</span></label>
            <input type="text" id="setWorkdays" class="form-input" value="Mon,Tue,Wed,Thu,Fri" placeholder="Mon,Tue,Wed,Thu,Fri" required />
            <span class="assm-hint">Comma-separated 3-letter weekday codes (e.g. Mon,Tue,Wed,Thu,Fri)</span>
          </div>
        </div>

        <div class="assm-footer">
          <button type="button" class="admin-btn admin-btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" id="saveAttendanceSettingsBtn" class="admin-btn admin-btn-primary">
            <i class="fa-solid fa-floppy-disk"></i> Save Schedule Settings
          </button>
        </div>
      </form>
    </div>
  `);

  setTimeout(async () => {
    try {
      const res = await fetch(buildSettingsUrl(), { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json && json.success && json.data) {
        const d = json.data;
        window.__adminShiftSettingsCache = d;
        if (d.shiftStartTime && document.getElementById('setShiftStart')) {
          document.getElementById('setShiftStart').value = String(d.shiftStartTime).slice(0, 5);
        }
        if (d.shiftEndTime && document.getElementById('setShiftEnd')) {
          document.getElementById('setShiftEnd').value = String(d.shiftEndTime).slice(0, 5);
        }
        if (d.gracePeriodMinutes != null && document.getElementById('setGracePeriod')) {
          document.getElementById('setGracePeriod').value = String(d.gracePeriodMinutes);
        }
        if (d.lateThresholdMinutes != null && document.getElementById('setLateThreshold')) {
          document.getElementById('setLateThreshold').value = String(d.lateThresholdMinutes);
        }
        if (d.workdays && document.getElementById('setWorkdays')) {
          document.getElementById('setWorkdays').value = d.workdays;
        }
      }
    } catch (e) {}

    const form = document.getElementById('attendanceSettingsForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const startRaw = document.getElementById('setShiftStart')?.value || '';
        const endRaw = document.getElementById('setShiftEnd')?.value || '';
        const shiftStartTime = normalizeTimeToHis(startRaw, '08:00:00');
        const shiftEndTime = normalizeTimeToHis(endRaw, '17:00:00');
        if (shiftEndTime <= shiftStartTime) {
          showToast('Shift end time must be later than shift start time.', 'warning');
          return;
        }

        const parsedGrace = parseInt(document.getElementById('setGracePeriod')?.value ?? '', 10);
        const gracePeriodMinutes = Number.isFinite(parsedGrace) ? Math.max(0, Math.min(60, parsedGrace)) : 5;
        const parsedLate = parseInt(document.getElementById('setLateThreshold')?.value ?? '', 10);
        const lateThresholdMinutes = Number.isFinite(parsedLate) ? Math.max(1, Math.min(120, parsedLate)) : 15;
        const validDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const normalizedWorkdays = String(document.getElementById('setWorkdays')?.value || '')
          .split(',')
          .map(d => d.trim())
          .map(d => d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase())
          .filter(d => validDays.includes(d));
        if (!normalizedWorkdays.length) {
          showToast('Enter at least one valid 3-letter weekday code (e.g. Mon,Tue,Wed,Thu,Fri).', 'warning');
          return;
        }

        const payload = {
          shiftStartTime,
          shiftEndTime,
          gracePeriodMinutes,
          lateThresholdMinutes,
          workdays: Array.from(new Set(normalizedWorkdays)).join(','),
          actorUsername: actorUser.username || 'admin',
          actorRole: actorUser.role || 'admin',
          actorId: actorUser.id || actorUser.userId || null
        };

        const submitBtn = document.getElementById('saveAttendanceSettingsBtn');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
        }

        try {
          const res = await fetch(getApiEndpoint('api/settings.php'), {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const json = await res.json().catch(() => null);
          if (res.ok && json && json.success) {
            const saved = json.data || payload;
            window.__adminShiftSettingsCache = saved;
            const elStart = document.getElementById('adminShiftSummaryWindow');
            const elGrace = document.getElementById('adminShiftSummaryGrace');
            const elLate = document.getElementById('adminShiftSummaryThreshold');
            const elDays = document.getElementById('adminShiftSummaryWorkdays');
            if (elStart) elStart.textContent = `${fmtShift12h(saved.shiftStartTime)} — ${fmtShift12h(saved.shiftEndTime)}`;
            if (elGrace) elGrace.textContent = `${Number(saved.gracePeriodMinutes ?? gracePeriodMinutes)} minutes`;
            if (elLate) elLate.textContent = `${Number(saved.lateThresholdMinutes ?? lateThresholdMinutes)} minutes`;
            if (elDays) elDays.textContent = saved.workdays || payload.workdays;
            showToast('Work Immersion Shift Schedule & Absence Thresholds updated!', 'success');
            closeModal();
            if (typeof window.refreshAdminWorkspace === 'function') window.refreshAdminWorkspace();
          } else {
            showToast('Failed to update settings: ' + (json?.error || `HTTP ${res.status}`), 'error');
          }
        } catch (err) {
          showToast('Failed to update settings: ' + (err?.message || 'Network error'), 'error');
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Schedule Settings';
          }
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

