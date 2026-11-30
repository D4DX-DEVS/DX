import { describe, expect, it } from "vitest";
import { coverRect, frameAt, poseAt, totalFrames, type ReelSettings } from "./plan";

const base: ReelSettings = { screens: 3, hold: 2, fade: 0.5, fps: 30, motion: "push" };

describe("totalFrames", () => {
  it("covers every screen's hold", () => {
    expect(totalFrames(base)).toBe(180);
  });
  it("is never zero", () => {
    expect(totalFrames({ ...base, screens: 1, hold: 0.001 })).toBe(1);
  });
});

describe("frameAt", () => {
  it("shows the first screen alone at the start", () => {
    expect(frameAt(0, base)).toEqual({ current: 0, currentAge: 0, next: null, nextAlpha: 0 });
  });
  it("fades the next screen in over the last half second", () => {
    const f = frameAt(1.75, base);
    expect(f.current).toBe(0);
    expect(f.next).toBe(1);
    expect(f.nextAlpha).toBeCloseTo(0.5);
  });
  it("fades the first screen back in after the last, so the video loops", () => {
    const f = frameAt(5.9, base);
    expect(f.current).toBe(2);
    expect(f.next).toBe(0);
    expect(f.nextAlpha).toBeGreaterThan(0.9);
  });
  it("wraps times past the end", () => {
    expect(frameAt(6.25, base).current).toBe(0);
  });
  it("never fades with a single screen", () => {
    expect(frameAt(1.9, { ...base, screens: 1 }).next).toBeNull();
  });
});

describe("poseAt", () => {
  it("starts a slide off to the right and ends in place", () => {
    const s = { ...base, motion: "slide" as const };
    expect(poseAt(-s.fade, s).x).toBeCloseTo(0.16);
    expect(poseAt(5, s).x).toBeCloseTo(0);
  });
  it("keeps the pose where the move ended", () => {
    const s = { ...base, motion: "zoom" as const };
    expect(poseAt(100, s).scale).toBeCloseTo(poseAt(s.hold, s).scale);
  });
});

describe("coverRect", () => {
  it("crops a tall picture evenly top and bottom", () => {
    expect(coverRect(100, 200, 100, 100)).toEqual({ w: 100, h: 200, x: 0, y: -50 });
  });
  it("crops a wide picture evenly left and right", () => {
    expect(coverRect(400, 100, 200, 100)).toEqual({ w: 400, h: 100, x: -100, y: 0 });
  });
});
