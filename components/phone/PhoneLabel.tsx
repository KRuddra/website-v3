import type { ReactNode } from "react";
import { LABEL, topForBaseline } from "@/lib/phoneLayout";
import styles from "./phone.module.css";

interface PhoneLabelProps {
  centerX: number;
  baseline: number;
  width?: number;
  children: ReactNode;
}

const LINE_HEIGHT = 11;

export function PhoneLabel({ centerX, baseline, width = 100, children }: PhoneLabelProps) {
  return (
    <div
      className={styles.screenText}
      style={{
        left: centerX - width / 2,
        top: topForBaseline(baseline, LABEL.fontSize, LINE_HEIGHT),
        width,
        textAlign: "center",
        fontSize: LABEL.fontSize,
        lineHeight: `${LINE_HEIGHT}px`,
        fontWeight: LABEL.weight,
      }}
    >
      {children}
    </div>
  );
}
