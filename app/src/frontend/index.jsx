import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Lozenge, Range, SectionMessage, Spinner, Stack, Strong, Text, useProductContext } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const day = (iso) => new Date(iso).toISOString().slice(0, 10);
const longDay = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// One rebuilt linked or related ticket, in a line or two.
const RelatedTicket = ({ ticket }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center">
      <Strong>{ticket.issueKey}</Strong>
      <Lozenge>{ticket.status ?? 'No status'}</Lozenge>
      <Text>{ticket.summary}</Text>
    </Inline>
    {ticket.comments.filter((c) => c.text && c.isPerson).map((c) => (
      <Text key={c.created}>{c.author}: "{c.text}"</Text>
    ))}
  </Stack>
);

const Page = ({ page }) => {
  if (page.unavailable || page.note) return <Text>Page {page.id}: {page.unavailable ?? page.note}</Text>;
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Strong>{page.title}</Strong>
        <Lozenge>version {page.version}</Lozenge>
        {page.laterVersionsHidden > 0 && <Text>{page.laterVersionsHidden} later hidden</Text>}
      </Inline>
      <Text>{page.text.slice(0, 400)}</Text>
    </Stack>
  );
};

const View = ({ view, asOf, issueKey, rovoOn }) => {
  const { ticket, related = [], pages = [], absent = [] } = view;
  if (ticket.note || ticket.error) return <SectionMessage appearance="warning"><Text>{ticket.note ?? ticket.error}</Text></SectionMessage>;
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">{ticket.issueKey}: {ticket.summary}</Heading>
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="inprogress">{ticket.status ?? 'No status'}</Lozenge>
          <Text>{ticket.assignee ? `Assigned to ${ticket.assignee}` : 'Unassigned'}</Text>
        </Inline>
        {ticket.description && <Text>{ticket.description}</Text>}
      </Stack>

      {ticket.comments.length > 0 && (
        <Stack space="space.050">
          <Heading size="xsmall">Said by then</Heading>
          {ticket.comments.map((c) => <Text key={c.created}>{c.author}, {day(c.created)}: {c.text ?? c.withheld}</Text>)}
        </Stack>
      )}

      {absent.length > 0 && (
        <SectionMessage appearance="warning" title="Who wasn't in this conversation">
          {absent.map((p) => <Text key={p.name}><Strong>{p.name}</Strong> worked on {p.tickets.join(', ')}</Text>)}
        </SectionMessage>
      )}

      {related.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">Already on record elsewhere</Heading>
          {related.map((r) => <RelatedTicket key={r.issueKey} ticket={r} />)}
        </Stack>
      )}

      {pages.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">Pages as they read then</Heading>
          {pages.map((p) => <Page key={p.id} page={p} />)}
        </Stack>
      )}

      <Text>Hidden because they came later: {count(ticket.laterChangesHidden, 'change')}, {count(ticket.laterCommentsHidden, 'comment')}.</Text>

      {!rovoOn && <Text>Rovo isn't turned on for this site, so the agent is unavailable. Everything above works without it.</Text>}
      {rovoOn && <Inline>
        <Button
          appearance="primary"
          onClick={() => rovo.open({
            type: 'forge',
            agentName: 'Ask the Past',
            agentKey: 'ask-the-past',
            prompt: `What should have been asked about ${issueKey} on ${asOf}, knowing only what was on record then?`,
          })}
        >
          Ask what nobody asked
        </Button>
      </Inline>}
    </Stack>
  );
};

const App = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  const [moments, setMoments] = useState(null);
  const [stop, setStop] = useState(0);
  const [view, setView] = useState(null);
  const [failed, setFailed] = useState(null);
  const [rovoOn, setRovoOn] = useState(false);

  // Ask once whether this site has Rovo; if the check itself fails, leave the button out.
  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);

  // Load the slider's stops, and start at the latest one: the ticket as it is now.
  useEffect(() => {
    if (!issueKey) return;
    invoke('getMoments', { issueKey }).then((m) => {
      setMoments(m);
      setStop(m.length - 1);
    }).catch((e) => setFailed(e.message));
  }, [issueKey]);

  // Rebuild whenever the slider lands on a new stop. The check drops answers to older requests.
  useEffect(() => {
    if (!moments) return undefined;
    let live = true;
    setView(null);
    invoke('getView', { issueKey, asOf: moments[stop].at })
      .then((v) => { if (live) setView(v); })
      .catch((e) => { if (live) setFailed(e.message); });
    return () => { live = false; };
  }, [moments, stop, issueKey]);

  if (failed) return <SectionMessage appearance="error"><Text>{failed}</Text></SectionMessage>;
  if (!moments) return <Spinner label="Reading the history" />;

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Heading size="medium">{stop === moments.length - 1 ? `Today's record` : `What was known on ${longDay(moments[stop].at)}`}</Heading>
        <Text>{moments[stop].label} ({day(moments[stop].at)}). Moment {stop + 1} of {moments.length}.</Text>
        <Range label="Moment in this ticket's history" min={0} max={moments.length - 1} step={1} value={stop} onChange={(v) => setStop(Number(v))} />
        <Inline space="space.100">
          <Button isDisabled={stop === 0} onClick={() => setStop(stop - 1)}>Earlier</Button>
          <Button isDisabled={stop === moments.length - 1} onClick={() => setStop(stop + 1)}>Later</Button>
        </Inline>
      </Stack>
      {view ? <View view={view} asOf={moments[stop].at} issueKey={issueKey} rovoOn={rovoOn} /> : <Spinner label="Rewinding" />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
