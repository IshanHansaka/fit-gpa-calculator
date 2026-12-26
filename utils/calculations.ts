import { gradeToPoint } from "@/constants/grades";
import { ModuleType, SemesterType } from "@/types/Semester";

export type DegreeCode = "IT" | "ITM" | "AI";

/** A module only counts once a grade has been entered for it (#16). */
export function hasEnteredGrade(mod: ModuleType): boolean {
  return mod.grade !== "" && gradeToPoint[mod.grade] !== undefined;
}

export interface GradedCredits {
  gpaCredits: number;
  ngpaCredits: number;
  gradePoints: number;
}

/**
 * Credit totals over graded modules only: a template module without a
 * grade contributes neither to the GPA denominator nor to the credit
 * threshold used for class eligibility (#16, Option 2).
 */
export function calculateGradedCredits(modules: ModuleType[]): GradedCredits {
  let gpaCredits = 0;
  let ngpaCredits = 0;
  let gradePoints = 0;

  for (const mod of modules) {
    if (!hasEnteredGrade(mod)) continue;

    const credits = Number(mod.credits);
    if (!Number.isFinite(credits) || credits < 0) continue;

    if (mod.gpa === "GPA") {
      gpaCredits += credits;
      gradePoints += gradeToPoint[mod.grade] * credits;
    } else if (mod.gpa === "NGPA") {
      ngpaCredits += credits;
    }
  }

  return { gpaCredits, ngpaCredits, gradePoints };
}

/**
 * Class status from graded credits: "Pending" until at least 135 graded
 * credits are available, so an ungraded template never shows "Fail" (#16).
 */
export function getClassStatus(
  totalGradedCredits: number,
  overallGPA: number,
): string {
  if (totalGradedCredits < 135) return "Pending";
  if (overallGPA >= 3.7) return "First Class";
  if (overallGPA >= 3.3) return "Second Class - Upper Division";
  if (overallGPA >= 3) return "Second Class - Lower Division";
  if (overallGPA >= 2) return "Pass";
  if (overallGPA >= 0) return "Fail";
  return "Error";
}

export function hasFailedOrIncompleteGrade(modules: ModuleType[]): boolean {
  return modules.some((module) => module.grade === "F" || module.grade === "I");
}

export function gradeForMark(mark: number): { grade: string; point: number } {
  if (!Number.isFinite(mark) || mark < 0) {
    return { grade: "F", point: 0 };
  }
  if (mark >= 85) return { grade: "A+", point: 4 };
  if (mark >= 75) return { grade: "A", point: 4 };
  if (mark >= 70) return { grade: "A-", point: 3.7 };
  if (mark >= 65) return { grade: "B+", point: 3.3 };
  if (mark >= 60) return { grade: "B", point: 3 };
  if (mark >= 55) return { grade: "B-", point: 2.7 };
  if (mark >= 50) return { grade: "C+", point: 2.3 };
  if (mark >= 45) return { grade: "C", point: 2 };
  if (mark >= 40) return { grade: "C-", point: 1.7 };
  if (mark >= 35) return { grade: "D", point: 1 };
  return { grade: "F", point: 0 };
}

export function roundGpa(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.floor(value * 100 + 0.5000000001) / 100;
}

export function calculateSgpa(modules: ModuleType[]): number {
  let credits = 0;
  let gradePoints = 0;

  for (const module of modules) {
    if (module.gpa !== "GPA" || !hasEnteredGrade(module)) continue;

    const moduleCredits = Number(module.credits);
    if (!Number.isFinite(moduleCredits) || moduleCredits < 0) continue;

    credits += moduleCredits;
    gradePoints += (gradeToPoint[module.grade] ?? 0) * moduleCredits;
  }

  return credits > 0 ? roundGpa(gradePoints / credits) : 0;
}

export function calculateCumulativeGpa(semesters: SemesterType[]): number {
  let credits = 0;
  let gradePoints = 0;

  for (const semester of semesters) {
    for (const module of semester.modules) {
      if (module.gpa !== "GPA" || !hasEnteredGrade(module)) continue;

      const moduleCredits = Number(module.credits);
      if (!Number.isFinite(moduleCredits) || moduleCredits < 0) continue;

      credits += moduleCredits;
      gradePoints += (gradeToPoint[module.grade] ?? 0) * moduleCredits;
    }
  }

  return credits > 0 ? roundGpa(gradePoints / credits) : 0;
}

