import { sanitizeHTML, openModal, closeModal, showToast, validateComplexPassword } from '../../../utils/security.js?v=20261205_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20261205_v9';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherProfile(currentUser, sectionData) {
  const name = sanitizeHTML(currentUser?.displayName || currentUser?.full_name || 'Teacher');
  const username = sanitizeHTML(currentUser?.username || '');
  const email = sanitizeHTML(currentUser?.email || '');
  const contact = sanitizeHTML(currentUser?.contact_number || '');
  const photo = currentUser?.photo || null;
  const avatarSrc = photo ? photo : avatarDataUri(name);

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">

      <!-- Profile Card -->
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:28px; display:flex; align-items:center; gap:24px; flex-wrap:wrap; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="position:relative;">
          <img src="${avatarSrc}" alt="Profile photo" style="width:88px; height:88px; border-radius:50%; object-fit:cover; border:3px solid #2563eb; box-shadow:0 2px 8px rgba(37,99,235,0.15);" onerror="this.src='${avatarDataUri(name)}'" />
        </div>
        <div style="flex:1; min-width:200px;">
          <h3 style="margin:0 0 4px; font-size:20px; font-weight:700; color:#0f172a;">${name}</h3>
          <p style="margin:0 0 2px; font-size:13px; color:#2563eb; font-weight:600;">Work Immersion Teacher / Coordinator</p>
          <p style="margin:0; font-size:13px; color:#64748b;">Tagoloan Senior High School</p>
        </div>
        <button type="button" class="btn btn-outline" onclick="window.teacherOpenEditProfileModal()" style="align-self:flex-start;">
          <i class="fa-solid fa-pen-to-square"></i> Edit Profile
        </button>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:20px;">

        <!-- Account Information -->
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
            <i class="fa-solid fa-user-circle" style="color:#2563eb; font-size:16px;"></i>
            <strong style="font-size:15px; color:#0f172a;">Account Information</strong>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Full Name</span>
              <strong style="font-size:13px; color:#0f172a;">${name}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Username</span>
              <strong style="font-size:13px; color:#0f172a;">${username || '—'}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Email Address</span>
              <strong style="font-size:13px; color:#0f172a;">${email || '—'}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Contact Number</span>
              <strong style="font-size:13px; color:#0f172a;">${contact || '—'}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Account Status</span>
              <span style="font-size:12px; font-weight:700; color:#10b981; background:#ecfdf5; padding:3px 10px; border-radius:99px;">Active</span>
            </div>
          </div>
        </div>

        <!-- Security Settings -->
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
            <i class="fa-solid fa-shield-halved" style="color:#2563eb; font-size:16px;"></i>
            <strong style="font-size:15px; color:#0f172a;">Security &amp; Access</strong>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Role</span>
              <strong style="font-size:13px; color:#0f172a;">Teacher / Coordinator</strong>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; background:#f8fafc; border-radius:8px;">
              <span style="font-size:13px; color:#64748b;">Password</span>
              <strong style="font-size:13px; color:#0f172a;">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</strong>
            </div>
          </div>
          <div style="margin-top:16px; display:flex; flex-direction:column; gap:10px;">
            <button type="button" class="btn btn-primary" style="width:100%;" onclick="window.teacherOpenChangePasswordModal()">
              <i class="fa-solid fa-key"></i> Change Password
            </button>
          </div>
        </div>

      </div>

      <!-- Theme Settings -->
      ${renderThemeSettingsCard({ cardClass: 'teacher-shell' })}

    </div>
  `;

  if (typeof window !== 'undefined') {
    window.teacherOpenEditProfileModal = function () {
      showToast('Profile editing is managed by the Administrator. Contact admin to update your information.', 'info');
    };
    window.teacherOpenChangePasswordModal = function () {
      openModal('Change Password', `
        <div style="display:flex;flex-direction:column;gap:16px;padding:4px;">
          <p style="font-size:13px;color:#64748b;margin:0;">Enter your current password and a new complex password to update your credentials.</p>
          <form id="teacherChangePasswordForm" style="display:flex;flex-direction:column;gap:12px;" onsubmit="window.teacherSubmitPasswordChange(event)">
            <label style="display:flex;flex-direction:column;gap:4px;">
              <span style="font-size:13px;font-weight:600;color:#374151;">Current Password</span>
              <input type="password" id="teacherModalCurrentPassword" placeholder="Current password" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;" required />
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;">
              <span style="font-size:13px;font-weight:600;color:#374151;">New Password (Min 8 Characters)</span>
              <input type="password" id="teacherModalNewPassword" minlength="8" placeholder="Min 8 chars (upper, lower, number, symbol)" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;" required />
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;">
              <span style="font-size:13px;font-weight:600;color:#374151;">Confirm New Password</span>
              <input type="password" id="teacherModalConfirmPassword" minlength="8" placeholder="Confirm new password" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;" required />
            </label>
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:4px;">Update Password</button>
          </form>
        </div>
      `);
    };
    window.teacherSubmitPasswordChange = async function (e) {
      e.preventDefault();
      const current = document.getElementById('teacherModalCurrentPassword')?.value.trim() || '';
      const newPassword = document.getElementById('teacherModalNewPassword')?.value.trim() || '';
      const confirm = document.getElementById('teacherModalConfirmPassword')?.value.trim() || '';
      if (!current || !newPassword || !confirm) return showToast('Please fill in all fields.', 'error');
      if (newPassword !== confirm) return showToast('New password and confirmation do not match.', 'error');
      const pwErr = validateComplexPassword(newPassword);
      if (pwErr) return showToast(pwErr, 'error');
      const activeUser = window.currentUser || window.__teacherActiveUser || currentUser || {};
      try {
        const res = await fetch(`api/users.php?username=${encodeURIComponent(activeUser.username || 'teacher1')}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: newPassword, currentPassword: current })
        });
        const data = await res.json();
        if (data.success) {
          showToast('Password updated successfully.', 'success');
          closeModal();
        } else {
          showToast(data.error || data.message || 'Failed to update password.', 'error');
        }
      } catch {
        showToast('Password change failed. Check connection.', 'error');
      }
    };
  }

  return renderSectionShell('Profile', sectionData?.intro || '', content);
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
