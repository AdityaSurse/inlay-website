import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ConflictFieldRow {
  label: string;
  yours: string;
  latest: string;
}

export interface ConflictResolverProps {
  message?: string;
  fields: ConflictFieldRow[];
  submitting?: boolean;
  onUseLatest: () => void;
  onKeepMine: () => void;
}

/** Shown on HTTP 409 so the user can compare both versions before choosing. */
export function ConflictResolver({
  message = "Someone else updated this record while you were editing it. Compare both versions and choose which one to keep.",
  fields,
  submitting = false,
  onUseLatest,
  onKeepMine,
}: ConflictResolverProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-4 border-2 border-foreground bg-muted p-4 text-foreground"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="space-y-1">
          <p className="text-sm font-extrabold uppercase tracking-[0.06em]">
            Update conflict
          </p>
          <p className="text-sm text-foreground">{message}</p>
        </div>
      </div>

      {fields.length > 0 ? (
        <div className="overflow-hidden border border-foreground bg-background">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="border-b border-foreground bg-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">
                  Field
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Your version
                </th>
                <th scope="col" className="px-3 py-2 font-bold">
                  Latest saved
                </th>
              </tr>
            </thead>
            <tbody>
              {fields.map((row) => (
                <tr key={row.label} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2 align-top font-bold">{row.label}</td>
                  <td className="break-words px-3 py-2 align-top">
                    {row.yours || "—"}
                  </td>
                  <td className="break-words bg-muted/60 px-3 py-2 align-top font-semibold">
                    {row.latest || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={onUseLatest}
          disabled={submitting}
          className="btn-line admin-btn-compact"
        >
          Use latest version
        </Button>
        <Button
          type="button"
          onClick={onKeepMine}
          disabled={submitting}
          loading={submitting}
          className="admin-btn-compact"
        >
          Keep my changes
        </Button>
      </div>
    </div>
  );
}
