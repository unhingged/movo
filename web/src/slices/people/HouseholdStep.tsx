import { useState } from 'react';
import { usePerson } from '../../api/me';
import { Button, Face, Group, Row, StepBody } from '../../kit';
import type { SetupStepProps } from '../../slice';
import { ROLE, useHousehold, useInvites, usePeople } from './api';
import { InviteSheet, works } from './Invite';

export default function HouseholdStep({ onDone, onSkip }: SetupStepProps) {
  const me = usePerson(), people = usePeople().data?.filter((p) => p.id !== me.id) ?? [], invites = useInvites().data ?? [], done = useHousehold(), [open, setOpen] = useState(false);
  return (
    <StepBody title="Who else lives here?" text="Everyone gets an account of their own, with a link or a code they scan. They can ask for movies, and you decide." skip="You can invite people any time." onSkip={onSkip} main={{ label: 'Continue', onClick: onDone, disabled: !done }}>
      {done && (
        <Group>
          {people.map((p) => <Row key={p.id} img={<Face of={p} />} title={p.name} sub={p.role} />)}
          {invites.map((i) => <Row key={i.id} icon="send" title={`Invite for ${ROLE[i.role].a}`} sub={`Not used yet. It works ${works(i).replace('once, ', '')}`} />)}
        </Group>
      )}
      <Button icon="plus" onClick={() => setOpen(true)}>{invites.length ? 'Invite somebody else' : 'Invite somebody'}</Button>
      {open && <InviteSheet onClose={() => setOpen(false)} />}
    </StepBody>
  );
}
