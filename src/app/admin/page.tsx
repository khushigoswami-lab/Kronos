import { Metadata } from "next";
import Link from "next/link";
import { Building2, Users, Settings, BarChart3, CreditCard, Globe, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Admin Dashboard | BNI TLR Tracker",
  description: "Super admin dashboard",
};

const adminCards = [
  {
    title: "Chapters",
    description: "Manage BNI chapters",
    icon: Building2,
    href: "/admin/chapters",
    color: "text-status-info-text",
    bgColor: "bg-status-info",
  },
  {
    title: "Users",
    description: "Manage admin accounts",
    icon: Users,
    href: "/admin/users",
    color: "text-status-success-text",
    bgColor: "bg-status-success",
  },
  {
    title: "Global Settings",
    description: "Configure global scoring rules",
    icon: Settings,
    href: "/admin/global-settings",
    color: "text-status-info-text",
    bgColor: "bg-status-info",
  },
  {
    title: "Central Stats",
    description: "Manage platform Global and India statistics",
    icon: Globe,
    href: "/admin/central-stats",
    color: "text-status-info-text",
    bgColor: "bg-status-info",
  },
  {
    title: "Analytics",
    description: "View platform analytics",
    icon: BarChart3,
    href: "/admin/analytics",
    color: "text-status-warning-text",
    bgColor: "bg-status-warning",
  },
  {
    title: "Billing Settings",
    description: "Configure subscription tenure and grace period",
    icon: CreditCard,
    href: "/admin/billing-settings",
    color: "text-status-success-text",
    bgColor: "bg-status-success",
  },
  {
    title: "Audit Log",
    description: "View unified system and security audit trail",
    icon: ShieldAlert,
    href: "/admin/audit-logs",
    color: "text-status-info-text",
    bgColor: "bg-status-info",
  },
];

export default function AdminDashboardPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-foreground mb-4">Admin Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {adminCards.map((card) => (
          <Link key={card.href} href={card.href}>
            <Card className="hover:shadow-md transition-shadow duration-150 cursor-pointer h-full">
              <CardHeader className="flex flex-row items-center gap-4">
                <div className={`p-3 rounded-lg ${card.bgColor}`}>
                  <card.icon className={`h-6 w-6 ${card.color}`} aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-lg">{card.title}</CardTitle>
                  <CardDescription>{card.description}</CardDescription>
                </div>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      <div className="mt-8">
        <Card>
          <CardHeader>
            <CardTitle>Quick Stats</CardTitle>
            <CardDescription>Platform overview</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              Detailed statistics will be implemented in a future sprint.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
