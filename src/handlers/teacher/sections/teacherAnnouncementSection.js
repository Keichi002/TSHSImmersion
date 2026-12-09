import { sanitizeHTML, openModal, closeModal, showToast, openAppConfirm } from '../../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';
import {
  getAllAnnouncements,
  getAnnouncementsForRole,
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncementNotificationsForRole,
  prepareAnnouncementImageFile
} from '../../../storage/announcementStorage.js?v=20261210_v56';
import {
  getTeacherNotificationPreferences,
  getTeacherReadNotificationIds,
  getTeacherLiveNotifications,
  setTeacherNotificationReadState,
  isMonitorRoleUser
} from '../teacherData.js?v=20261210_v56';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherAnnouncements(currentUser, sectionData) {
  const role = isMonitorRoleUser(currentUser) ? 'monitor' : 'teacher';
  const announcements = getAnnouncementsForRole(role, null, currentUser);
  const sentAnnouncements = Array.isArray(window.__teacherSentAnnouncements) ? window.__teacherSentAnnouncements : [];

  const activeView = window.__teacherAnnView || 'inbox';

  const tabs = [
    { id: 'inbox', label: `Inbox (${announcements.length})` },
    { id: 'sent', label: `Sent (${sentAnnouncements.length})` },
    { id: 'compose', label: 'Compose' }
  ];

  const tabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
      ${tabs.map(t => `
        <button type="button" onclick="window.teacherSetAnnView('${t.id}')"
          style="padding:8px 16px;border-radius:20px;border:1.5px solid ${activeView === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeView === t.id ? '#2563eb' : '#fff'};
            color:${activeView === t.id ? '#fff' : '#374151'};
            font-weight:${activeView === t.id ? '700' : '500'};font-size:13px;cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const priorityBadge = (priority) => {
    const p = String(priority || 'General Notice');
    if (p.toLowerCase().includes('urgent')) return `<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">${sanitizeHTML(p)}</span>`;
    if (p.toLowerCase().includes('important')) return `<span style="background:#fefce8;color:#92400e;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">${sanitizeHTML(p)}</span>`;
    return `<span style="background:#eff6ff;color:#2563eb;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">${sanitizeHTML(p)}</span>`;
  };

  const renderAnnouncementCard = (item, isSent = false) => {
    const dateStr = item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent';
    const author = sanitizeHTML(item.authorName || item.createdBy || 'Administrator');
    const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';
    const safeTitleJs = sanitizeHTML(String(item.title || 'Announcement')).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return `
      <div style="background:#fff;border:1px solid #e2e8f0;border-left:4px solid #2563eb;border-radius:10px;padding:18px;box-shadow:0 1px 4px rgba(0,0,0,0.04);cursor:pointer;" onclick="window.openAnnouncementPopoutModal && window.openAnnouncementPopoutModal(${Number(item.id)})">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div>
            <h5 style="margin:0 0 4px;font-size:15px;font-weight:700;color:#0f172a;">${sanitizeHTML(item.title || 'Untitled')}</h5>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${priorityBadge(item.priority)}
              <span style="font-size:12px;color:#94a3b8;background:#f8fafc;padding:2px 8px;border-radius:4px;">${sanitizeHTML(item.audience || 'Everyone')}</span>
            </div>
          </div>
          <span style="font-size:12px;color:#94a3b8;white-space:nowrap;"><i class="fa-regular fa-clock" style="margin-right:4px;"></i>${dateStr}</span>
        </div>
        <p style="margin:0 0 12px;font-size:13px;color:#475569;line-height:1.6;">${sanitizeHTML(item.message || '')}</p>
        ${safeImg ? `<div style="margin:0 0 12px;"><img src="${safeImg}" alt="Announcement image" style="max-width:100%;max-height:220px;border-radius:8px;border:1px solid #e2e8f0;object-fit:contain;display:block;" /></div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding-top:10px;border-top:1px solid #f1f5f9;">
          <span style="font-size:12px;color:#64748b;"><i class="fa-solid fa-user-tie" style="margin-right:4px;"></i>${author}</span>
          <div style="display:inline-flex;align-items:center;gap:8px;">
            <span style="font-size:12px;background:${item.status === 'Published' ? '#ecfdf5' : '#f1f5f9'};color:${item.status === 'Published' ? '#10b981' : '#64748b'};font-weight:700;padding:2px 10px;border-radius:99px;">${sanitizeHTML(item.status || 'Published')}</span>
            ${isSent && item?.id ? `<button type="button" class="btn btn-danger btn-small" style="padding:3px 9px;font-size:12px;display:inline-flex;align-items:center;gap:4px;background:#dc2626;color:#ffffff;border-color:#dc2626;" onclick="event.stopPropagation(); window.deleteTeacherAnnouncement && window.deleteTeacherAnnouncement(${Number(item.id)}, '${safeTitleJs}')"><i class="fa-solid fa-trash-can"></i> Delete</button>` : ''}
          </div>
        </div>
      </div>
    `;
  };

  const renderCompose = () => `
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:20px;">
      <h5 style="margin:0 0 16px;font-size:15px;font-weight:700;color:#0f172a;">Compose Announcement</h5>
      <form id="teacherAnnForm" style="display:flex;flex-direction:column;gap:14px;" onsubmit="window.teacherSubmitAnnouncement(event)">
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span style="font-size:13px;font-weight:600;color:#374151;">Title</span>
          <input type="text" id="teacherAnnTitle" placeholder="Announcement title..." style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;" required />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span style="font-size:13px;font-weight:600;color:#374151;">Audience</span>
          <select id="teacherAnnAudience" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;">
            <option value="Students">Students</option>
            <option value="Everyone">Everyone</option>
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span style="font-size:13px;font-weight:600;color:#374151;">Priority</span>
          <select id="teacherAnnPriority" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;">
            <option value="General Notice">General Notice</option>
            <option value="Important Reminder">Important Reminder</option>
            <option value="Urgent Alert">Urgent Alert</option>
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;">
          <span style="font-size:13px;font-weight:600;color:#374151;">Message</span>
          <textarea id="teacherAnnMessage" placeholder="Write your announcement here..." rows="5" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;resize:vertical;" required></textarea>
        </label>
        <label style="display:flex;flex-direction:column;gap:6px;">
          <span style="font-size:13px;font-weight:600;color:#374151;">Attach Image (Optional)</span>
          <input type="file" id="teacherAnnImageFile" accept="image/png,image/jpeg,image/gif,image/webp" onchange="window.teacherHandleAnnImageSelect && window.teacherHandleAnnImageSelect(event)" style="padding:8px;border:1px dashed #cbd5e1;border-radius:8px;font-size:13px;" />
          <div id="teacherAnnImagePreview" style="display:none;margin-top:6px;"></div>
        </label>
        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button type="button" class="btn btn-outline" onclick="window.teacherSetAnnView('inbox')">Cancel</button>
          <button type="submit" class="btn btn-primary"><i class="fa-solid fa-paper-plane"></i> Publish Announcement</button>
        </div>
      </form>
    </div>
  `;

  let viewContent = '';
  if (activeView === 'inbox') {
    viewContent = announcements.length
      ? `<div style="display:flex;flex-direction:column;gap:12px;">${announcements.map(renderAnnouncementCard).join('')}</div>`
      : `<div style="text-align:center;padding:48px;color:#94a3b8;"><i class="fa-solid fa-bullhorn" style="font-size:32px;margin-bottom:12px;display:block;color:#cbd5e1;"></i>No announcements for your role at this time.</div>`;
  } else if (activeView === 'sent') {
    viewContent = sentAnnouncements.length
      ? `<div style="display:flex;flex-direction:column;gap:12px;">${sentAnnouncements.map(item => renderAnnouncementCard(item, true)).join('')}</div>`
      : `<div style="text-align:center;padding:48px;color:#94a3b8;"><i class="fa-solid fa-paper-plane" style="font-size:32px;margin-bottom:12px;display:block;color:#cbd5e1;"></i>You haven't published any announcements yet.</div>`;
  } else {
    viewContent = renderCompose();
  }

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'In Your Inbox', value: String(announcements.length), detail: 'Applicable announcements', icon: 'inbox', tone: 'primary' })}
        ${renderMetricCard({ label: 'Sent by You', value: String(sentAnnouncements.length), detail: 'Your published notices', icon: 'paper-plane', tone: 'info' })}
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px;">
          <strong style="font-size:15px;color:#0f172a;">Announcements</strong>
          <button type="button" class="btn btn-primary" style="font-size:13px;" onclick="window.teacherSetAnnView('compose')">
            <i class="fa-solid fa-plus"></i> Compose
          </button>
        </div>
        ${tabsHtml}
        ${viewContent}
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherAnnView = window.__teacherAnnView || 'inbox';
    window.__teacherAnnPendingImage = null;
    window.teacherSetAnnView = function (view) {
      window.__teacherAnnView = view;
      window.__teacherAnnPendingImage = null;
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherHandleAnnImageSelect = async function (e) {
      const file = e?.target?.files?.[0];
      const preview = document.getElementById('teacherAnnImagePreview');
      if (!file) {
        window.__teacherAnnPendingImage = null;
        if (preview) { preview.style.display = 'none'; preview.innerHTML = ''; }
        return;
      }
      try {
        const dataUrl = await prepareAnnouncementImageFile(file);
        window.__teacherAnnPendingImage = dataUrl;
        if (preview) {
          preview.style.display = 'block';
          preview.innerHTML = `<img src="${dataUrl}" alt="Preview" style="max-width:100%;max-height:180px;border-radius:8px;border:1px solid #e2e8f0;display:block;object-fit:contain;" />`;
        }
      } catch (err) {
        window.__teacherAnnPendingImage = null;
        if (e.target) e.target.value = '';
        if (preview) { preview.style.display = 'none'; preview.innerHTML = ''; }
        showToast(err.message || 'Invalid image file.', 'warning');
      }
    };
    window.teacherSubmitAnnouncement = async function (e) {
      e.preventDefault();
      const title = document.getElementById('teacherAnnTitle')?.value?.trim() || '';
      const audience = document.getElementById('teacherAnnAudience')?.value || 'Students';
      const priority = document.getElementById('teacherAnnPriority')?.value || 'General Notice';
      const message = document.getElementById('teacherAnnMessage')?.value?.trim() || '';
      const imageData = window.__teacherAnnPendingImage || null;
      if (!title || !message) return showToast('Title and message are required.', 'error');
      try {
        await createAnnouncement({ title, audience, priority, message, imageData, status: 'Published' }, currentUser);
        window.__teacherAnnPendingImage = null;
        showToast('Announcement published successfully.', 'success');
        window.__teacherAnnView = 'sent';
        if (window.renderWorkspace) window.renderWorkspace();
      } catch {
        showToast('Failed to publish announcement.', 'error');
      }
    };
    if (typeof window.deleteTeacherAnnouncement !== 'function') {
      window.deleteTeacherAnnouncement = async function (id, title = 'this announcement') {
        if (!id) return;
        const confirmed = await openAppConfirm({
          title: 'Delete Announcement',
          message: `Are you sure you want to delete "${title}"? This will remove the notice from all recipients.`,
          confirmLabel: 'Delete',
          danger: true
        });
        if (!confirmed) return;
        const activeActor = window.__teacherActiveUser || window.currentUser || window.__capstoneCurrentUser || currentUser || {};
        try {
          await deleteAnnouncement(id, activeActor);
          if (Array.isArray(window.__teacherSentAnnouncements)) {
            window.__teacherSentAnnouncements = window.__teacherSentAnnouncements.filter(item => String(item.id) !== String(id));
          }
          showToast('Announcement deleted successfully.', 'success');
          if (window.renderWorkspace) window.renderWorkspace();
        } catch (err) {
          showToast(err?.message || 'Failed to delete announcement.', 'error');
        }
      };
    }
  }

  return renderSectionShell('Announcements', sectionData?.intro || '', content);
}

