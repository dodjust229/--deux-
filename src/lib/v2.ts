import type { Interaction } from "../types";
import cards from "../cards-v2.json";
import { asPronoun, renderCard, type Pronoun } from "./template";

export type Relation = "couple" | "pas_couple";
export interface V2Card {
  id: string; palier: 1 | 2 | 3 | 4 | 5; categorie: string; kind: Interaction["kind"];
  public: Relation | "les_deux"; format: string; passe_commun: boolean;
  title: string; prompt: string; options?: string[]; level: 1 | 2 | 3 | 4; intensity: 1 | 2 | 3 | 4 | 5;
}
export interface V2Profile {
  edition: "v1" | "v2";
  /** Salon débloqué par le pass d'au moins un joueur (paliers 3 à 5). */
  paid?: boolean;
  players: { id: string; pronoun: Pronoun | null; ready: boolean }[];
  relation: Relation | null;
  mine: { pronoun: Pronoun | null; relation: Relation | null; max_palier: number | null; passe_commun: boolean };
  current_palier: number | null;
}

export const v2Cards = cards as V2Card[];
const byId = new Map(v2Cards.map((card) => [card.id, card]));

export const PALIERS: Record<number, { name: string; hint: string }> = {
  1: { name: "Complicité", hint: "Regards, souvenirs, premiers aveux." },
  2: { name: "Séduction", hint: "Attirance, baisers, tension." },
  3: { name: "Fantasmes", hint: "Envies et scénarios, 18+." },
  4: { name: "Défis", hint: "Vocaux, ordres, aveux à relever." },
  5: { name: "Extrême", hint: "Sans filtre. Seulement si vous le voulez tous les deux." }
};

export const isV2Card = (id: string | null | undefined): boolean => Boolean(id && byId.has(id));

export function v2Interaction(id: string | null | undefined): Interaction | null {
  const card = id ? byId.get(id) : undefined;
  if (!card) return null;
  return {
    id: card.id, category: "seduction", kind: card.kind, title: card.title, prompt: card.prompt,
    options: card.options, level: card.level, intensity: card.intensity,
    audience: "partner", visibility: "partagee"
  };
}

export function palierOf(id: string | null | undefined): number | null {
  return (id && byId.get(id)?.palier) || null;
}

/** Remplace prénoms et pronoms dans le titre et la consigne, du point de vue de la personne qui lit. */
export function personalize(
  interaction: Interaction,
  me: { name: string; pronoun?: string | null },
  partner: { name: string; pronoun?: string | null } | null
): Interaction {
  const ctx = {
    reader: { name: me.name, pronoun: asPronoun(me.pronoun) },
    partner: { name: partner?.name ?? "l'autre", pronoun: asPronoun(partner?.pronoun) }
  };
  return { ...interaction, title: renderCard(interaction.title, ctx), prompt: renderCard(interaction.prompt, ctx) };
}
