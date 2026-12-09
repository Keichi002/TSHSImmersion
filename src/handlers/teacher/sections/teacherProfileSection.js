import { sanitizeHTML, openModal, closeModal, showToast, validateComplexPassword } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20261205_v9';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';
import { renderUnifiedProfilePage, openUnifiedChangePasswordModal } from '../../../components/profileEditor.js?v=20261209_v32';

export function renderTeacherProfile(currentUser, sectionData) {
  if (typeof window !== 'undefined') {
    window.teacherOpenEditProfileModal = function () {
      window.__upfEditMode = true;
      window.__upfEditUser = currentUser?.username || '';
      if (typeof window.upfToggleInlineEdit === 'function') {
        window.upfToggleInlineEdit(true);
      } else if (typeof window.navigateToSection === 'function') {
        window.navigateToSection('Profile');
      }
    };
    window.teacherOpenChangePasswordModal = function () {
      openUnifiedChangePasswordModal(window.currentUser || window.__teacherActiveUser || currentUser);
    };
  }

  return renderSectionShell('Profile', sectionData?.intro || '', renderUnifiedProfilePage(currentUser, { includeThemeCard: true }));
}

export function renderTeacherSettings(currentUser, sectionData) {
  const prefs = sectionData?.preferences || [
    { label: 'Document update alerts', enabled: true },
    { label: 'Attendance alerts', enabled: true },
    { label: 'Evaluation reminders', enabled: false }
  ];

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:20px;">

        <!-- Notification Preferences -->
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
            <i class="fa-solid fa-bell" style="color:#2563eb; font-size:16px;"></i>
            <strong style="font-size:15px; color:#0f172a;">Notification Preferences</strong>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px;" id="teacherNotifPrefs">
            ${prefs.map((pref, i) => `
              <label style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#f8fafc; border-radius:8px; cursor:pointer;">
                <span style="font-size:13px; color:#374151;">${sanitizeHTML(pref.label)}</span>
                <input type="checkbox" id="teacherPref_${i}" ${pref.enabled ? 'checked' : ''} onchange="window.teacherSaveNotifPref(${i}, this.checked)" style="width:16px; height:16px; accent-color:#2563eb; cursor:pointer;" />
              </label>
            `).join('')}
          </div>
        </div>

        <!-- Account Actions -->
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
            <i class="fa-solid fa-gear" style="color:#2563eb; font-size:16px;"></i>
            <strong style="font-size:15px; color:#0f172a;">Account Actions</strong>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <button type="button" class="btn btn-primary" onclick="window.teacherOpenChangePasswordModal()">
              <i class="fa-solid fa-key"></i> Change Password
            </button>
            <button type="button" class="btn btn-outline" onclick="window.teacherGoToProfile()">
              <i class="fa-solid fa-user"></i> View / Edit Profile
            </button>
          </div>
        </div>

      </div>

      <!-- Theme -->
      ${renderThemeSettingsCard({ cardClass: 'teacher-shell' })}

    </div>
  `;

  if (typeof window !== 'undefined') {
    window.teacherSaveNotifPref = function (idx, val) {
      try {
        const raw = localStorage.getItem('capstone_teacher_preferences');
        const saved = raw ? JSON.parse(raw) : {};
        saved[`pref_${idx}`] = val;
        localStorage.setItem('capstone_teacher_preferences', JSON.stringify(saved));
        showToast('Notification preference saved.', 'success');
      } catch (e) {}
    };
    window.teacherGoToProfile = function () {
      if (window.navigateToSection) window.navigateToSection('Profile');
    };
  }

  return renderSectionShell('Settings', sectionData?.intro || '', content);
}
