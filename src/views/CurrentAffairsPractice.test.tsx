import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CurrentAffairsPractice,
  hasCurrentAffairsQuiz,
} from "./CurrentAffairsPractice";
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
describe("edition practice", () => {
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
