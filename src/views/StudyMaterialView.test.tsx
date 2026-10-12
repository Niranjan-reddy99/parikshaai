import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StudyMaterialView } from "./StudyMaterialView";
import type { AppUser } from "../types";
const getApiToken = vi.hoisted(() =>
  vi.fn().mockResolvedValue("fixture-staging-token"),
);
vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ getApiToken }),
}));
vi.mock("../lib/posthog", () => ({ phCapture: vi.fn() }));
const props = { setView: vi.fn(), onOpenAuth: vi.fn(), onShowToast: vi.fn() };
const user: AppUser = {
  uid: "study-fixture",
  displayName: "Learner",
  email: "learner@example.test",
  photoURL: null,
  emailVerified: true,
  isAnonymous: false,
  getIdToken: async () => "fixture",
};
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("lets public visitors browse six categories and requires sign-in to download", () => {
  render(<StudyMaterialView {...props} user={null} />);
  expect(
    screen.getByRole("heading", { name: "Study Material & Master Notes" }),
  ).toBeInTheDocument();
  for (const label of [
    "Biology",
    "Physics",
    "Chemistry",
    "PIB Monthly",
    "SI PYQ Analysis",
    "Telangana",
  ])
    expect(
      screen.getByRole("button", { name: new RegExp(label + " \\(") }),
    ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: /Sign In to Download Free PDF/ }),
  );
  expect(props.onOpenAuth).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});
it("opens real biology samples and moves between their pages", () => {
  render(<StudyMaterialView {...props} user={null} />);
  fireEvent.click(screen.getByRole("button", { name: "View Sample Pages" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("img")).toHaveAttribute(
    "src",
    "/study-material/preview/p1_cover.png",
  );
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Next" }),
  );
  expect(within(dialog).getByRole("img")).toHaveAttribute(
    "src",
    "/study-material/preview/p2_cell.png",
  );
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Close sample preview" }),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("keeps the unpublished handbook unavailable rather than inventing a PDF", () => {
  render(<StudyMaterialView {...props} user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /Telangana \(/ }));
  expect(
    screen.queryByRole("button", { name: /Download Free PDF/ }),
  ).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
it("uses the current environment token and explains an unavailable backend download", async () => {
  render(<StudyMaterialView {...props} user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /Download Free PDF/ }));
  await waitFor(() =>
    expect(props.onShowToast).toHaveBeenCalledWith(
      expect.stringContaining("not available on this environment"),
      "info",
    ),
  );
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/study-material\/biology-master-notes\/download$/),
    { headers: { Authorization: "Bearer fixture-staging-token" } },
  );
});

it('opens the requested handbook from a revision-shelf link', () => {
  window.history.replaceState(null, '', '/study-material?material=physics-master-notes');
  render(<StudyMaterialView {...props} user={null} />);
  expect(screen.getByRole('heading', { level:2, name:'Physics — Complete Master Revision Notes' })).toBeInTheDocument();
});
it('falls back to the first handbook for an unknown material link', () => {
  window.history.replaceState(null, '', '/study-material?material=unknown');
  render(<StudyMaterialView {...props} user={null} />);
  expect(screen.getByRole('heading', { level:2, name:'Biology — Complete Master Revision Notes' })).toBeInTheDocument();
});
