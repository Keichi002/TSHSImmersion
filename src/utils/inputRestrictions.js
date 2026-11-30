/**
 * Universal Input Restrictions & Validation Helpers
 *
 * Enforces input rules across all forms and dynamic modals:
 * 1. LRN inputs: Numbers only, maximum 12 digits. Letters and symbols cannot be input.
 * 2. Name inputs: Letters, spaces, hyphens, periods, and apostrophes only. Numbers cannot be input.
 * 3. Formal auto-capitalization: Any name-related field (person names, company/partner names,
 *    section names, strand/track names, industry sector, office, address) automatically capitalizes
 *    the first letter and each letter after spaces, hyphens, slashes, parentheses, or periods.
 * 4. Number-related inputs (phone, hours, scores, pins, numeric): Letters cannot be input.
 */

export function toFormalTitleCase(value) {
  if (typeof value !== 'string' || !value) return '';
  let out = '';
  let capitalizeNext = true;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (/[\s\-\/\(\)\.,]/.test(ch)) {
      out += ch;
      capitalizeNext = true;
    } else if (/[A-Za-zÀ-ÿ]/.test(ch)) {
      out += capitalizeNext ? ch.toLocaleUpperCase() : ch.toLocaleLowerCase();
      capitalizeNext = false;
    } else {
      out += ch;
      if (ch === "'" || /[0-9]/.test(ch)) {
        capitalizeNext = false;
      } else {
        capitalizeNext = true;
      }
    }
  }
  return out;
}

export function isLrnInput(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  const type = (el.type || 'text').toLowerCase();
  if (type === 'search' || type === 'checkbox' || type === 'radio' || type === 'file') return false;

  const id = (el.id || '').toLowerCase();
  const name = (el.name || '').toLowerCase();
  const placeholder = (el.placeholder || '').toLowerCase();
  const dataType = (el.dataset?.type || '').toLowerCase();

  if (dataType === 'lrn') return true;
  if (id.includes('search') || id.includes('filter') || placeholder.includes('search') || placeholder.includes('filter')) {
    return false;
  }
  return id === 'taddlrn' || id.includes('lrn') || name === 'lrn' || name.includes('lrn') || /\blrn\b/i.test(placeholder);
}

export function isNameInput(el) {
  if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
  const type = (el.type || 'text').toLowerCase();
  if (type === 'search' || type === 'checkbox' || type === 'radio' || type === 'file' || type === 'email' || type === 'password') {
    return false;
  }

  const id = (el.id || '').toLowerCase();
  const name = (el.name || '').toLowerCase();
  const dataType = (el.dataset?.type || '').toLowerCase();

  if (dataType === 'name' || dataType === 'letters-only') return true;
  if (id.includes('search') || id.includes('filter') || id.includes('username') || id.includes('login') || id.includes('email') || id.includes('address') || id.includes('company')) {
    return false;
  }

  const knownNameIds = [
    'taddfullname', 'taddfirstname', 'taddmiddlename', 'taddlastname',
    'userfullname', 'edituserfullname', 'partnercontactperson',
    'sis_name', 'sis_father_name', 'sis_mother_name', 'sis_guardian_name',
    'sv-first-name', 'sv-middle-name', 'sv-last-name', 'sv-citizenship', 'sis_religion',
    'tprofname', 'transferstudentname'
  ];
  if (knownNameIds.includes(id)) return true;

  const namePattern = /(full_?name|student_?name|learner_?name|father_?name|mother_?name|guardian_?name|contact_?person|first_?name|last_?name|middle_?name)/i;
  return namePattern.test(id) || namePattern.test(name);
}

