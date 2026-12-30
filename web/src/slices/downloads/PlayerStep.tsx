import { StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { usePlayerOn } from './api';
import { PlayerRow } from './PlayerSheet';

export default function PlayerStep({ onDone, onSkip }: SetupStepProps) {
  const on = usePlayerOn();
  return (
    <StepBody title="Do you use Jellyfin?" text="You don't need it, because movo plays films itself. If your household already uses it, new films show up there too, and people can sign in with the accounts they have." skip="Without it, you watch in movo." onSkip={on ? undefined : onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !on }}>
      <PlayerRow />
    </StepBody>
  );
}
