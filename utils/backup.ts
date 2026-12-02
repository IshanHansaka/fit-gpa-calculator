import { SemesterType } from "@/types/Semester";
import { gradeToPoint } from "@/constants/grades";

export interface GpaBackupV1 {
  version: "1.0";
  exportedAt: string;
  degree: string | null;
  semesters: SemesterType[];
}

function isValidIsoTimestamp(value: string): boolean {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/,
  );
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return false;
  }

  if (match[8] !== "Z") {
    const offsetHour = Number(match[10]);
    const offsetMinute = Number(match[11]);
    if (
      offsetHour > 14 ||
      offsetMinute > 59 ||
      (offsetHour === 14 && offsetMinute !== 0)
    ) {
      return false;
    }
  }

  return true;
}

export function downloadJsonBackup(semesters: SemesterType[]) {
  const backup: GpaBackupV1 = {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    degree: localStorage.getItem("degree"),
    semesters,
  };

  const dateStr = new Date().toISOString().split("T")[0];
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `fit-gpa-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function validateJsonBackup(rawText: string): GpaBackupV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("File is not valid JSON.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid backup format.");
  }

  const data = parsed as Record<string, unknown>;

  if (data.version !== "1.0") {
    throw new Error("Unsupported backup version.");
  }

  if (
    data.degree !== null &&
    data.degree !== undefined &&
    typeof data.degree !== "string"
  ) {
    throw new Error("Invalid degree metadata in backup.");
  }

  if (!Array.isArray(data.semesters)) {
    throw new Error("Backup is missing a valid semesters list.");
  }

  for (const sem of data.semesters) {
    if (!sem || typeof sem !== "object") {
      throw new Error("Backup contains an invalid semester entry.");
    }

    const s = sem as Record<string, unknown>;
    if (
      typeof s.id !== "number" ||
      typeof s.level !== "number" ||
      typeof s.semester !== "number" ||
      !Array.isArray(s.modules)
    ) {
      throw new Error("Backup semester fields are corrupted.");
    }

    for (const mod of s.modules) {
      if (!mod || typeof mod !== "object") {
        throw new Error("Backup contains an invalid module entry.");
      }

      const m = mod as Record<string, unknown>;

      if (typeof m.name !== "string") {
        throw new Error("Every module must have a valid name.");
      }

      if (typeof m.credits !== "string" && typeof m.credits !== "number") {
        throw new Error(`Invalid credits value for module "${m.name}".`);
      }

      const creditsStr = String(m.credits).trim();
      const creditsNum = Number(creditsStr);

      if (
        creditsStr !== "" &&
        (!Number.isFinite(creditsNum) || creditsNum < 0)
      ) {
        throw new Error(`Invalid credits value for module "${m.name}".`);
      }

      m.credits = creditsStr === "" ? "" : String(creditsNum);

      if (
        typeof m.grade !== "string" ||
        (m.grade !== "" &&
          !Object.prototype.hasOwnProperty.call(gradeToPoint, m.grade))
      ) {
        throw new Error(
          `Invalid grade "${String(m.grade)}" for module "${m.name}".`,
        );
      }

      if (m.gpa !== "GPA" && m.gpa !== "NGPA") {
        throw new Error(`Invalid GPA category for module "${m.name}".`);
      }
    }
  }

  if (
    typeof data.exportedAt !== "string" ||
    !isValidIsoTimestamp(data.exportedAt)
  ) {
    throw new Error("Invalid export date metadata in backup.");
  }

  if (data.degree === undefined) {
    data.degree = null;
  }

  return parsed as GpaBackupV1;
}
