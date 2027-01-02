import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { Invoice, Sponsorship } from "@convex/lib/billingClient";
import type { MyOrganization, OrgMember } from "@convex/organizations";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { createContext, type ReactNode, useContext } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { formatDay } from "@/billing/format";
import { MASKED_EMAIL } from "@/components/team/member-emails";
import { appLogger } from "@/lib/app-logger";
import { LoggerProvider } from "@/lib/logger-context";
import { OrganizationProvider, type OrganizationSelection, PortalScopeProvider } from "../organization-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The portal pages read Convex through convex/react; this fake answers their
// queries from the answers each render provides. Bun runs every test file in
// one process and a module mock is not undone, so the rest of convex/react
// stays real for later files.
interface ConvexAnswers {
  members: OrgMember[] | null;
  meId: string;
}
const ConvexAnswersContext = createContext<ConvexAnswers>({ members: null, meId: "owner-user" });
const PRICES_READY = {
  state: "ready",
  names: { basic: "Basic", starter: "Starter", pro: "Pro" },
  prices: [
    { plan: "basic", interval: "month", amountCents: 500, currency: "usd" },
    { plan: "starter", interval: "month", amountCents: 7_500, currency: "usd" },
    { plan: "starter", interval: "year", amountCents: 75_000, currency: "usd" },
    { plan: "pro", interval: "month", amountCents: 15_000, currency: "usd" },
    { plan: "pro", interval: "year", amountCents: 150_000, currency: "usd" },
  ],
};

// One function for every render: the pages list invoices in an effect keyed on the action.
let search = "";
const useTestSearch = () => search;
// Answers per action, by function name; an action with no answer returns an empty list. `askedActions` records each ask.
// An answer that never arrives, to hold a page in its loading state.
const NEVER = Symbol("never");
let actionAnswers: Record<string, unknown> = {};
let askedActions: string[] = [];
// The feature flags that are on, by key.
let flags: Record<string, boolean> = {};
// The arguments of each action's last ask, by function name.
let actionArgs: Record<string, unknown> = {};
const actionFns = new Map<string, (args?: unknown) => Promise<unknown>>();
function actionFor(name: string) {
  let fn = actionFns.get(name);
  if (fn === undefined) {
    fn = async (args?: unknown) => {
      askedActions.push(name);
      actionArgs[name] = args;
      const answer = name in actionAnswers ? actionAnswers[name] : [];
      if (answer === NEVER) {
        return new Promise(() => undefined);
      }
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    };
    actionFns.set(name, fn);
  }
  return fn;
}
const convexReact = await import("convex/react");
mock.module("convex/react", () => ({
  ...convexReact,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useAction: (action: Parameters<typeof getFunctionName>[0]) => actionFor(getFunctionName(action)),
  useMutation: () => async () => null,
  useQuery: (query: Parameters<typeof getFunctionName>[0]) => {
    const answers = useContext(ConvexAnswersContext);
    const name = getFunctionName(query);
    if (name === "provisioning:isAvailable") {
      return { available: true };
    }
    if (name === "organizations:members") {
      return answers.members;
    }
    if (name === "instances:get") {
      return { lastEngineActivityAt: 1, url: "https://engine.example" };
    }
    if (name === "instances:getPlatformLinks" || name === "moduleRepository:list") {
      return [];
    }
    if (name === "engineMembers:listForEngine") {
      return { members: [], canManage: true, canManageOrganization: true };
    }
    if (name === "invitations:listForOrganization") {
      return [];
    }
    if (name === "instances:listForCurrentUser") {
      return [];
    }
    if (name === "users:getMe") {
      return { _id: answers.meId };
    }
    if (name === "featureFlags:forViewer") {
      return flags;
    }
    throw new Error(`pages.test: no fake for query ${name}`);
  },
}));

