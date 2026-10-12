import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { DashboardView } from "./DashboardView";
import { DashboardView as MobileDashboard } from "./DashboardView.android";
import type { UserStats } from "../lib/stats";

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
const stats: UserStats = {
  ...empty,
  totalAnswered: 10,
  bySubject: { Polity: { correct: 4, total: 10 } },
  byTopic: {
    preamble: {
      subject: "Polity",
      topic: "Preamble",
      subtopic: "",
      correct: 1,
      total: 3,
    },
  },
  recentAttempts: [
    {
      q: "A recent correct question",
      subject: "Polity",
      topic: "Rights",
      correct: true,
      time: "20s",
    },
    {
      q: "A recent question to revisit",
      subject: "Polity",
      topic: "Preamble",
      correct: false,
      time: "1m 10s",
    },
  ],
};
function props(data = stats) {
  return {
    user: { uid: "fixture", displayName: "Naresh Reddy" },
    stats: data,
    availableSubjects: ["Polity"],
    commissionMap: {},
    setView: vi.fn(),
    startPractice: vi.fn(),
    onOpenFeed: vi.fn(),
  };
}
afterEach(cleanup);

describe("responsive progress page", () => {
  it("gives new users one usable starting action without invented scores", () => {
    const p = props(empty);
    render(<DashboardView {...p} />);
    expect(
      screen.getByRole("heading", { name: "My Progress", level: 1 }),
    ).toBeVisible();
    expect(
      screen.queryByText(/Exam Ready|Exam readiness|0%/),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find a paper" }));
    expect(p.setView).toHaveBeenCalledWith("home");
  });
  it("shows actual subject accuracy and opens the relevant library instead of an arbitrary paper", () => {
    const p = props();
    render(<DashboardView {...p} />);
    expect(
      screen.getByRole("progressbar", { name: "Polity accuracy" }),
    ).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByText("Revisit Preamble")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Explore Polity" }));
    expect(p.onOpenFeed).toHaveBeenCalledWith("Polity");
    expect(p.startPractice).not.toHaveBeenCalled();
  });
  it("filters recent answers for revision and restores all answers", () => {
    render(<DashboardView {...props()} />);
    fireEvent.click(screen.getByRole("tab", { name: /Recent answers/ }));
    fireEvent.click(screen.getByRole("button", { name: /To revisit 1/ }));
    expect(
      screen.queryByText("A recent correct question"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("A recent question to revisit")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "All answers" }));
    expect(screen.getByText("A recent correct question")).toBeVisible();
  });
  it("keeps insights optional and reports missing timing honestly", () => {
    render(<DashboardView {...props({ ...stats, recentAttempts: [] })} />);
    const disclosure = screen
      .getByText("More practice insights")
      .closest("details")!;
    expect(disclosure).not.toHaveAttribute("open");
    fireEvent.click(within(disclosure).getByText("More practice insights"));
    disclosure.open = true;
    expect(
      screen.getByRole("region", { name: "Practice summary" }),
    ).toHaveTextContent("Average answer time—");
    fireEvent.click(screen.getByRole("tab", { name: "Recent answers" }));
    expect(
      screen.getByText(
        "Recent answers will appear after your next practice session.",
      ),
    ).toBeVisible();
  });
  it("avoids passing unavailable subject names into the navigation filter", () => {
    const p = { ...props(), availableSubjects: ["History"] };
    render(<DashboardView {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Browse subjects" }));
    expect(p.onOpenFeed).toHaveBeenCalledWith(undefined);
  });
  it("provides functional navigation when the optional library callback is absent", () => {
    const p = { ...props(), onOpenFeed: undefined };
    render(<MobileDashboard {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Explore Polity" }));
    expect(p.setView).toHaveBeenCalledWith("feed");
  });
  it("does not show a zero accuracy when subject results are unavailable", () => {
    render(<DashboardView {...props({ ...empty, totalAnswered: 12 })} />);
    expect(screen.getByText("No subject results yet")).toBeVisible();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });
  it("sorts subject cards by measured accuracy and opens an individual subject", () => {
    const p = props({
      ...stats,
      bySubject: {
        Polity: { correct: 4, total: 10 },
        History: { correct: 1, total: 5 },
        Geography: { correct: 8, total: 10 },
      },
    });
    p.availableSubjects = ["Polity", "History", "Geography"];
    render(<DashboardView {...p} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Sort subjects" }), {
      target: { value: "accuracy" },
    });
    expect(screen.getAllByRole("progressbar")[0]).toHaveAttribute(
      "aria-label",
      "History accuracy",
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Explore History questions",
      }),
    );
    expect(p.onOpenFeed).toHaveBeenCalledWith("History");
  });
  it("keeps the summary and recent accuracy tied to their distinct actual samples", () => {
    render(
      <DashboardView
        {...props({
          ...stats,
          recentAttempts: Array.from({ length: 5 }, (_, i) => ({
            ...stats.recentAttempts[0],
            correct: i < 3,
          })),
        })}
      />,
    );
    expect(screen.getByText("4 correct / 10 answered")).toBeVisible();
    expect(
      screen.getByText("60%", { selector: ".pg-trend-readout strong" }),
    ).toBeVisible();
    expect(
      within(
        screen.getByRole("region", { name: "Practice summary" }),
      ).getByText("40%"),
    ).toBeVisible();
  });
  it("supports keyboard switching between the overview and recent answers", () => {
    render(<DashboardView {...props()} />);
    const overview = screen.getByRole("tab", { name: "Overview" });
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    const answers = screen.getByRole("tab", { name: /Recent answers/ });
    expect(answers).toHaveAttribute("aria-selected", "true");
    expect(answers).toHaveFocus();
    expect(screen.getByText("A recent correct question")).toBeVisible();
    fireEvent.keyDown(answers, { key: "Home" });
    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(
      screen.queryByText("A recent correct question"),
    ).not.toBeInTheDocument();
  });
});
