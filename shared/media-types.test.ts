import { describe, expect, test } from "bun:test";
import { isMediaContentType, MEDIA_ACCEPT } from "./media-types";

describe("isMediaContentType", () => {
  test.each([
    ["image/png", true],
    ["IMAGE/JPEG", true],
    ["audio/mpeg", true],
    ["video/mp4", true],
    [" video/webm ", true],
    ["text/plain", false],
    ["application/x-msdownload", false],
    ["application/octet-stream", false],
    ["application/zip", false],
    ["", false],
    ["notimage/png", false],
  ])("%j is %s", (contentType, expected) => {
    expect(isMediaContentType(contentType)).toBe(expected);
  });

  test("the picker accepts the same families", () => {
    expect(MEDIA_ACCEPT).toBe("image/*,audio/*,video/*");
  });
});
