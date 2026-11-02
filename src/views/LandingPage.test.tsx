import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";
import type { CatalogSummary } from "../types";
import type { Magazine } from "../lib/magazines";
const published = vi.hoisted(() => ({
  magazines: [] as Magazine[],
  error: "",
  retry: vi.fn(),
}));
vi.mock("../hooks/usePublishedMagazines", () => ({
  usePublishedMagazines: () => published,
}));
vi.mock("../lib/magazinePurchases", async (original) => ({
  ...(await original<typeof import("../lib/magazinePurchases")>()),
  MAGAZINE_SALES_ENABLED: false,
}));
const props = {
  onLogin: vi.fn(),
  onUpgrade: vi.fn(),
  feedSummary: null,
  theme: "light" as const,
  toggleTheme: vi.fn(),
};
beforeEach(() => {
  published.magazines = [];
  published.error = "";
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
});
beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(cleanup);
it("uses honest product evidence when fresh catalogue data is unavailable", () => {
  render(<LandingPage {...props} catalogSummary={null} />);
  expect(
    screen.getByRole("heading", { level: 1, name: /Real exam papers/ }),
  ).toBeInTheDocument();
  expect(screen.getByText("Official papers")).toBeInTheDocument();
  expect(
    screen.queryByText(/students trust|guaranteed selection|8940\+/i),
  ).not.toBeInTheDocument();
});
it("shows supplied fresh catalogue totals and keeps walkthrough loading behind a click", () => {
  const catalogue: CatalogSummary = {
    total_questions: 1200,
    commissions: [
      {
        commission: "UPSC",
        full_name: "Civil Services",
        questions: 1200,
        years: 3,
        papers: 4,
      },
    ],
  };
  const { container } = render(
    <LandingPage {...props} catalogSummary={catalogue} />,
  );
  expect(screen.getByText("1,200")).toBeInTheDocument();
  expect(container.querySelector("#demo iframe")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", {
      name: /Watch ParikshaGPT in action/,
    }),
  );
  expect(container.querySelector("#demo iframe")).toHaveAttribute(
    "src",
    expect.stringContaining("6ze4l16_3hA"),
  );
  expect(
    screen.getByRole("link", {
      name: /Physics — Complete Master Revision Notes/,
    }),
  ).toHaveAttribute("href", "/study-material?material=physics-master-notes");
});
it("does not advertise bundled shell numbers as fresh catalogue evidence", () => {
  render(
    <LandingPage
      {...props}
      catalogSummary={{ total_questions: 99999, stale: true, commissions: [] }}
    />,
  );
  expect(screen.queryByText("99,999")).not.toBeInTheDocument();
  expect(screen.getByText("Official papers")).toBeInTheDocument();
});
it("keeps published magazines alongside the original six resources", () => {
  published.magazines = [
    {
      slug: "jan-sept-2026",
      title: "January–September magazine",
      description: "",
      issue_month: "2026-09-01",
      page_count: 44,
      sample_pages: 5,
    },
  ];
  const { container } = render(
    <LandingPage {...props} catalogSummary={null} />,
  );
  const card = screen.getByRole("link", {
    name: /January–September magazine/,
  });
  expect(card).toHaveAttribute(
    "href",
    "/study-material?material=magazine-jan-sept-2026",
  );
  expect(container.querySelector("#study-notes")).toContainElement(card);
  expect(container.querySelectorAll("#study-notes .pw-note-card")).toHaveLength(
    7,
  );
  expect(card).toHaveTextContent("44 pages · 5 free preview pages");
  expect(card).toHaveTextContent("Explore magazine");
});
it("filters exam destinations and provides a working clear action for an empty search", () => {
  render(<LandingPage {...props} catalogSummary={null} />);
  const search = screen.getByRole("searchbox", { name: "Find your exam" });
  fireEvent.change(search, { target: { value: "Telangana" } });
  expect(
    screen.getByRole("heading", { level: 3, name: "TSPSC / TGPSC" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { level: 3, name: "UPSC" }),
  ).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: "unavailable-exam" } });
  expect(screen.getByRole("status")).toHaveTextContent(
    "No matching exam found",
  );
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(search).toHaveValue("");
  expect(
    screen.getByRole("heading", { level: 3, name: "UPSC" }),
  ).toBeInTheDocument();
});
it("closes the mobile navigation on Escape and returns keyboard focus", () => {
  render(<LandingPage {...props} catalogSummary={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  expect(
    screen.getByRole("navigation", { name: "Mobile navigation" }),
  ).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(
    screen.queryByRole("navigation", { name: "Mobile navigation" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open navigation" })).toHaveFocus();
});
it("preserves checkout and sign-in actions while preventing actions during auth resolution", () => {
  const { rerender } = render(<LandingPage {...props} catalogSummary={null} />);
  fireEvent.click(screen.getByRole("button", { name: /Get 1-year access/ }));
  expect(props.onUpgrade).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(props.onLogin).toHaveBeenCalledOnce();
  rerender(<LandingPage {...props} catalogSummary={null} authLoading />);
  expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
  expect(
    screen.getByRole("button", { name: /Get 1-year access/ }),
  ).toBeDisabled();
});
it("keeps existing public exam page copy and canonical identity", () => {
  window.history.replaceState({}, "", "/upsc-pyq");
  render(<LandingPage {...props} catalogSummary={null} />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("UPSC");
  expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://parikshagpt.in/upsc-pyq",
  );
});
