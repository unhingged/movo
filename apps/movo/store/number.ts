const BEGAN = Date.UTC(2026, 0, 1), MINUTE = 60_000;
/** Google takes nothing above this */
export const HIGHEST = 2_100_000_000;
/**
 * The number behind the version. Both stores want a higher one with every build and take none twice, so it is the time: it rises by itself, on every computer, and nobody keeps a list.
 * Google counts phones and TVs together, because it is one app there. So phones and tablets get the even numbers and TVs the odd ones, at Apple too. Google's highest is reached in about 2000 years.
 * For one build it is asked for once and handed on as MOVO_BUILD, because app.config.ts is read several times while an app is made.
 */
export const buildNumber = (tv: boolean, now = Date.now()) => Math.floor((now - BEGAN) / MINUTE) * 2 + (tv ? 1 : 0);

if (import.meta.main) console.log(buildNumber(process.argv[2] === 'tv'));
