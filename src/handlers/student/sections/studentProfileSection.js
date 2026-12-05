import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261112_v1';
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
  getHoursFromRange
} from '../studentHelpers.js';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20260922_v1';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20260922_v1';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261205_v8';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20261205_v5';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20261205_v5';

/**
 * Renders the Student Profile section.
 * - Allows students to register their face profile for biometric Face Capture attendance time-in.
 * - Job Description converted to a collapsible section.
 * - Assigned Partner section expanded with full company details.
 * - Student Information Sheet remains an onboarding action item.
 */
export function renderStudentProfile(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  let html = '';
  const profile = currentUser.config?.sections?.Profile || {};
  const uname = String(currentUser.username || '').trim().toLowerCase();
  const liveProfMatches = window.__studentLiveProfile && (
    (window.__studentLiveProfile.portal_username && String(window.__studentLiveProfile.portal_username).toLowerCase() === uname) ||
    (window.__studentLiveProfile.user_id && Number(window.__studentLiveProfile.user_id) === Number(currentUser.id)) ||
    (window.__studentLiveProfile.id && Number(window.__studentLiveProfile.id) === Number(currentUser.studentProfileId)) ||
    (window.__studentLiveProfile.email && currentUser.email && String(window.__studentLiveProfile.email).toLowerCase() === String(currentUser.email).toLowerCase())
  );

  let customPhoto = '';
  let liveFacePhoto = '';

  if (liveProfMatches) {
    // Database authoritative profile: only display photo if student record in DB actually has one
    if (window.__studentLiveProfile?.photo && !window.__studentLiveProfile.photo.includes('TEST_')) {
      customPhoto = window.__studentLiveProfile.photo;
    }
    if (window.__studentLiveProfile?.face_photo && !window.__studentLiveProfile.face_photo.includes('TEST_')) {
      liveFacePhoto = window.__studentLiveProfile.face_photo;
    }
  } else {
    if (profile.photo && !profile.photo.includes('TEST_') && (!profile.photo.startsWith('data:image') || profile.photo.length >= 100)) {
      customPhoto = profile.photo;
    } else if (currentUser.photo && !currentUser.photo.includes('TEST_') && (!currentUser.photo.startsWith('data:image') || currentUser.photo.length >= 100)) {
      customPhoto = currentUser.photo;
    }
    if (currentUser.face_photo || currentUser.facePhoto) {
      liveFacePhoto = currentUser.face_photo || currentUser.facePhoto;
    }
  }

  const defaultFallback = avatarDataUri(profile.fullName || currentUser.displayName, 160);
  const photoSrc = customPhoto || liveFacePhoto || defaultFallback;
  const safePhotoSrc = (photoSrc.startsWith('data:image/') || photoSrc.startsWith('http://') || photoSrc.startsWith('https://'))
    ? photoSrc.replace(/"/g, '&quot;')
    : sanitizeHTML(photoSrc);
  let isFaceRegistered = Boolean(
    window.__studentFaceInfoCache?.[uname]?.registered ||
    (liveProfMatches && (window.__studentLiveProfile?.has_face_registered || window.__studentLiveProfile?.face_descriptor))
  );

  html += `
    <div class="profile-grid">
      <!-- Profile Hero Card -->
      <section class="profile-card profile-hero-card" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:18px;">
        <div style="display:flex; align-items:center; gap:18px;">
          <div class="profile-picture student-profile-pic-btn" style="position:relative; cursor:pointer; display:inline-block;" onclick="window.showStudentChangePhotoModal ? window.showStudentChangePhotoModal() : window.showStudentEditProfileModal()" title="Click to change profile picture or register face">
            <img id="studentHeroAvatarImg" src="${safePhotoSrc}" alt="Profile Picture" onerror="this.onerror=null; this.src='${defaultFallback}';" style="width:76px; height:76px; border-radius:50%; object-fit:cover; border:3px solid #3b82f6; transition:transform 0.2s ease, filter 0.2s ease;" />
            <div style="position:absolute; bottom:0; right:0; background:#3b82f6; color:#fff; width:26px; height:26px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:13.5px; border:2px solid #fff; box-shadow:0 2px 5px rgba(0,0,0,0.25);">
              <i class="fa-solid fa-camera"></i>
            </div>
          </div>
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="student-badge student-badge-primary">Student Profile</span>
            </div>
            <h4 style="margin:4px 0 2px 0;">${sanitizeHTML(profile.fullName || currentUser.displayName)}</h4>
            <p class="muted" style="margin:0;">${sanitizeHTML(profile.track || 'Track not assigned')} &bull; ${sanitizeHTML(profile.section || 'Grade 12')}</p>
          </div>
        </div>
      </section>

      <!-- Student Information Sheet — Primary Action Item -->
      <section class="profile-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; padding:18px 22px; border-radius:12px; border:1.5px solid ${window.__studentInfoSheetComplete ? '#bbf7d0' : '#93c5fd'}; background:${window.__studentInfoSheetComplete ? '#f0fdf4' : '#eff6ff'};">
        <div style="display:flex; align-items:center; gap:14px;">
          <div style="width:42px; height:42px; border-radius:10px; background:${window.__studentInfoSheetComplete ? '#dcfce7' : '#dbeafe'}; color:${window.__studentInfoSheetComplete ? '#16a34a' : '#2563eb'}; display:flex; align-items:center; justify-content:center; font-size:18px;">
            <i class="fa-solid fa-clipboard-check"></i>
          </div>
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <h4 style="margin:0; font-size:16px; color:#1e293b; font-weight:700;">Student Information Sheet</h4>
              ${window.__studentInfoSheetComplete ? '<span class="student-badge student-badge-success">Submitted</span>' : '<span class="student-badge student-badge-info" style="background:#dbeafe; color:#1e40af;">Pending</span>'}
            </div>
            <p class="muted" style="margin:3px 0 0 0; font-size:14px;">${window.__studentInfoSheetComplete ? 'Completed &bull; Official onboarding record on file.' : 'Required — Complete this to formally begin your Work Immersion program.'}</p>
          </div>
        </div>
        <div>
          <button class="btn ${window.__studentInfoSheetComplete ? 'btn-secondary' : 'btn-primary'} btn-small" type="button" onclick="window.openStudentInfoSheetModal()" style="display:flex; align-items:center; gap:8px; font-size:14px; padding:7px 15px;">
            <i class="fa-solid fa-file-pen"></i> ${window.__studentInfoSheetComplete ? 'Review / Edit Sheet' : 'Fill Out Sheet Now'}
          </button>
        </div>
      </section>

      <!-- Personal Information -->
      <section class="profile-card" style="padding:20px 22px; border-radius:12px; border:1px solid #e2e8f0; background:#ffffff;">
        <div class="section-heading-row" style="margin-bottom:14px;">
          <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">Personal Information</h4>
        </div>
        <div class="details-list" style="display:flex; flex-direction:column; gap:10px;">
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Full Name</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.fullName || currentUser.displayName || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">LRN</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.lrn || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Birthdate</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.dob || window.__studentInfoSheetData?.date_of_birth || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Age</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(String(profile.age || window.__studentInfoSheetData?.age || 'Not set'))}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Place of Birth</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.place_of_birth || window.__studentInfoSheetData?.place_of_birth || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Sex</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.sex || window.__studentInfoSheetData?.sex || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Civil Status</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.civil_status || window.__studentInfoSheetData?.civil_status || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Track / Strand</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.track || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Section</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.section || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Email Address</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.email || currentUser.email || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0;">
            <dt style="color:#64748b; font-size:14.5px;">Contact Number</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML((profile.contact && !profile.contact.includes('@')) ? profile.contact : 'Not set')}</dd>
          </div>
        </div>
      </section>

      <!-- Assigned Partner / Workplace Deployment -->
      <section class="profile-card" style="padding:20px 22px; border-radius:12px; border:1px solid #e2e8f0; background:#ffffff; border-left:3px solid #2563eb;">
        <div class="section-heading-row" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <div style="width:32px; height:32px; border-radius:8px; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:15.5px;">
              <i class="fa-solid fa-building"></i>
            </div>
            <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">Assigned Partner Company</h4>
          </div>
          ${profile.company ? '<span class="student-badge student-badge-success">Active Placement</span>' : '<span class="student-badge student-badge-warning">Not Assigned</span>'}
        </div>
        ${profile.company ? `
        <div class="details-list" style="display:flex; flex-direction:column; gap:10px;">
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Company Name</dt>
            <dd style="font-weight:700; color:#1e3a8a; font-size:15.5px;">${sanitizeHTML(profile.company)}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Company Address</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.companyAddress || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Industry Supervisor</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.workplaceSupervisor || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">Supervisor Contact</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.supervisorContact || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
            <dt style="color:#64748b; font-size:14.5px;">WI Coordinator</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.coordinator || profile.teacherAdviser || 'Not set')}</dd>
          </div>
          <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0;">
            <dt style="color:#64748b; font-size:14.5px;">Deployment Track</dt>
            <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.track || profile.strand || 'Not set')}</dd>
          </div>
        </div>
        ` : '<p class="muted" style="margin:8px 0 0 0; font-size:15px;">No partner company assigned yet. Your coordinator will assign a company before your immersion begins.</p>'}
      </section>

      <!-- Job Description (Collapsible) -->
      <section class="profile-card" style="padding:20px 22px; border-radius:12px; border:1px solid #e2e8f0; background:#ffffff;">
        <button type="button"
          onclick="const body=document.getElementById('jobDescBody');const icon=document.getElementById('jobDescIcon');if(body.style.display==='none'){body.style.display='block';icon.classList.replace('fa-chevron-down','fa-chevron-up');}else{body.style.display='none';icon.classList.replace('fa-chevron-up','fa-chevron-down');}"
          style="width:100%; display:flex; justify-content:space-between; align-items:center; background:none; border:none; cursor:pointer; padding:0; text-align:left;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div style="width:36px; height:36px; border-radius:8px; background:#fef3c7; color:#d97706; display:flex; align-items:center; justify-content:center; font-size:16px;">
              <i class="fa-solid fa-briefcase"></i>
            </div>
            <div>
              <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">Job Description</h4>
              <p style="margin:0; font-size:13.5px; color:#64748b;">Your assigned duties and responsibilities at the partner company</p>
            </div>
          </div>
          <i id="jobDescIcon" class="fa-solid fa-chevron-down" style="color:#64748b; font-size:15.5px;"></i>
        </button>
        <div id="jobDescBody" style="display:none; margin-top:16px; padding-top:16px; border-top:1px solid #f1f5f9;">
          <div class="details-list" style="display:flex; flex-direction:column; gap:10px;">
            <div class="detail-item" style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px;">Required Shift Schedule</dt>
              <dd style="font-weight:600; color:#1e293b;">${sanitizeHTML(profile.shiftStartTime || '08:00 AM')} - 05:00 PM (Monday - Friday)</dd>
            </div>
            <div style="padding:10px 0;">
              <dt style="color:#64748b; font-size:14.5px; font-weight:600; display:block; margin-bottom:6px;">Assigned Duties & Responsibilities</dt>
              <dd style="color:#1e293b; font-size:15px; line-height:1.6;">${sanitizeHTML(profile.jobDescription || 'Your specific duties and responsibilities will be defined by your Industry Supervisor upon deployment. They will align with your track and strand.')}</dd>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;

  if (uname && typeof window !== 'undefined') {
    setTimeout(async () => {
      try {
        const info = await getStudentFaceInfo(uname);
        if (info && typeof info.registered === 'boolean') {
          syncStudentProfileFaceBadges(info.registered);
          if (info.registered && (info.facePhoto || info.photo)) {
            const fPhoto = info.facePhoto || info.photo;
            if (window.__studentLiveProfile) {
              window.__studentLiveProfile.face_photo = fPhoto;
              if (!window.__studentLiveProfile.photo) window.__studentLiveProfile.photo = fPhoto;
              window.__studentLiveProfile.has_face_registered = 1;
            }
            if (currentUser && !currentUser.photo) {
              currentUser.photo = fPhoto;
              currentUser.facePhoto = fPhoto;
              currentUser.face_photo = fPhoto;
            }
            const heroAvatar = document.getElementById('studentHeroAvatarImg');
            if (heroAvatar && (!heroAvatar.src || heroAvatar.src.includes('data:image/svg+xml') || heroAvatar.src.includes('avatarDataUri'))) {
              heroAvatar.src = fPhoto;
            }
            if (typeof window.renderProfileMenu === 'function') {
              window.renderProfileMenu();
            }
          } else if (!info.registered) {
            // Student does NOT have registered face in the database
            try {
              localStorage.removeItem(`capstone_student_face_${uname}`);
              localStorage.removeItem(`capstone_student_face_registered_${uname}`);
              if (window.__studentFaceInfoCache) {
                window.__studentFaceInfoCache[uname] = { registered: false, facePhoto: null };
              }
            } catch (e) {}
            if (window.__studentLiveProfile && liveProfMatches) {
              window.__studentLiveProfile.face_photo = null;
              window.__studentLiveProfile.face_descriptor = null;
              window.__studentLiveProfile.has_face_registered = 0;
            }
            if (!window.__studentLiveProfile?.photo) {
              currentUser.photo = '';
              currentUser.facePhoto = '';
              currentUser.face_photo = '';
              if (currentUser.config?.sections?.Profile) {
                currentUser.config.sections.Profile.photo = '';
              }
              try {
                const sKey = `capstone_student_profile_${uname}`;
                const curSaved = JSON.parse(localStorage.getItem(sKey) || '{}');
                if (curSaved.photo) {
                  delete curSaved.photo;
                  localStorage.setItem(sKey, JSON.stringify(curSaved));
                }
                sessionStorage.setItem('user', JSON.stringify(currentUser));
              } catch (e) {}
              const heroAvatar = document.getElementById('studentHeroAvatarImg');
              if (heroAvatar) {
                heroAvatar.src = defaultFallback;
              }
              if (typeof window.renderProfileMenu === 'function') {
                window.renderProfileMenu();
              }
            }
          }
        }
      } catch (e) {}
    }, 60);
  }

  return html;
}

export function syncStudentProfileFaceBadges(registered) {
  if (typeof document === 'undefined') return;
  const isReg = Boolean(registered);
  const cardBadge = document.getElementById('studentProfileFaceStatusBadge');
  if (cardBadge) {
    cardBadge.className = `student-badge ${isReg ? 'student-badge-success' : 'student-badge-warning'}`;
    cardBadge.innerHTML = `<i class="fa-solid ${isReg ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i> ${isReg ? 'Registered' : 'Not Registered'}`;
  }
  const card = document.getElementById('studentProfileFaceCard');
  if (card) {
    card.style.borderColor = isReg ? '#bbf7d0' : '#fed7aa';
    card.style.background = isReg ? '#f0fdf4' : '#fffbeb';
  }
  const iconBox = document.getElementById('studentProfileFaceIconBox');
  if (iconBox) {
    iconBox.style.background = isReg ? '#dcfce7' : '#ffedd5';
    iconBox.style.color = isReg ? '#16a34a' : '#ea580c';
    iconBox.innerHTML = `<i class="fa-solid ${isReg ? 'fa-face-smile' : 'fa-camera'}"></i>`;
  }
  const statusText = document.getElementById('studentProfileFaceStatusText');
  if (statusText) {
    statusText.textContent = isReg
      ? 'Your biometric profile is registered. When clocking in for attendance, Face Capture requires an 80% to 100% match against this profile scan.'
      : 'Register your face profile here before timing in. Attendance time-in uses Face Capture and requires an 80% to 100% match against this registration.';
  }
  const actionBtn = document.getElementById('studentProfileFaceActionBtn');
  if (actionBtn) {
    actionBtn.className = `btn ${isReg ? 'btn-secondary' : 'btn-primary'} btn-small`;
    actionBtn.innerHTML = `<i class="fa-solid fa-camera"></i> ${isReg ? 'Re-scan / Update Face' : 'Register Face for Attendance'}`;
  }
}

