import { useEffect, useRef, useState } from "react";
import { deleteRoomPhoto, getRoomPhotos, markRoomPhotoViewed, uploadRoomPhoto, type RoomPhoto, type RoomPhotoState } from "../api";
import { Icon } from "./Icon";
import { reuseSignedUrls, type UrlCache } from "../lib/photo-urls";

type Props = {
  roomId: string;
  token: string;
  myPlayerId: string;
  mode: "couple" | "duos";
  lang?: "fr" | "en";
  onPermissionChange?: (allow: boolean) => void;
};

async function preparePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choisis une image depuis ta galerie.");
  if (file.size > 20 * 1024 * 1024) throw new Error("La photo originale dépasse 20 Mo.");
  let bitmap: ImageBitmap | null = null;
  let imageUrl = "";
  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  try {
    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      } catch {
        bitmap = null;
      }
    }
    if (!bitmap) {
      imageUrl = URL.createObjectURL(file);
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
    if (!source || !width || !height) throw new Error("Cette image ne peut pas être lue par le navigateur.");
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer l'image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    let quality = 0.84;
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 5 * 1024 * 1024) break;
      quality -= 0.12;
    }
    if (!blob || blob.size > 5 * 1024 * 1024) throw new Error("Cette photo reste trop lourde après compression.");
    return blob;
  } finally {
    bitmap?.close();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }
}

/** Heure courte pour le filigrane. */
const clock = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

type ProtectedProps = {
  photo: RoomPhoto;
  mine: boolean;
  senderName: string;
  viewerName: string;
  hidden: boolean;
  onOpenOnce: () => Promise<number | null>;
};

/**
 * Photo floutée tant qu'on n'appuie pas dessus. Pas de lien, pas de menu, pas de glisser.
 * Filigrane avec le pseudo de la personne qui regarde et l'heure.
 * En vue unique, le premier appui lance le compte à rebours ; ensuite la photo disparaît.
 */
function ProtectedPhoto({ photo, mine, senderName, viewerName, hidden, onOpenOnce }: ProtectedProps) {
  const unique = photo.view_mode === "unique";
  const [pressing, setPressing] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [gone, setGone] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!unique || mine || !photo.viewed_at || startedRef.current) return;
    const end = Date.parse(photo.viewed_at) + (photo.view_seconds ?? 10) * 1000;
    if (end <= Date.now()) setGone(true);
  }, [unique, mine, photo.viewed_at, photo.view_seconds]);

  useEffect(() => {
    if (left === null) return;
    if (left <= 0) { setGone(true); setPressing(false); return; }
    const timer = window.setTimeout(() => setLeft((value) => (value ?? 1) - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);

  const press = async () => {
    if (gone) return;
    setPressing(true);
    if (unique && !mine && !startedRef.current) {
      startedRef.current = true;
      const seconds = await onOpenOnce().catch(() => null);
      setLeft(seconds ?? photo.view_seconds ?? 10);
    }
  };
  const release = () => setPressing(false);
  const visible = pressing && !hidden && !gone;

  if (gone) {
    return <figure className="photo-protect photo-protect--gone"><div className="photo-protect__frame"><span>Photo vue · supprimée</span></div>
      <figcaption><span>{senderName}</span></figcaption></figure>;
  }
  return (
    <figure className="photo-protect">
      <div
        className={`photo-protect__frame${visible ? " is-open" : ""}`}
        onPointerDown={(event) => { event.preventDefault(); void press(); }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onContextMenu={(event) => event.preventDefault()}
        role="button"
        tabIndex={0}
        aria-label={visible ? "Photo affichée, relâche pour la cacher" : "Maintiens appuyé pour voir la photo"}
        onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); void press(); } }}
        onKeyUp={release}
      >
        <img src={photo.signed_url} alt="" draggable={false} loading="lazy" />
        {visible && <span className="photo-protect__mark" aria-hidden="true">{`${viewerName} · ${clock()} · `.repeat(6)}</span>}
        {!visible && <span className="photo-protect__hint">{unique ? `Vue unique · ${photo.view_seconds ?? 10} s` : "Maintiens pour voir"}</span>}
        {visible && left !== null && <span className="photo-protect__count">{left}</span>}
      </div>
      <figcaption><span>{senderName}</span>{unique && <small>vue unique</small>}</figcaption>
    </figure>
  );
}

