import {
  CalendarDays,
  CheckSquare,
  FolderKanban,
  IndianRupee,
  LayoutDashboard,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Heading } from "@/components/site/heading";
import { AdminEmptyState } from "../components/empty-state";
import type { AdminRoute } from "../lib/routes";

interface ScreenMeta {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  emptyTitle: string;
  emptyDescription: string;
  actionLabel: string;
  note: string;
}

const SCREEN_META: Record<AdminRoute, ScreenMeta> = {
  home: {
    title: "Home",
    subtitle: "A daily overview of enquiries, active work, meetings, and payments.",
    icon: LayoutDashboard,
    emptyTitle: "Your workspace is ready",
    emptyDescription:
      "Once the database and API are connected, this screen will show KPI stats, an overview chart, recent website enquiries, upcoming meetings, and open tasks.",
    actionLabel: "View Clients",
    note: "Sample data mode — KPI cards and overview chart arrive in Phase 3 and Phase 7.",
  },
  clients: {
    title: "Clients",
    subtitle: "Incoming website enquiries alongside active and past clients.",
    icon: Users,
    emptyTitle: "No clients or enquiries loaded yet",
    emptyDescription:
      "Website enquiries submitted on inlay.solutions will appear here for triage and one-click conversion into won clients.",
    actionLabel: "New client",
    note: "Sample data mode — enquiry syncing arrives in Phase 8.",
  },
  projects: {
    title: "Projects",
    subtitle: "Every active build, owner, deadline, and agreed value in one place.",
    icon: FolderKanban,
    emptyTitle: "No projects yet",
    emptyDescription:
      "Create a project from any won client to track scope, due dates, linked tasks, meetings, and payment milestones.",
    actionLabel: "New project",
    note: "Sample data mode — project creation connects to Neon in Phase 6.",
  },
  tasks: {
    title: "Tasks",
    subtitle: "Track team work across To do, Doing, and Done.",
    icon: CheckSquare,
    emptyTitle: "No tasks on the board yet",
    emptyDescription:
      "Break client projects into small tasks, assign them to a co-founder, and move them across To do, Doing, and Done.",
    actionLabel: "New task",
    note: "Sample data mode — the Kanban Board arrives in Phase 3 and Phase 7.",
  },
  meetings: {
    title: "Meetings",
    subtitle: "Client calls and internal check-ins in Asia/Kolkata time.",
    icon: CalendarDays,
    emptyTitle: "No meetings scheduled",
    emptyDescription:
      "Add discovery calls, project reviews, and co-founder syncs with agenda notes and attendee tags.",
    actionLabel: "New meeting",
    note: "Sample data mode — Calendar and Event Cards arrive in Phase 3 and Phase 7.",
  },
  money: {
    title: "Money",
    subtitle: "Simple payment and invoice tracking linked to clients and projects.",
    icon: IndianRupee,
    emptyTitle: "No payments recorded yet",
    emptyDescription:
      "Track pending, paid, overdue, and cancelled payments in INR. GST and full accounting are intentionally outside version 1.",
    actionLabel: "New invoice",
    note: "Sample data mode — the Orders Table and chart arrive in Phase 3 and Phase 7.",
  },
};

export function WorkspaceScreen({
  route,
  searchQuery,
  onNavigate,
  onPrimaryAction,
}: {
  route: AdminRoute;
  searchQuery: string;
  onNavigate: (route: AdminRoute) => void;
  onPrimaryAction: (route: AdminRoute) => void;
}) {
  const meta = SCREEN_META[route];
  const trimmedSearch = searchQuery.trim();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <div className="space-y-3">
        <Heading as="h1" className="d-lg text-foreground">
          {meta.title}
        </Heading>
        <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
          {meta.subtitle}
        </p>
      </div>

      {trimmedSearch ? (
        <div
          role="status"
          className="border-2 border-foreground bg-muted px-4 py-3 text-sm font-semibold text-foreground"
        >
          Filtering sample view for{" "}
          <span className="font-extrabold">“{trimmedSearch}”</span> — live search connects in Phase 6.
        </div>
      ) : null}

      <AdminEmptyState
        icon={meta.icon}
        title={meta.emptyTitle}
        description={meta.emptyDescription}
        actionLabel={meta.actionLabel}
        onAction={() => {
          if (route === "home") {
            onNavigate("clients");
          } else {
            onPrimaryAction(route);
          }
        }}
        note={meta.note}
      />
    </div>
  );
}
