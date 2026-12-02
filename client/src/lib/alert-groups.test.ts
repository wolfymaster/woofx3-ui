import { describe, expect, test } from "bun:test";
import {
  type AlertNode,
  alertMenuPath,
  alertSectionAnchor,
  anchoredPresets,
  buildAlertTree,
  countAlertsByNode,
  findAlertNode,
  flattenAlertTree,
  OTHER_PLATFORM_KEY,
  pruneUnusedAlerts,
  subtreePresets,
} from "@/lib/alert-groups";
import { taxonomyLabel } from "@/lib/taxonomy";
import type { TriggerPreset } from "@/lib/workflow-presets";

const icon = (() => null) as unknown as TriggerPreset["icon"];

function preset(id: string, name: string, taxonomy?: string[], event?: string): TriggerPreset {
  return { id, name, description: "", icon, category: "General", color: "#888", event, taxonomy };
}

/** The tree as nested labels, which is what a reader of the menu sees. */
function outline(nodes: AlertNode[]): unknown[] {
  return nodes.map((node) => (node.children.length > 0 ? { [node.label]: outline(node.children) } : node.label));
}

describe("alertMenuPath", () => {
  test("reads the platform axis, then the alert axis, not the event name", () => {
    expect(alertMenuPath(preset("t", "Follow", ["platform.twitch", "alert.follow"], "follow.received"))).toEqual([
      "twitch",
      "follow",
    ]);
  });

  test("gives every segment of a nested alert axis its own level", () => {
    expect(alertMenuPath(preset("t", "Gift", ["alert.subscription.gift.community", "platform.twitch"]))).toEqual([
      "twitch",
      "subscription",
      "gift",
      "community",
    ]);
  });

  test("puts a trigger with no platform axis under Other", () => {
    expect(alertMenuPath(preset("t", "Donation", ["alert.donation"]))).toEqual([OTHER_PLATFORM_KEY, "donation"]);
  });

  test("a system trigger is configured on its resource page, not in Alerts", () => {
    expect(
      alertMenuPath(
        preset("t", "Counter Goal Met", ["system.counter", "platform.system", "alert.counter"], "goal.reached")
      )
    ).toBeUndefined();
  });

  // The regression the declared axis replaced: grouping by the leading event segment
  // put every `channel.*` event in one bucket once events became scope-first.
  test("does not collapse events that share a scope", () => {
    const follow = alertMenuPath(preset("t1", "Follow", ["alert.follow"], "follow.received"));
    const cheer = alertMenuPath(preset("t2", "Cheer", ["alert.cheer"], "bits.cheered"));
    expect(follow).not.toEqual(cheer);
  });

  test("a trigger with no alert axis is not an alert type", () => {
    expect(
      alertMenuPath(preset("t", "Workflow created", ["platform.twitch", "system.workflow"], "db.workflow.created.*"))
    ).toBeUndefined();
    expect(alertMenuPath(preset("t", "No taxonomy at all", undefined, "follow.received"))).toBeUndefined();
  });

  test("an empty or malformed alert axis is not an alert type", () => {
    expect(alertMenuPath(preset("t", "Empty leaf", ["alert."]))).toBeUndefined();
    expect(alertMenuPath(preset("t", "Empty segment", ["alert.subscription..gift"]))).toBeUndefined();
  });

  test("a malformed platform axis falls back to Other", () => {
    expect(alertMenuPath(preset("t", "Cheer", ["platform.", "alert.cheer"]))).toEqual([OTHER_PLATFORM_KEY, "cheer"]);
  });
});

