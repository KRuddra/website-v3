import type { BeltStripe, BjjBelt, BjjProfile } from "@/types/bjj";
import { BjjDataError } from "./bjjAcademies";

export const MAX_STRIPES = 4;

/** Geometry as percent of the black bar, measured from the reference screenshot. */
export const STRIPE_START = 12.6;
export const STRIPE_WIDTH = 9.2;
export const STRIPE_GAP = 3;

function assertStripes(belt: BjjBelt): void {
  if (!Number.isInteger(belt.stripes) || belt.stripes < 0 || belt.stripes > MAX_STRIPES) {
    throw new BjjDataError(`Belt stripes must be a whole number from 0 to ${MAX_STRIPES}, got ${belt.stripes}`);
  }
}

function assertAge(age: number): void {
  if (!Number.isInteger(age) || age < 0) throw new BjjDataError(`Age must be a non-negative whole number, got ${age}`);
}

/** Returns the profile unchanged once its name, age and belt check out. */
export function validateProfile(profile: BjjProfile): BjjProfile {
  if (profile.name.trim() === "") throw new BjjDataError("Profile name must not be empty");
  assertAge(profile.age);
  assertStripes(profile.belt);
  return profile;
}

/** Evenly spaced white stripes, the first at STRIPE_START, each STRIPE_WIDTH wide. */
export function beltStripes(count: number): BeltStripe[] {
  assertStripes({ color: "white", stripes: count });
  return Array.from({ length: count }, (_, i) => ({
    left: STRIPE_START + i * (STRIPE_WIDTH + STRIPE_GAP),
    width: STRIPE_WIDTH,
  }));
}

/** Screen-reader text for the belt, e.g. "White belt, 1 stripe". */
export function beltLabel(belt: BjjBelt): string {
  const color = belt.color.charAt(0).toUpperCase() + belt.color.slice(1);
  if (belt.stripes === 0) return `${color} belt`;
  return `${color} belt, ${belt.stripes} ${belt.stripes === 1 ? "stripe" : "stripes"}`;
}

/** The age is hand-updated: change it by hand on each birthday (it is not computed from a date). */
export const BJJ_PROFILE: BjjProfile = validateProfile({
  name: "Ruddra",
  age: 20,
  belt: { color: "white", stripes: 1 },
});
