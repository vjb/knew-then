import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Inline, Label, Link, Lozenge, Range, SectionMessage, Spinner, Stack, Strong, Text, useProductContext, xcss } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const longDay = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
// The date for the agent's prompt: readable, but exact, because several events can share a day.
// Rounded up to the second, so the moment's own event still counts.
const exactMoment = (iso) => {
  const at = new Date(Math.ceil(new Date(iso).getTime() / 1000) * 1000);
  return `${longDay(iso)} at ${at.toISOString().slice(11, 19)} UTC`;
};
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Design tokens, not fixed colors, so the panel follows Jira's light and dark themes.
// The time bar is tinted differently in the past and in the present, so where you are shows at a glance.
const barBase = { padding: 'space.200', borderRadius: 'border.radius.200' };
const dimmed = xcss({ opacity: 'opacity.loading' });
const pastBar = xcss({ ...barBase, backgroundColor: 'color.background.discovery' });
const nowBar = xcss({ ...barBase, backgroundColor: 'color.background.information' });
const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const quote = xcss({ padding: 'space.100', borderRadius: 'border.radius', backgroundColor: 'color.background.neutral' });

// Status colors follow Jira's usual meaning; the word stays, so color is never the only signal.
const statusLook = (status, category) => {
  if (category === 'done') return 'success';
  if (category === 'new') return 'default';
  if (category === 'indeterminate') return 'inprogress';
  if (/^(done|closed|resolved|complete|completed|launch|launched|shipped)$/i.test(status ?? '')) return 'success';
  if (/^(to do|open|backlog|new)$/i.test(status ?? '')) return 'default';
  return 'inprogress';
};
// The key makes a new badge when the status changes: a reused one kept the old width and cut off the new word.
const StatusBadge = ({ status, category }) => <Lozenge key={status} appearance={statusLook(status, category)}>{status ?? 'No status'}</Lozenge>;

// Long URLs overflow a narrow panel, so each becomes a short link, and the text around it stays as it was.
const linkLabel = (url) => {
  const page = url.match(/\/pages\/\d+\/([^?#]+)/);
  return page ? decodeURIComponent(page[1]).replace(/\+/g, ' ') : new URL(url).hostname;
};

const TextWithLinks = ({ text }) => (
  <Stack space="space.050">
    {(text ?? '').replace(/!\S+\.(?:png|jpe?g|gif)(?:\|[^!\n]*)?!/gi, '[image]').split(/\n+/).map((line, n) => (
      <Text key={`${n}-${line.slice(0, 20)}`}>
        {line.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part)
          ? <Link key={`${i}-${part}`} href={part} openNewTab>{linkLabel(part)}</Link>
          : part))}
      </Text>
    ))}
  </Stack>
);

const TicketLink = ({ issueKey }) => <Link href={`/browse/${issueKey}`} openNewTab>{issueKey}</Link>;

// One comment: who said it and when, then their words. The date is what makes "already on record" checkable.
const Said = ({ comment }) => (
  <Box xcss={quote}>
    <Stack space="space.050">
      <Text><Strong>{comment.author}</Strong> · {longDay(comment.created)}</Text>
      <TextWithLinks text={comment.text ?? comment.withheld} />
    </Stack>
  </Box>
);

// One rebuilt linked or related ticket, as a card.
const RelatedTicket = ({ ticket }) => (
  <Box xcss={card}>
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <TicketLink issueKey={ticket.issueKey} />
        <StatusBadge status={ticket.status} category={ticket.statusCategory} />
      </Inline>
      <Text><Strong>{ticket.summary}</Strong></Text>
      {ticket.comments.filter((c) => c.text && c.isPerson).map((c) => <Said key={c.created} comment={c} />)}
    </Stack>
  </Box>
);

const PAGE_PREVIEW = 400;
const preview = (text) => `${text.slice(0, PAGE_PREVIEW).replace(/\s+\S*$/, '')}...`;

const Page = ({ page }) => {
  const [whole, setWhole] = useState(false);
  if (page.incomplete) return <Text>The cited page {page.name ? `"${page.name}"` : ''} has too many versions to read in full, so its text on that date isn't known.</Text>;
  if (page.unavailable) return <Text>The cited page {page.name ? `"${page.name}"` : ''} can't be shown: you may not have access to it, or it may no longer exist.</Text>;
  if (page.note) return <Text>The cited page {page.name ? `"${page.name}"` : ''} did not exist yet on that date.</Text>;
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Strong>{page.title}</Strong>
        <Lozenge>version {page.version}</Lozenge>
        {page.laterVersionsHidden > 0 && <Text>{page.laterVersionsHidden} later hidden</Text>}
      </Inline>
      <Text>{whole || page.text.length <= PAGE_PREVIEW ? page.text : preview(page.text)}</Text>
      {page.text.length > PAGE_PREVIEW && <Button appearance="subtle" onClick={() => setWhole(!whole)}>{whole ? 'Show less' : 'Show the whole page'}</Button>}
    </Stack>
  );
};

