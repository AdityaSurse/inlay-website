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
  { id: "clients", label: "Clients", href: "#clients", primaryAction: "New client", badgeCount: 0 },
  { id: "projects", label: "Projects", href: "#projects", primaryAction: "New project", badgeCount: 0 },
  { id: "tasks", label: "Tasks", href: "#tasks", primaryAction: "New task", badgeCount: 0 },
  { id: "meetings", label: "Meetings", href: "#meetings", primaryAction: "New meeting", badgeCount: 0 },
  { id: "money", label: "Money", href: "#money", primaryAction: "New invoice", badgeCount: 0 },
];

export const SAMPLE_USER = {
  initials: "AS",
  name: "Aditya Surse",
  role: "CEO & CTO",
  email: "aditya@inlay.solutions",
};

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
