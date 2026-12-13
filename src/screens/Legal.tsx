import { Icon } from "../components/Icon";

export type LegalPage = "age" | "confidentialite" | "conditions";

interface Props {
  page: LegalPage | null;
  onChange: (page: LegalPage) => void;
  onClose: () => void;
}

const TITLES: Record<LegalPage, string> = {
  age: "18+ et consentement",
  confidentialite: "Confidentialité",
  conditions: "Conditions d'utilisation",
};

/* Textes de travail à faire relire par un juriste avant la mise en ligne.
   Les champs entre crochets sont à compléter par l'éditeur. */
function Age() {
  return (
    <>
      <p>QSpicy est un jeu pour adultes. Il est réservé aux personnes de 18 ans ou plus, ou de l'âge de la majorité dans leur pays s'il est plus élevé.</p>
      <h3>Ce que chaque joueur confirme en entrant</h3>
      <ul>
        <li>J'ai 18 ans ou plus.</li>
        <li>Je joue de mon plein gré, avec une personne majeure qui a elle aussi accepté.</li>
        <li>Je peux passer une carte, redescendre d'un palier ou quitter à tout moment, sans avoir à me justifier.</li>
      </ul>
      <h3>Le consentement continue pendant toute la partie</h3>
      <p>Accepter de jouer ne veut pas dire accepter chaque carte. Chaque palier a sa propre limite, fixée en secret par chacun : la partie ne dépasse jamais la limite la plus basse des deux. Le bouton « Passer » ne donne aucune pénalité et l'autre ne voit pas pourquoi.</p>
      <p>Le jeu ne présume jamais que vous avez déjà été intimes. Les cartes qui en parlent n'apparaissent que si vous l'avez confirmé tous les deux, chacun en secret.</p>
      <h3>Ce qui est interdit</h3>
      <ul>
        <li>Jouer avec une personne mineure, ou envoyer une image d'une personne mineure. Ce contenu est signalé aux autorités.</li>
        <li>Envoyer une photo d'une autre personne sans son accord.</li>
        <li>Faire pression sur quelqu'un pour qu'il continue, monte de palier ou envoie une photo.</li>
        <li>Enregistrer, capturer ou partager ce que l'autre vous montre sans son accord.</li>
      </ul>
      <p>Si quelque chose ne va pas : le bouton ✕ en bas à gauche masque l'écran tout de suite, « Sécurité » permet de mettre en pause, quitter ou bloquer.</p>
    </>
  );
}

function Confidentialite() {
  return (
    <>
      <p>Éditeur : [nom de l'éditeur], [adresse], contact : [adresse e-mail de contact].</p>
      <h3>Ce que nous gardons, et combien de temps</h3>
      <ul>
        <li><strong>Pseudo, pronom, avatar, réglages de partie :</strong> le temps du salon. Le salon est supprimé à la fin de la partie ou après inactivité.</li>
        <li><strong>Réponses aux cartes :</strong> visibles par les joueurs du salon, supprimées avec le salon. Nous ne les lisons pas et ne les utilisons pas pour la publicité.</li>
        <li><strong>Photos :</strong> envoyées seulement aux personnes qui ont accepté d'en recevoir. Une photo en vue unique est supprimée du serveur après la vue. Les autres sont supprimées à la fin de la partie, au départ d'un joueur, et au plus tard après 6 heures. Les liens vers une photo ne marchent que 30 secondes.</li>
        <li><strong>E-mail (seulement si tu achètes un pass) :</strong> il sert à retrouver ton pass. L'autre joueur ne le voit jamais.</li>
        <li><strong>Paiement :</strong> traité par FedaPay. Nous ne voyons ni ton numéro Mobile Money complet ni ta carte. Nous gardons la référence de la transaction, le montant, la date et la durée du pass, comme la loi l'exige pour la comptabilité.</li>
      </ul>
      <h3>Ce que nous ne faisons pas</h3>
      <ul>
        <li>Pas de vente de données, pas de publicité ciblée à partir de ce que vous jouez.</li>
        <li>Pas de compte obligatoire pour jouer aux paliers gratuits.</li>
      </ul>
      <h3>Captures d'écran</h3>
      <p>Les photos sont floutées tant qu'on n'appuie pas dessus et portent le pseudo de la personne qui regarde. Aucun site web ne peut empêcher totalement une capture d'écran ou une photo prise avec un autre téléphone. N'envoie que ce que tu accepterais de voir circuler.</p>
      <h3>Tes droits</h3>
      <p>Tu peux demander l'accès à tes données, leur correction ou leur suppression en écrivant à [adresse e-mail de contact]. Au Bénin, tu peux aussi saisir l'autorité de protection des données personnelles (APDP).</p>
    </>
  );
}

function Conditions() {
  return (
    <>
      <h3>Le service</h3>
      <p>QSpicy est un jeu de questions et de défis pour deux personnes majeures, joué à distance ou ensemble avec un code de salon. Les paliers 1 et 2 sont gratuits. Les paliers 3 à 5 demandent un pass actif chez l'un des deux joueurs.</p>
      <h3>Les pass</h3>
      <ul>
        <li>Pass soirée : 300 FCFA, valable 24 heures.</li>
        <li>Pass mois : 1 500 FCFA, valable 30 jours.</li>
        <li>Pass année : 7 500 FCFA, valable 365 jours.</li>
      </ul>
      <p>Un pass n'est pas renouvelé automatiquement : rien n'est prélevé sans un nouvel achat de ta part. Un pass utilisé n'est pas remboursé, sauf si le jeu n'a pas fonctionné à cause d'une panne de notre côté ; écris alors à [adresse e-mail de contact] avec la référence du paiement.</p>
      <h3>Tes engagements</h3>
      <ul>
        <li>Avoir 18 ans ou plus et ne jouer qu'avec des personnes majeures et consentantes.</li>
        <li>Respecter les règles de la page « 18+ et consentement ».</li>
        <li>Ne pas utiliser le jeu pour harceler, menacer ou faire chanter quelqu'un.</li>
      </ul>
      <p>Nous pouvons fermer un salon ou bloquer un accès en cas d'abus. Le contenu interdit impliquant une personne mineure est signalé aux autorités.</p>
      <h3>Responsabilité</h3>
      <p>Chaque joueur reste responsable de ce qu'il dit, fait et envoie. Le jeu propose ; personne n'est obligé de répondre ou de faire un défi.</p>
      <p>Ces conditions peuvent évoluer. La version en vigueur est toujours celle affichée ici. Dernière mise à jour : [date].</p>
    </>
  );
}

export function Legal({ page, onChange, onClose }: Props) {
  if (!page) return null;
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="legal-title">
      <button className="sheet__backdrop" type="button" aria-label="Fermer" onClick={onClose} />
      <div className="sheet__panel legal-sheet">
        <header className="sheet__head">
          <h2 id="legal-title">{TITLES[page]}</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        </header>
        <nav className="legal-sheet__tabs" aria-label="Pages légales">
          {(Object.keys(TITLES) as LegalPage[]).map((key) => (
            <button key={key} type="button" className={key === page ? "is-on" : ""} onClick={() => onChange(key)}>{TITLES[key]}</button>
          ))}
        </nav>
        <div className="legal-sheet__body">
          {page === "age" && <Age />}
          {page === "confidentialite" && <Confidentialite />}
          {page === "conditions" && <Conditions />}
        </div>
      </div>
    </div>
  );
}