// The rest of the ticket's fields, listing only what has a value on that date.
const Details = ({ ticket }) => {
  const rows = [
    ['Reporter', ticket.reporter], ['Priority', ticket.priority], ['Labels', ticket.labels], ['Due', ticket.dueDate && longDay(ticket.dueDate)],
  ].filter(([, value]) => value);
  return (
    <Stack space="space.050">
      {rows.length > 0 && <Text>{rows.map(([name, value]) => `${name}: ${value}`).join(' · ')}</Text>}
      {ticket.links.length > 0 && (
        <Text>{ticket.links.map((l, i) => <React.Fragment key={l.key}>{i > 0 && ' · '}{l.relation} <TicketLink issueKey={l.key} /></React.Fragment>)}</Text>
      )}
      {ticket.undatedLinks > 0 && <Text>{count(ticket.undatedLinks, 'link')} left out: Jira didn't record the date added.</Text>}
    </Stack>
  );
};

const View = ({ view }) => {
  const { ticket, related = [], pages = [], absent = [] } = view;
  if (ticket.note || ticket.error) return <SectionMessage appearance="warning"><Text>{ticket.note ?? ticket.error}</Text></SectionMessage>;
  const live = ticket.isOpenNow;
  return (
    <Stack space="space.200">
      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="small">{ticket.issueKey}: {ticket.summary}</Heading>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <StatusBadge status={ticket.status} category={ticket.statusCategory} />
            <Text>{ticket.assignee ? `Assigned to ${ticket.assignee}` : 'Unassigned'}</Text>
          </Inline>
          <Details ticket={ticket} />
          {ticket.description && <TextWithLinks text={ticket.description} />}
        </Stack>
      </Box>

      {ticket.comments.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">{live ? 'Said so far' : 'Said by then'}</Heading>
          {ticket.comments.map((c) => <Said key={c.created} comment={c} />)}
        </Stack>
      )}

      {absent.length > 0 && (
        <SectionMessage appearance="information" title={live ? 'Worth bringing in' : "Who wasn't in this conversation"}>
          <Text>People who worked on related earlier tickets and hadn't joined this one. This suggests who to ask; it doesn't say anyone was at fault.</Text>
          {absent.map((p) => (
            <Text key={p.name}><Strong>{p.name}</Strong> worked on {p.tickets.map((k, i) => <React.Fragment key={k}>{i > 0 && ', '}<TicketLink issueKey={k} /></React.Fragment>)}</Text>
          ))}
        </SectionMessage>
      )}

      {related.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">Already on record elsewhere</Heading>
          {related.some((r) => r.foundBySearch) && <Text>Tickets that aren't linked were found by searching Jira's current text, so some may be missing.</Text>}
          {related.map((r) => <RelatedTicket key={r.issueKey} ticket={r} />)}
        </Stack>
      )}

      {pages.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">Pages as they read then</Heading>
          {pages.map((p) => <Page key={p.id} page={p} />)}
        </Stack>
      )}
    </Stack>
  );
};

// Jira rebuilds the panel when Rovo opens or the layout changes, so the chosen moment is kept for this tab.
// If the browser refuses storage, the panel simply starts at the latest moment.
const remembered = (issueKey) => {
  try {
    return sessionStorage.getItem(`knew-then:${issueKey}`);
  } catch {
    return null;
  }
};
const remember = (issueKey, at) => {
  try {
    sessionStorage.setItem(`knew-then:${issueKey}`, at);
  } catch {
    // Nothing to do: see above.
  }
};

