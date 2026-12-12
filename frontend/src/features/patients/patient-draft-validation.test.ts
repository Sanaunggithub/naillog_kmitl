import { describe, expect, it } from "vitest";
import type { PatientDraft } from "@/features/patients/components/PatientCreationProvider";
import {
  patientHnToSend,
  toNationalityCode,
  validatePatientDraft,
} from "./patient-draft-validation";
import { nationalityLabel } from "./data/nationalities";

const valid: PatientDraft = {
  hospitalNumber: "HN-000123",
  autoHospitalNumber: "",
  firstName: "Somchai",
  lastName: "Jaidee",
  gender: "",
  dateOfBirth: "",
  nationality: "Thai",
  phone: "81 234 5678",
  email: "",
  profilePhoto: null,
};

describe("validatePatientDraft", () => {
  it("accepts details the backend accepts, including Thai names", () => {
    expect(validatePatientDraft(valid)).toEqual({});
    expect(validatePatientDraft({ ...valid, firstName: "สมชาย", lastName: "O'Neil-Smith" })).toEqual({});
  });

  it("reports the empty draft that caused the API errors; an empty HN means automatic", () => {
    const errors = validatePatientDraft({ ...valid, hospitalNumber: "", firstName: "", lastName: "" });
    expect(Object.keys(errors).sort()).toEqual(["firstName", "lastName"]);
  });

  it("rejects HNs and names the backend rejects", () => {
    const errors = validatePatientDraft({
      ...valid,
      hospitalNumber: "HN 0001",
      firstName: "Somchai2",
      lastName: "J@idee",
    });
    expect(errors.hospitalNumber).toMatch(/no spaces/);
    expect(errors.firstName).toMatch(/letters/);
    expect(errors.lastName).toMatch(/letters/);
    expect(validatePatientDraft({ ...valid, hospitalNumber: "A".repeat(21) }).hospitalNumber).toBeTruthy();
    expect(validatePatientDraft({ ...valid, firstName: "a".repeat(61) }).firstName).toMatch(/60/);
  });

  it("checks optional nationality and phone only when filled in", () => {
    expect(validatePatientDraft({ ...valid, nationality: "", phone: "" })).toEqual({});
    expect(validatePatientDraft({ ...valid, nationality: "Thailand" }).nationality).toBeUndefined();
    expect(validatePatientDraft({ ...valid, nationality: "Atlantis" }).nationality).toBeTruthy();
    expect(validatePatientDraft({ ...valid, phone: "abc" }).phone).toBeTruthy();
  });
});

describe("toNationalityCode", () => {
  it("accepts country names, nationality words, Thai names and codes", () => {
    expect(toNationalityCode("Thailand")).toBe("TH");
    expect(toNationalityCode(" thai ")).toBe("TH");
    expect(toNationalityCode("ไทย")).toBe("TH");
    expect(toNationalityCode("Myanmar")).toBe("MM");
    expect(toNationalityCode("burmese")).toBe("MM");
    expect(toNationalityCode("Japanese")).toBe("JP");
    expect(toNationalityCode("united states")).toBe("US");
    expect(toNationalityCode("Japan (JP)")).toBe("JP");
    expect(toNationalityCode("jp")).toBe("JP");
    expect(toNationalityCode("")).toBeNull();
    expect(toNationalityCode("   ")).toBeNull();
  });

  it("rejects text that isn't a known country", () => {
    expect(toNationalityCode("Atlantis")).toBeUndefined();
    expect(toNationalityCode("T1")).toBeUndefined();
    expect(toNationalityCode("XX")).toBeUndefined();
  });
});

describe("nationalityLabel", () => {
  it("shows stored codes as country names", () => {
    expect(nationalityLabel("TH")).toBe("Thailand");
    expect(nationalityLabel("jp")).toBe("Japan");
    expect(nationalityLabel(null)).toBe("—");
  });
});

describe("patientHnToSend", () => {
  it("leaves out an unchanged automatic HN so the server allocates it", () => {
    expect(
      patientHnToSend({ hospitalNumber: "000124-69", autoHospitalNumber: "000124-69" }),
    ).toBeUndefined();
  });

  it("sends an HN the user typed", () => {
    expect(
      patientHnToSend({ hospitalNumber: " OLD-77 ", autoHospitalNumber: "000124-69" }),
    ).toBe("OLD-77");
  });

  it("leaves out a blank HN", () => {
    expect(patientHnToSend({ hospitalNumber: "  ", autoHospitalNumber: "" })).toBeUndefined();
  });
});
