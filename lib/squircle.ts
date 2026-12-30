/**
 * Squircle ("smooth corner") outline as an SVG path, the corner shape iOS and
 * Figma use: a circular arc in the middle of each corner with a curve easing
 * into the straight edges on either side.
 *
 * The maths follows Figma's corner-smoothing construction as implemented in
 * the MIT-licensed `figma-squircle` package (https://github.com/phamfoo/figma-squircle),
 * re-implemented here so the project needs no extra dependency.
 */

export class SquircleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SquircleError";
  }
}

export interface SquircleOptions {
  width: number;
  height: number;
  cornerRadius: number;
  /** 0 is a plain rounded rectangle, 1 is fully smoothed. iOS is about 0.6. */
  cornerSmoothing: number;
  /** Shift of the whole outline, for drawing one outline inside another. */
  offsetX?: number;
  offsetY?: number;
}

interface CornerParams {
  a: number;
  b: number;
  c: number;
  d: number;
  /** Distance along each edge that the corner occupies. */
  p: number;
  arc: number;
  radius: number;
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Trim float noise so the same input always prints the same path. */
const n = (value: number): string => String(Number(value.toFixed(4)));

function assertValid({ width, height, cornerRadius, cornerSmoothing }: SquircleOptions): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new SquircleError(`width and height must be positive, got ${width}x${height}`);
  }
  if (!Number.isFinite(cornerRadius) || cornerRadius < 0) {
    throw new SquircleError(`cornerRadius must be a finite number, zero or more, got ${cornerRadius}`);
  }
  if (!Number.isFinite(cornerSmoothing) || cornerSmoothing < 0 || cornerSmoothing > 1) {
    throw new SquircleError(`cornerSmoothing must be between 0 and 1, got ${cornerSmoothing}`);
  }
}

export function cornerParams(
  cornerRadius: number,
  cornerSmoothing: number,
  budget: number,
): CornerParams {
  const radius = Math.min(cornerRadius, budget);
  if (radius === 0) {
    return { a: 0, b: 0, c: 0, d: 0, p: 0, arc: 0, radius: 0 };
  }
  const smoothing = Math.min(cornerSmoothing, budget / radius - 1);
  const p = Math.min((1 + smoothing) * radius, budget);

  const arcMeasure = 90 * (1 - smoothing);
  const arc = Math.sin(toRadians(arcMeasure / 2)) * radius * Math.SQRT2;
  const angleAlpha = (90 - arcMeasure) / 2;
  const p3ToP4 = radius * Math.tan(toRadians(angleAlpha / 2));
  const angleBeta = 45 * smoothing;
  const c = p3ToP4 * Math.cos(toRadians(angleBeta));
  const d = c * Math.tan(toRadians(angleBeta));
  const b = (p - arc - c - d) / 3;
  const a = 2 * b;

  return { a, b, c, d, p, arc, radius };
}

function topRight({ a, b, c, d, arc, radius }: CornerParams): string {
  return [
    `c ${n(a)} 0 ${n(a + b)} 0 ${n(a + b + c)} ${n(d)}`,
    `a ${n(radius)} ${n(radius)} 0 0 1 ${n(arc)} ${n(arc)}`,
    `c ${n(d)} ${n(c)} ${n(d)} ${n(b + c)} ${n(d)} ${n(a + b + c)}`,
  ].join(" ");
}

function bottomRight({ a, b, c, d, arc, radius }: CornerParams): string {
  return [
    `c 0 ${n(a)} 0 ${n(a + b)} ${n(-d)} ${n(a + b + c)}`,
    `a ${n(radius)} ${n(radius)} 0 0 1 ${n(-arc)} ${n(arc)}`,
    `c ${n(-c)} ${n(d)} ${n(-(b + c))} ${n(d)} ${n(-(a + b + c))} ${n(d)}`,
  ].join(" ");
}

function bottomLeft({ a, b, c, d, arc, radius }: CornerParams): string {
  return [
    `c ${n(-a)} 0 ${n(-(a + b))} 0 ${n(-(a + b + c))} ${n(-d)}`,
    `a ${n(radius)} ${n(radius)} 0 0 1 ${n(-arc)} ${n(-arc)}`,
    `c ${n(-d)} ${n(-c)} ${n(-d)} ${n(-(b + c))} ${n(-d)} ${n(-(a + b + c))}`,
  ].join(" ");
}

function topLeft({ a, b, c, d, arc, radius }: CornerParams): string {
  return [
    `c 0 ${n(-a)} 0 ${n(-(a + b))} ${n(d)} ${n(-(a + b + c))}`,
    `a ${n(radius)} ${n(radius)} 0 0 1 ${n(arc)} ${n(-arc)}`,
    `c ${n(c)} ${n(-d)} ${n(b + c)} ${n(-d)} ${n(a + b + c)} ${n(-d)}`,
  ].join(" ");
}

/** A closed SVG path for a squircle of the given size, drawn clockwise. */
export function squirclePath(options: SquircleOptions): string {
  assertValid(options);
  const { width, height, cornerRadius, cornerSmoothing, offsetX = 0, offsetY = 0 } = options;
  const corner = cornerParams(cornerRadius, cornerSmoothing, Math.min(width, height) / 2);

  if (corner.radius === 0) {
    return `M ${n(offsetX)} ${n(offsetY)} h ${n(width)} v ${n(height)} h ${n(-width)} Z`;
  }

  return [
    `M ${n(offsetX + width - corner.p)} ${n(offsetY)}`,
    topRight(corner),
    `L ${n(offsetX + width)} ${n(offsetY + height - corner.p)}`,
    bottomRight(corner),
    `L ${n(offsetX + corner.p)} ${n(offsetY + height)}`,
    bottomLeft(corner),
    `L ${n(offsetX)} ${n(offsetY + corner.p)}`,
    topLeft(corner),
    "Z",
  ].join(" ");
}

/**
 * A ring between an outer squircle and one inset by `ringWidth` on every side.
 * Returns both outlines in one path; fill it with the even-odd rule.
 */
export function squircleRingPath(options: SquircleOptions, ringWidth: number): string {
  if (!(ringWidth > 0) || ringWidth * 2 >= Math.min(options.width, options.height)) {
    throw new SquircleError(`ringWidth ${ringWidth} does not fit inside the outline`);
  }
  const inner = squirclePath({
    ...options,
    width: options.width - ringWidth * 2,
    height: options.height - ringWidth * 2,
    cornerRadius: Math.max(options.cornerRadius - ringWidth, 0),
    offsetX: (options.offsetX ?? 0) + ringWidth,
    offsetY: (options.offsetY ?? 0) + ringWidth,
  });
  return `${squirclePath(options)} ${inner}`;
}
