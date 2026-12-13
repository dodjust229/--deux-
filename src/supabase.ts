import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && key && !url.includes("VOTRE-PROJET") && !key.includes("VOTRE_CLE"));
export const supabase = isConfigured ? createClient(url!, key!, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 5 } }
}) : null;

/** Compte du payeur (pass QSPICY) : client séparé, pour que le jeu reste anonyme pour tout le monde. */
export const compte = isConfigured ? createClient(url!, key!, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "qspicy-compte", detectSessionInUrl: false }
}) : null;
