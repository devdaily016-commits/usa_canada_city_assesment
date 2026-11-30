/**
 * A suggestion score is a weighted sum of up to three signals, each from 0 to 1:
 *
 * - text: how much of the name has been typed, from 0.5 up to 1 for an exact match
 * - size: population on a logarithmic scale
 * - distance: falls off smoothly with distance from the caller
 *
 * The weights of each variant add up to 1, so the score stays within 0 and 1.
 */
export const SCORING = {
  withLocation: { text: 0.4, size: 0.2, distance: 0.4 },
  withoutLocation: { text: 0.65, size: 0.35, distance: 0 },
  /** At this distance the distance signal has dropped to 37% (1/e). */
  distanceDecayKm: 800,
  /** Size signal is 0 at the suggestion threshold and 1 from this population. */
  largestPopulation: 10_000_000,
} as const;

/** Only cities with more residents than this are suggested. */
export const MINIMUM_POPULATION_EXCLUSIVE = 5_000;

export const MAX_SUGGESTIONS = 10;
