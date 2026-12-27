// Every movo that these tests start is alone: it reaches this computer and nobody else. On 27 December 2026 tests asked GitHub for movo's releases,
// because movo looks for a newer version by itself once it is set up.
const nobody = 'http://127.0.0.1:9', here = 'localhost,127.0.0.1,host.docker.internal';

/** For a movo that runs on this computer: whatever isn't for this computer goes to a port where nobody listens. */
export const alone = { HTTP_PROXY: nobody, HTTPS_PROXY: nobody, ALL_PROXY: nobody, NO_PROXY: here, http_proxy: nobody, https_proxy: nobody, all_proxy: nobody, no_proxy: here };

/** The same for "docker run", and no name outside can be looked up either. */
export const aloneRun = ['--dns', '127.0.0.1', ...['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY'].flatMap((n) => ['-e', `${n}=${alone[n]}`])];

/** The same for movo in a compose file. "env" is what the test wants to tell movo besides. */
export function shut(yaml, env = {}) {
  const line = '    container_name: movo\n', all = { HTTP_PROXY: nobody, HTTPS_PROXY: nobody, NO_PROXY: here, ...env };
  if (yaml.split(line).length !== 2 || /^ {4}(environment|dns):/m.test(yaml)) throw new Error('This compose file can\'t be shut off as it is.');
  return yaml.replace(line, `${line}    dns: 127.0.0.1\n${/^ {4}extra_hosts:/m.test(yaml) ? '' : '    extra_hosts: ["host.docker.internal:host-gateway"]\n'}    environment:\n${Object.entries(all).map(([k, v]) => `      ${k}: ${JSON.stringify(v)}\n`).join('')}`);
}
