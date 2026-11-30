export default {
  name: "Adviser / Teacher Monitoring",
  nav: [
    "Dashboard",
    "Student Management",
    "Document Compliance & Review",
    "DTR & Attendance Monitoring",
    "Daily Learning Journals",
    "Activity Bank",
    "Monitoring",
    "MOA",
    "Digital Portfolio Progress & Clearance",
    "Class Record",
    "Announcements",
    "Reports"
  ],
  actions: [],
  sections: {
    Dashboard: {
      intro: "",
      welcome: {
        name: "Teacher / Coordinator",
        role: "Work Immersion Teacher",
        school: "Tagoloan Senior High School"
      }
    },
    Profile: {
      intro: "Manage your profile, contact details, and account preferences.",
      profile: {
        fullName: "",
        roleTitle: "Work Immersion Teacher",
        photo: ""
      },
      contact: {
        email: "",
        phone: "",
        office: ""
      },
      account: {
        username: "",
        lastLogin: "",
        status: "Active"
      }
    },
    "Student Management": {
      intro: "Review and monitor all assigned students, their progress, deployment status, and current company assignment.",
      subnav: [
        { id: 'list', label: 'My Students' },
        { id: 'assign', label: 'Assign / Transfer' },
        { id: 'job', label: 'Job Descriptions' },
        { id: 'accounts', label: 'Student Accounts' }
      ]
    },
    "Document Compliance & Review": {
      intro: "Audit, view, and approve student mandatory documents with version control and revision tracking.",
      subnav: [
        { id: 'pending', label: 'Pending Review' },
        { id: 'approved', label: 'Approved' },
        { id: 'returned', label: 'Returned' },
        { id: 'compliance', label: 'Compliance Report' }
      ]
    },
    "DTR & Attendance Monitoring": {
      intro: "Audit daily shift logs, verify rendered hours, detect absences, and manage make-up duties.",
      subnav: [
        { id: 'daily', label: 'Daily Attendance' },
        { id: 'flagged', label: 'Flagged Records' },
        { id: 'absences', label: 'Absence Log' },
        { id: 'alerts', label: 'Attendance Alerts' }
      ]
    },
    "Daily Learning Journals": {
      intro: "Review student daily journals, provide feedback, and validate with attendance records.",
      subnav: [
        { id: 'pending', label: 'Pending Review' },
        { id: 'approved', label: 'Approved' },
        { id: 'returned', label: 'Returned' }
      ]
    },
    "Activity Bank": {
      intro: "Create, manage, and distribute advisory-wide custom activities for student digital portfolios."
    },
    "Immersion Evaluation & Grading": {
      intro: "Official Teacher 40% grading: 4-domain evaluation form and automatic grade calculation.",
      subnav: [
        { id: 'form', label: 'Evaluation Form' },
        { id: 'list', label: 'Submitted Evaluations' }
      ]
    },
    "Class Record": {
      intro: "Class record view: section-filtered list of all students with supervisor and teacher grades and final computed grade.",
      subnav: [
        { id: 'grades', label: 'Final Grades (60/40)' },
        { id: 'export', label: 'Export Class Record' }
      ]
    },
    "Digital Portfolio Progress & Clearance": {
      intro: "Monitor student portfolio readiness and graduation clearance status."
    },
    Monitoring: {
      intro: "View student roster, industry placement summary, and attendance monitoring across all assigned students.",
      subnav: [
        { id: 'students', label: 'Student Roster' },
        { id: 'industries', label: 'Industry Placement' },
        { id: 'attendance', label: 'Attendance Summary' }
      ]
    },
    MOA: {
      intro: "Send Memorandum of Agreement (MOA) documents to available partner host companies and manage partner MOA records."
    },
    Reports: {
      intro: "Generate summary reports for student progress, attendance, evaluation, document compliance, and grade records.",
      subnav: [
        { id: 'student_assignment', label: 'Student Assignment' },
        { id: 'attendance', label: 'Attendance Report' },
        { id: 'document_compliance', label: 'Document Compliance' },
        { id: 'evaluation_grade', label: 'Grades Report' },
        { id: 'industry', label: 'Industry Report' }
      ]
    },
    "Student Portal Accounts": {
      intro: "Manage student portal access, account creation, and password resets."
    },
    "Company Change Requests": {
      intro: "Process and approve student company transfer requests."
    },
    Announcements: {
      intro: "Create and publish announcements for students and supervisors.",
      posts: []
    },
    Notifications: {
      intro: "Monitor document submissions, attendance alerts, evaluation reminders, and system notices.",
      items: []
    },
    Settings: {
      intro: "Update your account password and notification settings.",
      preferences: [
        { label: "Document update alerts", enabled: true },
        { label: "Attendance alerts", enabled: true },
        { label: "Evaluation reminders", enabled: false }
      ]
    }
  }
};
