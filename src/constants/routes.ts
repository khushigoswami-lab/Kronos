import {
  LayoutDashboard,
  TrendingUp,
  Calculator,
  // Upload, // Commented out - Upload page hidden from nav but still accessible
  Settings,
  Users,
  Shield,
  Building2,
  FileText,
  Presentation,
  Crown,
  SlidersHorizontal,
  LayoutGrid,
  Frame,
  Tag,
  ClipboardCheck,
  Award,
  MonitorPlay,
  BookOpen,
  Ticket,
  CreditCard,
  type LucideIcon,
} from "lucide-react";
import type { PlanKey } from "@/lib/plans";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
  operatorOnly?: boolean;
  requiredDesignations?: string[];
  requiredPlan?: PlanKey;
  rootLevel?: boolean;
  /** Operator recovery path independent of module expiry or page-plan mappings. */
  billingRecovery?: boolean;
}

export const DASHBOARD_NAV: NavItem[] = [
  {
    title: "Traffic Lights",
    href: "/traffic-lights",
    icon: LayoutDashboard,
    description: "Member rankings with color-coded scores",
    requiredPlan: "traffic-lights",
  },
  {
    title: "Evolution",
    href: "/evolution",
    icon: TrendingUp,
    description: "Month-over-month score trends",
  },
  {
    title: "Scoring System",
    href: "/scoring-system",
    icon: Calculator,
    description: "View and configure scoring rules",
    requiredPlan: "traffic-lights",
  },
  // {
  //   title: "Upload Data",
  //   href: "/upload",
  //   icon: Upload,
  //   description: "Import CSV reports",
  // },
  {
    title: "Members",
    href: "/members",
    icon: Users,
    description: "Manage chapter members",
  },
  {
    title: "Attendance",
    href: "/attendance",
    icon: ClipboardCheck,
    description: "Register and review meeting attendance",
  },
  {
    title: "Profile Reviews",
    href: "/profile-reviews",
    icon: FileText,
    description: "Review member profile submissions",
    requiredPlan: "ppt",
  },
  {
    title: "Assignments",
    href: "/assignments",
    icon: Crown,
    description: "Assign chapter roles and designations",
    requiredPlan: "ppt",
  },
  {
    title: "Roles & Logins",
    href: "/roles",
    icon: Shield,
    description: "Manage Leadership Team accounts and logins",
    operatorOnly: true,
  },
  {
    title: "Seating",
    href: "/seating",
    icon: LayoutGrid,
    description: "Manage chapter meeting seating layout",
    requiredPlan: "ppt",
  },
  {
    title: "Slide Manager",
    href: "/slide-manager",
    icon: SlidersHorizontal,
    description: "Configure meeting slide order and visibility",
    requiredPlan: "ppt",
  },
  {
    title: "Layouts",
    href: "/layouts",
    icon: Frame,
    description: "Design reusable PPT master slide layouts",
    requiredPlan: "ppt",
    rootLevel: true,
  },
  {
    title: "Slide Rules",
    href: "/slide-rules",
    icon: BookOpen,
    description: "Meeting presentation deck and recognition rules",
    requiredPlan: "ppt",
    requiredDesignations: ["showrunner"],
  },
  {
    title: "President",
    href: "/president-dashboard",
    icon: Award,
    description: "President dashboard and meeting prep",
    requiredPlan: "ppt",
    requiredDesignations: ["president"],
  },
  {
    title: "Showrunner",
    href: "/showrunner",
    icon: MonitorPlay,
    description: "Build and review weekly meeting decks",
    requiredPlan: "ppt",
    requiredDesignations: ["showrunner", "president"],
  },
  {
    title: "PPT Builder",
    href: "/ppt-builder",
    icon: Presentation,
    description: "Build and export presentation slides",
    superAdminOnly: true,
    requiredPlan: "ppt",
  },
  {
    title: "Settings",
    href: "/settings",
    icon: Settings,
    description: "Account and chapter settings",
  },
  {
    title: "Billing",
    href: "/billing",
    icon: CreditCard,
    description: "Buy Presentation Suite and other add-on modules",
    operatorOnly: true,
    billingRecovery: true,
  },
];

export const ADMIN_NAV: NavItem[] = [
  {
    title: "Admin Dashboard",
    href: "/admin",
    icon: Shield,
    description: "Super admin overview",
    superAdminOnly: true,
  },
  {
    title: "Chapters",
    href: "/admin/chapters",
    icon: Building2,
    description: "Manage all chapters",
    superAdminOnly: true,
  },
  {
    title: "Users",
    href: "/admin/users",
    icon: Users,
    description: "Manage admin users",
    superAdminOnly: true,
  },
  {
    title: "Global Settings",
    href: "/admin/global-settings",
    icon: Settings,
    description: "System-wide configuration",
    superAdminOnly: true,
  },
  {
    title: "Plan Management",
    href: "/admin/plan-management",
    icon: Tag,
    description: "Manage purchasable plans and their features",
    superAdminOnly: true,
  },
  {
    title: "Vouchers",
    href: "/admin/vouchers",
    icon: Ticket,
    description: "Manage discount and promo voucher codes",
    superAdminOnly: true,
  },
];

export const AUTH_ROUTES = {
  LOGIN: "/login",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
} as const;

export const API_ROUTES = {
  AUTH: {
    LOGIN: "/api/auth/signin",
    LOGOUT: "/api/auth/signout",
    SESSION: "/api/auth/session",
  },
  CHAPTERS: "/api/chapters",
  MEMBERS: "/api/members",
  SCORES: "/api/scores",
  IMPORT: "/api/import",
} as const;
