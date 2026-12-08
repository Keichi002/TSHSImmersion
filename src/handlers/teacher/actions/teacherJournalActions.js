import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../../utils/security.js?v=20261208_v1';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20260921_v2';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261208_v14';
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
} from '../teacherData.js?v=20261208_v18';
import { BRIDGE_EVENTS, emitBridgeEvent } from '../../../storage/connectivityBridge.js';

export function initTeacherJournalActions() {

window.viewTeacherJournalDetails = function(studentName, journalIndex, journalId) {
  const journals = getTeacherJournals();
  const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex] || {};
  const statusBadge = j.status === 'approved' ? 'success' : j.status === 'returned' ? 'warning' : 'info';

  openModal(`Journal Details — ${sanitizeHTML(studentName)}`, `
    <div class="space-y-4" style="padding:8px; max-width:600px;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; background:#f8fafc; padding:12px; border-radius:8px; font-size:13px;">
        <div><span style="color:#64748b;">Student</span><br><strong>${sanitizeHTML(j.studentName || studentName)}</strong></div>
        <div><span style="color:#64748b;">Journal Date</span><br><strong>${sanitizeHTML(j.date || '—')}</strong></div>
        <div><span style="color:#64748b;">Company</span><br><strong>${sanitizeHTML(j.companyName || '—')}</strong></div>
        <div><span style="color:#64748b;">Status</span><br><span class="teacher-badge ${statusBadge}" style="font-size:11px;">${sanitizeHTML(j.status || 'pending')}</span></div>
      </div>

      <div style="font-size:13px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Tasks Completed</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.tasksCompleted || '—')}</p>
      </div>
      <div style="font-size:13px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Skills Applied</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.skillsApplied || '—')}</p>
      </div>
      <div style="font-size:13px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Reflection</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.reflection || '—')}</p>
      </div>
      <div style="font-size:13px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Supervisor Remarks</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.supervisorRemarks || '—')}</p>
      </div>
      <div style="font-size:13px;">
        <p style="font-weight:600; margin:0 0 4px 0;">Teacher Remarks</p>
        <p style="margin:0; color:#374151; background:#f1f5f9; padding:10px; border-radius:6px; line-height:1.5;">${sanitizeHTML(j.teacherRemarks || 'Not yet reviewed')}</p>
      </div>

      <div style="display:flex; justify-content:flex-end; margin-top:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.approveTeacherJournal = function(studentName, journalIndex, journalId) {
  confirmAction({
    title: 'Approve Learning Journal',
    message: `Approve daily journal and validate attendance hours for ${studentName}?`,
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const journals = getTeacherJournals();
      const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
      if (j) {
        j.status = 'approved';
        j.teacherRemarks = 'Approved by teacher coordinator';
        saveTeacherJournal(j);
      }

      const numericId = parseInt(journalId, 10);
      if (!isNaN(numericId) && numericId > 0) {
        fetch('api/reports.php', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: numericId, status: 'approved', teacherRemarks: 'Approved by teacher coordinator' })
        }).catch(() => {});
      }

      emitBridgeEvent(BRIDGE_EVENTS.JOURNAL_APPROVED, {
        journalId,
        studentName,
        status: 'approved',
        remarks: 'Approved by teacher coordinator'
      }, window.__teacherActiveUser || window.__capstoneCurrentUser);

      showToast(`Daily Journal for ${studentName} approved!`, 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.verifyTeacherJournal = function(studentName, journalIndex, journalId) {
  openModal(`Teacher Remarks & Feedback: ${studentName}`, `
    <form id="journalFeedbackForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Teacher Verification Remarks</label>
        <textarea id="teacherJournalRemarks" rows="4" class="form-input" placeholder="Enter praise, competency feedback, or mentorship notes..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save & Approve Journal</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('journalFeedbackForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('teacherJournalRemarks')?.value?.trim() || '';
        const journals = getTeacherJournals();
        const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
        if (j) {
          j.status = 'approved';
          j.teacherRemarks = remarks;
          saveTeacherJournal(j);
        }

        const numericId = parseInt(journalId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/reports.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'approved', teacherRemarks: remarks })
          }).catch(() => {});
        }

        emitBridgeEvent(BRIDGE_EVENTS.JOURNAL_APPROVED, {
          journalId,
          studentName,
          status: 'approved',
          remarks
        }, window.__teacherActiveUser || window.__capstoneCurrentUser);

        showToast(`Feedback recorded and journal approved for ${studentName}!`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.reviseTeacherJournal = function(studentName, journalIndex, journalId) {
  openModal('Request Journal Revision', `
    <form id="jRevForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Revision Feedback Instructions</label>
        <textarea id="jRevRemarks" rows="4" class="form-input" placeholder="Specify which parts of the reflection or tasks log need enhancement..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('jRevForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('jRevRemarks')?.value?.trim() || '';
        const journals = getTeacherJournals();
        const j = journals.find(x => String(x.id) === String(journalId)) || journals[journalIndex];
        if (j) {
          j.status = 'returned';
          j.teacherRemarks = remarks;
          saveTeacherJournal(j);
        }

        const numericId = parseInt(journalId, 10);
        if (!isNaN(numericId) && numericId > 0) {
          fetch('api/reports.php', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: numericId, status: 'returned', teacherRemarks: remarks })
          }).catch(() => {});
        }

        emitBridgeEvent(BRIDGE_EVENTS.JOURNAL_RETURNED, {
          journalId,
          studentName,
          status: 'returned',
          remarks
        }, window.__teacherActiveUser || window.__capstoneCurrentUser);

        showToast(`Revision request sent to ${studentName}.`, 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

window.viewAccomplishmentReport = function(reportId) {
  const reports = getTeacherAccomplishments();
  const report = reports.find(r => String(r.id) === String(reportId)) || reports[0];
  if (!report) return;

  openModal(`Accomplishment Report: ${report.studentName}`, `
    <div class="space-y-4" style="padding:8px;">
      <div style="background:#f8fafc; padding:12px; border-radius:8px;">
        <h4 style="margin:0;">${sanitizeHTML(report.period)} Milestone Accomplishment</h4>
        <p style="margin:4px 0 0 0; font-size:13px; color:#64748b;">Learner: <strong>${report.studentName}</strong> (LRN: ${report.lrn})</p>
      </div>
      <div>
        <p style="font-weight:600; font-size:13px; margin:0 0 4px 0;">Summary of Tasks Accomplished:</p>
        <p style="background:#f1f5f9; padding:10px; border-radius:6px; font-size:13.5px; margin:0;">${sanitizeHTML(report.tasks)}</p>
      </div>
      <div>
        <p style="font-weight:600; font-size:13px; margin:0 0 4px 0;">Coordinator Remarks:</p>
        <p style="font-size:13px; color:#64748b; margin:0;">${sanitizeHTML(report.remarks || 'No remarks')}</p>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
};

window.approveAccomplishmentReport = function(reportId) {
  confirmAction({
    title: 'Approve Accomplishment Report',
    message: 'Approve and sign off on this periodic milestone accomplishment report?',
    confirmLabel: 'Approve',
    onConfirm: () => {
      const reports = getTeacherAccomplishments();
      const r = reports.find(x => String(x.id) === String(reportId));
      if (r) {
        r.status = 'approved';
        r.remarks = 'Approved by work immersion teacher coordinator';
        saveTeacherAccomplishment(r);
      }

      emitBridgeEvent(BRIDGE_EVENTS.ACCOMPLISHMENT_APPROVED, {
        reportId,
        studentName: r?.studentName || '',
        status: 'approved'
      }, window.__teacherActiveUser || window.__capstoneCurrentUser);

      showToast('Accomplishment report approved successfully!', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.reviseAccomplishmentReport = function(reportId) {
  openModal('Request Accomplishment Revision', `
    <form id="accRevForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Revision Feedback</label>
        <textarea id="accRevRemarks" rows="4" class="form-input" placeholder="Explain what additional details or supervisor signatures are required..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('accRevForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const remarks = document.getElementById('accRevRemarks')?.value?.trim() || '';
        const reports = getTeacherAccomplishments();
        const r = reports.find(x => String(x.id) === String(reportId));
        if (r) {
          r.status = 'returned';
          r.remarks = remarks;
          saveTeacherAccomplishment(r);
        }

        emitBridgeEvent(BRIDGE_EVENTS.ACCOMPLISHMENT_SUBMITTED, {
          reportId,
          studentName: r?.studentName || '',
          status: 'returned',
          remarks
        }, window.__teacherActiveUser || window.__capstoneCurrentUser);

        showToast('Accomplishment report marked for revision.', 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
};

}
initTeacherJournalActions();


