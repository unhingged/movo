import { Slot, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { useFolders } from './api';
import { FolderGroup } from './FolderEdit';
import './catalogue.css';

export default function FoldersStep({ onDone }: SetupStepProps) {
  return (
    <StepBody title="Where are your movies and series?" text="movo reads the names and sizes of your files. It doesn't move, rename or change anything." main={{ label: 'Read my folders', disabled: !useFolders().data?.length, onClick: onDone }}>
      <FolderGroup setup />
      <Slot name="setup-places" />
    </StepBody>
  );
}
