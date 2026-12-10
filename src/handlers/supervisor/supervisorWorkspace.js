import {
  renderSectionShell,
  renderDashboardOverview,
  renderAssignedStudents,
  renderSupervisorMoa,
  renderDtrVerification,
  renderJournalsAccomplishments,
  renderSupervisorProfile,
  renderSupervisorSettings
} from './supervisorSections.js?v=20261210_v58';
import { renderSupervisorAppraisals } from './supervisorAppraisals.js?v=20261210_v58';

export function renderSupervisorWorkspace(currentUser, currentSection) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  window.__supervisorCtx = currentUser;
  window.__supervisorActiveSection = currentSection || 'Dashboard Overview';
  const sectionData = currentUser.config?.sections?.[currentSection] || {};

  switch (currentSection) {
    case 'Dashboard Overview':
    case 'Dashboard':
      return renderDashboardOverview(currentUser);
    case 'Assigned Student':
    case 'Assigned Student Interns':
    case 'Assigned Students':
      return renderAssignedStudents(currentUser);
    case 'MOA':
      return renderSupervisorMoa(currentUser);
    case 'Attendance DTR Verification':
    case 'Attendance Monitoring':
      return renderDtrVerification(currentUser);
    case 'Daily Learning Journal':
    case 'Accomplishment Report':
    case 'Journals & Accomplishments':
    case 'Daily Accomplishment Reports':
      return renderJournalsAccomplishments(currentUser);
    case 'Evaluation & Feedback':
    case 'Supervisor Evaluations':
    case 'Supervisor Appraisals':
      return renderSupervisorAppraisals(currentUser);
    case 'Profile':
      return renderSupervisorProfile(currentUser);
    case 'Settings':
      return renderSupervisorSettings(currentUser);
    default:
      return renderSectionShell('Dashboard Overview', sectionData.intro || '', '<p class="supervisor-muted">Select a section from the navigation.</p>');
  }
}
