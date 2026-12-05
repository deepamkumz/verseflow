import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseLrc } = require('../dist-electron/src/shared/lrcParser.js');
const { parseKrc } = require('../dist-electron/src/shared/krcParser.js');

test('parseLrc parses standard LRC and distributes word timestamps', () => {
  const sample = `
[00:10.00] Hello world again
[00:14.00] Second line plays
`;
  const result = parseLrc(sample, 30000);
  assert.equal(result.hasWordTimestamps, false);
  assert.equal(result.lines.length, 2);
  assert.equal(result.lines[0].startMs, 10000);
  assert.equal(result.lines[0].words.length, 3);
  assert.equal(result.lines[0].words[0].text, 'Hello');
  assert.equal(result.lines[0].words[0].startMs, 10000);
  assert.ok(result.lines[0].words[1].startMs > result.lines[0].words[0].startMs);
  assert.ok(result.lines[0].words[2].endMs <= 14000);
});

test('parseLrc parses enhanced ELRC word-by-word timestamps', () => {
  const sample = `[00:05.00] <00:05.00> Neon <00:05.50> rain <00:06.10> falls`;
  const result = parseLrc(sample, 15000);
  assert.equal(result.hasWordTimestamps, true);
  assert.equal(result.lines.length, 1);
  assert.deepEqual(
    result.lines[0].words.map((w) => [w.text, w.startMs]),
    [
      ['Neon', 5000],
      ['rain', 5500],
      ['falls', 6100]
    ]
  );
});

test('parseLrc expands multi-timestamp chorus lines and applies [offset]', () => {
  const sample = `
[offset:500]
[00:10.00][00:30.00] Repeat chorus line
`;
  const result = parseLrc(sample, 60000);
  assert.equal(result.lines.length, 2);
  assert.equal(result.lines[0].startMs, 9500);
  assert.equal(result.lines[1].startMs, 29500);
});

test('parseKrc decodes syllable-timed KRC into word timestamps and skips credits', () => {
  const krc = `
[1000,2500]<0,400,0>作词：Test Writer
[4000,2000]<0,300,0>Hel<300,400,0>lo <700,600,0>world
`;
  const lines = parseKrc(krc, 'Test', 'Artist');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].startMs, 4000);
  assert.equal(lines[0].text, 'Hello world');
  assert.equal(lines[0].words.length, 2);
  assert.equal(lines[0].words[0].text, 'Hello');
  assert.equal(lines[0].words[0].startMs, 4000);
  assert.equal(lines[0].words[0].endMs, 4700);
  assert.equal(lines[0].words[1].text, 'world');
  assert.equal(lines[0].words[1].startMs, 4700);
});
