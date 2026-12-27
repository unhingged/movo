import { useState } from 'react';
import { StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useReachable } from './api';
import { Ways } from './Ways';

export default function MessagesStep({ onDone, onSkip }: SetupStepProps) {
  const done = useReachable(), [open, setOpen] = useState<string | null>(null);
  return (
    <StepBody title="How should movo reach people?" text="When something is ready, when movo needs you, or when somebody forgot their password. Choose one or more. Each opens a list to follow." skip="Without it, nobody hears when something is ready, and you hand out new passwords yourself." onSkip={onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !done }}>
      <Ways open={open} onOpen={setOpen} />
    </StepBody>
  );
}
