/**
 * Interrupteurs de mise en ligne. Une fonction reste éteinte tant que sa variable
 * d'environnement Render ne vaut pas exactement "true".
 * - VITE_PAYMENTS_ENABLED : pass payants (paliers 3 à 5). Éteint : les 5 paliers sont ouverts.
 * - VITE_PHOTOS_ENABLED : salon photos protégé.
 */
const on = (value: unknown) => value === "true";
export const PAYMENTS_ENABLED = on(import.meta.env.VITE_PAYMENTS_ENABLED);
export const PHOTOS_ENABLED = on(import.meta.env.VITE_PHOTOS_ENABLED);
