/**
 * Runtime Deployment Configuration for TSHS Work Immersion Portal (Web Frontend)
 *
 * - On localhost / 127.0.0.1 (local XAMPP), auto-detects the sibling `../api` folder.
 * - In production (https://tshsimmersion.site), points to https://link.tshsimmersion.site.
 */
(function () {
  var isLocal = typeof window !== 'undefined' && window.location &&
    /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');

  window.APP_CONFIG = window.APP_CONFIG || {
    API_BASE_URL: isLocal ? '' : 'https://link.tshsimmersion.site'
  };
})();
