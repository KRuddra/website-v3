import { Roboto } from "next/font/google";

// The face Google's own map attribution is set in, so our text and Google's sit together. Roboto is
// not a variable font, so the two weights the screen uses are listed. `preload: false` keeps it off
// the page load: the browser fetches the file only once Maps text renders. The variable is consumed
// through MAPS_FONT_STACK in lib/phoneLayout.ts.
export const mapsFont = Roboto({
  weight: ["400", "500"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-maps",
});
