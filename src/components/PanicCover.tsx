import { useEffect, useRef, useState } from "react";

/**
 * Bouton panique : un appui (ou la touche Échap) masque tout le jeu derrière un écran neutre.
 * Double-appui sur l'écran neutre pour revenir. Rien n'est envoyé au serveur.
 */
export function PanicCover() {
  const [on, setOn] = useState(false);
  const lastTap = useRef(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOn(true); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("panic-on", on);
    if (on) document.title = "Notes";
    else document.title = "QSpicy";
  }, [on]);

  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < 400) setOn(false);
    lastTap.current = now;
  };

  if (!on) {
    return (
      <button type="button" className="panic-btn" onClick={() => setOn(true)} aria-label="Masquer l'écran tout de suite">
        <span aria-hidden="true">✕</span>
      </button>
    );
  }
  return (
    <div className="panic-cover" onClick={tap} role="presentation">
      <div className="panic-cover__sheet">
        <p className="panic-cover__title">Notes</p>
        <ul>
          <li>Pain, riz, tomates</li>
          <li>Recharge crédit</li>
          <li>Appeler pour le rendez-vous de jeudi</li>
        </ul>
      </div>
    </div>
  );
}
