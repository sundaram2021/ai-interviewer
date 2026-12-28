// Debounce brief clicks and learn the room level between words. Captions
// provide a second activity signal on devices with very quiet input.
export function speechGate(lastWord: () => number) {
  const start = Date.now();
  let floor = 0.0006;
  let peak = 0;
  let consecutive = 0;
  let lastSound = 0;
  return (level: number) => {
    const now = Date.now();
    const word = lastWord();
    if (word >= start) lastSound = Math.max(lastSound, word);
    // A fan can be louder than the quiet-mic threshold. Learn its level
    // during the quieter gaps following a louder syllable.
    peak = Math.max(level, peak * 0.98);
    const threshold = Math.max(
      0.0018,
      Math.min(0.035, floor * 2.8),
      Math.min(0.014, peak * 0.16)
    );
    const above = level > threshold;
    if (!above) floor = 0.93 * floor + 0.07 * level;
    consecutive = above ? consecutive + 1 : 0;
    if (consecutive >= 2 || (above && lastSound)) lastSound = now;
    return {
      started: !!lastSound,
      talking: !!lastSound && now - lastSound < 160,
      finished: !!lastSound && now - start >= 1200 && now - lastSound >= 1150,
    };
  };
}
