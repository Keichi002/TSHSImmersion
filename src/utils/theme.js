/**
 * theme.js
 * ========
 * User-Scoped Appearance & Discord-Style Theme Management
 * for TSHS Work Immersion Portal.
 *
 * Rules:
 * 1. Unauthenticated screen / Login screen is ALWAYS in Light mode.
 * 2. Logging out immediately reverts the active display to Light mode.
 * 3. Each user's theme preference is stored PER-ACCOUNT:
 *    - capstone_theme_<username>: 'light' | 'dark' (base mode for fast boot)
 *    - capstone_theme_config_<username>: JSON { base, preset, custom }
 * 4. Logging back in automatically restores that account's preset/custom/rainbow theme.
 * 5. One user's theme NEVER bleeds into another user's account.
 */

const THEME_PREFIX = 'capstone_theme_';
const THEME_CONFIG_PREFIX = 'capstone_theme_config_';

let lastLocalThemeWriteAt = 0;
let serverSyncTimer = null;

function resolveThemeActorContext(usernameFallback = null) {
  const winUser = typeof window !== 'undefined'
    ? (window.currentUser || window.__capstoneCurrentUser || window.__teacherActiveUser || window.__supervisorCtx || window.__adminCtx || null)
    : null;
  let sessUser = null;
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem('user');
      if (raw) sessUser = JSON.parse(raw);
    } catch (e) {}
  }
  const active = winUser || sessUser || {};
  const uname = String(usernameFallback || active.username || '').toLowerCase().trim();
  return {
    username: uname,
    rawUsername: String(active.username || usernameFallback || '').trim(),
    userId: Number(active.id || active.userId || 0) || null,
    role: String(active.role || '').toLowerCase().trim(),
  };
}

function persistLocalTheme(user, nextState) {
  if (!user || !nextState) return;
  try {
    localStorage.setItem(`${THEME_PREFIX}${user}`, nextState.base);
    localStorage.setItem(`${THEME_CONFIG_PREFIX}${user}`, JSON.stringify(nextState));
  } catch (e) {}
  try {
    if (typeof window !== 'undefined' && window.currentUser && String(window.currentUser.username || '').toLowerCase().trim() === user) {
      window.currentUser.themeConfig = nextState;
    }
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem('user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && String(parsed.username || '').toLowerCase().trim() === user) {
          parsed.themeConfig = nextState;
          sessionStorage.setItem('user', JSON.stringify(parsed));
        }
      }
    }
  } catch (e) {}
}

function persistThemeToServer(user, nextState, immediate = false) {
  if (!user || !nextState || typeof fetch !== 'function') return;
  const runSave = () => {
    try {
      const actor = resolveThemeActorContext(user);
      if (!actor.username && !actor.userId) return;
      fetch('api/theme.php', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorUsername: actor.rawUsername || user,
          actorRole: actor.role || 'student',
          actorId: actor.userId,
          userId: actor.userId,
          username: actor.rawUsername || user,
          themeConfig: nextState,
        }),
      }).catch(() => {});
    } catch (e) {}
  };

  if (serverSyncTimer) {
    clearTimeout(serverSyncTimer);
    serverSyncTimer = null;
  }
  if (immediate) {
    runSave();
  } else {
    serverSyncTimer = setTimeout(runSave, 300);
  }
}

export const DEFAULT_CUSTOM_THEME = {
  base: 'dark',
  primary: '#5865F2',
  secondary: '#EB459E',
  useGradient: true,
  intensity: 75,
};

/**
 * Curated Discord-style Color, Gradient, and Rainbow themes.
 */
