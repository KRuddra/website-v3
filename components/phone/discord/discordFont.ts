import { Noto_Sans } from "next/font/google";

// Discord's own declared fallback for gg sans. Variable font, so 400, 600 and 700 are real faces.
// `preload: false` keeps it off the page load: the browser fetches the file only once Discord
// text renders. The variable is consumed through DISCORD_FONT_STACK in lib/phoneLayout.ts.
export const discordFallbackFont = Noto_Sans({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-discord-fallback",
});
