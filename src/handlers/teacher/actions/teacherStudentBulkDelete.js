import { openModal, closeModal, sanitizeHTML, showToast } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260921_v2';
import { syncTeacherDataFromDatabase } from '../teacherData.js?v=20261209_v44';
import { purgeLocalStudentCaches } from '../../../utils/studentBulkCleanup.js?v=20261209_v44';

export function collectCheckedStudents(selector) {
  if (typeof document === 'undefined') return [];
  const checked = Array.from(document.querySelectorAll(selector));
  return checked.map(cb => ({
    id: cb.getAttribute('data-profile-id') || '',
    userId: cb.getAttribute('data-user-id') || '',
    username: cb.getAttribute('data-username') || '',
    name: cb.getAttribute('data-student-name') || '',
    lrn: cb.getAttribute('data-lrn') || ''
  })).filter(x => x.name || x.username || x.lrn);
}

export function toggleStudentCheckboxGroup(tbodySelector, checkboxSelector, masterCb, updateFn) {
  if (typeof document === 'undefined') return;
  const isChecked = !!(masterCb && masterCb.checked);
  const tbody = document.querySelector(tbodySelector);
  const scope = tbody || document;
  scope.querySelectorAll(checkboxSelector).forEach(cb => {
    const row = cb.closest('tr');
    if (!row || row.style.display !== 'none') {
      cb.checked = isChecked;
    }
  });
  if (typeof updateFn === 'function') updateFn();
}

export function updateStudentSelectionUI({
  tbodySelector,
  checkboxSelector,
  masterCheckboxId,
  deleteButtonId,
  counterTextId,
  buttonCountId,
  clearButtonId,
  bulkBarId,
  counterFormatter,
}) {
  if (typeof document === 'undefined') return;
  const tbody = tbodySelector ? document.querySelector(tbodySelector) : null;
  const scope = tbody || document;
  const checkboxes = Array.from(scope.querySelectorAll(checkboxSelector));
  const visibleCheckboxes = checkboxes.filter(cb => {
    const row = cb.closest('tr');
    return !row || row.style.display !== 'none';
  });
  const selected = checkboxes.filter(cb => cb.checked);
  const visibleSelected = visibleCheckboxes.filter(cb => cb.checked);

  const masterCb = document.getElementById(masterCheckboxId);
  if (masterCb) {
    masterCb.checked = visibleCheckboxes.length > 0 && visibleSelected.length === visibleCheckboxes.length;
    masterCb.indeterminate = visibleSelected.length > 0 && visibleSelected.length < visibleCheckboxes.length;
  }

  const countEl = counterTextId ? document.getElementById(counterTextId) : null;
  if (countEl) {
    countEl.textContent = typeof counterFormatter === 'function'
      ? counterFormatter(selected.length)
      : String(selected.length);
  }

  const btnCountEl = buttonCountId ? document.getElementById(buttonCountId) : null;
  if (btnCountEl) btnCountEl.textContent = String(selected.length);

  const clearBtn = clearButtonId ? document.getElementById(clearButtonId) : null;
  if (clearBtn) clearBtn.style.display = selected.length > 0 ? 'inline-block' : 'none';

  const bulkBar = bulkBarId ? document.getElementById(bulkBarId) : null;
  if (bulkBar) bulkBar.style.display = selected.length > 0 ? 'flex' : 'none';

  const btn = deleteButtonId ? document.getElementById(deleteButtonId) : null;
  if (btn) {
    btn.disabled = selected.length === 0;
    btn.style.opacity = selected.length > 0 ? '1' : '0.5';
    btn.style.cursor = selected.length > 0 ? 'pointer' : 'not-allowed';
  }
}

