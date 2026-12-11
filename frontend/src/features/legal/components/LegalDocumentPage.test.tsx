import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PrivacyRoute from "@/app/privacy/page";
import TermsRoute from "@/app/terms/page";

afterEach(cleanup);

describe("placeholder legal pages", () => {
  it.each([
    ["Terms of Use", TermsRoute],
    ["Privacy Policy", PrivacyRoute],
  ])("renders %s with a draft notice", (title, Route) => {
    render(<Route />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getByRole("note").textContent).toMatch(/Draft placeholder/);
  });
});
