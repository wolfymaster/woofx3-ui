import { expect, test } from "bun:test";
import { customTimeoutSeconds } from "./custom-timeout";

test("a typed time within Twitch's limits becomes a timeout", () => {
  expect(customTimeoutSeconds("90")).toBe(90);
  expect(customTimeoutSeconds("10m")).toBe(600);
  expect(customTimeoutSeconds("1:30")).toBe(5400);
  expect(customTimeoutSeconds("14d")).toBe(1_209_600);
  for (const input of ["", "0", "-5m", "ten", "15d"]) {
    expect(customTimeoutSeconds(input)).toBeNull();
  }
});
