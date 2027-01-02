import type { Standing } from '@/api/types';

/** Whether somebody here has to answer for this title: it waits for a yes, or nothing goes on by itself. Only whoever runs movo can. */
export const asks = (s: Standing, boss: boolean) => boss && s.kind === 'onTheWay' && (!!s.stuck || s.state === 'asked' || s.state === 'nothing');
