import { UsageBanner } from "@/components/layout/usage-banner";
import { useOptionalOrganization, useOptionalPortalScope } from "./organization-context";

/** At the top of the account portal, for every hosted engine the person can open in the current scope. */
export function AccountUsageBanner() {
  const selection = useOptionalOrganization();
  const portal = useOptionalPortalScope();
  const organizations = selection === null ? (portal?.organizations ?? []) : [selection.organization];
  const engines = organizations
    .flatMap((organization) => organization.engines)
    .filter((engine) => engine.hosting === "managed" && engine.canOpen);
  return <UsageBanner engines={engines} />;
}
