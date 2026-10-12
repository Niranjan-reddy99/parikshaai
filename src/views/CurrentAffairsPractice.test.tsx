import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CurrentAffairsPractice,
  hasCurrentAffairsQuiz,
} from "./CurrentAffairsPractice";
import { CurrentAffairsProgress } from "./CurrentAffairsProgress";
import type { CurrentAffairsItem } from "../types";
const story = (id: string, date = "2026-10-11"): CurrentAffairsItem => ({
  id,
  source: "PIB",
  published_date: date,
  title: id,
  summary: "Summary",
  subject: "Economy",
  topic: "Economy",
  linked_question_ids: [],
  linked_questions: [],
  gs_paper: ["GS 3"],
  exam_relevance: ["UPSC"],
  micro_quiz: {
    question: `Question ${id}`,
    options: ["First", "Second"],
    correctIndex: 1,
    explanation: "Sourced explanation.",
  },
});
afterEach(cleanup);
describe("edition practice and progress", () => {
  it("uses a reading summary rather than an inactive calendar for a single loaded edition", () => {
    render(
      <CurrentAffairsProgress
        items={[story("one")]}
        selectedDate="2026-10-11"
        read={new Set(["one"])}
        attempted={new Set()}
        onDate={vi.fn()}
        onPractice={vi.fn()}
        quizCount={1}
        attemptedCount={0}
      />,
    );
    expect(screen.getByText("1 of 1 articles marked read")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Articles marked read" }),
    ).toHaveAttribute("value", "1");
    expect(
      screen.queryByRole("button", { name: "Previous available month" }),
    ).toBeNull();
  });

  it("requires an answer, records each submission once, and reports the actual session score", () => {
    const onAttempt = vi.fn();
    render(
      <CurrentAffairsPractice
        items={[story("one"), story("two")]}
        onAttempt={onAttempt}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Check answer" })).toBeDisabled();
    expect(onAttempt).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "A. First" }));
    fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
    expect(screen.getByText("The correct answer is B.")).toBeTruthy();
    expect(onAttempt).toHaveBeenCalledExactlyOnceWith("one");
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    fireEvent.click(screen.getByRole("button", { name: "B. Second" }));
    fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
    expect(onAttempt.mock.calls).toEqual([["one"], ["two"]]);
    fireEvent.click(screen.getByRole("button", { name: "See results" }));
    expect(screen.getByText("1 of 2 correct in this session.")).toBeTruthy();
  });
  it("distinguishes partial reading from all MCQs attempted and disables unpublished dates", () => {
    const items = [story("one"), story("two"), story("older", "2026-09-10")];
    const onDate = vi.fn();
    const props = {
      items,
      selectedDate: "2026-10-11",
      read: new Set(["one"]),
      attempted: new Set(["one"]),
      onDate,
      onPractice: vi.fn(),
      quizCount: 2,
      attemptedCount: 1,
    };
    const { rerender } = render(<CurrentAffairsProgress {...props} />);
    expect(
      screen.getByRole("button", { name: "11 October 2026 · In progress" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", {
        name: "12 October 2026 · No loaded edition",
      }),
    ).toBeDisabled();
    rerender(
      <CurrentAffairsProgress {...props} attempted={new Set(["one", "two"])} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "11 October 2026 · MCQs attempted" }),
    );
    expect(onDate).toHaveBeenCalledWith("2026-10-11");
    fireEvent.click(
      screen.getByRole("button", { name: "Previous available month" }),
    );
    expect(
      screen.getByRole("button", { name: "10 September 2026 · Not started" }),
    ).toBeEnabled();
  });
  it("excludes incomplete or invalid answer keys from edition practice", () => {
    expect(
      hasCurrentAffairsQuiz({ ...story("missing"), micro_quiz: null }),
    ).toBe(false);
    expect(
      hasCurrentAffairsQuiz({
        ...story("invalid"),
        micro_quiz: {
          question: "Question",
          options: ["Only"],
          correctIndex: 3,
          explanation: "",
        },
      }),
    ).toBe(false);
  });
});
