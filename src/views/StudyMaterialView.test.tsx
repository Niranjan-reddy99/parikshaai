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
import type { Magazine } from '../lib/magazines';
const published = vi.hoisted(() => ({ magazines: [] as Magazine[], error: '', loading: false, retry: vi.fn() }));
vi.mock('../hooks/usePublishedMagazines', () => ({ usePublishedMagazines: () => published }));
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
  published.magazines = []; published.error = ''; published.loading = false;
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

it('opens a published magazine in the same library carousel without a PDF download action', async () => {
  published.magazines = [{ slug: 'jan-sept-2026', title: 'January–September magazine', description: '', issue_month: '2026-09-01', page_count: 44, sample_pages: 5 }];
  window.history.replaceState(null, '', '/study-material?material=magazine-jan-sept-2026');
  render(<StudyMaterialView {...props} user={null} />);
  await screen.findByRole('heading', { level: 2, name: 'January–September magazine' });
  expect(screen.getByRole('link', { name: 'Read magazine online' })).toHaveAttribute('href', '/magazines?issue=jan-sept-2026');
  expect(screen.getByRole('link', { name: 'Read 5 Sample Pages' })).toHaveAttribute('href', '/magazines?issue=jan-sept-2026');
  expect(screen.queryByRole('button', { name: /Download.*PDF/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Sample preview coming soon')).not.toBeInTheDocument();
  expect(screen.getByText('44 Pages • Online')).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Biology \(/ }));
  expect(screen.getByRole('button', { name: /Sign In to Download Free PDF/ })).toBeInTheDocument();
});

it('keeps normal study notes usable if magazines fail to load', () => {
  published.error = 'Magazines could not be loaded. Your other study notes are still available.';
  render(<StudyMaterialView {...props} user={null} />);
  fireEvent.click(screen.getByRole('button', { name: 'Retry magazines' }));
  expect(published.retry).toHaveBeenCalledOnce();
  expect(screen.getByRole('heading', { name: /Biology — Complete/ })).toBeInTheDocument();
});

it('waits for a linked magazine and respects another resource chosen while it loads', () => {
  window.history.replaceState(null, '', '/study-material?material=magazine-jan-sept-2026');
  published.loading = true;
  const view = render(<StudyMaterialView {...props} user={null} />);
  expect(screen.getByText('Loading magazine details…')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 2, name: /Biology/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Select Biology — Complete Master Revision Notes' }));
  published.loading = false;
  published.magazines = [{ slug: 'jan-sept-2026', title: 'January–September magazine', description: '', issue_month: '2026-09-01', page_count: 44, sample_pages: 5 }];
  view.rerender(<StudyMaterialView {...props} user={null} />);
  expect(screen.getByRole('heading', { level: 2, name: /Biology/ })).toBeInTheDocument();
  expect(screen.queryByText('Loading magazine details…')).not.toBeInTheDocument();
});

vi.mock('../lib/magazinePurchases', async importOriginal => ({ ...await importOriginal<typeof import('../lib/magazinePurchases')>(), MAGAZINE_SALES_ENABLED: false }));
