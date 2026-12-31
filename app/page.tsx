import type { Metadata } from "next";
import { Suspense } from "react";
import type { CSSProperties } from "react";
import { Inter } from "next/font/google";
import { ClaudeApp } from "@/components/phone/claude/ClaudeApp";
import { SafariApp } from "@/components/phone/safari/SafariApp";
import { MapsApp } from "@/components/phone/maps/MapsApp";
import { LockScreen } from "@/components/phone/lock/LockScreen";
import { Dock } from "@/components/phone/Dock";
import { AppIcon } from "@/components/phone/AppIcon";
import { GithubWidget } from "@/components/phone/GithubWidget";
import { MonkeytypeApp } from "@/components/phone/monkeytype/MonkeytypeApp";
import { MyBjjApp } from "@/components/phone/mybjj/MyBjjApp";
import { NotesApp } from "@/components/phone/notes/NotesApp";
import { PhoneFrame } from "@/components/phone/PhoneFrame";
import { PhoneInfoColumn } from "@/components/phone/PhoneInfoColumn";
import { SearchPill } from "@/components/phone/SearchPill";
import { SocialFolder } from "@/components/phone/SocialFolder";
import { SpotifyWidget } from "@/components/phone/SpotifyWidget";
import { StatusBar } from "@/components/phone/StatusBar";
import { TapDim } from "@/components/phone/TapDim";
import { TapTargets } from "@/components/phone/TapTargets";
import { WeatherProvider } from "@/components/phone/WeatherProvider";
import { WeatherWidget } from "@/components/phone/WeatherWidget";
import { PhoneSidebar } from "@/components/phone/PhoneSidebar";
import chrome from "@/components/phone/phoneChrome.module.css";
import styles from "@/components/phone/phone.module.css";
import { getGoogleMapsApiKey, getGoogleMapsMapId } from "@/lib/env";
import { DISCORD_PROFILE } from "@/lib/discordProfile";
import { INSTAGRAM_PROFILE } from "@/lib/instagramProfile";
import { LINKEDIN_PROFILE } from "@/lib/linkedinProfile";
import { CLAUDE_TAP_ID, FRAME, GITHUB_SLOT_ID, HOME_SLOTS, MAPS_TAP_ID, SAFARI_TAP_ID, MONKEYTYPE_SLOT_ID, MYBJJ_SLOT_ID, NOTES_SLOT_ID, PAGE_BG, SOCIAL_SLOT_ID, SPOTIFY_SLOT_ID } from "@/lib/phoneLayout";
import {
  PHONE_ANCHOR_ID,
  PHONE_NAME,
  PHONE_PARAGRAPHS,
  PHONE_SCREEN,
  PHONE_SOCIALS,
  PhoneDataError,
} from "@/lib/phoneData";
import { fetchMonkeytypeApp } from "@/lib/monkeytypeApp";
import { buildSidebarLinks } from "@/lib/phoneSidebar";
import type { GridSlot, PhoneApp } from "@/types/phone";

// Scoped to this route: the font class is applied only to the phone's own column (the page chrome is Geist,
// which the root layout already loads).
// `opsz` is the optical-size axis: the letter shapes tighten as text gets larger,
// which is what the design's 18px and 22px text relies on.
const inter = Inter({ subsets: ["latin"], display: "swap", axes: ["opsz"] });

// No title: the home page takes the root layout's default, "Ruddra Kantaria".
export const metadata: Metadata = {
  description: "My iPhone Home Screen, rebuilt in HTML and CSS.",
};

// The GitHub widget's calendar is fetched fresh on every visit, so the page renders per
// request. Declared here too so it stays dynamic (and the build shows it) with or without a token.
export const dynamic = "force-dynamic";

interface MonkeytypeSlotProps {
  app: PhoneApp;
  slot: GridSlot;
}

/**
 * Server component. Only the `MonkeytypeAppData` view model reaches the client component:
 * the ApeKey and the raw upstream payloads stay in `fetchMonkeytypeApp`.
 */
