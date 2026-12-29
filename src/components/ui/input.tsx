import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn("field h-13", className)} {...p} />;
