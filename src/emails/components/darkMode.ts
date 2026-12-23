/**
 * Dark mode for every DSO Hire email.
 *
 * Colors stay inline for the light design. Each colored element also carries
 * a dh- class, and these rules restyle the classes when the reader's phone or
 * computer is in dark mode. Three things here look odd and are deliberate:
 *
 * 1. Dark surfaces are a one-color gradient over a transparent background.
 *    Outlook on iPhone repaints any background-color to a mid gray and drops
 *    gradients, so there the email sits on Outlook's own near-black. Apple
 *    Mail keeps the gradient and shows our navy.
 * 2. Every dark text color passes 4.5:1 on #141414 (Outlook's dark screen).
 *    Outlook only rewrites text that fails that, so ours is left alone.
 * 3. The [data-ogsb] and [data-ogsc] copies are for Outlook versions that
 *    skip the media query. Outlook adds those attributes to what it recolors.
 *    Each selector needs its own prefix: one bare selector breaks the rule.
 *
 * The bare td rule is there because React Email's Body copies the page color
 * onto an inner cell that can't carry a class. No other cell has a background.
 *
 * Keep this in its own <style> tag. If an app rejects it, the phone layout
 * rules in Layout.tsx still work.
 */
import { brand } from "../lib/brand";

const d = brand.dark;

const surface = (color: string) =>
  `background-color: transparent !important; background-image: linear-gradient(${color}, ${color}) !important;`;

export const darkModeCss = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
  body, .dh-page { ${surface(d.page)} }
  td { background-color: transparent !important; color: ${d.ink} !important; }
  .dh-card { ${surface(d.card)} border-color: ${d.hairline} !important; }
  .dh-inset { ${surface(d.page)} border-color: ${d.hairline} !important; }
  .dh-line { border-color: ${d.hairline} !important; }
  .dh-quote { border-color: ${d.accent} !important; }
  .dh-ink { color: ${d.ink} !important; }
  .dh-slate { color: ${d.slate} !important; }
  .dh-accent { color: ${d.accent} !important; }
  .dh-alert { color: ${d.alert} !important; }
  .dh-btn { background-color: ${d.button} !important; color: ${d.buttonText} !important; }
  .dh-html, .dh-html * { color: ${d.ink} !important; background-color: transparent !important; }
  .dh-html a { color: ${d.accent} !important; }
  .dh-logo-light { display: none !important; }
  .dh-logo-dark { display: block !important; max-height: none !important; overflow: visible !important; }
}
[data-ogsb] .dh-card, [data-ogsc] .dh-card { border-color: ${d.hairline} !important; }
[data-ogsb] .dh-inset, [data-ogsc] .dh-inset { border-color: ${d.hairline} !important; }
[data-ogsb] .dh-line, [data-ogsc] .dh-line { border-color: ${d.hairline} !important; }
[data-ogsb] .dh-quote, [data-ogsc] .dh-quote { border-color: ${d.accent} !important; }
[data-ogsb] .dh-logo-light, [data-ogsc] .dh-logo-light { display: none !important; }
[data-ogsb] .dh-logo-dark, [data-ogsc] .dh-logo-dark { display: block !important; max-height: none !important; overflow: visible !important; }
`;
