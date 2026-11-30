/**
 * Runtime Deployment Configuration for TSHS Work Immersion Portal (Web Frontend)
 *
 * Leave API_BASE_URL as '' (empty string) when `web/` and `api/` are hosted
 * together as sibling folders (e.g. XAMPP: .../web/ and .../api/).
 *
 * For separate deployment, set API_BASE_URL to the full URL of your `api/` folder
 * (with NO trailing slash), for example:
 *   API_BASE_URL: 'https://api.yourdomain.edu.ph'
 *   API_BASE_URL: 'https://yourdomain.edu.ph/api'
 */
window.APP_CONFIG = window.APP_CONFIG || {
  API_BASE_URL: ''
};
