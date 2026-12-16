import { describe, expect, it } from "bun:test";
import { matchOpsRoute } from "./routes";

describe("matchOpsRoute", () => {
  it("names each read route", () => {
    expect(matchOpsRoute("GET", "/api/ops/users")).toEqual({ method: "GET", name: "users.list" });
    expect(matchOpsRoute("GET", "/api/ops/users/abc123")).toEqual({
      method: "GET",
      name: "users.get",
      userId: "abc123",
    });
    expect(matchOpsRoute("GET", "/api/ops/accounts/")).toEqual({ method: "GET", name: "accounts.list" });
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1")).toEqual({
      method: "GET",
      name: "accounts.get",
      accountId: "k1",
    });
    expect(matchOpsRoute("GET", "/api/ops/engines")).toEqual({ method: "GET", name: "engines.list" });
    expect(matchOpsRoute("GET", "/api/ops/engines/event-path")).toEqual({ method: "GET", name: "engines.eventPath" });
    expect(matchOpsRoute("GET", "/api/ops/engines/module-storage-limits")).toEqual({
      method: "GET",
      name: "engines.moduleStorageLimits",
    });
    expect(matchOpsRoute("GET", "/api/ops/engines/by-maintenance-id/0a1b2c3d-4e5f")).toEqual({
      method: "GET",
      name: "engines.byMaintenanceId",
      engineId: "0a1b2c3d-4e5f",
    });
    expect(matchOpsRoute("GET", "/api/ops/instances/i1/health")).toEqual({
      method: "GET",
      name: "instances.health",
      instanceId: "i1",
    });
    expect(matchOpsRoute("GET", "/api/ops/audit")).toEqual({ method: "GET", name: "audit.list" });
    expect(matchOpsRoute("GET", "/api/ops/plans")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/notifications")).toEqual({ method: "GET", name: "notifications.list" });
    expect(matchOpsRoute("GET", "/api/ops/feature-flags")).toEqual({ method: "GET", name: "featureFlags.list" });
    expect(matchOpsRoute("GET", "/api/ops/payments/strays")).toBeNull();
  });

  it("names the billing projection push, and no other write under an account", () => {
    for (const write of ["plan", "exemption", "suspend", "discount"]) {
      expect(matchOpsRoute("POST", `/api/ops/accounts/k1/${write}`)).toBeNull();
    }
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/billing-projection")).toEqual({
      method: "POST",
      name: "accounts.billingProjection",
      accountId: "k1",
    });
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1/billing-projection")).toBeNull();
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/delete")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1/plan")).toBeNull();
  });

  it("names the referral read, as a GET only", () => {
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1/referral")).toEqual({
      method: "GET",
      name: "accounts.referral",
      accountId: "k1",
    });
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/referral")).toBeNull();
  });

  it("names the referral code routes by method", () => {
    expect(matchOpsRoute("GET", "/api/ops/referral-codes")).toEqual({ method: "GET", name: "referralCodes.list" });
    expect(matchOpsRoute("POST", "/api/ops/referral-codes")).toEqual({ method: "POST", name: "referralCodes.issue" });
    expect(matchOpsRoute("PATCH", "/api/ops/referral-codes/abc")).toEqual({
      method: "PATCH",
      name: "referralCodes.update",
      code: "abc",
    });
    expect(matchOpsRoute("POST", "/api/ops/referral-codes/abc/revoke")).toEqual({
      method: "POST",
      name: "referralCodes.revoke",
      code: "abc",
    });
    expect(matchOpsRoute("GET", "/api/ops/referral-codes/abc")).toBeNull();
    expect(matchOpsRoute("PATCH", "/api/ops/referral-codes")).toBeNull();
    expect(matchOpsRoute("DELETE", "/api/ops/referral-codes/abc")).toBeNull();
  });

  it("names the billing projection reset, as a POST only", () => {
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/billing-projection-reset")).toEqual({
      method: "POST",
      name: "accounts.billingProjectionReset",
      accountId: "k1",
    });
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1/billing-projection-reset")).toBeNull();
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/billing-projection-reset/x")).toBeNull();
  });

  it("names the organization removal, as a POST only", () => {
    expect(matchOpsRoute("POST", "/api/ops/accounts/k1/remove")).toEqual({
      method: "POST",
      name: "accounts.remove",
      accountId: "k1",
    });
    expect(matchOpsRoute("GET", "/api/ops/accounts/k1/remove")).toBeNull();
  });

  it("names each notification write", () => {
    expect(matchOpsRoute("POST", "/api/ops/notifications")).toEqual({ method: "POST", name: "notifications.create" });
    expect(matchOpsRoute("POST", "/api/ops/notifications/n1/delete")).toEqual({
      method: "POST",
      name: "notifications.delete",
      notificationId: "n1",
    });
    expect(matchOpsRoute("GET", "/api/ops/notifications/n1/delete")).toBeNull();
    expect(matchOpsRoute("POST", "/api/ops/notifications/n1")).toBeNull();
  });

  it("names each engine action", () => {
    for (const action of ["upgrade", "retry", "delete"]) {
      expect(matchOpsRoute("POST", `/api/ops/engines/i1/${action}`)).toEqual({
        method: "POST",
        name: "engines.act",
        instanceId: "i1",
        action,
      });
    }
    expect(matchOpsRoute("POST", "/api/ops/engines/i1/deprovision")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/engines/i1/upgrade")).toBeNull();
  });

  it("names the storage limits write", () => {
    expect(matchOpsRoute("POST", "/api/ops/instances/i1/storage-limits")).toEqual({
      method: "POST",
      name: "instances.setStorageLimits",
      instanceId: "i1",
    });
    expect(matchOpsRoute("GET", "/api/ops/instances/i1/storage-limits")).toBeNull();
  });

  it("names the awake hours write", () => {
    expect(matchOpsRoute("POST", "/api/ops/instances/i1/awake-hours")).toEqual({
      method: "POST",
      name: "instances.setAwakeHours",
      instanceId: "i1",
    });
    expect(matchOpsRoute("GET", "/api/ops/instances/i1/awake-hours")).toBeNull();
  });

  it("names each feature flag write, keeping keys out of the path", () => {
    expect(matchOpsRoute("POST", "/api/ops/feature-flags")).toEqual({
      method: "POST",
      name: "featureFlags.create",
    });
    expect(matchOpsRoute("PUT", "/api/ops/feature-flags")).toEqual({
      method: "PUT",
      name: "featureFlags.update",
    });
    expect(matchOpsRoute("POST", "/api/ops/feature-flags/delete")).toEqual({
      method: "POST",
      name: "featureFlags.remove",
    });
    // Flag keys contain dots, so they travel in the body, never a path segment.
    expect(matchOpsRoute("PUT", "/api/ops/feature-flags/scenes.newToolbar")).toBeNull();
    expect(matchOpsRoute("POST", "/api/ops/feature-flags/delete/x")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/feature-flags/delete")).toBeNull();
  });

  it("serves nothing else", () => {
    expect(matchOpsRoute("POST", "/api/ops/users")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/users/a/b")).toBeNull();
    expect(matchOpsRoute("GET", "/api/ops/users/..%2f")).toBeNull();
    expect(matchOpsRoute("GET", "/api/opsx/users")).toBeNull();
  });
});
