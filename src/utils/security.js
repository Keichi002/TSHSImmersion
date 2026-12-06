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

export function generateComplexPassword(length = 12) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%*?';
  const all = upper + lower + digits + symbols;
  const targetLen = Math.max(8, Number(length) || 12);

  const randInt = (max) => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / max) * max;
      let val;
      do {
        crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % max;
    }
    return Math.floor(Math.random() * max);
  };

  const pick = (pool) => pool[randInt(pool.length)];
  const chars = [
    pick(upper), pick(upper),
    pick(lower), pick(lower),
    pick(digits), pick(digits),
    pick(symbols), pick(symbols),
  ];

  while (chars.length < targetLen) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function validateComplexPassword(password) {
  const value = String(password || '');
  if (value.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/[0-9]/.test(value) || !/[^a-zA-Z0-9\s]/.test(value)) {
    return 'Password must include uppercase, lowercase, a number, and a special character.';
  }
  return null;
}

export function validateInput(value, type) {
  if (!value) return false;
  switch (type) {
    case 'username': return /^[a-zA-Z0-9_]{3,20}$/.test(value);
    case 'password': return String(value).trim().length >= 4;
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

export function openAppConfirm({
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false
} = {}) {
  if (typeof document === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    const existing = document.getElementById('appStackedConfirmOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'appStackedConfirmOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.52);display:flex;align-items:center;justify-content:center;padding:16px;';

    const accentBg = danger ? 'rgba(220,38,38,0.12)' : 'rgba(24,47,76,0.1)';
    const accentColor = danger ? '#dc2626' : '#182f4c';
    const confirmBg = danger ? '#dc2626' : '#182f4c';

    overlay.innerHTML = `
      <div style="width:100%;max-width:440px;background:var(--c-surface,#ffffff);color:var(--c-text,#0f172a);border:1px solid var(--c-border-strong,#e2e8f0);border-radius:14px;box-shadow:0 22px 45px rgba(15,23,42,0.24);overflow:hidden;font-family:inherit;">
        <div style="display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--c-border,#e2e8f0);">
          <div style="width:38px;height:38px;border-radius:10px;background:${accentBg};color:${accentColor};display:grid;place-items:center;font-size:17px;flex-shrink:0;">
            <i class="fa-solid ${danger ? 'fa-triangle-exclamation' : 'fa-circle-question'}"></i>
          </div>
          <h4 style="margin:0;flex:1;font-size:16.5px;font-weight:700;color:var(--c-text,#0f172a);">${sanitizeHTML(String(title))}</h4>
          <button type="button" data-app-dialog-cancel aria-label="Close" style="background:none;border:none;color:#94a3b8;font-size:17px;cursor:pointer;padding:4px 6px;">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <div style="padding:18px 20px;">
          <p style="margin:0;font-size:14.5px;line-height:1.55;color:var(--c-text-muted,#334155);">${sanitizeHTML(String(message))}</p>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;background:var(--c-surface-muted,#f8fafc);border-top:1px solid var(--c-border,#e2e8f0);">
          <button type="button" data-app-dialog-cancel style="height:38px;padding:0 16px;border-radius:9px;border:1px solid var(--c-border-strong,#cbd5e1);background:var(--c-surface,#ffffff);color:var(--c-text,#334155);font-size:14px;font-weight:600;cursor:pointer;">${sanitizeHTML(String(cancelLabel))}</button>
          <button type="button" data-app-dialog-confirm style="height:38px;padding:0 18px;border-radius:9px;border:none;background:${confirmBg};color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;">${sanitizeHTML(String(confirmLabel))}</button>
        </div>
      </div>
    `;

    const cleanup = (result) => {
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      resolve(result);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        e.stopPropagation();
        cleanup(false);
      }
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-app-dialog-cancel]')) {
        e.preventDefault();
        e.stopPropagation();
        cleanup(false);
      } else if (e.target.closest('[data-app-dialog-confirm]')) {
        e.preventDefault();
        e.stopPropagation();
        cleanup(true);
      }
    });
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-app-dialog-confirm]')?.focus();
  });
}

