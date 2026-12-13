import { test } from "node:test";
import assert from "node:assert/strict";
import { renderCard, leftoverVariables, asPronoun } from "./template.ts";

test("rendu des cartes personnalisées", () => {

  const ctx = { reader: { name: "Kevin", pronoun: "il" as const }, partner: { name: "Awa", pronoun: "elle" as const } };
  assert.equal(renderCard("{partenaire}, regarde {joueur}.", ctx), "Awa, regarde Kevin.");
  assert.equal(renderCard("Dis-{lui} si tu es {prêt|prête|prêt·e}.", ctx), "Dis-elle si tu es prêt.");
  assert.equal(renderCard("{Il_elle} te trouve {@beau|belle|beau·elle} ?", ctx), "Elle te trouve belle ?");
  assert.equal(renderCard("Tu veux {le_la} serrer.", ctx), "Tu veux la serrer.");
  const iel = { reader: { name: "Sam", pronoun: "iel" as const }, partner: { name: "Noa", pronoun: "il" as const } };
  assert.equal(renderCard("Tu es {prêt|prête|prêt·e} ? {Il_elle} aussi.", iel), "Tu es prêt·e ? Il aussi.");
  assert.equal(renderCard("{inconnue} reste", ctx), "{inconnue} reste");
  assert.deepEqual(leftoverVariables(renderCard("{partenaire} {x}", ctx)), ["{x}"]);
  assert.equal(asPronoun("elle"), "elle");
  assert.equal(asPronoun("autre"), "iel");
});