// Radix's avatar image loads through window.Image, which the test renderer has
// no window for. Its Select needs one too, so the member lists below only hold
// rows the viewer can't change: the owner, and the viewer themselves.
mock.module("@/components/ui/avatar", () => ({
  Avatar: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  AvatarImage: () => null,
  AvatarFallback: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

// Radix's radio and collapsible read the DOM, which the test renderer lacks; the plan chooser only needs the markup.
mock.module("@/components/ui/radio-group", () => ({
  RadioGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  RadioGroupItem: () => null,
}));

mock.module("@/components/ui/collapsible", () => ({
  Collapsible: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CollapsibleTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  CollapsibleContent: () => null,
}));

// Radix's toggle group reads the DOM for roving focus; the filter only needs its markup here.
mock.module("@/components/ui/toggle-group", () => ({
  ToggleGroup: ({ children, "data-testid": testId }: { children: ReactNode; "data-testid"?: string }) => (
    <div data-testid={testId}>{children}</div>
  ),
  ToggleGroupItem: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
}));

// Radix's dropdown positions its menu against the DOM; the team rows only need their trigger markup here.
const dropdownMenu = await import("@/components/ui/dropdown-menu");
mock.module("@/components/ui/dropdown-menu", () => ({
  ...dropdownMenu,
  DropdownMenu: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: () => null,
}));

// Radix's dialog portals into the document; the plan-change dialog only needs its markup, shown while it is open.
const dialog = await import("@/components/ui/dialog");
const DialogOpenContext = createContext(false);
mock.module("@/components/ui/dialog", () => ({
  ...dialog,
  Dialog: ({ children, open }: { children: ReactNode; open?: boolean }) => (
    <DialogOpenContext.Provider value={open === true}>{children}</DialogOpenContext.Provider>
  ),
  DialogTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DialogContent: function DialogContent({
    children,
    "data-testid": testId,
  }: {
    children: ReactNode;
    "data-testid"?: string;
  }) {
    return useContext(DialogOpenContext) ? <div data-testid={testId}>{children}</div> : null;
  },
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

// The clock's interval needs a window, which the test renderer lacks.
mock.module("@/hooks/use-minute-clock", () => ({ useMinuteClock: () => 0 }));

const { default: TeamPage } = await import("./team");
const { default: PaymentsPage } = await import("./payments");
const { default: EngineDetailPage } = await import("./engine-detail");
const { default: EnginesPage } = await import("./engines");
const { default: OverviewPage } = await import("./overview");
const { default: PlansPage } = await import("./plans");
const { default: SponsorshipPage } = await import("./sponsorship");

const ACCOUNT_ID = "account-1" as Id<"accounts">;

let engineHosting: "managed" | "external" = "managed";
let engineStatus: "registered" | "provisioning" | "failed" = "registered";
let engineOpens = true;
let subscription: MyOrganization["subscription"] = null;

beforeEach(() => {
  engineHosting = "managed";
  engineStatus = "registered";
  engineOpens = true;
  subscription = null;
  search = "";
  actionAnswers = { "prices:list": PRICES_READY, "billingWaiver:read": null };
  askedActions = [];
  actionArgs = {};
  flags = {};
});

function selection(role: "owner" | "admin"): OrganizationSelection {
  const owner = role === "owner";
  const organization = {
    accountId: ACCOUNT_ID,
    name: "Wolfy Streams",
    role,
    can: {
      viewOrganization: true,
      renameOrganization: owner,
      manageMembers: true,
      spendSeat: true,
      viewMemberEmails: owner,
      manageEngines: true,
      renameEngine: owner,
      createEngine: owner,
      changeEngineUrl: owner,
      deleteEngine: owner,
      viewLicenseKeys: true,
      manageBilling: owner,
    },
    engines: [
      {
        instanceId: "instance-1" as Id<"instances">,
        name: "Main",
        hosting: engineHosting,
        status: engineStatus,
        canOpen: true,
        opens: engineOpens,
        lastEngineActivityAt: Date.parse("2026-11-01T12:00:00Z"),
        linkedChannel: { platform: "twitch", name: "wolfy" },
        linkNeedsReconnect: false,
      },
    ],
    subscription,
    seats: { used: 2, limit: 5 },
  };
  return { organization, organizations: [organization] };
}

function member(userId: string, role: OrgMember["role"], email?: string | null): OrgMember {
  return {
    userId: userId as Id<"users">,
    name: userId,
    ...(email === undefined ? {} : { email }),
    image: null,
    role,
    engines: [],
  };
}

const mounted: ReactTestRenderer[] = [];

// Unmounting stops the shared awake-hours poll, so one test's reading never reaches the next.
afterEach(async () => {
  await act(async () => {
    for (const renderer of mounted.splice(0)) {
      renderer.unmount();
    }
  });
});

async function render(
  role: "owner" | "admin" | null,
  page: ReactNode,
  answers: ConvexAnswers = { members: null, meId: "owner-user" },
  personalScopeOf: "owner" | "admin" | null = null,
  path = "/account"
): Promise<ReactTestRenderer> {
  let renderer: ReactTestRenderer | undefined;
  const memory = memoryLocation({ path });
  await act(async () => {
    renderer = create(
      <Router hook={memory.hook} searchHook={useTestSearch}>
        <LoggerProvider logger={appLogger}>
          <ConvexAnswersContext.Provider value={answers}>
            {personalScopeOf !== null ? (
              <PortalScopeProvider
                value={{
                  scope: { kind: "personal" },
                  organizations: selection(personalScopeOf).organizations,
                  selectScope: () => undefined,
                }}
              >
                {page}
              </PortalScopeProvider>
            ) : role === null ? (
              page
            ) : (
              <OrganizationProvider value={selection(role)}>{page}</OrganizationProvider>
            )}
          </ConvexAnswersContext.Provider>
        </LoggerProvider>
      </Router>,
      {
        createNodeMock: () => ({}),
      }
    );
  });
  if (renderer === undefined) {
    throw new Error("render: the renderer was not created");
  }
  mounted.push(renderer);
  return renderer;
}

/** Lets the poll's first timer and the answers it triggers run. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function byTestId(renderer: ReactTestRenderer, id: string) {
  return renderer.root.findAll((node) => node.props["data-testid"] === id && typeof node.type === "string");
}

function textOf(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(textOf).join("");
}

function text(renderer: ReactTestRenderer, id: string): string[] {
  return byTestId(renderer, id).map((node) => node.children.join(""));
}

describe("Overview engines", () => {
  test("offers the owner a way to create another engine", async () => {
    const renderer = await render("owner", <OverviewPage />);
    expect(byTestId(renderer, "row-engine-instance-1").length).toBe(1);
    expect(byTestId(renderer, "button-create-engine").map(textOf)).toEqual(["Create another woofx3"]);
  });

  test("offers an admin no way to create one", async () => {
    const renderer = await render("admin", <OverviewPage />);
    expect(byTestId(renderer, "row-engine-instance-1").length).toBe(1);
    expect(byTestId(renderer, "button-create-engine").length).toBe(0);
  });
});

const paying = (
  plan: "basic" | "starter" | "pro",
  interval: "month" | "year"
): NonNullable<MyOrganization["subscription"]> => ({
  plan,
  interval,
  state: "active",
  stateReason: null,
  nextBillingAt: Date.parse("2026-12-15T00:00:00Z"),
  graceEndsAt: null,
  exemptUntil: null,
  spinDownAt: null,
  hasProviderSubscription: true,
  discount: null,
});

describe("Plan changes", () => {
  const UP_PREVIEW = {
    timing: "now",
    effectiveAt: Date.parse("2026-11-20T00:00:00Z"),
    currency: "usd",
    lines: [
      { description: "Unused time on Starter", amountCents: -3_750 },
      { description: "Remaining time on Pro", amountCents: 7_500 },
    ],
    dueNowCents: 3_750,
    next: { amountCents: 15_000, at: Date.parse("2026-12-15T00:00:00Z") },
  };
  const DOWN_PREVIEW = {
    timing: "period_end",
    effectiveAt: Date.parse("2026-12-15T00:00:00Z"),
    currency: "usd",
    lines: [],
    dueNowCents: 0,
    next: { amountCents: 7_500, at: Date.parse("2026-12-15T00:00:00Z") },
  };

  describe("Twitch waiver card", () => {
    test("is hidden where the plane waives nothing", async () => {
      subscription = paying("starter", "month");
      const renderer = await render("owner", <PlansPage />);
      expect(byTestId(renderer, "card-twitch-waiver").length).toBe(0);
    });

    test("invites a Basic owner with no Twitch connected to connect it", async () => {
      subscription = paying("basic", "month");
      actionAnswers["billingWaiver:read"] = { status: "not_linked", planWaivable: true, checkedAt: null };
      const renderer = await render("owner", <PlansPage />);
      expect(byTestId(renderer, "card-twitch-waiver").length).toBe(1);
      expect(textOf(byTestId(renderer, "button-connect-twitch-waiver")[0])).toBe("Connect Twitch");
      expect(byTestId(renderer, "button-disconnect-twitch-waiver").length).toBe(0);
    });

    test.each([
      ["no plan yet", null],
      ["a Basic trial", { ...paying("basic", "month"), state: "trialing", hasProviderSubscription: false }],
      ["an active Basic plan", paying("basic", "month")],
    ] as const)("invites an owner on %s to connect Twitch", async (_state, plan) => {
      subscription = plan;
      actionAnswers["billingWaiver:read"] = { status: "not_linked", planWaivable: true, checkedAt: null };
      const renderer = await render("owner", <PlansPage />);
      expect(byTestId(renderer, "card-twitch-waiver").length).toBe(1);
    });

    test.each(["starter", "pro"] as const)(
      "is hidden from a %s owner whether or not Twitch is connected",
      async (plan) => {
        subscription = paying(plan, "month");
        for (const status of ["not_linked", "waived"] as const) {
          actionAnswers["billingWaiver:read"] = { status, planWaivable: false, checkedAt: null };
          const renderer = await render("owner", <PlansPage />);
          expect(byTestId(renderer, "card-twitch-waiver").length).toBe(0);
        }
      }
    );

    test("tells a connected Basic owner who does not subscribe, and offers to disconnect", async () => {
      subscription = paying("basic", "month");
      actionAnswers["billingWaiver:read"] = { status: "not_subscribed", planWaivable: true, checkedAt: 1 };
      const renderer = await render("owner", <PlansPage />);
      expect(text(renderer, "text-twitch-waiver")[0]).toContain("didn't find a subscription");
      expect(byTestId(renderer, "button-connect-twitch-waiver").length).toBe(0);
      expect(byTestId(renderer, "button-disconnect-twitch-waiver").length).toBe(1);
    });

    test("tells a Basic owner whose month was free, and offers to disconnect", async () => {
      subscription = paying("basic", "month");
      actionAnswers["billingWaiver:read"] = { status: "waived", planWaivable: true, checkedAt: 1 };
      const renderer = await render("owner", <PlansPage />);
      expect(text(renderer, "text-twitch-waiver")[0]).toContain("free");
      expect(byTestId(renderer, "button-connect-twitch-waiver").length).toBe(0);
      expect(byTestId(renderer, "button-disconnect-twitch-waiver").length).toBe(1);
    });

    test("shows what went wrong when Twitch sends the person back with an error", async () => {
      subscription = paying("basic", "month");
      search = "twitch_waiver=error&error=twitch_in_use";
      actionAnswers["billingWaiver:read"] = { status: "not_linked", planWaivable: true, checkedAt: null };
      const renderer = await render("owner", <PlansPage />);
      expect(text(renderer, "text-twitch-waiver-error")[0]).toContain("already covers another organization");
    });
  });

  test("marks the plan and interval the organization pays for, and no other", async () => {
    subscription = paying("pro", "month");
    const renderer = await render("owner", <PlansPage />);
    expect(byTestId(renderer, "badge-current-pro").length).toBe(1);
    expect(byTestId(renderer, "badge-current-starter").length).toBe(0);
    expect(textOf(byTestId(renderer, "button-choose-pro")[0])).toBe("Your plan");
    expect(textOf(byTestId(renderer, "button-choose-starter")[0])).toBe("Downgrade to Starter");
    expect(textOf(byTestId(renderer, "button-choose-basic")[0])).toBe("Downgrade to Basic");
  });

  test("labels each other plan up or down from the one the organization pays for", async () => {
    subscription = paying("basic", "month");
    const renderer = await render("owner", <PlansPage />);
    expect(textOf(byTestId(renderer, "button-choose-basic")[0])).toBe("Your plan");
    expect(textOf(byTestId(renderer, "button-choose-starter")[0])).toBe("Upgrade to Starter");
    expect(textOf(byTestId(renderer, "button-choose-pro")[0])).toBe("Upgrade to Pro");
  });

  test("Basic stays monthly while yearly billing is picked, and a move to it asks for the monthly price", async () => {
    subscription = paying("starter", "year");
    actionAnswers["billingCommands:previewPlanChange"] = DOWN_PREVIEW;
    const renderer = await render("owner", <PlansPage />);
    expect(textOf(byTestId(renderer, "card-plan-basic")[0])).toContain("$5/mo");
    expect(byTestId(renderer, "text-monthly-only-basic").length).toBe(1);
    expect(byTestId(renderer, "text-monthly-only-starter").length).toBe(0);
    await act(async () => {
      byTestId(renderer, "button-choose-basic")[0].props.onClick();
    });
    await settle();
    expect(actionArgs["billingCommands:previewPlanChange"]).toEqual({
      accountId: ACCOUNT_ID,
      plan: "basic",
      interval: "month",
    });
  });

  test("a move up shows what is charged now, line by line, before anything changes", async () => {
    subscription = paying("starter", "month");
    actionAnswers["billingCommands:previewPlanChange"] = UP_PREVIEW;
    const renderer = await render("owner", <PlansPage />);
    await act(async () => {
      byTestId(renderer, "button-choose-pro")[0].props.onClick();
    });
    await settle();
    expect(byTestId(renderer, "row-plan-change-line").map(textOf)).toEqual([
      "Unused time on Starter-$37.50",
      "Remaining time on Pro$75.00",
    ]);
    expect(text(renderer, "text-plan-change-due")).toEqual(["$37.50"]);
    expect(textOf(byTestId(renderer, "button-confirm-plan-change")[0])).toBe("Pay $37.50 and switch");
    expect(askedActions).not.toContain("billingCommands:changePlan");
  });

  test("confirming makes the change", async () => {
    subscription = paying("starter", "month");
    actionAnswers["billingCommands:previewPlanChange"] = UP_PREVIEW;
    actionAnswers["billingCommands:changePlan"] = { kind: "applied" };
    const renderer = await render("owner", <PlansPage />);
    await act(async () => {
      byTestId(renderer, "button-choose-pro")[0].props.onClick();
    });
    await settle();
    await act(async () => {
      byTestId(renderer, "button-confirm-plan-change")[0].props.onClick();
    });
    await settle();
    expect(askedActions).toContain("billingCommands:changePlan");
    expect(byTestId(renderer, "dialog-plan-change").length).toBe(0);
  });

  test("a move down says nothing is charged and when it starts", async () => {
    subscription = paying("pro", "month");
    actionAnswers["billingCommands:previewPlanChange"] = DOWN_PREVIEW;
    const renderer = await render("owner", <PlansPage />);
    await act(async () => {
      byTestId(renderer, "button-choose-starter")[0].props.onClick();
    });
    await settle();
    expect(text(renderer, "text-plan-change-due")).toEqual(["No charge today."]);
    expect(textOf(byTestId(renderer, "text-plan-change-next")[0])).toContain("$75/mo");
    expect(textOf(byTestId(renderer, "button-confirm-plan-change")[0])).toMatch(/^Switch on /);
  });

  test("a preview that fails says so and cannot be confirmed", async () => {
    subscription = paying("starter", "month");
    actionAnswers["billingCommands:previewPlanChange"] = new Error("Billing is unavailable right now.");
    const renderer = await render("owner", <PlansPage />);
    await act(async () => {
      byTestId(renderer, "button-choose-pro")[0].props.onClick();
    });
    await settle();
    expect(byTestId(renderer, "text-plan-change-failed").length).toBe(1);
    expect(byTestId(renderer, "button-confirm-plan-change")[0].props.disabled).toBe(true);
  });

  test("a booked move down is shown with a way to keep the plan", async () => {
    subscription = paying("pro", "month");
    actionAnswers["billingCommands:scheduledPlanChange"] = {
      plan: "starter",
      interval: "month",
      at: Date.parse("2026-12-15T00:00:00Z"),
    };
    actionAnswers["billingCommands:changePlan"] = { kind: "kept" };
    const renderer = await render("owner", <PlansPage />);
    await settle();
    expect(textOf(byTestId(renderer, "text-scheduled-change")[0])).toContain("move to Starter");
    await act(async () => {
      byTestId(renderer, "button-keep-plan")[0].props.onClick();
    });
    await settle();
    expect(askedActions).toContain("billingCommands:changePlan");
  });

  test("a Basic trial says choosing Basic starts paying now, and other plans keep their plain label", async () => {
    subscription = { ...paying("basic", "month"), state: "trialing", hasProviderSubscription: false };
    const renderer = await render("owner", <PlansPage />);
    expect(textOf(byTestId(renderer, "button-choose-basic")[0])).toBe("Start paying: $5/mo now, your trial ends");
    expect(textOf(byTestId(renderer, "button-choose-starter")[0])).toBe("Choose Starter");
  });

  test("an organization still on its trial goes through checkout, not a plan change", async () => {
    subscription = { ...paying("starter", "month"), state: "trialing", hasProviderSubscription: false };
    const renderer = await render("owner", <PlansPage />);
    expect(byTestId(renderer, "badge-current-starter").length).toBe(0);
    expect(askedActions).not.toContain("billingCommands:scheduledPlanChange");
  });

  test("with our own payment page on, choosing a plan opens it and asks for no provider page", async () => {
    flags = { "custom-checkout": true };
    const renderer = await render(
      "owner",
      <>
        <PlansPage />
        {/* The memory location keeps the query in the path, which a browser's does not. */}
        <Route path="/account/*">{(params) => <p data-testid="own-checkout">{params["*"]}</p>}</Route>
      </>
    );
    expect(byTestId(renderer, "own-checkout").length).toBe(0);
    await act(async () => {
      byTestId(renderer, "button-choose-pro")[0]?.props.onClick();
    });
    expect(textOf(byTestId(renderer, "own-checkout")[0])).toBe(
      `checkout?kind=plan&accountId=${ACCOUNT_ID}&plan=pro&interval=month`
    );
    expect(askedActions).not.toContain("billingCommands:startCheckout");
  });
});

