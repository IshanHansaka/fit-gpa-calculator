import { describe, expect, it, vi } from "vitest";
import { downloadJsonBackup, validateJsonBackup } from "./backup";

const validBackup = () =>
  JSON.stringify({
    version: "1.0",
    exportedAt: "2026-12-01T00:00:00.000Z",
    degree: "IT",
    semesters: [
      {
        id: 1,
        level: 1,
        semester: 1,
        modules: [
          {
            name: "Test Module",
            gpa: "GPA",
            credits: 3,
            grade: "A",
          },
        ],
      },
    ],
  });

describe("JSON backup validation", () => {
  it("creates and downloads a JSON backup", () => {
    const click = vi.fn();
    vi.stubGlobal("localStorage", { getItem: vi.fn(() => "IT") });
    vi.stubGlobal("Blob", class {});
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:test"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal("document", {
      createElement: vi.fn(() => ({ href: "", download: "", click })),
      body: {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
      },
    });
    vi.stubGlobal("setTimeout", vi.fn());

    downloadJsonBackup([]);

    expect(click).toHaveBeenCalledOnce();
  });
  it("accepts and normalizes a valid backup", () => {
    const backup = validateJsonBackup(validBackup());
    expect(backup.degree).toBe("IT");
    expect(backup.semesters[0].modules[0].credits).toBe("3");
  });

  it("requires exportedAt and normalizes missing degree metadata", () => {
    const backup = JSON.parse(validBackup()) as Record<string, unknown>;
    delete backup.degree;
    expect(validateJsonBackup(JSON.stringify(backup)).degree).toBeNull();

    delete backup.exportedAt;
    expect(() => validateJsonBackup(JSON.stringify(backup))).toThrow(
      "Invalid export date metadata",
    );
    backup.exportedAt = null;
    expect(() => validateJsonBackup(JSON.stringify(backup))).toThrow(
      "Invalid export date metadata",
    );
  });

  it.each([
    ["malformed timestamp", "not-a-timestamp"],
    ["empty timestamp", ""],
    ["impossible calendar date", "2026-02-30T00:00:00.000Z"],
    ["out-of-range hour", "2026-12-01T24:00:00.000Z"],
    ["out-of-range offset", "2026-12-01T00:00:00+14:30"],
  ])("rejects an %s", (_description, exportedAt) => {
    const backup = JSON.parse(validBackup());
    backup.exportedAt = exportedAt;

    expect(() => validateJsonBackup(JSON.stringify(backup))).toThrow(
      "Invalid export date metadata",
    );
  });

  it("accepts ISO timestamps with a valid timezone offset", () => {
    const backup = JSON.parse(validBackup());
    backup.exportedAt = "2024-02-29T23:59:59+05:30";

    expect(validateJsonBackup(JSON.stringify(backup)).exportedAt).toBe(
      "2024-02-29T23:59:59+05:30",
    );
  });

  it("rejects malformed JSON and invalid top-level values", () => {
    expect(() => validateJsonBackup("{")).toThrow("File is not valid JSON.");
    expect(() => validateJsonBackup("null")).toThrow("Invalid backup format.");
    expect(() =>
      validateJsonBackup(JSON.stringify({ version: "2.0" })),
    ).toThrow("Unsupported backup version.");
  });

  it("validates degree, semesters, and module fields", () => {
    expect(() =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          degree: 3,
          semesters: [],
        }),
      ),
    ).toThrow("Invalid degree metadata");

    expect(() =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          degree: null,
          semesters: {},
        }),
      ),
    ).toThrow("valid semesters list");

    expect(() =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          degree: null,
          semesters: [null],
        }),
      ),
    ).toThrow("invalid semester entry");

    expect(() =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          degree: null,
          semesters: [
            {
              id: "1",
              level: 1,
              semester: 1,
              modules: [],
            },
          ],
        }),
      ),
    ).toThrow("semester fields are corrupted");
  });

  it("validates module name, credits, grade, and GPA category", () => {
    const apply = (module: Record<string, unknown>) =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          exportedAt: "2026-12-01T00:00:00.000Z",
          degree: null,
          semesters: [{ id: 1, level: 1, semester: 1, modules: [module] }],
        }),
      );

    expect(() => apply({ name: 123 })).toThrow("valid name");
    expect(() => apply({ name: "M", credits: -1 })).toThrow("Invalid credits");
    expect(() => apply({ name: "M", credits: "abc" })).toThrow(
      "Invalid credits",
    );
    expect(() =>
      apply({
        name: "M",
        credits: "3",
        grade: "Z",
        gpa: "GPA",
      }),
    ).toThrow("Invalid grade");
    expect(() =>
      apply({
        name: "M",
        credits: "3",
        grade: "A",
        gpa: "OTHER",
      }),
    ).toThrow("Invalid GPA category");
  });

  it("rejects invalid module entries and normalizes empty credits", () => {
    const apply = (module: unknown) =>
      validateJsonBackup(
        JSON.stringify({
          version: "1.0",
          exportedAt: "2026-12-01T00:00:00.000Z",
          degree: null,
          semesters: [{ id: 1, level: 1, semester: 1, modules: [module] }],
        }),
      );

    expect(() => apply(null)).toThrow("invalid module entry");
    expect(
      apply({
        name: "M",
        credits: "",
        grade: "",
        gpa: "GPA",
      }).semesters[0].modules[0].credits,
    ).toBe("");
  });
});
