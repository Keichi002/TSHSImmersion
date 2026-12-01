import { statusIcon } from './icons.js';

export function sanitizeHTML(str) {
  if (typeof str !== 'string') return '';
  const s = str
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&bull;/gi, '•');
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '/': '&#x2F;' };
  return s.replace(/[&<>"'/]/g, char => map[char]);
}

export function validateInput(value, type) {
  if (!value) return false;
  switch (type) {
    case 'username': return /^[a-zA-Z0-9_]{3,20}$/.test(value);
    case 'pin': return String(value).trim().length >= 4;
    default: return true;
  }
}

export function checkRateLimit() {
  const now = Date.now();
  return { allowed: true };
}

export function recordAttempt(success) {

}

export const sessionStore = {
  set: (key, value) => sessionStorage.setItem(key, value),
  get: (key) => sessionStorage.getItem(key),
  clear: () => sessionStorage.clear()
}

export function setSession(key, value) {
  sessionStore.set(key, JSON.stringify(value));
}

export function getSession(key) {
  const val = sessionStore.get(key);
  return val ? JSON.parse(val) : null;
}

export function clearSession() {
  sessionStore.clear();
}

export function getModalElements() {
  if (typeof document === 'undefined') return { modal: null, title: null, body: null, closeBtn: null };
  return {
    modal: document.getElementById('modal'),
    title: document.getElementById('modalTitle'),
    body: document.getElementById('modalBody'),
    closeBtn: document.getElementById('modalClose')
  };
}

export function openModal(title, content, onRender) {
  if (typeof document === 'undefined') return;
  const { modal, title: titleEl, body: bodyEl } = getModalElements();
  if (modal) {
    const contentEl = modal.querySelector('.modal-content');
    if (contentEl) {
      contentEl.style.maxWidth = '';
      contentEl.style.width = '';
    }
  }
  if (titleEl) titleEl.textContent = title || '';
  if (bodyEl) {
    bodyEl.innerHTML = content || '';
    
    bodyEl.querySelectorAll('button, [data-admin-cancel-modal], [data-modal-close]').forEach(btn => {
      const txt = (btn.textContent || '').trim().toLowerCase();
      const onclickAttr = (btn.getAttribute('onclick') || '').trim();
      const isCancelOrClose =
        btn.hasAttribute('data-admin-cancel-modal') ||
        btn.hasAttribute('data-modal-close') ||
        (onclickAttr === 'closeModal()' || onclickAttr === 'closeModal();') ||
        txt === 'cancel' ||
        txt === 'close';

      if (isCancelOrClose && btn.getAttribute('type') !== 'submit') {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          closeModal();
        });
      }
    });
  }
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }
  if (typeof onRender === 'function') {
    try {
      onRender(bodyEl);
    } catch (err) {
      console.error('Error executing openModal onRender callback:', err);
    }
  }
}

export function closeModal() {
  if (typeof document === 'undefined') return;
  const { modal, body: bodyEl } = getModalElements();
  if (modal) {
    const contentEl = modal.querySelector('.modal-content');
    if (contentEl) {
      contentEl.style.maxWidth = '';
      contentEl.style.width = '';
      contentEl.classList.remove('modal-wide');
    }
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  if (bodyEl) {
    bodyEl.innerHTML = '';
  }
}

export function showToast(message, type = 'info') {
  if (typeof document === 'undefined') return;
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <div class="toast-icon">${statusIcon(type)}</div>
    <div class="toast-text">${message}</div>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList?.add?.('show');
  }, 20);

  setTimeout(() => {
    toast.classList?.remove?.('show');
    setTimeout(() => {
      if (typeof toast.remove === 'function') toast.remove();
      else if (toast.parentNode?.removeChild) toast.parentNode.removeChild(toast);
    }, 220);
  }, 3200);
}

export function confirmAction({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm }) {
  if (typeof document === 'undefined') return;
  openModal(title, `
    <div class="confirm-dialog">
      <p>${message}</p>
      <div class="confirm-actions" style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" id="confirmCancelBtn" onclick="closeModal()">${cancelLabel}</button>
        <button type="button" class="btn btn-primary" id="confirmActionBtn">${confirmLabel}</button>
      </div>
    </div>
  `);

  document.getElementById('confirmCancelBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    closeModal();
  });

  document.getElementById('confirmActionBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    closeModal();
    if (typeof onConfirm === 'function') onConfirm();
  });
}

if (typeof window !== 'undefined') {
  window.openModal = openModal;
  window.closeModal = closeModal;
  window.showToast = showToast;
  window.confirmAction = confirmAction;
  window.sanitizeHTML = sanitizeHTML;

  
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target) return;

    
    if (target.id === 'modalClose' || target.closest('#modalClose') || target.classList?.contains('modal-close')) {
      e.preventDefault();
      closeModal();
      return;
    }

    
    const modalEl = document.getElementById('modal');
    if (modalEl && target === modalEl) {
      e.preventDefault();
      closeModal();
      return;
    }

    
    const btn = target.closest('button, [data-admin-cancel-modal], [data-modal-close]');
    if (btn && modalEl && !modalEl.classList.contains('hidden')) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      const onclickAttr = btn.getAttribute('onclick') || '';
      const isCancelOrClose =
        btn.hasAttribute('data-admin-cancel-modal') ||
        btn.hasAttribute('data-modal-close') ||
        onclickAttr.includes('closeModal') ||
        txt === 'cancel' ||
        txt === 'close';

      if (isCancelOrClose && btn.getAttribute('type') !== 'submit') {
        e.preventDefault();
        closeModal();
      }
    }
  });

  
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Esc') {
      const modalEl = document.getElementById('modal');
      if (modalEl && !modalEl.classList.contains('hidden')) {
        closeModal();
      }
    }
  });
}
