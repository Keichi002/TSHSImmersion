const ABSOLUTE_OR_SPECIAL_URL_RE = /^(?:https?:|data:|blob:|mailto:|tel:|#)/i;

/**
 * Resolves the configured or auto-detected base URL of the `api/` folder
 * (without a trailing slash).
 */
export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const configured = window.APP_CONFIG && typeof window.APP_CONFIG.API_BASE_URL === 'string'
      ? window.APP_CONFIG.API_BASE_URL.trim().replace(/\/+$/, '')
      : '';
    if (configured) {
      return configured;
    }

    if (window.location) {
      const port = window.location.port || '';
      const host = window.location.hostname || 'localhost';
      const rawPath = window.location.pathname || '/';
      const cleanDir = rawPath.replace(/\/[^/]*\.(?:html?|php)$/i, '').replace(/\/+$/, '');

      let apiPath;
      if (/\/web$/i.test(cleanDir)) {
        apiPath = cleanDir.replace(/\/web$/i, '/api');
      } else if (cleanDir === '' || cleanDir === '/') {
        apiPath = '/api';
      } else {
        apiPath = `${cleanDir}/api`;
      }

      if (port && port !== '80' && port !== '443' && /^(localhost|127\.0\.0\.1)$/i.test(host)) {
        return `http://${host}${apiPath}`;
      }
      return apiPath;
    }
  }

  return 'api';
}

/**
 * Resolves an API endpoint (e.g. `api/users.php`) or backend upload path
 * (e.g. `uploads/gov_ids/id.jpg`) against the separated `api/` folder or
 * configured `API_BASE_URL`.
 */
export function getApiEndpoint(endpointPath) {
  if (!endpointPath) return '';
  const raw = String(endpointPath).trim();
  if (!raw || ABSOLUTE_OR_SPECIAL_URL_RE.test(raw)) {
    return raw;
  }

  let cleanPath = raw.replace(/^(\.\/|\/)+/, '');

  if (typeof window === 'undefined') {
    return cleanPath;
  }

  const base = getApiBaseUrl().replace(/\/+$/, '');
  if (cleanPath === 'api') {
    return base;
  }
  if (cleanPath.startsWith('api/')) {
    cleanPath = cleanPath.slice(4);
  }
  return `${base}/${cleanPath}`;
}

function isApiOrUploadUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('api/') ||
    trimmed.startsWith('/api/') ||
    trimmed.startsWith('uploads/') ||
    trimmed.startsWith('/uploads/')
  );
}

function isTargetingApiBase(url) {
  if (typeof url !== 'string') return false;
  const base = getApiBaseUrl().replace(/\/+$/, '');
  return base !== '' && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`));
}

if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
  if (!window.__capstoneFetchIntercepted) {
    window.__capstoneFetchIntercepted = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      let nextInput = input;
      let nextInit = init;
      let rewrittenApi = false;

      if (typeof input === 'string') {
        if (isApiOrUploadUrl(input)) {
          nextInput = getApiEndpoint(input);
          rewrittenApi = true;
        } else if (isTargetingApiBase(input)) {
          rewrittenApi = true;
        }
      }

      if (rewrittenApi) {
        if (!nextInit || typeof nextInit !== 'object') {
          nextInit = { credentials: 'include' };
        } else if (!nextInit.credentials) {
          nextInit = { ...nextInit, credentials: 'include' };
        }
      }

      return origFetch(nextInput, nextInit).then((res) => {
        if (res && res.status === 403 && rewrittenApi) {
          try {
            res.clone().json().then((errData) => {
              if (
                errData &&
                (errData.code === 'ACCOUNT_DEACTIVATED' || errData.forceLogout === true) &&
                typeof window.__capstoneForceLogoutOnDeactivation === 'function'
              ) {
                window.__capstoneForceLogoutOnDeactivation(errData.error || errData.message);
              }
            }).catch(() => {});
          } catch (e) {}
        }
        return res;
      });
    };
  }
}

export function notifyApiFailure(url, statusOrReason) {
  const detail = {
    url,
    status: statusOrReason,
    timestamp: Date.now()
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:api-error', { detail }));
    console.warn(`[ApiClient] Background API connection note (${statusOrReason}) for ${url}`);
  }
}

export async function apiRequest(url, options = {}) {
  const finalUrl = getApiEndpoint(url);
  const finalOptions = options && typeof options === 'object'
    ? (options.credentials ? options : { ...options, credentials: 'include' })
    : { credentials: 'include' };
  try {
    const res = await fetch(finalUrl, finalOptions);
    const rawText = await res.text();
    let data = null;
    if (rawText && rawText.trim()) {
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        if (!res.ok) {
          console.warn(`[ApiClient] HTTP ${res.status} on ${finalUrl}`);
          notifyApiFailure(finalUrl, res.status);
        } else {
          console.warn(`[ApiClient] Non-JSON received on ${finalUrl}`);
          notifyApiFailure(finalUrl, 'non_json');
        }
        return null;
      }
    }

    if (!res.ok) {
      console.warn(`[ApiClient] HTTP ${res.status} on ${finalUrl}`, data);
      notifyApiFailure(finalUrl, res.status);
      if (data && typeof data === 'object') {
        return data;
      }
      return null;
    }

    return data;
  } catch (err) {
    console.warn(`[ApiClient] Network request failed for ${finalUrl}:`, err.message || err);
    notifyApiFailure(finalUrl, 'network');
    return null;
  }
}
