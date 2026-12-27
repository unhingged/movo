import type { ReactNode } from 'react';
import { Button } from './controls';
import { Code, Icon } from './pieces';
import { useToast } from './talk';
import { copyText } from './text';

export interface GuideStep {
  title: string;
  text?: ReactNode;
  /** Where to do it: [what the button says, address]. */
  link?: [text: string, href: string];
  /** What to paste over there: [what it is, value]. */
  copy?: [label: string, value: string][];
  /** What to paste here: Fields, mostly. */
  children?: ReactNode;
  /** The number turns into a tick. */
  done?: boolean;
  /** Not its turn yet. */
  off?: boolean;
}

/** Setting up something outside movo: do this there, paste that here. */
export const Guide = ({ steps }: { steps: GuideStep[] }) => (
  <ol className="guide">
    {steps.map((s, i) => (
      <li key={s.title} data-k={`g${i}`} className={`${s.done ? 'done' : ''} ${s.off ? 'off' : ''}`}>
        <span className="n" aria-hidden="true">{s.done ? <Icon name="check" /> : i + 1}</span>
        <div>
          <h3>{s.title}{s.done && <span className="gone">, done</span>}</h3>
          {s.text && <p>{s.text}</p>}
          {s.link && <p><Button icon="open" href={s.link[1]}>{s.link[0]}</Button></p>}
          {s.copy?.map(([label, value]) => <CopyLine key={label} label={label} value={value} />)}
          {s.children}
        </div>
      </li>
    ))}
  </ol>
);

export function CopyLine({ label, value }: { label: string; value: string }) {
  const toast = useToast();
  return (
    <div className="copy">
      <small>{label}</small>
      <Code>{value}</Code>
      <Button icon="copy" label={`Copy ${label}`} onClick={() => void copyText(value).then((done) => toast(done ? 'Copied' : 'This browser didn\'t copy it. Select it and copy.'))}>Copy</Button>
    </div>
  );
}
