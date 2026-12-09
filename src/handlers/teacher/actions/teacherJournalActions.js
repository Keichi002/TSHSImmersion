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
} from '../teacherData.js?v=20261210_v52';
import { BRIDGE_EVENTS, emitBridgeEvent } from '../../../storage/connectivityBridge.js?v=20261209_v29';
import { findJournalById, formatJournalPeriod, openAccomplishmentDetailModal } from '../../../utils/journalView.js?v=20261209_v2';

export function initTeacherJournalActions() {

window.viewTeacherJournalDetails = function(studentName, journalIndex, journalId) {
  const journals = getTeacherJournals();
  const j = findJournalById(journals, journalId) || journals[journalIndex] || {};
  openAccomplishmentDetailModal({
    studentName: j.studentName || studentName,
    lrn: j.lrn || '—',
    company: j.companyName || '—',
    period: formatJournalPeriod(j),
    tasks: j.tasksCompleted || '—',
    skills: j.skillsApplied || '',
    reflection: j.reflection || '',
    remarks: j.supervisorRemarks || ''
  });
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
  const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
  const reports = [...displayed, ...getTeacherAccomplishments()];
  let report = findJournalById(reports, reportId);
  if (!report && String(reportId || '').startsWith('journal-')) {
    const jId = String(reportId).replace(/^journal-/, '');
    const j = findJournalById(typeof getTeacherJournals === 'function' ? getTeacherJournals() : [], jId);
    if (j) {
      report = {
        id: reportId,
        journalId: j.id,
        studentName: j.studentName,
        lrn: '—',
        company: j.companyName || '',
        period: formatJournalPeriod(j),
        tasks: j.tasksCompleted || j.reflection || '—',
        skills: j.skillsApplied || '',
        reflection: j.reflection || '',
        version: 'v1',
        remarks: j.supervisorRemarks || ''
      };
    }
  }
  if (!report) report = reports[0];
  if (!report) {
    showToast('Daily learning journal record could not be found.', 'warning');
    return;
  }
  openAccomplishmentDetailModal({
    ...report,
    remarks: report.supervisorRemarks || report.remarks || '',
    period: report.period || formatJournalPeriod(report)
  });
};

window.approveAccomplishmentReport = function(reportId) {
  confirmAction({
    title: 'Approve Accomplishment Report',
    message: 'Approve and sign off on this periodic milestone accomplishment report?',
    confirmLabel: 'Approve',
    onConfirm: async () => {
      const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
      const fromDisplayed = displayed.find(x => String(x.id) === String(reportId));
      let targetStudentName = fromDisplayed?.studentName || '';
      if (fromDisplayed?.fromJournal && fromDisplayed.journalId) {
        const jList = typeof getTeacherJournals === 'function' ? getTeacherJournals() : [];
        const j = jList.find(x => String(x.id) === String(fromDisplayed.journalId));
        if (j) {
          j.status = 'approved';
          j.teacherRemarks = 'Approved by work immersion teacher coordinator';
          if (typeof saveTeacherJournal === 'function') saveTeacherJournal(j);
        }
        try {
          await fetch(`api/reports.php?id=${encodeURIComponent(fromDisplayed.journalId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: fromDisplayed.journalId, status: 'approved', teacherRemarks: 'Approved by work immersion teacher coordinator' })
          });
        } catch (e) {}
      } else {
        const reports = getTeacherAccomplishments();
        const r = reports.find(x => String(x.id) === String(reportId));
        if (r) {
          targetStudentName = r.studentName || targetStudentName;
          r.status = 'approved';
          r.remarks = 'Approved by work immersion teacher coordinator';
          saveTeacherAccomplishment(r);
        }
      }

      emitBridgeEvent(BRIDGE_EVENTS.ACCOMPLISHMENT_APPROVED, {
        reportId,
        studentName: targetStudentName,
        status: 'approved'
      }, window.__teacherActiveUser || window.__capstoneCurrentUser);

      showToast('Accomplishment report approved successfully!', 'success');
      if (window.renderWorkspace) window.renderWorkspace();
    }
  });
};

window.reviseAccomplishmentReport = function(reportId) {
  openModal('Request Accomplishment Revision', `
    <form id="accRevForm" class="teacher-form" style="display:flex; flex-direction:column; gap:14px; padding:6px 2px;">
      <div>
        <label style="display:block; font-weight:600; font-size:13.5px; color:#1e293b; margin-bottom:6px;">Revision Feedback</label>
        <textarea id="accRevRemarks" rows="4" class="form-input" style="width:100%; resize:vertical;" placeholder="Explain what additional details or supervisor signatures are required..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:8px; border-top:1px solid #e2e8f0;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Revision Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('accRevForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const remarks = document.getElementById('accRevRemarks')?.value?.trim() || '';
        const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
        const fromDisplayed = displayed.find(x => String(x.id) === String(reportId));
        let targetStudentName = fromDisplayed?.studentName || '';
        if (fromDisplayed?.fromJournal && fromDisplayed.journalId) {
          const jList = typeof getTeacherJournals === 'function' ? getTeacherJournals() : [];
          const j = jList.find(x => String(x.id) === String(fromDisplayed.journalId));
          if (j) {
            j.status = 'returned';
            j.teacherRemarks = remarks;
            if (typeof saveTeacherJournal === 'function') saveTeacherJournal(j);
          }
          try {
            await fetch(`api/reports.php?id=${encodeURIComponent(fromDisplayed.journalId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: fromDisplayed.journalId, status: 'returned', teacherRemarks: remarks })
            });
          } catch (e) {}
        } else {
          const reports = getTeacherAccomplishments();
          const r = reports.find(x => String(x.id) === String(reportId));
          if (r) {
            targetStudentName = r.studentName || targetStudentName;
            r.status = 'returned';
            r.remarks = remarks;
            saveTeacherAccomplishment(r);
          }
        }

        emitBridgeEvent(BRIDGE_EVENTS.ACCOMPLISHMENT_SUBMITTED, {
          reportId,
          studentName: targetStudentName,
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


