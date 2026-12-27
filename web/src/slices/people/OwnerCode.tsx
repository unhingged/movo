import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, problem } from '../../api/client';
import { Button, copyText, Field, Note, StepBody, useToast } from '../../kit';
import { useSetup } from './api';

const SHOW = 'docker logs movo';

/** From a container movo can't tell whether somebody sits at its computer, so it asks there too. */
export function CodeField({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string }) {
  const docker = useSetup().data?.on === 'docker', toast = useToast();
  return (
    <>
      <Field label="Code from movo's window" value={value} onChange={onChange} auto="one-time-code" hint="ABCD-2345" error={error} autoFocus help={`Only whoever started movo can see this code.${docker ? '' : " It's in the window movo runs in."}`} />
      {docker && (
        <div className="su-show">
          <p className="soft">To see it, open the Terminal app on the computer movo runs on, or PowerShell on Windows. Type this there. The code is in the last lines.</p>
          <code className="mono su-cmd">{SHOW}</code>
          <Button icon="copy" onClick={() => void copyText(SHOW).then((ok) => toast(ok ? 'Copied' : "This browser didn't copy it. Select it and copy."))}>Copy the command</Button>
        </div>
      )}
    </>
  );
}

/** Before a backup may take over a new server, from another device. onCode gets the right code once. */
export function OwnerCode({ onCode }: { onCode: (code: string) => void }) {
  const id = useId(), [code, setCode] = useState('');
  const check = useMutation({ mutationFn: () => api('POST', '/setup/code', { code }), onSuccess: () => onCode(code) });
  return (
    <StepBody title="Restore a backup" main={{ label: 'Continue', submit: id, busy: check.isPending, disabled: !code.trim() }}>
      <form id={id} noValidate onSubmit={(e) => { e.preventDefault(); if (code.trim() && !check.isPending) check.mutate(); }}>
        {problem(check.error) && <Note tone="fail" title={problem(check.error)} />}
        <CodeField value={code} onChange={setCode} error={problem(check.error, 'code')} />
      </form>
    </StepBody>
  );
}
