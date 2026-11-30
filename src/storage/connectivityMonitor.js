

import { getApiEndpoint } from './apiClient.js';

const PING_INTERVAL_MS = 15000; 
const PING_TIMEOUT_MS = 5000;

let _isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
let _pingTimer = null;
let _bar = null;
let _hideTimer = null;
let _initialized = false;

export function isOnline() { return _isOnline; }

function createBar() {
  if (typeof document === 'undefined') return null;
  const existing = document.getElementById('connectivity-bar');
  if (existing) {
    _bar = existing;
    return existing;
  }
  const bar = document.createElement('div');
  bar.id = 'connectivity-bar';
  bar.style.cssText = [
    'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:99999',
    'padding:0 16px', 'height:0', 'overflow:hidden',
    'display:flex', 'align-items:center', 'justify-content:center',
    'font-size:13px', 'font-weight:600', 'letter-spacing:0.01em',
    'transition:height 0.3s ease, opacity 0.3s ease', 'opacity:0',
    'box-shadow:0 2px 8px rgba(0,0,0,0.15)'
  ].join(';');
  if (!document.body) {
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => createBar());
    }
    return null;
  }
  document.body.insertAdjacentElement('afterbegin', bar);
  _bar = bar;
  return bar;
}

const STATES = {
  offline: {
    bg: '#f59e0b', color: '#78350f',
    icon: '⚡',
    text: 'You are offline. Your changes will be saved and synchronized when connection returns.'
  },
  online: {
    bg: '#10b981', color: '#ffffff',
    icon: '✓',
    text: 'Back online. Synchronizing your data...'
  },
  syncing: {
    bg: '#3b82f6', color: '#ffffff',
    icon: '↻',
    text: 'Synchronizing offline data...'
  },
  synced: {
    bg: '#10b981', color: '#ffffff',
    icon: '✓',
    text: 'All offline data has been synchronized.'
  },
  sync_failed: {
    bg: '#ef4444', color: '#ffffff',
    icon: '✕',
    text: 'Synchronization failed. Will retry automatically.'
  }
};

export function showConnectivityBar(state, customText = null) {
  if (typeof document === 'undefined') return;
  const bar = _bar || createBar();
  if (!bar) return;
  const cfg = STATES[state] || STATES.online;
  clearTimeout(_hideTimer);
  bar.style.background = cfg.bg;
  bar.style.color = cfg.color;
  bar.innerHTML = `<span style="margin-right:8px;font-size:15px;">${cfg.icon}</span><span>${customText || cfg.text}</span>`;
  bar.style.height = '42px';
  bar.style.opacity = '1';

  if (state === 'online' || state === 'synced') {
    _hideTimer = setTimeout(hideConnectivityBar, 4500);
  }
}

export function hideConnectivityBar() {
  if (!_bar) return;
  _bar.style.height = '0';
  _bar.style.opacity = '0';
}

function setOnline() {
  if (_isOnline) return;
  _isOnline = true;
  showConnectivityBar('online');
  window.dispatchEvent(new CustomEvent('connectivity:online', { detail: { ts: Date.now() } }));
}

function setOffline() {
  if (!_isOnline) return;
  _isOnline = false;
  showConnectivityBar('offline');
  window.dispatchEvent(new CustomEvent('connectivity:offline', { detail: { ts: Date.now() } }));
}

async function pingServer() {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
    const url = getApiEndpoint('api/ping.php');
    const res = await fetch(url + '?_=' + Date.now(), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(tid);
    if (res.ok) { setOnline(); } else { setOffline(); }
  } catch {
    setOffline();
  }
}

export function initConnectivityMonitor() {
  if (_initialized || typeof window === 'undefined') return;
  _initialized = true;
  createBar();

  window.addEventListener('online', () => { pingServer(); });
  window.addEventListener('offline', () => { setOffline(); });

  if (!navigator.onLine) {
    _isOnline = false;
    showConnectivityBar('offline');
  }

  _pingTimer = setInterval(pingServer, PING_INTERVAL_MS);

  window.addEventListener('sync:start', () => showConnectivityBar('syncing'));
  window.addEventListener('sync:complete', (e) => {
    const msg = e.detail?.synced > 0 ? `All offline data has been synchronized (${e.detail.synced} record(s)).` : 'All offline data has been synchronized.';
    showConnectivityBar('synced', msg);
  });
  window.addEventListener('sync:failed', (e) => {
    const msg = e.detail?.message || null;
    showConnectivityBar('sync_failed', msg);
  });
}

export function destroyConnectivityMonitor() {
  clearInterval(_pingTimer);
  clearTimeout(_hideTimer);
  if (_bar) { _bar.remove(); _bar = null; }
  _initialized = false;
}
