// Rotten Tomatoes and Metacritic in the first setup, right after Jellyfin. The email can take an hour, so the guide goes on without it and movo remembers
import { paste } from './_title.mjs';

export default async (t) => {
  await t.see('Do you want more scores?'); await t.see('IMDb is there anyway. You can add the others later, in Settings, Scores.');
  await t.look('step');
  await t.press('I asked for one');
  await t.see('You can go on with the setup until then.');
  await t.look('email');
  await t.press('Skip for now');
  await t.see('How should movo reach people?'); await t.press('Skip for now'); await t.see('Who else lives here?'); await t.press('Skip for now');
  await t.see('Still missing'); await t.see('The key from OMDb is still missing'); await t.see('Paste it when their email is there');
  await t.look('ready');
  await t.press('The key from OMDb is still missing');
  await t.see('You asked for one');
  await t.press('I pressed it');
  await t.type('Key from OMDb', '00001111'); t.refused(422); await t.press('Use this key');
  await t.see("OMDb doesn't accept this key. Did you press the link in their email?");
  await t.type('Key from OMDb', ''); await paste(t, '7c41e0b2'); await t.press('Use this key');
  await t.see('All three scores are on'); await t.see('The key works');
  await t.look('on');
  await t.press('Ready');
  await t.see('Shows three scores'); await t.see('IMDb, Rotten Tomatoes and Metacritic'); await t.gone('The key from OMDb is still missing');
  if (t.real) t.is((await t.api('GET', '/catalogue/scores')).omdb.state, 'fine', 'the key');
};
