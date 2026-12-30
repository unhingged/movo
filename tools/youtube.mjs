/* YouTube's player, made up. No tool and no test ever asks the real one, or anything else on the internet: whatever isn't on this computer ends here.
   const tube = await youtube(context); tube.is = 'refused';   tube.asked are the addresses of its player so far, tube.strays everything else
   plays     it answers like the real player: by message, once somebody listens
   refused   it answers, and then says that this film may not be shown here. 'refused once' says so only about the first one
   silent    the page comes and never says anything
   gone      no way to YouTube
   ends      it is over after a moment */
const PAGE = (is) => `<!doctype html><title>Made up</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#16202e;color:#fff;font:500 16px system-ui">Not a real trailer<script>
  const say = (x) => parent.postMessage(JSON.stringify({ ...x, id: 1, channel: 'widget' }), '*'), is = ${JSON.stringify(is)}; let on = false;
  if (is !== 'silent') addEventListener('message', (e) => { const m = JSON.parse(e.data);
    if (m.event === 'listening' && !on) { on = true; say({ event: 'initialDelivery', info: {} }); say({ event: 'onReady' }); }
    if (m.func === 'addEventListener' && m.args[0] === 'onError' && is === 'refused') say({ event: 'onError', info: 150 });
    if (m.func === 'addEventListener' && m.args[0] === 'onStateChange') { say({ event: 'onStateChange', info: 1 }); if (is === 'ends') setTimeout(() => say({ event: 'onStateChange', info: 0 }), 600); } });
</script>`;

export async function youtube(context, is = 'plays') {
  const how = { is, asked: [], from: [], strays: [] };
  await context.route((url) => /^https?:$/.test(url.protocol) && !['localhost', '127.0.0.1'].includes(url.hostname), async (route) => {
    const at = new URL(route.request().url());
    if (at.hostname !== 'www.youtube-nocookie.com') { how.strays.push(at.href); return route.abort(); }
    how.asked.push(at.href); how.from.push((await route.request().allHeaders()).referer ?? '');
    if (how.is === 'gone') return route.abort('internetdisconnected');
    return route.fulfill({ contentType: 'text/html', body: PAGE(how.is === 'refused once' ? (how.asked.length > 1 ? 'plays' : 'refused') : how.is) });
  });
  return how;
}