describe("Team page", () => {
  test("lists each member with the engines they can open and their role on each", async () => {
    const answers = {
      members: [
        {
          ...member("owner-user", "owner"),
          engines: [{ instanceId: "instance-1" as Id<"instances">, name: "Main", role: "owner" as const }],
        },
        {
          ...member("plain-user", "member"),
          engines: [{ instanceId: "instance-1" as Id<"instances">, name: "Main", role: "member" as const }],
        },
      ],
      meId: "owner-user",
    };
    const renderer = await render("owner", <TeamPage />, answers);
    expect(textOf(byTestId(renderer, "engine-access-owner-user-instance-1")[0])).toBe("Main · owner");
    expect(textOf(byTestId(renderer, "engine-access-plain-user-instance-1")[0])).toBe("Main · member");
    expect(byTestId(renderer, "toggle-team-view").length).toBe(0);
  });

  test("an engine's access is changed only for a plain organization member", async () => {
    const answers = {
      members: [
        {
          ...member("admin-user", "admin"),
          engines: [{ instanceId: "instance-1" as Id<"instances">, name: "Main", role: "admin" as const }],
        },
        { ...member("plain-user", "member"), engines: [] },
      ],
      meId: "owner-user",
    };
    const renderer = await render("owner", <TeamPage />, answers);
    expect(byTestId(renderer, "engine-access-admin-user-instance-1")[0].type).not.toBe("button");
    expect(byTestId(renderer, "button-add-engine-plain-user").length).toBe(1);
    expect(byTestId(renderer, "button-add-engine-admin-user").length).toBe(0);
  });

  test("offers inviting someone to an engine", async () => {
    const renderer = await render("owner", <TeamPage />);
    expect(byTestId(renderer, "button-invite-member").length).toBe(1);
  });

  test("the owner sees a masked address until they choose to show it", async () => {
    const answers = { members: [member("owner-user", "owner", "owner@example.com")], meId: "owner-user" };
    const renderer = await render("owner", <TeamPage />, answers);
    expect(byTestId(renderer, "text-member-email").map(textOf)).toEqual([MASKED_EMAIL]);
    const [toggle] = byTestId(renderer, "button-toggle-emails");
    expect(toggle.props["aria-pressed"]).toBe(false);

    await act(async () => {
      toggle.props.onClick();
    });
    expect(text(renderer, "text-member-email")).toEqual(["owner@example.com"]);
  });

  test("hides addresses again on a fresh load", async () => {
    const answers = { members: [member("owner-user", "owner", "owner@example.com")], meId: "owner-user" };
    const first = await render("owner", <TeamPage />, answers);
    await act(async () => {
      byTestId(first, "button-toggle-emails")[0].props.onClick();
    });
    const second = await render("owner", <TeamPage />, answers);
    expect(byTestId(second, "text-member-email").map(textOf)).toEqual([MASKED_EMAIL]);
  });

  test("someone sent no addresses gets no toggle and no email lines", async () => {
    const answers = { members: [member("owner-user", "owner"), member("admin-user", "admin")], meId: "admin-user" };
    const renderer = await render("admin", <TeamPage />, answers);
    expect(byTestId(renderer, "button-toggle-emails").length).toBe(0);
    expect(byTestId(renderer, "text-member-email").length).toBe(0);
  });
});

