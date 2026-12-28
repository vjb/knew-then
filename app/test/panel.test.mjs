import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'panel-'));
const file = join(dir, 'text.mjs');
writeFileSync(file, readFileSync(new URL('../src/frontend/text.js', import.meta.url)));
const { linkParts, relatedDescription } = await import(`file://${file.replace(/\\/g, '/')}`);

test('links keep surrounding punctuation outside the URL and label Jira tickets by key (#137)', () => {
  assert.deepEqual(
    linkParts('See (https://site.example/browse/NWD-1), and https://site.example/wiki/spaces/A/pages/123/Retry+plan.'),
    [
      'See (',
      { url: 'https://site.example/browse/NWD-1', label: 'NWD-1' },
      '), and ',
      { url: 'https://site.example/wiki/spaces/A/pages/123/Retry+plan', label: 'Retry plan' },
      '.',
    ],
  );
  assert.deepEqual(
    linkParts('(https://en.wikipedia.org/wiki/Idempotence_(computer_science))!'),
    [
      '(',
      { url: 'https://en.wikipedia.org/wiki/Idempotence_(computer_science)', label: 'en.wikipedia.org' },
      ')!',
    ],
  );
});

test('a related ticket with no person comments shows its description preview (#107)', () => {
  const checklist = {
    description: 'Run the retry test against any payment gateway before it is approved.',
    comments: [{ author: 'Automation', isPerson: false, text: 'Built' }, { author: 'Bo', isPerson: true, withheld: 'Edited later' }],
  };
  assert.equal(relatedDescription(checklist), checklist.description);

  const long = { description: `${'word '.repeat(90)}tail`, comments: [] };
  const cut = relatedDescription(long);
  assert.ok(cut.endsWith('...') && cut.length <= 403);

  const withPersonComment = { description: 'Background', comments: [{ author: 'Ada', isPerson: true, text: 'Root cause' }] };
  assert.equal(relatedDescription(withPersonComment), null);
});
