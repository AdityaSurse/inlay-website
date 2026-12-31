import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface AdminEmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  note?: string;
}

export function AdminEmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  note,
}: AdminEmptyStateProps) {
  return (
    <Card className="admin-card-cut border-2 border-foreground bg-background text-foreground">
      <CardContent className="flex flex-col items-start gap-5 p-6 sm:p-10">
        <div className="flex h-12 w-12 items-center justify-center bg-foreground text-background">
          <Icon aria-hidden="true" className="h-6 w-6" />
        </div>
        <div className="max-w-xl space-y-2">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
          <p className="text-base text-muted-foreground">{description}</p>
        </div>
        {actionLabel ? (
          <Button
            type="button"
            onClick={onAction}
            className="admin-btn-compact"
          >
            {actionLabel}
          </Button>
        ) : null}
        {note ? (
          <p className="text-sm font-medium text-muted-foreground">{note}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
