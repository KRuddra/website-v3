import { Roboto_Mono } from "next/font/google";

// Monkeytype's own typeface. Variable font, so the 300, 400 and 500 used by the screen are real
// faces. `preload: false` keeps it off the page load: the browser fetches the file only once
// Monkeytype text renders. The variable is consumed through MONKEYTYPE_FONT_STACK in lib/phoneLayout.ts.
export const monkeytypeFont = Roboto_Mono({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-roboto-mono",
});