export function isFormalCapitalizeInput(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  if (el.disabled || el.readOnly) return false;

  const type = (el.type || 'text').toLowerCase();
  const excludedTypes = ['search', 'checkbox', 'radio', 'file', 'email', 'password', 'number', 'date', 'time', 'tel', 'url', 'hidden'];
  if (excludedTypes.includes(type)) return false;

  const dataType = (el.dataset?.type || '').toLowerCase();
  const autocap = (el.getAttribute('autocapitalize') || '').toLowerCase();
  if (dataType === 'raw' || dataType === 'code' || autocap === 'none' || el.dataset?.autocapitalize === 'off') {
    return false;
  }

  if (isLrnInput(el) || isPhoneInput(el) || isNumericInput(el)) return false;

  const id = (el.id || '').toLowerCase();
  const name = (el.name || '').toLowerCase();
  const placeholder = (el.placeholder || '').toLowerCase();

  // Exclude searches, filters, usernames, logins, emails, passwords, PINs, hex color inputs, suffixes, codes, school year, IDs
  const excludePattern = /(search|filter|username|userlogin|login|email|password|pin|suffix|strand_?code|school_?year|lrn|phone|mobile|cellphone|tin|id_?number|studentid|teacherid|user_?id|partner_?id|hex)/i;
  if (excludePattern.test(id) || excludePattern.test(name) || placeholder.includes('search') || placeholder.includes('filter')) {
    return false;
  }
  if (el.hasAttribute('data-theme-hex')) return false;

  if (isNameInput(el)) return true;
  if (['title-case', 'company', 'section', 'strand', 'track', 'address'].includes(dataType)) return true;

  const targetIds = [
    'partnercompanyname', 'partnerindustrysector', 'partneraddress', 'partnercontactperson',
    'acadstrandname', 'acadsectionname',
    'transfercurrentcompany', 'transferrequestedcompany', 'transferstudentname',
    'tprofoffice', 'tproftrack', 'tprofsection',
    'sis_place_of_birth', 'sis_permanent_address',
    'sv-issuing-authority'
  ];
  if (targetIds.includes(id)) return true;

  const formalPattern = /(^|[_-])(company|partner_?name|company_?name|current_?company|requested_?company|establishment|organization|section_?name|section_?assignment|advisory_?section|section|strand_?name|strand|track_?name|track_?head|industry_?sector|department|office|position|address|place_?of_?birth|issuing_?authority|citizenship|religion)|((full|first|middle|last|student|learner|teacher|adviser|supervisor|father|mother|guardian)_?name|contact_?person)/i;
  return formalPattern.test(id) || formalPattern.test(name);
}

export function isPhoneInput(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  const type = (el.type || '').toLowerCase();
  const id = (el.id || '').toLowerCase();
  const name = (el.name || '').toLowerCase();
  const dataType = (el.dataset?.type || '').toLowerCase();

  if (dataType === 'phone') return true;
  if (id.includes('search') || id.includes('filter')) return false;
  if (type === 'tel') return true;

  const phonePattern = /(phone|mobile|cellphone|contact_?number|contact_?num|guardian_?contact)/i;
  return phonePattern.test(id) || phonePattern.test(name);
}

export function isNumericInput(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  const type = (el.type || '').toLowerCase();
  const dataType = (el.dataset?.type || '').toLowerCase();
  const inputMode = (el.inputMode || el.getAttribute('inputmode') || '').toLowerCase();

  if (type === 'number' || inputMode === 'numeric' || dataType === 'numeric') return true;
  if (isLrnInput(el) || isPhoneInput(el)) return true;

  const id = (el.id || '').toLowerCase();
  const name = (el.name || '').toLowerCase();
  if (id.includes('search') || id.includes('filter') || id.includes('username') || id.includes('password') || id.includes('email')) {
    return false;
  }

  return /(hour|hours|score|rating|pin|tin)/i.test(id) || /(hour|hours|score|rating|pin|tin)/i.test(name);
}

function applyValuePreservingSelection(el, nextValue, deltaCharsBeforeCursor = 0) {
  if (el.value === nextValue) return;
  const hasSel = typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number';
  const prevStart = hasSel ? el.selectionStart : nextValue.length;
  const prevEnd = hasSel ? el.selectionEnd : nextValue.length;
  el.value = nextValue;
  if (hasSel) {
    const newStart = Math.max(0, Math.min(nextValue.length, prevStart + deltaCharsBeforeCursor));
    const newEnd = Math.max(0, Math.min(nextValue.length, prevEnd + deltaCharsBeforeCursor));
    try {
      el.setSelectionRange(newStart, newEnd);
    } catch (e) {}
  }
}

/**
 * Clean and format input value according to rules.
 */
