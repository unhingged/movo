/** "22:24", as everywhere in movo */
export const time = (at: Date) => `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
export const ends = (seconds: number, now = new Date()) => time(new Date(now.getTime() + seconds * 1000));
