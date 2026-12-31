import * as stylex from "@stylexjs/stylex";
import { blue } from "@tuja/ui/palette/blue.stylex";
import { cyan } from "@tuja/ui/palette/cyan.stylex";
import { green } from "@tuja/ui/palette/green.stylex";
import { indigo } from "@tuja/ui/palette/indigo.stylex";
import { mint } from "@tuja/ui/palette/mint.stylex";
import { orange } from "@tuja/ui/palette/orange.stylex";
import { pink } from "@tuja/ui/palette/pink.stylex";
import { purple } from "@tuja/ui/palette/purple.stylex";
import { yellow } from "@tuja/ui/palette/yellow.stylex";

// Project and partner identities, each the system-palette swatch nearest to
// the brand's own colour. The external brands (Spotify, TMDB) drift slightly
// from their exact colour, to keep the palette consistent. These tokens live
// in the app and not in `@tuja/ui`, because an identity belongs to its owner,
// not to the design system.
export const brand = stylex.defineVars({
  tmdb: `light-dark(${cyan._60}, ${cyan._70})`,
  calculator: orange._50,
  citadel: `light-dark(${indigo._30}, ${indigo._70})`,
  wtcPlus: pink._60,
  wtcLetter: `light-dark(${indigo._40}, ${indigo._70})`,
  bristol: `light-dark(${pink._30}, ${pink._50})`,
  nottingham: `light-dark(${cyan._30}, ${cyan._60})`,
  spotify: green._60,
  studentLoan: `light-dark(${green._50}, ${green._60})`,
  buddy: `light-dark(${purple._50}, ${purple._70})`,
  agents: `light-dark(${pink._40}, ${pink._60})`,
  finance: `light-dark(${mint._50}, ${mint._60})`,
  fund: `light-dark(${yellow._40}, ${yellow._60})`,
  trips: `light-dark(${blue._50}, ${blue._60})`,
});
