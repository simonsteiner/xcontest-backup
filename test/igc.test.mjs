// cleanIgc against the invented flight that has every row of the plan's table.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cleanIgc as cleanBytes } from '../src/core/igc.ts';
import { PILOT } from './fixtures.mjs';
import { PERSONAL, fixes, igc } from './igc-fixtures.mjs';

/** cleanIgc on text, for readable tests; the fixtures are ASCII. */
const cleanIgc = (text) => new TextDecoder().decode(cleanBytes(new TextEncoder().encode(text)));
const lines = (text) => text.split('\r\n').filter(Boolean);

test('cleanIgc: pilot, co-pilot, competition ID, registration and site keep their label, lose the value', () => {
  const out = lines(cleanIgc(igc()));
  for (const header of PERSONAL) {
    const label = header.slice(0, header.indexOf(':') + 1);
    assert.ok(out.includes(label), label);
    assert.ok(!out.includes(header), header);
  }
  assert.ok(!cleanIgc(igc()).includes(PERSONAL[0].split(':')[1]), 'no pilot name anywhere');
});

test('cleanIgc: the logger serial goes, the maker stays', () => {
  assert.equal(lines(cleanIgc(igc()))[0], 'AXCT000');
});

test('cleanIgc: L comments, the G signature and the C task go; the whole track, the glider and the rest stay', () => {
  const out = lines(cleanIgc(igc()));
  assert.deepEqual(
    out.filter((l) => /^[LGC]/.test(l)),
    [],
  );
  assert.deepEqual(
    out.filter((l) => l.startsWith('B')),
    fixes(),
  );
  for (const kept of ['HFDTEDATE:010726,01', 'HFGTYGLIDERTYPE:Example Wing 3', 'I013638FXA']) {
    assert.ok(out.includes(kept), kept);
  }
});

test('cleanIgc: a byte order mark does not keep the logger serial', () => {
  assert.equal(lines(cleanIgc(`\uFEFF${igc()}`))[0], 'AXCT000');
});

test('cleanIgc: a serial after SN: in a header goes, the rest of the header stays', () => {
  const out = lines(
    cleanIgc(
      'AXCT1\r\nHFGPSRECEIVER:Example,XC-Trainer SN:004711\r\nHFGPSRECEIVER Example SN:004711\r\nHFFTYFRTYPE:ASNTEST\r\n',
    ),
  );
  assert.deepEqual(out, [
    'AXCT000',
    'HFGPSRECEIVER:Example,XC-Trainer SN:',
    // no colon before the serial's own
    'HFGPSRECEIVER Example SN:',
    'HFFTYFRTYPE:ASNTEST',
  ]);
});

test('cleanIgc: a competition class holding an ID number loses it, a real class stays', () => {
  const out = lines(
    cleanIgc('AXSR1\r\nHFCCLCOMPETITIONCLASS:987654321\r\nHFCCLCOMPETITIONCLASS:FAI-3 (PG)\r\n'),
  );
  assert.deepEqual(out, ['AXSR000', 'HFCCLCOMPETITIONCLASS:', 'HFCCLCOMPETITIONCLASS:FAI-3 (PG)']);
});

test('cleanIgc: a line that is no IGC record goes, as some apps write the pilot profile there', () => {
  const out = lines(
    cleanIgc(
      `AXCT1\r\n{"pilot":"${PILOT}"}\r\n12345 ${PILOT}\r\nlowercase ${PILOT}\r\n${fixes()[0]}\r\n`,
    ),
  );
  assert.deepEqual(out, ['AXCT000', fixes()[0]]);
});

test('cleanIgc: spaces, tabs or a byte order mark before a record do not hide it', () => {
  const out = lines(
    cleanIgc(
      `AXCT1\r\n HFCM2CREW2:${PILOT}\r\n\tLXCTpilot ${PILOT}\r\n\uFEFFGABCDEF\r\n  AXCT2\r\n`,
    ),
  );
  assert.deepEqual(out, ['AXCT000', 'HFCM2CREW2:', 'AXCT000']);
});

test('cleanIgc: CRLF out, whatever came in, and a header with no colon', () => {
  const out = cleanIgc('AXCT1\nHFPLTexamplePilot\nB\n');
  assert.equal(out, 'AXCT000\r\nHFPLT\r\nB\r\n');
});
