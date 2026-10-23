import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HomeView } from "./HomeView";
import { HomeView as MobileHome } from "./HomeView.android";
import { localDateStr, type UserStats } from "../lib/stats";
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
const props = (count = 0) => ({
  userId: "focus-test",
  userDisplayName: "Learner",
  catalogSummary: null,
  commissionMap: {
    UPSC: {
      Prelims: {
        years: [2025],
        count: 100,
        yearCounts: { 2025: 100 },
        fullName: "UPSC Prelims",
        difficulty: {},
      },
    },
  },
  stats: {
    ...empty,
    totalAnswered: count,
    bySubject: count
      ? { Polity: { total: count, correct: count } }
      : empty.bySubject,
    dailyActivity: { [localDateStr()]: count },
  },
  startPractice: vi.fn(),
  startCommissionPractice: vi.fn(),
  setView: vi.fn(),
  openQuestionBankHome: vi.fn(),
  openExam: vi.fn(),
});
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("pyq_targetcommission_focus-test", "UPSC");
  localStorage.setItem("pyq_targetcommission_selected_focus-test", "true");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("daily card home integration", () => {
  it("does not announce completion because a near-complete percentage rounds to 100", () => {
    localStorage.setItem("pyq_dailygoal_focus-test", "200");
    const p = props(199);
    render(<HomeView {...p} />);
    expect(
      screen.getByRole("progressbar", { name: "Today’s question goal" }),
    ).toHaveAttribute("aria-valuenow", "199");
    expect(screen.getByText('99%')).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Continue practice" }),
    );
    expect(p.startCommissionPractice).toHaveBeenCalledWith("UPSC", 1);
    expect(p.setView).not.toHaveBeenCalled();
  });
  it("routes completed goals to progress without starting another session", () => {
    localStorage.setItem("pyq_dailygoal_focus-test", "20");
    const p = props(20);
    render(<HomeView {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Review my progress" }));
    expect(p.setView).toHaveBeenCalledWith("dashboard");
    expect(p.startCommissionPractice).not.toHaveBeenCalled();
  });
  it("preserves the existing first free-paper action on mobile", () => {
    const p = props();
    render(<MobileHome {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Start free paper" }));
    expect(p.startPractice).toHaveBeenCalledWith("UPSC Prelims", 2025);
    expect(p.startCommissionPractice).not.toHaveBeenCalled();
  });
  it("opens AI from the in-flow mobile shortcut without starting practice", () => {
    const p = props();
    render(<MobileHome {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask Pariksha" }));
    expect(p.setView).toHaveBeenCalledWith("ai-copilot");
    expect(p.startPractice).not.toHaveBeenCalled();
    expect(p.startCommissionPractice).not.toHaveBeenCalled();
  });
  it("restores the production mobile Home sections and opens the selected free paper", () => {
    const p = props(5);
    render(<MobileHome {...p} />);
    expect(screen.getByRole('region', { name: 'Your progress' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Preparation plan and progress' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Free paper · UPSC' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open UPSC Prelims · 2025' }));
    expect(p.openExam).toHaveBeenCalledWith('UPSC Prelims', 'UPSC', 'Prelims', 2025);
    expect(p.startPractice).not.toHaveBeenCalled();
  });
  it("shows weighted accuracy and an expired streak honestly in the compact strip", () => {
    const p = props(20);
    p.stats.bySubject = { History: { total: 15, correct: 12 }, Polity: { total: 5, correct: 2 } };
    p.stats.streak = 9;
    p.stats.lastActiveDate = '2000-01-01';
    render(<MobileHome {...p} />);
    expect(screen.getByText('70%')).toBeVisible();
    expect(screen.getByText('0 days')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'View accuracy: 70%' }));
    expect(p.setView).toHaveBeenCalledWith('dashboard');
  });
  it("starts the button animation only when the shortcut enters view", () => {
    let observeEntry: IntersectionObserverCallback;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { observeEntry = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    render(<MobileHome {...props()} />);
    const button = screen.getByRole('button', { name: 'Ask Pariksha' });
    expect(button).toHaveAttribute('data-animate', 'false');
    expect(observe).toHaveBeenCalledWith(button);
    // Native observer notification arrives independently of user input.
    act(() => observeEntry([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(button).toHaveAttribute('data-animate', 'true');
    expect(disconnect).toHaveBeenCalled();
  });
  it("recovers malformed goals and provides a library fallback when session creation is unavailable", () => {
    localStorage.setItem("pyq_dailygoal_focus-test", "not-a-goal");
    const p = { ...props(2), startCommissionPractice: undefined };
    render(<MobileHome {...p} />);
    expect(
      screen.getByRole("progressbar", { name: "Today’s question goal" }),
    ).toHaveAttribute("aria-valuemax", "20");
    fireEvent.click(
      screen.getByRole("button", { name: "Continue practice" }),
    );
    expect(p.openQuestionBankHome).toHaveBeenCalledOnce();
  });
});
