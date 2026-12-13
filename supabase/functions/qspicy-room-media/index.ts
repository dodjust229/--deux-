import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "qspicy-private-media";
const MAX_BYTES = 5 * 1024 * 1024;
const corsBase = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-player-token",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Vary": "Origin",
};

function cors(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = new Set(["https://a-deux-jeu.onrender.com", "http://localhost:5173", "http://127.0.0.1:5173"]);
  return { ...corsBase, "Access-Control-Allow-Origin": allowed.has(origin) ? origin : "https://a-deux-jeu.onrender.com" };
}
function json(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function validUuid(value: string | null): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}
function detectImage(bytes: Uint8Array): "image/jpeg" | null {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    ? "image/jpeg"
    : null;
}
function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;
    if (sof.has(marker)) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += length;
  }
  return null;
}
async function readBodyLimited(req: Request): Promise<Uint8Array> {
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("PHOTO_TOO_LARGE");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Opération impossible.";
  return message.length > 220 ? "Opération impossible. Vérifie les autorisations et réessaie." : message;
}

const LINK_SECONDS = 30;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Vue unique : supprime les photos déjà ouvertes dont le temps de vue est écoulé.
async function purgeViewedOnce(admin: any) {
  const { data } = await admin.from("room_media").select("id,object_path,viewed_at,view_seconds")
    .eq("view_mode", "unique").not("viewed_at", "is", null);
  const done = (data ?? []).filter((row: { viewed_at: string; view_seconds: number }) =>
    Date.parse(row.viewed_at) + (row.view_seconds ?? 10) * 1000 + 2000 < Date.now());
  if (!done.length) return;
  const { error } = await admin.storage.from(BUCKET).remove(done.map((row: { object_path: string }) => row.object_path));
  if (!error) await admin.from("room_media").delete().in("id", done.map((row: { id: string }) => row.id));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(req, 503, { error: "Stockage photo non configuré côté serveur." });

  const params = new URL(req.url).searchParams;
  const roomId = params.get("room_id");
  const action = params.get("action") ?? (req.method === "GET" ? "list" : "");
  const token = req.headers.get("x-player-token") ?? "";
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    if (req.method === "POST" && action === "cleanup_expired") {
      const expired = await admin.from("room_media").select("id,object_path").lte("expires_at", new Date().toISOString());
      if (expired.data?.length) {
        for (let i = 0; i < expired.data.length; i += 100) {
          const batch = expired.data.slice(i, i + 100);
          const { error: removeError } = await admin.storage.from(BUCKET).remove(batch.map((row: { object_path: string }) => row.object_path));
          if (!removeError) await admin.from("room_media").delete().in("id", batch.map((row: { id: string }) => row.id));
        }
      }
      return json(req, 200, { cleaned: expired.data?.length ?? 0 });
    }

    if (!validUuid(roomId) || token.length !== 64) return json(req, 400, { error: "Session ou salle invalide." });
    if (req.method === "POST" && action === "upload") {
      const scope = new URL(req.url).searchParams.get("scope") ?? "";
      const declaredType = req.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
      let raw: Uint8Array;
      try {
        raw = await readBodyLimited(req);
      } catch {
        return json(req, 413, { error: "La photo doit peser 5 Mo maximum." });
      }
      if (raw.byteLength < 1) return json(req, 400, { error: "Photo vide." });
      const actualType = detectImage(raw);
      if (!actualType || actualType !== declaredType) return json(req, 415, { error: "La photo doit être réencodée en JPEG avant son envoi." });
      const dimensions = jpegDimensions(raw);
      if (!dimensions || dimensions.width > 4000 || dimensions.height > 4000 || dimensions.width * dimensions.height > 16000000) {
        return json(req, 415, { error: "Dimensions de photo invalides ou trop importantes." });
      }

      const { error: authError } = await admin.rpc("qspicy_media_targets", {
        p_room_id: roomId, p_player_token: token, p_scope: scope,
      });
      if (authError) return json(req, 403, { error: errorMessage(authError) });

      const extension = "jpg";
      const path = `${roomId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await admin.storage.from(BUCKET).upload(path, raw.buffer as ArrayBuffer, {
        contentType: actualType, cacheControl: "60", upsert: false,
      });
      if (uploadError) return json(req, 502, { error: "La photo n'a pas pu être enregistrée. Réessaie." });

      const { data: registered, error: registerError } = await admin.rpc("qspicy_media_register", {
        p_room_id: roomId, p_player_token: token, p_scope: scope,
        p_object_path: path, p_mime_type: actualType, p_byte_size: raw.byteLength,
      });
      if (registerError || !registered) {
        await admin.storage.from(BUCKET).remove([path]);
        return json(req, 403, { error: errorMessage(registerError) });
      }
      const viewParam = new URL(req.url).searchParams.get("view");
      const seconds = Number(new URL(req.url).searchParams.get("seconds"));
      const registeredId = (registered as { id?: string })?.id;
      if (viewParam === "unique" && scope !== "group" && registeredId) {
        await admin.from("room_media").update({ view_mode: "unique", view_seconds: seconds === 30 ? 30 : 10 }).eq("id", registeredId);
      }
      return json(req, 201, { photo: registered });
    }

    if (req.method === "GET" && action === "list") {
      const { data, error } = await admin.rpc("qspicy_media_list", { p_room_id: roomId, p_player_token: token });
      if (error || !data) return json(req, 403, { error: errorMessage(error) });

      await purgeViewedOnce(admin);
      const rows = Array.isArray(data.items) ? data.items : [];
      const ids = rows.map((row: { id: string }) => row.id);
      const { data: states } = ids.length
        ? await admin.from("room_media").select("id,view_mode,view_seconds,viewed_at").in("id", ids)
        : { data: [] };
      const stateById = new Map((states ?? []).map((row: { id: string }) => [row.id, row]));
      const items = [];
      for (const row of rows) {
        const state = stateById.get(row.id) as { view_mode?: string; view_seconds?: number; viewed_at?: string | null } | undefined;
        if (!state) continue; // supprimée entre-temps
        const { object_path: _hidden, ...publicRow } = row;
        const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(row.object_path, LINK_SECONDS);
        if (!signError && signed?.signedUrl) items.push({
          ...publicRow, signed_url: signed.signedUrl,
          view_mode: state.view_mode ?? "normal", view_seconds: state.view_seconds ?? null, viewed_at: state.viewed_at ?? null,
        });
      }
      const expiredQuery = await admin.from("room_media").select("id,object_path").lte("expires_at", new Date().toISOString());
      if (expiredQuery.data?.length) {
        for (let i = 0; i < expiredQuery.data.length; i += 100) {
          const batch = expiredQuery.data.slice(i, i + 100);
          const { error: expiredRemoveError } = await admin.storage.from(BUCKET).remove(batch.map((row: { object_path: string }) => row.object_path));
          if (!expiredRemoveError) await admin.from("room_media").delete().in("id", batch.map((row: { id: string }) => row.id));
        }
      }
      if (data.room_status === "finished") {
        const all = await admin.from("room_media").select("id,object_path").eq("room_id", roomId);
        if (all.data?.length) {
          const { error: finishRemoveError } = await admin.storage.from(BUCKET).remove(all.data.map((row: { object_path: string }) => row.object_path));
          if (!finishRemoveError) await admin.from("room_media").delete().eq("room_id", roomId);
        }
        return json(req, 200, { my_receive_media: data.my_receive_media, players: data.players, items: [] });
      }
      return json(req, 200, { my_receive_media: data.my_receive_media, players: data.players, items });
    }

    if (req.method === "DELETE" && action === "cleanup_room") {
      const { error: accessError } = await admin.rpc("qspicy_media_list", { p_room_id: roomId, p_player_token: token });
      if (accessError) return json(req, 403, { error: errorMessage(accessError) });
      const all = await admin.from("room_media").select("id,object_path").eq("room_id", roomId);
      if (all.data?.length) {
        const { error: removeError } = await admin.storage.from(BUCKET).remove(all.data.map((row: { object_path: string }) => row.object_path));
        if (removeError) return json(req, 502, { error: "Les photos sont répertoriées, mais le nettoyage du stockage a échoué." });
        await admin.from("room_media").delete().eq("room_id", roomId);
      }
      return json(req, 200, { cleaned: true });
    }

    if (req.method === "POST" && action === "viewed") {
      const mediaId = new URL(req.url).searchParams.get("media_id");
      if (!validUuid(mediaId)) return json(req, 400, { error: "Photo invalide." });
      const { error: accessError } = await admin.rpc("qspicy_media_list", { p_room_id: roomId, p_player_token: token });
      if (accessError) return json(req, 403, { error: errorMessage(accessError) });
      const { data: me } = await admin.from("players").select("id").eq("room_id", roomId)
        .eq("token_hash", await sha256Hex(token)).eq("status", "active").maybeSingle();
      if (!me) return json(req, 403, { error: "Session introuvable." });
      const { data: updated } = await admin.from("room_media").update({ viewed_at: new Date().toISOString() })
        .eq("id", mediaId).eq("room_id", roomId).eq("view_mode", "unique").is("viewed_at", null)
        .contains("recipient_player_ids", [me.id]).select("id,view_seconds").maybeSingle();
      return json(req, 200, { started: Boolean(updated), seconds: updated?.view_seconds ?? null });
    }

    if (req.method === "DELETE" && action === "delete") {
      const mediaId = new URL(req.url).searchParams.get("media_id");
      if (!validUuid(mediaId)) return json(req, 400, { error: "Photo invalide." });
      const { data: path, error: authError } = await admin.rpc("qspicy_media_delete_path", {
        p_room_id: roomId, p_player_token: token, p_media_id: mediaId,
      });
      if (authError || !path) return json(req, 403, { error: errorMessage(authError) });
      const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
      if (removeError) return json(req, 502, { error: "La photo est conservée ; son fichier n'a pas encore pu être supprimé." });
      const { error: deleteError } = await admin.rpc("qspicy_media_delete", {
        p_room_id: roomId, p_player_token: token, p_media_id: mediaId,
      });
      if (deleteError) return json(req, 502, { error: "Le fichier a été supprimé, mais sa référence doit encore être nettoyée." });
      return json(req, 200, { deleted: true });
    }

    return json(req, 405, { error: "Action ou méthode non autorisée." });
  } catch (error) {
    return json(req, 500, { error: errorMessage(error) });
  }
});