export function sanitizeInputByRules(el) {
  if (!el) return;
  const raw = el.value;

  if (isLrnInput(el)) {
    // Digits only, maximum 12 digits
    const cleaned = raw.replace(/\D/g, '').slice(0, 12);
    if (raw !== cleaned) {
      el.value = cleaned;
    }
    return;
  }

  if (isNameInput(el)) {
    // Letters, spaces, hyphens, periods, apostrophes, commas only (no numbers) + formal Title Case
    const selStart = typeof el.selectionStart === 'number' ? el.selectionStart : raw.length;
    const removedBefore = (raw.slice(0, selStart).match(/[0-9]/g) || []).length;
    const stripped = raw.replace(/[0-9]/g, '');
    const formatted = isFormalCapitalizeInput(el) ? toFormalTitleCase(stripped) : stripped;
    applyValuePreservingSelection(el, formatted, -removedBefore);
    return;
  }

  if (isFormalCapitalizeInput(el)) {
    const formatted = toFormalTitleCase(raw);
    applyValuePreservingSelection(el, formatted, 0);
    return;
  }

  if (isPhoneInput(el)) {
    // Digits only (with optional leading +), maximum 11 digits (or 13 for +63)
    let cleaned = raw.replace(/[^\d+]/g, '');
    if (cleaned.startsWith('+')) {
      cleaned = '+' + cleaned.slice(1).replace(/\D/g, '').slice(0, 12);
    } else {
      cleaned = cleaned.replace(/\D/g, '').slice(0, 11);
    }
    if (raw !== cleaned) {
      el.value = cleaned;
    }
    return;
  }

  if (isNumericInput(el)) {
    // Numbers only, letters completely forbidden
    const id = (el.id || '').toLowerCase();
    if (id.includes('pin')) {
      const cleaned = raw.replace(/\D/g, '').slice(0, 6);
      if (raw !== cleaned) el.value = cleaned;
      return;
    }
    // Allow digits and at most one decimal point
    let cleaned = raw.replace(/[A-Za-z]/g, '').replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      cleaned = parts[0] + '.' + parts.slice(1).join('');
    }
    if (raw !== cleaned) {
      el.value = cleaned;
    }
  }
}

/**
 * Initialize global document listeners with event delegation.
 * Automatically guards every current and future dynamically rendered input.
 */
