export type AdminRoute =
  | "home"
  | "clients"
  | "projects"
  | "tasks"
  | "meetings"
  | "money";

export interface AdminNavItem {
  id: AdminRoute;
  label: string;
  href: string;
  primaryAction: string;
  badgeCount?: number;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { id: "home", label: "Home", href: "#home", primaryAction: "New enquiry" },
  { id: "clients", label: "Clients", href: "#clients", primaryAction: "New client" },
  { id: "projects", label: "Projects", href: "#projects", primaryAction: "New project" },
  { id: "tasks", label: "Tasks", href: "#tasks", primaryAction: "New task" },
  { id: "meetings", label: "Meetings", href: "#meetings", primaryAction: "New meeting" },
  { id: "money", label: "Money", href: "#money", primaryAction: "New invoice" },
];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function readAdminRoute(hash: string): AdminRoute {
  const clean = hash.replace(/^#/, "").trim().toLowerCase();
  if (ADMIN_NAV_ITEMS.some((item) => item.id === clean)) {
    return clean as AdminRoute;
  }
  return "home";
}

export function getNavItem(route: AdminRoute): AdminNavItem {
  return ADMIN_NAV_ITEMS.find((item) => item.id === route) ?? ADMIN_NAV_ITEMS[0];
}
