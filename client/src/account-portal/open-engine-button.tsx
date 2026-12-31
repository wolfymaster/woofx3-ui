import type { Id } from "@convex/_generated/dataModel";
import type { OrgEngine } from "@convex/organizations";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { $currentInstanceId } from "@/lib/stores";
import { type EngineOpenAction, engineOpenAction } from "./engine-open-action";
import { useOptionalPortalScope } from "./organization-context";
import { enginePath } from "./portal-pages";

const LABELS: Record<EngineOpenAction, string> = {
  launch: "Launch dashboard",
  connect: "Connect",
  fix: "Fix setup",
  setup: "Continue setup",
};

interface OpenEngineButtonProps {
  engine: OrgEngine;
  accountId: Id<"accounts">;
  /** On the engine's own page, which already holds what connects or fixes it. */
  onEnginePage?: boolean;
  testId: string;
}

/** Opens exactly this engine, or whatever gets it to where it can be opened; never another one in its place. */
export function OpenEngineButton({ engine, accountId, onEnginePage = false, testId }: OpenEngineButtonProps) {
  const [, navigate] = useLocation();
  const portal = useOptionalPortalScope();
  const action = engineOpenAction(engine);
  const leadsToEnginePage = action === "connect" || action === "fix";
  if (action === null || (leadsToEnginePage && onEnginePage)) {
    return null;
  }

  function open() {
    if (leadsToEnginePage) {
      // An engine's page belongs to its organization; the personal scope has none.
      portal?.selectScope({ kind: "organization", accountId });
      navigate(enginePath(engine.instanceId));
      return;
    }
    $currentInstanceId.set(engine.instanceId);
    navigate(action === "setup" ? "/setup" : "/");
  }

  return (
    <Button onClick={open} data-testid={testId}>
      {LABELS[action]}
    </Button>
  );
}
