import type { DogId } from "@/lib/theme/dogs";

/**
 * Landmarks in each pup's 256×256 head art, in the art's own pixels (the
 * Play tab draws the head at native size, so these are CSS px in its box).
 */
export type PupArt = {
  /** Just under the left eye (as you look at it): where a tear wells up. */
  eye: [number, number];
  /** Highest point of the art under the speech bubble (ears, hats, crowns). */
  crown: number;
  /** Top of the head in the middle, where the bubble's tail points. */
  head: number;
};

const ART: Record<DogId, PupArt> = {
  golden: { eye: [104, 123], crown: 62, head: 62 },
  shiba: { eye: [104, 119], crown: 50, head: 66 },
  pug: { eye: [97, 157], crown: 56, head: 95 },
  beagle: { eye: [98, 126], crown: 45, head: 45 },
  poodle: { eye: [98, 131], crown: 50, head: 57 },
  pomeranian: { eye: [104, 124], crown: 42, head: 46 },
  husky: { eye: [94, 148], crown: 26, head: 72 },
  corgi: { eye: [94, 128], crown: 46, head: 50 },
  royal: { eye: [93, 145], crown: 37, head: 37 },
  hero: { eye: [81, 128], crown: 32, head: 60 },
  galaxy: { eye: [103, 129], crown: 52, head: 53 },
  party: { eye: [104, 128], crown: 23, head: 23 },
  bee: { eye: [93, 88], crown: 28, head: 43 },
};

export function pupArt(dogId: DogId): PupArt {
  return ART[dogId] ?? ART.golden;
}