export function initInputRestrictions() {
  if (window.__inputRestrictionsInitialized) return;
  window.__inputRestrictionsInitialized = true;

  // 1. keydown interceptor: blocks forbidden characters on the physical key press
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;

    // Allow modifier key combos (Ctrl+C, Ctrl+V, Ctrl+A, Command+A, etc.)
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // Allow navigation, deletion, enter, tab
    const navKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Enter', 'Home', 'End', 'Escape'];
    if (navKeys.includes(e.key)) return;

    // Single printable character check
    if (e.key && e.key.length === 1) {
      if (isLrnInput(el)) {
        if (!/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          return;
        }
        const selStart = el.selectionStart ?? 0;
        const selEnd = el.selectionEnd ?? 0;
        if (el.value.length >= 12 && selStart === selEnd) {
          e.preventDefault();
          return;
        }
      } else if (isNameInput(el)) {
        if (/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          return;
        }
      } else if (isPhoneInput(el)) {
        if (/^[a-zA-Z]$/.test(e.key)) {
          e.preventDefault();
          return;
        }
        const selStart = el.selectionStart ?? 0;
        const selEnd = el.selectionEnd ?? 0;
        const maxLen = el.value.startsWith('+') ? 13 : 11;
        if (el.value.length >= maxLen && selStart === selEnd && /^[0-9]$/.test(e.key)) {
          e.preventDefault();
          return;
        }
      } else if (isNumericInput(el)) {
        if (/^[a-zA-Z]$/.test(e.key)) {
          e.preventDefault();
          return;
        }
      }
    }
  }, true);

  // 2. beforeinput interceptor (modern browsers, mobile keyboards, IME)
  document.addEventListener('beforeinput', (e) => {
    const el = e.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
    const data = e.data;
    if (!data) return;

    if (isLrnInput(el)) {
      if (/\D/.test(data)) {
        e.preventDefault();
        return;
      }
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const remainingLen = el.value.length - (selEnd - selStart);
      if (remainingLen + data.length > 12) {
        e.preventDefault();
        const allowedSlice = data.replace(/\D/g, '').slice(0, Math.max(0, 12 - remainingLen));
        if (allowedSlice) {
          const startVal = el.value.slice(0, selStart);
          const endVal = el.value.slice(selEnd);
          el.value = (startVal + allowedSlice + endVal).slice(0, 12);
          const newPos = selStart + allowedSlice.length;
          el.setSelectionRange(newPos, newPos);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }
    } else if (isNameInput(el)) {
      if (/[0-9]/.test(data)) {
        e.preventDefault();
        const filtered = data.replace(/[0-9]/g, '');
        if (filtered) {
          const selStart = el.selectionStart ?? 0;
          const selEnd = el.selectionEnd ?? 0;
          const startVal = el.value.slice(0, selStart);
          const endVal = el.value.slice(selEnd);
          el.value = toFormalTitleCase(startVal + filtered + endVal);
          const newPos = selStart + filtered.length;
          el.setSelectionRange(newPos, newPos);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }
    } else if (isPhoneInput(el)) {
      if (/[a-zA-Z]/.test(data)) {
        e.preventDefault();
        return;
      }
    } else if (isNumericInput(el)) {
      if (/[a-zA-Z]/.test(data)) {
        e.preventDefault();
        return;
      }
    }
  }, true);

  // 3. input interceptor (catches typing, paste, autofill, voice typing, drag-and-drop)
  document.addEventListener('input', (e) => {
    sanitizeInputByRules(e.target);
  }, true);

  // 4. paste interceptor
  document.addEventListener('paste', (e) => {
    const el = e.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;

    const pasted = (e.clipboardData || window.clipboardData)?.getData('text');
    if (!pasted) return;

    if (isLrnInput(el)) {
      e.preventDefault();
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const digits = pasted.replace(/\D/g, '');
      const before = el.value.slice(0, selStart);
      const after = el.value.slice(selEnd);
      const combined = (before + digits + after).slice(0, 12);
      el.value = combined;
      const newPos = Math.min(combined.length, selStart + digits.length);
      el.setSelectionRange(newPos, newPos);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (isNameInput(el)) {
      e.preventDefault();
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const stripped = pasted.replace(/[0-9]/g, '');
      const before = el.value.slice(0, selStart);
      const after = el.value.slice(selEnd);
      const combined = toFormalTitleCase(before + stripped + after);
      el.value = combined;
      const newPos = Math.min(combined.length, selStart + stripped.length);
      el.setSelectionRange(newPos, newPos);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (isPhoneInput(el) || isNumericInput(el)) {
      e.preventDefault();
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const stripped = isPhoneInput(el) ? pasted.replace(/[^\d+]/g, '') : pasted.replace(/[A-Za-z]/g, '');
      const before = el.value.slice(0, selStart);
      const after = el.value.slice(selEnd);
      let combined = before + stripped + after;
      if (isPhoneInput(el)) {
        const maxLen = combined.startsWith('+') ? 13 : 11;
        combined = combined.slice(0, maxLen);
      }
      el.value = combined;
      const newPos = Math.min(combined.length, selStart + stripped.length);
      el.setSelectionRange(newPos, newPos);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, true);

  // 5. focusin: enforce attributes & auto-normalize pre-filled name values
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT') return;

    if (isLrnInput(el)) {
      el.setAttribute('maxlength', '12');
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('pattern', '[0-9]{12}');
      el.setAttribute('title', 'LRN must be a 12-digit number (numbers only)');
    } else if (isNameInput(el)) {
      el.setAttribute('title', 'Letters only, auto-capitalized');
      el.setAttribute('autocapitalize', 'words');
    } else if (isFormalCapitalizeInput(el)) {
      el.setAttribute('autocapitalize', 'words');
    } else if (isPhoneInput(el)) {
      if (!el.getAttribute('maxlength')) el.setAttribute('maxlength', '11');
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('title', 'Numbers only (letters not allowed)');
    } else if (isNumericInput(el)) {
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('title', 'Numbers only (letters not allowed)');
    }
  }, true);

  // 6. change/focusout safeguard for browser autofill or programmatic edits
  document.addEventListener('change', (e) => {
    if (isFormalCapitalizeInput(e.target)) {
      sanitizeInputByRules(e.target);
    }
  }, true);
}
