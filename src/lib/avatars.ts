import type { Persona } from "../components/Character";

export type HairStyle = "rase" | "court" | "afro" | "tresses" | "locks" | "chignon" | "long" | "boucles";
export type Accessory = "aucun" | "lunettes" | "boucles" | "chaine" | "casquette";
export type Outfit = "veste" | "col" | "capuche";

export interface AvatarDef {
  id: string;
  name: string;
  /** Silhouette d'origine, gardée pour les anciens écrans et la base v1. */
  base: Persona;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  outfit: Outfit;
  cloth: string;
  accessory: Accessory;
  /** Couleur du liseré lumineux, façon affiche de nuit. */
  rim: string;
}

export const AVATARS: AvatarDef[] = [
  { id: "a01", name: "Néon",    base: "masculin", skin: "#7a4a2c", hair: "rase",    hairColor: "#141014", outfit: "veste",   cloth: "#1d1f3a", accessory: "chaine",    rim: "#ff3ea5" },
  { id: "a02", name: "Velours", base: "feminin",  skin: "#8a5432", hair: "tresses", hairColor: "#1a1012", outfit: "col",     cloth: "#6d1238", accessory: "boucles",   rim: "#ffb347" },
  { id: "a03", name: "Braise",  base: "masculin", skin: "#5b3520", hair: "locks",   hairColor: "#1b130e", outfit: "capuche", cloth: "#3b0f12", accessory: "aucun",     rim: "#ff5a36" },
  { id: "a04", name: "Saphir",  base: "feminin",  skin: "#a8693f", hair: "afro",    hairColor: "#1c1210", outfit: "veste",   cloth: "#14305c", accessory: "boucles",   rim: "#38d9ff" },
  { id: "a05", name: "Onyx",    base: "masculin", skin: "#3e2416", hair: "court",   hairColor: "#0f0b0a", outfit: "col",     cloth: "#101012", accessory: "lunettes",  rim: "#b57bff" },
  { id: "a06", name: "Ambre",   base: "feminin",  skin: "#c58b5c", hair: "long",    hairColor: "#3a1f12", outfit: "col",     cloth: "#8a4b12", accessory: "chaine",    rim: "#ffd166" },
  { id: "a07", name: "Rubis",   base: "feminin",  skin: "#6b3e24", hair: "chignon", hairColor: "#160e0c", outfit: "veste",   cloth: "#8c0f2b", accessory: "boucles",   rim: "#ff2e63" },
  { id: "a08", name: "Jade",    base: "masculin", skin: "#9a6a44", hair: "boucles", hairColor: "#1e1410", outfit: "capuche", cloth: "#0f4a3c", accessory: "casquette", rim: "#3dffb0" },
  { id: "a09", name: "Cuivre",  base: "masculin", skin: "#b07a4f", hair: "court",   hairColor: "#4a2a17", outfit: "veste",   cloth: "#5a2e14", accessory: "aucun",     rim: "#ff8c42" },
  { id: "a10", name: "Opale",   base: "feminin",  skin: "#e2b48c", hair: "long",    hairColor: "#141014", outfit: "capuche", cloth: "#2a2440", accessory: "lunettes",  rim: "#9ad0ff" },
  { id: "a11", name: "Minuit",  base: "feminin",  skin: "#4a2a19", hair: "rase",    hairColor: "#0e0a09", outfit: "col",     cloth: "#0c1430", accessory: "boucles",   rim: "#5b7cff" },
  { id: "a12", name: "Soleil",  base: "masculin", skin: "#d39a6a", hair: "afro",    hairColor: "#24160f", outfit: "col",     cloth: "#c2410c", accessory: "chaine",    rim: "#ffe066" },
];

const byId = new Map(AVATARS.map((a) => [a.id, a]));
export const avatarById = (id?: string | null) => (id ? byId.get(id) : undefined);
export const isAvatarId = (id: unknown): id is string => typeof id === "string" && byId.has(id);
/** Avatar par défaut cohérent avec l'ancienne silhouette. */
export const defaultAvatarFor = (persona: Persona) => (persona === "feminin" ? "a02" : "a01");

const KEY = "qspicy.avatar";
export const readSavedAvatar = () => { try { const v = localStorage.getItem(KEY); return isAvatarId(v) ? v : null; } catch { return null; } };
export const saveAvatar = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* stockage privé indisponible */ } };
