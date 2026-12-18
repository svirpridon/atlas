import type { Archetype, Enhancement, Power } from "../rules";

// Where the page's files are served from: under the site's base path (vite.config.ts), so the
// builder works wherever it's hosted. Stylesheets use root paths, which Vite rewrites itself.
// A base given without its closing slash ("/atlas") comes through without it.
export const asset = (path: string) => `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}${path}`;

export const powerIcon = (power: Power) => asset(`powers/${power.icon}`);
export const archetypeIcon = (archetype: Archetype) => asset(`archetype/${archetype.icon}`);
export const enhancementIcon = (enhancement: Enhancement) => asset(`enhancements/${enhancement.icon}`);
