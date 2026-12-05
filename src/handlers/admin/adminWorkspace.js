import { openModal, closeModal } from '../../utils/security.js?v=20261205_v2';
import { faIcon, resolveIconKey, avatarDataUri } from '../../utils/icons.js';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20261205_v9';
import { buildTableBlock, escapeHtml, getAdminIcon, getStatusBadge, buildSectionHighlights } from './adminTables.js?v=20261205_v15';
import { getAllUsers } from '../../storage/userStorage.js?v=20261205_v11';
import { getAllPartners } from '../../storage/partnerStorage.js?v=20261205_v15';
import { getAllTracks } from '../../storage/trackStorage.js';
import { getAllAuditLogs } from '../../storage/auditStorage.js';
import { getAllAcademicRecords } from '../../storage/academicStorage.js';
import { getAllTransfers } from '../../storage/transferStorage.js';
import { getAllDtrRecords } from '../../storage/dtrStorage.js';
import { getAllEvaluations } from '../../storage/evaluationStorage.js';
import { getAllAnnouncements } from '../../storage/announcementStorage.js?v=20260921_v2';
import { getSystemSettings } from '../../storage/systemSettingsStorage.js?v=20261112_v1';


export function renderAdminWorkspace(currentUser, section) {
  const data = currentUser?.config?.sections?.[section] || {};
  const hero = data.hero || {};
  const summaryCards = Array.isArray(data.summaryCards) ? data.summaryCards : [];
  const pendingCards = Array.isArray(data.pendingCards) ? data.pendingCards : [];
  const attendance = data.attendance || null;
  const activity = Array.isArray(data.activity) ? data.activity : [];
  const statItems = Array.isArray(data.stats) ? data.stats : [];
  const table = data.table || null;
  const filters = Array.isArray(data.filters) ? data.filters : [];
  const actions = Array.isArray(data.actions) ? data.actions : [];
  const items = Array.isArray(data.items) ? data.items : [];
  const progress = Array.isArray(data.progress) ? data.progress : [];
  const timeline = Array.isArray(data.timeline) ? data.timeline : [];
  const settings = Array.isArray(data.settings) ? data.settings : [];

  const renderSummaryCards = () => {
    const featuredCards = summaryCards.slice(0, 4);
    const supportingCards = summaryCards.slice(4);

    return featuredCards.length ? `
      <div class="admin-card-grid">
        ${featuredCards.map(card => `
          <article class="admin-stat-card" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:22px 18px;">
            <div class="admin-stat-icon" style="margin:0 auto 10px auto; display:flex; align-items:center; justify-content:center; width:44px; height:44px; border-radius:10px;">${getAdminIcon(card.icon || 'dashboard')}</div>
            <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; width:100%;">
              <p class="admin-stat-label" style="text-align:center; width:100%; margin:0 0 6px 0; font-size:14.5px; font-weight:500; color:#64748b;">${escapeHtml(card.label)}</p>
              <h4 style="text-align:center; width:100%; margin:0 0 4px 0; font-size:28px; font-weight:600; color:#0f172a; line-height:1.1; display:block;">${escapeHtml(card.value)}</h4>
              <span style="text-align:center; width:100%; display:block; color:#94a3b8; font-size:13.5px; font-weight:500;">${escapeHtml(card.detail || '')}</span>
            </div>
          </article>
        `).join('')}
      </div>
      ${supportingCards.length ? `
        <div class="admin-highlight-grid">
          ${supportingCards.map((card) => `
            <article class="admin-highlight-card" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:20px 18px;">
              <div class="admin-highlight-top" style="display:flex; align-items:center; justify-content:center; gap:8px; width:100%; margin-bottom:8px;">
                <span class="admin-highlight-label" style="text-align:center; font-size:14.5px; font-weight:500; color:#64748b;">${escapeHtml(card.label)}</span>
                <span class="admin-highlight-pill">Tracked</span>
              </div>
              <strong class="admin-highlight-value" style="text-align:center; width:100%; display:block; font-size:28px; font-weight:600; color:#0f172a; margin:0 0 4px 0; line-height:1.1;">${escapeHtml(card.value)}</strong>
              <p style="text-align:center; width:100%; margin:0; font-size:13.5px; color:#94a3b8;">${escapeHtml(card.detail || '')}</p>
            </article>
          `).join('')}
        </div>
      ` : ''}
    ` : '';
  };

  const renderActionButtons = () => actions.length ? `
    <div class="admin-action-row">
      ${actions.map(action => `
        <button class="admin-btn admin-btn-primary" type="button" data-admin-action="${escapeHtml(getActionKeyForLabel(action))}" data-modal-title="${escapeHtml(action)}">${getAdminIcon('dashboard')} ${escapeHtml(action)}</button>
      `).join('')}
    </div>
  ` : '';

  const renderAnnouncements = () => items.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Recent Announcements</strong>
        <div class="admin-pill">Communication</div>
      </div>
      <div class="admin-stack-list">
        ${items.map(item => `
          <article class="admin-stack-item">
            <div>
              <strong>${escapeHtml(item.title || '')}</strong>
              <p>${escapeHtml(item.detail || '')}</p>
            </div>
            ${item.status ? getStatusBadge(item.status) : ''}
          </article>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderAuditPanel = () => timeline.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Recent Audit Logs</strong>
        <div class="admin-pill">Audit</div>
      </div>
      <div class="admin-stack-list">
        ${timeline.map(item => `
          <article class="admin-stack-item">
            <div>
              <strong>${escapeHtml(item.title || '')}</strong>
              <p>${escapeHtml(item.detail || '')}</p>
            </div>
            <span class="admin-muted">${escapeHtml(item.time || '')}</span>
          </article>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderList = () => items.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Featured records</strong>
        <div class="admin-pill">Managed</div>
      </div>
      <div class="admin-stack-list">
        ${items.map(item => `
          <article class="admin-stack-item">
            <div>
              <strong>${escapeHtml(item.title || item.label || '')}</strong>
              <p>${escapeHtml(item.detail || '')}</p>
            </div>
            ${item.status ? getStatusBadge(item.status) : ''}
          </article>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderProgress = () => progress.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Progress Overview</strong>
        <div class="admin-pill">Updated</div>
      </div>
      <div class="admin-progress-list">
        ${progress.map(item => `
          <div class="admin-progress-item">
            <div class="admin-progress-meta">
              <span>${escapeHtml(item.label)}</span>
              <strong>${escapeHtml(item.value)}%</strong>
            </div>
            <div class="admin-progress-bar"><div style="width:${escapeHtml(item.value)}%; background:${escapeHtml(item.color || '#2563eb')};"></div></div>
          </div>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderTimeline = () => timeline.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Recent Activity</strong>
        <div class="admin-pill">Audit</div>
      </div>
      <div class="admin-stack-list">
        ${timeline.map(item => `
          <article class="admin-stack-item">
            <div>
              <strong>${escapeHtml(item.title || '')}</strong>
              <p>${escapeHtml(item.detail || '')}</p>
            </div>
            <span class="admin-muted">${escapeHtml(item.time || '')}</span>
          </article>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderSettings = (overrideSettings = settings) => overrideSettings.length ? `
    <section class="admin-panel-card">
      <div class="admin-panel-head">
        <strong>Configuration</strong>
        <div class="admin-pill">Preferences</div>
      </div>
      <div class="admin-settings-list">
        ${overrideSettings.map(item => `
          <div class="admin-setting-row">
            <span>${escapeHtml(item.label)}</span>
            <strong>${escapeHtml(item.value)}</strong>
          </div>
        `).join('')}
      </div>
    </section>
  ` : '';

  const renderDashboard = () => `
    <div class="admin-dashboard-shell admin-dashboard-home">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">${escapeHtml(hero.badge || 'Executive Dashboard')}</p>
          <h3>${escapeHtml(hero.title || 'Work Immersion Operations Overview')}</h3>
          <p>${escapeHtml(hero.subtitle || 'Monitor learner progress, approvals, partner engagement, and system health from one clean executive dashboard.')}</p>
        </div>
      </section>
      <div class="admin-dashboard-subhead" style="display: flex; align-items: center; justify-content: space-between; margin: 4px 0 0 0;">
        <h2 style="font-size: 20px; font-weight: 700; color: #1e293b; margin: 0; letter-spacing: -0.01em;">Dashboard</h2>
        <span class="badge badge-primary" style="text-transform: uppercase; font-size: 13px; font-weight: 700; letter-spacing: 0.05em; padding: 4px 12px; border-radius: 999px;">Administrator</span>
      </div>
      ${renderSummaryCards()}
      ${pendingCards.length ? `
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong>Pending Items</strong>
            <div class="admin-pill">Needs Attention</div>
          </div>
          <div class="admin-stack-list">
            ${pendingCards.map(card => `
              <article class="admin-stack-item" style="cursor: pointer; transition: background 0.15s ease;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background=''" onclick="window.adminNavigateToSection('${escapeHtml(card.targetSection || 'Dashboard')}')" title="Go to ${escapeHtml(card.targetSection || 'details')}">
                <div class="admin-stack-icon">${getAdminIcon(card.icon || 'pending')}</div>
                <div style="flex: 1;">
                  <strong>${escapeHtml(card.label)}</strong>
                  <p>${escapeHtml(card.detail || '')}</p>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="admin-badge admin-badge-warning">${escapeHtml(card.value || '0')}</span>
                  <i class="fa-solid fa-chevron-right" style="font-size: 13px; color: #94a3b8;"></i>
                </div>
              </article>
            `).join('')}
          </div>
        </section>
      ` : ''}
      <div class="admin-dashboard-grid">
        <section class="admin-panel-card admin-chart-card">
          <div class="admin-panel-head">
            <strong>Immersion Health</strong>
          </div>
          <div class="admin-chart-stack">
            ${(progress.length ? progress : []).map(item => `
              <div class="admin-chart-row">
                <div class="admin-chart-label"><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.value)}%</strong></div>
                <div class="admin-chart-track"><span style="width:${escapeHtml(item.value)}%; background:${escapeHtml(item.color || '#2563eb')};"></span></div>
              </div>
            `).join('')}
            ${!progress.length ? '<div class="admin-empty-state">No progress data available yet.</div>' : ''}
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong>Operational Snapshot</strong>
          </div>
          <div class="admin-summary-list">
            ${(statItems || []).map(item => `
              <div class="admin-summary-row">
                <span>${escapeHtml(item.label)}</span>
                <strong>${escapeHtml(item.value)}</strong>
              </div>
            `).join('')}
            ${(attendance?.items || []).map(item => `
              <div class="admin-summary-row">
                <span>${escapeHtml(item.label)}</span>
                <strong>${escapeHtml(item.value)}</strong>
              </div>
            `).join('')}
            ${!statItems.length && !attendance?.items?.length ? '<div class="admin-empty-state">No operational indicators available right now.</div>' : ''}
          </div>
        </section>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong>Latest Activities</strong>
          </div>
          <div class="admin-stack-list">
            ${(activity || []).map(item => `
              <article class="admin-stack-item">
                <div>
                  <strong>${escapeHtml(item.title || '')}</strong>
                  <p>${escapeHtml(item.detail || '')}</p>
                </div>
                <span class="admin-muted">${escapeHtml(item.time || '')}</span>
              </article>
            `).join('')}
            ${!activity.length ? '<div class="admin-empty-state">No recent activity to display.</div>' : ''}
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head" style="display:flex; justify-content:space-between; align-items:center;">
            <strong>Upcoming Follow-ups</strong>
            <button type="button" class="user-btn-primary-hero" style="height:28px; padding:0 12px; font-size:13.5px; border-radius:6px;" onclick="window.adminAddTask()"><i class="fa-solid fa-plus"></i> Add Task</button>
          </div>
          <div class="admin-analytics-panel">
            ${(Array.isArray(data.upcomingTasks) && data.upcomingTasks.length ? data.upcomingTasks : []).map(task => `
              <div class="admin-analytics-item" style="display:flex; justify-content:space-between; align-items:center;">
                <div style="display:flex; align-items:center; gap:8px;">
                  ${task.type === 'manual' && task.taskId ? `
                    <button type="button" class="admin-btn admin-btn-secondary" style="padding:2px 6px; border-radius:50%; font-size:12px;" title="Mark Done" onclick="window.adminMarkTaskDone(${task.taskId})"><i class="fa-solid fa-check"></i></button>
                  ` : '<i class="fa-solid fa-circle-dot" style="font-size:8px; color:#2563eb;"></i>'}
                  <span>${escapeHtml(task.title || '')}</span>
                </div>
                <strong>${escapeHtml(task.detail || '')}</strong>
              </div>
            `).join('')}
            ${!data.upcomingTasks?.length ? '<div class="admin-empty-state">No upcoming follow-ups at the moment.</div>' : ''}
          </div>
        </section>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong>Recent Announcements</strong>
          </div>
          <div class="admin-stack-list">
            ${(items || []).map(item => `
              <article class="admin-stack-item">
                <div>
                  <strong>${escapeHtml(item.title || '')}</strong>
                  <p>${escapeHtml(item.detail || '')}</p>
                </div>
                ${item.status ? getStatusBadge(item.status) : ''}
              </article>
            `).join('')}
            ${!items.length ? '<div class="admin-empty-state">No announcements published yet.</div>' : ''}
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong>Recent Audit Logs</strong>
          </div>
          <div class="admin-stack-list">
            ${(timeline || []).map(item => `
              <article class="admin-stack-item">
                <div>
                  <strong>${escapeHtml(item.title || '')}</strong>
                  <p>${escapeHtml(item.detail || '')}</p>
                </div>
                <span class="admin-muted">${escapeHtml(item.time || '')}</span>
              </article>
            `).join('')}
            ${!timeline.length ? '<div class="admin-empty-state">No audit activity recorded recently.</div>' : ''}
          </div>
        </section>
      </div>
    </div>
  `;

  const renderUserAccounts = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card user-accounts-hero-banner">
        <div class="user-hero-main-content">
          <div class="user-hero-icon-badge">
            <i class="fa-solid fa-users-gear"></i>
          </div>
          <div>
            <p class="admin-eyebrow"><i class="fa-solid fa-database"></i> Database Account Control</p>
            <h3>User Accounts & Role Permissions</h3>
            <p>Manage real SQL database accounts for Student Interns, Teacher Advisers, Industry Supervisors, and System Administrators.</p>
          </div>
        </div>
        <div class="user-hero-status-pill">
          <span class="pulse-live-dot"></span> Live MySQL Connection
        </div>
      </section>

      ${summaryCards.length ? `
        <div class="admin-card-grid user-summary-cards-grid">
          ${summaryCards.map((card, i) => {
            const icons = ['fa-user-graduate', 'fa-chalkboard-user', 'fa-building-user', 'fa-user-clock'];
            const iconBg = ['blue-bg', 'violet-bg', 'amber-bg', 'emerald-bg'][i % 4];
            return `
              <article class="admin-stat-card user-stat-card" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:22px 18px;">
                <div class="user-stat-icon-wrap ${iconBg}" style="margin:0 auto 10px auto; display:flex; align-items:center; justify-content:center; width:44px; height:44px; border-radius:10px;">
                  <i class="fa-solid ${icons[i % 4]}"></i>
                </div>
                <div class="user-stat-info" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; width:100%;">
                  <p class="admin-stat-label" style="text-align:center; width:100%; margin:0 0 6px 0; font-size:14.5px; font-weight:500; color:#64748b;">${escapeHtml(card.label)}</p>
                  <h4 style="text-align:center; width:100%; margin:0 0 4px 0; font-size:28px; font-weight:600; color:#0f172a; line-height:1.1; display:block;">${escapeHtml(card.value)}</h4>
                  <span class="user-stat-subtext" style="text-align:center; width:100%; display:block; color:#94a3b8; font-size:13.5px; font-weight:500;">Active DB Accounts</span>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : ''}

      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="add-user" data-modal-title="Add New User">
          <i class="fa-solid fa-user-plus"></i> Add New User Account
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="send-all-accounts" data-modal-title="Send All User Accounts" style="background:#0f766e; color:#ffffff; border:none; font-weight:700;">
          <i class="fa-solid fa-paper-plane"></i> Send All User Accounts
        </button>
      </div>

      <div style="margin-bottom: 20px;">
        <section class="admin-panel-card">
          <div class="admin-panel-head">
            <strong><i class="fa-solid fa-shield-halved"></i> Access Controls & System Security</strong>
            <div class="admin-pill">Security</div>
          </div>
          <div class="admin-summary-list" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;">
            <div class="admin-summary-row" style="border:none; background:#f8fafc; padding:10px 14px; border-radius:8px;"><span>Database Connection</span><strong style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Connected (PDO MySQL)</strong></div>
            <div class="admin-summary-row" style="border:none; background:#f8fafc; padding:10px 14px; border-radius:8px;"><span>Password Hash</span><strong style="color:#2563eb;"><i class="fa-solid fa-lock"></i> BCrypt Encrypted</strong></div>
            <div class="admin-summary-row" style="border:none; background:#f8fafc; padding:10px 14px; border-radius:8px;"><span>Audit Logging</span><strong style="color:#f59e0b;"><i class="fa-solid fa-clipboard-list"></i> Enabled</strong></div>
          </div>
        </section>
      </div>

      ${buildTableBlock('User Accounts', table, filters, 'User Profile', 'user')}
    </div>
  `;

  const renderAcademicSetup = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Academic Configuration</p>
          <h3>Academic Setup</h3>
          <p>Manage strands, sections, school years, and required immersion hours.</p>
        </div>
        <div class="admin-hero-badge">Academic</div>
      </section>

      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="add-academic" data-modal-title="Add Academic Record">
          <i class="fa-solid fa-plus"></i> Add Academic Record
        </button>
      </div>
      ${buildTableBlock('Academic Records', table, filters, 'Academic Record', 'academic')}
    </div>
  `;

  const renderTransferRequests = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Transfer Review</p>
          <h3>Host Company Change Requests</h3>
          <p>Review, approve, or reject student host company transfer requests.</p>
        </div>
        <div class="admin-hero-badge">Transfers</div>
      </section>

      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="add-transfer" data-modal-title="Add Transfer Request">
          <i class="fa-solid fa-plus"></i> Add Transfer Request
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-pdf" data-modal-title="Export Transfer Requests">
          <i class="fa-solid fa-file-pdf"></i> Export PDF
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-report" data-modal-title="Export Transfer Requests">
          <i class="fa-solid fa-file-excel"></i> Export Excel
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="print-report" data-modal-title="Print Transfer Requests">
          <i class="fa-solid fa-print"></i> Print Report
        </button>
      </div>

      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Transfer overview</strong><div class="admin-pill">Queue</div></div>
          <div class="admin-stack-list">
            <article class="admin-stack-item"><div><strong>Pending approvals</strong><p>Review student transfer requests awaiting your decision.</p></div><span class="admin-badge admin-badge-warning">Pending</span></article>
            <article class="admin-stack-item"><div><strong>Approved transfers</strong><p>Students successfully moved to new host companies.</p></div><span class="admin-badge admin-badge-success">Approved</span></article>
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Transfer actions</strong><div class="admin-pill">Control</div></div>
          <div class="admin-summary-list">
            <div class="admin-summary-row"><span>Approve transfer</span><strong>Updates placement</strong></div>
            <div class="admin-summary-row"><span>Reject transfer</span><strong>Requires remarks</strong></div>
            <div class="admin-summary-row"><span>View details</span><strong>Full request info</strong></div>
          </div>
        </section>
      </div>
      ${buildTableBlock('Transfer Requests', table, filters, 'Transfer Details', 'transfer')}
    </div>
  `;

  const renderPartnerPage = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Industry Oversight</p>
          <h3>Partner Industries & MOA Management</h3>
          <p>Track partner companies, capacity slots, MOA status, and assigned students.</p>
        </div>
        <div class="admin-hero-badge">Industries</div>
      </section>

      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="add-industry" data-modal-title="Add Partner Industry">
          <i class="fa-solid fa-plus"></i> Add Partner Industry
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminOpenMoaSignatoriesModal()" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-file-signature"></i> MOA Signatories &amp; Gov IDs
        </button>
      </div>
      ${buildTableBlock('Partner Industries', table, filters, 'Industry Profile', 'industry')}
    </div>
  `;

  const renderEvaluationPage = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Evaluation & Grading</p>
          <h3>Performance Evaluation & Grading</h3>
          <p>Manage supervisor (60%) and teacher (40%) evaluations and final grades.</p>
        </div>
        <div class="admin-hero-badge">Grading</div>
      </section>

      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="add-evaluation" data-modal-title="Add Evaluation">
          <i class="fa-solid fa-plus"></i> Add Evaluation
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-pdf" data-modal-title="Export Evaluations">
          <i class="fa-solid fa-file-pdf"></i> Export PDF
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="export-report" data-modal-title="Export Evaluations">
          <i class="fa-solid fa-file-excel"></i> Export Excel
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="print-report" data-modal-title="Print Evaluations">
          <i class="fa-solid fa-print"></i> Print Evaluations
        </button>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Grading formula</strong><div class="admin-pill">Weighted</div></div>
          <div class="admin-summary-list">
            <div class="admin-summary-row"><span>Industry Supervisor</span><strong>60%</strong></div>
            <div class="admin-summary-row"><span>Teacher Adviser</span><strong>40%</strong></div>
            <div class="admin-summary-row"><span>Final Grade</span><strong>Weighted average</strong></div>
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Evaluation status</strong><div class="admin-pill">Progress</div></div>
          <div class="admin-stack-list">
            <article class="admin-stack-item"><div><strong>Pending supervisor</strong><p>Awaiting industry supervisor evaluation.</p></div><span class="admin-badge admin-badge-warning">Pending</span></article>
            <article class="admin-stack-item"><div><strong>Evaluated & sealed</strong><p>Final grades released.</p></div><span class="admin-badge admin-badge-success">Sealed</span></article>
          </div>
        </section>
      </div>
      ${buildTableBlock('Evaluation Records', table, filters, 'Evaluation Details', 'evaluation')}
    </div>
  `;

  const renderReportsPage = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Data & Insights</p>
          <h3>Reports & Analytics</h3>
          <p>Generate master rosters, deployment summaries, compliance reports, and final grade reports.</p>
        </div>
        <div class="admin-hero-badge">Reports</div>
      </section>

      <div class="admin-reports-main-shell">
        <section class="admin-panel-card admin-report-filter-box">
          <div class="admin-report-filter-head">
            <div class="admin-report-filter-title-group">
              <div class="admin-report-filter-icon">
                <i class="fa-solid fa-sliders"></i>
              </div>
              <div>
                <strong class="admin-report-filter-heading">Report Filters &amp; Selection</strong>
                <p class="admin-report-filter-subheading">Select report dataset, apply academic strand &amp; school year parameters, or search records in real time</p>
              </div>
            </div>
            <div class="admin-report-filter-header-actions">
              <span class="admin-pill admin-pill-live"><i class="fa-solid fa-circle-dot"></i> Live MySQL</span>
            </div>
          </div>

          <div class="admin-report-filter-grid">
            <div class="admin-report-filter-item item-category">
              <label for="adminReportType">
                <span class="admin-report-filter-label"><i class="fa-solid fa-file-waveform"></i> Report Category</span>
                <div class="admin-report-select-wrap">
                  <select id="adminReportType" class="admin-report-control" onchange="window.adminOnReportTypeChange && window.adminOnReportTypeChange()">
                    <option value="student_assignment" selected>1. Student Placement &amp; Assignment Roster</option>
                    <option value="industry">2. Partner Industries &amp; MOA Directory</option>
                    <option value="teacher_monitoring">3. Teacher Coordinator Monitoring Report</option>
                    <option value="strand">4. Strand Distribution &amp; Statistics</option>
                    <option value="section">5. Section Immersion Performance &amp; Attendance</option>
                    <option value="attendance">6. Daily Attendance &amp; Shift Compliance</option>
                    <option value="document_compliance">7. Mandatory DepEd Document Compliance</option>
                    <option value="evaluation_grade">8. Consolidated Final Grades &amp; Evaluations (60/40)</option>
                    <option value="industry_capacity">9. Industry Slot Capacity &amp; Utilization</option>
                  </select>
                </div>
              </label>
            </div>

            <div class="admin-report-filter-item item-strand">
              <label for="adminReportStrand">
                <span class="admin-report-filter-label"><i class="fa-solid fa-graduation-cap"></i> Strand</span>
                <div class="admin-report-select-wrap">
                  <select id="adminReportStrand" class="admin-report-control" onchange="window.adminGenerateSelectedReport && window.adminGenerateSelectedReport()">
                    <option value="all">All Strands</option>
                    <option value="TVL-ICT">TVL-ICT</option>
                    <option value="STEM">STEM</option>
                    <option value="ABM">ABM</option>
                    <option value="HUMSS">HUMSS</option>
                  </select>
                </div>
              </label>
            </div>

            <div class="admin-report-filter-item item-sy">
              <label for="adminReportSy">
                <span class="admin-report-filter-label"><i class="fa-solid fa-calendar-days"></i> School Year</span>
                <div class="admin-report-select-wrap">
                  <select id="adminReportSy" class="admin-report-control" onchange="window.adminGenerateSelectedReport && window.adminGenerateSelectedReport()">
                    <option value="2026-2027" selected>2026-2027</option>
                    <option value="2025-2026">2025-2026</option>
                  </select>
                </div>
              </label>
            </div>

            <div class="admin-report-filter-item item-search">
              <label for="adminReportSearch">
                <span class="admin-report-filter-label"><i class="fa-solid fa-magnifying-glass"></i> Search Filter</span>
                <div class="admin-report-input-wrap">
                  <input type="text" id="adminReportSearch" class="admin-report-control" placeholder="Filter by student, teacher, or company..." oninput="window.adminFilterReportRows && window.adminFilterReportRows()" />
                </div>
              </label>
            </div>
          </div>
        </section>

        <div id="adminReportLiveContainer" class="admin-report-live-container" style="margin-top:16px;">
          ${buildTableBlock('Reports', table, filters, 'Report Details', 'report')}
        </div>
      </div>
    </div>
  `;

  const renderAnnouncementPage = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Communication Center</p>
          <h3>System Announcements</h3>
          <p>Create, edit, and publish announcements to students, teachers, and supervisors.</p>
        </div>
        <div class="admin-hero-badge">Announcements</div>
      </section>
      <div class="admin-action-row user-accounts-action-bar">
        <button class="admin-btn admin-btn-primary user-btn-primary-hero" type="button" data-admin-action="create-announcement" data-modal-title="Create Announcement">
          <i class="fa-solid fa-plus"></i> Create Announcement
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="preview-announcement" data-modal-title="Preview Announcement">
          <i class="fa-solid fa-eye"></i> Preview Notice
        </button>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Publishing queue</strong><div class="admin-pill">Message center</div></div>
          <div class="admin-stack-list">
            <article class="admin-stack-item"><div><strong>Create announcement</strong><p>Draft content for students, teachers, or supervisors.</p></div><span class="admin-badge admin-badge-success">Ready</span></article>
            <article class="admin-stack-item"><div><strong>Review and edit</strong><p>Update audience, priority, and publication status.</p></div><span class="admin-badge admin-badge-warning">Review</span></article>
          </div>
        </section>
        ${renderList()}
      </div>
      ${buildTableBlock('Announcements', table, filters, 'Announcement Preview', 'announcement')}
    </div>
  `;

  const renderAuditPage = () => `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Security & Accountability</p>
          <h3>Audit Logs & Maintenance</h3>
          <p>Monitor system activity, administrative actions, and operational health.</p>
        </div>
        <div class="admin-hero-badge">Audit</div>
      </section>
      ${renderSummaryCards()}
      <div class="admin-action-row">
        <button class="admin-btn admin-btn-primary" type="button" data-admin-action="download-backup" data-modal-title="Download SQL Backup">${getAdminIcon('export')} Download SQL Backup</button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="system-health" data-modal-title="System Health">${getAdminIcon('monitoring')} System Operational Health</button>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Activity snapshot</strong><div class="admin-pill">Security</div></div>
          <div class="admin-stack-list">
            <article class="admin-stack-item"><div><strong>Login history</strong><p>Review successful and failed access attempts.</p></div><span class="admin-badge admin-badge-success">Tracked</span></article>
            <article class="admin-stack-item"><div><strong>Administrative actions</strong><p>Monitor announcements, resets, and configuration changes.</p></div><span class="admin-badge admin-badge-neutral">Audited</span></article>
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Backup & Health</strong><div class="admin-pill">Maintenance</div></div>
          <div class="admin-summary-list">
            <div class="admin-summary-row"><span>SQL Backup</span><strong style="color:#10b981;"><i class="fa-solid fa-database"></i> Connected (tshs_portal)</strong></div>
            <div class="admin-summary-row"><span>System Health</span><strong style="color:#10b981;"><i class="fa-solid fa-circle-check"></i> Operational (PDO MySQL)</strong></div>
            <div class="admin-summary-row"><span>Database Export</span><strong style="color:#2563eb;"><i class="fa-solid fa-file-export"></i> Real-Time SQL Dump Ready</strong></div>
          </div>
        </section>
      </div>
      ${buildTableBlock('Audit Logs & Maintenance', table, filters, 'Activity Detail', 'audit')}
    </div>
  `;

  const renderSettingsPage = () => {
    const sysSettings = getSystemSettings() || {};
    const academicYear = String(sysSettings.academicYear || '2026-2027').trim() || '2026-2027';
    const requiredHours = String(Number(sysSettings.requiredHours) || 80);
    const docsList = Array.isArray(sysSettings.requiredDocuments)
      ? sysSettings.requiredDocuments.map(d => String(d).trim()).filter(Boolean)
      : String(sysSettings.requiredDocuments || '').split(',').map(d => d.trim()).filter(Boolean);
    const requiredDocsText = docsList.length ? docsList.join(', ') : 'Resume, MOA, DTR, Evaluation';
    const requiredDocsCount = docsList.length;
    const notificationsEnabled = sysSettings.notificationsEnabled !== false;
    const notificationsLabel = notificationsEnabled ? 'Enabled' : 'Disabled';
    const liveSettingsRows = [
      { label: 'System settings', value: 'Configured' },
      { label: 'Academic year', value: academicYear },
      { label: 'Work hour requirement', value: `${requiredHours} hours` },
      { label: 'Required documents', value: requiredDocsText },
      { label: 'Notifications', value: notificationsLabel }
    ];

    return `
    <div class="admin-dashboard-shell">
      <section class="admin-hero-card">
        <div>
          <p class="admin-eyebrow">Configuration Center</p>
          <h3>Settings</h3>
          <p>Adjust system preferences, academic configuration, and account settings.</p>
        </div>
        <div class="admin-hero-badge">Settings</div>
      </section>
      <div class="admin-action-row">
        <button class="admin-btn admin-btn-primary" type="button" data-admin-action="save-settings" data-modal-title="Save Settings">${getAdminIcon('settings')} Save</button>
        <button class="admin-btn admin-btn-secondary" type="button" onclick="window.adminOpenAttendanceSettingsModal()" style="display:inline-flex; align-items:center; gap:6px;">
          <i class="fa-solid fa-clock"></i> Shift Schedule &amp; Late Threshold
        </button>
        <button class="admin-btn admin-btn-secondary" type="button" data-admin-action="reset-settings" data-modal-title="Reset Settings">Reset</button>
      </div>
      <div class="admin-grid-two">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>System Information</strong><div class="admin-pill">Core</div></div>
          <div class="admin-settings-list">
            <div class="admin-setting-row"><span>Academic Year</span><strong>${escapeHtml(academicYear)}</strong></div>
            <div class="admin-setting-row"><span>Required Work Hours</span><strong>${escapeHtml(requiredHours)} hours</strong></div>
            <div class="admin-setting-row"><span>Required Documents</span><strong>${requiredDocsCount} ${requiredDocsCount === 1 ? 'item' : 'items'}</strong></div>
            <div class="admin-setting-row"><span>Notifications</span><strong>${notificationsLabel}</strong></div>
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><strong>Configuration form</strong><div class="admin-pill">Editable</div></div>
          <div class="admin-form">
            <label><span>Academic year</span><input id="adminConfigAcademicYear" name="academicYear" type="text" value="${escapeHtml(academicYear)}" /></label>
            <label><span>Required hours</span><input id="adminConfigRequiredHours" name="hours" type="text" value="${escapeHtml(requiredHours)}" /></label>
            <label><span>Required documents</span><input id="adminConfigRequiredDocs" name="documents" type="text" value="${escapeHtml(requiredDocsText)}" /></label>
            <label><span>Notifications</span><select id="adminConfigNotifications" name="notifications"><option value="Enabled" ${notificationsEnabled ? 'selected' : ''}>Enabled</option><option value="Disabled" ${!notificationsEnabled ? 'selected' : ''}>Disabled</option></select></label>
          </div>
        </section>
      </div>
      ${renderThemeSettingsCard({ cardClass: 'admin-panel-card theme-settings-card--admin', showBadge: false })}
      ${renderSettings(liveSettingsRows)}
    </div>
  `;
  };

  const renderProfilePage = () => {
    let savedAdmin = {};
    try {
      const raw = localStorage.getItem('capstone_admin_profile');
      if (raw) savedAdmin = JSON.parse(raw) || {};
    } catch (e) {}
    const fullName = currentUser?.displayName || currentUser?.fullName || [savedAdmin.firstName, savedAdmin.lastName].filter(Boolean).join(' ') || currentUser?.username || 'System Administrator';
    const email = currentUser?.email || savedAdmin.email || 'Not specified';
    const phone = currentUser?.contactNumber || savedAdmin.phone || '0917-000-9090';
    const department = savedAdmin.department || 'Senior High School Department';
    const photo = currentUser?.photo || savedAdmin.photo || '';
    const avatarUri = photo || avatarDataUri(fullName, 140);

    return `
      <div class="admin-page">
        <section class="admin-hero admin-hero-compact">
          <div>
            <p class="admin-eyebrow">Admin Workspace</p>
            <h3>My Profile</h3>
            <p>View and manage your administrator account details and security credentials.</p>
          </div>
          <div class="admin-hero-badge">Administrator</div>
        </section>
        <div class="admin-action-row">
          <button class="admin-btn admin-btn-primary" type="button" data-profile-action="edit-profile">
            <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i> Edit Profile
          </button>
          <button class="admin-btn admin-btn-secondary" type="button" data-profile-action="change-password">
            <i class="fa-solid fa-key" aria-hidden="true"></i> Change Password
          </button>
        </div>
        <div class="admin-grid-two">
          <section class="admin-panel-card" style="display:flex; align-items:center; gap:18px; flex-wrap:wrap;">
            <img src="${escapeHtml(avatarUri)}" alt="${escapeHtml(fullName)}" style="width:84px; height:84px; border-radius:50%; object-fit:cover; border:3px solid #182f4c;" />
            <div>
              <h4 style="margin:0 0 4px 0; font-size:18px; color:#0f172a;">${escapeHtml(fullName)}</h4>
              <p style="margin:0 0 6px 0; font-size:14.5px; color:#64748b;">${escapeHtml(department)}</p>
              <span class="admin-pill">Active Administrator</span>
            </div>
          </section>
          <section class="admin-panel-card">
            <div class="admin-panel-head"><strong>Account Information</strong><div class="admin-pill">Account</div></div>
            <div class="admin-settings-list">
              <div class="admin-setting-row"><span>System ID</span><strong>${escapeHtml(String(currentUser?.dbId || currentUser?.id || 'N/A'))}</strong></div>
              <div class="admin-setting-row"><span>Username</span><strong>${escapeHtml(currentUser?.username || 'admin')}</strong></div>
              <div class="admin-setting-row"><span>Email</span><strong>${escapeHtml(email)}</strong></div>
              <div class="admin-setting-row"><span>Phone</span><strong>${escapeHtml(phone)}</strong></div>
            </div>
          </section>
        </div>
      </div>
    `;
  };

  switch (section) {
    case 'User Accounts':
      return renderUserAccounts();
    case 'Academic Setup':
      return renderAcademicSetup();
    case 'Host Company Change Requests':
      return renderTransferRequests();
    case 'Partner Industries & MOA':
      return renderPartnerPage();
    case 'Performance Evaluation':
      return renderEvaluationPage();
    case 'Reports & Analytics':
      return renderReportsPage();
    case 'System Announcements':
      return renderAnnouncementPage();
    case 'Audit Logs & Maintenance':
      return renderAuditPage();
    case 'Profile':
      return renderProfilePage();
    case 'Settings':
      return renderSettingsPage();
    default:
      return renderDashboard();
  }
}

if (typeof window !== 'undefined') {
  window.adminNavigateToSection = function(section) {
    if (typeof window.navigateToSection === 'function') {
      window.navigateToSection(section);
    } else {
      window.dispatchEvent(new CustomEvent('admin:navigate-section', { detail: { section } }));
    }
  };
}

