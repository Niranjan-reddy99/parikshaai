import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentAffairsItem } from "../types";
import { CurrentAffairsView } from "./CurrentAffairsView";

const item = (changes: Partial<CurrentAffairsItem>): CurrentAffairsItem => ({
  id: "news-1",
  title: "Monetary policy briefing",
  summary: "Published economy summary.",
  source: "PIB",
  published_date: "2026-10-11",
  subject: "Economy",
  topic: "Monetary policy",
  gs_paper: ["GS 3"],
  exam_relevance: ["UPSC"],
  linked_question_ids: ["q-1", "q-2"],
  linked_questions: [],
  ...changes,
});
const feed = [
  item({}),
  item({
    id: "news-2",
    title: "State governance briefing",
    source: "The Indian Express",
    subject: "Polity",
    gs_paper: ["GS 2"],
    exam_relevance: ["APPSC"],
    linked_question_ids: [],
  }),
  item({
    id: "old-news",
    title: "September briefing",
    published_date: "2026-09-11",
  }),
];
function respond(items: CurrentAffairsItem[] = feed) {
  return { ok: true, json: async () => ({ items }) };
}
function show(props = {}) {
  return render(<CurrentAffairsView setView={vi.fn()} {...props} />);
}
beforeEach(() => {
  localStorage.removeItem("pariksha_current_affairs_saved_v1");
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Current affairs briefing", () => {
  it("uses full publication dates and combines exam, source and search filters", async () => {
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(
      screen.queryByRole("button", { name: "September briefing" }),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Edition"), {
      target: { value: "2026-09-11" },
    });
    expect(
      screen.getByRole("button", { name: "September briefing" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Monetary policy briefing" }),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Edition"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Exam"), {
      target: { value: "APPSC" },
    });
    expect(
      screen.getByRole("button", { name: "State governance briefing" }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Source"), {
      target: { value: "PIB" },
    });
    expect(screen.getByText("No articles match these filters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Monetary policy briefing" },
    });
    expect(
      screen.queryByRole("button", { name: "State governance briefing" }),
    ).toBeNull();
  });
  it("shows an actionable error and retries without substituting sample news", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Monetary policy briefing" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(
      await screen.findByRole("button", { name: "Monetary policy briefing" }),
    ).toBeTruthy();
  });
  it("handles an empty published feed and does not offer invented questions", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(respond([]) as Response);
    show();
    expect(await screen.findByText("No briefings published yet")).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: /Practise related PYQs/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.queryByText(/4-Day Streak/)).toBeNull();
  });
  it("saves on this device and offers a saved-article filter", async () => {
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(
      screen.getByRole("button", { name: "Save Monetary policy briefing" }),
    );
    expect(
      JSON.parse(localStorage.getItem("pariksha_current_affairs_saved_v1")!),
    ).toEqual(["news-1"]);
    fireEvent.click(screen.getByRole("button", { name: /^Saved/ }));
    expect(
      screen.queryByRole("button", { name: "State governance briefing" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Unsave Monetary policy briefing" }),
    );
    expect(screen.getByText("No saved articles match")).toBeTruthy();
  });
  it("checks only a supplied quiz and resets it when another article opens", async () => {
    const quiz = {
      question: "Which institution publishes this report?",
      options: ["RBI", "SEBI"],
      correctIndex: 0,
      explanation: "The supplied explanation.",
    };
    vi.mocked(fetch).mockResolvedValueOnce(
      respond([item({ micro_quiz: quiz }), feed[1]]) as Response,
    );
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Monetary policy briefing" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Quick check" }));
    expect(
      (
        screen.getByRole("button", {
          name: "Check answer",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "A. RBI" }));
    fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
    expect(screen.getByText("Correct answer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to briefings" }));
    fireEvent.click(
      screen.getByRole("button", { name: "State governance briefing" }),
    );
    expect(screen.queryByRole("button", { name: "Quick check" })).toBeNull();
    expect(screen.queryByText("Correct answer.")).toBeNull();
  });
  it("passes only the linked IDs in the filtered edition to practice", async () => {
    const startPYQPractice = vi.fn();
    show({ startPYQPractice });
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.change(screen.getByLabelText("Exam"), {
      target: { value: "UPSC" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Practise related PYQs/ }),
    );
    expect(startPYQPractice).toHaveBeenCalledWith(
      expect.objectContaining({
        questionIds: ["q-1", "q-2"],
        commission: "UPSC",
        count: 2,
      }),
    );
    await waitFor(() => expect(startPYQPractice).toHaveBeenCalledTimes(1));
  });
});
