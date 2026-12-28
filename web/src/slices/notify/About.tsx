import { Code, Group, Load, Page, Row } from '../../kit';
import { useSites } from '../indexers/api';
import { bare, useServer } from './api';

/** There is no place for donations yet. The row leads there as soon as its address is here, and until then it only says what is true. */
const DONATE = '', SOURCE = 'https://github.com/unhingged/movo';

export default function About() {
  const server = useServer(), from = useSites().data?.list?.from;
  return (
    <Page title="About movo">
      <Load of={server}>{(s) => (
        <Group>
          <Row title="Version" trail={s.version} />
          <Row title="This server" trail={`${s.name}, ${s.runs.replace(/^(In|On( a)?) /, '').split(',')[0]}`} />
          <Row title="Address" trail={<Code>{bare(s.home)}</Code>} />
        </Group>
      )}</Load>
      <Group head="Free and open source">
        {DONATE ? <Row icon="heart" title="Support movo" sub="Free for everyone. Donations pay for its upkeep." onClick={() => window.open(DONATE, '_blank', 'noopener')} /> : <Row icon="heart" title="Free for everyone" />}
        <Row icon="terminal" title="Source code" sub="Open source, with the licence AGPL-3.0" onClick={() => window.open(SOURCE, '_blank', 'noopener')} />
      </Group>
      <Group head="With thanks to">
        <Row title="TMDB" sub="Titles and artwork. movo uses the TMDB API but is not endorsed or certified by TMDB." to="/settings/tmdb" chevron={false} />
        {from && <Row title={`The ${from.name} project`} sub="The list of sites comes from its public site files. movo isn't connected to it." onClick={() => window.open(from.address, '_blank', 'noopener')} />}
        <Row title="Lucide" sub="Icons, ISC licence." />
      </Group>
    </Page>
  );
}
