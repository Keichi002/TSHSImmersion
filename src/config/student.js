export default {
  name: 'Student',
  nav: ['Dashboard', 'Requirements & Documents', 'Attendance', 'Accomplishment Report', 'Digital Portfolio', 'Announcements', 'Help / Guidelines'],
  kpis: [],
  actions: [],
  sections: {
    'Executive Overview': {
      intro: 'Your command center for tracking immersion progress, requirements, and upcoming tasks.'
    },
    Dashboard: {
      intro: '',
      assignedIndustry: '',
      assignedCoordinator: ''
    },
    Profile: {
      intro: 'Your student profile, assigned immersion details, and job description.',
      fullName: '',
      lrn: '',
      track: '',
      strand: '',
      dob: '',
      gender: '',
      address: '',
      contact: '',
      email: '',
      guardian: '',
      guardianContact: '',
      schoolYear: '2026-2027',
      semester: '1st Semester',
      section: '',
      company: '',
      jobTitle: '',
      jobDescription: '',
      coordinator: '',
      teacherAdviser: '',
      teacherEmail: '',
      companyAddress: '',
      workplaceSupervisor: '',
      supervisorContact: '',
      photo: '',
      subnav: [
        { id: 'info', label: 'My Profile' }
      ]
    },
    'Requirements & Documents': {
      intro: 'Submit, track, review, and keep your immersion requirements organized in one place.'
    },
    Attendance: {
      intro: 'Log your attendance with biometric Face ID verification and review your shift history.',
      requiredHours: 80,
      subnav: [
        { id: 'log', label: 'Time In / Time Out' },
        { id: 'history', label: 'Attendance History' }
      ]
    },

    'Accomplishment Report': {
      intro: 'Submit and manage your daily accomplishment reports and learning journals.',
      subnav: [
        { id: 'management', label: 'Daily Accomplishment Journals' },
        { id: 'add', label: 'Add Journal Entry' }
      ]
    },
    'Digital Portfolio': {
      intro: 'Your complete digital portfolio showcasing all immersion accomplishments.',
      subnav: [
        { id: 'overview', label: 'Portfolio Overview' },
        { id: 'activities', label: 'Activities' },
        { id: 'dtr', label: 'Appendix A (DTR)' },
        { id: 'accomplishments', label: 'Accomplishment Reports' },
        { id: 'reflection', label: 'My Reflection' },
        { id: 'checklist', label: 'Completeness Check' },
        { id: 'generate', label: 'Generate & Download' }
      ]
    },
    Progress: {
      intro: 'Monitor your completion percentage, attendance progress, document status, and report completion.'
    },
    Announcements: {
      intro: 'Latest announcements from school, coordinator, and industry partners.'
    },
    Notifications: {
      intro: 'View attendance alerts, document approvals, grade notifications, and system messages.',
      items: []
    },
    Settings: {
      intro: 'Manage your student account and notification preferences.'
    },
    'Help / Guidelines': {
      intro: 'Official DepEd Work Immersion guidelines, rules, procedures, and coordinator contact details.'
    }
  }
};