export const THEME_PRESETS = [
  // ---- Color & Gradient Themes ----
  {
    id: 'blurple',
    name: 'Discord Blurple',
    group: 'color',
    base: 'dark',
    primary: '#5865F2',
    accent: '#4752C4',
    gradientStops: ['#313880', '#5865F2', '#7983F5'],
    sidebarStops: ['#16193b', '#272f73', '#1c2150'],
    appTint: 'rgba(88, 101, 242, 0.14)',
  },
  {
    id: 'midnight-blurple',
    name: 'Midnight Blurple',
    group: 'color',
    base: 'dark',
    primary: '#7289DA',
    accent: '#4E5D94',
    gradientStops: ['#161844', '#2e2b7a', '#5865F2'],
    sidebarStops: ['#101233', '#1f1d59', '#14153d'],
    appTint: 'rgba(78, 93, 148, 0.18)',
  },
  {
    id: 'mint-apple',
    name: 'Mint Apple',
    group: 'color',
    base: 'light',
    primary: '#059669',
    accent: '#34D399',
    gradientStops: ['#6ee7b7', '#34d399', '#10b981'],
    sidebarStops: ['#064e3b', '#047857', '#065f46'],
    appTint: 'rgba(16, 185, 129, 0.10)',
  },
  {
    id: 'citrus-sherbet',
    name: 'Citrus Sherbet',
    group: 'color',
    base: 'light',
    primary: '#EA580C',
    accent: '#FACC15',
    gradientStops: ['#fb923c', '#fbbf24', '#fde047'],
    sidebarStops: ['#7c2d12', '#b45309', '#92400e'],
    appTint: 'rgba(249, 115, 22, 0.10)',
  },
  {
    id: 'retro-raincloud',
    name: 'Retro Raincloud',
    group: 'color',
    base: 'light',
    primary: '#4F46E5',
    accent: '#60A5FA',
    gradientStops: ['#60a5fa', '#818cf8', '#c4b5fd'],
    sidebarStops: ['#1e3a8a', '#3730a3', '#312e81'],
    appTint: 'rgba(99, 102, 241, 0.10)',
  },
  {
    id: 'hanami',
    name: 'Hanami',
    group: 'color',
    base: 'light',
    primary: '#DB2777',
    accent: '#FB7185',
    gradientStops: ['#f472b6', '#fb7185', '#fbcfe8'],
    sidebarStops: ['#831843', '#9d174d', '#881337'],
    appTint: 'rgba(236, 72, 153, 0.10)',
  },
  {
    id: 'cotton-candy',
    name: 'Cotton Candy',
    group: 'color',
    base: 'light',
    primary: '#9333EA',
    accent: '#EC4899',
    gradientStops: ['#f472b6', '#c084fc', '#60a5fa'],
    sidebarStops: ['#581c87', '#7e22ce', '#1d4ed8'],
    appTint: 'rgba(168, 85, 247, 0.10)',
  },
  {
    id: 'sunrise',
    name: 'Sunrise',
    group: 'color',
    base: 'light',
    primary: '#E11D48',
    accent: '#F59E0B',
    gradientStops: ['#f43f5e', '#f97316', '#facc15'],
    sidebarStops: ['#881337', '#c2410c', '#9a3412'],
    appTint: 'rgba(244, 63, 94, 0.10)',
  },
  {
    id: 'desert-khaki',
    name: 'Desert Khaki',
    group: 'color',
    base: 'light',
    primary: '#854D0E',
    accent: '#CA8A04',
    gradientStops: ['#e7dec3', '#cbb98b', '#9f8b5a'],
    sidebarStops: ['#3f3723', '#574b2f', '#463d26'],
    appTint: 'rgba(180, 155, 98, 0.12)',
  },
  {
    id: 'lofi-vibes',
    name: 'Lo-Fi Vibes',
    group: 'color',
    base: 'dark',
    primary: '#A855F7',
    accent: '#EC4899',
    gradientStops: ['#3b0764', '#6b21a8', '#be185d'],
    sidebarStops: ['#200838', '#3e1263', '#2e0d49'],
    appTint: 'rgba(168, 85, 247, 0.16)',
  },
  {
    id: 'dusk',
    name: 'Dusk',
    group: 'color',
    base: 'dark',
    primary: '#818CF8',
    accent: '#A855F7',
    gradientStops: ['#1e1b4b', '#4338ca', '#7e22ce'],
    sidebarStops: ['#110f30', '#27206e', '#1a154d'],
    appTint: 'rgba(99, 102, 241, 0.17)',
  },
  {
    id: 'forest',
    name: 'Forest',
    group: 'color',
    base: 'dark',
    primary: '#10B981',
    accent: '#34D399',
    gradientStops: ['#052e16', '#065f46', '#10b981'],
    sidebarStops: ['#042117', '#064e3b', '#053528'],
    appTint: 'rgba(16, 185, 129, 0.15)',
  },
  {
    id: 'crimson',
    name: 'Crimson',
    group: 'color',
    base: 'dark',
    primary: '#F43F5E',
    accent: '#FB7185',
    gradientStops: ['#450a0a', '#991b1b', '#e11d48'],
    sidebarStops: ['#26060b', '#5c0e18', '#3c0810'],
    appTint: 'rgba(225, 29, 72, 0.16)',
  },
  {
    id: 'under-the-sea',
    name: 'Under the Sea',
    group: 'color',
    base: 'dark',
    primary: '#06B6D4',
    accent: '#38BDF8',
    gradientStops: ['#042f40', '#0e7490', '#22d3ee'],
    sidebarStops: ['#041f2b', '#094c63', '#063344'],
    appTint: 'rgba(6, 182, 212, 0.16)',
  },
  {
    id: 'mars',
    name: 'Mars',
    group: 'color',
    base: 'dark',
    primary: '#F97316',
    accent: '#EF4444',
    gradientStops: ['#431407', '#9a3412', '#f97316'],
    sidebarStops: ['#270c05', '#5e1e0b', '#3d1307'],
    appTint: 'rgba(234, 88, 12, 0.16)',
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    group: 'color',
    base: 'dark',
    primary: '#00D4FF',
    accent: '#FF2A85',
    gradientStops: ['#090d2e', '#00d4ff', '#ff2a85'],
    sidebarStops: ['#070a24', '#161b4f', '#2e0f3d'],
    appTint: 'rgba(0, 212, 255, 0.14)',
  },

  // ---- Rainbow & Glow Themes (Discord Nitro Inspired) ----
  {
    id: 'rainbow-prism',
    name: 'Rainbow Prism',
    group: 'rainbow',
    base: 'dark',
    primary: '#8B5CF6',
    accent: '#EC4899',
    gradientStops: ['#ff4d6d', '#ff9e00', '#ffd60a', '#2ec4b6', '#3a86ff', '#8338ec'],
    sidebarStops: ['#3d102b', '#4d2a12', '#133b3b', '#172554', '#3b0764'],
    appTint: 'rgba(139, 92, 246, 0.14)',
    isRainbow: true,
  },
  {
    id: 'chroma-glow',
    name: 'Chroma Glow',
    group: 'rainbow',
    base: 'dark',
    primary: '#00E5FF',
    accent: '#C026D3',
    gradientStops: ['#00e5ff', '#5865f2', '#c026d3', '#ff4d8d'],
    sidebarStops: ['#082c42', '#262b70', '#4a1259', '#4a0d2e'],
    appTint: 'rgba(88, 101, 242, 0.16)',
    isRainbow: true,
  },
  {
    id: 'pastel-rainbow',
    name: 'Pastel Rainbow',
    group: 'rainbow',
    base: 'light',
    primary: '#7C3AED',
    accent: '#EC4899',
    gradientStops: ['#ff9aa2', '#ffb7b2', '#ffdac1', '#b5ead7', '#9bf6ff', '#bdb2ff'],
    sidebarStops: ['#5b21b6', '#9d174d', '#0f766e', '#1d4ed8'],
    appTint: 'rgba(167, 139, 250, 0.11)',
    isRainbow: true,
  },
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    group: 'rainbow',
    base: 'dark',
    primary: '#10B981',
    accent: '#8B5CF6',
    gradientStops: ['#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'],
    sidebarStops: ['#06362c', '#083344', '#1e1b4b', '#3b0764'],
    appTint: 'rgba(16, 185, 129, 0.14)',
    isRainbow: true,
  },
  {
    id: 'neon-sunset',
    name: 'Neon Sunset',
    group: 'rainbow',
    base: 'dark',
    primary: '#EC4899',
    accent: '#FACC15',
    gradientStops: ['#4c1d95', '#db2777', '#f97316', '#facc15'],
    sidebarStops: ['#240b4c', '#61103d', '#61250c', '#451a03'],
    appTint: 'rgba(236, 72, 153, 0.15)',
    isRainbow: true,
  },
];

const QUICK_CUSTOM_SWATCHES = [
  '#1E3A5F',
  '#F59E0B',
  '#5865F2',
  '#EB459E',
  '#23A55A',
  '#FAA61A',
  '#ED4245',
  '#00AFF4',
  '#9B59B6',
];

// Ephemeral UI state for which color stop the Custom Picker is currently editing ('primary' | 'secondary')
// and preserving Hue/Saturation even when Brightness slides to 0 (#000000).
const customPickerUiState = {
  activeStop: 'primary',
  hsvByStop: {
    primary: { h: 235, s: 0.64, v: 0.95 },
    secondary: { h: 328, s: 0.71, v: 0.92 },
  },
};

/* --------------------------------------------------------------------------
 * Color Conversion & Contrast Helpers
 * -------------------------------------------------------------------------- */

