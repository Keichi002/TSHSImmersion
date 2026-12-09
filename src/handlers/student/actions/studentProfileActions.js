import { studentState, saveStudentState, loadStudentState } from '../studentState.js?v=20261209_v44';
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
  syncSharedAttendanceRecord,
  checkStudentCompliance,
  getHoursFromRange
} from '../studentHelpers.js?v=20261209_v29';
import { sanitizeHTML, showToast, openModal, closeModal, setSession, validateComplexPassword } from '../../../utils/security.js?v=20261209_v32';
import { openFaceAttendanceModal, openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261205_v5';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20261205_v5';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260922_v1';
import { saveToQueue, saveImage, STORES, getQueue } from '../../../storage/offlineDB.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, markAnnouncementAsRead } from '../../../storage/announcementStorage.js?v=20261209_v38';
import { apiRequest } from '../../../storage/apiClient.js?v=20260921_v2';

function getUser() { return window.currentUser || null; }
function renderWorkspace() { if (typeof window.renderWorkspace === 'function') window.renderWorkspace(); }
let currentUser = window.currentUser || null;

let studentReports = studentState.reports;
let studentAttendanceRecords = studentState.attendanceRecords;
let studentOpenAttendance = studentState.openAttendance;
let studentJournalView = studentState.journalView;
let studentJournalDraft = studentState.journalDraft;
let studentJournalEditId = studentState.journalEditId;
let studentJournalSearch = studentState.journalSearch;
let studentJournalStatusFilter = studentState.journalStatusFilter;
let studentJournalDateFilter = studentState.journalDateFilter;
let studentJournalSort = studentState.journalSort;
let studentJournalPage = studentState.journalPage;
let studentDocumentQuery = studentState.documentQuery;
let studentDocumentStatusFilter = studentState.documentStatusFilter;
let studentDocumentSort = studentState.documentSort;
let studentDocumentPage = studentState.documentPage;
let studentAttendanceQuery = studentState.attendanceQuery;
let studentAttendanceStatusFilter = studentState.attendanceStatusFilter;
let studentAttendanceSort = studentState.attendanceSort;
let studentAttendancePage = studentState.attendancePage;
let studentModuleViews = studentState.moduleViews;

window.handleStudentPasswordSubmit = async function(event) {
  event.preventDefault();
  if (!currentUser || currentUser.role !== 'student') return;

  const currentPassword = document.getElementById('currentPassword')?.value.trim();
  const newPassword = document.getElementById('newPassword')?.value.trim();
  const confirmPassword = document.getElementById('confirmPassword')?.value.trim();

  if (!currentPassword || !newPassword || !confirmPassword) {
    showToast('Please enter all password fields.', 'warning');
    return;
  }
  if (newPassword !== confirmPassword) {
    showToast('New password and confirmation do not match.', 'warning');
    return;
  }
  const pwErr = validateComplexPassword(newPassword);
  if (pwErr) {
    showToast(pwErr, 'warning');
    return;
  }

  try {
    const actorUsername = currentUser.username || '';
    const actorRole = currentUser.role || 'student';
    const actorId = currentUser.dbId || currentUser.id || '';
    const qs = new URLSearchParams();
    if (actorId) qs.set('id', String(actorId));
    else qs.set('username', actorUsername);
    qs.set('actorUsername', actorUsername);
    qs.set('actorRole', actorRole);
    if (actorId) qs.set('actorId', String(actorId));

    const json = await apiRequest(`api/users.php?${qs.toString()}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Actor-Username': actorUsername,
        'X-Actor-Role': actorRole
      },
      body: JSON.stringify({
        password: newPassword,
        currentPassword: currentPassword,
        actorUsername,
        actorRole,
        actorId
      })
    });
    if (json && json.success) {
      delete currentUser.password;
      setSession('user', currentUser);
      showToast('Password updated successfully in database.', 'success');
      const form = document.getElementById('studentPasswordForm');
      if (form) form.reset();
    } else {
      showToast(json?.error || 'Unable to update password.', 'error');
    }
  } catch (error) {
    showToast(error.message || 'Unable to update password.', 'error');
  }
};
window.openFaceRegistrationModal = openFaceRegistrationModal;

window.studentEnrollFacialBiometrics = function() {
  const activeUser = currentUser || window.currentUser;
  if (!activeUser) return;
  const uname = String(activeUser.username || activeUser.email || '').trim().toLowerCase();
  const studentName = activeUser.displayName || activeUser.fullName || activeUser.username || 'Student';
  const lrn = activeUser.config?.sections?.Profile?.lrn || activeUser.lrn || '';
  const email = activeUser.email || '';

  const sId = Number(activeUser.config?.sections?.Profile?.id || activeUser.studentProfileId || activeUser.studentId || (typeof window !== 'undefined' && window.__studentLiveProfile?.id) || 0);

  openFaceRegistrationModal({
    student: { id: sId, studentId: sId, fullName: studentName, studentName, lrn, email, username: uname },
    currentUser: activeUser,
    registeredBy: 'student',
    onRegistered: () => {
      showToast('Face registered successfully! You can now use Face Capture for attendance time in.', 'success');
      if (typeof window.renderStudentWorkspace === 'function') {
        window.renderStudentWorkspace(false);
      } else if (typeof window.renderWorkspace === 'function') {
        window.renderWorkspace();
      }
    }
  });
};

window.showStudentChangePhotoModal = function() {
  const activeUser = currentUser || window.currentUser;
  if (!activeUser) return;
  const profile = activeUser.config?.sections?.Profile || {};
  const uname = String(activeUser.username || activeUser.email || '').trim().toLowerCase();
  let currentPhoto = profile.photo || activeUser.photo || activeUser.facePhoto || activeUser.face_photo || window.__studentLiveProfile?.face_photo || '';
  const defaultPhotoUri = avatarDataUri(profile.fullName || activeUser.displayName, 140);
  if (currentPhoto && (!currentPhoto.startsWith('data:image/') && !currentPhoto.startsWith('uploads/') && !currentPhoto.startsWith('http')) || (currentPhoto && currentPhoto.length < 50)) {
    currentPhoto = '';
  }

  const isFaceRegistered = Boolean(
    window.__studentFaceInfoCache?.[uname]?.registered ||
    window.__studentLiveProfile?.has_face_registered ||
    window.__studentLiveProfile?.face_descriptor ||
    (typeof localStorage !== 'undefined' && localStorage.getItem(`capstone_student_face_registered_${uname}`) === 'true')
  );

  const content = `
    <div style="padding:16px 20px; text-align:center;">
      <div style="margin-bottom:18px;">
        <div style="position:relative; width:112px; height:112px; margin:0 auto 14px auto; border-radius:50%; overflow:hidden; border:3px solid #4338ca; box-shadow:0 6px 16px rgba(67,56,202,0.22); cursor:pointer; background:#f1f5f9;" onclick="if (typeof closeModal === 'function') closeModal(); if (window.studentEnrollFacialBiometrics) { window.studentEnrollFacialBiometrics(); } else if (window.openFaceRegistrationModal) { window.openFaceRegistrationModal(); }" title="Click to scan or register face">
          <img id="studentPhotoModalPreview" src="${sanitizeHTML(currentPhoto || defaultPhotoUri)}" alt="Profile Preview" style="width:100%; height:100%; object-fit:cover;" onerror="this.onerror=null;this.src='${defaultPhotoUri}';" />
          <div style="position:absolute; inset:0; background:rgba(15,23,42,0.55); display:flex; flex-direction:column; align-items:center; justify-content:center; color:#fff; opacity:0; transition:opacity 0.2s ease;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0'">
            <i class="fa-solid fa-camera" style="font-size:24px;"></i>
            <span style="font-size:13px; margin-top:4px; font-weight:600;">Scan Face</span>
          </div>
        </div>
        <h4 style="margin:0 0 4px 0; font-size:17px; font-weight:700; color:#1e293b;">${sanitizeHTML(profile.fullName || activeUser.displayName)}</h4>
        <p style="margin:0; font-size:14.5px; color:#64748b;">${sanitizeHTML(profile.track || 'TVL-ICT')} &bull; ${sanitizeHTML(profile.section || 'Grade 12')}</p>
        <div style="display:inline-flex; align-items:center; gap:6px; margin-top:10px; padding:4px 12px; border-radius:20px; font-size:13.5px; font-weight:600; background:${isFaceRegistered ? '#ecfdf5' : '#fffbeb'}; color:${isFaceRegistered ? '#059669' : '#d97706'}; border:1px solid ${isFaceRegistered ? '#a7f3d0' : '#fde68a'};">
          <i class="fa-solid ${isFaceRegistered ? 'fa-circle-check' : 'fa-triangle-exclamation'}"></i>
          <span>${isFaceRegistered ? 'Face Registered for Attendance (80%–100% Match)' : 'Face Not Yet Registered'}</span>
        </div>
        <p style="margin:12px auto 0 auto; max-width:380px; font-size:14px; color:#64748b; line-height:1.5;">Profile photo is captured directly through face recognition for attendance verification (80%–100% match required).</p>
      </div>

      <div style="display:flex; justify-content:center; gap:10px; margin-bottom:18px;">
        <button type="button" class="btn btn-primary" onclick="if (typeof closeModal === 'function') closeModal(); if (window.studentEnrollFacialBiometrics) { window.studentEnrollFacialBiometrics(); } else if (window.openFaceRegistrationModal) { window.openFaceRegistrationModal(); }" style="display:inline-flex; align-items:center; gap:8px; font-size:14.5px; padding:9px 20px; font-weight:600; background:#4338ca; border-color:#4338ca; border-radius:8px; color:#ffffff; box-shadow:0 3px 10px rgba(67,56,202,0.25);" title="Register facial biometrics for Attendance Time In">
          <i class="fa-solid fa-camera"></i> ${isFaceRegistered ? 'Re-scan / Update Registered Face' : 'Register Face for Attendance'}
        </button>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #e2e8f0; padding-top:12px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal('Change Profile Picture', content);
};

window.showStudentEditProfileModal = window.showStudentChangePhotoModal;

export function initStudentProfileActions() {
  currentUser = getUser();
}