describe("Overview in the personal scope", () => {
  test("lists every engine the person can open across their organizations, with no create or rename", async () => {
    const renderer = await render(null, <OverviewPage />, undefined, "owner");
    expect(byTestId(renderer, "button-launch-instance-1").length).toBe(1);
    expect(byTestId(renderer, "button-create-engine").length).toBe(0);
    expect(byTestId(renderer, "button-rename-engine-instance-1").length).toBe(0);
    expect(byTestId(renderer, "button-rename-organization").length).toBe(0);
  });
});

describe("Engines", () => {
  test("every engine has a Manage button and no inline rename", async () => {
    for (const role of ["owner", "admin"] as const) {
      const renderer = await render(role, <EnginesPage />);
      expect(byTestId(renderer, "button-manage-instance-1").length).toBe(1);
      expect(byTestId(renderer, "button-rename-engine-instance-1").length).toBe(0);
    }
  });

  test("each card says whether the engine is healthy, when it last reported and which channel it acts on", async () => {
    const renderer = await render("owner", <EnginesPage />);
    expect(text(renderer, "text-health-instance-1")).toEqual(["Healthy"]);
    expect(textOf(byTestId(renderer, "status-engine-instance-1")[0])).toContain("wolfy on twitch");
  });

  test("the version and an available upgrade show on the engine's card", async () => {
    actionAnswers["provisioning:upgradeInfo"] = {
      available: true,
      offered: "v2",
      current: "v1",
      releaseNotesUrl: null,
    };
    const renderer = await render("owner", <EnginesPage />);
    await settle();
    expect(text(renderer, "text-version-instance-1")).toEqual(["v1"]);
    expect(byTestId(renderer, "badge-upgrade-instance-1").length).toBe(1);
  });
});

