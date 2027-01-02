import { expect, test } from 'bun:test';
import { say, type Step } from './say';

const importing: Step = { state: 'importing', percent: 100, stuck: null, holdUntil: null, paused: false };

test('says how far a copy is, and what it always said when a server tells nothing', () => {
  expect(say({ ...importing, copy: { percent: 40, minutesLeft: 2 } }).text).toBe('Adding to the library, 40%');
  expect(say(importing).text).toBe('Adding to the library');
  // What holds it up is more important than how far it was
  expect(say({ ...importing, copy: { percent: 40, minutesLeft: 2 }, stuck: { code: 'space' } as Step['stuck'] }).text).toBe('Not enough space');
});
