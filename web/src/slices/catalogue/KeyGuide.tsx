import { Field, Guide } from '../../kit';
import { Paste } from '../notify/pieces';

/** Where the key comes from, step by step. The owner has their own: TMDB gives one to everybody for free. */
export const KeyGuide = ({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) => (
  <section className="group" data-k="g-tmdb">
    <h2>Get your key</h2>
    <Guide steps={[
      { title: 'Make a free account', text: 'TMDB is where movo gets titles, posters and episodes from. If you have an account, go to step 2.', link: ['Open the sign-up page', 'https://www.themoviedb.org/signup'] },
      { title: 'Ask for a key', text: 'Choose Developer, accept the terms, and say that it is for personal use. As the address of your app you can write http://localhost. You get the key at once.', link: ['Open the API page', 'https://www.themoviedb.org/settings/api'] },
      { title: 'Copy it here', text: 'Both work: the short API Key and the long API Read Access Token.', children: <Field label="Your key" value={value} onChange={onChange} error={error} type="password" auto="off" end={value ? undefined : <Paste label="Paste the key" onText={onChange} />} /> },
    ]} />
  </section>
);

/** TMDB and JustWatch ask for these words wherever their data is used. */
export const Credit = () => <p className="me-credit">Titles, artwork and ratings come from TMDB. movo uses the TMDB API but is not endorsed or certified by TMDB. Which streaming service has a title comes from JustWatch.</p>;

/** The country this browser is set to, for the streaming services. */
export const region = () => /-([A-Z]{2})\b/.exec(navigator.languages.find((l) => /-[A-Z]{2}\b/.test(l)) ?? '')?.[1] ?? null;