describe("Engine dashboard", () => {
  async function renderDetail(role: "owner" | "admin", id = "instance-1") {
    actionAnswers["provisioning:upgradeInfo"] = {
      available: true,
      offered: "v2",
      current: "v1",
      releaseNotesUrl: null,
    };
    actionAnswers["resources:hostedStorageUsage"] ??= {
      usedBytes: 1_000_000_000,
      limitBytes: 5_000_000_000,
      fileLimitBytes: null,
    };
    actionAnswers["moduleStorage:usage"] = { usedBytes: 1_000_000, limitBytes: 10_000_000, over: false };
    actionAnswers["awakeHours:read"] ??= null;
    const renderer = await render(
      role,
      <Route path="/account/engines/:instanceId">
        <EngineDetailPage />
      </Route>,
      undefined,
      null,
      `/account/engines/${id}`
    );
    await settle();
    return renderer;
  }

  test("shows health, version with the upgrade, limits, people, modules and integrations", async () => {
    const renderer = await renderDetail("owner");
    expect(text(renderer, "text-engine-health")).toEqual(["Healthy"]);
    expect(byTestId(renderer, "badge-engine-upgrade").length).toBe(1);
    expect(byTestId(renderer, "meter-storage").length).toBe(1);
    expect(byTestId(renderer, "meter-module-storage").length).toBe(1);
    expect(byTestId(renderer, "text-engine-seats").length).toBe(1);
    for (const id of ["card-engine-people", "card-engine-modules", "card-engine-integrations"]) {
      expect(byTestId(renderer, id).length).toBe(1);
    }
    expect(byTestId(renderer, "button-rename-engine-instance-1").length).toBe(1);
  });

  test("a sleeping-tier engine shows its power state and offers the change that fits it", async () => {
    const meter = {
      periodEnd: "2026-12-31T00:00:00.000Z",
      usedSeconds: 0,
      totalSeconds: 3600,
      packSeconds: 0,
      remainingSeconds: 3600,
      warning: "none",
    };
    actionAnswers["awakeHours:read"] = { meter, powerState: "asleep" };
    const asleep = await renderDetail("owner");
    expect(text(asleep, "text-power-state")).toEqual(["asleep"]);
    expect(byTestId(asleep, "button-wake-engine").length).toBe(1);
    expect(byTestId(asleep, "button-sleep-engine").length).toBe(0);
    expect(byTestId(asleep, "button-buy-awake-pack").length).toBe(1);
    expect(byTestId(asleep, "button-upgrade-plan").length).toBe(0);

    actionAnswers["awakeHours:read"] = { meter, powerState: "waking" };
    await act(async () => asleep.unmount());
    const waking = await renderDetail("owner");
    expect(text(waking, "text-power-state")).toEqual(["waking up"]);
    expect(byTestId(waking, "button-wake-engine").length + byTestId(waking, "button-sleep-engine").length).toBe(0);
  });

  test("an awake engine with an idle deadline offers the extend control; without one it shows neither", async () => {
    const meter = {
      periodEnd: "2026-12-31T00:00:00.000Z",
      usedSeconds: 0,
      totalSeconds: 3600,
      packSeconds: 0,
      remainingSeconds: 3600,
      warning: "none",
    };
    actionAnswers["awakeHours:read"] = { meter, powerState: "awake", idleSleepAt: "2026-12-21T20:00:00.000Z" };
    const timed = await renderDetail("owner");
    expect(byTestId(timed, "text-idle-sleep-at").length).toBe(1);
    expect(byTestId(timed, "button-extend-idle-sleep-1").length).toBe(1);
    expect(byTestId(timed, "button-extend-idle-sleep-8").length).toBe(1);
    await act(async () => timed.unmount());

    // An older maintenance omits the field entirely.
    actionAnswers["awakeHours:read"] = { meter, powerState: "awake" };
    const untimed = await renderDetail("owner");
    expect(byTestId(untimed, "text-idle-sleep-at").length).toBe(0);
    expect(byTestId(untimed, "button-extend-idle-sleep-1").length).toBe(0);
  });

  test("an engine still being set up reads Setting up, with no meters to wait on", async () => {
    engineStatus = "provisioning";
    actionAnswers["awakeHours:read"] = {
      meter: {
        periodEnd: "2026-12-31T00:00:00.000Z",
        usedSeconds: 0,
        totalSeconds: 540_000,
        packSeconds: 0,
        remainingSeconds: 536_400,
        warning: "none",
      },
      powerState: "awake",
    };
    const renderer = await renderDetail("owner");
    expect(byTestId(renderer, "text-awake-hours-setting-up").length).toBe(1);
    expect(byTestId(renderer, "meter-awake-hours").length).toBe(0);
    expect(byTestId(renderer, "text-power-state").length).toBe(0);
    expect(byTestId(renderer, "text-storage-setting-up").length).toBe(1);
    expect(askedActions).not.toContain("resources:hostedStorageUsage");
  });

  test("an asleep engine says when storage will show instead of failing to read it", async () => {
    actionAnswers["awakeHours:read"] = {
      meter: {
        periodEnd: "2026-12-31T00:00:00.000Z",
        usedSeconds: 0,
        totalSeconds: 3600,
        packSeconds: 0,
        remainingSeconds: 3600,
        warning: "none",
      },
      powerState: "asleep",
    };
    actionAnswers["resources:hostedStorageUsage"] = new Error("engine unreachable");
    const renderer = await renderDetail("owner");
    expect(byTestId(renderer, "text-storage-asleep").length).toBe(1);
    expect(byTestId(renderer, "text-storage-unavailable").length).toBe(0);
  });

  test("a storage reading that fails ends in a message instead of reading forever", async () => {
    actionAnswers["resources:hostedStorageUsage"] = new Error("engine unreachable");
    const renderer = await renderDetail("owner");
    expect(byTestId(renderer, "text-storage-unavailable").length).toBe(1);
    expect(JSON.stringify(renderer.toJSON())).not.toContain("Reading storage");
  });

  test("an admin cannot rename the engine", async () => {
    expect(byTestId(await renderDetail("admin"), "button-rename-engine-instance-1").length).toBe(0);
  });

  test("an engine that cannot open offers no launch on its own page", async () => {
    engineHosting = "external";
    engineOpens = false;
    const renderer = await renderDetail("owner");
    expect(byTestId(renderer, "button-launch-engine").length).toBe(0);
    expect(text(renderer, "text-engine-health")).toEqual(["Not connected"]);
  });

  describe("deleting", () => {
    const confirmDelete = async (renderer: ReactTestRenderer) => {
      const [dialog] = renderer.root.findAll((node) => node.props.testId === "button-confirm-delete-engine");
      await act(async () => dialog.props.onConfirm());
    };

    test("only the owner is offered it, for an engine whose setup failed too", async () => {
      engineStatus = "failed";
      const owner = await renderDetail("owner");
      expect(byTestId(owner, "button-delete-engine").length).toBe(1);
      expect(byTestId(owner, "button-retry-setup").length).toBe(1);
      expect(byTestId(await renderDetail("admin"), "button-delete-engine").length).toBe(0);
    });

    test("a running engine has no setup to retry", async () => {
      expect(byTestId(await renderDetail("owner"), "button-retry-setup").length).toBe(0);
    });

    test("a plan that must be canceled first puts its cancellation on the card", async () => {
      actionAnswers["billingCommands:settings"] = { email: null, paymentMethod: null, cancelAt: null };
      actionAnswers["instances:deleteInstance"] = new ConvexError({ code: "plan_active", message: "Cancel first" });
      const renderer = await renderDetail("owner");
      expect(byTestId(renderer, "section-cancel-plan-first").length).toBe(0);
      await confirmDelete(renderer);
      expect(actionArgs["instances:deleteInstance"]).toEqual({ instanceId: "instance-1" });
      expect(byTestId(renderer, "section-cancel-plan-first").length).toBe(1);
      expect(byTestId(renderer, "button-cancel-plan").length).toBe(1);
    });
  });

  describe("connection card", () => {
    test("a hosted engine has no address to set", async () => {
      expect(byTestId(await renderDetail("owner"), "card-engine-connection").length).toBe(0);
    });

    test("a self-hosted engine shows its address and, until it connects, a Connect button", async () => {
      engineHosting = "external";
      const renderer = await renderDetail("owner");
      expect(byTestId(renderer, "input-engine-connection-url")[0].props.value).toBe("https://engine.example");
      expect(text(renderer, "text-engine-connection-status")).toEqual(["Not connected yet."]);
      expect(byTestId(renderer, "button-connect-engine").length).toBe(1);
    });

    test("connects without a token unless one was entered", async () => {
      engineHosting = "external";
      actionAnswers["registration:registerInstance"] = { ok: true };
      const renderer = await renderDetail("owner");
      await act(async () => byTestId(renderer, "button-connect-engine")[0].props.onClick());
      expect(actionArgs["registration:registerInstance"]).toEqual({ instanceId: "instance-1" });
    });

    test("presents the token the owner typed after opening the field", async () => {
      engineHosting = "external";
      actionAnswers["registration:registerInstance"] = { ok: true };
      const renderer = await renderDetail("owner");
      expect(byTestId(renderer, "input-registration-token").length).toBe(0);
      await act(async () => byTestId(renderer, "button-add-registration-token")[0].props.onClick());
      await act(async () =>
        byTestId(renderer, "input-registration-token")[0].props.onChange({ target: { value: "  tok-123  " } })
      );
      await act(async () => byTestId(renderer, "button-connect-engine")[0].props.onClick());
      expect(actionArgs["registration:registerInstance"]).toEqual({
        instanceId: "instance-1",
        registrationToken: "tok-123",
      });
    });

    test("only an owner can change the address", async () => {
      engineHosting = "external";
      const admin = await renderDetail("admin");
      expect(byTestId(admin, "input-engine-connection-url")[0].props.readOnly).toBe(true);
      expect(byTestId(admin, "button-save-engine-connection-url").length).toBe(0);
    });
  });

  test("an engine of another organization goes back to the list", async () => {
    const renderer = await renderDetail("owner", "someone-elses");
    expect(byTestId(renderer, "section-engine-dashboard").length).toBe(0);
  });
});