export function PhotoShare({ roomId, token, myPlayerId, mode, lang = "fr", onPermissionChange }: Props) {
  const en = lang === "en";
  const [state, setState] = useState<RoomPhotoState | null>(null);
  const [scope, setScope] = useState<"partner" | "duo" | "group">(mode === "duos" ? "duo" : "partner");
  const [selected, setSelected] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<"normal" | "10" | "30">("normal");
  const [hidden, setHidden] = useState(false);

  // Tout se floute dès que l'app passe en arrière-plan ou perd le focus.
  useEffect(() => {
    const sync = () => setHidden(document.visibilityState !== "visible" || !document.hasFocus());
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  const urlCache = useRef<UrlCache>(new Map());
  const withStableUrls = (next: RoomPhotoState): RoomPhotoState =>
    ({ ...next, items: reuseSignedUrls(next.items, urlCache.current, Date.now()) });

  const refresh = async () => {
    try {
      const next = await getRoomPhotos(roomId, token);
      setState(withStableUrls(next));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Impossible de charger les photos.");
    }
  };

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const next = await getRoomPhotos(roomId, token);
        if (alive) setState(withStableUrls(next));
      } catch (caught) {
        if (alive) setError(caught instanceof Error ? caught.message : "Impossible de charger les photos.");
      }
    };
    void load();
    const timer = window.setInterval(load, 6000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [roomId, token]);

  useEffect(() => {
    if (!selected) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(selected);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  const others = state?.players.filter((p) => p.id !== myPlayerId) ?? [];
  const myPlayer = state?.players.find((p) => p.id === myPlayerId);
  const partner = others.find((p) => mode === "couple" || p.duo_no === myPlayer?.duo_no);
  const groupAllowed = mode === "duos" && others.length === 3 &&
    state?.players.every((p) => p.cross_participation) &&
    others.every((p) => p.receive_media);
  const duoAllowed = mode === "duos" && Boolean(partner?.receive_media);
  const partnerAllowed = mode === "couple" && Boolean(partner?.receive_media);
  const canSend = mode === "couple"
    ? partnerAllowed
    : scope === "group" ? Boolean(groupAllowed) : duoAllowed;

  const choose = (file?: File) => {
    setError("");
    setSelected(file ?? null);
  };

  const send = async () => {
    if (!selected || !canSend) return;
    setBusy(true);
    setError("");
    try {
      const photo = await preparePhoto(selected);
      const once = view !== "normal" && scope !== "group";
      await uploadRoomPhoto(roomId, token, scope, photo, once ? { mode: "unique", seconds: view === "30" ? 30 : 10 } : { mode: "normal" });
      setSelected(null);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      await deleteRoomPhoto(roomId, token, id);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="panel photo-share">
      <summary>
        <span><Icon name="image" size={17} /> {en ? "Personal photos" : "Photos personnelles"}</span>
        <small>{en ? "Gallery · private sharing" : "Galerie · partage privé"}</small>
      </summary>
      <p className="muted small">{en ? "Choose a photo from your phone or computer gallery. It is compressed before sending and visible only to authorized recipients." : "Choisis une photo dans la galerie de ton téléphone ou de ton ordinateur. Elle est compressée avant l'envoi et n'est visible que par les destinataires autorisés."}</p>

      {mode === "couple" ? (
        <label className="duo-toggle photo-share__permission">
          <input type="checkbox" checked={Boolean(state?.my_receive_media)} disabled={!state || busy}
            onChange={(event) => onPermissionChange?.(event.target.checked)} />
          <span>{en ? "I agree to receive photos from my partner." : "J'accepte de recevoir les photos de mon partenaire."}</span>
        </label>
      ) : (
        <p className="muted small">{en ? `Photo reception: ${state?.my_receive_media ? "on" : "off"}. Change this in “My permissions”.` : `Réception des photos : ${state?.my_receive_media ? "autorisée" : "désactivée"}. Tu peux modifier cette autorisation dans « Mes autorisations ».`}</p>
      )}

      {mode === "duos" && (
        <label className="field photo-share__scope">
          <span>{en ? "Send to" : "Envoyer à"}</span>
          <select value={scope} onChange={(event) => setScope(event.target.value as "duo" | "group")} disabled={busy}>
            <option value="duo">{en ? "My duo" : "Mon duo"}</option>
            <option value="group" disabled={!groupAllowed}>{en ? "All four players · group consent required" : "Les quatre joueurs · accord collectif requis"}</option>
          </select>
        </label>
      )}

      <label className="field photo-share__scope">
        <span>Affichage chez l'autre</span>
        <select value={view} onChange={(event) => setView(event.target.value as "normal" | "10" | "30")} disabled={busy || scope === "group"}>
          <option value="normal">Normal · jusqu'à la fin de la partie</option>
          <option value="10">Vue unique · 10 secondes</option>
          <option value="30">Vue unique · 30 secondes</option>
        </select>
      </label>

      <div className="photo-share__send">
        <input ref={inputRef} className="photo-share__file" type="file" accept="image/*" onChange={(event) => choose(event.target.files?.[0])} />
        <button className="secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}>
          <Icon name="image" /> {en ? "Choose from my gallery" : "Choisir dans ma galerie"}
        </button>
        {selected && (
          <div className="photo-share__preview">
            <img src={preview} alt={en ? "Preview of the photo to send" : "Aperçu de la photo à envoyer"} />
            <div className="photo-share__preview-actions">
              <button className="secondary" type="button" onClick={() => setSelected(null)} disabled={busy}>{en ? "Cancel" : "Annuler"}</button>
              <button className="primary" type="button" onClick={send} disabled={busy || !canSend}>
                {busy ? (en ? "Sending…" : "Envoi…") : (en ? "Confirm send" : "Confirmer l'envoi")} <Icon name="send" />
              </button>
            </div>
            {!canSend && <small className="muted">{en ? "The recipient must first allow photo reception." : "Le destinataire doit d'abord autoriser la réception des photos."}</small>}
          </div>
        )}
      </div>

      {error && <p className="photo-share__error" role="alert">{error}</p>}

      <div className="photo-share__gallery">
        {(state?.items ?? []).map((photo) => {
          const sender = state?.players.find((p) => p.id === photo.sender_player_id);
          const mine = photo.sender_player_id === myPlayerId;
          return (
            <div key={photo.id} className="photo-share__item">
              <ProtectedPhoto
                photo={photo}
                mine={mine}
                hidden={hidden}
                senderName={mine ? "Envoyée par toi" : sender?.nickname ?? "Joueur"}
                viewerName={myPlayer?.nickname ?? "QSpicy"}
                onOpenOnce={async () => (await markRoomPhotoViewed(roomId, token, photo.id)).seconds}
              />
              {mine && <button type="button" className="photo-share__delete" onClick={() => void remove(photo.id)} disabled={busy} aria-label="Supprimer cette photo"><Icon name="close" size={14} /></button>}
            </div>
          );
        })}
        {state && state.items.length === 0 && <p className="muted small">{en ? "No shared photos yet." : "Aucune photo partagée pour le moment."}</p>}
      </div>
      <p className="muted small">{en ? "Photos stay private, expire after 6 hours and are cleaned up when the game ends or someone leaves. If all browsers close unexpectedly, physical cleanup runs the next time QSPICY opens. Screenshots are still possible on the recipient’s device." : "Les photos restent floutées tant qu'on ne maintient pas le doigt dessus, portent le pseudo de la personne qui regarde et se floutent dès que l'app passe en arrière-plan. Une photo en vue unique est supprimée du serveur après la vue ; les autres sont supprimées à la fin de la partie, au départ, et au plus tard après 6 heures. Une capture d'écran ou une photo d'écran reste possible sur l'appareil de l'autre : n'envoie que ce que tu acceptes de voir circuler."}</p>
    </details>
  );
}
