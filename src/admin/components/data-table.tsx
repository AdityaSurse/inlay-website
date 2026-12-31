import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Search,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  filterRows,
  paginateRows,
  sortRows,
  type PaginationResult,
  type SortState,
} from "../lib/format";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

export interface DataTableColumn<T, K extends string = string> {
  key: K;
  label: string;
  align?: "left" | "right";
  sortable?: boolean;
  getSortValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => ReactNode;
  mobilePrimary?: boolean;
  mobileHide?: boolean;
}

export interface TableControllerOptions<T, K extends string> {
  rows: readonly T[];
  initialPageSize?: number;
  initialSort?: SortState<K> | null;
  getSearchText: (row: T) => string;
  getSortValue: (row: T, key: K) => string | number | null | undefined;
}

export interface TableController<T, K extends string> {
  query: string;
  setQuery: (q: string) => void;
  sort: SortState<K> | null;
  toggleSort: (key: K) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  setPage: (page: number) => void;
  pagination: PaginationResult<T>;
  filteredCount: number;
}

/** Shared search, sort, and pagination logic reused by both DataTable and OrdersTable. */
export function useTableController<T, K extends string>({
  rows,
  initialPageSize = 10,
  initialSort = null,
  getSearchText,
  getSortValue,
}: TableControllerOptions<T, K>): TableController<T, K> {
  const [query, setQueryState] = useState("");
  const [sort, setSort] = useState<SortState<K> | null>(initialSort);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const [page, setPage] = useState(1);

  const setQuery = (next: string) => {
    setQueryState(next);
    setPage(1);
  };

  const setPageSize = (next: number) => {
    setPageSizeState(next);
    setPage(1);
  };

  const toggleSort = (key: K) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return null;
    });
    setPage(1);
  };

  const filtered = useMemo(
    () => filterRows(rows, query, getSearchText),
    [rows, query, getSearchText],
  );
  const sorted = useMemo(
    () => sortRows(filtered, sort, getSortValue),
    [filtered, sort, getSortValue],
  );
  const pagination = useMemo(
    () => paginateRows(sorted, page, pageSize),
    [sorted, page, pageSize],
  );

  return {
    query,
    setQuery,
    sort,
    toggleSort,
    pageSize,
    setPageSize,
    setPage,
    pagination,
    filteredCount: filtered.length,
  };
}

export function TablePaginationFooter<T>({
  pagination,
  onPageChange,
}: {
  pagination: PaginationResult<T>;
  onPageChange: (page: number) => void;
}) {
  const pages = Array.from({ length: pagination.totalPages }, (_, i) => i + 1);

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p className="text-sm font-medium text-muted-foreground tabular-nums">
        {pagination.summary}
      </p>
      <div className="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="Pagination">
        <button
          type="button"
          onClick={() => onPageChange(pagination.page - 1)}
          disabled={pagination.page <= 1}
          aria-label="Previous page"
          className="flex h-11 w-11 cursor-pointer items-center justify-center border border-border bg-background text-foreground transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </button>
        {pages.map((num) => {
          const active = num === pagination.page;
          return (
            <button
              key={num}
              type="button"
              onClick={() => onPageChange(num)}
              aria-current={active ? "page" : undefined}
              aria-label={`Page ${num}`}
              className={cn(
                "flex h-11 min-w-11 cursor-pointer items-center justify-center border px-2 text-sm font-bold tabular-nums transition-colors",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:border-foreground",
              )}
            >
              {num}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onPageChange(pagination.page + 1)}
          disabled={pagination.page >= pagination.totalPages}
          aria-label="Next page"
          className="flex h-11 w-11 cursor-pointer items-center justify-center border border-border bg-background text-foreground transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function StatusChip({
  label,
  variant = "outline",
  dot = false,
}: {
  label: string;
  variant?: "solid" | "muted" | "outline" | "bold-outline";
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap border px-2.5 py-0.5 text-xs font-bold",
        variant === "solid" && "border-foreground bg-foreground text-background",
        variant === "muted" && "border-border bg-muted text-foreground",
        variant === "outline" && "border-border bg-background text-foreground",
        variant === "bold-outline" && "border-foreground bg-background text-foreground",
      )}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn(
            "h-2 w-2 rounded-full",
            variant === "solid" && "bg-background",
            variant === "muted" && "bg-muted-foreground",
            variant === "outline" && "border border-foreground bg-transparent",
            variant === "bold-outline" && "bg-foreground",
          )}
        />
      ) : null}
      <span>{label}</span>
    </span>
  );
}

