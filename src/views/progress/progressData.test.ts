import { describe, expect, it } from "vitest";
import { progressData } from "./progressData";
import type { UserStats } from "../../lib/stats";

const empty: UserStats = {
  bySubject: {},
  byTopic: {},
  byPattern: {},
  totalAnswered: 0,
  streak: 0,
  lastActiveDate: "",
  xp: 0,
  recentAttempts: [],
  dailyActivity: {},
};

describe("progress insights", () => {
  it("leaves accuracy unknown when answered counts have no subject results", () => {
    const data = progressData({ ...empty, totalAnswered: 25 });
    expect(data.totalAnswered).toBe(25);
    expect(data.overallAccuracy).toBeNull();
    expect(data.focus).toBeNull();
  });
  it("uses the measured accuracy denominator instead of counting untagged answers as wrong", () => {
    const data = progressData({
      ...empty,
      totalAnswered: 20,
      bySubject: { Polity: { correct: 8, total: 10 } },
    });
    expect(data.totalAnswered).toBe(20);
    expect(data.taggedAnswered).toBe(10);
    expect(data.overallAccuracy).toBe(80);
    expect(data.focus).toBeNull();
  });
  it("does not label a strong subject as a weakness simply because it ranks last", () => {
    const data = progressData({
      ...empty,
      bySubject: {
        History: { correct: 5, total: 5 },
        Polity: { correct: 4, total: 5 },
      },
      byTopic: {
        topic: {
          subject: "History",
          topic: "Modern India",
          subtopic: "",
          correct: 2,
          total: 2,
        },
      },
    });
    expect(data.focus).toBeNull();
  });
  it("selects a measured low-accuracy topic and preserves its sample size", () => {
    const data = progressData({
      ...empty,
      byTopic: {
        low: {
          subject: "Polity",
          topic: "Preamble",
          subtopic: "",
          correct: 1,
          total: 3,
        },
        good: {
          subject: "History",
          topic: "Modern India",
          subtopic: "",
          correct: 5,
          total: 5,
        },
      },
    });
    expect(data.focus).toMatchObject({
      subject: "Polity",
      topic: "Preamble",
      accuracy: 33,
      total: 3,
    });
  });
  it("uses local calendar dates for the weekly chart, including just after midnight", () => {
    const data = progressData(
      { ...empty, dailyActivity: { "2026-10-12": 9, "2026-10-11": 4 } },
      new Date(2026, 9, 12, 0, 15),
    );
    expect(data.week[6]).toMatchObject({ key: "2026-10-12", count: 9 });
    expect(data.week[5]).toMatchObject({ key: "2026-10-11", count: 4 });
    expect(new Set(data.week.map((day) => day.key)).size).toBe(7);
  });
  it("does not show an expired streak as current and does not invent missing timing data", () => {
    expect(
      progressData(
        { ...empty, streak: 7, lastActiveDate: "2026-10-09" },
        new Date(2026, 9, 12),
      ).streak,
    ).toBe(0);
    expect(
      progressData(
        { ...empty, streak: 7, lastActiveDate: "2026-10-11" },
        new Date(2026, 9, 12),
      ).streak,
    ).toBe(7);
    expect(progressData(empty).averagePace).toBeNull();
  });
});
