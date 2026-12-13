// Les liens signés des photos changent à chaque appel « list » : sans cache,
// chaque rafraîchissement retéléchargeait toutes les photos (données mobiles).
// On garde le premier lien reçu pour une photo tant qu'il est encore valable.

export type SignedItem = { id: string; signed_url: string };
export type UrlCache = Map<string, { url: string; at: number }>;

/** Liens signés valables 300 s côté serveur : on les réutilise 240 s au plus. */
export const SIGNED_URL_REUSE_MS = 240_000;

export function reuseSignedUrls<T extends SignedItem>(
  items: T[],
  cache: UrlCache,
  now: number,
  maxAgeMs: number = SIGNED_URL_REUSE_MS,
): T[] {
  const seen = new Set<string>();
  const out = items.map((item) => {
    seen.add(item.id);
    const cached = cache.get(item.id);
    if (cached && now - cached.at < maxAgeMs) {
      return cached.url === item.signed_url ? item : { ...item, signed_url: cached.url };
    }
    cache.set(item.id, { url: item.signed_url, at: now });
    return item;
  });
  for (const id of [...cache.keys()]) if (!seen.has(id)) cache.delete(id);
  return out;
}
