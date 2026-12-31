import {
  createContext,
  useContext,
  type ReactNode,
} from "react";
import type { ClientDto, ProjectDto, TeamUserOption } from "../api";
import type { AuthUser } from "../lib/auth-api";
import type { AdminRoute } from "../lib/routes";

export type ResourceKind =
  | "clients"
  | "projects"
  | "tasks"
  | "meetings"
  | "payments";

export interface ScreenIntent {
  token: number;
  route: AdminRoute;
  kind: "open" | "create";
  entityId?: string;
  prefill?: {
    clientId?: string;
    projectId?: string;
    title?: string;
    description?: string;
    column?: "todo" | "doing" | "done";
    dateKey?: string;
  };
}

export interface WorkspaceContextValue {
  currentUser: AuthUser;
  teamUsers: TeamUserOption[];
  clients: ClientDto[];
  projects: ProjectDto[];
  refreshTick: number;
  intent: ScreenIntent | null;
  clearIntent: () => void;
  navigateWithIntent: (next: Omit<ScreenIntent, "token">) => void;
  refreshLookups: () => Promise<void>;
  bumpRefresh: () => void;
  onUnauthorized: () => void;
  archiveWithUndo: (
    resource: ResourceKind,
    id: string,
    label: string,
    onDone?: () => void,
  ) => Promise<void>;
  showBanner: (message: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  value,
  children,
}: {
  value: WorkspaceContextValue;
  children: ReactNode;
}) {
  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
