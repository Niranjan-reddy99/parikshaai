import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePrepSignals } from "./HomePrepSignals";
import { localDateStr, type UserStats } from "../lib/stats";
const empty: UserStats = {
  bySubject: {},
  byTopic: {},
  byPattern: {},
  streak: 0,
  lastActiveDate: "",
  xp: 0,
  totalAnswered: 0,
  recentAttempts: [],
  dailyActivity: {},
};
const props = {
  commission: "UPSC",
  commissionLabel: "UPSC (Civil Services)",
  dailyGoal: 20,
  onEditGoals: vi.fn(),
};
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});
describe("Home preparation summary", () => {
  it("shows an honest empty summary and opens existing goal settings", () => {
    render(<HomePrepSignals {...props} stats={empty} />);
    const plan = screen.getByRole("region", { name: "Tune Today’s Focus" });
    expect(within(plan).getAllByText("Not enough practice yet")).toHaveLength(
      2,
    );
    expect(screen.getByText("—")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update goals" }));
    expect(props.onEditGoals).toHaveBeenCalledOnce();
  });
  it("uses weighted accuracy and sufficient subject samples rather than one-question rankings", () => {
    render(
      <HomePrepSignals
        {...props}
        stats={{
          ...empty,
          totalAnswered: 21,
          bySubject: {
            History: { total: 15, correct: 12 },
            Polity: { total: 5, correct: 2 },
            Tiny: { total: 1, correct: 1 },
          },
        }}
      />,
    );
    expect(screen.getByText("71%")).toBeInTheDocument();
    expect(screen.getByText("History")).toBeInTheDocument();
    expect(screen.getByText("Polity")).toBeInTheDocument();
    expect(screen.queryByText("Tiny")).not.toBeInTheDocument();
    expect(screen.getByText("21")).toBeInTheDocument();
  });
  it("does not invent a weak subject or repeat the only ranked subject", () => {
    render(
      <HomePrepSignals
        {...props}
        stats={{ ...empty, bySubject: { History: { total: 10, correct: 9 } } }}
      />,
    );
    expect(screen.getByText("History")).toBeInTheDocument();
    expect(screen.getByText("Not enough practice yet")).toBeInTheDocument();
  });
  it("marks actual local calendar activity and does not show an expired streak", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 12, 10));
    const yesterday = new Date(2026, 9, 11, 10);
    render(
      <HomePrepSignals
        {...props}
        stats={{
          ...empty,
          streak: 8,
          lastActiveDate: "2026-10-01",
          dailyActivity: { [localDateStr(yesterday)]: 4, [localDateStr()]: 2 },
        }}
      />,
    );
    const week = screen.getByLabelText(
      "Practice activity over the last seven days",
    );
    expect(week.querySelectorAll('[data-active="true"]')).toHaveLength(2);
    expect(week.querySelector('[data-today="true"]')).toHaveAttribute(
      "aria-label",
      expect.stringContaining("2 questions, today"),
    );
    const region = screen.getByRole("region", { name: "PROGRESS SIGNALS" });
    const streak = within(region).getByText("Streak").parentElement!;
    expect(streak.textContent).toBe("Streak0 days");
  });
});
