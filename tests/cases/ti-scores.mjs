// Rotten Tomatoes and Metacritic with a free key: from the page of a film to Settings, a wrong key, the right one, and the trouble that can come later
import { focus, paste } from './_title.mjs';

export default async (t) => {
  if (t.real) { await t.gone('Rotten Tomatoes'); await t.press('More about it'); }
  await t.see('Only people who run movo see this.');
  await t.look('about');
  await t.press('Add Rotten Tomatoes and Metacritic');
  await t.see('What others think of a film or a series, on its page.');
  await t.see('From this morning. 1.7 million titles in 14 MB');
  await t.see('Patreon is chosen at first on their page, and that one costs money. Choose FREE instead, type your email address and press Submit.');
  await t.look('ask');
  await t.press('I asked for one');
  await t.see('It can take an hour, mostly with Outlook, Hotmail and Yahoo, so look in the spam folder too.');
  await t.look('email');
  // movo remembers how far somebody came
  await t.go('settings'); await t.see('Scores'); await t.go('settings-scores');
  await t.see('You asked for one');
  await t.press('Ask again'); await t.see('Choose FREE instead'); await t.press('I asked for one');
  await t.press('I pressed it');
  await t.see('It has eight letters and numbers.');
  await t.look('paste');
  // One that isn't a key, one that OMDb refuses, and then the right one
  await t.type('Key from OMDb', 'my key is 1a2b3c4d'); t.refused(422); await t.press('Use this key');
  await t.see('An OMDb key has eight letters and numbers. Copy only the key, not the whole line.');
  await t.type('Key from OMDb', '00001111'); t.refused(422); await t.press('Use this key');
  await t.see("OMDb doesn't accept this key. Did you press the link in their email?");
  if (t.real) {
    await t.page.request.post(`${t.at}/stage/break/omdb`);
    await t.type('Key from OMDb', '1a2b3c4d'); t.refused(422); await t.press('Use this key'); await t.see("OMDb doesn't answer right now.");
    await t.page.request.post(`${t.at}/stage/mend/omdb`);
  }
  await t.type('Key from OMDb', ''); await paste(t, '7c41e0b2'); await t.press('Use this key');
  await t.see('Rotten Tomatoes and Metacritic are on'); await t.see('The key works'); await t.see('From OMDb, stored locked');
  await t.gone('Ask OMDb for a free key'); await t.see('It stops at 900, and a free key allows 1,000');
  await t.look('on');

  if (t.real) {
    // The key never comes back, not even a part of it
    t.is(JSON.stringify(await t.api('GET', '/catalogue/scores')).includes('7c41'), false, 'a part of the key in the answer');
    t.is((await t.page.content()).includes('7c41'), false, 'a part of the key on the page');
  }
  await t.go('title', { id: 'interstellar' });
  await t.see('73% of critics'); await t.see('74 of 100'); await t.see('Scores from the OMDb API');
  await t.look('title');

  // Each source has a switch
  await t.go('settings-scores');
  await t.press('Both of them'); await t.see('Both of them Off'); await t.press('IMDb'); await t.see('IMDb Off');
  await t.look('off');
  await t.go('settings'); await t.see('TMDB only');
  await t.go('settings-scores'); await t.press('Both of them'); await t.press('IMDb'); await t.see('The key works');

  if (t.real) {
    const says = async (key, title, why) => { await t.go('settings-scores'); await t.see('Your key'); await t.api('DELETE', '/catalogue/scores/key'); t.is((await t.api('PUT', '/catalogue/scores/key', { key })).omdb.state, title, `with ${why}`); await t.page.reload(); };
    // No questions left today: movo says so, and the page of a title still has the score from IMDb
    await says('eeee1111', 'usedUp', 'a key that is used up'); await t.see('No more questions today'); await t.see('movo goes on tomorrow.');
    await t.go('title', { id: 'dune' }); await t.see('IMDb, 1.0M votes'); await t.gone('of critics');
    // OMDb doesn't answer: the same, and movo keeps trying
    await says('1a2b3c4d', 'fine', 'a good key'); await t.page.request.post(`${t.at}/stage/break/omdb`);
    await t.go('title', { id: 'dune' }); await t.see('IMDb, 1.0M votes'); await t.gone('of critics');
    await t.go('settings-scores'); await t.see("OMDb doesn't answer"); await t.see('movo shows what it already knows and keeps trying.');
    await t.page.request.post(`${t.at}/stage/mend/omdb`); await t.page.request.post(`${t.at}/stage/clock/5`);
    await t.go('title', { id: 'dune' }); await t.page.reload(); await t.see('83% of critics', 9000);
    await t.go('settings-scores');
  }
  await t.press('Remove the key'); await t.see('The key is removed'); await t.see('Ask OMDb for a free key');
  // The keyboard goes along from step to step
  await t.press('I asked for one'); await t.press('I pressed it'); if (t.real) await focus(t, 'Key from OMDb', 'after the second step').catch(async () => t.is(await t.page.evaluate(() => document.activeElement.tagName), 'INPUT', 'what has the keyboard after the second step'));
  await t.go('title', { id: 'interstellar' }); await t.gone('of critics');
};