async function MonkeytypeSlot({ app, slot }: MonkeytypeSlotProps) {
  const data = await fetchMonkeytypeApp();
  return <MonkeytypeApp app={app} slot={slot} data={data} />;
}

function renderSlot(slot: GridSlot) {
  const { apps, socialFolder, weather, spotify } = PHONE_SCREEN;
  if (slot.id === "weather") return <WeatherWidget key={slot.id} placeholder={weather} slot={slot} />;
  if (slot.id === SPOTIFY_SLOT_ID) return <SpotifyWidget key={slot.id} placeholder={spotify} slot={slot} />;
  if (slot.id === GITHUB_SLOT_ID) return <GithubWidget key={slot.id} slot={slot} />;
  if (slot.id === SOCIAL_SLOT_ID) return <SocialFolder key={slot.id} folder={socialFolder} linkedin={LINKEDIN_PROFILE} discord={DISCORD_PROFILE} instagram={INSTAGRAM_PROFILE} />;
  const app = apps.find((a) => a.id === slot.id);
  if (!app) throw new PhoneDataError(`No content for slot "${slot.id}"`);
  if (slot.id === NOTES_SLOT_ID) return <NotesApp key={slot.id} app={app} slot={slot} />;
  if (slot.id === MYBJJ_SLOT_ID) return <MyBjjApp key={slot.id} app={app} slot={slot} />;
  if (slot.id === MONKEYTYPE_SLOT_ID) {
    // The fetch never rejects, but it can be slow: stream the page with the closed icon meanwhile.
    return (
      <Suspense key={slot.id} fallback={<AppIcon app={app} slot={slot} />}>
        <MonkeytypeSlot app={app} slot={slot} />
      </Suspense>
    );
  }
  return <AppIcon key={slot.id} app={app} slot={slot} />;
}

export default function HomePage() {
  const { dock } = PHONE_SCREEN;
  return (
    // The root layout adds nav, footer and a width-limited container; a fixed
    // full-viewport layer keeps this route's background intact. It scrolls: the page is long.
    <div className={chrome.layer} style={{ background: PAGE_BG }}>
      <div className={chrome.page}>
        <PhoneSidebar name={PHONE_NAME} links={buildSidebarLinks()} />
        <main className={chrome.main}>
          {/* `.stage` scopes the "tap around" shake (phone.module.css) and this route's cursor colour. */}
          <section
            aria-label="Home screen"
            className={`${chrome.hero} ${styles.stage}`}
            style={{ "--phone-height": `${FRAME.height}px` } as CSSProperties}
          >
            <WeatherProvider>
              {/* Inter is scoped to the phone alone: the rest of the page is Geist. */}
              <div className={`${chrome.phoneColumn} ${inter.className}`} style={{ width: FRAME.width }}>
                <PhoneFrame id={PHONE_ANCHOR_ID}>
                  <StatusBar />
                  {/* First in the phone, so it is the first stop for the keyboard; its z-index puts it in front. */}
                  <LockScreen />
                  {HOME_SLOTS.map(renderSlot)}
                  <SearchPill />
                  <Dock apps={dock} />
                  <ClaudeApp />
                  <SafariApp />
                  <MapsApp mapsApiKey={getGoogleMapsApiKey()} mapId={getGoogleMapsMapId()} />
                  <TapDim />
                  <TapTargets skipIds={[SOCIAL_SLOT_ID, SPOTIFY_SLOT_ID, GITHUB_SLOT_ID, NOTES_SLOT_ID, MYBJJ_SLOT_ID, MONKEYTYPE_SLOT_ID, CLAUDE_TAP_ID, SAFARI_TAP_ID, MAPS_TAP_ID]} />
                </PhoneFrame>
              </div>
            </WeatherProvider>
            <PhoneInfoColumn paragraphs={PHONE_PARAGRAPHS} socials={PHONE_SOCIALS} />
          </section>
        </main>
      </div>
    </div>
  );
}
