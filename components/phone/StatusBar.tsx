import { STATUS, STATUS_Z_INDEX, topForBaseline } from "@/lib/phoneLayout";
import { StatusClock } from "./StatusClock";
import styles from "./phone.module.css";

const LINE_HEIGHT = 14;

interface StatusTextProps {
  x: number;
  baseline: number;
  fontSize: number;
  weight: number;
  letterSpacing: number;
  children: string;
  /** Keep white ink: the text sits on the green battery, not on the screen. */
  onBattery?: boolean;
}

function StatusText({ x, baseline, fontSize, weight, letterSpacing, children, onBattery }: StatusTextProps) {
  return (
    <span
      className={`${styles.screenText} ${styles.statusText}`}
      style={{
        left: x,
        top: topForBaseline(baseline, fontSize, LINE_HEIGHT),
        fontSize,
        fontWeight: weight,
        letterSpacing,
        lineHeight: `${LINE_HEIGHT}px`,
        ...(onBattery ? { color: "#fff" } : {}),
      }}
    >
      {children}
    </span>
  );
}

export function StatusBar() {
  const { battery } = STATUS;
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: STATUS_Z_INDEX, pointerEvents: "none" }}>
      <StatusClock />
      {STATUS.signalBars.map((bar) => (
        <div
          key={bar.x}
          className={styles.statusInk}
          style={{
            position: "absolute",
            left: bar.x,
            top: STATUS.signalBottom - bar.height,
            width: STATUS.signalBarWidth,
            height: bar.height,
            borderRadius: 1,
          }}
        />
      ))}
      <StatusText {...STATUS.fiveG}>5G</StatusText>
      <div
        style={{
          position: "absolute",
          left: battery.body.x,
          top: battery.body.y,
          width: battery.body.width,
          height: battery.body.height,
          borderRadius: battery.bodyRadius,
          background: `${STATUS.batteryGreen}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: battery.nub.x,
          top: battery.nub.y,
          width: battery.nub.width,
          height: battery.nub.height,
          borderRadius: "0 1px 1px 0",
          background: STATUS.batteryGreen,
        }}
      />
      <StatusText {...STATUS.batteryText} onBattery>100</StatusText>
    </div>
  );
}
