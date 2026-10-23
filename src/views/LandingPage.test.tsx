import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";
import type { CatalogSummary } from "../types";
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
const props = {
  onLogin: vi.fn(),
  onUpgrade: vi.fn(),
  feedSummary: null,
  theme: "dark" as const,
  toggleTheme: vi.fn(),
};
it("keeps an unknown catalog honest and does not show unsupported social proof", () => {
  const { container } = render(
    <LandingPage {...props} catalogSummary={null} />,
  );
  expect(container.querySelector(".lp-catalog-summary")).toBeNull();
  expect(container.querySelector(".lp2-testimonial-card")).toBeNull();
  expect(screen.queryByText("8940+")).not.toBeInTheDocument();
  expect(
    screen.queryByText("0+ questions from official papers and growing"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: /Real exam papers/ }),
  ).toBeInTheDocument();
});
it("uses supplied catalog counts and loads the video only after a request", () => {
  const catalog: CatalogSummary = {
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
    <LandingPage {...props} catalogSummary={catalog} />,
  );
  expect(container.querySelector(".lp-catalog-summary")).toHaveTextContent(
    "1,200 official PYQs",
  );
  expect(container.querySelector("#demo iframe")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Play ParikshaGPT product walkthrough",
    }),
  );
  expect(container.querySelector("#demo iframe")).toHaveAttribute(
    "src",
    expect.stringContaining("6ze4l16_3hA"),
  );
  expect(
    screen.getByRole("link", {
      name: "Open Physics — Complete Master Revision Notes",
    }),
  ).toHaveAttribute("href", "/study-material?material=physics-master-notes");
});
it("supports keyboard exam selection and shows the supplied count for that exam", () => {
  render(
    <LandingPage
      {...props}
      catalogSummary={{
        total_questions: 1300,
        commissions: [
          {
            commission: "APPSC",
            full_name: "Andhra Pradesh PSC",
            questions: 100,
            years: 1,
            papers: 1,
          },
        ],
      }}
    />,
  );
  const tab = screen.getByRole("tab", { name: /UPSC/ });
  fireEvent.keyDown(tab, { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: /APPSC/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("tabpanel")).toHaveTextContent(
    "100 verified questions",
  );
});
it("does not start sign-in while authentication is resolving", () => {
  const onLogin = vi.fn();
  render(
    <LandingPage
      {...props}
      onLogin={onLogin}
      catalogSummary={null}
      authLoading
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Try an official paper" }),
  );
  expect(onLogin).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Getting ready…" })).toBeDisabled();
});
