import { open, pressed, slowly } from './_subs.mjs';

// The page of a film: one line right under Ready to watch, and every language behind it
export default async (t) => {
  await t.see('Ready to watch'); await t.see('Hungarian and English subtitles'); await t.gone('On or off while you watch');
  await t.look('page');
  await open(t, 'Hungarian and English subtitles'); await t.see('Another language, or a file of your own'); await t.see('movo gets Hungarian and English for everybody here.');
  await t.look('all');
  await t.press('Hungarian'); await t.see('Do they fit?'); await t.see('Yes. movo moved them by 2.4 seconds'); await t.see('Where are they from?'); await t.see('The file'); await t.see('Subtitles provided by');
  await t.look('one');
  await t.press('Another line'); await t.look('another line');
  await t.press('Something is wrong with them'); await t.see('What is wrong?'); await t.look('wrong');
  await t.press('Some letters look wrong'); await t.press('Fix it'); await t.see('The letters are right now'); await t.see('were wrong. õ is ő again, and û is ű.'); await t.look('letters');
  let go = await slowly(t);
  await t.press('Something is wrong with them'); await t.press("They don't belong to this"); await t.press('Fix it');
  await Promise.all(['Asking OpenSubtitles', 'You can close this. movo carries on.'].map((x) => t.see(x))); go(); await t.see('These are new', 15000); await t.see('movo never takes the old ones for this again.'); await t.look('new');
  await t.press('Remove them'); await t.see('The Hungarian subtitles are gone'); await t.press('Undo'); await t.see('Hungarian and English subtitles');
  // One more language, only for this film
  await open(t, 'Hungarian and English subtitles'); await t.press('Another language, or a file of your own'); await t.see('Only for this film. It counts as 1 of the'); await t.look('add');
  await t.choose('Language', 'French'); go = await slowly(t); await t.press('Look for them'); await Promise.all(['French subtitles', 'Asking OpenSubtitles'].map((x) => t.see(x))); go(); await t.press('Done');
  await t.see('French subtitles are here', 15000);
  // Everybody who asks for films can look, get some and say what is wrong. Only who runs movo sees files
  await t.as('aron', 'title', { id: 'knives-out' }); await open(t, 'Hungarian and English subtitles', 'Hungarian'); await t.see('Something is wrong with them'); await t.gone('Remove them'); await t.gone('Choose others by hand'); await t.gone('The file'); await t.look('Áron');
  await t.as('mate', 'title', { id: 'knives-out' }); await open(t, 'Hungarian and English subtitles'); await t.gone('Another language'); await t.press('Hungarian'); await t.see('Do they fit?'); await t.gone('Something is wrong with them'); await t.look('Máté');
  if (t.real) t.is(await pressed(t, 'Another line'), [false], 'another line for Máté');
};
