// Cartes QSPICY v2 : content/v2/a-deux-*.txt → src/cards-v2.json + supabase/28_cartes_v2.sql
// Usage : node scripts/cards-v2.mjs [--check]
// Ligne : palier|public|catégorie|passé commun|titre|texte|options séparées par ;
//   public : L les deux, C en couple, N pas en couple
//   catégorie : V vérité, C choix secret, D devine, F défi, R rebond
//   passé commun : * si la carte suppose une intimité déjà vécue (les deux doivent l'avoir confirmé en secret)
import fs from "node:fs";
import { renderCard, leftoverVariables } from "../src/lib/template.ts";

const PUBLIC = { L: "les_deux", C: "couple", N: "pas_couple" };
const CAT = { V: ["verite", "free"], C: ["choix", "secret"], D: ["devine", "prediction"], F: ["defi", "challenge"], R: ["rebond", "cross"] };
const PALIERS = { 1: "Complicité", 2: "Séduction", 3: "Fantasmes", 4: "Défis", 5: "Extrême" };

function splitOutsideBraces(line) {
  const out = []; let cur = "", depth = 0;
  for (const ch of line) {
    if (ch === "{") depth++;
    if (ch === "}") depth = Math.max(0, depth - 1);
    if (ch === "|" && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

const files = fs.readdirSync("content/v2").filter(f => /^a-deux-\d\.txt$/.test(f)).sort();
const errors = [], cards = [], titles = new Map();
let n = 0;
for (const file of files) {
  fs.readFileSync("content/v2/" + file, "utf8").split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const where = file + ":" + (i + 1);
    const [p, pub, cat, passe, title, text, opts = ""] = splitOutsideBraces(line);
    n++;
    const id = "q" + String(n).padStart(3, "0");
    const palier = Number(p);
    if (!PALIERS[palier]) errors.push(where + " : palier invalide");
    if (!PUBLIC[pub]) errors.push(where + " : public invalide");
    if (!CAT[cat]) errors.push(where + " : catégorie invalide");
    if (passe && passe !== "*") errors.push(where + " : marque passé commun invalide");
    if (!title || !text) errors.push(where + " : titre ou texte manquant");
    const options = opts ? opts.split(";").map(o => o.trim()).filter(Boolean) : undefined;
    if (cat === "C" && !(options?.length >= 2)) errors.push(where + " : un choix secret exige au moins deux options");
    if (cat !== "C" && options) errors.push(where + " : seules les cartes choix ont des options");
    if (options?.some(o => /[{}]/.test(o))) errors.push(where + " : pas de variable dans les options (les deux joueurs doivent voir le même texte)");
    if (cat === "F" && !text.includes("?")) errors.push(where + " : un défi se formule comme une question, pour pouvoir être refusé");
    for (const pr of ["il", "elle", "iel"]) for (const pr2 of ["il", "elle", "iel"]) {
      const ctx = { reader: { name: "Alex", pronoun: pr }, partner: { name: "Sam", pronoun: pr2 } };
      const left = [...leftoverVariables(renderCard(title, ctx)), ...leftoverVariables(renderCard(text, ctx))];
      if (left.length) { errors.push(where + " : variable inconnue " + left.join(", ")); break; }
    }
    const key = palier + ":" + title.toLowerCase();
    if (titles.has(key)) errors.push(where + " : titre en double au même palier (" + titles.get(key) + ")");
    titles.set(key, where);
    cards.push({
      id, palier, categorie: CAT[cat]?.[0], kind: CAT[cat]?.[1], public: PUBLIC[pub], format: "a_deux",
      passe_commun: passe === "*", title, prompt: text, ...(options ? { options } : {}),
      level: Math.min(4, palier), intensity: palier, relu: false
    });
  });
}
for (const pal of [1, 2, 3, 4, 5]) for (const pub of ["couple", "pas_couple"]) {
  const count = cards.filter(c => c.palier === pal && (c.public === pub || c.public === "les_deux") && !c.passe_commun).length;
  if (count < 30) errors.push(`Palier ${pal}, public ${pub} : seulement ${count} cartes sans passé commun (minimum 30).`);
}
if (errors.length) { console.error("✗ Cartes v2 invalides :\n  - " + errors.join("\n  - ")); process.exit(1); }

const json = JSON.stringify(cards, null, 2) + "\n";
const q = v => String(v).replace(/'/g, "''");
const rows = cards.map(c => `  ('${c.id}','${c.categorie}','${c.kind}',${c.options ? `'${q(JSON.stringify(c.options))}'::jsonb` : "null"},${c.level},${c.intensity},${c.palier},'${c.public}','${c.format}',${c.passe_commun})`).join(",\n");
const sql = "-- GÉNÉRÉ par scripts/cards-v2.mjs depuis content/v2 — ne pas modifier à la main.\n" +
  `-- QSPICY v2 · ${cards.length} cartes À Deux (textes dans l'application, seules les métadonnées sont ici).\n` +
  "-- À appliquer après 27_v2_coeur.sql.\n" +
  "insert into public.catalog(id,category,kind,options,level,intensity,palier,public_cible,format,passe_commun) values\n" + rows +
  "\non conflict (id) do update set category=excluded.category, kind=excluded.kind, options=excluded.options, level=excluded.level,\n" +
  "  intensity=excluded.intensity, palier=excluded.palier, public_cible=excluded.public_cible, format=excluded.format, passe_commun=excluded.passe_commun;\n" +
  "delete from public.catalog c where c.id ~ '^q[0-9]{3}$' and c.id not in (" + cards.map(c => `'${c.id}'`).join(",") + ")\n" +
  "  and not exists (select 1 from public.rooms r where r.status in ('waiting','playing','paused') and c.id = any(coalesce(r.interaction_ids,'{}'::text[])));\n" +
  "update public.catalog set explicit_rank = least(4, intensity) where id ~ '^q[0-9]{3}$';\n";

if (process.argv.includes("--check")) {
  const cur = fs.existsSync("src/cards-v2.json") ? fs.readFileSync("src/cards-v2.json", "utf8") : "";
  const curSql = fs.existsSync("supabase/28_cartes_v2.sql") ? fs.readFileSync("supabase/28_cartes_v2.sql", "utf8") : "";
  if (cur !== json || curSql !== sql) { console.error("✗ Cartes v2 non synchronisées (node --experimental-strip-types scripts/cards-v2.mjs)."); process.exit(1); }
} else {
  fs.writeFileSync("src/cards-v2.json", json);
  fs.writeFileSync("supabase/28_cartes_v2.sql", sql);
}
const stat = [1, 2, 3, 4, 5].map(p => `P${p}:${cards.filter(c => c.palier === p).length}`).join(" ");
console.log(`✓ Cartes v2 : ${cards.length} (${stat}), dont ${cards.filter(c => c.passe_commun).length} « passé commun ».`);
