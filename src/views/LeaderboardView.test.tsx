import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaderboardView } from "./LeaderboardView";
import type { AppUser } from "../types";
import type { UserStats } from "../lib/stats";
const user: AppUser = {
  uid: "my-user",
  displayName: "My Learner",
  email: "me@example.test",
  photoURL: "/avatars/round-glasses.svg",
  emailVerified: true,
  isAnonymous: false,
  getIdToken: async () => "fixture-token",
};
const stats: UserStats = {
  xp: 200,
  totalAnswered: 20,
  streak: 1,
  lastActiveDate: "",
  bySubject: {},
  byPattern: {},
  byTopic: {},
  recentAttempts: [],
  dailyActivity: {},
};
const entries = [
  {
    rank: 1,
    name: "My Learner",
    is_me: true,
    photo_url: "/avatars/teal-blazer.svg",
    score: 300,
    accuracy: 70,
    streak: 2,
    attempts: 20,
    correct: 14,
  },
  {
    rank: 2,
    name: "Other Learner",
    is_me: false,
    photo_url: "/avatars/headscarf.svg",
    score: 200,
    accuracy: 60,
    streak: 1,
    attempts: 20,
    correct: 12,
  },
  {
    rank: 3,
    name: "Photo Learner",
    is_me: false,
    photo_url: "https://example.test/learner.jpg",
    score: 100,
    accuracy: 50,
    streak: 1,
    attempts: 10,
    correct: 5,
  },
];
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          entries,
          my_entry: entries[0],
          my_rank: 1,
          total_aspirants: 3,
        }),
      }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("Leaderboard profile avatars", () => {
  it("shows the current profile avatar in the spotlight, podium and row, and uses other members’ API photos", async () => {
    render(<LeaderboardView user={user} stats={stats} />);
    const portraits = await screen.findAllByRole("img", {
      name: "My Learner avatar",
    });
    expect(portraits).toHaveLength(3);
    for (const portrait of portraits) {
      expect(portrait.querySelector("image")).toHaveAttribute(
        "href",
        "/avatars/cartoon-portraits-v3.webp",
      );
      expect(portrait.querySelector("image")).toHaveAttribute("x", "-200");
    }
    expect(
      screen.getAllByRole("img", { name: "Other Learner avatar" }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("img", { name: "Photo Learner avatar" }),
    ).toHaveLength(2);
  });
  it("follows a profile change without using the older avatar returned by the leaderboard", async () => {
    const { rerender } = render(<LeaderboardView user={user} stats={stats} />);
    await screen.findAllByRole("img", { name: "My Learner avatar" });
    rerender(
      <LeaderboardView
        user={{ ...user, photoURL: "/avatars/turban.svg" }}
        stats={stats}
      />,
    );
    await waitFor(() => {
      for (const portrait of screen.getAllByRole("img", {
        name: "My Learner avatar",
      }))
        expect(portrait.querySelector("image")).toHaveAttribute("y", "-100");
    });
  });
  it("falls back to initials for missing, invalid and failed image sources", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        entries: entries.map((entry) => ({
          ...entry,
          photo_url: "javascript:invalid",
        })),
        my_rank: 1,
        total_aspirants: 3,
      }),
    } as Response);
    render(
      <LeaderboardView user={{ ...user, photoURL: null }} stats={stats} />,
    );
    expect(await screen.findAllByLabelText("My Learner initials")).toHaveLength(
      3,
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    cleanup();
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ entries, my_rank: 1, total_aspirants: 3 }),
    } as Response);
    render(<LeaderboardView user={user} stats={stats} />);
    const portrait = (
      await screen.findAllByRole("img", { name: "My Learner avatar" })
    )[0];
    fireEvent.error(portrait.querySelector("image")!);
    expect(screen.getByLabelText("My Learner initials")).toBeInTheDocument();
  });
});
