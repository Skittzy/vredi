import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import script from './voiceover.json';
import timing from './timing.json';

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

// Palette from mobile/src/styles.ts
export const C = {
  night: '#071713',
  deep: '#0D2A23',
  canvas: '#F5F4EE',
  surface: '#ECEAE2',
  surfaceStrong: '#E2E0D6',
  ink: '#123A31',
  teal: '#007F6E',
  muted: '#66766F',
  line: '#D5D5CC',
  lime: '#D7FF42',
  mint: '#D8F4E8',
  sage: '#DDE7DD',
  coral: '#F36D59',
  error: '#A23B34',
  paleText: '#C4D2CC',
};

export type StoryAct = 'hook' | 'problem' | 'turn' | 'journey' | 'resolution';
export type SceneId = 'hook' | 'problem' | 'turn' | 'snap' | 'ask' | 'price' | 'route' | 'closing';

// Scene length is driven by the voiceover: lead-in + speech + crossfade, plus a
// short beat where a scene needs one. Regenerate audio with `npm run voiceover`.
export const LEAD = 0.4;
export const CROSSFADE = 0.5;
const EXTRA: Partial<Record<SceneId, number>> = { hook: 0.6, turn: 0.6, closing: 2.6 };

export type Word = { text: string; start: number; end: number };
type Timing = Record<string, { duration: number; words: Word[] }>;

const normalize = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, '');

// Edge TTS word boundaries drop punctuation; re-attach it from the script for captions.
const alignWords = (text: string, words: Word[]): Word[] => {
  const tokens = text.split(/\s+/);
  let cursor = 0;
  return words.map((w) => {
    const target = normalize(w.text);
    for (let i = cursor; i < tokens.length; i++) {
      if (normalize(tokens[i]).startsWith(target)) {
        cursor = i + 1;
        return { ...w, text: tokens[i] };
      }
    }
    return w;
  });
};

export type Scene = {
  id: SceneId;
  act: StoryAct;
  text: string;
  from: number;
  durationInFrames: number;
  words: Word[];
};

const timed = timing as Timing;
let cursor = 0;
export const SCENES: Scene[] = script.scenes.map((s) => {
  const id = s.id as SceneId;
  const seconds = LEAD + timed[id].duration + CROSSFADE + (EXTRA[id] ?? 0);
  const scene: Scene = {
    id,
    act: s.act as StoryAct,
    text: s.text,
    from: cursor,
    durationInFrames: Math.round(seconds * FPS),
    words: alignWords(s.text, timed[id].words),
  };
  cursor += scene.durationInFrames - Math.round(CROSSFADE * FPS);
  return scene;
});

export const TOTAL_FRAMES = cursor + Math.round(CROSSFADE * FPS);
export const sceneById = (id: SceneId) => SCENES.find((s) => s.id === id)!;

/** Narration clock for a scene: `at('word')` gives the second a word is spoken. */
export const useVO = (id: SceneId) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { words } = sceneById(id);
  const t = frame / fps - LEAD;
  const at = (needle: string, nth = 0) => {
    const n = normalize(needle);
    const exact = words.filter((w) => normalize(w.text) === n);
    const hits = exact.length ? exact : words.filter((w) => normalize(w.text).startsWith(n));
    return (hits[nth] ?? hits[hits.length - 1])?.start ?? 0;
  };
  const enter = (time: number, damping = 15) =>
    spring({ frame: frame - Math.round((time + LEAD) * fps), fps, config: { damping, mass: 0.8 } });
  return { frame, fps, t, at, enter, words };
};
