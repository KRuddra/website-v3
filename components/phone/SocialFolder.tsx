"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, RefObject, TransitionEvent } from "react";
import { isDismissKey, isExternalHref, trapTab } from "@/lib/folderDialog";
import {
  APP_ICON,
  FOLDER,
  FOLDER_OVERLAY,
  LABEL,
  MINI_ICON,
  folderItemRect,
  folderMiniIconPosition,
  folderPanelRect,
  folderTransformOrigin,
  SOCIAL_SLOT_ID,
  getSlot,
  slotContentRect,
  slotLabelBaseline,
  slotRect,
  topForBaseline,
} from "@/lib/phoneLayout";
import { DISCORD_PROFILE } from "@/lib/discordProfile";
import { INSTAGRAM_PROFILE } from "@/lib/instagramProfile";
import type { DiscordPresence, DiscordProfileStatic } from "@/types/discord";
import type { InstagramProfile } from "@/types/instagram";
import type { AppScreenId, LinkedinProfile, PhoneSocialApp, PhoneSocialFolder, Rect } from "@/types/phone";
import { DiscordScreen } from "./discord/DiscordScreen";
import { InstagramScreen } from "./instagram/InstagramScreen";
import { LinkedInScreen } from "./linkedin/LinkedInScreen";
import { PhoneIcon } from "./PhoneIcon";
import { PhoneLabel } from "./PhoneLabel";
import { rectStyle } from "./rectStyle";
import { useDiscordPresence } from "./useDiscordPresence";
import styles from "./phone.module.css";

type Phase = "closed" | "opening" | "open" | "closing";

interface SocialFolderProps {
  folder: PhoneSocialFolder;
  linkedin: LinkedinProfile;
  discord?: DiscordProfileStatic;
  instagram?: InstagramProfile;
}

type OpenerRegistry = Partial<Record<AppScreenId, HTMLButtonElement | null>>;

const FOCUSABLE_SELECTOR = "a[href], button";
const { motion } = FOLDER_OVERLAY;

function isShown(phase: Phase): boolean {
  return phase === "opening" || phase === "open";
}

