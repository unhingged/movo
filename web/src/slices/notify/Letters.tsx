import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { LetterSample } from '../../api/types';
import { Field, Load, Seg, Sheet } from '../../kit';

/** Every email movo sends, with made-up names. */
export function LettersSheet({ onClose }: { onClose: () => void }) {
  const letters = useQuery({ queryKey: ['notify', 'letters'], queryFn: () => api<LetterSample[]>('GET', '/email/letters') }), [id, setId] = useState(''), [as, setAs] = useState<'look' | 'text'>('look'), [tall, setTall] = useState(520);
  return (
    <Sheet title="The emails" size="l" cancel="Close" onClose={onClose}>
      <Load of={letters}>{(all) => {
        const now = all.find((l) => l.id === id) ?? all[0]!;
        return (
          <>
            <div className="no-bar">
              <Field label="Which one" value={now.id} onChange={setId} options={all.map((l) => [l.id, l.name])} />
              <Seg label="Version" items={[['look', 'Designed'], ['text', 'Plain text']]} value={as} onChange={setAs} />
            </div>
            <p className="no-subject"><small>Subject</small><b>{now.subject}</b></p>
            <div className="no-paper">
              {as === 'text' ? <pre className="no-text" tabIndex={0} role="region" aria-label="Plain text">{now.text}</pre>
                // Nothing in a letter may run or lead away from here. The same origin is only for measuring how tall it is
                : <iframe key={now.id} title={now.name} sandbox="allow-same-origin" srcDoc={now.html.replace('</head>', '<style>body:not(#a),body:not(#a)>table{background:none!important}</style></head>')} style={{ height: tall }} onLoad={(e) => setTall(e.currentTarget.contentDocument?.body.offsetHeight ?? 520)} />}
            </div>
          </>
        );
      }}</Load>
    </Sheet>
  );
}
