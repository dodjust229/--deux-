import { test } from "node:test";
import assert from "node:assert/strict";
import { reuseSignedUrls, type UrlCache } from "./photo-urls.ts";

test("garde le même lien signé tant qu'il est récent", () => {
  const cache: UrlCache = new Map();
  const first = reuseSignedUrls([{ id: "a", signed_url: "u1" }], cache, 0);
  assert.equal(first[0].signed_url, "u1");
  const second = reuseSignedUrls([{ id: "a", signed_url: "u2" }], cache, 6_000);
  assert.equal(second[0].signed_url, "u1");
});

test("renouvelle le lien avant son expiration serveur", () => {
  const cache: UrlCache = new Map();
  reuseSignedUrls([{ id: "a", signed_url: "u1" }], cache, 0);
  const later = reuseSignedUrls([{ id: "a", signed_url: "u9" }], cache, 250_000);
  assert.equal(later[0].signed_url, "u9");
});

test("oublie les photos effacées", () => {
  const cache: UrlCache = new Map();
  reuseSignedUrls([{ id: "a", signed_url: "u1" }, { id: "b", signed_url: "v1" }], cache, 0);
  reuseSignedUrls([{ id: "b", signed_url: "v2" }], cache, 1_000);
  assert.deepEqual([...cache.keys()], ["b"]);
});
