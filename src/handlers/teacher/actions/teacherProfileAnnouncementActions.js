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
} from '../teacherData.js?v=20261112_v1';

export function initTeacherProfileAndAnnouncementActions() {
window.showTeacherEditProfile = function() {
  const currentUser = window.__teacherActiveUser || window.currentUser || {};
  let teacherPhoto = '';
  let teacherPhone = '+63 917 555 0103';
  let teacherOffice = 'Senior High Building, Room 204';
  let teacherTrack = 'TVL - ICT';
  let teacherSection = 'Grade 12 - TVL-ICT A';

  try {
    const raw = localStorage.getItem(`capstone_teacher_profile_${currentUser.username}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.photo) teacherPhoto = parsed.photo;
      if (parsed.phone) teacherPhone = parsed.phone;
      if (parsed.office) teacherOffice = parsed.office;
      if (parsed.track) teacherTrack = parsed.track;
      if (parsed.section) teacherSection = parsed.section;
    }
  } catch (e) {}

  window.__tempTeacherPhoto = teacherPhoto;
  const currentAvatarUri = teacherPhoto || avatarDataUri(currentUser.displayName || 'Mrs. Maria dela Cruz', 140);

  openModal('Edit Coordinator Profile', `
    <form id="editProfileForm" class="teacher-form space-y-4" style="padding:6px;">
      <!-- Profile Picture Upload & Live Preview -->
      <div style="display:flex; align-items:center; gap:16px; background:#f8fafc; padding:14px 16px; border-radius:10px; border:1px solid #e2e8f0;">
        <div style="position:relative; width:72px; height:72px; border-radius:50%; overflow:hidden; border:2px solid #182f4c; flex-shrink:0; background:#e2e8f0; display:flex; align-items:center; justify-content:center; box-shadow:0 4px 10px rgba(0,0,0,0.1);">
          <img id="teacherEditAvatarPreview" src="${sanitizeHTML(currentAvatarUri)}" alt="Avatar Preview" style="width:100%; height:100%; object-fit:cover;" />
        </div>
        <div style="flex:1;">
          <label style="font-weight:600; font-size:13px; margin-bottom:4px; display:block; color:#1e293b;">Change / Upload Profile Photo</label>
          <input type="file" id="teacherProfilePhotoFileInput" accept="image/*" class="form-input" style="font-size:12px; padding:5px 8px;" />
          <div style="display:flex; gap:8px; margin-top:6px;">
            <button type="button" class="btn btn-secondary btn-small" style="font-size:11px; padding:2px 8px;" onclick="
              document.getElementById('teacherEditAvatarPreview').src = '${avatarDataUri(currentUser.displayName || 'Mrs. Maria dela Cruz', 140)}';
              window.__tempTeacherPhoto = '';
            "><i class="fa-solid fa-rotate-left"></i> Use Default Initials Avatar</button>
          </div>
        </div>
      </div>

      <!-- Personal & Contact Information -->
      <div style="border:1px solid #e2e8f0; border-radius:10px; padding:14px; background:#ffffff;">
        <h5 style="margin:0 0 12px 0; font-size:14px; color:#1e293b; display:flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-id-card" style="color:#182f4c;"></i> Personal & Contact Information
        </h5>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Full Display Name <span style="color:#ef4444;">*</span></label>
            <input type="text" id="tProfName" class="form-input" value="${sanitizeHTML(currentUser.displayName || currentUser.fullName || '')}" required />
          </div>
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Official School Email <span style="color:#ef4444;">*</span></label>
            <input type="email" id="tProfEmail" class="form-input" value="${sanitizeHTML(currentUser.email || '')}" required />
          </div>
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Contact Number</label>
            <input type="text" id="tProfPhone" class="form-input" value="${sanitizeHTML(teacherPhone)}" />
          </div>
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Office / Room Location</label>
            <input type="text" id="tProfOffice" class="form-input" value="${sanitizeHTML(teacherOffice)}" />
          </div>
        </div>
      </div>

      <!-- Advisory & Department Assignment -->
      <div style="border:1px solid #e2e8f0; border-radius:10px; padding:14px; background:#ffffff;">
        <h5 style="margin:0 0 12px 0; font-size:14px; color:#1e293b; display:flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-graduation-cap" style="color:#0d9488;"></i> Advisory & Faculty Assignment
        </h5>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Assigned Track / Strand</label>
            <input type="text" id="tProfTrack" class="form-input" value="${sanitizeHTML(teacherTrack)}" />
          </div>
          <div>
            <label style="font-size:12.5px; font-weight:600; color:#475569;">Advisory Section</label>
            <input type="text" id="tProfSection" class="form-input" value="${sanitizeHTML(teacherSection)}" />
          </div>
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Save Profile Changes</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const fileInput = document.getElementById('teacherProfilePhotoFileInput');
    const avatarPreview = document.getElementById('teacherEditAvatarPreview');
    if (fileInput) {
      fileInput.addEventListener('change', function() {
        const file = this.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
          showToast('Please select a valid image file (PNG, JPG, JPEG).', 'warning');
          return;
        }
        if (file.size > 4 * 1024 * 1024) {
          showToast('Image is too large. Please select an image under 4MB.', 'warning');
          return;
        }
        const reader = new FileReader();
        reader.onload = function(e) {
          const base64 = e.target.result;
          const img = new Image();
          img.onload = function() {
            const canvas = document.createElement('canvas');
            const maxDim = 320;
            let width = img.width;
            let height = img.height;
            if (width > height) {
              if (width > maxDim) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              }
            } else {
              if (height > maxDim) {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.85);
            window.__tempTeacherPhoto = compressed;
            if (avatarPreview) avatarPreview.src = compressed;
          };
          img.src = base64;
        };
        reader.readAsDataURL(file);
      });
    }

    const form = document.getElementById('editProfileForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('tProfName')?.value?.trim();
        const email = document.getElementById('tProfEmail')?.value?.trim();
        const phone = document.getElementById('tProfPhone')?.value?.trim();
        const office = document.getElementById('tProfOffice')?.value?.trim();
        const track = document.getElementById('tProfTrack')?.value?.trim();
        const section = document.getElementById('tProfSection')?.value?.trim();

        if (!fullName || !email) {
          showToast('Please fill in required fields.', 'warning');
          return;
        }

        const usernameKey = (currentUser.username || 'teacher1').toLowerCase();
        const profilePayload = {
          fullName,
          email,
          phone,
          office,
          track,
          section,
          photo: window.__tempTeacherPhoto || '',
          updatedAt: new Date().toISOString()
        };

        localStorage.setItem(`capstone_teacher_profile_${usernameKey}`, JSON.stringify(profilePayload));

        if (currentUser) {
          currentUser.displayName = fullName;
          currentUser.email = email;
          currentUser.photo = profilePayload.photo;
          if (currentUser.config?.sections?.Profile) {
            currentUser.config.sections.Profile.fullName = fullName;
            currentUser.config.sections.Profile.email = email;
            currentUser.config.sections.Profile.phone = phone;
            currentUser.config.sections.Profile.office = office;
            currentUser.config.sections.Profile.photo = profilePayload.photo;
            currentUser.config.sections.Profile.track = track;
            currentUser.config.sections.Profile.section = section;
          }
          if (currentUser.config?.sections?.Dashboard?.welcome) {
            currentUser.config.sections.Dashboard.welcome.name = fullName;
          }
        }

        try {
          await fetch(`api/users.php?username=${encodeURIComponent(usernameKey)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fullName,
              email,
              contactNumber: phone,
              photo: profilePayload.photo || ''
            })
          });
        } catch (err) {}

        if (window.renderProfileMenu) {
          window.renderProfileMenu();
        }

        showToast('Teacher profile updated successfully!', 'success');
        closeModal();
        if (window.renderWorkspace) window.renderWorkspace();
      });
    }
  }, 100);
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

