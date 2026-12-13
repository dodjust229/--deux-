/**
 * Moteur de cartes personnalisées QSPICY v2.
 *
 * Variables reconnues dans le texte d'une carte :
 *  {joueur}        prénom de la personne qui lit la carte
 *  {partenaire}    prénom de l'autre personne
 *  {il_elle}       pronom sujet de l'autre : il / elle / iel
 *  {le_la}         pronom complément de l'autre : le / la / lae
 *  {lui}           pronom tonique de l'autre : lui / elle / iel
 *  {a|b|c}         accord avec la personne qui lit (il | elle | iel), ex. {prêt|prête|prêt·e}
 *  {@a|b|c}        accord avec l'autre personne
 *  {autre_couple}  nom de l'autre duo (batailles à quatre)
 *  {joueur_choisi} prénom tiré au sort (batailles à quatre)
 * Une variable inconnue reste visible telle quelle, pour être repérée à la relecture.
 */
export type Pronoun = "il" | "elle" | "iel";

export interface TemplatePerson { name: string; pronoun: Pronoun }
export interface TemplateContext {
  reader: TemplatePerson;
  partner: TemplatePerson;
  otherCouple?: string;
  chosen?: string;
}

const SUBJECT: Record<Pronoun, string> = { il: "il", elle: "elle", iel: "iel" };
const OBJECT: Record<Pronoun, string> = { il: "le", elle: "la", iel: "lae" };
const TONIC: Record<Pronoun, string> = { il: "lui", elle: "elle", iel: "iel" };
const INDEX: Record<Pronoun, number> = { il: 0, elle: 1, iel: 2 };

export function asPronoun(value: unknown, fallback: Pronoun = "iel"): Pronoun {
  return value === "il" || value === "elle" || value === "iel" ? value : fallback;
}

function agree(forms: string, pronoun: Pronoun): string {
  const parts = forms.split("|");
  if (parts.length < 2) return forms;
  return parts[Math.min(INDEX[pronoun], parts.length - 1)] ?? parts[0];
}

/** Remplace les variables d'une carte. Les majuscules suivent la variable : {Il_elle} → « Elle ». */
export function renderCard(text: string, ctx: TemplateContext): string {
  return text.replace(/\{(@?)([^{}]+)\}/g, (whole, at: string, body: string) => {
    if (body.includes("|")) return agree(body, at ? ctx.partner.pronoun : ctx.reader.pronoun);
    if (at) return whole;
    const key = body.toLowerCase();
    let value: string | undefined;
    switch (key) {
      case "joueur": value = ctx.reader.name; break;
      case "partenaire": value = ctx.partner.name; break;
      case "il_elle": value = SUBJECT[ctx.partner.pronoun]; break;
      case "le_la": value = OBJECT[ctx.partner.pronoun]; break;
      case "lui": value = TONIC[ctx.partner.pronoun]; break;
      case "autre_couple": value = ctx.otherCouple; break;
      case "joueur_choisi": value = ctx.chosen; break;
    }
    if (value === undefined) return whole;
    return body[0] !== body[0].toLowerCase() ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  });
}

/** Variables encore présentes après rendu (sert aux tests du catalogue). */
export function leftoverVariables(text: string): string[] {
  return text.match(/\{[^{}]*\}/g) ?? [];
}
