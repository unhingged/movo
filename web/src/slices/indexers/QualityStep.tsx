import type { SetupStepProps } from '../../slice';
import { StepBody, useToast } from '../../kit';
import { useQuality, useQualityChange } from './api';
import { QualityBlock } from './Quality';

export default function QualityStep({ onDone }: SetupStepProps) {
  const q = useQuality().data, save = useQualityChange(), toast = useToast();
  // Saying yes to what is there already is a choice too
  const go = () => (q?.chosen ? onDone() : save.mutate({}, { onSuccess: onDone, onError: (e) => toast(e.message) }));
  return (
    <StepBody title="How good should it look?" text="movo picks each download by this. You can choose something else for a single title, and change it any time." main={{ label: 'Continue', onClick: go, busy: save.isPending, disabled: !q }}>
      <QualityBlock setup />
    </StepBody>
  );
}
