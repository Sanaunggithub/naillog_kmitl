import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { PHOTO_LOG_AREAS } from "@/features/photo-logs/data/photo-log-creation";
import { AreaIcon, type AreaIconArea } from "./AreaIcon";
import PhotoLogCreationPage from "./PhotoLogCreationPage";

afterEach(cleanup);

describe("AreaIcon", () => {
  it.each([
    ["left_hand", "Left hand", true],
    ["right_hand", "Right hand", false],
    ["left_foot", "Left foot", true],
    ["right_foot", "Right foot", false],
  ] as const)("names and orients %s", (area, label, mirrored) => {
    render(<AreaIcon area={area} className="custom-icon" size={40} />);

    const icon = screen.getByRole("img", { name: label });
    expect(icon.getAttribute("width")).toBe("40");
    expect(icon.getAttribute("height")).toBe("40");
    expect(icon.getAttribute("class")).toBe("custom-icon");
    expect(icon.getAttribute("stroke")).toBe("currentColor");
    expect(icon.style.transform).toBe(mirrored ? "scaleX(-1)" : "");
  });

  it.each([["left_hand", "right_hand"], ["left_foot", "right_foot"]] as const)(
    "uses exactly the same artwork for %s and %s",
    (left, right) => {
      const { rerender } = render(<AreaIcon area={left} />);
      const leftArtwork = screen.getByRole("img").innerHTML;
      rerender(<AreaIcon area={right} />);
      expect(screen.getByRole("img").innerHTML).toBe(leftArtwork);
    },
  );

  it("can hide a decorative icon beside its visible label", () => {
    const { container } = render(<AreaIcon area="left_hand" aria-hidden />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("orients the actual area selection cards without changing their labels", () => {
    const patient: ClinicalPatient = {
      id: "p1",
      name: "Test Patient",
      initials: "TP",
      hospitalNumber: "HN-1",
      lastVisit: "",
      tags: [],
    };
    render(<PhotoLogCreationPage initialMode="clinical" patient={patient} returnToProfile={false} />);

    for (const area of PHOTO_LOG_AREAS) {
      const card = screen.getByRole("link", { name: `Choose ${area.label}` });
      const icon = card.querySelector("svg");
      expect(card.textContent).toContain(area.side);
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.style.transform).toBe(area.side === "L" ? "scaleX(-1)" : "");
    }
  });

  it("does not retain or import the old hand/foot icon variants", () => {
    const sourceRoot = path.resolve(__dirname, "../../..");
    function sourceFiles(directory: string): string[] {
      return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) return sourceFiles(file);
        return /\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.tsx")
          ? [file]
          : [];
      });
    }

    const sources = sourceFiles(sourceRoot).map((file) => readFileSync(file, "utf8"));
    for (const source of sources) {
      expect(source).not.toMatch(/(?:import|export)\s+[^;]*\b(?:HandIcon|FootIcon)\b/);
      expect(source).not.toMatch(/(?:import|export)\s+[^;]*from\s+["'][^"']*(?:hand|foot)[-_]?icon/i);
      expect(source).not.toMatch(/name\s*===?\s*["'](?:hand|foot)["']/);
      expect(source).not.toMatch(/name\s*=\s*["'](?:hand|foot)["']/);
    }
  });

  it("keeps all area identifiers mapped to the matching icon", () => {
    const expected: Record<string, AreaIconArea> = {
      "left-hand": "left_hand",
      "right-hand": "right_hand",
      "left-foot": "left_foot",
      "right-foot": "right_foot",
    };
    for (const area of PHOTO_LOG_AREAS) expect(area.iconArea).toBe(expected[area.id]);
  });
});
