import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileView } from "./ProfileView";
import { ProfileView as MobileProfileView } from "./ProfileView.android";
import type { AppUser } from "../types";
import type { UserStats } from "../lib/stats";
const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  updateDisplayName: vi.fn(),
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
}));
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ updateDisplayName: mocks.updateDisplayName }),
}));
vi.mock("../supabase", () => ({
  supabase: {
    auth: { updateUser: mocks.updateUser },
    storage: {
      from: () => ({ upload: mocks.upload, getPublicUrl: mocks.getPublicUrl }),
    },
  },
}));
const user: AppUser = {
  uid: "profile-qa",
  email: "learner@example.test",
  displayName: "Test Learner",
  photoURL: "/avatars/turban.svg",
  emailVerified: true,
  isAnonymous: false,
  getIdToken: async () => "fixture-token",
};
const empty: UserStats = {
  xp: 0,
  streak: 0,
  lastActiveDate: "",
  totalAnswered: 0,
  bySubject: {},
  byTopic: {},
  byPattern: {},
  dailyActivity: {},
  recentAttempts: [],
};
function mount(overrides = {}) {
  const props = {
    user,
    stats: empty,
    commissionMap: { UPSC: {}, APPSC: {} } as any,
    handleLogout: vi.fn(),
    onUpgrade: vi.fn(),
    setView: vi.fn(),
    isPremium: false,
    ...overrides,
  };
  render(<ProfileView {...props} />);
  return props;
}
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.upload.mockResolvedValue({ data: { path: "photo.jpg" }, error: null });
  mocks.getPublicUrl.mockReturnValue({
    data: { publicUrl: "https://example.test/photo.jpg" },
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("Responsive profile", () => {
  it("uses one responsive page for mobile and desktop, and shows honest empty progress", () => {
    expect(MobileProfileView).toBe(ProfileView);
    const props = mount();
    expect(
      screen.getByText("Your first chapter starts here."),
    ).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find a paper" }));
    expect(props.setView).toHaveBeenCalledWith("home");
  });
  it("retains existing preferences and persists goals, primary target and multiple exam interests independently", () => {
    localStorage.setItem("pyq_dailygoal_profile-qa", "75");
    localStorage.setItem("pyq_targetcommission_profile-qa", "APPSC");
    localStorage.setItem("pyq_commissions_profile-qa", '["UPSC"]');
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Preparation" }));
    expect(
      screen.getByRole("button", { name: "75 questions" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "30 questions" }));
    expect(localStorage.getItem("pyq_dailygoal_profile-qa")).toBe("30");
    fireEvent.change(screen.getByLabelText("Primary target exam"), {
      target: { value: "UPSC" },
    });
    expect(localStorage.getItem("pyq_targetcommission_profile-qa")).toBe(
      "UPSC",
    );
    expect(
      localStorage.getItem("pyq_targetcommission_selected_profile-qa"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "APPSC" }));
    expect(
      JSON.parse(localStorage.getItem("pyq_commissions_profile-qa")!),
    ).toEqual(["UPSC", "APPSC"]);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: "Preparation" }));
    expect(
      screen.getByRole("button", { name: "30 questions" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
  it("reports storage failures without changing the selected goal", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Preparation" }));
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(screen.getByRole("button", { name: "50 questions" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t save your preferences",
    );
    expect(
      screen.getByRole("button", { name: "20 questions" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
  it("keeps the name editor open on auth failure and supports a successful retry", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: new Error("offline") });
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "New Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn’t save your name",
      ),
    );
    expect(screen.getByLabelText("Display name")).toHaveValue("New Name");
    expect(mocks.updateDisplayName).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(mocks.updateDisplayName).toHaveBeenCalledWith("New Name"),
    );
    expect(mocks.updateUser).toHaveBeenLastCalledWith({
      data: { full_name: "New Name" },
    });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Display name saved",
      ),
    );
  });
  it("distinguishes an account save from a failed backend sync", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "New Name" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Name saved to your account. Progress pages may take longer",
      ),
    );
    expect(
      localStorage.getItem("pariksha_profile_sync_v1:profile-qa"),
    ).toBeNull();
  });
  it("preserves the current portrait when photo metadata fails and validates uploads", async () => {
    mount();
    const input = document.querySelector("input[type=file]")!;
    fireEvent.change(input, {
      target: {
        files: [new File(["bad"], "file.txt", { type: "text/plain" })],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose an image");
    expect(mocks.upload).not.toHaveBeenCalled();
    mocks.updateUser.mockResolvedValue({
      error: new Error("auth unavailable"),
    });
    fireEvent.change(input, {
      target: {
        files: [new File(["photo"], "photo.jpg", { type: "image/jpeg" })],
      },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn’t save your photo",
      ),
    );
    expect(
      screen
        .getByRole("img", { name: "Test Learner profile avatar" })
        .querySelector("image"),
    ).toHaveAttribute("href", "/avatars/cartoon-portraits-v3.webp");
    expect(mocks.updateUser).toHaveBeenCalledWith({
      data: {
        avatar_url: "https://example.test/photo.jpg",
        pariksha_avatar_id: null,
      },
    });
  });
  it("keeps membership, legal, support and sign-out actions available", () => {
    const props = mount({ isPremium: true });
    expect(screen.getByText("Premium active")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View membership" }));
    expect(props.setView).toHaveBeenCalledWith("premium");
    expect(props.onUpgrade).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(
      screen.getByRole("link", { name: /Contact support/ }),
    ).toHaveAttribute("href", "mailto:support@parikshagpt.in");
    fireEvent.click(screen.getByRole("button", { name: /Privacy & terms/ }));
    expect(props.setView).toHaveBeenCalledWith("legal");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(props.handleLogout).toHaveBeenCalledOnce();
  });
});