export function normalizeHex(input, fallback = '#5865F2') {
  if (typeof input !== 'string') return fallback;
  let hex = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toUpperCase()}`;
  }
  return fallback;
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex, '');
  if (!clean) return null;
  const n = parseInt(clean.slice(1), 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

export function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  );
}

export function hsvToRgb(h, s, v) {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(1, s));
  const vv = Math.max(0, Math.min(1, v));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hh < 60) {
    r1 = c; g1 = x; b1 = 0;
  } else if (hh < 120) {
    r1 = x; g1 = c; b1 = 0;
  } else if (hh < 180) {
    r1 = 0; g1 = c; b1 = x;
  } else if (hh < 240) {
    r1 = 0; g1 = x; b1 = c;
  } else if (hh < 300) {
    r1 = x; g1 = 0; b1 = c;
  } else {
    r1 = c; g1 = 0; b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / d) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / d + 2);
    } else {
      h = 60 * ((rn - gn) / d + 4);
    }
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function mixHex(hexA, hexB, weightB = 0.5) {
  const a = hexToRgb(hexA) || { r: 88, g: 101, b: 242 };
  const b = hexToRgb(hexB) || { r: 15, g: 23, b: 42 };
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w
  );
}

function hexWithAlpha(hex, alpha = 0.15) {
  const rgb = hexToRgb(hex) || { r: 88, g: 101, b: 242 };
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function getRelativeLuminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.2;
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

function getContrastText(hex) {
  return getRelativeLuminance(hex) > 0.44 ? '#0f172a' : '#ffffff';
}

/* --------------------------------------------------------------------------
 * User-Scoped Storage Helpers
 * -------------------------------------------------------------------------- */

export function getActiveUsername(fallback = null) {
  if (fallback && typeof fallback === 'string') {
    return fallback.toLowerCase().trim();
  }
  if (typeof window !== 'undefined') {
    const user =
      window.currentUser ||
      window.__capstoneCurrentUser ||
      window.__teacherActiveUser ||
      window.__supervisorCtx ||
      window.__adminCtx;
    if (user?.username) {
      return String(user.username).toLowerCase().trim();
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem('user');
      if (raw) {
        const session = JSON.parse(raw);
        if (session?.username) {
          return String(session.username).toLowerCase().trim();
        }
      }
    } catch (e) {}
  }
  return null;
}

export function getThemePresetById(id) {
  return THEME_PRESETS.find((p) => p.id === id) || null;
}

export function getThemeState(username = null) {
  const user = getActiveUsername(username);
  const defaultState = {
    base: 'light',
    preset: 'default',
    custom: { ...DEFAULT_CUSTOM_THEME },
  };
  if (!user) {
    return defaultState;
  }

  try {
    const rawConfig = localStorage.getItem(`${THEME_CONFIG_PREFIX}${user}`);
    if (rawConfig) {
      const parsed = JSON.parse(rawConfig);
      if (parsed && typeof parsed === 'object') {
        const custom = {
          base: parsed.custom?.base === 'light' ? 'light' : 'dark',
          primary: normalizeHex(parsed.custom?.primary, DEFAULT_CUSTOM_THEME.primary),
          secondary: normalizeHex(parsed.custom?.secondary, DEFAULT_CUSTOM_THEME.secondary),
          useGradient: parsed.custom?.useGradient !== false,
          intensity: Math.max(15, Math.min(100, Number(parsed.custom?.intensity) || 75)),
        };

        if (parsed.preset === 'custom') {
          return {
            base: custom.base,
            preset: 'custom',
            custom,
          };
        }

        const matched = parsed.preset ? getThemePresetById(parsed.preset) : null;
        if (matched) {
          return {
            base: matched.base,
            preset: matched.id,
            custom,
          };
        }

        return {
          base: parsed.base === 'dark' ? 'dark' : 'light',
          preset: 'default',
          custom,
        };
      }
    }

    const legacy = localStorage.getItem(`${THEME_PREFIX}${user}`);
    return {
      ...defaultState,
      base: legacy === 'dark' ? 'dark' : 'light',
    };
  } catch (e) {
    return defaultState;
  }
}

/**
 * Returns 'dark' or 'light' base mode for a specific user.
 * If no user is logged in, ALWAYS returns 'light'.
 */
export function getTheme(username = null) {
  return getThemeState(username).base;
}

/* --------------------------------------------------------------------------
 * CSS Variable Application
 * -------------------------------------------------------------------------- */

const THEME_CSS_VAR_KEYS = [
  '--theme-primary',
  '--theme-primary-hover',
  '--theme-primary-soft',
  '--theme-on-primary',
  '--theme-accent',
  '--theme-gradient',
  '--theme-sidebar-bg',
  '--theme-sidebar-hover',
  '--theme-sidebar-active',
  '--theme-sidebar-text',
  '--theme-sidebar-text-active',
  '--theme-topbar-bg',
  '--theme-app-bg',
  '--theme-surface',
  '--theme-surface-alt',
  '--theme-card-border',
  '--theme-hero-bg',
  '--c-primary',
  '--c-primary-hover',
  '--c-primary-light',
  '--c-accent',
  '--c-sidebar',
  '--c-sidebar-hover',
  '--c-sidebar-active',
  '--c-sidebar-text',
  '--c-sidebar-text-active',
];

function clearDynamicThemeVars() {
  const root = document.documentElement;
  root.removeAttribute('data-color-theme');
  THEME_CSS_VAR_KEYS.forEach((key) => root.style.removeProperty(key));
}

function buildCustomThemePalette(custom) {
  const primary = normalizeHex(custom.primary, DEFAULT_CUSTOM_THEME.primary);
  const secondary = custom.useGradient
    ? normalizeHex(custom.secondary, mixHex(primary, '#EC4899', 0.45))
    : mixHex(primary, custom.base === 'dark' ? '#0f172a' : '#1e293b', 0.35);
  const intensity = Math.max(15, Math.min(100, Number(custom.intensity) || 75)) / 100;
  const isDark = custom.base !== 'light';

  const gradientStops = custom.useGradient
    ? [primary, mixHex(primary, secondary, 0.5), secondary]
    : [primary, mixHex(primary, isDark ? '#0b1220' : '#ffffff', 0.25)];

  // Keep sidebar rich and deep enough for crisp readable contrast while strongly tinted by custom color
  const deepAnchor = isDark ? '#090d18' : '#111827';
  const sideStart = mixHex(deepAnchor, primary, 0.32 + intensity * 0.46);
  const sideEnd = mixHex(deepAnchor, custom.useGradient ? secondary : primary, 0.26 + intensity * 0.42);

  // Full-canvas multi-stop background driven directly by the user's custom colors & intensity
  const appAnchor = isDark ? '#090d16' : '#ffffff';
  const appMix = isDark ? 0.24 + intensity * 0.44 : 0.20 + intensity * 0.42;
  const appStops = gradientStops.map((stop) => mixHex(appAnchor, stop, appMix));
  const appBg = `radial-gradient(circle at 84% 16%, ${hexWithAlpha(secondary, isDark ? 0.26 : 0.24)}, transparent 48%), linear-gradient(135deg, ${appStops.join(', ')})`;

  const barBase = isDark ? '#0f172a' : '#ffffff';
  const topbarBg = `linear-gradient(90deg, ${hexWithAlpha(mixHex(barBase, primary, isDark ? 0.36 : 0.22), isDark ? 0.88 : 0.90)} 0%, ${hexWithAlpha(mixHex(barBase, secondary, isDark ? 0.34 : 0.20), isDark ? 0.88 : 0.90)} 100%)`;

  return {
    id: 'custom',
    base: custom.base === 'light' ? 'light' : 'dark',
    primary,
    accent: secondary,
    gradientStops,
    sidebarBg: `linear-gradient(180deg, ${sideStart} 0%, ${sideEnd} 100%)`,
    sidebarHover: hexWithAlpha('#ffffff', 0.14),
    sidebarActive: hexWithAlpha(primary, 0.30),
    appBg,
    topbarBg,
  };
}

function applyPaletteVars(palette) {
  const root = document.documentElement;
  const isDark = palette.base === 'dark';
  const primary = palette.primary;
  const accent = palette.accent || primary;
  const hover = mixHex(primary, isDark ? '#ffffff' : '#0f172a', 0.16);
  const soft = hexWithAlpha(primary, isDark ? 0.24 : 0.14);
  const onPrimary = getContrastText(primary);
  const grad = `linear-gradient(135deg, ${palette.gradientStops.join(', ')})`;

  let sidebarBg = palette.sidebarBg;
  if (!sidebarBg && Array.isArray(palette.sidebarStops)) {
    sidebarBg = `linear-gradient(180deg, ${palette.sidebarStops.join(', ')})`;
  }

  let appBg = palette.appBg;
  if (!appBg) {
    const anchor = isDark ? '#090d16' : '#ffffff';
    const mixRatio = isDark ? 0.48 : 0.44;
    const bgStops = palette.gradientStops.map((stop) => mixHex(anchor, stop, mixRatio));
    appBg = `radial-gradient(circle at 85% 14%, ${hexWithAlpha(accent, isDark ? 0.28 : 0.24)}, transparent 48%), linear-gradient(135deg, ${bgStops.join(', ')})`;
  }

  let topbarBg = palette.topbarBg;
  if (!topbarBg) {
    const barBase = isDark ? '#0f172a' : '#ffffff';
    topbarBg = `linear-gradient(90deg, ${hexWithAlpha(mixHex(barBase, primary, isDark ? 0.34 : 0.20), isDark ? 0.88 : 0.90)} 0%, ${hexWithAlpha(mixHex(barBase, accent, isDark ? 0.32 : 0.18), isDark ? 0.88 : 0.90)} 100%)`;
  }

  const surface = isDark
    ? hexWithAlpha(mixHex('#0f172a', primary, 0.22), 0.78)
    : hexWithAlpha(mixHex('#ffffff', primary, 0.08), 0.84);
  const surfaceAlt = isDark
    ? hexWithAlpha(mixHex('#0b1120', primary, 0.26), 0.72)
    : hexWithAlpha(mixHex('#ffffff', primary, 0.14), 0.74);
  const cardBorder = hexWithAlpha(primary, isDark ? 0.34 : 0.24);
  const heroBg = isDark
    ? `linear-gradient(135deg, ${hexWithAlpha(mixHex('#0f172a', primary, 0.42), 0.88)} 0%, ${hexWithAlpha(mixHex('#0f172a', accent, 0.40), 0.88)} 100%)`
    : `linear-gradient(135deg, ${hexWithAlpha(mixHex('#ffffff', primary, 0.22), 0.90)} 0%, ${hexWithAlpha(mixHex('#ffffff', accent, 0.22), 0.90)} 100%)`;

  root.setAttribute('data-color-theme', palette.id);
  root.style.setProperty('--theme-primary', primary);
  root.style.setProperty('--theme-primary-hover', hover);
  root.style.setProperty('--theme-primary-soft', soft);
  root.style.setProperty('--theme-on-primary', onPrimary);
  root.style.setProperty('--theme-accent', accent);
  root.style.setProperty('--theme-gradient', grad);
  root.style.setProperty('--theme-sidebar-bg', sidebarBg);
  root.style.setProperty('--theme-sidebar-hover', palette.sidebarHover || 'rgba(255, 255, 255, 0.14)');
  root.style.setProperty('--theme-sidebar-active', palette.sidebarActive || hexWithAlpha(accent, 0.28));
  root.style.setProperty('--theme-sidebar-text', 'rgba(241, 245, 249, 0.88)');
  root.style.setProperty('--theme-sidebar-text-active', '#ffffff');
  root.style.setProperty('--theme-topbar-bg', topbarBg);
  root.style.setProperty('--theme-app-bg', appBg);
  root.style.setProperty('--theme-surface', surface);
  root.style.setProperty('--theme-surface-alt', surfaceAlt);
  root.style.setProperty('--theme-card-border', cardBorder);
  root.style.setProperty('--theme-hero-bg', heroBg);

  // Also feed core design tokens used across cards, focus outlines & icons
  root.style.setProperty('--c-primary', primary);
  root.style.setProperty('--c-primary-hover', hover);
  root.style.setProperty('--c-primary-light', soft);
  root.style.setProperty('--c-accent', accent);
}

/**
 * Applies Light/Dark base mode, a Discord preset theme ID, or a full theme state object.
 */
export function applyTheme(themeOrPayload, username = null, persist = true, options = {}) {
  const user = getActiveUsername(username);
  const existing = getThemeState(user);

  let nextState;
  if (!user) {
    nextState = {
      base: 'light',
      preset: 'default',
      custom: { ...existing.custom },
    };
  } else if (themeOrPayload && typeof themeOrPayload === 'object') {
    const rawCustomBase = themeOrPayload.custom?.base ?? themeOrPayload.base ?? existing.custom.base;
    const custom = {
      base: rawCustomBase === 'light' ? 'light' : 'dark',
      primary: normalizeHex(themeOrPayload.custom?.primary, existing.custom.primary),
      secondary: normalizeHex(themeOrPayload.custom?.secondary, existing.custom.secondary),
      useGradient: themeOrPayload.custom?.useGradient !== undefined ? Boolean(themeOrPayload.custom.useGradient) : existing.custom.useGradient,
      intensity: Math.max(15, Math.min(100, Number(themeOrPayload.custom?.intensity ?? existing.custom.intensity) || 75)),
    };
    const presetObj = themeOrPayload.preset && themeOrPayload.preset !== 'default' && themeOrPayload.preset !== 'custom'
      ? getThemePresetById(themeOrPayload.preset)
      : null;

    if (themeOrPayload.preset === 'custom') {
      nextState = { base: custom.base, preset: 'custom', custom };
    } else if (presetObj) {
      nextState = { base: presetObj.base, preset: presetObj.id, custom };
    } else {
      nextState = {
        base: themeOrPayload.base === 'dark' ? 'dark' : 'light',
        preset: 'default',
        custom,
      };
    }
  } else if (themeOrPayload === 'default') {
    nextState = {
      base: 'light',
      preset: 'default',
      custom: { ...existing.custom },
    };
  } else if (themeOrPayload === 'custom') {
    nextState = {
      base: existing.custom.base,
      preset: 'custom',
      custom: { ...existing.custom },
    };
  } else if (typeof themeOrPayload === 'string' && getThemePresetById(themeOrPayload)) {
    const presetObj = getThemePresetById(themeOrPayload);
    nextState = {
      base: presetObj.base,
      preset: presetObj.id,
      custom: { ...existing.custom },
    };
  } else {
    nextState = {
      base: themeOrPayload === 'dark' ? 'dark' : 'light',
      preset: 'default',
      custom: { ...existing.custom },
    };
  }

  // Apply base Light or Dark mode
  document.documentElement.setAttribute('data-theme', nextState.base === 'dark' ? 'dark' : 'light');

  // Apply dynamic preset or custom colors
  let metaColor = nextState.base === 'dark' ? '#0b1220' : '#1e3a5f';
  if (user && nextState.preset === 'custom') {
    const customPalette = buildCustomThemePalette(nextState.custom);
    applyPaletteVars(customPalette);
    metaColor = customPalette.primary;
  } else if (user && nextState.preset !== 'default') {
    const presetObj = getThemePresetById(nextState.preset);
    if (presetObj) {
      applyPaletteVars(presetObj);
      metaColor = presetObj.primary;
    } else {
      clearDynamicThemeVars();
    }
  } else {
    clearDynamicThemeVars();
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', metaColor);
  }

  if (persist && user) {
    lastLocalThemeWriteAt = Date.now();
    persistLocalTheme(user, nextState);
    if (!options?.skipServerSync) {
      persistThemeToServer(user, nextState, options?.immediate !== false);
    }
  }

  syncThemeControlsInDom(nextState);
  return nextState;
}

/**
 * Reverts the DOM to classic Light mode immediately (called on logout).
 * DOES NOT remove or modify the user's saved preferences in localStorage!
 */
export function resetThemeToLight() {
  document.documentElement.setAttribute('data-theme', 'light');
  clearDynamicThemeVars();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', '#1e3a5f');
  }
  syncThemeControlsInDom({
    base: 'light',
    preset: 'default',
    custom: { ...DEFAULT_CUSTOM_THEME },
  });
}

/**
 * Restores the theme for a logged in user, preferring any DB-backed config when provided
 * and automatically syncing existing local-only themes up to the database.
 */
export function restoreUserTheme(username = null, serverThemeConfig = null) {
  const user = getActiveUsername(username);
  if (!user) {
    resetThemeToLight();
    return;
  }
  const localState = getThemeState(user);
  if (serverThemeConfig && typeof serverThemeConfig === 'object') {
    const applied = applyTheme(serverThemeConfig, user, false);
    persistLocalTheme(user, applied);
    return applied;
  }
  const applied = applyTheme(localState, user, false);
  // Migrate pre-existing non-default local theme up to server DB once
  if (localState.preset !== 'default' || localState.base !== 'light') {
    persistThemeToServer(user, applied, true);
  }
  return applied;
}

export async function syncThemeFromServer(username = null) {
  const user = getActiveUsername(username);
  if (!user || typeof fetch !== 'function') return null;
  const startedAt = Date.now();
  try {
    const actor = resolveThemeActorContext(user);
    const params = new URLSearchParams();
    if (actor.rawUsername || user) {
      params.set('username', actor.rawUsername || user);
      params.set('actorUsername', actor.rawUsername || user);
    }
    if (actor.role) params.set('actorRole', actor.role);
    if (actor.userId) {
      params.set('userId', String(actor.userId));
      params.set('actorId', String(actor.userId));
    }
    const res = await fetch(`api/theme.php?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const serverConfig = json?.data?.themeConfig || null;
    if (lastLocalThemeWriteAt > startedAt) {
      return null;
    }
    if (serverConfig && typeof serverConfig === 'object') {
      const applied = applyTheme(serverConfig, user, false);
      persistLocalTheme(user, applied);
      return applied;
    }
  } catch (e) {}
  return null;
}

