/* Use cases for the pages with nothing on them (empty.js), and for the moment the first entry arrives. Loaded last, after everything they need */
(function () {
  const M = window.Movo, GROUP = 'Nothing there yet', web = (at, as = 'nora') => ({ kind: 'web', as, at }), phone = (at, as) => ({ kind: 'phone', as, at });
  const bare = (W) => { W.requests = []; W.notes = []; W.have = {}; W.unmatched = []; };
  const on = (id, title, say, screens, before) => M.case({ id, group: GROUP, title, say, world: 'home', screens, before: (W) => { bare(W); if (before) before(W); } });
  on('em-requests', 'Nobody asked for anything yet', 'The covers are what the world watches this week, nothing of this home. Ask for something as Áron, and the empty page makes room for it.', [web('requests'), phone('discover', 'aron')]);
  on('em-mine', 'I haven\'t asked for anything yet', 'Áron is new here. His page leads to Discover, and what he asks for takes its place.', [web('mine', 'aron')]);
  on('em-library', 'The library is empty', 'Here the covers have no colour, so nobody takes one for a film that is in the library. Approve what Áron asks for and press Skip ahead until it is here.', [web('library'), phone('discover', 'aron')]);
  on('em-downloads', 'Nothing is downloading', 'Most homes see this page empty almost every day. It is only colours, and it moves so slowly that you have to look twice.', [web('activity'), phone('discover', 'aron')]);
  on('em-indexers', 'No indexer yet', 'Add the first one, and the list takes the place of the empty page.', [web('indexers')], (W) => { W.indexers = []; });
  M.case({ id: 'em-small', group: GROUP, title: 'Nothing fits', say: 'Choose Not complete and a genre without gaps. Then type nonsense into Search, or look for a site that doesn\'t exist. The short strip stands still, because people meet it many times a day.', world: 'home', screens: [web('library')] });
})();
