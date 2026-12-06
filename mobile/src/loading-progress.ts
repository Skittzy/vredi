const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** The first question should arrive in a believable band, not at one scripted percentage. */
export function questionPauseTarget(sample = Math.random()) {
  return 0.34 + clamp01(sample) * 0.12;
}

/** After an answer, keep moving forward while reserving the final fill for the real response. */
export function continuationFillTarget(current: number, sample = Math.random()) {
  return Math.max(current, 0.88 + clamp01(sample) * 0.06);
}