const SPONSORSHIP: Sponsorship = {
  id: "sp1",
  interval: "month",
  amountCents: 25_000,
  currency: "usd",
  state: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: Date.parse("2026-12-01T12:00:00Z"),
  createdAt: Date.parse("2026-11-01T12:00:00Z"),
  payments: [
    { id: "pay1", amountCents: 25_000, status: "paid", paidAt: Date.parse("2026-11-01T12:00:00Z"), receiptUrl: null },
  ],
};
const ONE_TIME: Sponsorship = {
  ...SPONSORSHIP,
  id: "sp2",
  interval: "once",
  state: "complete",
  currentPeriodEnd: null,
};
const INVOICE: Invoice = {
  id: "in1",
  periodStart: Date.parse("2026-10-01T12:00:00Z"),
  amountCents: 6_000,
  status: "paid",
  hostedUrl: "https://pay.example/in1",
  pdfUrl: null,
};

const MANAGE_BUTTONS = [
  "button-change-amount-sp1",
  "button-update-payment-method-sp1",
  "button-cancel-sponsorship-sp1",
];

describe("Overview and Sponsorship pages", () => {
  test("the owner sees the organization's engine and a way to launch it, and no plan", async () => {
    const renderer = await render("owner", <OverviewPage />);
    expect(byTestId(renderer, "button-launch-instance-1").length).toBe(1);
    expect(byTestId(renderer, "card-active-plan").length).toBe(0);
  });

  test("the owner's Plans page shows the plan they are on and the choices", async () => {
    const renderer = await render("owner", <PlansPage />);
    expect(byTestId(renderer, "card-active-plan").length).toBe(1);
    expect(byTestId(renderer, "button-choose-basic").length).toBe(1);
    expect(byTestId(renderer, "button-choose-starter").length).toBe(1);
    expect(byTestId(renderer, "button-choose-pro").length).toBe(1);
  });

  test("an organization exempt until a date reads the date and what follows, on its own plan only", async () => {
    subscription = {
      plan: "basic",
      interval: null,
      state: "exempt",
      stateReason: null,
      nextBillingAt: null,
      graceEndsAt: null,
      exemptUntil: Date.parse("2027-12-31T12:00:00Z"),
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
    };
    const renderer = await render("owner", <PlansPage />);
    const [exemption] = text(renderer, "text-exemption");
    expect(exemption).toMatch(/^Basic, free until .*2027\. After that, your woofx3 sleeps until you choose a plan\.$/);
    expect(textOf(byTestId(renderer, "section-upgrade-options")[0])).not.toContain("free until");
  });

  test("a lapsed plan shows no next billing date and no price on the Overview", async () => {
    subscription = {
      plan: "basic",
      interval: "month",
      state: "payment_lapsed",
      stateReason: null,
      nextBillingAt: Date.parse("2027-02-21T12:00:00Z"),
      graceEndsAt: Date.parse("2027-01-04T12:00:00Z"),
      exemptUntil: null,
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
    };
    const renderer = await render("owner", <OverviewPage />);
    expect(byTestId(renderer, "stat-next-billing").length).toBe(0);
    expect(textOf(byTestId(renderer, "stat-plan")[0])).not.toContain("$");
  });

  test("an exempt organization can still choose a paid plan", async () => {
    subscription = {
      plan: "basic",
      interval: null,
      state: "exempt",
      stateReason: null,
      nextBillingAt: null,
      graceEndsAt: null,
      exemptUntil: Date.parse("2027-12-31T12:00:00Z"),
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
    };
    const renderer = await render("owner", <PlansPage />);
    expect(textOf(byTestId(renderer, "button-choose-pro")[0])).toBe("Choose Pro");
    expect(textOf(byTestId(renderer, "button-choose-starter")[0])).toBe("Choose Starter");
  });

  test("an open-ended exemption says nothing about an end", async () => {
    subscription = {
      plan: "basic",
      interval: null,
      state: "exempt",
      stateReason: null,
      nextBillingAt: null,
      graceEndsAt: null,
      exemptUntil: null,
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
    };
    expect(byTestId(await render("owner", <PlansPage />), "text-exemption").length).toBe(0);
  });

  test("an organization with only self-hosted engines still sees every plan, with nothing to buy", async () => {
    engineHosting = "external";
    const renderer = await render("owner", <PlansPage />);
    expect(byTestId(renderer, "card-plan-basic").length).toBe(1);
    expect(byTestId(renderer, "card-plan-starter").length).toBe(1);
    expect(byTestId(renderer, "card-plan-pro").length).toBe(1);
    expect(byTestId(renderer, "button-choose-pro").length).toBe(0);
  });

  test("the plan chooser shows the plane's prices and plan names", async () => {
    const page = JSON.stringify((await render("owner", <PlansPage />)).toJSON());
    expect(page).toContain("$5/mo");
    expect(page).toContain("$75/mo");
    expect(page).toContain("$150/mo");
    expect(page).not.toContain("price unavailable");
  });

  test("the plan chooser says price unavailable when the plane has no price to give", async () => {
    actionAnswers["prices:list"] = { state: "unavailable", names: { basic: "Basic", starter: "Starter", pro: "Pro" } };
    const page = JSON.stringify((await render("owner", <PlansPage />)).toJSON());
    expect(page).toContain("price unavailable");
    expect(page).not.toContain("/mo");
  });

  test("only the owner can rename the organization, from the Overview", async () => {
    expect(byTestId(await render("owner", <OverviewPage />), "button-rename-organization").length).toBe(1);
    expect(byTestId(await render("admin", <OverviewPage />), "button-rename-organization").length).toBe(0);
  });

  test.each([["admin" as const], [null]])("%p with no sponsorship sees the pitch alone", async (role) => {
    actionAnswers["sponsorships:mine"] = [];
    const renderer = await render(role, <SponsorshipPage />);
    expect(byTestId(renderer, "card-sponsorship").length).toBe(1);
    expect(byTestId(renderer, "link-become-sponsor")[0].props.href).toBe("/sponsor/start");
  });

  test("a viewer with no organization is offered a streaming engine", async () => {
    actionAnswers["sponsorships:mine"] = [];
    const renderer = await render(null, <OverviewPage />);
    expect(byTestId(renderer, "link-set-up-engine")[0].props.href).toBe("/auth/onboarding");
  });

  test.each([["owner" as const], ["admin" as const]])("%p, in an organization, is not offered one", async (role) => {
    actionAnswers["sponsorships:mine"] = [];
    expect(byTestId(await render(role, <OverviewPage />), "card-create-engine").length).toBe(0);
  });

  test.each([["owner" as const], ["admin" as const], [null]])(
    "%p sees their monthly sponsorship and can manage it",
    async (role) => {
      actionAnswers["sponsorships:mine"] = [SPONSORSHIP];
      const renderer = await render(role, <SponsorshipPage />);
      expect(text(renderer, "text-sponsorship-amount")).toEqual(["$250/mo"]);
      expect(text(renderer, "text-sponsorship-state")).toEqual(["Active"]);
      expect(byTestId(renderer, "link-become-sponsor").length).toBe(0);
      for (const id of MANAGE_BUTTONS) {
        expect(byTestId(renderer, id).length).toBe(1);
      }
    }
  );

  test("a one-time sponsorship has nothing to manage", async () => {
    actionAnswers["sponsorships:mine"] = [{ ...ONE_TIME, id: "sp1" }];
    const renderer = await render(null, <SponsorshipPage />);
    expect(text(renderer, "text-sponsorship-amount")).toEqual(["$250 once"]);
    for (const id of MANAGE_BUTTONS) {
      expect(byTestId(renderer, id).length).toBe(0);
    }
  });

  test("a sponsorship set to end offers no changes", async () => {
    actionAnswers["sponsorships:mine"] = [{ ...SPONSORSHIP, cancelAtPeriodEnd: true }];
    const renderer = await render(null, <SponsorshipPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("Canceled. Your sponsorship ends on");
    expect(text(renderer, "text-sponsorship-state")[0]).toMatch(/^Ending /);
    for (const id of MANAGE_BUTTONS) {
      expect(byTestId(renderer, id).length).toBe(0);
    }
  });

  test("a failed payment says so and still offers the card update", async () => {
    actionAnswers["sponsorships:mine"] = [{ ...SPONSORSHIP, state: "past_due" }];
    const renderer = await render(null, <SponsorshipPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("didn't go through");
    expect(byTestId(renderer, "button-update-payment-method-sp1").length).toBe(1);
  });
});

describe("Sponsorship page checkout return", () => {
  test("stays pending while the plane has not completed the checkout", async () => {
    search = "sponsorship=done&sponsorshipCheckout=c1";
    actionAnswers["sponsorships:checkoutState"] = { state: "awaiting_payment" };
    const renderer = await render(null, <SponsorshipPage />);
    await settle();
    expect(text(renderer, "text-sponsorship-done")).toEqual(["Finalizing your payment..."]);
    expect(askedActions).toContain("sponsorships:checkoutState");
  });

  test("confirms only once the plane says complete, then reloads the sponsorships", async () => {
    search = "sponsorship=done&sponsorshipCheckout=c1";
    actionAnswers["sponsorships:checkoutState"] = { state: "complete" };
    const renderer = await render(null, <SponsorshipPage />);
    await settle();
    expect(text(renderer, "text-sponsorship-done")[0]).toContain("Your payment is confirmed");
    expect(askedActions.filter((name) => name === "sponsorships:mine").length).toBeGreaterThan(1);
  });

  test("a return with no checkout id is pending without asking", async () => {
    search = "sponsorship=done";
    const renderer = await render(null, <SponsorshipPage />);
    expect(text(renderer, "text-sponsorship-done")[0]).toContain("being confirmed");
    expect(askedActions).not.toContain("sponsorships:checkoutState");
  });

  test("a return from the card-update page confirms it", async () => {
    search = "sponsorshipPaymentMethod=returned";
    actionAnswers["sponsorships:mine"] = [SPONSORSHIP];
    const renderer = await render(null, <SponsorshipPage />);
    expect(text(renderer, "text-payment-method-updated")).toEqual(["Payment method updated."]);
  });

  test("with no card-update marker there is no confirmation", async () => {
    const renderer = await render(null, <SponsorshipPage />);
    expect(byTestId(renderer, "text-payment-method-updated").length).toBe(0);
  });

  test("a cancelled checkout says nothing was charged", async () => {
    search = "sponsorship=cancelled";
    const renderer = await render(null, <SponsorshipPage />);
    expect(text(renderer, "text-sponsorship-cancelled")).toEqual(["Checkout canceled. Nothing was charged."]);
  });

  test("the organization's checkout keys do not start a sponsorship return", async () => {
    search = "checkout=done&checkoutId=c1";
    const renderer = await render(null, <SponsorshipPage />);
    expect(byTestId(renderer, "text-sponsorship-done").length).toBe(0);
    expect(askedActions).not.toContain("sponsorships:checkoutState");
  });
});

describe("managing how the organization pays", () => {
  const END = Date.parse("2026-12-15T12:00:00Z");
  const CARD = { brand: "visa", last4: "4242", expMonth: 4, expYear: 2030 };
  const settings = (cancelAt: number | null = null) => ({
    email: "books@x.test",
    paymentMethod: { kind: "card", card: CARD },
    cancelAt,
  });
  const click = (renderer: ReactTestRenderer, id: string) =>
    act(async () => {
      await byTestId(renderer, id)[0].props.onClick();
    });

  beforeEach(() => {
    subscription = paying("pro", "month");
    flags = { "custom-checkout": true };
    actionAnswers["billingCommands:settings"] = settings();
    actionAnswers["billingCommands:scheduledPlanChange"] = null;
  });

  test.each([
    ["a plan", "checkout=done&checkoutId=c1", "Payment received. Your plan is active."],
    [
      "an hours pack",
      "checkout=done&checkoutId=c1&bought=hours",
      "Payment received. Your extra awake hours are ready to use.",
    ],
  ])("back from paying for %s, Plans says what was bought", async (_what, address, shown) => {
    search = address;
    actionAnswers["billingCommands:checkoutState"] = { state: "complete" };
    const renderer = await render("owner", <PlansPage />);
    await settle();
    expect(text(renderer, "text-checkout-done")).toEqual([shown]);
  });

  test("Plans offers to cancel in place of the provider's portal", async () => {
    const renderer = await render("owner", <PlansPage />);
    expect(byTestId(renderer, "button-cancel-plan").length).toBe(1);
    expect(byTestId(renderer, "button-manage-billing").length).toBe(0);
  });

  test("with our own payment page off, the portal is still the way and nothing new is asked", async () => {
    flags = {};
    const plans = await render("owner", <PlansPage />);
    expect(byTestId(plans, "button-manage-billing").length).toBe(1);
    const payments = await render("owner", <PaymentsPage />);
    expect(byTestId(payments, "card-payment-details").length).toBe(0);
    expect(askedActions).not.toContain("billingCommands:settings");
  });

  test("a plan set to end says when, and can be kept", async () => {
    actionAnswers["billingCommands:settings"] = settings(END);
    const renderer = await render("owner", <PlansPage />);
    expect(textOf(byTestId(renderer, "text-plan-ending")[0])).toContain(`Your plan ends on ${formatDay(END)}`);
    expect(byTestId(renderer, "button-cancel-plan").length).toBe(0);
    actionAnswers["billingCommands:settings"] = settings();
    await click(renderer, "button-resume-plan");
    expect(actionArgs["billingCommands:setPlanCancellation"]).toEqual({ accountId: ACCOUNT_ID, cancel: false });
    expect(byTestId(renderer, "text-plan-ending").length).toBe(0);
  });

  test("Payments shows the card and the receipt email, and saves a new one", async () => {
    const renderer = await render("owner", <PaymentsPage />);
    expect(text(renderer, "text-payment-method")).toEqual(["Visa ending 4242, expires 04/2030"]);
    expect(text(renderer, "text-billing-email")).toEqual(["books@x.test"]);
    await click(renderer, "button-change-billing-email");
    await act(async () => {
      byTestId(renderer, "input-billing-email")[0].props.onChange({ target: { value: "new@x.test" } });
    });
    actionAnswers["billingCommands:settings"] = { ...settings(), email: "new@x.test" };
    await act(async () => {
      await byTestId(renderer, "form-billing-email")[0].props.onSubmit({ preventDefault: () => undefined });
    });
    expect(actionArgs["billingCommands:updateEmail"]).toEqual({ accountId: ACCOUNT_ID, email: "new@x.test" });
    expect(text(renderer, "text-billing-email")).toEqual(["new@x.test"]);
  });

  test("after a new card, an unpaid invoice is looked up again", async () => {
    const realSetTimeout = globalThis.setTimeout;
    const checks: Array<() => void> = [];
    globalThis.setTimeout = ((run: () => void, delay?: number) =>
      (delay ?? 0) >= 4_000 ? checks.push(run) : realSetTimeout(run, delay)) as unknown as typeof setTimeout;
    try {
      search = "planPaymentMethod=returned";
      actionAnswers["billingCommands:invoices"] = [{ ...INVOICE, status: "open" }];
      const renderer = await render("owner", <PaymentsPage />);
      expect(byTestId(renderer, "text-payment-method-updated").length).toBe(1);
      expect(JSON.stringify(renderer.toJSON())).toContain('"Pay"');
      actionAnswers["billingCommands:invoices"] = [INVOICE];
      await act(async () => {
        checks[0]?.();
      });
      expect(JSON.stringify(renderer.toJSON())).not.toContain('"Pay"');
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
  });

  test("an organization that never bought has no payment details to show", async () => {
    subscription = { ...paying("basic", "month"), state: "trialing", hasProviderSubscription: false };
    actionAnswers["billingCommands:settings"] = { email: null, paymentMethod: null, cancelAt: null };
    const renderer = await render("owner", <PaymentsPage />);
    expect(byTestId(renderer, "card-payment-details").length).toBe(0);
  });
});

describe("Payments page", () => {
  test("lists the organization's invoices", async () => {
    actionAnswers["billingCommands:invoices"] = [INVOICE];
    const renderer = await render("owner", <PaymentsPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("Plan");
    expect(JSON.stringify(renderer.toJSON())).not.toContain("Monthly sponsorship");
    expect(askedActions).not.toContain("sponsorships:mine");
  });

  test("lists an hours pack bought by an organization with no billing yet to invoice", async () => {
    actionAnswers["billingCommands:invoices"] = new ConvexError({ code: "subscription_not_found", message: "m" });
    actionAnswers["billingCommands:purchases"] = [
      {
        id: "p1",
        kind: "awake_pack",
        hours: 50,
        listingName: null,
        amountCents: 500,
        status: "paid",
        paidAt: 1,
        receiptUrl: null,
      },
    ];
    const renderer = await render("owner", <PaymentsPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("50 extra hours");
  });

  test("an empty history says so once", async () => {
    actionAnswers["billingCommands:invoices"] = [];
    const renderer = await render("owner", <PaymentsPage />);
    expect(JSON.stringify(renderer.toJSON()).split("No payments yet.").length - 1).toBe(1);
  });

  test("while loading shows neither rows, empty state nor error", async () => {
    actionAnswers["billingCommands:invoices"] = NEVER;
    const renderer = await render("owner", <PaymentsPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("Loading payments...");
    expect(JSON.stringify(renderer.toJSON())).not.toContain("No payments yet.");
    expect(byTestId(renderer, "text-payments-failed").length).toBe(0);
  });

  test("a failed lookup shows one error and no empty state", async () => {
    actionAnswers["billingCommands:invoices"] = new Error("Billing hit a problem.");
    const renderer = await render("owner", <PaymentsPage />);
    expect(byTestId(renderer, "text-payments-failed").length).toBe(1);
    expect(JSON.stringify(renderer.toJSON())).not.toContain("No payments yet.");
  });

  test("an organization with no billing yet has no invoices and no error", async () => {
    actionAnswers["billingCommands:invoices"] = new ConvexError({ code: "subscription_not_found", message: "m" });
    const renderer = await render("owner", <PaymentsPage />);
    expect(byTestId(renderer, "text-payments-failed").length).toBe(0);
  });
});

describe("Sponsorship payments", () => {
  test("lists the receipts of what the person has paid", async () => {
    actionAnswers["sponsorships:mine"] = [SPONSORSHIP];
    const renderer = await render(null, <SponsorshipPage />);
    await settle();
    expect(byTestId(renderer, "card-sponsorship-payments").length).toBe(1);
  });

  test("a failed lookup shows the error and no pitch", async () => {
    actionAnswers["sponsorships:mine"] = new Error("Billing hit a problem.");
    const renderer = await render(null, <SponsorshipPage />);
    expect(JSON.stringify(renderer.toJSON())).toContain("Billing hit a problem.");
    expect(byTestId(renderer, "link-become-sponsor").length).toBe(0);
  });

  test("while loading shows no pitch", async () => {
    actionAnswers["sponsorships:mine"] = NEVER;
    const renderer = await render(null, <SponsorshipPage />);
    expect(byTestId(renderer, "link-become-sponsor").length).toBe(0);
  });
});

describe("narrow widths", () => {
  test("engines are cards, not a table", async () => {
    const renderer = await render("owner", <OverviewPage />);
    expect(renderer.root.findAll((node) => node.type === "table").length).toBe(0);
  });

  test("member rows stack their controls instead of clipping them in a table", async () => {
    const answers = { members: [member("owner-user", "owner")], meId: "owner-user" };
    const renderer = await render("owner", <TeamPage />, answers);
    const [row] = byTestId(renderer, "row-org-member-owner-user");
    expect(row.props.className).toContain("flex-col");
    expect(renderer.root.findAll((node) => node.type === "table").length).toBe(0);
  });
});