function RowActionsMenu({
  rowLabel,
  onOpen,
  onEdit,
  onArchive,
}: {
  rowLabel: string;
  onOpen?: () => void;
  onEdit?: () => void;
  onArchive?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Actions for ${rowLabel}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-11 w-11 cursor-pointer items-center justify-center border border-transparent text-foreground hover:border-foreground hover:bg-muted"
      >
        <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
      </button>
      {open ? (
        <div role="menu" className="admin-popover">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpen?.();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Open
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onEdit?.();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Edit
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onArchive?.();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center border-t border-border px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Archive
          </button>
        </div>
      ) : null}
    </div>
  );
}

export interface DataTableProps<T, K extends string> {
  caption: string;
  rows: readonly T[];
  columns: DataTableColumn<T, K>[];
  getRowId: (row: T) => string;
  getRowLabel: (row: T) => string;
  getSearchText: (row: T) => string;
  searchPlaceholder?: string;
  pageSizes?: number[];
  initialPageSize?: number;
  initialSort?: SortState<K> | null;
  loading?: boolean;
  error?: string | null;
  emptyTitle?: string;
  emptyDescription?: string;
  onRetry?: () => void;
  onRowAction?: (action: "open" | "edit" | "archive", row: T) => void;
}

export function DataTable<T, K extends string>({
  caption,
  rows,
  columns,
  getRowId,
  getRowLabel,
  getSearchText,
  searchPlaceholder = "Search table…",
  pageSizes = [5, 10, 25],
  initialPageSize = 5,
  initialSort = null,
  loading = false,
  error = null,
  emptyTitle = "No matching records",
  emptyDescription = "Try a different search term or add a new record.",
  onRetry,
  onRowAction,
}: DataTableProps<T, K>) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const searchId = `dt-search-${caption.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`;
  const sizeId = `dt-size-${caption.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`;

  const table = useTableController<T, K>({
    rows,
    initialPageSize,
    initialSort,
    getSearchText,
    getSortValue: (row, key) => {
      const col = columns.find((c) => c.key === key);
      return col?.getSortValue ? col.getSortValue(row) : undefined;
    },
  });

  const visibleIds = table.pagination.items.map(getRowId);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="admin-panel overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-2.5">
          <label htmlFor={sizeId} className="text-sm font-semibold text-muted-foreground">
            Rows
          </label>
          <select
            id={sizeId}
            value={table.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            className="field h-11 w-16 border border-foreground px-2.5 text-sm font-bold"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          {selectedIds.size > 0 ? (
            <span className="border border-foreground bg-foreground px-2 py-0.5 text-xs font-bold tabular-nums text-background">
              {selectedIds.size} selected
            </span>
          ) : null}
        </div>

        <div className="relative w-full sm:w-72">
          <label htmlFor={searchId} className="sr-only">
            {searchPlaceholder}
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            value={table.query}
            onChange={(e) => table.setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="admin-search-input border border-foreground pl-9 pr-3"
          />
        </div>
      </div>

      {loading ? (
        <div className="px-5 py-4">
          <KitLoadingBlock label={`Loading ${caption}`} rows={5} />
        </div>
      ) : error ? (
        <div className="p-5">
          <KitErrorPanel message={error} onRetry={onRetry} />
        </div>
      ) : table.pagination.items.length === 0 ? (
        <div className="p-5">
          <KitEmptyPanel title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <>
          {/* Desktop table (>= lg) */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">{caption}</caption>
              <thead className="border-b border-foreground bg-muted">
                <tr>
                  <th scope="col" className="w-12 px-4 py-3">
                    <label className="flex h-6 w-6 cursor-pointer items-center justify-center">
                      <span className="sr-only">Select all rows on this page</span>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        className="h-4 w-4 cursor-pointer accent-black"
                      />
                    </label>
                  </th>
                  {columns.map((col) => {
                    const isSorted = table.sort?.key === col.key;
                    const ariaSort = col.sortable
                      ? isSorted
                        ? table.sort?.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                      : undefined;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={ariaSort}
                        className={cn(
                          "px-4 py-3 font-bold text-foreground",
                          col.align === "right" && "text-right",
                        )}
                      >
                        {col.sortable ? (
                          <button
                            type="button"
                            onClick={() => table.toggleSort(col.key)}
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-1.5 font-bold hover:underline",
                              col.align === "right" && "flex-row-reverse",
                            )}
                          >
                            <span>{col.label}</span>
                            {isSorted ? (
                              table.sort?.direction === "asc" ? (
                                <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                              )
                            ) : (
                              <ArrowUpDown
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-muted-foreground"
                              />
                            )}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    );
                  })}
                  <th scope="col" className="w-16 px-3 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.pagination.items.map((row) => {
                  const id = getRowId(row);
                  const checked = selectedIds.has(id);
                  return (
                    <tr
                      key={id}
                      className={cn(
                        "border-b border-border last:border-b-0 transition-colors",
                        checked ? "bg-muted/70" : "hover:bg-muted/40",
                      )}
                    >
                      <td className="px-4 py-3 align-middle">
                        <label className="flex h-6 w-6 cursor-pointer items-center justify-center">
                          <span className="sr-only">Select {getRowLabel(row)}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleOne(id)}
                            className="h-4 w-4 cursor-pointer accent-black"
                          />
                        </label>
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            "max-w-[260px] break-words px-4 py-3 align-middle",
                            col.align === "right" && "text-right tabular-nums",
                          )}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right align-middle">
                        <RowActionsMenu
                          rowLabel={getRowLabel(row)}
                          onOpen={() => onRowAction?.("open", row)}
                          onEdit={() => onRowAction?.("edit", row)}
                          onArchive={() => onRowAction?.("archive", row)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & tablet cards (< lg): zero sideways scrolling or clipped columns */}
          <ul className="divide-y divide-border lg:hidden" role="list">
            {table.pagination.items.map((row) => {
              const id = getRowId(row);
              const checked = selectedIds.has(id);
              const primaryCol = columns.find((c) => c.mobilePrimary) ?? columns[0];
              const secondaryCols = columns.filter(
                (c) => c.key !== primaryCol.key && !c.mobileHide,
              );
              return (
                <li
                  key={id}
                  className={cn(
                    "flex flex-col gap-3 px-4 py-4",
                    checked && "bg-muted/60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <label className="mt-0.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-border">
                        <span className="sr-only">Select {getRowLabel(row)}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(id)}
                          className="h-4 w-4 accent-black"
                        />
                      </label>
                      <div className="min-w-0 break-words pt-1">
                        {primaryCol.render(row)}
                      </div>
                    </div>
                    <RowActionsMenu
                      rowLabel={getRowLabel(row)}
                      onOpen={() => onRowAction?.("open", row)}
                      onEdit={() => onRowAction?.("edit", row)}
                      onArchive={() => onRowAction?.("archive", row)}
                    />
                  </div>
                  <dl className="grid grid-cols-1 gap-2 pl-14 text-sm">
                    {secondaryCols.map((col) => (
                      <div key={col.key} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <dt className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                          {col.label}
                        </dt>
                        <dd className="min-w-0 break-words font-medium text-foreground tabular-nums">
                          {col.render(row)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>

          <TablePaginationFooter
            pagination={table.pagination}
            onPageChange={table.setPage}
          />
        </>
      )}
    </div>
  );
}
