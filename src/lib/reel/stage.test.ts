import { describe, expect, it } from "vitest";
import { CYCLE_HOLD, MAX_CYCLE, cameraAt, cycleAt, cycleSeconds, floatAt, scrollAt } from "./stage";

describe("scrollAt", () => {
  const D = 12;
  const y = (t: number, room = 3000, delay = 0) => scrollAt(t, D, delay, 600, room).y;
  it("rests at the top at the start and the end, so the loop meets itself", () => {
    expect(y(0)).toBe(0);
    expect(y(0.5)).toBe(0);
    expect(y(D - 0.1)).toBe(0);
  });
  it("stops about a window down, then about two", () => {
    expect(y(0.4 * D)).toBeCloseTo(540);
    expect(y(0.75 * D)).toBeCloseTo(1140);
  });
  it("never scrolls past the end of the page", () => {
    expect(y(0.75 * D, 700)).toBeCloseTo(700);
  });
  it("does not move a page shorter than its window", () => {
    expect(scrollAt(0.75 * D, D, 0, 600, 0)).toEqual({ y: 0, back: 0 });
  });
  it("runs late by its delay", () => {
    expect(y(0.4 * D + 1, 3000, 1)).toBeCloseTo(y(0.4 * D));
  });
  it("fades the top back in at the end instead of scrolling up", () => {
    const f = scrollAt(0.95 * D, D, 0, 600, 3000);
    expect(f.y).toBeCloseTo(1140);
    expect(f.back).toBeGreaterThan(0.5);
    expect(scrollAt(0.8 * D, D, 0, 600, 3000).back).toBe(0);
  });
  it("moves smoothly, with no jump between frames", () => {
    let last = y(0, 3000, 0.4);
    for (let t = 1 / 30; t < D * 2; t += 1 / 30) {
      const f = scrollAt(t, D, 0.4, 600, 3000);
      // The jump back to the top happens only once the top has fully faded in over it.
      if (f.y < last - 100) expect(scrollAt(t - 1 / 30, D, 0.4, 600, 3000).back).toBeGreaterThan(0.99);
      else expect(Math.abs(f.y - last)).toBeLessThan(30);
      last = f.y;
    }
  });
});

describe("cycleAt", () => {
  it("shows the first screen alone at the start", () => {
    expect(cycleAt(0, 3)).toEqual({ current: 0, next: null, progress: 0 });
  });
  it("slides the next screen in at the end of each hold", () => {
    const f = cycleAt(CYCLE_HOLD - 0.01, 3);
    expect(f.current).toBe(0);
    expect(f.next).toBe(1);
    expect(f.progress).toBeGreaterThan(0.99);
  });
  it("brings the first screen back after the last", () => {
    expect(cycleAt(3 * CYCLE_HOLD - 0.01, 3).next).toBe(0);
    expect(cycleAt(3 * CYCLE_HOLD, 3).current).toBe(0);
  });
  it("never slides with one screen", () => {
    expect(cycleAt(CYCLE_HOLD - 0.01, 1).next).toBeNull();
  });
  it("uses at most the first screens", () => {
    expect(cycleSeconds(20)).toBeCloseTo(MAX_CYCLE * CYCLE_HOLD);
  });
});

describe("cameraAt and floatAt", () => {
  it("start and end where they began", () => {
    expect(cameraAt(0, 10)).toBeCloseTo(1);
    expect(cameraAt(10, 10)).toBeCloseTo(1);
    expect(cameraAt(5, 10)).toBeCloseTo(1.035);
    expect(floatAt(0, 10, 8)).toBeCloseTo(0);
    expect(floatAt(2.5, 10, 8)).toBeCloseTo(8);
  });
});
