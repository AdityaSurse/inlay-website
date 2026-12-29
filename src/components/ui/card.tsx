import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("bg-card text-card-foreground", className)} {...p} />;
export const CardContent = (p: ComponentProps<"div">) => <div {...p} />;