export function calculateOgpaWithElectiveCap(
  semesters: SemesterType[],
  electiveCreditLimit: number,
): number {
  const gpaModules: { name: string; credits: number; point: number }[] = [];

  for (const semester of semesters) {
    for (const module of semester.modules) {
      if (module.gpa !== "GPA" || !hasEnteredGrade(module)) continue;

      const credits = Number(module.credits);
      if (!Number.isFinite(credits) || credits < 0) continue;
      gpaModules.push({
        name: module.name,
        credits,
        point: gradeToPoint[module.grade] ?? 0,
      });
    }
  }

  const electives = gpaModules.filter((module) =>
    module.name.toLowerCase().includes("elective"),
  );
  let remainingElectiveCredits = electiveCreditLimit;
  const selectedElectives = new Map<(typeof gpaModules)[number], number>();

  for (const elective of [...electives].sort((a, b) => b.point - a.point)) {
    if (remainingElectiveCredits <= 0) break;
    const countedCredits = Math.min(elective.credits, remainingElectiveCredits);
    if (countedCredits > 0) {
      selectedElectives.set(elective, countedCredits);
      remainingElectiveCredits -= countedCredits;
    }
  }

  let totalCredits = 0;
  let totalPoints = 0;

  for (const module of gpaModules) {
    if (electives.includes(module) && !selectedElectives.has(module)) continue;
    const countedCredits = selectedElectives.get(module) ?? module.credits;
    totalCredits += countedCredits;
    totalPoints += countedCredits * module.point;
  }

  return totalCredits > 0 ? roundGpa(totalPoints / totalCredits) : 0;
}

export function isDeansListEligible(input: {
  semesterId: number;
  sgpa: number;
  gpaCredits: number;
  hasFailedOrIncompleteGrade: boolean;
  hasDisciplinaryAction?: boolean;
  hasRepeatUpgradedGrade?: boolean;
}): boolean {
  if (input.sgpa < 3.8) return false;
  if (input.hasFailedOrIncompleteGrade) return false;
  if (input.hasDisciplinaryAction) return false;
  if (input.hasRepeatUpgradedGrade) return false;

  const minimumCredits = input.semesterId === 6 ? 8 : 12;
  return input.gpaCredits >= minimumCredits;
}

export function isEligibleForGraduation(input: {
  degree: DegreeCode;
  gpaCredits: number;
  ngpaCredits: number;
  industrialTrainingCompleted: boolean;
  ogpa: number;
}): boolean {
  if (input.ogpa < 2) return false;
  if (!input.industrialTrainingCompleted) return false;
  if (input.gpaCredits + input.ngpaCredits < 150) return false;

  const minimumGpaCredits = input.degree === "AI" ? 134.5 : 135;
  if (input.gpaCredits < minimumGpaCredits) return false;
  if (input.ngpaCredits > 15.5) return false;

  return true;
}

export function classifyDegree(ogpa: number, totalCredits: number): string {
  if (totalCredits < 150) return "Pending";
  if (ogpa >= 3.7) return "First Class";
  if (ogpa >= 3.3) return "Second Class - Upper Division";
  if (ogpa >= 3) return "Second Class - Lower Division";
  if (ogpa >= 2) return "Pass";
  return "Not Eligible";
}

export function exceedsSemesterCreditCap(credits: number): boolean {
  return credits > 26;
}

export function isFullTimeStudent(
  semesterId: number,
  credits: number,
): boolean {
  const minimumCredits = semesterId === 6 ? 8 : 12;
  return credits >= minimumCredits;
}

export const semesterNorms: Record<
  DegreeCode,
  Record<number, number | [number, number]>
> = {
  IT: {
    1: 21.5,
    2: 15.5,
    3: 20,
    4: 16,
    5: [17, 22],
    6: 21,
    7: [17.5, 40],
    8: [17.5, 40],
  },
  ITM: {
    1: 19.5,
    2: 12,
    3: 22.5,
    4: 17,
    5: 24.5,
    6: [15.5, 20.5],
    7: [20, 39],
    8: [20, 39],
  },
  AI: {
    1: 21,
    2: 16.5,
    3: 18.5,
    4: 19,
    5: [20, 22.5],
    6: [12, 17],
    7: [24.5, 35.5],
    8: [24.5, 35.5],
  },
};

export function matchesSemesterNorm(
  degree: DegreeCode,
  semesterId: number,
  credits: number,
): boolean {
  const norm = semesterNorms[degree]?.[semesterId];
  if (typeof norm === "number") return credits === norm;
  if (Array.isArray(norm)) return credits >= norm[0] && credits <= norm[1];
  return false;
}
