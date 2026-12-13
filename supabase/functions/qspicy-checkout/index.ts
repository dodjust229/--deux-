import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { PLANS, isPlan } from "../_shared/plans.ts";

const allowedOrigins = new Set([
  "https://a-deux-jeu.onrender.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
function headers(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://a-deux-jeu.onrender.com",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
}
function json(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: headers(req) });
}
function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Méthode non autorisée." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const fedapayKey = Deno.env.get("FEDAPAY_SECRET_KEY");
  const environment = Deno.env.get("FEDAPAY_ENVIRONMENT") ?? "sandbox";
  if (!supabaseUrl || !serviceKey || !fedapayKey) {
    return json(req, 503, { error: "Le paiement QSPICY n'est pas encore configuré côté serveur." });
  }
  if (environment !== "sandbox" && environment !== "live") {
    return json(req, 500, { error: "Environnement FedaPay invalide." });
  }

  const authorization = req.headers.get("Authorization") ?? "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  if (!accessToken || accessToken === authorization) return json(req, 401, { error: "Connexion requise pour acheter un pass." });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  const user = authData.user;
  if (authError || !user || user.is_anonymous || !user.email) {
    return json(req, 401, { error: "Connecte-toi avec ton adresse e-mail pour acheter un pass." });
  }

  let body: { plan?: unknown; idempotency_key?: unknown };
  try { body = await req.json(); } catch { return json(req, 400, { error: "Requête invalide." }); }
  if (!isPlan(body.plan) || !uuid(body.idempotency_key)) {
    return json(req, 400, { error: "Formule ou clé de paiement invalide." });
  }
  const plan = PLANS[body.plan];

  const { data: active } = await admin.from("qspicy_passes")
    .select("id,expires_at").eq("user_id", user.id).eq("status", "active")
    .gt("expires_at", new Date().toISOString()).order("expires_at", { ascending: false })
    .limit(1).maybeSingle();
  if (active) return json(req, 200, { already_active: true, expires_at: active.expires_at });

  const { data: existing } = await admin.from("qspicy_payments")
    .select("id,status,payment_url").eq("user_id", user.id)
    .eq("idempotency_key", body.idempotency_key).maybeSingle();
  if (existing?.payment_url && existing.status === "pending") {
    return json(req, 200, { payment_url: existing.payment_url, payment_id: existing.id });
  }
  if (existing) return json(req, 409, { error: "Cette tentative est déjà terminée. Relance un nouveau paiement." });

  const { data: payment, error: insertError } = await admin.from("qspicy_payments")
    .insert({
      user_id: user.id, idempotency_key: body.idempotency_key, plan: body.plan,
      amount: plan.amount, currency: "XOF", status: "pending",
    }).select("id").single();
  if (insertError || !payment) return json(req, 500, { error: "Impossible de préparer le paiement. Réessaie." });

  const apiBase = environment === "live" ? "https://api.fedapay.com/v1" : "https://sandbox-api.fedapay.com/v1";
  const site = Deno.env.get("QSPICY_SITE_URL") ?? "https://a-deux-jeu.onrender.com";
  try {
    const createResponse = await fetch(`${apiBase}/transactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fedapayKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        description: `Pass QSPICY — ${plan.label}`,
        amount: plan.amount,
        currency: { iso: "XOF" },
        callback_url: `${site}/?paiement=retour`,
        customer: { firstname: "Joueur", lastname: "QSPICY", email: user.email },
        include: "currency,customer",
      }),
    });
    const created = await createResponse.json();
    if (!createResponse.ok) throw new Error("Création de transaction FedaPay impossible.");
    const transaction = created?.["v1/transaction"] ?? created?.transaction ?? created?.data ?? created;
    const transactionId = String(transaction?.id ?? "");
    if (!transactionId) throw new Error("Identifiant de transaction FedaPay absent.");

    const tokenResponse = await fetch(`${apiBase}/transactions/${encodeURIComponent(transactionId)}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fedapayKey}`, "Content-Type": "application/json" },
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok) throw new Error("Génération du lien FedaPay impossible.");
    const token = tokenData?.["v1/transaction-token"] ?? tokenData?.token ?? tokenData?.data ?? tokenData;
    const paymentUrl = String(token?.url ?? "");
    if (!/^https:\/\//i.test(paymentUrl)) throw new Error("Lien de paiement FedaPay invalide.");

    const { error: updateError } = await admin.from("qspicy_payments")
      .update({ provider_transaction_id: transactionId, payment_url: paymentUrl, updated_at: new Date().toISOString() })
      .eq("id", payment.id);
    if (updateError) throw new Error("Enregistrement du paiement impossible.");
    return json(req, 200, { payment_url: paymentUrl, payment_id: payment.id });
  } catch (_error) {
    await admin.from("qspicy_payments")
      .update({ status: "declined", updated_at: new Date().toISOString() }).eq("id", payment.id);
    return json(req, 502, { error: "Le paiement n'a pas pu être préparé. Aucun pass n'a été activé." });
  }
});