/* --------------------------------------------------------------------------
 * Settings UI Rendering (Discord Themes + Customize Color Wheel Studio)
 * -------------------------------------------------------------------------- */

function getActiveThemeLabel(state) {
  if (state.preset === 'custom') {
    return `Custom (${state.custom.primary})`;
  }
  const preset = state.preset !== 'default' ? getThemePresetById(state.preset) : null;
  if (preset) return preset.name;
  return state.base === 'dark' ? 'Dark Mode' : 'Light Mode';
}

function getActiveThemeOrbGradient(state) {
  if (state.preset === 'custom') {
    const c = state.custom;
    return c.useGradient
      ? `linear-gradient(135deg, ${c.primary}, ${c.secondary})`
      : c.primary;
  }
  const preset = state.preset !== 'default' ? getThemePresetById(state.preset) : null;
  if (preset) {
    return `linear-gradient(135deg, ${preset.gradientStops.join(', ')})`;
  }
  return state.base === 'dark'
    ? 'linear-gradient(135deg, #0f172a, #334155)'
    : 'linear-gradient(135deg, #f8fafc, #cbd5e1)';
}

function renderPresetSwatch(preset, isActive) {
  const bg = `linear-gradient(135deg, ${preset.gradientStops.join(', ')})`;
  return `
    <button
      type="button"
      class="theme-swatch-item ${isActive ? 'is-active' : ''} ${preset.isRainbow ? 'is-rainbow' : ''}"
      data-theme-preset="${preset.id}"
      aria-pressed="${isActive ? 'true' : 'false'}"
      title="${preset.name} (${preset.base === 'dark' ? 'Dark' : 'Light'})"
    >
      <span class="theme-swatch-orb" style="background: ${bg};">
        <span class="theme-swatch-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
      </span>
      <span class="theme-swatch-name">${preset.name}</span>
    </button>
  `;
}

