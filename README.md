# QSPICY — Une expérience de conversation à deux

**QSPICY** est une application web de conversation destinée aux adultes (18+). Elle propose des questions, des confidences et des défis facultatifs, accompagnés par deux personnages illustrés, Tao et Naya.

## Essayer l'application

- [Version web](https://dodjust229.github.io/--deux-/)
- [Déploiement Render](https://a-deux-jeu.onrender.com)

L'expérience est pensée pour deux personnes, sans installation nécessaire côté joueur. Certaines fonctionnalités dépendent de la configuration du projet Supabase.

## Ce que le projet explore

- Des cartes de conversation organisées par intensité et format.
- Des échanges à deux et des défis facultatifs.
- Des règles de visibilité et de consentement pour les contenus privés.
- Une direction artistique originale avec personnages illustrés et animations intégrées.
- Une interface adaptée aux écrans mobiles et ordinateurs.

## Technologies

React 19 · TypeScript · Vite · Supabase · SVG · CSS

## Installation locale

```bash
npm ci
cp .env.example .env
```

Renseigner dans le fichier `.env` les variables Supabase nécessaires, puis lancer :

```bash
npm run dev
```

## Vérifications

```bash
npm test
npm run build
```

## Structure

Le code applicatif se trouve dans `src/`. La documentation technique et les instructions de déploiement sont regroupées dans `docs/` et `supabase/`.

Ne jamais publier de clés privées ni de secrets Supabase dans le dépôt.