export function studentEnrollFacialBiometrics() {
  const gWindow = typeof window !== 'undefined' ? window : {};
  const activeUser = gWindow.currentUser || {};
  const profile = activeUser.config?.sections?.Profile || {};
  const studentName = profile.fullName || activeUser.displayName || activeUser.fullName || activeUser.username || 'Student';
  const lrn = profile.lrn || activeUser.lrn || '';
  const email = profile.email || activeUser.email || '';
  const username = String(activeUser.username || '').trim().toLowerCase();

  const sId = Number(profile.id || activeUser.studentProfileId || activeUser.studentId || (gWindow.__studentLiveProfile?.id) || 0);

  openFaceRegistrationModal({
    student: {
      id: sId,
      studentId: sId,
      fullName: studentName,
      studentName: studentName,
      lrn: lrn,
      email: email,
      username: username
    },
    currentUser: activeUser,
    registeredBy: 'student',
    onRegistered: async (resData) => {
      const faceDataUrl = resData?.facePhoto || resData?.photo || (gWindow.__studentFaceInfoCache?.[username]?.facePhoto) || '';
      gWindow.__studentFaceInfoCache = gWindow.__studentFaceInfoCache || {};
      gWindow.__studentFaceInfoCache[username] = {
        registered: true,
        photo: faceDataUrl || resData?.photo || null,
        facePhoto: faceDataUrl || resData?.facePhoto || null,
        faceDescriptor: resData?.faceDescriptor || true
      };
      try {
        localStorage.setItem(`capstone_student_face_registered_${username}`, 'true');
      } catch (e) {}
      if (gWindow.__studentLiveProfile) {
        gWindow.__studentLiveProfile.has_face_registered = 1;
        gWindow.__studentLiveProfile.face_descriptor = resData?.faceDescriptor || true;
        if (faceDataUrl) {
          gWindow.__studentLiveProfile.face_photo = faceDataUrl;
          gWindow.__studentLiveProfile.photo = faceDataUrl;
        }
      }
      if (faceDataUrl && gWindow.currentUser) {
        gWindow.currentUser.photo = faceDataUrl;
        gWindow.currentUser.facePhoto = faceDataUrl;
        gWindow.currentUser.face_photo = faceDataUrl;
        if (gWindow.currentUser.config?.sections?.Profile) {
          gWindow.currentUser.config.sections.Profile.photo = faceDataUrl;
        }
        try {
          const sKey = `capstone_student_profile_${username}`;
          const curSaved = JSON.parse(localStorage.getItem(sKey) || '{}');
          curSaved.photo = faceDataUrl;
          localStorage.setItem(sKey, JSON.stringify(curSaved));
        } catch (e) {}
      }
      const heroAvatar = document.getElementById('studentHeroAvatarImg');
      if (heroAvatar && faceDataUrl) {
        heroAvatar.src = faceDataUrl;
      }
      const topAvatar = document.getElementById('profileAvatarImg');
      if (topAvatar && faceDataUrl) {
        topAvatar.src = faceDataUrl;
      }
      const topAvatarLg = document.getElementById('profileAvatarImgLg');
      if (topAvatarLg && faceDataUrl) {
        topAvatarLg.src = faceDataUrl;
      }
      syncStudentProfileFaceBadges(true);
      if (gWindow.showToast) {
        gWindow.showToast('Facial profile registered successfully! Face Capture attendance verification enabled.', 'success');
      }
      if (typeof gWindow.renderStudentWorkspace === 'function') {
        gWindow.renderStudentWorkspace(false);
      } else if (typeof gWindow.renderWorkspace === 'function') {
        gWindow.renderWorkspace();
      }
    }
  });
}

if (typeof window !== 'undefined') {
  window.studentEnrollFacialBiometrics = studentEnrollFacialBiometrics;
  window.syncStudentProfileFaceBadges = syncStudentProfileFaceBadges;
  if (typeof window.openFaceRegistrationModal !== 'function') {
    window.openFaceRegistrationModal = openFaceRegistrationModal;
  }
  window.addEventListener('student-face-registered', (e) => {
    syncStudentProfileFaceBadges(true);
    const facePhoto = e?.detail?.facePhoto;
    if (facePhoto) {
      const heroAvatar = document.getElementById('studentHeroAvatarImg');
      if (heroAvatar) heroAvatar.src = facePhoto;
      const topAvatar = document.getElementById('profileAvatarImg');
      if (topAvatar) topAvatar.src = facePhoto;
      const topAvatarLg = document.getElementById('profileAvatarImgLg');
      if (topAvatarLg) topAvatarLg.src = facePhoto;
    }
  });
}
