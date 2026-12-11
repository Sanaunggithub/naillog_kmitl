import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptExistingInvitation, acceptNewInvitation, previewInvitation } from "./public-invitations";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiGet: mocks.get, apiPost: mocks.post }));

beforeEach(() => vi.clearAllMocks());

describe("public invitation API", () => {
  it("encodes tokens in preview and posts exact acceptance bodies", async () => {
    const newInput = { token: "secret", personalInfo: { firstName: "A", lastName: "B" }, password: "password1", acceptTerms: true, termsVersion: "v1" };
    const existingInput = { token: "secret", identifier: "id", password: "password", emailForHospital: "a@example.com" };
    await previewInvitation("a+b&c");
    await acceptNewInvitation(newInput);
    await acceptExistingInvitation(existingInput);
    expect(mocks.get).toHaveBeenCalledWith("/invitations/preview?token=a%2Bb%26c");
    expect(mocks.post).toHaveBeenNthCalledWith(1, "/invitations/accept-new", newInput);
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/invitations/accept-existing", existingInput);
  });
});
