// Grille QSPICY v2 (FCFA). Doit rester identique à public._pass_plan (supabase/29_v2_paiement.sql).
export const PLANS = {
  soiree: { amount: 300, days: 1, label: "Pass soirée QSPICY (24 h)" },
  mois: { amount: 1500, days: 30, label: "Pass mois QSPICY (30 jours)" },
  annee: { amount: 7500, days: 365, label: "Pass année QSPICY (365 jours)" },
} as const;
export type Plan = keyof typeof PLANS;
export const isPlan = (value: unknown): value is Plan => typeof value === "string" && value in PLANS;
