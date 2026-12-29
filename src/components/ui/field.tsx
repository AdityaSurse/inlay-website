import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Field = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("flex flex-col gap-2", className)} {...p} />;
export const FieldLabel = ({ className, ...p }: ComponentProps<"label">) => <label className={cn("text-base font-semibold", className)} {...p} />;
