export default {
  name: "Teacher Monitoring",
  nav: [
    "Dashboard",
    "MOA",
    "Submitted Accomplishment report",
    "Monitoring",
    "Evaluation and Feedback",
    "Announcements"
  ],
  actions: [],
  sections: {
    Dashboard: {
      intro: "",
      welcome: {
        name: "Teacher Monitor",
        role: "Work Immersion Teacher Monitor",
        school: "Tagoloan Senior High School"
      }
    },
    MOA: {
      intro: "Accredit partner industries, publish Memorandum of Agreement (MOA) contracts, and manage intern slot allocations."
    },
    "Submitted Accomplishment report": {
      intro: "Audit, verify, and grade periodic student accomplishment reports and logged immersion tasks."
    },
    Monitoring: {
      intro: "Real-time monitoring of host company deployment, hours progress, and daily attendance logs."
    },
    "Evaluation and Feedback": {
      intro: "Record official DepEd 10-competency Teacher evaluations, review 60/40 grading, and review student feedback."
    },
    Announcements: {
      intro: "DepEd announcements, monitoring schedules, and circulars for work immersion."
    },
    Profile: {
      intro: "Manage your profile details, contact information, and security credentials.",
      profile: {
        fullName: "",
        roleTitle: "Work Immersion Teacher Monitor",
        photo: ""
      },
      contact: {
        email: "",
        phone: "",
        office: "Senior High School Monitoring Office"
      },
      account: {
        username: "",
        lastLogin: "",
        status: "Active"
      }
    },
    Settings: {
      intro: "Workspace preferences, theme selection, and system notifications."
    }
  }
};