export function SocialFolder({ folder, linkedin, discord = DISCORD_PROFILE, instagram = INSTAGRAM_PROFILE }: SocialFolderProps) {
  const [phase, setPhase] = useState<Phase>("closed");
  const [openScreen, setOpenScreen] = useState<AppScreenId | null>(null);
  const openers = useRef<OpenerRegistry>({});
  const returnFocusRef = useRef<AppScreenId | null>(null);
  // Fetched once when the folder opens so the Discord screen has data when tapped; live only while it is open.
  const presence = useDiscordPresence(openScreen === "discord", phase !== "closed");
  const tileRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const slot = getSlot(SOCIAL_SLOT_ID);
  const block = slotRect(slot);
  const tile = slotContentRect(slot);
  const mounted = phase !== "closed";

  const open = useCallback(() => setPhase("opening"), []);
  const close = useCallback(() => {
    setPhase("closing");
    setOpenScreen(null);
    tileRef.current?.focus();
  }, []);
  const registerOpener = useCallback((id: AppScreenId, el: HTMLButtonElement | null) => {
    openers.current[id] = el;
  }, []);
  const openAppScreen = useCallback((id: AppScreenId) => setOpenScreen(id), []);
  const closeAppScreen = useCallback(() => {
    returnFocusRef.current = openScreen;
    setOpenScreen(null);
  }, [openScreen]);

  // Back from an app screen returns focus to its icon in the folder, once the folder is interactive again.
  useEffect(() => {
    if (openScreen !== null || returnFocusRef.current === null) return;
    const id = returnFocusRef.current;
    returnFocusRef.current = null;
    openers.current[id]?.focus();
  }, [openScreen]);

  // Move focus in, then start the open transition one frame after mounting so it has a start state.
  useEffect(() => {
    if (phase !== "opening") return;
    const first = folderFocusables(dialogRef.current)[0];
    (first ?? dialogRef.current)?.focus();
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setPhase("open"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [phase]);

  // Unmount after the close transition; the timer covers a transition that never fires.
  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("closed"), motion.closeMs + 60);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Escape closes; Tab and Shift+Tab stay inside the dialog. A press or a focus
  // move anywhere outside the dialog also closes it, so it never sits open
  // behind an interaction with the rest of the page. While an app screen
  // is open it owns the keyboard, so the keys are left to it.
  useEffect(() => {
    if (!isShown(phase)) return;
    function onKeyDown(event: KeyboardEvent) {
      if (openScreen !== null) return;
      if (isDismissKey(event.key)) {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "Tab") trapTab(event, dialogRef.current, FOCUSABLE_SELECTOR, isInsideAppScreen);
    }
    function onOutside(event: Event) {
      const target = event.target;
      if (target instanceof Node && dialogRef.current?.contains(target)) return;
      close();
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [phase, close, openScreen]);

  return (
    <>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <ClosedTile folder={folder} />
        <PhoneLabel centerX={tile.x + tile.width / 2} baseline={slotLabelBaseline(slot)}>
          {folder.label}
        </PhoneLabel>
      </div>
      <button
        ref={tileRef}
        type="button"
        aria-label={`${folder.title} folder`}
        aria-haspopup="dialog"
        aria-expanded={isShown(phase)}
        className={`${styles.tap} ${styles.tapButton}`}
        data-tap-id={SOCIAL_SLOT_ID}
        onClick={open}
        style={
          {
            ...rectStyle(block),
            "--tile-x": `${tile.x - block.x}px`,
            "--tile-y": `${tile.y - block.y}px`,
            "--tile-size": `${tile.width}px`,
            "--tile-radius": `${FOLDER.radius}px`,
          } as CSSProperties
        }
      />
      {mounted && (
        <FolderOverlay
          folder={folder}
          phase={phase}
          dialogRef={dialogRef}
          titleId={titleId}
          tile={tile}
          linkedin={linkedin}
          discord={discord}
          instagram={instagram}
          presence={presence}
          openScreen={openScreen}
          onRegisterOpener={registerOpener}
          onOpenScreen={openAppScreen}
          onCloseScreen={closeAppScreen}
          onClose={close}
          onClosed={() => setPhase("closed")}
        />
      )}
    </>
  );
}

const isInsideAppScreen = (el: HTMLElement): boolean =>
  el.closest("[data-linkedin-screen], [data-discord-screen], [data-instagram-screen]") !== null;

/** The folder's own links and buttons; the app screens inside the dialog manage their own. */
function folderFocusables(dialog: HTMLElement | null): HTMLElement[] {
  if (!dialog) return [];
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => !isInsideAppScreen(el));
}

function ClosedTile({ folder }: { folder: PhoneSocialFolder }) {
  const tile = slotContentRect(getSlot(SOCIAL_SLOT_ID));
  return (
    <div className={styles.glass} style={{ ...rectStyle(tile), borderRadius: FOLDER.radius }}>
      <span className={styles.glassRim} />
      {folder.apps.map((a, i) => (
        <PhoneIcon
          key={a.id}
          src={a.icon}
          alt=""
          style={{ ...rectStyle(folderMiniIconPosition(i)), borderRadius: MINI_ICON.radius }}
        />
      ))}
    </div>
  );
}

interface FolderOverlayProps {
  folder: PhoneSocialFolder;
  phase: Phase;
  dialogRef: RefObject<HTMLDivElement | null>;
  titleId: string;
  tile: Rect;
  linkedin: LinkedinProfile;
  discord: DiscordProfileStatic;
  instagram: InstagramProfile;
  presence: DiscordPresence;
  openScreen: AppScreenId | null;
  onRegisterOpener: (id: AppScreenId, el: HTMLButtonElement | null) => void;
  onOpenScreen: (id: AppScreenId) => void;
  onCloseScreen: () => void;
  onClose: () => void;
  onClosed: () => void;
}

/** Dim, blurred backdrop plus a glass panel, drawn inside the phone screen (not the top layer). */
function FolderOverlay({
  folder,
  phase,
  dialogRef,
  titleId,
  tile,
  linkedin,
  discord,
  instagram,
  presence,
  openScreen,
  onRegisterOpener,
  onOpenScreen,
  onCloseScreen,
  onClose,
  onClosed,
}: FolderOverlayProps) {
  const screenOpen = openScreen !== null;
  const panel = folderPanelRect(folder.apps.length);
  const origin = folderTransformOrigin(tile, panel);
  const { title, backdropColor, backdropBlur, panelBlur, openEasing, closeEasing } = FOLDER_OVERLAY;
  const cssVars = {
    "--overlay-z": FOLDER_OVERLAY.overlayZIndex,
    "--backdrop-color": backdropColor,
    "--backdrop-blur": `${backdropBlur}px`,
    "--panel-blur": `${panelBlur}px`,
    "--open-ms": `${motion.openMs}ms`,
    "--close-ms": `${motion.closeMs}ms`,
    "--reduced-ms": `${motion.reducedMs}ms`,
    "--title-delay": `${motion.titleDelayMs}ms`,
    "--title-ms": `${motion.titleMs}ms`,
    "--start-scale": motion.startScale,
    "--open-ease": openEasing,
    "--close-ease": closeEasing,
  } as CSSProperties;

  function onBackdropTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (phase === "closing" && event.propertyName === "opacity") onClosed();
  }

  return (
    <div
      ref={dialogRef}
      // Announced as a dialog only while shown, not during the closing fade
      // when focus is already back on the tile.
      role={isShown(phase) ? "dialog" : undefined}
      aria-modal={isShown(phase) ? true : undefined}
      aria-hidden={isShown(phase) ? undefined : true}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={styles.folderOverlay}
      data-phase={phase}
      data-folder-overlay=""
      style={cssVars}
    >
      <div
        className={styles.folderBackdrop}
        inert={screenOpen}
        onClick={onClose}
        onTransitionEnd={onBackdropTransitionEnd}
      />
      <h2
        id={titleId}
        inert={screenOpen}
        className={styles.folderTitle}
        style={{
          left: panel.x,
          width: panel.width,
          top: topForBaseline(title.baseline, title.fontSize, title.lineHeight),
          fontSize: title.fontSize,
          lineHeight: `${title.lineHeight}px`,
          fontWeight: title.weight,
          letterSpacing: title.letterSpacing,
        }}
      >
        {folder.title}
      </h2>
      <div
        className={styles.folderPanel}
        inert={screenOpen}
        style={{
          ...rectStyle(panel),
          borderRadius: FOLDER_OVERLAY.panel.radius,
          transformOrigin: `${origin.x}px ${origin.y}px`,
        }}
      >
        <span className={styles.glassStrongRim} aria-hidden="true" />
        {folder.apps.map((app, i) => (
          <FolderItem key={app.id} app={app} index={i} onRegisterOpener={onRegisterOpener} onOpenScreen={onOpenScreen} />
        ))}
      </div>
      <LinkedInScreen
        open={openScreen === "linkedin"}
        profile={linkedin}
        originIndex={folder.apps.findIndex((a) => a.screen === "linkedin")}
        onBack={onCloseScreen}
      />
      <DiscordScreen
        open={openScreen === "discord"}
        profile={discord}
        presence={presence}
        originIndex={folder.apps.findIndex((a) => a.screen === "discord")}
        onBack={onCloseScreen}
      />
      <InstagramScreen
        open={openScreen === "instagram"}
        profile={instagram}
        originIndex={folder.apps.findIndex((a) => a.screen === "instagram")}
        onBack={onCloseScreen}
      />
    </div>
  );
}

interface FolderItemProps {
  app: PhoneSocialApp;
  index: number;
  onRegisterOpener: (id: AppScreenId, el: HTMLButtonElement | null) => void;
  onOpenScreen: (id: AppScreenId) => void;
}

/** A button when the app opens an in-phone screen, a link when it has an href; otherwise a look-alike that is not interactive. */
function FolderItem({ app, index, onRegisterOpener, onOpenScreen }: FolderItemProps) {
  const box = rectStyle(folderItemRect(index));
  const content = (
    <>
      <PhoneIcon
        src={app.icon}
        alt=""
        style={{
          left: (FOLDER_OVERLAY.labelWidth - APP_ICON.size) / 2,
          top: 0,
          width: APP_ICON.size,
          height: APP_ICON.size,
          borderRadius: APP_ICON.radius,
        }}
      />
      <span
        className={styles.folderItemLabel}
        style={{
          top: topForBaseline(LABEL.baselineOffset, LABEL.fontSize, LABEL.lineHeight),
          fontSize: LABEL.fontSize,
          lineHeight: `${LABEL.lineHeight}px`,
          fontWeight: LABEL.weight,
        }}
      >
        {app.name}
      </span>
    </>
  );
  const screen = app.screen;
  if (screen) {
    return (
      <button
        ref={(el) => onRegisterOpener(screen, el)}
        type="button"
        aria-haspopup="dialog"
        className={`${styles.folderItem} ${styles.folderItemButton}`}
        style={box}
        onClick={() => onOpenScreen(screen)}
      >
        {content}
      </button>
    );
  }
  if (!app.href) {
    return (
      <span className={styles.folderItem} style={box}>
        {content}
      </span>
    );
  }
  const external = isExternalHref(app.href);
  return (
    <a
      className={styles.folderItem}
      style={box}
      href={app.href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {content}
    </a>
  );
}
