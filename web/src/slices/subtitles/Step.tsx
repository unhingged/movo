import { useState } from 'react';
import { Group, list, Load, many, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useSaveSettings, useSettings } from './api';
import { Switch } from './pieces';
import { SignIn } from './SignIn';
import { inOrder } from './words';

export default function Step({ onDone, onSkip }: SetupStepProps) {
  // Nothing starts for the titles from before until somebody goes on, so there is time to switch it off
  const [old, setOld] = useState(true), save = useSaveSettings();
  return (
    <Load of={useSettings()}>
      {(s) => {
        const on = s.service !== 'off', home = list(s.home.map((c) => inOrder(s.all).find((l) => l.code === c)?.name ?? c)), ask = on && s.oldCount > 0;
        return (
          <StepBody title={on ? 'movo finds subtitles now' : 'Should movo find subtitles?'} text={on ? `${home}, for every film and episode that arrives.` : "When a film arrives, movo looks for subtitles made for exactly that copy, and puts them next to it. It's free."} skip="You can turn it on later." onSkip={onSkip}
            main={{ label: 'Continue', busy: save.isPending, disabled: !on, onClick: () => (ask ? save.mutate({ old }, { onSuccess: onDone }) : onDone()) }}>
            <SignIn of={s} first />
            {ask && <Group><Switch title={`Also for the ${many(s.oldCount, 'title')} without any`} sub="A few every day, until all have them" on={old} onChange={setOld} /></Group>}
          </StepBody>
        );
      }}
    </Load>
  );
}
