import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { PLANS, activePass, currentEmail, formatFcfa, linkPassToRoom, sendCode, signOut, startCheckout, verifyCode, type ActivePass, type PlanId } from "../lib/pass";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Salon en cours : le pass y est rattaché dès qu'il est actif. */
  room?: { roomId: string; token: string } | null;
  onLinked?: () => void;
}

/** Débloquer les paliers 3 à 5 : un seul paie, les deux jouent. */
export function PassSheet({ open, onClose, room, onLinked }: Props) {
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [pass, setPass] = useState<ActivePass | null>(null);
  const [plan, setPlan] = useState<PlanId>("soiree");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = async () => {
    const who = await currentEmail().catch(() => null);
    setSignedIn(who);
    if (!who) return setPass(null);
    const current = await activePass();
    setPass(current);
    if (current && room) {
      try { if (await linkPassToRoom(room.roomId, room.token)) onLinked?.(); } catch { /* le salon peut avoir expiré */ }
    }
  };

  useEffect(() => { if (open) void refresh(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (caught) { setError(caught instanceof Error ? caught.message : "Une erreur est survenue."); }
    finally { setBusy(false); }
  };

  if (!open) return null;
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="pass-title">
      <button className="sheet__backdrop" type="button" aria-label="Fermer" onClick={onClose} />
      <div className="sheet__panel pass-sheet">
        <header className="sheet__head">
          <h2 id="pass-title">Débloquer Fantasmes, Défis et Extrême</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        </header>
        <p className="sheet__note">Les paliers 1 et 2 sont gratuits. Un seul de vous deux paie, et vous jouez tous les deux.</p>

        {pass ? (
          <div className="pass-sheet__ok" role="status">
            <strong>Pass actif</strong>
            <span>Jusqu'au {new Date(pass.expires_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}.</span>
            {room && <span>Il est rattaché à ce salon.</span>}
          </div>
        ) : !signedIn ? (
          <div className="pass-sheet__login">
            <p className="muted">Ton e-mail sert seulement à retrouver ton pass. L'autre joueur ne le voit jamais.</p>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ton@email.com" autoComplete="email" />
            {codeSent && (
              <input className="input" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code reçu par e-mail" autoComplete="one-time-code" />
            )}
            <button className="primary full" type="button" disabled={busy || !email.includes("@") || (codeSent && code.trim().length < 6)}
              onClick={() => void act(async () => {
                if (!codeSent) { await sendCode(email.trim()); setCodeSent(true); }
                else { await verifyCode(email.trim(), code); await refresh(); }
              })}>
              {codeSent ? "Valider le code" : "Recevoir un code"}
            </button>
          </div>
        ) : (
          <div className="pass-sheet__plans">
            <div className="pass-plans" role="radiogroup" aria-label="Formule">
              {PLANS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={plan === p.id}
                  className={`pass-plan ${plan === p.id ? "is-on" : ""}`} onClick={() => setPlan(p.id)}>
                  <strong>{p.label}</strong>
                  <span className="pass-plan__price">{formatFcfa(p.price)}</span>
                  <small>{p.detail}</small>
                </button>
              ))}
            </div>
            <p className="muted">Paiement par Mobile Money (MTN, Moov) ou carte, sur la page sécurisée de FedaPay. Pas de renouvellement automatique.</p>
            <button className="primary full" type="button" disabled={busy}
              onClick={() => void act(async () => { window.location.assign(await startCheckout(plan)); })}>
              Payer {formatFcfa(PLANS.find((p) => p.id === plan)!.price)}
            </button>
            <button className="back-link" type="button" onClick={() => void act(async () => { await signOut(); await refresh(); })}>
              Se déconnecter ({signedIn})
            </button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
