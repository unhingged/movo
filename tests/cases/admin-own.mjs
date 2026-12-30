import { becomes } from './_indexers.mjs';

// Only 4K, and no film over 25 GB: one's own quality, made from the one that is chosen, changed and deleted again
export default async (t) => {
  const own = async (wanted, what) => { if (t.real) await becomes(t, async () => { const q = await t.api('GET', '/quality'), x = q.all.find((y) => !y.ready); return [q.movies === x?.id, x?.name, x?.resolutions, x?.wantsHdr, x?.movieBest, x?.movieMost, x?.episodeBest, x?.episodeMost]; }, wanted, what); };
  await t.see('Make your own');
  await t.look('page');
  await t.press('Make your own');
  await t.see('A two-hour film takes about 13 GB');
  await t.look('new');
  await t.press('Only 4K');
  await t.press('HDR first');
  await t.type('How much room', '5');
  await t.see('A two-hour film takes about 10 GB');
  await t.see('A film is never bigger than 18 GB.');
  await t.see('An episode takes about 2.7 GB.');
  await t.type('How much room', '2');
  await t.see('Few films come in 4K this small, so movo would often find nothing.');
  await t.look('too small');
  await t.type('How much room', '6');
  await t.type('Name', 'Good on a TV');
  await t.see('There is already one with this name.');
  await t.look('name taken');
  await t.type('Name', 'Cinema evening');
  await t.press('Save and use');
  await t.see('Movies now take "Cinema evening"');
  await t.see('4K, HDR first, up to 23 GB a movie');
  await t.look('saved');
  await own([true, 'Cinema evening', [2160], true, 13, 23, 3.5, 7.7], 'the new quality');

  // While movies use it, it can't go
  await t.press('Change Cinema evening');
  await t.see('Movies use this one. To delete it, choose another one there first.');
  await t.look('in use');
  await t.press('1080p');
  await t.gone('Brighter lights and richer colours');
  await t.press('Save');
  await t.see('Cinema evening is changed');
  await t.see('1080p, up to 23 GB a movie');
  await own([true, 'Cinema evening', [1080], false, 13, 23, 3.5, 7.7], 'the changed quality');
  await t.press('Good on a TV');
  await t.press('Change Cinema evening');
  await t.press('Delete this quality');
  await t.see('Cinema evening is gone');
  await t.look('gone');
  await own([false, null, null, null, null, null, null, null], 'the deleted quality');

  // Languages beyond the usual three, and the one a film was made in
  await t.press('More languages');
  await t.see('movo only takes a film that is spoken in one of the languages you accept.');
  await t.look('languages');
  await t.press('Polish');
  await t.press('Done');
  await t.see('Polish');
  await t.press('Also the language it was made in');
  await t.look('polish');
  if (t.real) await becomes(t, async () => { const q = await t.api('GET', '/quality'); return [q.languages, q.original]; }, [['English', 'Hungarian', 'Polish'], false], 'the languages');
};