export function openAppPrompt({
  title = 'Enter Details',
  message = '',
  defaultValue = '',
  placeholder = '',
  confirmLabel = 'Submit',
  cancelLabel = 'Cancel',
  inputType = 'text',
  required = false,
  validator = null
} = {}) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const existing = document.getElementById('appStackedPromptOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'appStackedPromptOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.52);display:flex;align-items:center;justify-content:center;padding:16px;';

    overlay.innerHTML = `
      <form data-app-prompt-form style="width:100%;max-width:460px;background:var(--c-surface,#ffffff);color:var(--c-text,#0f172a);border:1px solid var(--c-border-strong,#e2e8f0);border-radius:14px;box-shadow:0 22px 45px rgba(15,23,42,0.24);overflow:hidden;font-family:inherit;">
        <div style="display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--c-border,#e2e8f0);">
          <div style="width:38px;height:38px;border-radius:10px;background:rgba(24,47,76,0.1);color:#182f4c;display:grid;place-items:center;font-size:17px;flex-shrink:0;">
            <i class="fa-solid fa-pen-to-square"></i>
          </div>
          <h4 style="margin:0;flex:1;font-size:16.5px;font-weight:700;color:var(--c-text,#0f172a);">${sanitizeHTML(String(title))}</h4>
          <button type="button" data-app-dialog-cancel aria-label="Close" style="background:none;border:none;color:#94a3b8;font-size:17px;cursor:pointer;padding:4px 6px;">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <div style="padding:18px 20px;">
          ${message ? `<p style="margin:0 0 12px 0;font-size:14.5px;line-height:1.5;color:var(--c-text-muted,#334155);">${sanitizeHTML(String(message))}</p>` : ''}
          <input type="${sanitizeHTML(String(inputType))}" data-app-prompt-input value="${sanitizeHTML(String(defaultValue))}" placeholder="${sanitizeHTML(String(placeholder))}" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;border:1px solid var(--c-border-strong,#cbd5e1);background:var(--c-surface,#ffffff);color:var(--c-text,#0f172a);font-size:14.5px;" />
          <div data-app-prompt-error style="display:none;margin-top:8px;font-size:13px;color:#dc2626;font-weight:600;"></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;background:var(--c-surface-muted,#f8fafc);border-top:1px solid var(--c-border,#e2e8f0);">
          <button type="button" data-app-dialog-cancel style="height:38px;padding:0 16px;border-radius:9px;border:1px solid var(--c-border-strong,#cbd5e1);background:var(--c-surface,#ffffff);color:var(--c-text,#334155);font-size:14px;font-weight:600;cursor:pointer;">${sanitizeHTML(String(cancelLabel))}</button>
          <button type="submit" style="height:38px;padding:0 18px;border-radius:9px;border:none;background:#182f4c;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;">${sanitizeHTML(String(confirmLabel))}</button>
        </div>
      </form>
    `;

    const formEl = overlay.querySelector('[data-app-prompt-form]');
    const inputEl = overlay.querySelector('[data-app-prompt-input]');
    const errEl = overlay.querySelector('[data-app-prompt-error]');

    const cleanup = (result) => {
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      resolve(result);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        e.stopPropagation();
        cleanup(null);
      }
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-app-dialog-cancel]')) {
        e.preventDefault();
        e.stopPropagation();
        cleanup(null);
      }
    });
    formEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const val = inputEl ? inputEl.value : '';
      if (required && !val.trim()) {
        if (errEl) {
          errEl.textContent = 'This field is required.';
          errEl.style.display = 'block';
        }
        return;
      }
      if (typeof validator === 'function') {
        const msg = validator(val);
        if (msg) {
          if (errEl) {
            errEl.textContent = msg;
            errEl.style.display = 'block';
          }
          return;
        }
      }
      cleanup(val);
    });

    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(overlay);
    if (inputEl) {
      inputEl.focus();
      inputEl.select();
    }
  });
}

export function confirmAction({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm }) {
  if (typeof document === 'undefined') return;
  openAppConfirm({ title, message, confirmLabel, cancelLabel }).then((confirmed) => {
    if (confirmed && typeof onConfirm === 'function') onConfirm();
  });
}

if (typeof window !== 'undefined') {
  window.openModal = openModal;
  window.closeModal = closeModal;
  window.showToast = showToast;
  window.openAppConfirm = openAppConfirm;
  window.openAppPrompt = openAppPrompt;
  window.confirmAction = confirmAction;
  window.sanitizeHTML = sanitizeHTML;
  window.generateComplexPassword = generateComplexPassword;
  window.validateComplexPassword = validateComplexPassword;

  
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
