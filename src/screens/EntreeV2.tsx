import { useState } from "react";
import { Character, type Persona } from "../components/Character";
import { Icon } from "../components/Icon";
import { PALIERS, type Relation } from "../lib/v2";
import type { Pronoun } from "../lib/template";

export interface EntreeV2Values {
  nickname: string; persona: Persona; code: string;
  pronoun: Pronoun; relation: Relation; adult: boolean; maxPalier: number; passeCommun: boolean;
}

interface Props {
  mode: "create" | "join";
  initialCode: string;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: (values: EntreeV2Values) => void;
  onOpenRules?: () => void;
}

const PRONOUNS: { value: Pronoun; label: string }[] = [
  { value: "il", label: "Il" }, { value: "elle", label: "Elle" }, { value: "iel", label: "Iel" }
];

/** Écran d'entrée unique (cahier des charges v2) : tout se règle ici, une seule fois. */
export function EntreeV2({ mode, initialCode, busy, error, onBack, onSubmit, onOpenRules }: Props) {
  const [code, setCode] = useState(initialCode);
  const [nickname, setNickname] = useState("");
  const [pronoun, setPronoun] = useState<Pronoun | null>(null);
  const [persona, setPersona] = useState<Persona>("masculin");
  const [relation, setRelation] = useState<Relation | null>(null);
  const [adult, setAdult] = useState(false);
  const [maxPalier, setMaxPalier] = useState(3);
  const [passeCommun, setPasseCommun] = useState(false);
  const [localError, setLocalError] = useState("");

  const submit = () => {
    if (nickname.trim().length < 2) return setLocalError("Choisis un pseudo d'au moins 2 caractères.");
    if (!pronoun) return setLocalError("Choisis comment on parle de toi : il, elle ou iel.");
    if (!relation) return setLocalError("Dis si vous êtes en couple ou pas.");
    if (!adult) return setLocalError("QSPICY est réservé aux personnes de 18 ans ou plus.");
    setLocalError("");
    onSubmit({ nickname: nickname.trim(), persona, code, pronoun, relation, adult, maxPalier, passeCommun });
  };

  return (
    <main className="enter page entree-v2">
      <button className="back-link" type="button" onClick={onBack}>
        <Icon name="arrow" size={16} className="flip" /> Retour
      </button>

      <div className="enter__card">
        <h1>{mode === "create" ? "Ouvre ton salon" : "Rejoins le salon"}</h1>
        <p className="muted">Tes réglages secrets ne sont jamais montrés à l'autre.</p>

        {mode === "join" && (
          <label className="field">
            <span>Code ou lien du salon</span>
            <input className="input" data-testid="room-code" value={code} onChange={(e) => setCode(e.target.value)}
              placeholder="Colle le lien reçu" inputMode="url" autoComplete="off" />
          </label>
        )}

        <label className="field">
          <span>Ton pseudo</span>
          <input className="input" data-testid="nickname" value={nickname} onChange={(e) => setNickname(e.target.value)}
            maxLength={20} placeholder="Ex. Kev" autoComplete="nickname" />
        </label>

        <fieldset className="field chips-field">
          <legend>On parle de toi comment ?</legend>
          <div className="chips" role="radiogroup">
            {PRONOUNS.map((p) => (
              <button key={p.value} type="button" role="radio" aria-checked={pronoun === p.value}
                className={`chip ${pronoun === p.value ? "is-on" : ""}`} data-testid={`pronoun-${p.value}`}
                onClick={() => setPronoun(p.value)}>{p.label}</button>
            ))}
          </div>
        </fieldset>

        <fieldset className="personas">
          <legend>Ton avatar</legend>
          <div className="personas__grid" role="radiogroup" aria-label="Avatar">
            {(["masculin", "feminin"] as Persona[]).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={persona === value}
                className={`persona ${persona === value ? "is-selected" : ""}`} data-testid={`persona-${value}`}
                onClick={() => setPersona(value)}>
                <Character persona={value} state={persona === value ? "amused" : "idle"} size={112} />
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field chips-field">
          <legend>Entre vous deux</legend>
          <div className="chips" role="radiogroup">
            <button type="button" role="radio" aria-checked={relation === "couple"} data-testid="relation-couple"
              className={`chip ${relation === "couple" ? "is-on" : ""}`} onClick={() => setRelation("couple")}>En couple</button>
            <button type="button" role="radio" aria-checked={relation === "pas_couple"} data-testid="relation-pas-couple"
              className={`chip ${relation === "pas_couple" ? "is-on" : ""}`} onClick={() => setRelation("pas_couple")}>Pas en couple</button>
          </div>
          <small className="muted">Si l'un de vous répond « pas en couple », le jeu choisit les cartes faites pour vous deux.</small>
        </fieldset>

        <fieldset className="field">
          <legend>Ta limite secrète</legend>
          <div className="paliers" role="radiogroup">
            {[1, 2, 3, 4, 5].map((p) => (
              <button key={p} type="button" role="radio" aria-checked={maxPalier === p} data-testid={`limite-${p}`}
                className={`palier palier--${p} ${maxPalier === p ? "is-on" : ""}`} onClick={() => setMaxPalier(p)}>
                <strong>{p} · {PALIERS[p].name}</strong>
                <small>{PALIERS[p].hint}</small>
              </button>
            ))}
          </div>
          <small className="muted">Le jeu monte doucement et s'arrête à la plus basse des deux limites, sans dire laquelle.</small>
        </fieldset>

        <label className="check">
          <input type="checkbox" checked={passeCommun} onChange={(e) => setPasseCommun(e.target.checked)} data-testid="passe-commun" />
          <span>En secret : nous avons déjà été intimes ensemble. <small className="muted">Certaines cartes n'apparaissent que si vous cochez tous les deux.</small></span>
        </label>

        <label className="check">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} data-testid="adult" />
          <span>J'ai 18 ans ou plus et je joue de mon plein gré. Je peux passer, redescendre ou quitter à tout moment.</span>
        </label>
        {onOpenRules && <button type="button" className="entree-v2__legal" onClick={onOpenRules}>Lire les règles 18+, la confidentialité et les conditions</button>}

        {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}

        <button className="primary full" type="button" data-testid="enter-submit" disabled={busy} onClick={submit}>
          {busy ? "Un instant…" : mode === "create" ? "Créer le salon" : "Entrer"}
          {!busy && <Icon name="arrow" />}
        </button>
      </div>
    </main>
  );
}
