import { StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useAnyApp } from './api';
import { AppList } from './Apps';

export default function AppsStep({ onDone, onSkip }: SetupStepProps) {
  const some = useAnyApp();
  return (
    <StepBody title="What should do the downloading?" text="movo decides what to get. A separate program does the downloading: qBittorrent for torrents, SABnzbd for Usenet." skip="Without one, approved requests wait." onSkip={some ? undefined : onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !some }}>
      <AppList />
    </StepBody>
  );
}