/**
 * Render Theme & Appearance Studio Card for any role's Settings module.
 */
export function renderThemeSettingsCard(options = {}) {
  const state = getThemeState();
  const title = options.title || 'Appearance & Themes';
  const description =
    options.description ||
    'Switch between Light, Dark, Discord-inspired Color & Rainbow themes, or customize your own color.';
  const cardClass = options.cardClass || 'theme-settings-card';

  const colorPresets = THEME_PRESETS.filter((p) => p.group === 'color');
  const rainbowPresets = THEME_PRESETS.filter((p) => p.group === 'rainbow');
  const isCustomActive = state.preset === 'custom';
  const activeColorHex =
    customPickerUiState.activeStop === 'secondary' ? state.custom.secondary : state.custom.primary;
  const rgb = hexToRgb(activeColorHex) || { r: 88, g: 101, b: 242 };

  // Sync in-memory HSV from saved hex when rendering freshly
  ['primary', 'secondary'].forEach((stop) => {
    const c = hexToRgb(state.custom[stop]);
    if (c) {
      const hsv = rgbToHsv(c.r, c.g, c.b);
      if (hsv.v > 0.01) {
        customPickerUiState.hsvByStop[stop] = hsv;
      } else {
        customPickerUiState.hsvByStop[stop].v = 0;
      }
    }
  });

  const customPreviewBg = state.custom.useGradient
    ? `linear-gradient(135deg, ${state.custom.primary}, ${state.custom.secondary})`
    : state.custom.primary;

  return `
    <section class="${cardClass} theme-settings-card" data-theme-studio>
      <div class="theme-settings-head">
        <div>
          <h4><i class="fa-solid fa-palette" aria-hidden="true"></i> ${title}</h4>
          <p class="theme-settings-desc">${description}</p>
        </div>
        <div class="theme-active-pill" data-theme-active-pill>
          <span class="theme-active-dot" data-theme-active-dot style="background: ${getActiveThemeOrbGradient(state)};"></span>
          <span data-theme-active-label>${getActiveThemeLabel(state)}</span>
        </div>
      </div>

      <!-- 1. Classic Base Modes -->
      <div class="theme-section-block">
        <div class="theme-section-label">Default Themes</div>
        <div class="theme-toggle-group" role="group" aria-label="Default appearance mode">
          <button
            type="button"
            class="theme-toggle-btn ${state.preset === 'default' && state.base === 'light' ? 'is-active' : ''}"
            data-theme-set="light"
            aria-pressed="${state.preset === 'default' && state.base === 'light' ? 'true' : 'false'}"
          >
            <span class="theme-toggle-icon" aria-hidden="true"><i class="fa-solid fa-sun"></i></span>
            <span>Light Mode</span>
          </button>
          <button
            type="button"
            class="theme-toggle-btn ${state.preset === 'default' && state.base === 'dark' ? 'is-active' : ''}"
            data-theme-set="dark"
            aria-pressed="${state.preset === 'default' && state.base === 'dark' ? 'true' : 'false'}"
          >
            <span class="theme-toggle-icon" aria-hidden="true"><i class="fa-solid fa-moon"></i></span>
            <span>Dark Mode</span>
          </button>
        </div>
      </div>

      <!-- 2. Discord Rainbow & Chroma Themes -->
      <div class="theme-section-block">
        <div class="theme-section-label">
          <span><i class="fa-solid fa-rainbow" aria-hidden="true"></i> Rainbow Themes</span>
          <span class="theme-section-hint">Multi-spectrum gradient backdrops</span>
        </div>
        <div class="theme-swatch-grid">
          ${rainbowPresets.map((p) => renderPresetSwatch(p, state.preset === p.id)).join('')}
        </div>
      </div>

      <!-- 3. Discord Color Themes -->
      <div class="theme-section-block">
        <div class="theme-section-label">
          <span><i class="fa-solid fa-droplet" aria-hidden="true"></i> Color Themes</span>
          <span class="theme-section-hint">All Discord-inspired color palettes</span>
        </div>
        <div class="theme-swatch-grid">
          <button
            type="button"
            class="theme-swatch-item ${state.preset === 'default' ? 'is-active' : ''}"
            data-theme-preset="default"
            aria-pressed="${state.preset === 'default' ? 'true' : 'false'}"
            title="Default Portal Color (#1E3A5F / #F59E0B)"
          >
            <span class="theme-swatch-orb" style="background: linear-gradient(135deg, #1e3a5f 0%, #254a73 62%, #f59e0b 100%);">
              <span class="theme-swatch-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
            </span>
            <span class="theme-swatch-name">Default</span>
          </button>
          ${colorPresets.map((p) => renderPresetSwatch(p, state.preset === p.id)).join('')}
        </div>
      </div>

      <!-- 4. Customize Color Studio (Color Wheel + Color Bar + Color Number) -->
      <div class="theme-custom-studio ${isCustomActive ? 'is-active' : ''}" data-theme-custom-studio>
        <div class="theme-custom-head">
          <div class="theme-custom-title-wrap">
            <span class="theme-custom-orb" data-theme-custom-orb style="background: ${customPreviewBg};"></span>
            <div>
              <div class="theme-custom-title">
                Customize Theme Color
                ${isCustomActive ? '<span class="theme-custom-badge">Active</span>' : ''}
              </div>
              <div class="theme-custom-sub">Use the color wheel, brightness color bar, or type a hex color number.</div>
            </div>
          </div>
          <div class="theme-custom-top-actions">
            <div class="theme-base-switch" role="group" aria-label="Custom theme surface contrast">
              <button
                type="button"
                class="theme-base-pill ${state.custom.base === 'dark' ? 'is-active' : ''}"
                data-custom-base="dark"
              >Dark Surface</button>
              <button
                type="button"
                class="theme-base-pill ${state.custom.base === 'light' ? 'is-active' : ''}"
                data-custom-base="light"
              >Light Surface</button>
            </div>
            <button type="button" class="theme-reset-btn" data-theme-preset="default" title="Use Portal Default Color">
              <i class="fa-solid fa-palette" aria-hidden="true"></i> Default Color
            </button>
            <button type="button" class="theme-reset-btn" data-custom-reset title="Reset custom color to Blurple">
              <i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Reset
            </button>
          </div>
        </div>

        <div class="theme-custom-body">
          <!-- Interactive Color Wheel + Color Bar -->
          <div class="theme-picker-visuals">
            <div class="theme-wheel-wrap">
              <div class="theme-wheel-stage">
                <canvas
                  class="theme-color-wheel"
                  width="176"
                  height="176"
                  data-theme-wheel
                  aria-label="Color wheel picker"
                ></canvas>
                <span class="theme-wheel-handle" data-theme-wheel-handle aria-hidden="true"></span>
              </div>
              <span class="theme-picker-caption">Color Wheel (Hue &amp; Saturation)</span>
            </div>

            <div class="theme-bar-wrap">
              <div
                class="theme-color-bar"
                data-theme-bar
                role="slider"
                tabindex="0"
                aria-label="Color brightness bar"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow="${Math.round((customPickerUiState.hsvByStop[customPickerUiState.activeStop]?.v ?? 0.95) * 100)}"
              >
                <span class="theme-bar-handle" data-theme-bar-handle aria-hidden="true"></span>
              </div>
              <span class="theme-picker-caption">Color Bar</span>
            </div>
          </div>

          <!-- Color Number, Gradient Stops & Intensity Controls -->
          <div class="theme-picker-controls">
            <div class="theme-stop-tabs">
              <button
                type="button"
                class="theme-stop-btn ${customPickerUiState.activeStop === 'primary' ? 'is-active' : ''}"
                data-custom-stop="primary"
              >
                <span class="theme-stop-swatch" data-custom-stop-swatch="primary" style="background:${state.custom.primary};"></span>
                <span>Primary Color</span>
                <code data-custom-stop-code="primary">${state.custom.primary}</code>
              </button>
              <button
                type="button"
                class="theme-stop-btn ${customPickerUiState.activeStop === 'secondary' ? 'is-active' : ''} ${!state.custom.useGradient ? 'is-disabled' : ''}"
                data-custom-stop="secondary"
              >
                <span class="theme-stop-swatch" data-custom-stop-swatch="secondary" style="background:${state.custom.secondary};"></span>
                <span>Gradient 2nd Color</span>
                <code data-custom-stop-code="secondary">${state.custom.secondary}</code>
              </button>
            </div>

            <div class="theme-hex-row">
              <label class="theme-hex-field">
                <span>Color Number (Hex)</span>
                <div class="theme-hex-input-wrap">
                  <span class="theme-hex-preview" data-theme-hex-preview style="background:${activeColorHex};"></span>
                  <input
                    type="text"
                    class="theme-hex-input"
                    data-theme-hex
                    value="${activeColorHex}"
                    maxlength="7"
                    spellcheck="false"
                    autocomplete="off"
                    placeholder="#5865F2"
                    aria-label="Hex color number"
                  />
                  <button type="button" class="theme-hex-copy-btn" data-theme-hex-copy title="Copy hex color number">
                    <i class="fa-regular fa-copy" aria-hidden="true"></i>
                  </button>
                </div>
              </label>
              <div class="theme-rgb-readout" data-theme-rgb>
                <span>RGB</span>
                <strong>${rgb.r}, ${rgb.g}, ${rgb.b}</strong>
              </div>
            </div>

            <div class="theme-quick-swatches">
              <span class="theme-quick-label">Quick Colors:</span>
              <div class="theme-quick-dots">
                ${QUICK_CUSTOM_SWATCHES.map(
                  (hex) => `
                  <button
                    type="button"
                    class="theme-quick-dot ${activeColorHex === hex ? 'is-active' : ''}"
                    data-custom-quick="${hex}"
                    style="background:${hex};"
                    title="${hex}"
                    aria-label="Pick ${hex}"
                  ></button>
                `
                ).join('')}
              </div>
            </div>

            <div class="theme-sliders-row">
              <label class="theme-gradient-toggle">
                <input type="checkbox" data-custom-gradient-toggle ${state.custom.useGradient ? 'checked' : ''} />
                <span>2-Color Gradient Mode</span>
              </label>

              <label class="theme-intensity-field">
                <span>Color Intensity: <strong data-custom-intensity-val>${state.custom.intensity}%</strong></span>
                <input
                  type="range"
                  min="15"
                  max="100"
                  step="5"
                  value="${state.custom.intensity}"
                  data-custom-intensity
                  aria-label="Custom color intensity"
                />
              </label>
            </div>

            <div class="theme-custom-footer">
              <div class="theme-custom-preview-bar" data-theme-custom-preview-bar style="background:${customPreviewBg};">
                <span>Live Custom Theme Preview</span>
              </div>
              <button type="button" class="btn btn-primary theme-apply-custom-btn" data-custom-apply>
                <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
                ${isCustomActive ? 'Custom Theme Active' : 'Apply Custom Theme'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

/* --------------------------------------------------------------------------
 * Interactive Color Wheel & Color Bar Canvas/DOM Hydrator
 * -------------------------------------------------------------------------- */

function drawColorWheelCanvas(canvas) {
  if (!canvas || canvas.getAttribute('data-wheel-drawn') === '1') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const size = canvas.width;
  const radius = size / 2;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - radius;
      const dy = y - radius;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;

      if (dist <= radius) {
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const hue = (angle + 360) % 360;
        const sat = Math.min(1, dist / radius);
        const { r, g, b } = hsvToRgb(hue, sat, 1);

        // Smooth 1px anti-aliased edge
        const edgeAlpha = dist > radius - 1.2 ? Math.max(0, (radius - dist) / 1.2) : 1;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = Math.round(edgeAlpha * 255);
      } else {
        data[idx + 3] = 0;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  canvas.setAttribute('data-wheel-drawn', '1');
}

function syncThemeControlsInDom(state) {
  const isDefaultLight = state.preset === 'default' && state.base === 'light';
  const isDefaultDark = state.preset === 'default' && state.base === 'dark';

  document.querySelectorAll('[data-theme-set]').forEach((button) => {
    const mode = button.getAttribute('data-theme-set');
    const active = (mode === 'light' && isDefaultLight) || (mode === 'dark' && isDefaultDark);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  document.querySelectorAll('[data-theme-preset]').forEach((button) => {
    const active = button.getAttribute('data-theme-preset') === state.preset;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const activeLabel = getActiveThemeLabel(state);
  const activeDotBg = getActiveThemeOrbGradient(state);
  document.querySelectorAll('[data-theme-active-label]').forEach((el) => {
    el.textContent = activeLabel;
  });
  document.querySelectorAll('[data-theme-active-dot]').forEach((el) => {
    el.style.background = activeDotBg;
  });

  // Sync Custom Studio controls
  const custom = state.custom || DEFAULT_CUSTOM_THEME;
  const activeStop = customPickerUiState.activeStop;
  const activeHex = activeStop === 'secondary' ? custom.secondary : custom.primary;
  const rgb = hexToRgb(activeHex) || { r: 88, g: 101, b: 242 };
  const hsv = customPickerUiState.hsvByStop[activeStop] || rgbToHsv(rgb.r, rgb.g, rgb.b);

  document.querySelectorAll('[data-theme-studio]').forEach((studio) => {
    const customPanel = studio.querySelector('[data-theme-custom-studio]');
    if (customPanel) {
      customPanel.classList.toggle('is-active', state.preset === 'custom');
    }

    studio.querySelectorAll('[data-custom-base]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-custom-base') === custom.base);
    });

    studio.querySelectorAll('[data-custom-stop]').forEach((btn) => {
      const stop = btn.getAttribute('data-custom-stop');
      btn.classList.toggle('is-active', stop === activeStop);
      if (stop === 'secondary') {
        btn.classList.toggle('is-disabled', !custom.useGradient);
      }
    });

    const pSwatch = studio.querySelector('[data-custom-stop-swatch="primary"]');
    const sSwatch = studio.querySelector('[data-custom-stop-swatch="secondary"]');
    const pCode = studio.querySelector('[data-custom-stop-code="primary"]');
    const sCode = studio.querySelector('[data-custom-stop-code="secondary"]');
    if (pSwatch) pSwatch.style.background = custom.primary;
    if (sSwatch) sSwatch.style.background = custom.secondary;
    if (pCode) pCode.textContent = custom.primary;
    if (sCode) sCode.textContent = custom.secondary;

    const hexInput = studio.querySelector('[data-theme-hex]');
    if (hexInput && document.activeElement !== hexInput) {
      hexInput.value = activeHex;
    }
    const hexPreview = studio.querySelector('[data-theme-hex-preview]');
    if (hexPreview) hexPreview.style.background = activeHex;

    const rgbEl = studio.querySelector('[data-theme-rgb] strong');
    if (rgbEl) rgbEl.textContent = `${rgb.r}, ${rgb.g}, ${rgb.b}`;

    studio.querySelectorAll('[data-custom-quick]').forEach((dot) => {
      dot.classList.toggle('is-active', dot.getAttribute('data-custom-quick') === activeHex);
    });

    const gradToggle = studio.querySelector('[data-custom-gradient-toggle]');
    if (gradToggle) gradToggle.checked = Boolean(custom.useGradient);

    const intensityInput = studio.querySelector('[data-custom-intensity]');
    if (intensityInput) intensityInput.value = String(custom.intensity);
    const intensityVal = studio.querySelector('[data-custom-intensity-val]');
    if (intensityVal) intensityVal.textContent = `${custom.intensity}%`;

    const customBg = custom.useGradient
      ? `linear-gradient(135deg, ${custom.primary}, ${custom.secondary})`
      : custom.primary;
    const customOrb = studio.querySelector('[data-theme-custom-orb]');
    const previewBar = studio.querySelector('[data-theme-custom-preview-bar]');
    if (customOrb) customOrb.style.background = customBg;
    if (previewBar) previewBar.style.background = customBg;

    const applyBtn = studio.querySelector('[data-custom-apply]');
    if (applyBtn) {
      applyBtn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> ${
        state.preset === 'custom' ? 'Custom Theme Active' : 'Apply Custom Theme'
      }`;
    }

    // Draw wheel and position Wheel + Bar handles
    const wheel = studio.querySelector('[data-theme-wheel]');
    const wheelHandle = studio.querySelector('[data-theme-wheel-handle]');
    if (wheel) {
      drawColorWheelCanvas(wheel);
      if (wheelHandle) {
        const rad = (hsv.h * Math.PI) / 180;
        const pctDist = Math.min(1, Math.max(0, hsv.s)) * 50;
        const leftPct = 50 + Math.cos(rad) * pctDist;
        const topPct = 50 + Math.sin(rad) * pctDist;
        wheelHandle.style.left = `${leftPct}%`;
        wheelHandle.style.top = `${topPct}%`;
        wheelHandle.style.background = activeHex;
      }
    }

    const bar = studio.querySelector('[data-theme-bar]');
    const barHandle = studio.querySelector('[data-theme-bar-handle]');
    if (bar) {
      const fullBrightRgb = hsvToRgb(hsv.h, hsv.s, 1);
      const fullBrightHex = rgbToHex(fullBrightRgb.r, fullBrightRgb.g, fullBrightRgb.b);
      bar.style.background = `linear-gradient(180deg, ${fullBrightHex} 0%, #000000 100%)`;
      bar.setAttribute('aria-valuenow', String(Math.round(hsv.v * 100)));
      if (barHandle) {
        const topPct = (1 - Math.max(0, Math.min(1, hsv.v))) * 100;
        barHandle.style.top = `${topPct}%`;
        barHandle.style.background = activeHex;
      }
    }
  });
}

