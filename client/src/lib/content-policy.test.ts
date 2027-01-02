import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { logPolicyViolations } from "./content-policy";
import type { LogFields } from "./logger";

const ROOT = join(import.meta.dir, "../../..");

function violation(fields: Partial<SecurityPolicyViolationEvent>): Event {
  return Object.assign(new Event("securitypolicyviolation"), { sourceFile: "", disposition: "report" }, fields);
}

describe("the web app's content policy", () => {
  test("allows exactly the inline scripts index.html has", () => {
    const html = readFileSync(join(ROOT, "client/index.html"), "utf8");
    const policy = readFileSync(join(ROOT, "deploy/Caddyfile"), "utf8");
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
      ([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`
    );
    expect(inline.length).toBeGreaterThan(0);
    expect(policy.match(/'sha256-[^']+'/g)).toEqual(inline);
  });
});

describe("logPolicyViolations", () => {
  test("logs each blocked source once, without query strings", () => {
    const target = new EventTarget();
    const logged: Array<LogFields | undefined> = [];
    logPolicyViolations(target, { warn: (_message, fields) => logged.push(fields) });
    const evil = {
      effectiveDirective: "script-src-elem",
      blockedURI: "https://evil.example/a.js?token=1",
      sourceFile: "https://app.example/account/checkout?secret=2#x",
    };
    target.dispatchEvent(violation(evil));
    target.dispatchEvent(violation({ ...evil, blockedURI: "https://evil.example/a.js?token=9" }));
    target.dispatchEvent(violation({ effectiveDirective: "script-src", blockedURI: "eval" }));
    expect(logged).toEqual([
      {
        directive: "script-src-elem",
        blocked: "https://evil.example/a.js",
        source: "https://app.example/account/checkout",
        disposition: "report",
      },
      { directive: "script-src", blocked: "eval", source: "", disposition: "report" },
    ]);
  });
});
