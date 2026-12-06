import React from 'react';
import { C, SceneId, useVO } from '../constants';
import { fontFamily } from '../fonts';

const CHUNK = 7;

/** Karaoke caption showing the current chunk of narration, highlighting the spoken word. */
export const SyncedCaption: React.FC<{ scene: SceneId }> = ({ scene }) => {
  const { t, words } = useVO(scene);
  if (t < 0 || !words.length) return null;
  const current = Math.max(0, words.findIndex((w, i) => t < (words[i + 1]?.start ?? Infinity)));
  const endOfSpeech = words[words.length - 1].end + 0.3;
  if (t > endOfSpeech) return null;
  const chunkStart = Math.floor(current / CHUNK) * CHUNK;
  const chunk = words.slice(chunkStart, chunkStart + CHUNK);
  return (
    <div style={{ position: 'absolute', bottom: 40, left: 0, right: 0, display: 'flex', justifyContent: 'center', zIndex: 50 }}>
      <div style={{
        background: 'rgba(7,23,19,0.8)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '12px 26px',
        fontFamily, fontSize: 30, fontWeight: 600, letterSpacing: -0.2, whiteSpace: 'nowrap',
      }}>
        {chunk.map((w, i) => {
          const spoken = t >= w.start;
          const isCurrent = chunkStart + i === current && t <= w.end + 0.15;
          return (
            <span key={i} style={{ color: isCurrent ? C.lime : spoken ? '#FFFFFF' : 'rgba(255,255,255,0.4)', marginRight: 9 }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