export function hydrateThemePickers() {
  const state = getThemeState();
  syncThemeControlsInDom(state);
}

function commitCustomColorChange(partialCustom, activateCustom = true, options = {}) {
  const current = getThemeState();
  const nextCustom = {
    ...current.custom,
    ...partialCustom,
  };
  applyTheme(
    {
      preset: activateCustom ? 'custom' : current.preset,
      base: activateCustom ? nextCustom.base : current.base,
      custom: nextCustom,
    },
    null,
    true,
    options
  );
}

function updateActiveStopFromHsv(h, s, v) {
  const stop = customPickerUiState.activeStop;
  customPickerUiState.hsvByStop[stop] = { h, s, v };
  const { r, g, b } = hsvToRgb(h, s, v);
  const hex = rgbToHex(r, g, b);
  commitCustomColorChange({ [stop]: hex }, true, { immediate: false });
}

function handleWheelPointer(wheel, clientX, clientY) {
  const rect = wheel.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const radius = rect.width / 2;
  const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const h = (angle + 360) % 360;
  const s = Math.min(1, dist / radius);
  const stop = customPickerUiState.activeStop;
  const prevV = customPickerUiState.hsvByStop[stop]?.v ?? 0.95;
  // If user clicks wheel while brightness was pitched black, gently lift to visible so color shows immediately
  const v = prevV < 0.08 ? 0.92 : prevV;
  updateActiveStopFromHsv(h, s, v);
}

