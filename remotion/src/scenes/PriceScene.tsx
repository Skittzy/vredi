import React from 'react';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { Headline, Kicker, Reveal } from '../components/Text';
import { ResultMock } from '../mockups/ResultMock';
import { FeatureLayout } from './FeatureLayout';

// Price basis order from the README: local market, foreign market, web estimate, AI-only, or no price.
const BASIS = ['Local listings', 'Foreign listings', 'Web estimate', 'AI-only', 'No price'];

export const PriceScene: React.FC = () => {
  const { at, enter } = useVO('price');
  const listings = at('pazar3');
  const basis = enter(at('where'));
  const thin = enter(at('thin'));
  return (
    <FeatureLayout
      phoneIn={enter(-0.4)}
      phone={
        <ResultMock
          card={enter(at('then'))}
          rows={[enter(listings), enter(listings + 0.35), enter(listings + 0.7)]}
          reject={enter(at('throws') + 0.4)}
        />
      }
    >
      <Reveal p={enter(at('then'))}><Kicker>03 · A price with receipts</Kicker></Reveal>
      <Reveal p={enter(at('checks'))}><Headline>Real listings.<br />Mismatches out.</Headline></Reveal>
      <Reveal p={basis}>
        <div style={{ fontFamily, fontSize: 22, fontWeight: 800, letterSpacing: 3, color: C.muted, textTransform: 'uppercase', marginBottom: 14 }}>Every price shows its basis</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, maxWidth: 820 }}>
          {BASIS.map((b, i) => {
            const on = i === 0 && thin < 0.5;
            const warn = i >= 2 && thin > 0.5;
            return (
              <div key={b} style={{
                fontFamily, fontSize: 25, fontWeight: 700, padding: '12px 20px', borderRadius: 999,
                background: on ? C.ink : warn ? '#FBE3DE' : C.surface, color: on ? '#fff' : warn ? C.error : C.ink,
              }}>{b}</div>
            );
          })}
        </div>
      </Reveal>
      <Reveal p={thin}>
        <div style={{ fontFamily, fontSize: 28, fontWeight: 600, color: C.ink, lineHeight: 1.4, maxWidth: 760 }}>
          Thin evidence? A wider range, a clear label, or no price at all.
        </div>
      </Reveal>
      <div style={{ position: 'absolute', left: 1080, top: 900, width: 420, textAlign: 'center', fontFamily, fontSize: 18, fontWeight: 700, color: C.muted }}>
        Illustrative example · not a real valuation
      </div>
    </FeatureLayout>
  );
};