describe("taxonomyLabel", () => {
  test("splits camelCase into words", () => {
    expect(taxonomyLabel("subscriptionGift")).toBe("Subscription Gift");
  });

  test("uses the real name where humanising the segment would get it wrong", () => {
    expect(taxonomyLabel("channelpoints")).toBe("Channel Points");
    expect(taxonomyLabel("hypetrain")).toBe("Hype Train");
    expect(taxonomyLabel("watchstreak")).toBe("Watch Streak");
    expect(taxonomyLabel("subscription")).toBe("Subscriptions");
    expect(taxonomyLabel("counter")).toBe("Counters");
  });

  test("title-cases a single word", () => {
    expect(taxonomyLabel("twitch")).toBe("Twitch");
    expect(taxonomyLabel(OTHER_PLATFORM_KEY)).toBe("Other");
  });
});

describe("buildAlertTree", () => {
  test("groups by platform first, then by what happened", () => {
    const tree = buildAlertTree([
      preset("t1", "Channel subscribe", ["platform.twitch", "alert.subscription"], "subscription.started"),
      preset("t2", "Channel resub", ["platform.twitch", "alert.subscription"], "subscription.renewed"),
      preset("t3", "Channel cheer", ["platform.twitch", "alert.cheer"], "bits.cheered"),
      preset("t4", "Kick cheer", ["platform.kick", "alert.cheer"], "bits.cheered"),
    ]);
    expect(outline(tree)).toEqual([{ Kick: ["Cheer"] }, { Twitch: ["Cheer", "Subscriptions"] }]);
    expect(findAlertNode(tree, ["twitch", "subscription"])?.presets).toHaveLength(2);
  });

  test("nests as deep as the alert axis goes, keeping triggers at every level", () => {
    const tree = buildAlertTree([
      preset("t1", "Subscribe", ["platform.twitch", "alert.subscription"]),
      preset("t2", "Gift", ["platform.twitch", "alert.subscription.gift"]),
      preset("t3", "Community gift", ["platform.twitch", "alert.subscription.gift.community"]),
    ]);
    expect(outline(tree)).toEqual([{ Twitch: [{ Subscriptions: [{ Gift: ["Community"] }] }] }]);
    const subscriptions = findAlertNode(tree, ["twitch", "subscription"]);
    expect(subscriptions?.presets.map((p) => p.name)).toEqual(["Subscribe"]);
    expect(subscriptions && subtreePresets(subscriptions).map((p) => p.name)).toEqual([
      "Subscribe",
      "Gift",
      "Community gift",
    ]);
  });

  // Twitch's shared-chat events declare `alert.shared.*`, so activity from another
  // channel during a shared session sits under its own level rather than beside the
  // channel's own events, which repeats "Subscriptions › Gift" at a second depth.
  test("a shared branch keeps its own copy of a kind that also exists beside it", () => {
    const tree = buildAlertTree([
      preset("t1", "Gift", ["platform.twitch", "alert.subscription.gift"]),
      preset("t2", "Shared gift", ["platform.twitch", "alert.shared.subscription.gift"]),
      preset("t3", "Shared raid", ["platform.twitch", "alert.shared.raid"]),
    ]);
    expect(outline(tree)).toEqual([
      { Twitch: [{ Shared: ["Raid", { Subscriptions: ["Gift"] }] }, { Subscriptions: ["Gift"] }] },
    ]);
    expect(findAlertNode(tree, ["twitch", "shared", "subscription", "gift"])?.presets.map((p) => p.name)).toEqual([
      "Shared gift",
    ]);
    expect(findAlertNode(tree, ["twitch", "subscription", "gift"])?.presets.map((p) => p.name)).toEqual(["Gift"]);
  });

  test("places Other after every named platform", () => {
    const tree = buildAlertTree([
      preset("t1", "Donation", ["alert.donation"]),
      preset("t2", "Zebra cheer", ["platform.zebra", "alert.cheer"]),
      preset("t3", "Apple cheer", ["platform.apple", "alert.cheer"]),
    ]);
    expect(tree.map((node) => node.label)).toEqual(["Apple", "Zebra", "Other"]);
  });

  test("lifecycle triggers are not offered as alert types", () => {
    const tree = buildAlertTree([
      preset("t1", "Channel follow", ["platform.twitch", "alert.follow"], "follow.received"),
      preset("t2", "Workflow created", ["system.workflow"], "db.workflow.created.*"),
      preset("t3", "Chat command", ["system.chat"], "command.*.invoked"),
    ]);
    expect(outline(tree)).toEqual([{ Twitch: ["Follow"] }]);
  });

  test("no System platform appears in the tree", () => {
    const tree = buildAlertTree([
      preset("t1", "Counter Goal Met", ["system.counter", "platform.system", "alert.counter"], "goal.reached"),
      preset("t2", "Channel cheer", ["platform.twitch", "alert.cheer"], "bits.cheered"),
    ]);
    expect(outline(tree)).toEqual([{ Twitch: ["Cheer"] }]);
  });

  test("orders kinds by label and presets by name", () => {
    const tree = buildAlertTree([
      preset("t1", "Zulu", ["alert.raid"]),
      preset("t2", "Alpha", ["alert.raid"]),
      preset("t3", "Anything", ["alert.cheer"]),
    ]);
    expect(outline(tree)).toEqual([{ Other: ["Cheer", "Raid"] }]);
    expect(findAlertNode(tree, ["other", "raid"])?.presets.map((p) => p.name)).toEqual(["Alpha", "Zulu"]);
  });

  test("no alert triggers yields no tree", () => {
    expect(buildAlertTree([preset("t1", "Workflow created", ["system.workflow"])])).toEqual([]);
  });
});

