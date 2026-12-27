import { files } from './_files.mjs';

// A folder of its own for a tag. New downloads follow the rule, and what is there already only moves when somebody says so
export default async (t) => {
  await t.see('movo tags every download by itself.');
  await t.see('2 titles in the library fit. 2 still elsewhere');
  await t.see('All other movies go to');
  await t.look('tags');
  await t.press('Kids movies go to');
  await t.see('The rule is for new downloads.');
  await t.look('rule');
  await t.press('Cancel');
  await t.press('Add a rule');
  await t.press('Animation');
  await t.see('/media/Animation');
  await t.see('New. movo makes it');
  await t.see('Another rule wants them too, so movo will ask.');
  await t.look('new');
  await t.press('Add');
  await t.see('Animated movies go to /media/Animation');
  await t.see('The upper rule wins');
  await t.look('two');
  await t.press('Move Animated movies up');
  await t.see('Move 2');
  await t.look('order');

  await t.press('Move 2 titles to /media/Animation');
  await t.see('Move the ones you have too?');
  await t.see('These are still in another folder.');
  await t.look('old');
  const before = t.real && await files(t, '/media/Movies');
  await t.press('Move 2 titles');
  await t.see('2 titles moved to /media/Animation', 15000);
  await t.gone('still elsewhere');
  await t.look('moved');
  const titles = (l) => [...new Set(l.map((f) => f.path.split('/')[3].normalize('NFC')))].sort();
  if (t.real) {
    const now = await files(t, '/media/Animation'), after = [...await files(t, '/media/Movies'), ...now], sort = (l) => l.map((f) => [f.path.split('/').slice(3).join('/'), f.size, f.id]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    t.is(titles(now), ['Coco (2017)', 'Spirited Away (2001)'], 'what is in the new folder');
    t.is(sort(after), sort(before), 'every file is there once, and is the same file as before');
  }

  await t.press('Animated movies go to');
  await t.press('Remove this rule');
  await t.see('Rule removed. Its files stay where they are.');
  await t.gone('Animated movies go to');
  await t.look('removed');
  if (t.real) t.is(titles(await files(t, '/media/Animation')), ['Coco (2017)', 'Spirited Away (2001)'], 'the files stay where they are');
};
