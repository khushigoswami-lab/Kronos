export interface AvailablePage {
  id: string;
  name: string;
  path: string;
  category: "Operations" | "Meetings & Presentation" | "Analytics & Settings";
}

export const AVAILABLE_PAGES: AvailablePage[] = [
  // Operations
  { id: "attendance", name: "Attendance", path: "/attendance", category: "Operations" },
  { id: "profile-reviews", name: "Profile Reviews", path: "/profile-reviews", category: "Operations" },
  { id: "members", name: "Members", path: "/members", category: "Operations" },
  { id: "assignments", name: "Assignments", path: "/assignments", category: "Operations" },

  // Meetings & Presentation
  { id: "president-dashboard", name: "President", path: "/president-dashboard", category: "Meetings & Presentation" },
  { id: "showrunner", name: "Showrunner", path: "/showrunner", category: "Meetings & Presentation" },
  { id: "seating", name: "Seating", path: "/seating", category: "Meetings & Presentation" },
  { id: "slide-manager", name: "Slide Manager", path: "/slide-manager", category: "Meetings & Presentation" },
  { id: "slide-rules", name: "Slide Rules", path: "/slide-rules", category: "Meetings & Presentation" },
  { id: "layouts", name: "Layouts", path: "/layouts", category: "Meetings & Presentation" },

  // Analytics & Settings
  { id: "traffic-lights", name: "Traffic Lights", path: "/traffic-lights", category: "Analytics & Settings" },
  { id: "evolution", name: "Evolution", path: "/evolution", category: "Analytics & Settings" },
  { id: "scoring-system", name: "Scoring System", path: "/scoring-system", category: "Analytics & Settings" },
  { id: "settings", name: "Settings", path: "/settings", category: "Analytics & Settings" },
];

export const ROLE_PAGE_PRESETS: Record<string, string[]> = {
  vp: ["/attendance", "/profile-reviews", "/traffic-lights", "/evolution"],
  "vice-president": ["/attendance", "/profile-reviews", "/traffic-lights", "/evolution"],
  president: [
    "/president-dashboard",
    "/attendance",
    "/profile-reviews",
    "/traffic-lights",
    "/evolution",
    "/members",
  ],
  showrunner: ["/showrunner", "/slide-manager", "/seating", "/layouts", "/slide-rules"],
  secretary: ["/attendance", "/members", "/evolution"],
  "secretary-treasurer": ["/attendance", "/members", "/evolution"],
};

