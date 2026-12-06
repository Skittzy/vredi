import React from 'react';
import { C, useVO } from '../constants';
import { Body, Headline, Kicker, Pill, Reveal } from '../components/Text';
import { QuestionMock } from '../mockups/QuestionMock';
import { FeatureLayout } from './FeatureLayout';

export const AskScene: React.FC = () => {
  const { at, enter } = useVO('ask');
  const sourced = at('sourced');
  return (
    <FeatureLayout
      phoneIn={enter(-0.4)}
      phone={<QuestionMock cards={[enter(sourced), enter(sourced + 0.3)]} confirm={enter(at('confirm'))} unknown={enter(at('know'), 10)} />}
    >
      <Reveal p={enter(at('not'))}><Kicker>02 · It asks, it doesn’t guess</Kicker></Reveal>
      <Reveal p={enter(at('it'))}><Headline>Unsure of the model?<br />It asks you.</Headline></Reveal>
      <Reveal p={enter(at('shows'))}><Body>Candidates come from web sources and are never accepted automatically.</Body></Reveal>
      <div style={{ display: 'flex', gap: 16 }}>
        <Reveal p={enter(at('most'))}><Pill bg={C.ink} color="#fff">At most 2 questions</Pill></Reveal>
        <Reveal p={enter(at('know'))}><Pill bg={C.lime}>“I don’t know” is an answer</Pill></Reveal>
      </div>
    </FeatureLayout>
  );
};