export function openTeacherBulkDeleteStudentsModal(preselectedList) {
  let list = preselectedList;
  if (!list || !Array.isArray(list) || list.length === 0) {
    list = collectCheckedStudents('#teacherMasterRosterTableBody .teacher-master-student-cb:checked, #teacherStudentTableBody .teacher-student-cb:checked');
  }

  if (!list || list.length === 0) {
    showToast('Please select at least one student account to delete.', 'warning');
    return;
  }

  const currentTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || { id: 2, username: 'teacher1', displayName: 'Mrs. Maria dela Cruz', role: 'teacher' };
  const teacherUser = currentTeacher.username || 'teacher1';
  const teacherId = currentTeacher.id || 2;
  const teacherRole = (currentTeacher.role || 'teacher').toString().toLowerCase();

  if (window.__teacherDeleteCountdownTimer) {
    clearInterval(window.__teacherDeleteCountdownTimer);
    window.__teacherDeleteCountdownTimer = null;
  }

  const totalCount = list.length;

  openModal(`Delete ${totalCount} Student Account${totalCount > 1 ? 's' : ''}`, `
    <div style="padding: 4px 2px;">
      <div style="background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #ef4444; border-radius:8px; padding:12px 16px; margin-bottom:14px;">
        <div style="display:flex; gap:12px; align-items:flex-start;">
          <i class="fa-solid fa-triangle-exclamation" style="color:#dc2626; font-size:20px; margin-top:2px; flex-shrink:0;"></i>
          <div>
            <strong style="color:#991b1b; font-size:14px; display:block;">Bulk Account Deletion Warning</strong>
            <p style="color:#b91c1c; font-size:12.5px; margin:4px 0 0 0; line-height:1.45;">
              You have selected <strong>${totalCount}</strong> student account${totalCount > 1 ? 's' : ''}. Deleting will remove these learners from your advisory roster and permanently erase their portal user credentials, journals, attendance, and compliance files.
            </p>
          </div>
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <p style="font-size:12.5px; font-weight:700; color:#334155; margin:0 0 6px 0;">Selected Students to Delete (${totalCount}):</p>
        <div style="max-height:180px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc; padding:6px 10px;">
          ${list.map((item, idx) => {
            const data = studentProfiles[item.name] || {};
            const prof = data.profile || {};
            const lrn = item.lrn || prof.lrn || 'N/A';
            const company = prof.company || 'Not assigned';
            return `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 4px; ${idx < list.length - 1 ? 'border-bottom:1px solid #f1f5f9;' : ''}">
                <div style="display:flex; align-items:center; gap:8px;">
                  <i class="fa-solid fa-user-xmark" style="color:#ef4444; font-size:12px;"></i>
                  <span style="font-size:13px; font-weight:600; color:#1e293b;">${sanitizeHTML(item.name || item.username)}</span>
                  <span style="font-size:11.5px; color:#64748b; font-family:monospace;">(LRN: ${sanitizeHTML(lrn)})</span>
                </div>
                <span style="font-size:11.5px; color:#475569; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${sanitizeHTML(company)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div id="teacherBulkDeleteTimerNotice" style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; margin-bottom:16px; display:flex; align-items:center; gap:10px; font-size:12.5px; color:#92400e; transition:all 0.3s ease;">
        <i class="fa-solid fa-stopwatch" style="color:#d97706; font-size:16px; flex-shrink:0;"></i>
        <span>Safety cooldown active: Please review for <strong id="teacherBulkDeleteSeconds">3</strong> second(s) before deleting.</span>
      </div>

      <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; border-top:1px solid #f1f5f9; padding-top:14px;">
        <button type="button" class="btn btn-secondary" id="btnCancelTeacherBulkDelete" onclick="closeModal()">Cancel</button>
        <button type="button" class="btn btn-danger" id="btnConfirmTeacherBulkDelete" disabled style="background:#ef4444; color:#ffffff; font-weight:700; opacity:0.6; cursor:not-allowed; display:inline-flex; align-items:center; gap:8px; padding:9px 18px; border:none; border-radius:6px; transition:all 0.2s ease;">
          <i class="fa-solid fa-clock"></i> <span id="teacherBulkDeleteBtnText">Delete (${totalCount}) Accounts (3s)</span>
        </button>
      </div>
    </div>
  `);

  const setupHandlers = () => {
    let countdown = 3;
    const btnConfirm = document.getElementById('btnConfirmTeacherBulkDelete');
    const textSpan = document.getElementById('teacherBulkDeleteBtnText');
    const secondsNotice = document.getElementById('teacherBulkDeleteSeconds');
    const timerNotice = document.getElementById('teacherBulkDeleteTimerNotice');
    const cancelBtn = document.getElementById('btnCancelTeacherBulkDelete');

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }
        closeModal();
      });
    }

    window.__teacherDeleteCountdownTimer = setInterval(() => {
      if (!document.getElementById('btnConfirmTeacherBulkDelete')) {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;
        return;
      }

      countdown -= 1;
      if (countdown > 0) {
        if (textSpan) textSpan.textContent = `Delete (${totalCount}) Accounts (${countdown}s)`;
        if (secondsNotice) secondsNotice.textContent = String(countdown);
      } else {
        clearInterval(window.__teacherDeleteCountdownTimer);
        window.__teacherDeleteCountdownTimer = null;

        if (btnConfirm) {
          btnConfirm.disabled = false;
          btnConfirm.style.background = '#dc2626';
          btnConfirm.style.opacity = '1';
          btnConfirm.style.cursor = 'pointer';
          btnConfirm.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.45)';
          btnConfirm.innerHTML = `<i class="fa-solid fa-trash-can"></i> Permanently Delete (${totalCount}) Accounts`;
        }

        if (timerNotice) {
          timerNotice.style.background = '#fef2f2';
          timerNotice.style.borderColor = '#fecaca';
          timerNotice.style.color = '#991b1b';
          timerNotice.innerHTML = '<i class="fa-solid fa-circle-exclamation" style="color:#dc2626; font-size:15px; flex-shrink:0;"></i> <span>Confirmation unlocked. Click button below to delete these accounts.</span>';
        }
      }
    }, 1000);

    if (btnConfirm) {
      btnConfirm.addEventListener('click', async () => {
        if (btnConfirm.disabled) return;
        if (window.__teacherDeleteCountdownTimer) {
          clearInterval(window.__teacherDeleteCountdownTimer);
          window.__teacherDeleteCountdownTimer = null;
        }

        btnConfirm.disabled = true;
        btnConfirm.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Deleting ${totalCount} Account(s)...`;

        try {
          try {
            const delRes = await fetch(getApiEndpoint(`api/students.php?teacher_username=${encodeURIComponent(teacherUser)}&teacher_id=${encodeURIComponent(teacherId)}&actorUsername=${encodeURIComponent(teacherUser)}&actorRole=${encodeURIComponent(teacherRole)}&actorId=${encodeURIComponent(teacherId)}`), {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                teacher_username: teacherUser,
                teacher_id: teacherId,
                actorUsername: teacherUser,
                actorRole: teacherRole,
                actorId: teacherId,
                students: list
              })
            });
            const delJson = await delRes.json().catch(() => ({}));
            if (!delRes.ok || (delJson && delJson.success === false)) {
              throw new Error(delJson?.error || `Failed to delete student accounts (HTTP ${delRes.status}).`);
            }
          } catch (apiErr) {
            if (isOnline()) {
              throw apiErr;
            }
          }

          purgeLocalStudentCaches(list, studentProfiles, teacherUser);

          closeModal();
          showToast(`Successfully deleted ${totalCount} student account(s).`, 'success');

          try {
            await syncTeacherDataFromDatabase(currentTeacher, true);
          } catch (e) {}
          window.dispatchEvent(new CustomEvent('teacher-data-updated'));
          if (typeof window.renderWorkspace === 'function') {
            window.renderWorkspace();
          }
        } catch (err) {
          closeModal();
          showToast('Failed to delete student accounts: ' + (err.message || err), 'danger');
        }
      });
    }
  };

  setTimeout(setupHandlers, 100);
}
