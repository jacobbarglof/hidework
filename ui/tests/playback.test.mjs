// Run with node --test ui/tests/playback.test.mjs on Node >= 22.18.
import assert from "node:assert/strict";
import test from "node:test";
// Supply a fast, clean machine regardless of host hardware or saved preferences.
Object.defineProperty(globalThis, "navigator", { value: { hardwareConcurrency: 16 } });
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem: () => {} } });
const { PlaybackClock, onQualityChange, quality, setQualityPref } = await import("../src/quality.ts");

test("playback keeps the fixed 90 Hz clock at different display refresh rates", () => {
  for (const hz of [24, 30, 60, 90, 120, 144]) {
    const clock = new PlaybackClock();
    let ticks = 0;
    for (let i = 0; i <= 10 * hz; ++i) ticks += clock.advance(i * 1000 / hz, true, false);
    assert.equal(ticks, 900, String(hz));
  }
});

test("a pending native call accumulates time without queuing requests", () => {
  const clock = new PlaybackClock();
  let ticks = 0;
  for (let i = 0; i <= 600; ++i) {
    const busy = i % 3 !== 0;
    const batch = clock.advance(i * 1000 / 60, true, busy);
    if (busy) assert.equal(batch, 0);
    ticks += batch;
  }
  assert.equal(ticks, 900);
});

test("variable display deadlines and native step latency preserve elapsed time", () => {
  const clock = new PlaybackClock();
  let now = 0, available = 0, ticks = 0;
  // Trace a 60 Hz display with dropped frames and occasional long IPC round trips.
  for (let i = 0; i < 600; ++i) {
    const frames = clock.advance(now, true, now < available);
    if (frames) {
      assert.ok(now >= available);
      available = now + [4, 6, 7, 23, 9, 11, 25][i % 7];
      ticks += frames;
    }
    now += i % 17 === 0 ? 32 : 16;
  }
  now = Math.max(now, available);
  ticks += clock.advance(now, true, false);
  assert.equal(ticks, Math.floor(now * 90 / 1000));
});

test("pause discards backlog and a long stall cannot queue seconds of work", () => {
  const clock = new PlaybackClock();
  clock.advance(0, true, false);
  clock.advance(200, true, true);
  assert.equal(clock.advance(300, false, false), 0);
  assert.equal(clock.advance(5000, true, false), 0);
  assert.equal(clock.advance(5015, true, false), 1);
  assert.ok(clock.advance(10000, true, false) <= 6);
  assert.ok(clock.advance(10016, true, false) <= 2);
});

test("a slow solver yields the native lock after one tick and recovers", () => {
  const clock = new PlaybackClock();
  clock.advance(0, true, false);
  clock.recordBatch(1, 120);
  assert.equal(clock.advance(120, true, false), 1);
  clock.recordBatch(1, 2);
  assert.equal(clock.advance(125, true, false), 5);
});

test("explicit Detailed switches physics from Auto and back", () => {
  setQualityPref("auto");
  assert.equal(quality().id, "balanced");
  const changes = [];
  onQualityChange((_q, rebuild) => changes.push(rebuild));
  setQualityPref("detailed");
  setQualityPref("detailed");
  setQualityPref("auto");
  assert.deepEqual(changes, [true, true]);
});

test("Auto follows the speed it measures, both ways, and does not swing back and forth", async () => {
  const q = await import("../src/quality.ts");
  q.setQualityPref("auto");
  assert.equal(q.quality().resolution, 550, "a strong computer starts at Balanced, not Detailed");
  const run = (msPerFrame) => { for (let i = 0; i < 40; ++i) { q.noteSim(5, 5 * msPerFrame); q.noteFrame(0, true); } };
  q.qualitySubject("bag");
  run(6);
  assert.equal(q.quality().resolution, 550);
  run(30);
  assert.equal(q.quality().resolution, 300);
  q.noteSim(90, 90 * 2);
  assert.equal(q.noteRest(true), null, "too slow for this bag once: not tried again");
  q.qualitySubject("fob");
  q.noteSim(90, 90 * 2);
  assert.equal(q.noteRest(false), null, "not while something is held or tried inside");
  q.noteSim(90, 90 * 2);
  assert.ok(q.noteRest(true));
  assert.equal(q.quality().resolution, 550);
});
