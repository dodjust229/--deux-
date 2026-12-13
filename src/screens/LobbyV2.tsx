import { Character } from "../components/Character";
import { Icon } from "../components/Icon";
import type { Player } from "../types";
import type { V2Profile } from "../lib/v2";

interface Props {
  me: Player | undefined;
  other: Player | null;
  profile: V2Profile | null;
  isHost: boolean;
  inviteUrl: string;
  copied: boolean;
  busy: boolean;
  onCopy: () => void;
  onLaunch: () => void;
  onLeave: () => void;
  onUnlock: () => void;
}

export function LobbyV2({ me, other, profile, isHost, inviteUrl, copied, busy, onCopy, onLaunch, onLeave, onUnlock }: Props) {
  const ready = (id?: string) => Boolean(id && profile?.players.find((p) => p.id === id)?.ready);
  const bothReady = Boolean(me && other && ready(me.id) && ready(other.id) && me.adult_consent && other.adult_consent);
  const relation = profile?.relation === "couple" ? "En couple" : profile?.relation === "pas_couple" ? "Pas en couple" : null;

  return (
    <main className="page lobby-v2">
      <header className="flow__head">
        <span className="eyebrow">Salon privé</span>
        <h1>{other ? `${other.nickname} est là.` : "Envoie le lien à ton ou ta partenaire."}</h1>
        {relation && <p className="muted">Cartes choisies pour vous : {relation.toLowerCase()}.</p>}
      </header>

      <div className="lobby-v2__players">
        {[me, other].map((player, i) => (
          <div className="lobby-v2__player" key={player?.id ?? i}>
            <Character persona={player?.avatar ?? "feminin"} state={player ? "amused" : "idle"} size={110} />
            <strong>{player?.nickname ?? "En attente…"}</strong>
            {player && <small className="muted">{ready(player.id) ? "Prêt·e" : "Termine son entrée…"}</small>}
          </div>
        ))}
      </div>

      {!other && (
        <div className="panel">
          <input className="input" readOnly value={inviteUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Lien du salon" />
          <button className="secondary full" type="button" onClick={onCopy}>
            <Icon name="link" /> {copied ? "Lien copié" : "Copier le lien"}
          </button>
        </div>
      )}

      {profile && !profile.paid && (
        <div className="lobby-v2__lock">
          <strong>Gratuit jusqu'au palier 2 · Séduction</strong>
          <small className="muted">Fantasmes, Défis et Extrême se débloquent avec un pass dès 300 FCFA. Un seul paie, vous jouez tous les deux.</small>
          <button className="secondary full" type="button" data-testid="unlock" onClick={onUnlock}>Débloquer les paliers 3 à 5</button>
        </div>
      )}

      {isHost ? (
        <button className="primary full" type="button" data-testid="launch-v2" disabled={!bothReady || busy} onClick={onLaunch}>
          {bothReady ? "Lancer la partie" : "En attente de l'autre…"} {bothReady && <Icon name="arrow" />}
        </button>
      ) : (
        <p className="muted" role="status">{bothReady ? "Tout est prêt. L'hôte lance la partie." : "Tes réglages sont enregistrés."}</p>
      )}
      <button className="back-link" type="button" onClick={onLeave}>Quitter le salon</button>
    </main>
  );
}
