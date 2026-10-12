import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileAvatarPicker } from "./ProfileAvatarPicker";
import { avatarPath, profilePhoto } from "../../lib/profileAvatars";
import type { AppUser } from "../../types";
const updateUser = vi.hoisted(() => vi.fn());
vi.mock("../../supabase", () => ({ supabase: { auth: { updateUser } } }));
const user: AppUser = {
  uid: "avatar-test-user",
  email: "test@example.test",
  displayName: "Test Learner",
  photoURL: null,
  emailVerified: true,
  isAnonymous: false,
  getIdToken: async () => "test-token",
};
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
  updateUser.mockReset();
  updateUser.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("Profile portraits", () => {
  it("uses only known bundled portrait IDs and retains the existing account photo as fallback", () => {
    expect(avatarPath("../unknown")).toBeNull();
    expect(
      profilePhoto({
        pariksha_avatar_id: "turban",
        avatar_url: "original.jpg",
      }),
    ).toBe("/avatars/turban.svg");
    expect(
      profilePhoto({ pariksha_avatar_id: "invalid", picture: "original.jpg" }),
    ).toBe("original.jpg");
    expect(
      profilePhoto({ pariksha_avatar_id: null, avatar_url: "uploaded.jpg" }),
    ).toBe("uploaded.jpg");
  });
  it("previews a selection and saves only the portrait preference after an explicit click", async () => {
    render(<ProfileAvatarPicker user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
    fireEvent.click(screen.getByRole("button", { name: "Round glasses" }));
    expect(updateUser).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("img", { name: "Round glasses" })
        .querySelector("image")
        ?.getAttribute("href"),
    ).toBe("/avatars/cartoon-portraits-v3.webp");
    fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));
    expect(
      await screen.findByText(
        "Avatar saved to your account. Leaderboard update queued.",
      ),
    ).toBeTruthy();
    expect(updateUser).toHaveBeenCalledWith({
      data: { pariksha_avatar_id: "round-glasses" },
    });
  });
  it("shows save failures and permits a safe retry without replacing the current avatar", async () => {
    updateUser.mockResolvedValueOnce({ error: new Error("offline") });
    render(
      <ProfileAvatarPicker
        user={{ ...user, photoURL: "/avatars/teal-blazer.svg" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
    fireEvent.click(screen.getByRole("button", { name: "Soft waves" }));
    fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(
        "Avatar saved to your account. Leaderboard update queued.",
      ),
    ).toBeTruthy();
  });
  it("restores the account photo without deleting it and follows authenticated profile updates", async () => {
    const view = render(
      <ProfileAvatarPicker
        user={{ ...user, photoURL: "/avatars/turban.svg" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
    expect(
      screen
        .getByRole("button", { name: "Turban" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Account photo" }));
    fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));
    await screen.findByText(
      "Avatar saved to your account. Leaderboard update queued.",
    );
    expect(updateUser).toHaveBeenCalledWith({
      data: { pariksha_avatar_id: null },
    });
    view.rerender(
      <ProfileAvatarPicker
        user={{ ...user, photoURL: "/avatars/silver-hair.svg" }}
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "Silver hair" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

it("syncs the chosen portrait for leaderboard readers and lets a failed sync retry without rewriting auth metadata", async () => {
  vi.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response);
  render(<ProfileAvatarPicker user={user} />);
  fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
  fireEvent.click(screen.getByRole("button", { name: "Turban" }));
  fireEvent.click(screen.getByRole("button", { name: "Save avatar" }));
  await screen.findByRole("button", { name: "Retry leaderboard update" });
  expect(updateUser).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetch).mock.calls[0][1]?.body).toBe(
    JSON.stringify({ photo_url: "/avatars/turban.svg" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Retry leaderboard update" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Retry leaderboard update" }),
    ).not.toBeInTheDocument(),
  );
  expect(updateUser).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Leaderboard update queued",
  );
});

it("keeps avatar choices hidden until requested and discards an unsaved selection on close", () => {
  render(<ProfileAvatarPicker user={user} />);
  expect(
    screen.queryByRole("group", { name: "Choose an avatar" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
  expect(
    screen.getByRole("dialog", { name: "Choose your avatar" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Turban" }));
  fireEvent.click(screen.getByRole("button", { name: "Close avatar picker" }));
  expect(
    screen.queryByRole("group", { name: "Choose an avatar" }),
  ).not.toBeInTheDocument();
  expect(updateUser).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Change avatar" }));
  expect(screen.getByRole("button", { name: "Account photo" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
