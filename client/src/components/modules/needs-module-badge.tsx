import { Package } from "lucide-react";
import type { WaitingModule } from "@/engine/types";
import { cn } from "@/lib/utils";

/** Says which removed modules an item waits for, switched off. Nothing for an item that waits for none. */
export function NeedsModuleBadge({
  waitingFor,
  className,
}: {
  waitingFor: readonly WaitingModule[];
  className?: string;
}) {
  if (waitingFor.length === 0) {
    return null;
  }
  const names = waitingFor.map((module) => module.name).join(" and ");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-px text-xs text-foreground/80",
        className
      )}
      title={`Reinstall ${names} to use this again`}
    >
      <Package className="h-3 w-3" aria-hidden />
      Needs {names}
    </span>
  );
}