export function renderTeacherNotifications(currentUser, sectionData) {
  const notifications = getTeacherLiveNotifications();
  const readIds = getTeacherReadNotificationIds();
  const prefs = getTeacherNotificationPreferences();

  const unreadCount = notifications.filter(n => n.unread).length;
  const totalCount = notifications.length;

  const toneStyles = {
    info:    { bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8', icon: '#2563eb' },
    warning: { bg: '#fefce8', border: '#fde68a', color: '#92400e', icon: '#f59e0b' },
    danger:  { bg: '#fef2f2', border: '#fecaca', color: '#991b1b', icon: '#ef4444' },
    success: { bg: '#ecfdf5', border: '#bbf7d0', color: '#065f46', icon: '#10b981' },
    default: { bg: '#f8fafc', border: '#e2e8f0', color: '#374151', icon: '#64748b' }
  };

  const iconMap = {
    'clock': 'fa-clock',
    'circle-check': 'fa-circle-check',
    'triangle-exclamation': 'fa-triangle-exclamation',
    'star': 'fa-star',
    'bullhorn': 'fa-bullhorn',
    'document-text-outline': 'fa-file-lines',
    'book': 'fa-book'
  };

  const renderNotifCard = (n) => {
    const style = toneStyles[n.tone] || toneStyles.default;
    const faClass = iconMap[n.icon] || `fa-${n.icon}` || 'fa-bell';
    const isUnread = n.unread !== false;
    return `
      <div style="display:flex;gap:14px;align-items:flex-start;padding:14px 16px;background:${isUnread ? style.bg : '#fff'};border:1px solid ${isUnread ? style.border : '#e2e8f0'};border-radius:10px;position:relative;transition:background 0.2s;">
        <div style="width:36px;height:36px;border-radius:50%;background:${style.bg};border:1.5px solid ${style.border};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
          <i class="fa-solid ${faClass}" style="color:${style.icon};font-size:14px;"></i>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:4px;margin-bottom:4px;">
            <strong style="font-size:13px;color:#0f172a;">${sanitizeHTML(n.title || '')}</strong>
            <span style="font-size:11px;color:#94a3b8;white-space:nowrap;">${sanitizeHTML(n.time || '')}</span>
          </div>
          <p style="margin:0;font-size:13px;color:#475569;line-height:1.5;">${sanitizeHTML(n.description || n.detail || '')}</p>
        </div>
        ${isUnread ? `
          <button type="button" onclick="window.teacherMarkNotifRead('${sanitizeHTML(n.id)}')"
            title="Mark as read"
            style="position:absolute;top:10px;right:10px;background:none;border:none;cursor:pointer;color:#94a3b8;font-size:12px;padding:2px 6px;border-radius:4px;"
            onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='none'">
            ✓
          </button>
        ` : ''}
      </div>
    `;
  };

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Unread', value: String(unreadCount), detail: 'New notifications', icon: 'bell', tone: unreadCount > 0 ? 'warning' : 'success' })}
        ${renderMetricCard({ label: 'Total', value: String(totalCount), detail: 'All notifications', icon: 'inbox', tone: 'primary' })}
      </div>

      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
          <strong style="font-size:15px;color:#0f172a;">Notifications</strong>
          ${unreadCount > 0 ? `
            <button type="button" class="btn btn-outline" style="font-size:12px;" onclick="window.teacherMarkAllNotifsRead()">
              <i class="fa-solid fa-check-double"></i> Mark All Read
            </button>
          ` : ''}
        </div>

        ${notifications.length ? `
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${notifications.map(renderNotifCard).join('')}
          </div>
        ` : `
          <div style="text-align:center;padding:48px;color:#94a3b8;">
            <i class="fa-solid fa-bell-slash" style="font-size:32px;margin-bottom:12px;display:block;color:#cbd5e1;"></i>
            No notifications at this time. You're all caught up!
          </div>
        `}
      </div>

      <!-- Notification Preferences -->
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">
          <i class="fa-solid fa-sliders" style="color:#2563eb;margin-right:8px;"></i>Notification Preferences
        </strong>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${[
            { key: 'documents', label: 'Document submission & review alerts' },
            { key: 'attendance', label: 'Shift attendance & DTR alerts' },
            { key: 'evaluations', label: 'Evaluation & grading reminders' }
          ].map(pref => `
            <label style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:#f8fafc;border-radius:8px;cursor:pointer;">
              <span style="font-size:13px;color:#374151;">${sanitizeHTML(pref.label)}</span>
              <input type="checkbox" ${prefs[pref.key] !== false ? 'checked' : ''}
                onchange="window.teacherSaveNotifPreference('${pref.key}', this.checked)"
                style="width:16px;height:16px;accent-color:#2563eb;cursor:pointer;" />
            </label>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.teacherMarkNotifRead = function (id) {
      setTeacherNotificationReadState([id], true);
      if (window.renderWorkspace) window.renderWorkspace();
    };
    window.teacherMarkAllNotifsRead = function () {
      const ids = notifications.filter(n => n.unread).map(n => n.id);
      if (ids.length) {
        setTeacherNotificationReadState(ids, true);
        showToast('All notifications marked as read.', 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      }
    };
    window.teacherSaveNotifPreference = function (key, val) {
      try {
        const raw = localStorage.getItem('capstone_teacher_preferences');
        const saved = raw ? JSON.parse(raw) : {};
        saved[key] = val;
        localStorage.setItem('capstone_teacher_preferences', JSON.stringify(saved));
        showToast('Preference saved.', 'success');
        if (window.renderWorkspace) window.renderWorkspace();
      } catch (e) {}
    };
  }

  return renderSectionShell('Notifications', sectionData?.intro || '', content);
}
