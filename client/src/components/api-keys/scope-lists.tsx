import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FULL_ACCESS_WARNING, scopeCopy, scopeLabel } from "@/lib/engine-scopes";

const COLLAPSED_SCOPES = 4;

/** What a key may do, as short badges; a long list folds behind a button. */
export function ScopeBadges({ scopes }: { scopes: readonly string[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? scopes : scopes.slice(0, COLLAPSED_SCOPES);
  const foldable = scopes.length > COLLAPSED_SCOPES;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((scope) => (
        <Badge key={scope} variant="secondary" className="font-normal" title={scope}>
          {scopeLabel(scope)}
        </Badge>
      ))}
      {foldable && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          data-testid="button-toggle-scopes"
        >
          {expanded ? "Show less" : `${scopes.length - COLLAPSED_SCOPES} more`}
        </Button>
      )}
    </div>
  );
}

/** What a sign-in asks for, one line each, for someone deciding whether to allow it. */
export function RequestedScopes({ scopes }: { scopes: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {scopes.map((scope) => {
        const copy = scopeCopy(scope);
        return (
          <li key={scope}>
            {copy === null ? "Something this version of the dashboard doesn't know" : `${copy.area}: ${copy.allows}`}{" "}
            <code className="text-xs text-muted-foreground">{scope}</code>
          </li>
        );
      })}
    </ul>
  );
}

export function FullAccessWarning() {
  return (
    <p className="flex items-start gap-2 text-sm text-destructive" data-testid="full-access-warning">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {FULL_ACCESS_WARNING}
    </p>
  );
}
