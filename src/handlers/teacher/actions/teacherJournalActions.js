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
  const displayed = Array.isArray(window.__teacherDisplayedAccomplishments) ? window.__teacherDisplayedAccomplishments : [];
  const reports = [...displayed, ...getTeacherAccomplishments()];
  let report = reports.find(r => String(r.id) === String(reportId));
  if (!report && String(reportId || '').startsWith('journal-')) {
    const jId = String(reportId).replace(/^journal-/, '');
    const j = (typeof getTeacherJournals === 'function' ? getTeacherJournals() : []).find(x => String(x.id) === jId);
    if (j) {
      report = {
        id: reportId,
        journalId: j.id,
        fromJournal: true,
        studentName: j.studentName,
        lrn: '—',
        period: [j.dayNumber ? `Day ${j.dayNumber}` : '', j.date || ''].filter(Boolean).join(' — ') || 'Daily Report',
        tasks: j.tasksCompleted || j.reflection || '—',
        skillsApplied: j.skillsApplied || '',
        reflection: j.reflection || '',
        version: 'v1',
        status: j.status || 'pending',
        remarks: j.teacherRemarks || j.supervisorRemarks || ''
      };
    }
  }
  if (!report) report = reports[0];
  if (!report) {
    showToast('Accomplishment report record could not be found.', 'warning');
    return;
  }

  const statusRaw = String(report.status || 'pending').toLowerCase();
  const statusLabel = statusRaw === 'approved' ? 'Approved' : (statusRaw === 'returned' ? 'Needs Revision' : 'Pending Review');
  const statusBg = statusRaw === 'approved' ? '#dcfce7' : (statusRaw === 'returned' ? '#fee2e2' : '#fef3c7');
  const statusColor = statusRaw === 'approved' ? '#166534' : (statusRaw === 'returned' ? '#991b1b' : '#92400e');

  openModal(`Accomplishment Report: ${sanitizeHTML(report.studentName || 'Student')}`, `
    <div style="display:flex; flex-direction:column; gap:14px; padding:4px 2px; max-width:640px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; background:#f8fafc; border:1px solid #e2e8f0; padding:14px 16px; border-radius:10px;">
        <div>
          <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">${sanitizeHTML(report.period || 'Milestone Accomplishment')}</h4>
          <p style="margin:5px 0 0 0; font-size:13.5px; color:#475569;">
            Learner: <strong style="color:#0f172a;">${sanitizeHTML(report.studentName || '—')}</strong>
            <span style="margin-left:8px; font-family:monospace; color:#64748b;">LRN: ${sanitizeHTML(report.lrn || '—')}</span>
          </p>
        </div>
        <span style="background:${statusBg}; color:${statusColor}; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; white-space:nowrap;">${statusLabel}</span>
      </div>

      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
        <p style="font-weight:700; font-size:12.5px; text-transform:uppercase; letter-spacing:0.4px; color:#475569; margin:0 0 8px 0;">Summary of Tasks Accomplished</p>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px; border-radius:8px; font-size:14px; line-height:1.55; color:#1e293b; white-space:pre-wrap; word-break:break-word;">${sanitizeHTML(report.tasks || '—')}</div>
      </div>

      ${report.skillsApplied ? `
        <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
          <p style="font-weight:700; font-size:12.5px; text-transform:uppercase; letter-spacing:0.4px; color:#475569; margin:0 0 6px 0;">Skills Applied</p>
          <p style="font-size:14px; line-height:1.5; color:#334155; margin:0; white-space:pre-wrap; word-break:break-word;">${sanitizeHTML(report.skillsApplied)}</p>
        </div>
      ` : ''}

      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px 16px;">
        <p style="font-weight:700; font-size:12.5px; text-transform:uppercase; letter-spacing:0.4px; color:#475569; margin:0 0 6px 0;">Coordinator Remarks</p>
        <p style="font-size:14px; color:#475569; margin:0; white-space:pre-wrap; word-break:break-word;">${sanitizeHTML(report.remarks || 'No remarks yet.')}</p>
      </div>

      <div style="display:flex; justify-content:flex-end; align-items:center; gap:8px; padding-top:8px; border-top:1px solid #e2e8f0;">
        ${statusRaw !== 'approved' ? `
          <button type="button" class="btn btn-secondary btn-small" onclick="closeModal(); window.reviseAccomplishmentReport('${sanitizeHTML(String(report.id))}')">Request Revision</button>
          <button type="button" class="btn btn-primary btn-small" onclick="closeModal(); window.approveAccomplishmentReport('${sanitizeHTML(String(report.id))}')">Approve</button>
        ` : ''}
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


