# QSPICY v2 — pass payants (Mobile Money via FedaPay)

## Règles

- Paliers 1 (Complicité) et 2 (Séduction) : gratuits, sans compte.
- Paliers 3 à 5 : il suffit qu'**un** des deux joueurs ait un pass actif. Un seul paie, les deux jouent.
- Grille (FCFA, XOF) : **Pass soirée 300** (24 h) · **Pass mois 1 500** (30 jours) · **Pass année 7 500** (365 jours).
  Pas d'offre à vie, pas de renouvellement automatique.
- Seul le payeur se connecte (code reçu par e-mail). L'autre joueur ne voit jamais son e-mail.
- Pour changer la grille : `public._pass_plan` (supabase/29_v2_paiement.sql), `supabase/functions/_shared/plans.ts`
  et `src/lib/pass.ts` doivent rester identiques.

## Mise en place (rien n'est fait en production tant que Kevin n'a pas validé)

1. **Supabase Auth** → Providers : garder Email activé. Email Templates → *Magic Link* : mettre le code `{{ .Token }}`
   dans le modèle (le jeu demande un code à 6 chiffres, pas un lien). URL Configuration : ajouter l'adresse du site.
2. **Migrations**, dans l'ordre, après 26 : `27_v2_coeur.sql`, `28_cartes_v2.sql`, `29_v2_paiement.sql`.
3. **Secrets des Edge Functions** : `FEDAPAY_SECRET_KEY` (clé sandbox d'abord), `FEDAPAY_WEBHOOK_SECRET`,
   `FEDAPAY_ENVIRONMENT=sandbox`, `QSPICY_SITE_URL` (adresse du site, utilisée pour le retour de paiement et le CORS).
4. **Déploiement des fonctions** :
   `supabase functions deploy qspicy-checkout` puis
   `supabase functions deploy qspicy-paiement-webhook --no-verify-jwt` (FedaPay n'envoie pas de jeton Supabase ;
   la fonction vérifie elle-même la signature HMAC et relit la transaction chez FedaPay).
5. **Webhook FedaPay** (tableau de bord FedaPay) vers `https://<projet>.supabase.co/functions/v1/qspicy-paiement-webhook`,
   événements `transaction.approved`, `transaction.canceled`, `transaction.refunded`.

## Avant de passer en clé live

- Payer en sandbox chaque formule (MTN, Moov) : le pass doit durer exactement 24 h, 30 j ou 365 j.
- Un montant ou une devise différents ne doivent rien activer ; un webhook rejoué ne doit pas créer deux pass.
- Vérifier qu'un salon passe bien de « gratuit jusqu'au palier 2 » à « débloqué » après le retour de paiement.

## Sécurité

- Aucune écriture client sur `qspicy_payments` / `qspicy_passes` (RLS : lecture de ses propres lignes seulement).
- Le jeu reste anonyme : le client de jeu ne garde aucune session ; le compte du payeur utilise un client séparé.
- Le rattachement d'un pass à un salon exige à la fois la connexion du payeur et son jeton de joueur.
