export default {
  name: 'Administrator',
  nav: [
    'Dashboard',
    'User Accounts',
    'Supervisor ID Verification',
    'Academic Setup',
    'Partner Industries & MOA',
    'Reports & Analytics',
    'System Announcements',
    'Audit Logs & Maintenance'
  ],
  kpis: [
    { label: 'Students', value: '0' },
    { label: 'Teachers', value: '0' },
    { label: 'Industries', value: '0' },
    { label: 'Active Records', value: '0' }
  ],
  actions: [],
  sections: {
    Dashboard: {
      hero: {
        title: 'Work Immersion Operations Overview',
        subtitle: 'Monitor learner progress, approvals, partner engagement, and system health from one clean executive dashboard.',
        badge: 'Executive Dashboard'
      },
      summaryCards: [
        { icon: 'students', label: 'Total Students', value: '0', detail: 'Active immersion learners' },
        { icon: 'assigned', label: 'Active Placements', value: '0', detail: 'Students deployed to partners' },
        { icon: 'industries', label: 'Partner Host Companies', value: '0', detail: 'Registered partner organizations' },
        { icon: 'moa', label: 'Active MOAs', value: '0', detail: 'Currently valid agreements' },
        { icon: 'warning', label: 'Items Needing Attention', value: '0', detail: 'Review required' }
      ],
      pendingCards: [
        { icon: 'documents', label: 'Student Documents Waiting', value: '0', detail: 'Awaiting approval' },
        { icon: 'clock', label: 'Daily Time In / Time Out Logs', value: '0', detail: 'Pending DTR review' },
        { icon: 'book', label: 'Daily Student Journals', value: '0', detail: 'Awaiting teacher verification' }
      ],
      attendance: {
        title: 'Attendance Summary',
        items: [
          { label: 'Present', value: '0%' },
          { label: 'Late', value: '0%' },
          { label: 'Absent', value: '0%' }
        ]
      },
      activity: [],
      stats: [],
      items: [],
      progress: [],
      timeline: [],
      upcomingTasks: []
    },
    'User Accounts': {
      hero: {
        title: 'User Accounts & Roles',
        subtitle: 'Manage student, teacher, supervisor, and administrator accounts with role-based controls.',
        badge: 'Account Control Center'
      },
      summaryCards: [
        { icon: 'students', label: 'Student Interns', value: '0' },
        { icon: 'teachers', label: 'Teacher Advisers', value: '0' },
        { icon: 'factory', label: 'Industry Supervisors', value: '0' },
        { icon: 'lock', label: 'Pending Activation', value: '0' }
      ],
      table: {
        columns: ['USER INFORMATION', 'ROLE', 'EMAIL', 'USERNAME', 'STATUS', 'ACTION'],
        rows: []
      },
      filters: ['Search users', 'Filter by role', 'Filter by status']
    },
    'Supervisor ID Verification': {
      hero: {
        title: 'Supervisor ID Verification',
        subtitle: 'Inspect submitted government-issued IDs and masked BIR TINs from industry supervisors.',
        badge: 'RA 10173 Accreditation Review'
      }
    },
    'Academic Setup': {
      hero: {
        title: 'Academic Setup',
        subtitle: 'Manage strands, sections, school years, and required immersion hours.',
        badge: 'Academic Configuration'
      },
      summaryCards: [
        { icon: 'calendar', label: 'Academic Term', value: '2026-2027' },
        { icon: 'monitoring', label: 'Core System Version', value: '2.4.1' },
        { icon: 'export', label: 'Last SQL Backup', value: 'Aug 09, 2026' },
        { icon: 'active', label: 'System State', value: 'Operational' }
      ],
      table: {
        columns: ['Strand Code', 'Strand Full Name', 'Section Name', 'School Year', 'Required Hours', 'Status', 'Action'],
        rows: []
      },
      filters: []
    },
    'Host Company Change Requests': {
      hero: {
        title: 'Host Company Change Requests',
        subtitle: 'Review, approve, or reject student host company transfer requests.',
        badge: 'Transfer Review'
      },
      summaryCards: [
        { icon: 'pending', label: 'Total Requests', value: '0' },
        { icon: 'clock', label: 'Pending Requests', value: '0' },
        { icon: 'active', label: 'Approved Transfers', value: '0' },
        { icon: 'warning', label: 'Rejected Transfers', value: '0' }
      ],
      table: {
        columns: ['Student Details', 'Transfer Route', 'Reason', 'Date Submitted', 'Status', 'Action'],
        rows: []
      },
      filters: ['Search requests', 'Filter by status']
    },
    'Partner Industries & MOA': {
      hero: {
        title: 'Partner Industries & MOA Management',
        subtitle: 'Track partner companies, capacity slots, MOA status, and assigned students.',
        badge: 'Industry Oversight'
      },
      summaryCards: [
        { icon: 'industries', label: 'Total Host Companies', value: '0' },
        { icon: 'slots', label: 'Total Capacity Slots', value: '0' },
        { icon: 'moa', label: 'Active MOUs / MOAs', value: '0' },
        { icon: 'warning', label: 'Expiring Contracts', value: '0' }
      ],
      table: {
        columns: ['Company Name', 'Industry Sector', 'Slot Capacity', 'Worksite Address', 'Contact Person', 'Email', 'Phone', 'MOA Status', 'Action'],
        rows: []
      },
      filters: ['Search companies', 'Filter by MOA status']
    },
    'Performance Evaluation': {
      hero: {
        title: 'Performance Evaluation & Grading',
        subtitle: 'Manage supervisor (60%) and teacher (40%) evaluations and final grades.',
        badge: 'Evaluation & Grading'
      },
      summaryCards: [
        { icon: 'students', label: 'Total Students for Grading', value: '0' },
        { icon: 'star', label: 'Supervisor Evaluated', value: '0' },
        { icon: 'teachers', label: 'Teacher Evaluated', value: '0' },
        { icon: 'active', label: 'Sealed Final Grades Released', value: '0' }
      ],
      table: {
        columns: ['Student Details', 'Strand', 'Host Company', 'Supervisor Rating', 'Teacher Rating', 'Final Grade', 'Status', 'Action'],
        rows: []
      },
      filters: ['Search students', 'Filter by strand', 'Filter by status']
    },
    'Reports & Analytics': {
      hero: {
        title: 'Reports & Analytics',
        subtitle: 'Generate master rosters, deployment summaries, compliance reports, and final grade reports.',
        badge: 'Data & Insights'
      },
      summaryCards: [
        { icon: 'students', label: 'Total Enrolled Students', value: '0' },
        { icon: 'assigned', label: 'Active Placements', value: '0' },
        { icon: 'attendance', label: 'Attendance Rate', value: '0%' },
        { icon: 'star', label: 'Evaluation Completion Rate', value: '0%' },
        { icon: 'documents', label: 'Portfolio Clearance Rate', value: '0%' }
      ],
      table: {
        columns: ['Student Name', 'Strand', 'Assigned Host Partner', 'Teacher Coordinator', 'Academic Status', 'Actions'],
        rows: []
      },
      filters: ['Report Type', 'Search', 'Strand', 'Company', 'Placement Status']
    },
    'System Announcements': {
      hero: {
        title: 'System Announcements',
        subtitle: 'Create, edit, and publish announcements to students, teachers, and supervisors.',
        badge: 'Communication Center'
      },
      summaryCards: [
        { icon: 'announcements', label: 'Total Announcements', value: '0' },
        { icon: 'students', label: 'Broadcast to Students', value: '0' },
        { icon: 'teachers', label: 'Broadcast to Teachers', value: '0' },
        { icon: 'factory', label: 'Broadcast to Supervisors', value: '0' }
      ],
      table: {
        columns: ['Title', 'Target Audience', 'Priority', 'Status', 'Created', 'Action'],
        rows: []
      },
      filters: ['Search announcements', 'Filter by audience', 'Filter by priority']
    },
    'Audit Logs & Maintenance': {
      hero: {
        title: 'Audit Logs & Maintenance',
        subtitle: 'Monitor system activity, administrative actions, and operational health.',
        badge: 'Security & Accountability'
      },
      summaryCards: [
        { icon: 'audit', label: 'Total Audit Trail Entries', value: '0' },
        { icon: 'login', label: 'User Logins Today', value: '0' },
        { icon: 'admin', label: 'Administrative Actions', value: '0' },
        { icon: 'documents', label: 'Document & Grade Actions', value: '0' }
      ],
      table: {
        columns: ['Date & Timestamp', 'User Profile', 'Email', 'Role', 'System Module', 'Action Title', 'Description', 'IP Address'],
        rows: []
      },
      filters: ['Search logs', 'Filter by module', 'Filter by role']
    },
    Settings: {
      hero: {
        title: 'Settings',
        subtitle: 'Adjust system preferences, academic configuration, and account settings.',
        badge: 'Configuration Center'
      },
      summaryCards: [
        { icon: 'calendar', label: 'Academic Year', value: '2026-2027' },
        { icon: 'clock', label: 'Required Hours', value: '80 hrs' },
        { icon: 'box', label: 'Required Documents', value: '7 Items' },
        { icon: 'bell', label: 'Notifications', value: 'Enabled' }
      ],
      settings: [
        { label: 'System settings', value: 'Configured' },
        { label: 'Academic year', value: '2026-2027' },
        { label: 'Work hour requirement', value: '80 hours' },
        { label: 'Required documents', value: 'Resume, MOA, DTR, Evaluation, Endorsement' }
      ]
    }
  }
};
