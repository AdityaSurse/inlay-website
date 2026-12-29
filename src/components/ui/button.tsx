import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Button({ className, loading, disabled, ...props }: ComponentProps<"button"> & { loading?: boolean }) {
  return <button disabled={disabled || loading} className={cn("btn btn-solid disabled:opacity-60", className)} {...props} />;
}
