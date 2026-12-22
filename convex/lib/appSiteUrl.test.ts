import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { appSiteUrl } from "./appSiteUrl";

describe("appSiteUrl", () => {
  const saved = { SITE_URL: process.env.SITE_URL, ADDITIONAL_SITE_URLS: process.env.ADDITIONAL_SITE_URLS };

  beforeEach(() => {
    process.env.SITE_URL = "https://staging.example";
    process.env.ADDITIONAL_SITE_URLS = "https://local.example/, http://localhost:5173";
  });

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  test("returns to a listed origin", () => {
    expect(appSiteUrl("https://local.example")).toBe("https://local.example");
    expect(appSiteUrl("http://localhost:5173")).toBe("http://localhost:5173");
  });

  test("anything else returns to SITE_URL", () => {
    for (const origin of [null, undefined, "", "https://evil.example", "https://local.example.evil.example"]) {
      expect(appSiteUrl(origin)).toBe("https://staging.example");
    }
  });
});
