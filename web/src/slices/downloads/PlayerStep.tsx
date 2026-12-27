import { StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { usePlayerOn } from './api';
import { PlayerRow } from './PlayerSheet';

export default function PlayerStep({ onDone, onSkip }: SetupStepProps) {
  const on = usePlayerOn();
  return (
    <StepBody title="Where do you watch?" text="movo opens a title in Jellyfin as soon as it's ready, and your household can sign in with the accounts it already has there." skip="Without it, movo can't open titles for you." onSkip={on ? undefined : onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !on }}>
      <PlayerRow />
    </StepBody>
  );
}
