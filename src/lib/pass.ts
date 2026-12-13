import { compte } from "../supabase";

/** Grille v2, identique à public._pass_plan et à supabase/functions/_shared/plans.ts. */
export const PLANS = [
  { id: "soiree", label: "Pass soirée", price: 300, detail: "24 heures, paliers 3 à 5" },
  { id: "mois", label: "Pass mois", price: 1500, detail: "30 jours, toutes les soirées" },
  { id: "annee", label: "Pass année", price: 7500, detail: "365 jours, le meilleur prix" }
] as const;
export type PlanId = (typeof PLANS)[number]["id"];
export interface ActivePass { plan: PlanId; expires_at: string }

function account() {
  if (!compte) throw new Error("Le serveur n'est pas encore configuré.");
  return compte;
}

export async function currentEmail(): Promise<string | null> {
  const { data } = await account().auth.getSession();
  return data.session?.user.email ?? null;
}

export async function sendCode(email: string): Promise<void> {
  const { error } = await account().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw new Error("Envoi du code impossible. Vérifie l'adresse et réessaie.");
}

export async function verifyCode(email: string, code: string): Promise<void> {
  const { error } = await account().auth.verifyOtp({ email, token: code.trim(), type: "email" });
  if (error) throw new Error("Code incorrect ou expiré.");
}

export async function signOut(): Promise<void> {
  await account().auth.signOut();
}

export async function activePass(): Promise<ActivePass | null> {
  const { data, error } = await account().from("qspicy_passes")
    .select("plan,expires_at").eq("status", "active").gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return null;
  return (data as ActivePass | null) ?? null;
}

/** Ouvre le paiement Mobile Money (FedaPay). Renvoie l'adresse de la page de paiement. */
export async function startCheckout(plan: PlanId): Promise<string> {
  const { data, error } = await account().functions.invoke("qspicy-checkout", {
    body: { plan, idempotency_key: crypto.randomUUID() }
  });
  if (error || !data?.payment_url) throw new Error(data?.error ?? "Le paiement n'a pas pu démarrer. Aucun montant n'a été prélevé.");
  const url = String(data.payment_url);
  if (!/^https:\/\//.test(url)) throw new Error("Lien de paiement invalide.");
  return url;
}

/** Rattache le pass du payeur à sa place dans le salon : les deux joueurs en profitent. */
export async function linkPassToRoom(roomId: string, token: string): Promise<boolean> {
  const { data, error } = await account().rpc("link_pass_to_room", { p_room_id: roomId, p_player_token: token });
  if (error) throw new Error(error.message);
  return Boolean((data as { paid?: boolean } | null)?.paid);
}

export const formatFcfa = (n: number) => n.toLocaleString("fr-FR").replace(/ | /g, " ") + " FCFA";
