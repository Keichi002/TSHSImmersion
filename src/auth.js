import { ensureSchemaVersion } from './storage/localStore.js?v=20261207_v1';
import { getApiEndpoint } from './storage/apiClient.js?v=20260921_v2';
import { purgeLocalStudentCaches } from './utils/studentBulkCleanup.js?v=20261209_v44';

(function () {
  ensureSchemaVersion();

  function setSessionUser(user) {

    const safeUser = Object.assign({}, user);
    delete safeUser.password;
    sessionStorage.setItem('user', JSON.stringify(safeUser));
  }

  function validUsername(value) {
    return typeof value === 'string' && value.trim().length >= 2;
  }

  function validPassword(value) {
    return typeof value === 'string' && value.trim().length >= 4;
  }

  async function waitForAppStart(timeoutMs, onProgress) {
    if (typeof window.__capstoneStartApp === 'function') {
      return window.__capstoneStartApp;
    }
    var started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (window.__capstoneModuleError) {
        return null;
      }
      await new Promise(function (resolve) { setTimeout(resolve, 60); });
      var elapsed = Date.now() - started;
      if (typeof onProgress === 'function') {
        onProgress(elapsed);
      }
      if (typeof window.__capstoneStartApp === 'function') {
        return window.__capstoneStartApp;
      }
    }
    return null;
  }

  async function handleLogin(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.stopPropagation) e.stopPropagation();

    var loginForm = document.getElementById('loginForm');
    var usernameInput = (loginForm && (loginForm.querySelector('#username') || loginForm.querySelector('input[name="username"]'))) || document.getElementById('username');
    var passwordInput = (loginForm && (loginForm.querySelector('#password') || loginForm.querySelector('#pin') || loginForm.querySelector('input[name="password"]'))) || document.getElementById('password') || document.getElementById('pin');
    var loginMessage = document.getElementById('loginMessage');
    var loginBtn = loginForm ? loginForm.querySelector('button[type="submit"]') : null;
    var originalBtnHTML = loginBtn ? loginBtn.innerHTML : 'Sign In';

    var username = String(usernameInput && usernameInput.value ? usernameInput.value : '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    var password = String(passwordInput && passwordInput.value ? passwordInput.value : '').replace(/[\u200B-\u200D\uFEFF]/g, '');

    if (!validUsername(username)) {
      if (loginMessage) {
        loginMessage.textContent = 'Please enter a valid username.';
        loginMessage.className = 'message text-red-600';
      }
      return;
    }

    if (!validPassword(password.trim())) {
      if (loginMessage) {
        loginMessage.textContent = 'Password must be at least 4 characters.';
        loginMessage.className = 'message text-red-600';
      }
      return;
    }

    if (loginBtn) {
      loginBtn.disabled = true;
      loginBtn.classList.add('loading');
      loginBtn.innerHTML = '<span style="display:inline-flex;align-items:center;gap:8px;width:100%;justify-content:center;"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><span>Logging in...</span></span>';
    }

    var user = null;
    var loginError = null;

    try {
      const loginUrl = typeof getApiEndpoint === 'function' ? getApiEndpoint('api/login.php') : 'api/login.php';
      var res = await fetch(loginUrl, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
      });
      var rawText = await res.text();
      var apiData = null;
      try {
        apiData = rawText ? JSON.parse(rawText) : null;
      } catch (parseErr) {
        console.error('[Auth] Non-JSON response from login endpoint:', res.status, rawText.slice(0, 200));
        throw new Error('HTTP_' + res.status);
      }
      if (apiData && apiData.success && apiData.data) {
        var record = apiData.data;
        var rRole = String(record.role || 'student').toLowerCase().trim();
        var rSubRole = String(record.sub_role || record.subRole || '').toLowerCase().trim();
        var effectiveRole = (['monitor', 'teacher_monitor', 'teacher monitor'].includes(rRole) || rSubRole === 'monitor') ? 'monitor' : rRole;
        user = {
          id: record.id,
          dbId: record.id,
          username: record.username,
          role: effectiveRole,
          subRole: rSubRole || null,
          sub_role: rSubRole || null,
          displayName: record.fullName || record.username,
          fullName: record.fullName,
          studentProfileId: record.studentProfileId || record.student_profile_id || null,
          email: record.email,
          companyAssignment: record.companyAssignment || record.company || null,
          company: record.companyAssignment || record.company || null,
          companyAssignments: (() => {
            if (Array.isArray(record.companyAssignments)) return record.companyAssignments;
            const raw = String(record.companyAssignment || record.company || '').trim();
            if (!raw) return [];
            if (raw.startsWith('[')) {
              try {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed.map(v => String(v || '').trim()).filter(Boolean);
              } catch (e) {}
            }
            return [raw];
          })(),
          sectionAssignment: record.sectionAssignment || record.section || record.advisorySection || null,
          section: record.section || record.sectionAssignment || record.advisorySection || null,
          advisorySection: record.advisorySection || record.sectionAssignment || record.section || null,
          track: record.track || record.strand || null,
          strand: record.strand || record.track || null,
          status: record.status,
          photo: record.photo || null,
          themeConfig: record.themeConfig || null
        };
      } else if (apiData && !apiData.success && apiData.error) {
        loginError = apiData.error;
      }
    } catch (apiErr) {
      console.error('[Auth] Login request error:', apiErr);
      if (apiErr && typeof apiErr.message === 'string' && apiErr.message.startsWith('HTTP_')) {
        loginError = 'Authentication service returned an unexpected server response (' + apiErr.message.replace('HTTP_', 'HTTP ') + '). Please check PHP/database logs.';
      } else {
        loginError = 'Unable to connect to authentication service. Please check your internet or database connection.';
      }
    }

    if (!user) {
      if (loginMessage) {
        loginMessage.textContent = loginError || 'Invalid username or password.';
        loginMessage.className = 'message text-red-600';
      }
      if (loginBtn) {
        loginBtn.disabled = false;
        loginBtn.classList.remove('loading');
        loginBtn.innerHTML = originalBtnHTML;
      }
      return;
    }

    if (loginMessage) {
      loginMessage.textContent = 'Login successful!';
      loginMessage.className = 'message text-green-600';
    }

    try {
      if (user && user.username && user.id != null) {
        var ownerKey = 'capstone_account_owner_id_' + String(user.username).trim().toLowerCase();
        var prevOwnerId = localStorage.getItem(ownerKey);
        var currentOwnerId = String(user.id).trim();
        if (prevOwnerId && prevOwnerId !== currentOwnerId) {
          purgeLocalStudentCaches([{
            id: user.id,
            userId: user.id,
            username: user.username,
            email: user.email || '',
            name: user.fullName || '',
            fullName: user.fullName || ''
          }], null, '', { keepInUsersList: true });
        }
        localStorage.setItem(ownerKey, currentOwnerId);
      }
    } catch (e) {}

    setSessionUser(user);

    try {
      window.dispatchEvent(new CustomEvent('capstone:login', { detail: user }));
    } catch (e) {}

    var appPageEl = document.getElementById('appPage');
    if (appPageEl && !appPageEl.classList.contains('hidden')) {
      return;
    }

    var startApp = await waitForAppStart(16000, function (elapsedMs) {
      if (elapsedMs > 1800 && loginMessage) {
        loginMessage.textContent = 'Loading system workspace...';
        loginMessage.className = 'message text-blue-600';
      }
    });

    appPageEl = document.getElementById('appPage');
    if (appPageEl && !appPageEl.classList.contains('hidden')) {
      return;
    }

    if (startApp) {
      try {
        await startApp(user);
        return;
      } catch (startErr) {
        console.error('[Capstone] Startup error:', startErr);
        if (loginMessage) {
          loginMessage.textContent = 'Workspace error: ' + (startErr.message || startErr);
          loginMessage.className = 'message text-red-600';
        }
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.classList.remove('loading');
          loginBtn.innerHTML = originalBtnHTML;
        }
        return;
      }
    }

    if (loginMessage) {
      var modErr = window.__capstoneModuleError;
      if (modErr) {
        loginMessage.textContent = 'System script error: ' + (modErr.message || modErr) + '. Please press Ctrl+F5 to reload fresh files.';
      } else {
        loginMessage.textContent = 'Application startup timed out. Please press Ctrl+F5 to reload fresh scripts.';
      }
      loginMessage.className = 'message text-red-600';
    }
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.classList.remove('loading');
      loginBtn.innerHTML = originalBtnHTML;
    }
  }

  function bindForm() {
    var form = document.getElementById('loginForm');
    if (form && form.getAttribute('data-auth-bound') !== '1') {
      form.setAttribute('data-auth-bound', '1');
      form.addEventListener('submit', handleLogin);
    }

    var togglePassBtn = document.getElementById('toggleLoginPassword');
    var passwordInput = document.getElementById('password') || document.getElementById('pin');
    if (togglePassBtn && passwordInput && togglePassBtn.getAttribute('data-bound') !== '1') {
      togglePassBtn.setAttribute('data-bound', '1');
      togglePassBtn.addEventListener('click', function () {
        var isHidden = passwordInput.type === 'password';
        passwordInput.type = isHidden ? 'text' : 'password';
        togglePassBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
        togglePassBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
        togglePassBtn.setAttribute('title', isHidden ? 'Hide password' : 'Show password');
        togglePassBtn.innerHTML = isHidden
          ? '<i class="fa-solid fa-eye-slash" aria-hidden="true"></i>'
          : '<i class="fa-solid fa-eye" aria-hidden="true"></i>';
      });
    }
  }

  window.__capstoneLogin = handleLogin;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindForm);
  } else {
    bindForm();
  }
})();
