import type { DogId } from "@/lib/theme/dogs";

/**
 * Landmarks in each pup's 256×256 head art, in the art's own pixels (the
 * Play tab draws the head layer at this size and scales it up as a whole).
 */
export type PupArt = {
  /** Just under the left eye (as you look at it): where a tear wells up. */
  eye: [number, number];
  /** Top of the head in the middle; hearts float up from just behind it. */
  head: number;
  /** Right edge of the jaw (art row ≈168), where the speech bubble's tail points. */
  cheek: number;
  /** Lowest row of the art (chin, ears or cape), so the sheet clears it. */
  chin: number;
};

const ART: Record<DogId, PupArt> = {
  golden: { eye: [104, 123], head: 62, cheek: 155, chin: 173 },
  shiba: { eye: [104, 119], head: 66, cheek: 168, chin: 191 },
  pug: { eye: [97, 157], head: 95, cheek: 179, chin: 203 },
  beagle: { eye: [98, 126], head: 45, cheek: 182, chin: 193 },
  poodle: { eye: [98, 131], head: 57, cheek: 187, chin: 230 },
  pomeranian: { eye: [104, 124], head: 46, cheek: 176, chin: 191 },
  husky: { eye: [94, 148], head: 72, cheek: 203, chin: 213 },
  corgi: { eye: [94, 128], head: 50, cheek: 202, chin: 203 },
  royal: { eye: [93, 145], head: 37, cheek: 183, chin: 209 },
  hero: { eye: [81, 128], head: 60, cheek: 249, chin: 205 },
  galaxy: { eye: [103, 129], head: 53, cheek: 172, chin: 221 },
  party: { eye: [104, 128], head: 23, cheek: 205, chin: 194 },
  bee: { eye: [93, 88], head: 43, cheek: 206, chin: 221 },
};

export function pupArt(dogId: DogId): PupArt {
  return ART[dogId] ?? ART.golden;
}
