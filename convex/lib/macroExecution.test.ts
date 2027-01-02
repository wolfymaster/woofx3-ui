import { describe, expect, test } from "bun:test";
import type { TwitchHelixResult } from "@woofx3/api";
import { MacroRunRefused, postAsBroadcaster } from "./macroExecution";

describe("postAsBroadcaster", () => {
  const post = async (result: unknown) => {
    const sent: unknown[] = [];
    const posting = postAsBroadcaster(
      {
        twitchSendChatMessage: async (params) => {
          sent.push(params);
          return result as TwitchHelixResult;
        },
      },
      "hi chat"
    );
    const error = await posting.then(
      () => null,
      (err: unknown) => err
    );
    return { sent, error };
  };

  test("sends the message once through the engine", async () => {
    const { sent, error } = await post({ ok: true, body: { data: [{ message_id: "m1", is_sent: true }] } });
    expect(error).toBeNull();
    expect(sent).toEqual([{ message: "hi chat" }]);
  });

  test("passes on why Twitch dropped the message", async () => {
    const dropped = { message_id: "", is_sent: false, drop_reason: { code: "x", message: "held by AutoMod" } };
    const { error } = await post({ ok: true, body: { data: [dropped] } });
    expect(error).toBeInstanceOf(MacroRunRefused);
    expect(String(error)).toContain("held by AutoMod");
  });

  test("passes on an engine that did not ask Twitch", async () => {
    const { error } = await post({ ok: false, code: "not_linked", error: "no Twitch account is linked" });
    expect(error).toBeInstanceOf(MacroRunRefused);
    expect(String(error)).toContain("no Twitch account is linked");
  });

  test("does not call a send that may have worked a refusal, and does not repeat it", async () => {
    const { sent, error } = await post("unreadable");
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(MacroRunRefused);
    expect(sent).toHaveLength(1);
  });
});