describe("findAlertNode", () => {
  const tree = buildAlertTree([
    preset("t1", "Follow", ["platform.twitch", "alert.follow"]),
    preset("t2", "Gift", ["platform.twitch", "alert.subscription.gift"]),
  ]);

  test("finds a node at any depth", () => {
    expect(findAlertNode(tree, ["twitch"])?.label).toBe("Twitch");
    expect(findAlertNode(tree, ["twitch", "subscription", "gift"])?.label).toBe("Gift");
  });

  test("returns undefined for an unknown or empty path", () => {
    expect(findAlertNode(tree, ["twitch", "nope"])).toBeUndefined();
    expect(findAlertNode(tree, ["follow"])).toBeUndefined();
    expect(findAlertNode(tree, [])).toBeUndefined();
  });
});

describe("flattenAlertTree", () => {
  test("lists each node holding triggers, labelled with its whole trail", () => {
    const sections = flattenAlertTree(
      buildAlertTree([
        preset("t1", "Subscribe", ["platform.twitch", "alert.subscription"]),
        preset("t2", "Community gift", ["platform.twitch", "alert.subscription.gift.community"]),
      ])
    );
    expect(sections.map((section) => section.label)).toEqual([
      "Twitch › Subscriptions",
      "Twitch › Subscriptions › Gift › Community",
    ]);
  });
});

describe("countAlertsByNode", () => {
  test("counts each alert at its node and every ancestor", () => {
    const counts = countAlertsByNode([
      [["twitch", "subscription"], 2],
      [["twitch", "subscription", "gift"], 1],
      [["twitch", "cheer"], 3],
    ]);
    expect(counts.get("twitch")).toBe(6);
    expect(counts.get("twitch/subscription")).toBe(3);
    expect(counts.get("twitch/subscription/gift")).toBe(1);
    expect(counts.get("twitch/cheer")).toBe(3);
  });
});

describe("alertSectionAnchor", () => {
  test("slugs the event into an element id", () => {
    expect(alertSectionAnchor(preset("row-1", "Channel resub", [], "subscription.renewed"))).toBe(
      "event-subscription-renewed"
    );
  });

  test("falls back to the row id when there is no event", () => {
    expect(alertSectionAnchor(preset("Row_1", "Webhook"))).toBe("event-row-1");
  });
});

