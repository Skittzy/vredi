import React from 'react';
import { useVO } from '../constants';
import { Body, Headline, Kicker, Reveal } from '../components/Text';
import { CameraMock } from '../mockups/CameraMock';
import { FeatureLayout } from './FeatureLayout';

export const SnapScene: React.FC = () => {
  const { at, enter, t } = useVO('snap');
  const tapTime = at('tap');
  const tap = Math.max(0, (t - tapTime) / 0.7);
  return (
    <FeatureLayout
      phoneIn={enter(-0.4)}
      phoneDark
      phone={<CameraMock tap={tap} select={enter(tapTime + 0.35)} focus={enter(at('object'))} sheet={enter(at('mean'))} />}
    >
      <Reveal p={enter(at('point'))}><Kicker>01 · Snap & select</Kicker></Reveal>
      <Reveal p={enter(at('point') + 0.15)}><Headline>Tap the item<br />you mean.</Headline></Reveal>
      <Reveal p={enter(at('vredi'))}><Body>Vredi analyses the object you selected, not the clutter around it.</Body></Reveal>
    </FeatureLayout>
  );
};