function handleBarPointer(bar, clientY) {
  const rect = bar.getBoundingClientRect();
  if (!rect.height) return;
  const rel = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const v = 1 - rel;
  const stop = customPickerUiState.activeStop;
  const hsv = customPickerUiState.hsvByStop[stop] || { h: 235, s: 0.64, v: 0.95 };
  updateActiveStopFromHsv(hsv.h, hsv.s, v);
}

/* --------------------------------------------------------------------------
 * Global Event Wiring
 * -------------------------------------------------------------------------- */

export function initThemeControls() {
  // Remove any legacy global theme key that might bleed across users
  try {
    localStorage.removeItem('capstone_theme');
  } catch (e) {}

  const user = getActiveUsername();
  if (user) {
    restoreUserTheme(user);
  } else {
    resetThemeToLight();
  }

  if (window.__themeControlsBound) {
    hydrateThemePickers();
    return;
  }
  window.__themeControlsBound = true;

  // Observe DOM insertions so whenever any role opens Settings, its <canvas> wheel hydrates automatically
  let hydrateQueued = false;
  const observer = new MutationObserver(() => {
    if (hydrateQueued) return;
    if (document.querySelector('[data-theme-wheel]:not([data-wheel-drawn="1"])')) {
      hydrateQueued = true;
      requestAnimationFrame(() => {
        hydrateQueued = false;
        hydrateThemePickers();
      });
    }
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Click delegation for Light/Dark, Preset Swatches, Stop Tabs, Quick Swatches, Copy, Reset, Apply
  document.addEventListener('click', (event) => {
    const modeBtn = event.target.closest('[data-theme-set]');
    if (modeBtn) {
      event.preventDefault();
      applyTheme(modeBtn.getAttribute('data-theme-set'));
      return;
    }

    const presetBtn = event.target.closest('[data-theme-preset]');
    if (presetBtn) {
      event.preventDefault();
      applyTheme(presetBtn.getAttribute('data-theme-preset'));
      return;
    }

    const baseBtn = event.target.closest('[data-custom-base]');
    if (baseBtn) {
      event.preventDefault();
      const base = baseBtn.getAttribute('data-custom-base') === 'light' ? 'light' : 'dark';
      commitCustomColorChange({ base }, true);
      return;
    }

    const stopBtn = event.target.closest('[data-custom-stop]');
    if (stopBtn) {
      event.preventDefault();
      const stop = stopBtn.getAttribute('data-custom-stop') === 'secondary' ? 'secondary' : 'primary';
      customPickerUiState.activeStop = stop;
      if (stop === 'secondary' && !getThemeState().custom.useGradient) {
        commitCustomColorChange({ useGradient: true }, true);
      } else {
        hydrateThemePickers();
      }
      return;
    }

    const quickBtn = event.target.closest('[data-custom-quick]');
    if (quickBtn) {
      event.preventDefault();
      const hex = normalizeHex(quickBtn.getAttribute('data-custom-quick'));
      const rgb = hexToRgb(hex);
      const stop = customPickerUiState.activeStop;
      if (rgb) {
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        if (hsv.v > 0.01) customPickerUiState.hsvByStop[stop] = hsv;
      }
      commitCustomColorChange({ [stop]: hex }, true);
      return;
    }

    const copyBtn = event.target.closest('[data-theme-hex-copy]');
    if (copyBtn) {
      event.preventDefault();
      const studio = copyBtn.closest('[data-theme-studio]');
      const input = studio?.querySelector('[data-theme-hex]');
      const val = input?.value || '';
      if (val && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(val).catch(() => {});
      }
      copyBtn.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i>';
      setTimeout(() => {
        copyBtn.innerHTML = '<i class="fa-regular fa-copy" aria-hidden="true"></i>';
      }, 1200);
      return;
    }

    const resetBtn = event.target.closest('[data-custom-reset]');
    if (resetBtn) {
      event.preventDefault();
      customPickerUiState.activeStop = 'primary';
      customPickerUiState.hsvByStop = {
        primary: { h: 235, s: 0.64, v: 0.95 },
        secondary: { h: 328, s: 0.71, v: 0.92 },
      };
      commitCustomColorChange({ ...DEFAULT_CUSTOM_THEME }, true);
      return;
    }

    const applyBtn = event.target.closest('[data-custom-apply]');
    if (applyBtn) {
      event.preventDefault();
      commitCustomColorChange({}, true, { immediate: true });
      applyBtn.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i> Saved & Custom Theme Active';
      setTimeout(() => {
        if (document.body.contains(applyBtn)) {
          applyBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Custom Theme Active';
        }
      }, 1400);
    }
  });

  // Input/Change delegation for Color Number (#HEX), Gradient Toggle, and Intensity Slider
  document.addEventListener('input', (event) => {
    const hexInput = event.target.closest('[data-theme-hex]');
    if (hexInput) {
      const parsed = hexToRgb(hexInput.value);
      if (parsed) {
        const hex = rgbToHex(parsed.r, parsed.g, parsed.b);
        const stop = customPickerUiState.activeStop;
        const hsv = rgbToHsv(parsed.r, parsed.g, parsed.b);
        if (hsv.s > 0.01 && hsv.v > 0.01) {
          customPickerUiState.hsvByStop[stop] = hsv;
        } else {
          customPickerUiState.hsvByStop[stop] = {
            ...customPickerUiState.hsvByStop[stop],
            s: hsv.s,
            v: hsv.v,
          };
        }
        commitCustomColorChange({ [stop]: hex }, true, { immediate: false });
      }
      return;
    }

    const intensityInput = event.target.closest('[data-custom-intensity]');
    if (intensityInput) {
      const val = Math.max(15, Math.min(100, Number(intensityInput.value) || 75));
      commitCustomColorChange({ intensity: val }, true, { immediate: false });
    }
  });

  document.addEventListener('change', (event) => {
    const hexInput = event.target.closest('[data-theme-hex]');
    if (hexInput) {
      const state = getThemeState();
      const stop = customPickerUiState.activeStop;
      hexInput.value = normalizeHex(hexInput.value, state.custom[stop]);
      const user = getActiveUsername();
      if (user) persistThemeToServer(user, getThemeState(user), true);
      return;
    }

    const gradToggle = event.target.closest('[data-custom-gradient-toggle]');
    if (gradToggle) {
      const checked = Boolean(gradToggle.checked);
      if (!checked && customPickerUiState.activeStop === 'secondary') {
        customPickerUiState.activeStop = 'primary';
      }
      commitCustomColorChange({ useGradient: checked }, true, { immediate: true });
      return;
    }

    const intensityInput = event.target.closest('[data-custom-intensity]');
    if (intensityInput) {
      const user = getActiveUsername();
      if (user) persistThemeToServer(user, getThemeState(user), true);
    }
  });

  // Pointer drag support for Color Wheel and Brightness Color Bar
  let dragTarget = null;
  let dragType = null;

  document.addEventListener('pointerdown', (event) => {
    const wheel = event.target.closest('[data-theme-wheel]');
    if (wheel) {
      event.preventDefault();
      dragTarget = wheel;
      dragType = 'wheel';
      wheel.setPointerCapture?.(event.pointerId);
      handleWheelPointer(wheel, event.clientX, event.clientY);
      return;
    }

    const bar = event.target.closest('[data-theme-bar]');
    if (bar) {
      event.preventDefault();
      dragTarget = bar;
      dragType = 'bar';
      bar.setPointerCapture?.(event.pointerId);
      handleBarPointer(bar, event.clientY);
    }
  });

  document.addEventListener('pointermove', (event) => {
    if (!dragTarget) return;
    if (dragType === 'wheel') {
      handleWheelPointer(dragTarget, event.clientX, event.clientY);
    } else if (dragType === 'bar') {
      handleBarPointer(dragTarget, event.clientY);
    }
  });

  const endDrag = () => {
    if (dragTarget) {
      const user = getActiveUsername();
      if (user) persistThemeToServer(user, getThemeState(user), true);
    }
    dragTarget = null;
    dragType = null;
  };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  // Keyboard accessibility for Color Bar slider
  document.addEventListener('keydown', (event) => {
    const bar = event.target.closest('[data-theme-bar]');
    if (!bar) return;
    const stop = customPickerUiState.activeStop;
    const hsv = customPickerUiState.hsvByStop[stop] || { h: 235, s: 0.64, v: 0.95 };
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault();
      updateActiveStopFromHsv(hsv.h, hsv.s, Math.min(1, hsv.v + 0.05));
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault();
      updateActiveStopFromHsv(hsv.h, hsv.s, Math.max(0, hsv.v - 0.05));
    }
  });

  hydrateThemePickers();
}
