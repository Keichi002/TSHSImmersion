import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20261209_v33';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261209_v38';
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
} from '../teacherData.js?v=20261209_v38';

export function initTeacherTransferAndReportActions() {
window.approveTransferRequest = function(requestId) {
  confirmAction({
    title: 'Approve Company Transfer',
    message: 'Approve this company transfer request and update student placement in database?',
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const requests = getTransferRequests();
      const request = requests.find(r => String(r.id) === String(requestId));
      if (request) {
        request.status = 'Approved';
        request.remarks = 'Transfer approved by teacher coordinator';
        saveTransferRequest(request);

        if (studentProfiles[request.studentName]) {
          studentProfiles[request.studentName].profile.company = request.newCompany;
        }

        const numericId = parseInt(requestId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/transfers.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'approved', remarks: 'Transfer approved by teacher coordinator' })
          }).catch(() => {});
        }

        showToast('Transfer request approved. Student placement updated in database.', 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      }
    }
  });
};

window.rejectTransferRequest = function(requestId) {
  openModal('Reject Transfer Request', `
    <form id="rejectTransferForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Rejection Justification</label>
        <textarea id="rejectRemarks" rows="4" class="form-input" placeholder="Explain the reasons why the transfer cannot be accommodated..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary" style="background:#ef4444; border-color:#ef4444;">Reject Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('rejectTransferForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('rejectRemarks')?.value?.trim() || '';
        const requests = getTransferRequests();
        const request = requests.find(r => String(r.id) === String(requestId));
        if (request) {
          request.status = 'Rejected';
          request.remarks = remarks;
          saveTransferRequest(request);

          const numericId = parseInt(requestId, 10);
          if (!isNaN(numericId) && numericId > 0) {
            fetch('api/transfers.php', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: numericId, status: 'rejected', remarks })
            }).catch(() => {});
          }

          showToast('Transfer request rejected.', 'success');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        }
      });
    }
  }, 100);
};

window.exportTeacherReport = function() {
  const evaluations = getStudentEvaluations();
  const attendance = getAttendanceRecords();
  const studentNames = getTeacherAdvisoryStudentNames();
  const students = studentNames.map(name => {
    const data = studentProfiles[name] || {};
    const eval_ = evaluations[name];
    const finalGrade = eval_ ? eval_.finalGrade : 'Pending';
    const hours = Number(data.hours || 0);
    const approvedDocs = (data.documents || []).filter(d => d.status === 'approved').length;

    return {
      name,
      lrn: data.profile?.lrn || '',
      track: data.profile?.track || data.profile?.strand || '',
      company: data.profile?.company || data.profile?.company_assignment || 'Not assigned',
      hours,
      docs: `${approvedDocs}/8`,
      grade: typeof finalGrade === 'number' ? `${finalGrade.toFixed(2)}%` : finalGrade,
      clearance: (approvedDocs >= 8 && hours >= 80 && eval_) ? 'Ready for Clearance' : 'In Progress'
    };
  });

  const headers = ['Student Name', 'LRN', 'Track', 'Host Company', 'Hours Rendered', 'Docs Approved', 'Final Grade', 'Graduation Clearance'];
  const rows = students.map(s => `"${s.name}","${s.lrn}","${s.track}","${s.company}","${s.hours}","${s.docs}","${s.grade}","${s.clearance}"`);
  const csv = [headers.join(','), ...rows].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `TSHS_Work_Immersion_Summary_Report_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Downloaded comprehensive Work Immersion CSV report.', 'success');
};

}
initTeacherTransferAndReportActions();

