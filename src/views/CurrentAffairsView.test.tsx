import {
  act,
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
function chooseDate(date: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Choose news date/ }));
  const month = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", {month: "long", year: "numeric", timeZone: "UTC"});
  for (let i = 0; i < 12 && !screen.queryByText(month, { exact: true }); i++) {
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
  }
  const label = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", {day: "numeric", month: "long", year: "numeric", timeZone: "UTC"});
  fireEvent.click(screen.getByRole("button", { name: `Select ${label}` }));
}
beforeEach(() => {
  // Published-feed fixtures are independent of the deployment's preview flag.
  // Curated-edition cases explicitly enable the flag below.
  vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "false");
  localStorage.removeItem("pariksha_current_affairs_saved_v1");
  localStorage.removeItem("pariksha_current_affairs_read_v1");
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Current affairs briefing", () => {
  it("shows a visible heading and news illustrations without the removed practice/progress rail", async () => {
    const { container } = show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(
      screen.getByRole("heading", { name: "Current Affairs", level: 1 }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Practice now" })).toBeNull();
    expect(
      container.querySelector(
        ".ca-newsdesk-aside,.ca-calendar,.ca-edition-practice-callout",
      ),
    ).toBeNull();
    expect(
      container.querySelector('.ca-subject-art[data-category="economy"] svg'),
    ).not.toBeNull();
  });

  it("saves just the article ID from the reader and exposes it through the visible Saved control", async () => {
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Monetary policy briefing" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save article" }));
    expect(
      JSON.parse(localStorage.getItem("pariksha_current_affairs_saved_v1")!),
    ).toEqual(["news-1"]);
    expect(
      screen.getByRole("button", { name: "Saved", pressed: true }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to briefings" }));
    fireEvent.click(screen.getByRole("button", { name: /^Saved/ }));
    expect(
      screen.getByRole("button", { name: "Monetary policy briefing" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "State governance briefing" }),
    ).toBeNull();
  });

  it("restores attempted MCQs for the same user without sharing another user's activity", async () => {
    const key = "pariksha_current_affairs_attempted_v1_qa-one";
    localStorage.removeItem(key);
    localStorage.removeItem("pariksha_current_affairs_attempted_v1_qa-two");
    vi.mocked(fetch).mockResolvedValue(
      respond([
        item({
          micro_quiz: {
            question: "Which answer?",
            options: ["First", "Second"],
            correctIndex: 1,
            explanation: "Verified explanation.",
          },
        }),
      ]) as Response,
    );
    const first = show({ userId: "qa-one" });
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("tab", { name: "Practice" }));
    fireEvent.click(screen.getByRole("button", { name: "B. Second" }));
    fireEvent.click(screen.getByRole("button", { name: "Check answer" }));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["news-1"]);
    expect(screen.getByText("1 source-based MCQ · 1 attempted")).toBeTruthy();
    first.unmount();
    const restored = show({ userId: "qa-one" });
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("tab", { name: "Practice" }));
    expect(screen.getByText("1 source-based MCQ · 1 attempted")).toBeTruthy();
    restored.unmount();
    show({ userId: "qa-two" });
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("tab", { name: "Practice" }));
    expect(screen.getByText("1 source-based MCQ · 0 attempted")).toBeTruthy();
    localStorage.removeItem(key);
  });

  it("shows the attributed preview edition on an empty API feed only when enabled", async () => {
    vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "true");
    vi.mocked(fetch).mockResolvedValueOnce(respond([]) as Response);
    show();
    expect(
      await screen.findByText("Curated PIB edition · 11 October 2026"),
    ).toBeTruthy();
    expect(screen.getByText("5 articles")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Practise related PYQs/ }),
    ).toBeNull();
    fireEvent.click(
      screen.getAllByRole("button", { name: /^Quick check:/ })[0],
    );
    expect(
      screen.getByText(
        "KONKAN-26 pairs the Indian Navy with which country’s navy?",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to briefings" }));
    fireEvent.click(screen.getByRole("button", { name: "Read as shorts" }));
    expect(screen.getByText("Story 1 of 5")).toBeTruthy();
    expect(screen.getByRole("link", { name: "PIB" }).getAttribute("href")).toBe(
      "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321915",
    );
  });
  it("keeps published records instead of duplicating a curated source and respects shared dates", async () => {
    vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "true");
    vi.mocked(fetch).mockResolvedValueOnce(
      respond([
        item({
          source_url:
            "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321915",
        }),
      ]) as Response,
    );
    const view = show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(screen.getByText("5 articles")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /KONKAN-26: INS Trishul/ }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Monetary policy briefing" }),
    ).toBeTruthy();
    view.unmount();
    window.history.replaceState({}, "", "/?caDate=2026-09-11");
    vi.mocked(fetch).mockResolvedValueOnce(respond([]) as Response);
    show();
    expect(await screen.findByText("No briefings published yet")).toBeTruthy();
    expect(
      screen.queryByText("Curated PIB edition · 11 October 2026"),
    ).toBeNull();
  });
  it("keeps the attributed edition readable on a server failure and retries the published feed", async () => {
    vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "true");
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 503,
    } as Response);
    show();
    expect(
      await screen.findByText(
        "The published feed is unavailable. Showing the dated curated edition.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("5 articles")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(
      screen.getAllByRole("button", { name: /^Quick check:/ })[0],
    );
    expect(
      screen.getByText(
        "KONKAN-26 pairs the Indian Navy with which country’s navy?",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to briefings" }));
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(
      screen.queryByText(
        "The published feed is unavailable. Showing the dated curated edition.",
      ),
    ).toBeNull();
  });
  it("shows the dated edition before a slow API response completes", async () => {
    vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "true");
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    show();
    await screen.findByText("5 articles");
    expect(screen.queryByText("Preparing your briefing")).toBeNull();
    await act(async () => finish(respond([]) as Response));
    expect(screen.getByText("5 articles")).toBeTruthy();
  });
  it("does not substitute the curated edition for a different requested date on failure", async () => {
    vi.stubEnv("VITE_CURRENT_AFFAIRS_CURATED_PREVIEW", "true");
    window.history.replaceState({}, "", "/?caDate=2026-09-11");
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("5 articles")).toBeNull();
  });
  it("navigates shorts without automatically marking stories read and resets on edition changes", async () => {
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("button", { name: "Read as shorts" }));
    expect(screen.getByText("Story 1 of 2")).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Previous story",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next story" }));
    expect(
      screen.getByRole("heading", { name: "State governance briefing" }),
    ).toBeTruthy();
    expect(localStorage.getItem("pariksha_current_affairs_read_v1")).toBeNull();
    expect(
      (screen.getByRole("button", { name: "Next story" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.keyDown(
      screen.getByRole("region", { name: "Current affairs shorts" }),
      { key: "ArrowLeft" },
    );
    expect(
      screen.getByRole("heading", { name: "Monetary policy briefing" }),
    ).toBeTruthy();
    chooseDate("2026-09-11");
    expect(screen.getByText("Story 1 of 1")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "September briefing" }),
    ).toBeTruthy();
  });
  it("persists explicit read status, restores it in the list, and retains shorts position after the full reader", async () => {
    const view = show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("button", { name: "Read as shorts" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(
      JSON.parse(localStorage.getItem("pariksha_current_affairs_read_v1")!),
    ).toEqual(["news-1"]);
    fireEvent.click(screen.getByRole("button", { name: "Next story" }));
    fireEvent.click(screen.getByRole("button", { name: "Full briefing" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to briefings" }));
    // Returning from the full reader keeps the same story selected.
    expect(screen.getByText("Story 2 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edition list" }));
    expect(screen.getByText("Read", { exact: true })).toBeTruthy();
    view.unmount();
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(screen.getByText("Read", { exact: true })).toBeTruthy();
  });
  it("allows horizontal swipes but keeps vertical scrolling from changing stories", async () => {
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    fireEvent.click(screen.getByRole("button", { name: "Read as shorts" }));
    const shorts = screen.getByRole("region", {
      name: "Current affairs shorts",
    });
    fireEvent.touchStart(shorts, { touches: [{ clientX: 250, clientY: 200 }] });
    fireEvent.touchEnd(shorts, {
      changedTouches: [{ clientX: 150, clientY: 500 }],
    });
    expect(screen.getByText("Story 1 of 2")).toBeTruthy();
    fireEvent.touchStart(shorts, { touches: [{ clientX: 250, clientY: 200 }] });
    fireEvent.touchEnd(shorts, {
      changedTouches: [{ clientX: 100, clientY: 210 }],
    });
    expect(screen.getByText("Story 2 of 2")).toBeTruthy();
  });
  it("uses full publication dates and combines exam, source and search filters", async () => {
    show();
    await screen.findByRole("button", { name: "Monetary policy briefing" });
    expect(
      screen.queryByRole("button", { name: "September briefing" }),
    ).toBeNull();
    chooseDate("2026-09-11");
    expect(
      screen.getByRole("button", { name: "September briefing" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Monetary policy briefing" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All dates" }));
    fireEvent.click(screen.getByText("More filters"));
    fireEvent.change(screen.getByLabelText("Exam"), {
      target: { value: "APPSC" },
    });
    expect(
      screen.getByRole("button", { name: "State governance briefing" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "PIB" }));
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
      screen.queryByRole("button", { name: /Practise related PYQs/ }),
    ).toBeNull();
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
    fireEvent.click(screen.getByText("More filters"));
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

describe("Date navigation on a filtered feed", () => {
  it("keeps the calendar visible for a single edition and fetches a different day", async () => {
    window.history.replaceState({}, "", "/current-affairs?caDate=2026-10-14");
    vi.mocked(fetch).mockResolvedValueOnce(respond([item({ published_date: "2026-10-14" })]) as Response);
    show();
    expect(await screen.findByRole("button", { name: /^Choose news date/ })).toBeVisible();
    vi.mocked(fetch).mockResolvedValueOnce(respond([item({ id: "yesterday", title: "Yesterday's briefing", published_date: "2026-10-13" })]) as Response);
    chooseDate("2026-10-13");
    expect(await screen.findByRole("button", { name: "Yesterday's briefing" })).toBeVisible();
    expect(vi.mocked(fetch).mock.calls.at(-1)?.[0]).toContain("date=2026-10-13");
    expect(window.location.search).toBe("?caDate=2026-10-13");
  });

  it("All dates removes the API date restriction and displays other published days", async () => {
    window.history.replaceState({}, "", "/current-affairs?caDate=2026-10-14");
    vi.mocked(fetch).mockResolvedValueOnce(respond([item({ published_date: "2026-10-14" })]) as Response);
    show();
    await screen.findByRole("button", { name: /^Choose news date/ });
    vi.mocked(fetch).mockResolvedValueOnce(respond(feed) as Response);
    fireEvent.click(screen.getByRole("button", { name: "All dates" }));
    expect(await screen.findByRole("button", { name: "September briefing" })).toBeVisible();
    expect(vi.mocked(fetch).mock.calls.at(-1)?.[0]).not.toContain("&date=");
    expect(window.location.search).toBe("?caDate=all");
  });
});