const App = () => {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  const [moments, setMoments] = useState(null);
  const [stop, setStop] = useState(0);
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [rovoOn, setRovoOn] = useState(false);
  const skipFetch = useRef(null);
  const lastGood = useRef(0);
  const wanted = useRef(null);

  // Ask once whether this site has Rovo; if the check itself fails, leave the button out.
  useEffect(() => {
    rovo.isEnabled().then(setRovoOn).catch(() => setRovoOn(false));
  }, []);

  // Load the slider's stops, and start at the latest one: the ticket as it is now.
  useEffect(() => {
    if (!issueKey) return;
    setFailed(null);
    invoke('getOpening', { issueKey, wantedAt: remembered(issueKey) }).then(({ moments: m, at, view: first }) => {
      // The first view arrives with the stops, so nothing is fetched twice.
      skipFetch.current = at;
      lastGood.current = m.findIndex((x) => x.at === at);
      setStop(lastGood.current);
      setView(first);
      setMoments(m);
    }).catch(() => setFailed("Couldn't read this ticket's history."));
  }, [issueKey, attempt]);

  // Rebuild whenever the slider lands on a new stop. The old view stays up until the new one
  // arrives, so the page doesn't jump, and the check drops answers to older requests.
  useEffect(() => {
    if (!moments) return undefined;
    if (skipFetch.current === moments[stop].at) {
      skipFetch.current = null;
      return undefined;
    }
    let live = true;
    setLoading(true);
    setFailed(null);
    remember(issueKey, moments[stop].at);
    invoke('getView', { issueKey, asOf: moments[stop].at })
      .then((v) => { if (live) { lastGood.current = stop; setView(v); setLoading(false); } })
      .catch(() => {
        if (!live) return;
        // Back to the moment still on screen, so the slider and buttons match it, without fetching it again.
        wanted.current = stop;
        skipFetch.current = moments[lastGood.current].at;
        setStop(lastGood.current);
        setFailed("Couldn't load this moment. Check your connection and try again; this view is still the last moment that loaded.");
        setLoading(false);
      });
    return () => { live = false; };
  }, [moments, stop, issueKey, attempt]);

  const retry = failed && (
    <SectionMessage appearance="error">
      <Text>{failed}</Text>
      <Button onClick={() => {
        // After a failed move, try that moment again; otherwise reload from the start.
        if (moments && wanted.current !== null) {
          setFailed(null);
          setStop(wanted.current);
          wanted.current = null;
        } else {
          setAttempt(attempt + 1);
        }
      }}>Try again</Button>
    </SectionMessage>
  );

  if (!moments) return retry || <Stack space="space.100"><Spinner label="Reading the history" /><Text>Reading this ticket's history...</Text></Stack>;

  const latest = stop === moments.length - 1;
  // While a new moment loads, the old view stays up, so the heading must keep naming the old date.
  const viewed = moments.findIndex((m) => m.at === view?.ticket?.asOf);
  const shown = viewed >= 0 ? viewed : stop;
  const shownLatest = shown === moments.length - 1;
  const ticket = view?.ticket;
  const open = shownLatest && ticket?.isOpenNow;
  const when = longDay(moments[stop].at);
  const exact = exactMoment(moments[stop].at);
  const asked = ticket?.isOpenNow && latest
    ? `What should we be asking about ${issueKey} before we decide, as of ${exact}?`
    : `What should have been asked about ${issueKey} as of ${exact}, knowing only what was on record then?`;
  const hidden = ticket && (ticket.laterChangesHidden > 0 || ticket.laterCommentsHidden > 0);
  return (
    <Stack space="space.200">
      <Box xcss={shownLatest ? nowBar : pastBar}>
        <Stack space="space.100">
          <Inline>
            <Lozenge key={shownLatest ? 'now' : 'rewound'} appearance={shownLatest ? 'inprogress' : 'new'} isBold>{shownLatest ? 'Now' : 'Rewound'}</Lozenge>
          </Inline>
          <Heading size="medium">
            {open ? 'Before you decide' : shownLatest ? 'The latest record' : `What was known on ${longDay(moments[shown].at)}`}
          </Heading>
          <Text>{moments[shown].label}, {longDay(moments[shown].at)}. Moment {shown + 1} of {moments.length}.</Text>
          {moments.length === 1 && <Text>This ticket has no history to rewind yet. Try one with comments or changes to its fields.</Text>}
          {moments.length > 1 && (
            <>
              <Label labelFor="moment-slider">Moment in this ticket's history</Label>
              <Range id="moment-slider" min={1} max={moments.length} step={1} value={stop + 1} isDisabled={loading} onChange={(v) => setStop(Number(v) - 1)} />
            </>
          )}
          {hidden && <Text><Strong>Hidden because they came later:</Strong> {count(ticket.laterChangesHidden, 'change')}, {count(ticket.laterCommentsHidden, 'comment')}.</Text>}
          <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
            {moments.length > 1 ? (
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Button isDisabled={stop === 0} onClick={() => { if (!loading) setStop(stop - 1); }}>Earlier</Button>
                <Button isDisabled={latest} onClick={() => { if (!loading) setStop(stop + 1); }}>Later</Button>
                {loading && <Spinner size="small" label="Rewinding" />}
                {loading && <Text>Going to {when}...</Text>}
              </Inline>
            ) : <Text> </Text>}
            {rovoOn && ticket && !ticket.note && !ticket.error && (
              <Button
                appearance={moments.length > 1 ? 'primary' : 'default'}
                isDisabled={loading}
                onClick={() => Promise.resolve(rovo.open({ type: 'forge', agentName: 'Ask the Past', agentKey: 'ask-the-past', prompt: asked })).catch(() => setFailed("Rovo couldn't open here. Try it on a wider screen, or open Ask the Past from Rovo chat."))}
              >
                {ticket.isOpenNow && latest ? "Ask what nobody's asked yet" : 'Ask what nobody asked'}
              </Button>
            )}
          </Inline>
          {!rovoOn && <Text>Rovo isn't turned on for this site, so the agent is unavailable. Everything below works without it.</Text>}
        </Stack>
      </Box>
      {retry}
      {view ? <Box xcss={loading ? dimmed : undefined}><View view={view} /></Box> : !failed && <Spinner label="Rewinding" />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
