import { describe, expect, it } from "vitest";
import { escapeHtml, toInlineJson } from "@/lib/utils/escape";
import {
  clampedNumber,
  parseCoordinate,
  readJsonBody,
  safeNextPath,
} from "@/lib/utils/params";
import { buildRouteShareUrl, parseRouteParams } from "@/lib/utils/route-share";

describe("parseRouteParams", () => {
  it("returns null when the URL has no route, so the full map loads", () => {
    expect(parseRouteParams(new URLSearchParams())).toBeNull();
    expect(parseRouteParams(new URLSearchParams("state=TX"))).toBeNull();
    expect(parseRouteParams(new URLSearchParams("olat=30&olng=-97"))).toBeNull();
  });

  it("reads back a shared route", () => {
    const route = { origin: { lat: 30, lng: -97 }, dest: { lat: 32, lng: -96 } };
    const url = new URL(buildRouteShareUrl(route, "https://example.test"));
    expect(url.origin).toBe("https://example.test");
    expect(parseRouteParams(url.searchParams)).toEqual(route);
  });
});

describe("parseCoordinate", () => {
  it.each([null, undefined, "", " ", "abc", "91", NaN, true])("rejects %s", (v) => {
    expect(parseCoordinate(v, "lat")).toBeNull();
  });
  it("accepts numbers and numeric strings, including zero", () => {
    expect(parseCoordinate("0", "lat")).toBe(0);
    expect(parseCoordinate(-120.5, "lng")).toBe(-120.5);
  });
});

describe("clampedNumber", () => {
  it("falls back on junk and clamps the rest", () => {
    expect(clampedNumber("abc", 25, 1, 100)).toBe(25);
    expect(clampedNumber(null, 25, 1, 100)).toBe(25);
    expect(clampedNumber("500", 25, 1, 100)).toBe(100);
  });
});

describe("safeNextPath", () => {
  it.each([
    null,
    "@evil.test",
    ".evil.test",
    "//evil.test",
    "/\\evil.test",
    "https://evil.test",
    "/\t/evil.test",
  ])("sends %s to the home page", (next) => {
    expect(safeNextPath(next)).toBe("/");
  });
  it("keeps paths on this site", () => {
    expect(safeNextPath("/station/pg-1?a=b#verify")).toBe("/station/pg-1?a=b#verify");
  });
});

describe("readJsonBody", () => {
  const request = (body: string) =>
    new Request("https://example.test", { method: "POST", body });
  it("returns null for malformed or non-object JSON", async () => {
    expect(await readJsonBody(request("{"))).toBeNull();
    expect(await readJsonBody(request("[1]"))).toBeNull();
    expect(await readJsonBody(request('{"a":1}'))).toEqual({ a: 1 });
  });
});

describe("escaping user-submitted names", () => {
  it("cannot close a script tag or add markup to an email", () => {
    const name = '</script><img src=x onerror="alert(1)">';
    expect(toInlineJson({ name })).not.toContain("<");
    expect(JSON.parse(toInlineJson({ name }))).toEqual({ name });
    expect(escapeHtml(name)).not.toMatch(/[<>"]/);
  });
});
