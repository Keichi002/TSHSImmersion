export default {
  name: "Industry Supervisor",
  nav: [
    "Dashboard Overview",
    "Assigned Student",
    "MOA",
    // "Attendance DTR Verification", // Hidden from sidebar for now; section & DTR data preserved
    "Daily Learning Journal",
    "Evaluation & Feedback"
  ],
  actions: [],
  sections: {
    "Dashboard Overview": {
      intro: "",
      welcome: {
        name: "Industry Supervisor",
        company: "",
        role: "Industry Supervisor",
        companyAddress: "",
        industry: ""
      }
    },
    Profile: {
      intro: "Review and manage your supervisor profile, host company affiliation, and account preferences.",
      profile: {
        fullName: "",
        roleTitle: "Industry Supervisor",
        company: "",
        photo: ""
      },
      company: {
        name: "",
        address: "",
        contactPerson: "",
        industry: ""
      },
      contact: {
        email: "",
        phone: "",
        website: ""
      },
      account: {
        username: "",
        lastLogin: "",
        status: "Active"
      }
    },
    "Assigned Student": {
      intro: "Track and review all student interns deployed to your host company.",
      subnav: [
        { id: 'list', label: 'Intern List' },
        { id: 'job', label: 'Job Descriptions' }
      ]
    },
    MOA: {
      intro: "View, download, and formally receive Memorandum of Agreement (MOA) documents sent to your host company."
    },
    "Attendance DTR Verification": {
      intro: "View assigned student intern daily attendance logs, clock-in/clock-out times, and rendered hours."
    },
    "Daily Learning Journal": {
      intro: "View student daily learning journals and provide supervisor remarks."
    },
    "Evaluation & Feedback": {
      intro: "Conduct official DepEd 60% Work Immersion performance evaluations and seal evaluations for assigned student interns.",
      subnav: [
        { id: 'form', label: 'Evaluation Form' },
        { id: 'submitted', label: 'Submitted Evaluations' }
      ],
      criteria: [
        { key: 'nature_of_business',       label: 'Nature of Business' },
        { key: 'products_services',         label: 'Products & Services' },
        { key: 'target_clientele',          label: 'Target Clientele' },
        { key: 'organizational_structure',  label: 'Organizational Structure' },
        { key: 'company_rules',             label: 'Company Rules & Regulations' },
        { key: 'safety_quality',            label: 'Safety & Quality Standards' },
        { key: 'dtr_compliance',            label: 'DTR & Attendance Compliance' },
        { key: 'daily_journal',             label: 'Daily Journal Completeness' },
        { key: 'hands_on_performance',      label: 'Hands-on Work Performance' },
        { key: 'punctuality',               label: 'Punctuality & Work Ethic' },
        { key: 'grooming',                  label: 'Grooming & Personal Appearance' },
        { key: 'behavior',                  label: 'Behavior & Interpersonal Relations' }
      ],
      endorsementOptions: [
        'Highly Recommended for Employment',
        'Recommended for Employment',
        'Recommended with Reservations',
        'Not Recommended'
      ]
    },
    Settings: {
      intro: "Update your password, account preferences, and notification settings.",
      preferences: [
        { label: "Attendance alerts", enabled: true },
        { label: "Journal submission alerts", enabled: true },
        { label: "Milestone report alerts", enabled: true },
        { label: "System notifications", enabled: false }
      ]
    }
  }
};
