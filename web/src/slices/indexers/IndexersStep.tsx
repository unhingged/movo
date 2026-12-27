import type { SetupStepProps } from '../../slice';
import { Load, StepBody } from '../../kit';
import { useIndexers } from './api';
import { Lines, useSheets } from './List';
import './indexers.css';

export default function IndexersStep({ onDone, onSkip }: SetupStepProps) {
  const all = useIndexers(), { sheets, open } = useSheets(), some = !!all.data?.length;
  return (
    <StepBody title="Where should movo look?" text="An indexer is a site that lists what can be downloaded. movo asks all of yours at once and compares what they have." skip="Without one, movo can't find anything new." onSkip={some ? undefined : onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !some }}>
      <Load of={all}>{(l) => <Lines of={l} open={(x) => open({ is: 'edit', id: x.id })} add={() => open({ is: 'add' })} tryIt={() => open({ is: 'try' })} />}</Load>
      {sheets}
    </StepBody>
  );
}
