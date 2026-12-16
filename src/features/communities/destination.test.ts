import { expect, it, vi } from "vitest";
import {
  communityDestination,
  relayOrigin,
  parseCommunityAliases,
} from "./destination";

it.each([
  [" wss://EXAMPLE.com:443/ ", "https://example.com"],
  ["https://example.com.", "https://example.com"],
  ["wss://example.com:8443", "https://example.com:8443"],
  ["https://[2001:db8::1]:8443/", "https://[2001:db8::1]:8443"],
  ["WSS://bücher.example/", "https://xn--bcher-kva.example"],
  ["ws://127.0.0.1:3102", "http://127.0.0.1:3102"],
  ["http://LOCALHOST:3100/", "http://localhost:3100"],
  ["ws://[::1]:3000", "http://[::1]:3000"],
])("canonicalizes %s", (input, expected) => {
  expect(relayOrigin(input)).toBe(expected);
  expect(relayOrigin(expected)).toBe(expected);
});

it.each([
  "",
  "relay.example",
  "primary",
  "ws://relay.example",
  "http://relay.example",
  "ws://192.168.1.10:3100",
  "http://10.0.0.1",
  "ws://127.0.0.1.evil.example",
  "http://localhost.evil.example:3100",
  "http://user@127.0.0.1:3100",
  "ws://127.0.0.1:3100/path",
  "javascript:alert(1)",
  "file:///tmp/relay",
  "https://user:password@relay.example",
  "https://@relay.example",
  "https://relay.example/path",
  "https://relay.example/?",
  "https://relay.example/#",
  "https://relay.example?x=1",
  "https://relay.example/#x",
  "https://relay.example/../",
  "https://relay.example/%2e/",
  "https://relay.example//",
  "https://relay.example\\@evil.example",
  "https://relay.example\n.evil.example",
  "https:///relay.example",
  "https://relay.example:99999",
  "https://",
  `https://${"a".repeat(2048)}`,
])("rejects unsupported or ambiguous input (%#)", (input) => {
  expect(() => relayOrigin(input)).toThrow(/relay URL/);
});

it("preserves old IDs and deduplicates their typed secure URLs", () => {
  expect(communityDestination("primary")).toEqual(
    communityDestination(" WSS://PRIMARY.EXAMPLE:443/ "),
  );
  expect(communityDestination("secondary")).toEqual(
    communityDestination("https://secondary.example"),
  );
  expect(communityDestination("wss://third.example").id).toBe(
    "https://third.example",
  );
  expect(() => communityDestination("__proto__")).toThrow();
  expect(() => communityDestination("constructor")).toThrow();
});

it("has no implicit aliases and keeps explicitly configured aliases stable", () => {
  const empty = parseCommunityAliases();
  expect(empty).toEqual({});
  expect(communityDestination("wss://new.example", empty).id).toBe(
    "https://new.example",
  );
  expect(() => communityDestination("primary", empty)).toThrow();
  const aliases = parseCommunityAliases(
    '{"old-name":" WSS://RELAY.example:443/ "}',
  );
  expect(aliases).toEqual({ "old-name": "https://relay.example" });
  expect(communityDestination("old-name", aliases)).toEqual(
    communityDestination("https://relay.example", aliases),
  );
});

it.each([
  "not-json",
  "null",
  "[]",
  '{"primary":42}',
  '{"__proto__":"https://relay.example"}',
  '{"constructor":"https://relay.example"}',
  '{"bad/id":"https://relay.example"}',
  '{"primary":"https://user:password@relay.example"}',
  '{"primary":"https://relay.example/path"}',
  '{"one":"https://relay.example","two":"wss://RELAY.example:443/"}',
])(
  "rejects invalid deployment aliases without echoing their values (%#)",
  (raw) => {
    expect(() => parseCommunityAliases(raw)).toThrow(
      "BUZZ_COMMUNITY_ALIASES must be a JSON object of unique alias-to-secure-relay-origin mappings.",
    );
  },
);

it("accepts a plain proxied relay for any host only when it is the build's proxied relay", async () => {
  expect(relayOrigin("ws://100.114.208.77:3100", { proxied: true })).toBe(
    "http://100.114.208.77:3100",
  );
  vi.stubEnv("VITE_BUZZ_PROXIED_RELAY", "http://100.114.208.77:3100");
  vi.resetModules();
  try {
    const fresh = await import("./destination");
    expect(fresh.relayOrigin("http://100.114.208.77:3100/")).toBe(
      "http://100.114.208.77:3100",
    );
    expect(() => fresh.relayOrigin("ws://100.114.208.78:3100")).toThrow(
      /relay URL/,
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
