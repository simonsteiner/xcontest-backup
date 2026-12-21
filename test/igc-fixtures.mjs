// An invented flight with something in every place the plan's table lists
// as personal data (docs/plan/261219-xcontest-backup.md, "Removing personal
// data"). Nothing here comes from a real file.

import { zipSync } from 'fflate';

import { PILOT } from './fixtures.mjs';

/** An invented takeoff in the hills. */
const TAKEOFF = { lat: 46.5, lon: 8 };

/** 21 fixes, 100 m apart, due north from the takeoff. */
export function fixes() {
  return Array.from({ length: 21 }, (_, i) => {
    const lat = TAKEOFF.lat + (i * 100) / 111195; // 100 m of latitude, on the mean Earth
    const deg = Math.floor(lat);
    const min = String(Math.round((lat - deg) * 60000)).padStart(5, '0');
    const time = `1230${String(i).padStart(2, '0')}`;
    return `B${time}${String(deg).padStart(2, '0')}${min}N00800000EA0150001520`;
  });
}

export const PERSONAL = [
  'HFPLTPILOTINCHARGE:examplePilot',
  'HFCM2CREW2:exampleCopilot',
  'HFCIDCOMPETITIONID:EX7',
  'HFGIDGLIDERID:EX-1234',
  'HOSITSITE:Example Garden',
];

export function igc() {
  return (
    [
      'AXCT7f3a9c21e5b04d8e',
      'HFDTEDATE:010726,01',
      ...PERSONAL.slice(0, 2),
      'HFGTYGLIDERTYPE:Example Wing 3',
      ...PERSONAL.slice(2),
      'HFCCLCOMPETITIONCLASS:FAI-3 (PG)',
      'HFFTYFRTYPE:XCTrack,Example Phone 9',
      'HFDTMGPSDATUM:WGS-1984',
      'HFGPSRECEIVER:Example,XC-Trainer SN:004711',
      'I013638FXA',
      'C010726123000000000000001',
      'C4630000N00800000ETAKEOFF Example Garden',
      'LXCTdevice 0123456789abcdef',
      'LXSDcomment: tandem with a friend',
      ` LXCTpilot ${PILOT}`,
      `{"pilot":"${PILOT}","phone":"0123456789abcdef"}`,
      ...fixes(),
      'GABCDEF0123456789',
      'G9876543210FEDCBA',
    ].join('\r\n') + '\r\n'
  );
}

/**
 * A season's export as XContest names its flights, `<login>.<date>.<time>.igc`,
 * one invented flight a date.
 */
export function exportZip(dates = ['2026-07-01', '2026-07-02']) {
  const files = {};
  dates.forEach((date, i) => {
    const [y, m, d] = date.split('-');
    const text = igc().replace('010726', `${d}${m}${y.slice(2)}`);
    files[`${PILOT}.${date}.12-30-0${i}.igc`] = new TextEncoder().encode(text);
  });
  return zipSync(files);
}
