import { Group, Load, Row, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useHasScores, useScores } from './api';
import { OmdbGuide } from './OmdbGuide';

export default function ScoresStep({ onDone, onSkip }: SetupStepProps) {
  const has = useHasScores();
  return (
    <Load of={useScores()}>
      {() => (
        <StepBody title={has ? 'All three scores are on' : 'Do you want more scores?'} text={has ? 'IMDb, Rotten Tomatoes and Metacritic, on the page of every film and series.' : 'The page of a film or a series shows the score from IMDb by itself. For Rotten Tomatoes and Metacritic, movo needs a free key, one for the whole home.'} skip="IMDb is there anyway. You can add the others later, in Settings, Scores." onSkip={onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !has }}>
          {has ? <Group><Row icon="checkcircle" tone="ready" title="Rotten Tomatoes and Metacritic" sub="The key works" /></Group> : <OmdbGuide first />}
        </StepBody>
      )}
    </Load>
  );
}