describe("anchoredPresets", () => {
  const tax = ["platform.twitch", "alert.subscription"];

  test("lists a leaf's triggers once there are two", () => {
    const [twitch] = buildAlertTree([
      preset("a", "Channel subscribe", tax, "subscription.started"),
      preset("b", "Channel resub", tax, "subscription.renewed"),
    ]);
    expect(anchoredPresets(twitch.children[0]).map((p) => p.name)).toEqual(["Channel resub", "Channel subscribe"]);
  });

  test("lists nothing for a leaf with one trigger, or a node with children", () => {
    const [twitch] = buildAlertTree([
      preset("a", "Channel subscribe", tax, "subscription.started"),
      preset("b", "Gift", ["platform.twitch", "alert.subscription.gift"], "subscription.gifted"),
    ]);
    const subscriptions = twitch.children[0];
    expect(anchoredPresets(subscriptions)).toEqual([]);
    expect(anchoredPresets(subscriptions.children[0])).toEqual([]);
  });
});

describe("pruneUnusedAlerts", () => {
  const follow = preset("follow", "Follow", ["platform.twitch", "alert.follow"], "follow.received");
  const tier1 = preset("tier1", "Tier 1", ["platform.twitch", "alert.subscription.new"], "sub.tier1");
  const tier2 = preset("tier2", "Tier 2", ["platform.twitch", "alert.subscription.new"], "sub.tier2");
  const gift = preset("gift", "Gift", ["platform.twitch", "alert.subscription.gift"], "sub.gift");
  const donation = preset("donation", "Donation", ["platform.streamlabs", "alert.donation"], "donation");
  const tree = buildAlertTree([follow, tier1, tier2, gift, donation]);

  function prune(configured: [path: string[], event: string][], selectedId: string | null = null) {
    return pruneUnusedAlerts(tree, {
      counts: countAlertsByNode(configured.map(([path]) => [path, 1])),
      configuredEvents: new Set(configured.map(([, event]) => event)),
      selectedId,
    });
  }

  test("drops leaves, groups and platforms with nothing configured beneath them", () => {
    expect(outline(prune([[["twitch", "subscription", "gift"], "sub.gift"]]))).toEqual([
      { Twitch: [{ Subscriptions: ["Gift"] }] },
    ]);
  });

  test("keeps every entry with a configured alert, and the path above it", () => {
    const pruned = prune([
      [["twitch", "follow"], "follow.received"],
      [["streamlabs", "donation"], "donation"],
    ]);
    expect(outline(pruned)).toEqual([{ Streamlabs: ["Donation"] }, { Twitch: ["Follow"] }]);
  });

  test("is empty when nothing is configured and nothing is selected", () => {
    expect(prune([])).toEqual([]);
  });

  test("lists only the configured presets of a kept entry", () => {
    const pruned = prune([[["twitch", "subscription", "new"], "sub.tier2"]]);
    const entry = findAlertNode(pruned, ["twitch", "subscription", "new"]);
    expect(entry?.presets.map((p) => p.id)).toEqual(["tier2"]);
  });

  test("keeps the selected entry and the path to it even when unused", () => {
    const pruned = prune([[["twitch", "follow"], "follow.received"]], "twitch/subscription/gift");
    expect(outline(pruned)).toEqual([{ Twitch: ["Follow", { Subscriptions: ["Gift"] }] }]);
  });

  test("keeps every preset of the selected entry, since its page shows them all", () => {
    const pruned = prune([[["twitch", "subscription", "new"], "sub.tier1"]], "twitch/subscription/new");
    const entry = findAlertNode(pruned, ["twitch", "subscription", "new"]);
    expect(entry?.presets.map((p) => p.id)).toEqual(["tier1", "tier2"]);
  });

  test("keeps a selected group without its unused children", () => {
    const pruned = prune([], "twitch/subscription");
    expect(pruned).toHaveLength(1);
    expect(findAlertNode(pruned, ["twitch", "subscription"])?.children).toEqual([]);
  });

  test("leaves the tree it was given unchanged", () => {
    prune([]);
    expect(findAlertNode(tree, ["twitch", "subscription", "new"])?.presets).toHaveLength(2);
  });
});
