import { useMemo } from "react";
import { kebabToPascal } from "@/lib/lucide-names";
import { resolveLucideIcon } from "@/lib/resolve-lucide-icon";

/** An icon named by a category (`users-round`) or by a module's entry (`UsersRound`). */
export function BuilderIcon({ name, className }: { name: string; className?: string }) {
  const Icon = useMemo(() => resolveLucideIcon(kebabToPascal(name)), [name]);
  return <Icon className={className} aria-hidden="true" />;
}
