import { useEffect, useState } from "react";
import { CalendarDays, CheckSquare, FolderKanban, Users } from "lucide-react";
import { adminApi, type SearchDto } from "../api";
import type { AdminRoute } from "../lib/routes";

export interface GlobalSearchResultsProps {
  query: string;
  onSelect: (route: AdminRoute, id: string) => void;
  onClear: () => void;
  onUnauthorized: () => void;
}

export function GlobalSearchDropdown({
  query,
  onSelect,
  onClear,
  onUnauthorized,
}: GlobalSearchResultsProps) {
  const trimmed = query.trim();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SearchDto["results"] | null>(null);

  useEffect(() => {
    if (trimmed.length < 2) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(async () => {
      const res = await adminApi.search(trimmed);
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        setError(res.message);
        return;
      }
      setData(res.data.results);
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, onUnauthorized]);

  useEffect(() => {
    if (!trimmed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trimmed, onClear]);

  if (trimmed.length < 2) return null;

  const groups: Array<{
    key: keyof SearchDto["results"];
    label: string;
    route: AdminRoute;
    Icon: typeof Users;
  }> = [
    { key: "clients", label: "Clients", route: "clients", Icon: Users },
    { key: "projects", label: "Projects", route: "projects", Icon: FolderKanban },
    { key: "tasks", label: "Tasks", route: "tasks", Icon: CheckSquare },
    { key: "meetings", label: "Meetings", route: "meetings", Icon: CalendarDays },
  ];

  const total = data
    ? groups.reduce((acc, g) => acc + data[g.key].length, 0)
    : 0;

  return (
    <div
      role="region"
      aria-label="Search results"
      className="on-white absolute left-0 right-0 top-[calc(100%+4px)] z-[85] max-h-[70vh] overflow-y-auto border-2 border-foreground bg-background text-foreground sm:left-auto sm:w-[360px]"
    >
      {loading ? (
        <p className="px-4 py-3 text-sm font-medium text-muted-foreground">
          Searching…
        </p>
      ) : error ? (
        <p className="px-4 py-3 text-sm font-semibold text-foreground">{error}</p>
      ) : data && total === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          No matches for “{trimmed}”.
        </p>
      ) : data ? (
        <div className="divide-y divide-border">
          {groups.map(({ key, label, route, Icon }) => {
            const items = data[key];
            if (items.length === 0) return null;
            return (
              <div key={key} className="py-1.5">
                <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </p>
                <ul role="list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(route, item.id);
                          onClear();
                        }}
                        className="flex min-h-11 w-full cursor-pointer flex-col items-start justify-center px-3 py-2 text-left hover:bg-foreground hover:text-background"
                      >
                        <span className="w-full truncate text-sm font-bold">
                          {item.title}
                        </span>
                        {item.subtitle ? (
                          <span className="w-full truncate text-xs opacity-75">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
