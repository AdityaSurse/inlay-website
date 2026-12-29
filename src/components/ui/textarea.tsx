import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn("field py-3", className)} {...p} />;
