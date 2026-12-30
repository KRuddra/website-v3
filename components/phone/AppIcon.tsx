import { APP_ICON, slotContentRect, slotLabelBaseline } from "@/lib/phoneLayout";
import type { GridSlot, PhoneApp } from "@/types/phone";
import { PhoneIcon } from "./PhoneIcon";
import { PhoneLabel } from "./PhoneLabel";
import { rectStyle } from "./rectStyle";

interface AppIconProps {
  app: PhoneApp;
  slot: GridSlot;
}

export function AppIcon({ app, slot }: AppIconProps) {
  const rect = slotContentRect(slot);
  return (
    <>
      <PhoneIcon
        src={app.icon}
        alt=""
        style={{ ...rectStyle(rect), borderRadius: APP_ICON.radius }}
      />
      <PhoneLabel centerX={rect.x + rect.width / 2} baseline={slotLabelBaseline(slot)}>
        {app.name}
      </PhoneLabel>
    </>
  );
}
