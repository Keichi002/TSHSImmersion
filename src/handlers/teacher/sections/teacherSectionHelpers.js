import { sanitizeHTML } from '../../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../../utils/icons.js?v=20260921_v2';

export function renderSectionShell(title, intro, content) {
  return `
    <div class="teacher-shell">
      ${intro ? `<p class="section-intro">${sanitizeHTML(intro)}</p>` : ''}
      ${content}
    </div>
  `;
}

export function renderMetricCard(metric) {
  return `
    <article class="teacher-metric ${sanitizeHTML(metric.tone || 'default')}">
      <div class="teacher-metric-header">
        <span class="teacher-metric-label">${sanitizeHTML(metric.label)}</span>
        <div class="teacher-metric-icon">${faIcon(metric.icon || 'gauge')}</div>
      </div>
      <div class="teacher-metric-body">
        <h4>${sanitizeHTML(metric.value)}</h4>
        <p class="teacher-metric-detail">${sanitizeHTML(metric.detail || '')}</p>
      </div>
    </article>
  `;
}
