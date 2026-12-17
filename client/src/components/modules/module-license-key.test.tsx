import { beforeEach, describe, expect, test } from "bun:test";
import type { OrgRole } from "@convex/lib/organization";
import { orgCan } from "@convex/org/policy";
import { act, create } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import type { OrganizationAccess } from "@/engine/types";
import type { AppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import { ModuleLicenseKey } from "./module-license-key";

let access: OrganizationAccess | null | undefined;
const accessOf = (role: OrgRole): OrganizationAccess => ({
  viewLicenseKeys: orgCan(role, "viewLicenseKeys"),
  manageBilling: orgCan(role, "manageBilling"),
});
const lookups: string[] = [];

// Stable across renders, like the real hook's callback: the component refetches when it changes.
const getLicenseKey = async ({ listingId }: { listingId: string }) => {
  lookups.push(listingId);
  return "W3X-SECRET-KEY";
};
const gateway = {
  session: { useOrganizationAccess: () => access },
  modules: { useLicenseKeyRequest: () => getLicenseKey },
} as unknown as EngineGateway;
const logger = { warn: () => undefined } as unknown as AppLogger;

async function render(): Promise<string> {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(
      <EngineGatewayProvider gateway={gateway}>
        <LoggerProvider logger={logger}>
          <ModuleLicenseKey moduleId="m" listingId="listing-1" />
        </LoggerProvider>
      </EngineGatewayProvider>
    );
  });
  return JSON.stringify(tree.toJSON());
}

describe("ModuleLicenseKey", () => {
  beforeEach(() => {
    lookups.length = 0;
  });

  for (const allowed of ["owner", "admin"] as const) {
    test(`an organization ${allowed} gets the key, masked, with show and copy controls`, async () => {
      access = accessOf(allowed);
      const html = await render();
      expect(lookups).toEqual(["listing-1"]);
      expect(html).toContain("module-license-key");
      expect(html).toContain("Copy");
      expect(html).not.toContain("W3X-SECRET-KEY");
    });
  }

  for (const denied of [accessOf("member"), null, undefined]) {
    test(`${JSON.stringify(denied)} sees nothing and the key is never fetched`, async () => {
      access = denied;
      expect(await render()).toBe("null");
      expect(lookups).toEqual([]);
    });
  }
});
