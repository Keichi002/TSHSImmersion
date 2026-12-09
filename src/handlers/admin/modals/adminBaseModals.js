import { openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { escapeHtml } from '../adminTables.js?v=20261210_v52';

function showToast(message, type = 'success') {
  let container = document.getElementById('adminToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'adminToastContainer';
    container.className = 'admin-toast';
    document.body.appendChild(container);
  }

  const item = document.createElement('div');
  item.className = `admin-toast-item ${type}`;
  item.textContent = message;
  container.appendChild(item);
  setTimeout(() => item.remove(), 3200);
}

function clearFormErrors(form) {
  form.querySelectorAll('.admin-field-error').forEach((node) => node.remove());
  form.querySelectorAll('.admin-input-error').forEach((node) => node.classList.remove('admin-input-error'));
}

function showFormErrors(form, errors) {
  clearFormErrors(form);
  errors.forEach(({ field, message }) => {
    let input = form.querySelector(`[name="${field}"]`) || form.querySelector(`#${field}`);
    if (!input && (field === 'fullName' || field === 'full_name' || field === 'name')) {
      input = form.querySelector('[name="firstName"]') || form.querySelector('#userFirstName') || form.querySelector('#editUserFirstName') || form.querySelector('#userFullName');
    }
    if (!input && (field === 'username' || field === 'userLoginUsername')) {
      input = form.querySelector('[name="userLoginUsername"]') || form.querySelector('[name="username"]') || form.querySelector('#userUsername') || form.querySelector('#editUserUsername');
    }
    if (!input && (field === 'companyName' || field === 'company_name' || field === 'company' || field === 'partnerCompanyName')) {
      input = form.querySelector('[name="companyName"]') || form.querySelector('#partnerCompanyName') || form.querySelector('#companyName');
    }
    if (input) {
      input.classList.add('admin-input-error');
      const error = document.createElement('div');
      error.className = 'admin-field-error';
      error.textContent = message;
      const wrap = input.closest('.user-input-icon-wrap') || input.closest('.input-icon-wrap') || input.closest('.admin-input-wrap');
      if (wrap && wrap.parentElement) {
        wrap.insertAdjacentElement('afterend', error);
      } else {
        input.parentElement?.appendChild(error);
      }
    }
  });
  const firstErr = form.querySelector('.admin-input-error');
  if (firstErr) {
    try { firstErr.focus(); } catch (e) {}
  }
}

function openInteractiveModal(title, content, onRender) {
  openModal(title, content);
  const trigger = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : (cb) => setTimeout(cb, 0);
  trigger(() => {
    if (typeof onRender === 'function') {
      onRender();
    }
  });
}

function openConfirmModal({ title, message, confirmLabel = 'Confirm', onConfirm }) {
  openInteractiveModal(title, `
    <div class="admin-modal-body">
      <h4>${escapeHtml(title)}</h4>
      <p>${escapeHtml(message)}</p>
      <div class="admin-action-row">
        <button class="admin-btn admin-btn-danger" type="button" data-admin-confirm-btn>${escapeHtml(confirmLabel)}</button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
      </div>
    </div>
  `, () => {
    document.querySelector('[data-admin-confirm-btn]')?.addEventListener('click', () => {
      if (typeof onConfirm === 'function') {
        onConfirm();
      }
      closeModal();
    });
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
  });
}

function openFormModal({ title, subtitle, fields, submitLabel = 'Save', onSubmit, initialValues = {} }) {
  const fieldMarkup = fields.map((field) => {
    const value = initialValues[field.name] ?? field.value ?? '';
    const hintMarkup = field.hint ? `<div class="admin-field-hint">${escapeHtml(field.hint)}</div>` : '';
    if (field.type === 'textarea') {
      return `
        <label>
          <span>${escapeHtml(field.label)}</span>
          <textarea name="${escapeHtml(field.name)}" rows="${field.rows || 4}" ${field.required ? 'required' : ''}>${escapeHtml(value)}</textarea>
          ${hintMarkup}
        </label>
      `;
    }

    if (field.type === 'select') {
      return `
        <label>
          <span>${escapeHtml(field.label)}</span>
          <select name="${escapeHtml(field.name)}" ${field.required ? 'required' : ''}>
            ${(field.options || []).map((option) => `<option value="${escapeHtml(option.value)}" ${String(value) === String(option.value) ? 'selected' : ''}>${escapeHtml(option.label)}</option>`).join('')}
          </select>
          ${hintMarkup}
        </label>
      `;
    }

    return `
      <label>
        <span>${escapeHtml(field.label)}</span>
        <input name="${escapeHtml(field.name)}" type="${field.type || 'text'}" value="${escapeHtml(value)}" ${field.required ? 'required' : ''} ${field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : ''} />
        ${hintMarkup}
      </label>
    `;
  }).join('');

  openInteractiveModal(title, `
    <div class="admin-modal-body">
      <h4>${escapeHtml(title)}</h4>
      ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
      <form id="adminDynamicForm" class="admin-form" novalidate>
        ${fieldMarkup}
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="submit">${escapeHtml(submitLabel)}</button>
          <button class="admin-btn admin-btn-secondary" type="button" data-admin-cancel-modal>Cancel</button>
        </div>
      </form>
    </div>
  `, () => {
    const form = document.getElementById('adminDynamicForm');
    document.querySelector('[data-admin-cancel-modal]')?.addEventListener('click', closeModal);
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      clearFormErrors(form);
      const values = Object.fromEntries(new FormData(form).entries());
      const formIsValid = form.checkValidity();
      if (!formIsValid) {
        const invalidInputs = Array.from(form.querySelectorAll('input, select, textarea'))
          .filter((input) => !input.checkValidity());
        invalidInputs.forEach((input) => {
          input.classList.add('admin-input-error');
          const message = input.getAttribute('data-error-message') || 'This field is required.';
          const error = document.createElement('div');
          error.className = 'admin-field-error';
          error.textContent = message;
          input.parentElement?.appendChild(error);
        });
        return;
      }
      if (typeof onSubmit === 'function') {
        onSubmit(values, form);
      }
    });
  });
}

export {
  showToast,
  clearFormErrors,
  showFormErrors,
  openInteractiveModal,
  openConfirmModal,
  openFormModal
};
