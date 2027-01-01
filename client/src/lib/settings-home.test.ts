import { describe, expect, test } from "bun:test";
import { settingsHome } from "@/lib/settings-home";

const widgets = [{ id: "board" }];

describe("settingsHome", () => {
  test.each([
    ["a joke command", { category: "chat", taxonomy: ["function.chat"] }, "commands"],
    ["giveaways", { category: "chat", taxonomy: ["chat.giveaways"] }, "commands"],
    ["loyalty points", { category: "chat", taxonomy: ["chat.loyalty"] }, "commands"],
    ["timed messages", { category: "chat", taxonomy: ["chat.timers"] }, "schedules"],
    ["a support board", { category: "overlay", taxonomy: ["overlay.support"], widgets }, "scene"],
    ["a platform with a taxonomy", { category: "platform", taxonomy: ["platform.discord"] }, "platforms"],
    ["a platform with only a category", { category: "platform" }, "platforms"],
    ["a platform that also has a widget", { category: "platform", widgets }, "platforms"],
    ["a category in another case", { category: "Platform" }, "platforms"],
    ["taxonomy that disagrees with the category", { category: "chat", taxonomy: ["platform.x"] }, "platforms"],
    ["an overlay with no widget to stand beside", { category: "overlay" }, "library"],
    ["a word that only starts like one", { category: "chatbot" }, "library"],
    ["an unknown category", { category: "weather" }, "library"],
    ["a custom upload that says nothing", {}, "library"],
    ["malformed fields", { category: 4, taxonomy: "chat" }, "library"],
    ["no recorded manifest", null, "library"],
  ] as const)("%s", (_name, manifest, home) => {
    expect(settingsHome(manifest)).toBe(home);
  });
});
