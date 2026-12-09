import { apiRequest, getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { getAllAnnouncements, getAnnouncementById, createAnnouncement, updateAnnouncement, deleteAnnouncement, normalizeAnnouncementAudienceBucket } from '../../../storage/announcementStorage.js?v=20261210_v56';
import { logAction } from '../../../storage/auditStorage.js';
import { escapeHtml, updateAdminSection, refreshAdminWorkspace } from '../adminTables.js?v=20261210_v56';
import { showToast, openInteractiveModal } from '../adminModals.js?v=20261210_v56';
import { BRIDGE_EVENTS, emitBridgeEvent, isAnnouncementDuplicate } from '../../../storage/connectivityBridge.js?v=20261209_v29';

function getUser() { return window.currentUser || null; }


/**
 * =========================================================================
 * 1. COMPOSE / EDIT SYSTEM ANNOUNCEMENT MODAL
 * =========================================================================
 */
export const openAnnouncementForm = (mode = 'create', initialValues = {}) => {
  const title = initialValues.title || '';
  const audience = initialValues.audience || 'Everyone';
  const audienceBucket = normalizeAnnouncementAudienceBucket(audience);
  const priority = initialValues.priority || 'General Notice';
  const status = initialValues.status || 'Published';
  const message = initialValues.message || '';

  const content = `
    <div class="user-modal-wrapper modal-lg">
      <!-- Branded Executive Header -->
      <div class="user-modal-header">
        <div class="user-modal-icon" style="background: rgba(245, 158, 11, 0.12); color: #d97706;">
          <i class="fa-solid fa-bullhorn"></i>
        </div>
        <div class="user-modal-header-text">
          <h4>${mode === 'edit' ? 'Edit System Announcement' : 'Compose System Announcement'}</h4>
          <p>${mode === 'edit' ? 'Revise notice content, priority level, and target audience.' : 'Publish official notices and bulletins to student interns, teacher advisers, teacher monitors, and workplace supervisors.'}</p>
        </div>
        <button type="button" class="user-modal-close-btn" data-admin-cancel-modal aria-label="Close modal">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <form id="adminAnnouncementForm" class="user-modal-form" novalidate>
        <!-- Section 1: Notice Header & Audience -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-heading"></i> Notice Title &amp; Target Audience
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="annTitle">Announcement Title <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <input type="text" id="annTitle" name="title" class="user-input-field" value="${escapeHtml(title)}" placeholder="e.g. DepEd Work Immersion Orientation &amp; Safety Briefing" required />
                <i class="fa-solid fa-pen-nib input-icon"></i>
              </div>
              <span class="user-field-hint">A clear, concise headline for the notification badge</span>
            </div>

            <div class="user-field-group">
              <label for="annAudience">Audience Scope <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="annAudience" name="audience" class="user-input-field" required>
                  <option value="Everyone" ${audienceBucket === 'everyone' ? 'selected' : ''}>Everyone (All Portals)</option>
                  <option value="Students" ${audienceBucket === 'student' ? 'selected' : ''}>Student Interns Only</option>
                  <option value="Teachers" ${audienceBucket === 'teacher' ? 'selected' : ''}>Teacher Advisers Only</option>
                  <option value="Teacher Monitors" ${audienceBucket === 'monitor' ? 'selected' : ''}>Teacher Monitors Only</option>
                  <option value="Supervisors" ${audienceBucket === 'supervisor' ? 'selected' : ''}>Industry Supervisors Only</option>
                </select>
                <i class="fa-solid fa-users input-icon"></i>
              </div>
              <span class="user-field-hint">Who will see this announcement in their inbox</span>
            </div>

            <div class="user-field-group">
              <label for="annPriority">Priority Level <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="annPriority" name="priority" class="user-input-field" required>
                  <option value="General Notice" ${priority === 'General Notice' ? 'selected' : ''}>General Notice (Normal)</option>
                  <option value="Important Reminder" ${priority === 'Important Reminder' ? 'selected' : ''}>Important Reminder (High)</option>
                  <option value="Urgent Alert" ${priority === 'Urgent Alert' ? 'selected' : ''}>Urgent Alert (Emergency)</option>
                </select>
                <i class="fa-solid fa-triangle-exclamation input-icon"></i>
              </div>
              <span class="user-field-hint">Urgency badge color indicator</span>
            </div>
          </div>
        </div>

        <!-- Section 2: Publication Status -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-tower-broadcast"></i> Publication Status &amp; Channel
          </div>
          <div class="user-form-grid">
            <div class="user-field-group">
              <label for="annStatus">Publication Status <span class="required-star">*</span></label>
              <div class="user-input-icon-wrap">
                <select id="annStatus" name="status" class="user-input-field" required>
                  <option value="Published" ${status === 'Published' ? 'selected' : ''}>Published (Broadcast Live Now)</option>
                  <option value="Draft" ${status === 'Draft' ? 'selected' : ''}>Draft (Save Privately)</option>
                </select>
                <i class="fa-solid fa-toggle-on input-icon"></i>
              </div>
            </div>

            <div class="user-field-group">
              <label>Publishing Authority</label>
              <div class="user-input-icon-wrap">
                <input type="text" class="user-input-field" value="DepEd TSHS Administration" readonly style="background: #f8fafc; font-weight: 600;" />
                <i class="fa-solid fa-shield-halved input-icon"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- Section 3: Announcement Message Body -->
        <div class="user-form-section">
          <div class="user-form-section-title">
            <i class="fa-solid fa-paragraph"></i> Official Message Body
          </div>
          <div class="user-form-grid">
            <div class="user-field-group full-width">
              <label for="annMessage">Detailed Notice Body <span class="required-star">*</span></label>
              <textarea id="annMessage" name="message" class="user-input-field" rows="4" placeholder="Write the announcement details, requirements, guidelines, venue, or instructions here..." style="min-height: 105px;" required>${escapeHtml(message)}</textarea>
              <span class="user-field-hint">Supports full multi-line instructions and official guidelines</span>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="user-modal-footer">
          <button class="user-btn-cancel" type="button" data-admin-cancel-modal>Cancel</button>
          <button class="user-btn-submit" type="submit">
            <i class="fa-solid ${mode === 'edit' ? 'fa-floppy-disk' : 'fa-paper-plane'}"></i>
            ${mode === 'edit' ? 'Save Changes' : 'Broadcast Announcement'}
          </button>
        </div>
      </form>
    </div>
  `;

  openInteractiveModal(mode === 'edit' ? 'Edit Announcement' : 'Compose Announcement', content, () => {
    const form = document.getElementById('adminAnnouncementForm');
    document.querySelectorAll('[data-admin-cancel-modal]').forEach(b => b.addEventListener('click', closeModal));

    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());

      if (!values.title?.toString().trim()) {
        showToast('Announcement title is required.', 'warning');
        return;
      }
      if (!values.message?.toString().trim()) {
        showToast('Announcement message body is required.', 'warning');
        return;
      }

      // DepEd Error Prevention Guard: Prevent duplicate announcements
      if (mode !== 'edit' && isAnnouncementDuplicate(values.title, values.message)) {
        showToast('Duplicate announcement detected: An identical announcement was already published.', 'warning');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
      }

      setTimeout(async () => {
        const currentUser = getUser();
        let savedAnn = null;
        try {
          const annData = {
            title: values.title,
            audience: values.audience || 'Everyone',
            priority: values.priority || 'General Notice',
            status: values.status || 'Published',
            message: values.message,
            publishDate: new Date().toISOString().split('T')[0]
          };

          if (mode === 'edit' && initialValues.id) {
            savedAnn = await updateAnnouncement(initialValues.id, annData, currentUser);
          } else {
            savedAnn = await createAnnouncement(annData, currentUser);
          }

          // — Bridge: notify all target roles of announcement —
          emitBridgeEvent(BRIDGE_EVENTS.ANNOUNCEMENT_CREATED, {
            title: values.title,
            audience: values.audience || 'Everyone',
            priority: values.priority || 'General Notice',
            message: values.message
          }, currentUser);
        } catch (e) {
          console.warn('Announcement storage sync:', e);
        }


        const resolvedId = savedAnn?.id ?? initialValues.id ?? null;
        updateAdminSection(currentUser, 'System Announcements', (sectionData) => {
          const rows = Array.isArray(sectionData?.table?.rows) ? sectionData.table.rows : [];
          const nextRow = [
            values.title,
            values.audience || 'Everyone',
            values.priority || 'General Notice',
            values.status || 'Published',
            new Date().toISOString().split('T')[0],
            'Manage'
          ];
          nextRow._id = resolvedId;
          nextRow._announcement = {
            id: resolvedId,
            title: values.title,
            audience: values.audience || 'Everyone',
            priority: values.priority || 'General Notice',
            status: values.status || 'Published',
            message: values.message
          };
          if (mode === 'edit') {
            sectionData.table.rows = rows.map((row) => ((resolvedId && String(row._id) === String(resolvedId)) || String(row[0]) === String(initialValues.title || '') ? nextRow : row));
          } else {
            sectionData.table.rows = [nextRow, ...rows];
          }
        });

        logAction(mode === 'edit' ? 'Edited announcement' : 'Created announcement', currentUser, 'system', null, `Title: ${values.title}`).catch(() => {});
        closeModal();
        showToast(mode === 'edit' ? 'Announcement updated successfully.' : 'Announcement published successfully.', 'success');
        refreshAdminWorkspace();
      }, 600);
    });
  });
};
