import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AccuracyTrend, answerTrend } from "./AccuracyTrend";
import type { RecentAttempt } from "../../lib/stats";
const attempts: RecentAttempt[] = [false, true, true, false, true, false]
  .map((correct) => ({
    correct,
    q: "Question",
    subject: "Polity",
    topic: "Preamble",
    time: "30s",
  }))
  .reverse();
afterEach(cleanup);
describe("measured answer trend", () => {
  it("uses chronological rolling windows without changing the supplied order", () => {
    const before = JSON.stringify(attempts);
    const points = answerTrend(attempts);
    expect(points[0]).toEqual({ correct: 0, count: 1, accuracy: 0 });
    expect(points[5]).toEqual({ correct: 3, count: 5, accuracy: 60 });
    expect(JSON.stringify(attempts)).toBe(before);
  });
  it("shows an honest empty state instead of inventing a line", () => {
    render(<AccuracyTrend attempts={attempts.slice(0, 1)} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      screen.getByText("Your next answers will tell the story."),
    ).toBeVisible();
  });
  it("allows keyboard-accessible inspection of actual trend points and respects endpoints", () => {
    render(<AccuracyTrend attempts={attempts} />);
    expect(screen.getByText("60%")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Next trend point" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Previous trend point" }),
    );
    expect(screen.getByText("point 5 of 6", { exact: false })).toBeVisible();
    for (let i = 0; i < 4; i++)
      fireEvent.click(
        screen.getByRole("button", { name: "Previous trend point" }),
      );
    expect(
      screen.getByRole("button", { name: "Previous trend point" }),
    ).toBeDisabled();
    expect(screen.getByText("0%")).toBeVisible();
  });
});
