import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../../utils/security.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20260921_v2';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements, prepareAnnouncementImageFile } from '../../../storage/announcementStorage.js?v=20261128_v7';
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
} from '../teacherData.js?v=20261207_v18';

export function initTeacherProfileAndAnnouncementActions() {
window.showTeacherEditProfile = function() {
  window.__upfEditMode = true;
  if (typeof window.teacherNavigateToSection === 'function') {
    window.teacherNavigateToSection('Profile');
  } else if (typeof window.navigateToSection === 'function') {
    window.navigateToSection('Profile');
  }
  setTimeout(() => {
    document.getElementById('upfEditProfileCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 60);
};

window.showTeacherAnnouncementComposer = function() {
  const currentTeacher = window.__teacherActiveUser || window.currentUser || window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher', displayName: 'Teacher Coordinator' };
  const teacherUser = String(currentTeacher?.username || 'teacher1').trim().toLowerCase();
  const teacherId = currentTeacher?.id || 2;
  const teacherName = currentTeacher?.displayName || currentTeacher?.fullName || 'Teacher Coordinator';

  // Discover sections and strands ONLY for the class and students this teacher actually handles
  let teacherTrack = currentTeacher.track || currentTeacher.strand || '';
  let teacherSection = currentTeacher.sectionAssignment || currentTeacher.section || currentTeacher.advisorySection || '';

  try {
    const raw = localStorage.getItem(`capstone_teacher_profile_${teacherUser}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.track && !teacherTrack) teacherTrack = parsed.track;
      if (parsed.section && !teacherSection) teacherSection = parsed.section;
    }
  } catch (e) {}

  const sectionsSet = new Set();
  const strandsSet = new Set();
  if (teacherSection) sectionsSet.add(teacherSection);
  if (teacherTrack) strandsSet.add(teacherTrack);

  let managedCount = 0;
  try {
    const syncedRaw = localStorage.getItem(`capstone_teacher_synced_students_${teacherUser}`);
    if (syncedRaw) {
      const parsed = JSON.parse(syncedRaw);
      const studentKeys = Object.keys(parsed);
      managedCount = studentKeys.length;
      studentKeys.forEach(k => {
        const prof = parsed[k]?.profile || parsed[k] || {};
        if (prof.section) sectionsSet.add(prof.section);
        if (prof.strand) strandsSet.add(prof.strand);
        else if (prof.track) strandsSet.add(prof.track);
      });
    }
  } catch (e) {}

  if (typeof studentProfiles !== 'undefined' && studentProfiles) {
    Object.keys(studentProfiles).forEach(k => {
      const prof = studentProfiles[k]?.profile || {};
      const pUser = String(prof.teacherUsername || '').toLowerCase();
      const pName = String(prof.teacherName || '').toLowerCase();
      const pId = Number(prof.teacherId || 0);
      if ((teacherUser && pUser === teacherUser) || (teacherId > 0 && pId === teacherId) || (teacherName && pName === teacherName.toLowerCase())) {
        managedCount++;
        if (prof.section) sectionsSet.add(prof.section);
        if (prof.strand) strandsSet.add(prof.strand);
        else if (prof.track) strandsSet.add(prof.track);
      }
    });
  }

  if (typeof window !== 'undefined' && Array.isArray(window.__teacherLiveStudents)) {
    window.__teacherLiveStudents.forEach(s => {
      if (s.section) sectionsSet.add(s.section);
      if (s.strand) strandsSet.add(s.strand);
      else if (s.track) strandsSet.add(s.track);
    });
  }

  // Construct target audience options strictly restricted to what this teacher handles
  let audienceOptions = `<option value="All Designated Students">All My Designated Students</option>`;

  sectionsSet.forEach(sec => {
    if (sec && String(sec).trim()) {
      const cleanSec = String(sec).trim();
      audienceOptions += `<option value="Section: ${sanitizeHTML(cleanSec)}">Class Section: ${sanitizeHTML(cleanSec)}</option>`;
    }
  });

  strandsSet.forEach(st => {
    if (st && String(st).trim()) {
      const cleanStrand = String(st).trim();
      audienceOptions += `<option value="Strand: ${sanitizeHTML(cleanStrand)}">Strand: ${sanitizeHTML(cleanStrand)} Interns</option>`;
    }
  });

  openModal('Publish New Announcement', `
    <form id="annComposerForm" class="teacher-form space-y-4" style="padding:8px;">
      <div>
        <label style="font-weight:600; font-size:13px;">Announcement Title</label>
        <input type="text" id="annTitle" class="form-input" placeholder="e.g. Immersion Portfolio Submission Schedule" required />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div>
          <label style="font-weight:600; font-size:13px;">Target Audience</label>
          <select id="annAudience" class="form-input">
            ${audienceOptions}
          </select>
        </div>
        <div>
          <label style="font-weight:600; font-size:13px;">Priority Level</label>
          <select id="annPriority" class="form-input">
            <option value="Important Reminder">Important Reminder</option>
            <option value="Urgent Alert">Urgent Alert</option>
            <option value="General Notice">General Notice</option>
          </select>
        </div>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px;">Announcement Details</label>
        <textarea id="annMessage" rows="4" class="form-input" placeholder="Enter complete announcement text for your students..." required></textarea>
      </div>
      <div>
        <label style="font-weight:600; font-size:14.5px; display:block; margin-bottom:6px;">
          Attach Image <span style="font-weight:400; color:#64748b; font-size:13px;">(Optional &mdash; PNG, JPG, GIF, WebP)</span>
        </label>
        <div class="ann-image-picker-box">
          <input type="file" id="annImageFile" accept="image/png,image/jpeg,image/gif,image/webp" class="ann-image-file-input" />
          <div id="annImagePreviewWrap" style="display:none; margin-top:10px;">
            <img id="annImagePreviewImg" src="" alt="Announcement image preview" class="ann-image-preview-thumb" />
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px;">
              <span id="annImageMeta" style="font-size:13px; color:#64748b;"></span>
              <button type="button" id="annImageRemoveBtn" class="btn btn-secondary btn-small" style="font-size:13px; padding:4px 10px;">
                <i class="fa-solid fa-trash-can"></i> Remove Image
              </button>
            </div>
          </div>
        </div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" id="annComposerSubmitBtn" class="btn btn-primary"><i class="fa-solid fa-bullhorn"></i> Publish Announcement</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('annComposerForm');
    const fileInput = document.getElementById('annImageFile');
    const previewWrap = document.getElementById('annImagePreviewWrap');
    const previewImg = document.getElementById('annImagePreviewImg');
    const imageMeta = document.getElementById('annImageMeta');
    const removeBtn = document.getElementById('annImageRemoveBtn');
    const submitBtn = document.getElementById('annComposerSubmitBtn');
    let attachedImageData = null;

    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          if (submitBtn) submitBtn.disabled = true;
          const dataUrl = await prepareAnnouncementImageFile(file);
          attachedImageData = dataUrl;
          if (previewImg) previewImg.src = dataUrl;
          if (imageMeta) {
            const kb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
            imageMeta.textContent = `${file.name} (~${kb} KB)`;
          }
          if (previewWrap) previewWrap.style.display = 'block';
        } catch (err) {
          attachedImageData = null;
          fileInput.value = '';
          if (previewWrap) previewWrap.style.display = 'none';
          showToast(err.message || 'Unable to attach selected image.', 'warning');
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        attachedImageData = null;
        if (fileInput) fileInput.value = '';
        if (previewImg) previewImg.src = '';
        if (previewWrap) previewWrap.style.display = 'none';
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('annTitle')?.value?.trim();
        const audience = document.getElementById('annAudience')?.value;
        const priority = document.getElementById('annPriority')?.value;
        const message = document.getElementById('annMessage')?.value?.trim();

        if (!title || !message) {
          showToast('Please enter title and message.', 'warning');
          return;
        }

        try {
          let targetType = 'designated';
          let targetValue = null;
          if (audience && audience.startsWith('Section:')) {
            targetType = 'section';
            targetValue = audience.replace('Section:', '').trim();
          } else if (audience && audience.startsWith('Strand:')) {
            targetType = 'strand';
            targetValue = audience.replace('Strand:', '').trim();
          }

          await createAnnouncement({
            title,
            audience: audience || 'All Designated Students',
            priority,
            message,
            imageData: attachedImageData || null,
            targetType,
            targetValue,
            section: targetType === 'section' ? targetValue : null,
            strand: targetType === 'strand' ? targetValue : null
          }, {
            username: teacherUser,
            role: 'teacher',
            id: teacherId,
            fullName: teacherName
          });

          if (typeof syncTeacherDataFromDatabase === 'function') {
            await syncTeacherDataFromDatabase(currentTeacher, true);
          }
          showToast('Announcement published and delivered to designated students!', 'success');
          closeModal();
          if (window.renderWorkspace) window.renderWorkspace();
        } catch (err) {
          showToast('Failed to publish announcement: ' + (err.message || 'Error'), 'error');
        }
      });
    }
  }, 100);
};

window.saveTeacherPreferences = function(isAuto = false) {
  const prefs = {
    documents: Boolean(document.getElementById('prefDoc')?.checked),
    attendance: Boolean(document.getElementById('prefAtt')?.checked),
    evaluations: Boolean(document.getElementById('prefEval')?.checked)
  };
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));

  if (window.syncNotificationBell) {
    window.syncNotificationBell();
  }

  showToast(isAuto ? 'Notification preference updated & bell synced.' : 'Notification preferences saved & bell synced.', 'success');
  if (window.__teacherActiveSection === 'Notifications' && window.renderWorkspace) {
    window.renderWorkspace();
  }
};

}
initTeacherProfileAndAnnouncementActions();

