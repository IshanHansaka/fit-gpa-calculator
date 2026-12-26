import { describe, expect, it } from "vitest";
import { gradeOptions, gradeToPoint } from "../constants/grades";
import { ModuleType, SemesterType } from "../types/Semester";
import {
  calculateCumulativeGpa,
  calculateGradedCredits,
  getClassStatus,
  calculateOgpaWithElectiveCap,
  calculateSgpa,
  classifyDegree,
  exceedsSemesterCreditCap,
  gradeForMark,
  hasFailedOrIncompleteGrade,
  isDeansListEligible,
  isEligibleForGraduation,
  isFullTimeStudent,
  matchesSemesterNorm,
  roundGpa,
  semesterNorms,
} from "./calculations";

const module = (
  credits: number,
  grade: string,
  gpa: "GPA" | "NGPA" = "GPA",
  name = "Module",
): ModuleType => ({ name, credits: String(credits), grade, gpa });

describe("MOD-01 grade assignment", () => {
  it.each([
    [85, "A+", 4],
    [84, "A", 4],
    [75, "A", 4],
    [74, "A-", 3.7],
    [70, "A-", 3.7],
    [69, "B+", 3.3],
    [65, "B+", 3.3],
    [64, "B", 3],
    [60, "B", 3],
    [59, "B-", 2.7],
    [55, "B-", 2.7],
    [54, "C+", 2.3],
    [50, "C+", 2.3],
    [49, "C", 2],
    [45, "C", 2],
    [44, "C-", 1.7],
    [40, "C-", 1.7],
    [39, "D", 1],
    [35, "D", 1],
  ])("maps mark %i to %s (%f)", (mark, grade, point) => {
    expect(gradeForMark(mark)).toEqual({ grade, point });
  });

  it("maps fail marks and grade points safely", () => {
    expect(gradeForMark(34)).toEqual({ grade: "F", point: 0 });
    expect(gradeToPoint.F).toBe(0);
    expect(gradeForMark(-1)).toEqual({ grade: "F", point: 0 });
    expect(gradeForMark(Number.NaN)).toEqual({ grade: "F", point: 0 });
    expect(gradeOptions).toEqual([
      "A+",
      "A",
      "A-",
      "B+",
      "B",
      "B-",
      "C+",
      "C",
      "C-",
      "D",
      "F",
      "I",
    ]);
  });
});

describe("SGPA-01 to SGPA-03", () => {
  it("calculates a weighted standard semester", () => {
    expect(
      calculateSgpa([module(3, "A"), module(4, "B+"), module(2.5, "C")]),
    ).toBe(3.18);
  });

  it("uses half-up rounding", () => {
    expect(roundGpa(3.455)).toBe(3.46);
    expect(roundGpa(3.454)).toBe(3.45);
    expect(roundGpa(Number.NaN)).toBe(0);
  });

  it("includes F and I in GPA credits", () => {
    expect(
      calculateSgpa([module(3, "A"), module(3, "F"), module(3, "I")]),
    ).toBe(1.33);
  });

  it("excludes NGPA modules", () => {
    expect(calculateSgpa([module(3, "A"), module(3, "A", "NGPA")])).toBe(4);
  });

  it("returns zero for no GPA credits", () => {
    expect(calculateSgpa([module(3, "A", "NGPA")])).toBe(0);
    expect(calculateSgpa([module(-1, "A")])).toBe(0);
    expect(calculateSgpa([module(Number.NaN, "A")])).toBe(0);
  });
});

describe("CGPA-01 and elective capping", () => {
  it("calculates a weighted multi-semester CGPA", () => {
    const semesters: SemesterType[] = [
      { id: 1, level: 1, semester: 1, modules: [module(21.5, "A")] },
      { id: 2, level: 1, semester: 2, modules: [module(15.5, "A-")] },
    ];
    expect(calculateCumulativeGpa(semesters)).toBe(3.87);
  });

  it("returns zero and ignores invalid or excluded cumulative modules", () => {
    expect(calculateCumulativeGpa([])).toBe(0);
    expect(
      calculateCumulativeGpa([
        {
          id: 1,
          level: 1,
          semester: 1,
          modules: [
            module(3, "A", "NGPA"),
            module(-1, "A"),
            module(Number.NaN, "A"),
          ],
        },
      ]),
    ).toBe(0);
  });

  it("counts actual weighted module credits", () => {
    const semesters: SemesterType[] = [
      {
        id: 1,
        level: 1,
        semester: 1,
        modules: [module(3, "A"), module(4, "B+"), module(2.5, "C")],
      },
    ];
    expect(calculateCumulativeGpa(semesters)).toBe(3.18);
  });

  it("caps excess elective credits at the highest grades", () => {
    const semesters: SemesterType[] = [
      {
        id: 1,
        level: 1,
        semester: 1,
        modules: [
          module(6, "A", "GPA", "Core"),
          module(2, "C", "GPA", "Elective 1"),
          module(2, "A-", "GPA", "Elective 2"),
          module(2, "B", "GPA", "Elective 3"),
        ],
      },
    ];
    expect(calculateOgpaWithElectiveCap(semesters, 4)).toBe(3.74);
  });
});

describe("Dean's List", () => {
  it("detects F and I grades in GPA and NGPA modules", () => {
    expect(hasFailedOrIncompleteGrade([module(3, "A")])).toBe(false);
    expect(hasFailedOrIncompleteGrade([module(3, "F", "NGPA")])).toBe(true);
    expect(hasFailedOrIncompleteGrade([module(3, "I")])).toBe(true);
  });

  it("accepts the standard boundary", () => {
    expect(
      isDeansListEligible({
        semesterId: 1,
        sgpa: 3.8,
        gpaCredits: 12,
        hasFailedOrIncompleteGrade: false,
      }),
    ).toBe(true);
  });

  it("rejects SGPA below the threshold", () => {
    expect(
      isDeansListEligible({
        semesterId: 1,
        sgpa: 3.79,
        gpaCredits: 18,
        hasFailedOrIncompleteGrade: false,
      }),
    ).toBe(false);
  });

  it("uses the semester 6 credit rule", () => {
    expect(
      isDeansListEligible({
        semesterId: 6,
        sgpa: 3.85,
        gpaCredits: 8,
        hasFailedOrIncompleteGrade: false,
      }),
    ).toBe(true);
    expect(
      isDeansListEligible({
        semesterId: 6,
        sgpa: 3.9,
        gpaCredits: 7,
        hasFailedOrIncompleteGrade: false,
      }),
    ).toBe(false);
  });

  it("rejects low non-semester-6 credits and all I/F or repeat cases", () => {
    expect(
      isDeansListEligible({
        semesterId: 4,
        sgpa: 3.95,
        gpaCredits: 11,
        hasFailedOrIncompleteGrade: false,
      }),
    ).toBe(false);
    expect(
      isDeansListEligible({
        semesterId: 2,
        sgpa: 3.9,
        gpaCredits: 15,
        hasFailedOrIncompleteGrade: true,
      }),
    ).toBe(false);
    expect(
      isDeansListEligible({
        semesterId: 2,
        sgpa: 3.9,
        gpaCredits: 15,
        hasFailedOrIncompleteGrade: false,
        hasRepeatUpgradedGrade: true,
      }),
    ).toBe(false);
  });
});

describe("graduation and classification", () => {
  it("accepts IT and ITM credit splits", () => {
    expect(
      isEligibleForGraduation({
        degree: "IT",
        gpaCredits: 135,
        ngpaCredits: 15,
        industrialTrainingCompleted: true,
        ogpa: 2.5,
      }),
    ).toBe(true);
  });

  it("accepts AI credits and rejects IT mismatches", () => {
    expect(
      isEligibleForGraduation({
        degree: "AI",
        gpaCredits: 134.5,
        ngpaCredits: 15.5,
        industrialTrainingCompleted: true,
        ogpa: 2.5,
      }),
    ).toBe(true);
    expect(
      isEligibleForGraduation({
        degree: "IT",
        gpaCredits: 134.5,
        ngpaCredits: 15.5,
        industrialTrainingCompleted: true,
        ogpa: 2.5,
      }),
    ).toBe(false);
  });

  it("rejects missing industrial training", () => {
    expect(
      isEligibleForGraduation({
        degree: "IT",
        gpaCredits: 138,
        ngpaCredits: 12,
        industrialTrainingCompleted: false,
        ogpa: 2.5,
      }),
    ).toBe(false);
  });

  it.each([
    [3.7, "First Class"],
    [3.69, "Second Class - Upper Division"],
    [3.3, "Second Class - Upper Division"],
    [3.29, "Second Class - Lower Division"],
    [3, "Second Class - Lower Division"],
    [2.99, "Pass"],
    [2, "Pass"],
    [1.99, "Not Eligible"],
  ])("classifies OGPA %f", (ogpa, className) => {
    expect(classifyDegree(ogpa, 150)).toBe(className);
  });

  it("shows Pending below 150 credits", () => {
    expect(classifyDegree(3.9, 149)).toBe("Pending");
  });
});

describe("LOAD-01 to LOAD-03", () => {
  it("rejects the absolute 26-credit maximum", () => {
    expect(exceedsSemesterCreditCap(26)).toBe(false);
    expect(exceedsSemesterCreditCap(26.5)).toBe(true);
  });

  it("returns false for unknown semester norms", () => {
    expect(matchesSemesterNorm("IT", 99, 20)).toBe(false);
  });

  it("checks full-time status", () => {
    expect(isFullTimeStudent(1, 12)).toBe(true);
    expect(isFullTimeStudent(1, 11.5)).toBe(false);
    expect(isFullTimeStudent(6, 8)).toBe(true);
    expect(isFullTimeStudent(6, 7.5)).toBe(false);
  });

  it("matches degree-specific semester norms", () => {
    expect(matchesSemesterNorm("IT", 1, 21.5)).toBe(true);
    expect(matchesSemesterNorm("IT", 5, 17)).toBe(true);
    expect(matchesSemesterNorm("ITM", 6, 20.5)).toBe(true);
    expect(matchesSemesterNorm("AI", 8, 35.5)).toBe(true);
    expect(matchesSemesterNorm("AI", 8, 35.6)).toBe(false);
  });

  it("contains every specification norm", () => {
    expect(Object.keys(semesterNorms.IT)).toHaveLength(8);
    expect(Object.keys(semesterNorms.ITM)).toHaveLength(8);
    expect(Object.keys(semesterNorms.AI)).toHaveLength(8);
  });
});

describe("graded credits only (#16)", () => {
  it("excludes ungraded template modules from credit totals", () => {
    // A full IT/AI-style template carries >= 135 credits before any
    // grade is entered; none of them may count yet.
    const template = [module(100, ""), module(50, ""), module(15, "", "NGPA")];
    expect(calculateGradedCredits(template)).toEqual({
      gpaCredits: 0,
      ngpaCredits: 0,
      gradePoints: 0,
    });
  });

  it("keeps the class Pending with no grades, however many template credits", () => {
    const { gpaCredits, ngpaCredits } = calculateGradedCredits([
      module(150, ""),
      module(15, "", "NGPA"),
    ]);
    expect(getClassStatus(gpaCredits + ngpaCredits, 0)).toBe("Pending");
  });

  it("shows Fail only at 135 graded credits with a GPA below 2.0", () => {
    const graded = calculateGradedCredits([module(135, "D")]);
    const ogpa = graded.gradePoints / graded.gpaCredits;
    expect(ogpa).toBe(1);
    expect(getClassStatus(graded.gpaCredits + graded.ngpaCredits, ogpa)).toBe(
      "Fail",
    );
    expect(getClassStatus(134.5, 1)).toBe("Pending");
    expect(getClassStatus(135, 2)).toBe("Pass");
    expect(getClassStatus(135, 3.7)).toBe("First Class");
  });

  it("does not let ungraded modules dilute a real GPA", () => {
    const modules = [module(3, "A"), module(100, "")];
    expect(calculateSgpa(modules)).toBe(4);
    expect(
      calculateCumulativeGpa([
        { id: 1, level: 1, semester: 1, modules },
      ]),
    ).toBe(4);
    expect(calculateGradedCredits(modules).gpaCredits).toBe(3);
  });

  it("still counts entered F grades and graded NGPA modules", () => {
    expect(
      calculateGradedCredits([module(3, "F"), module(2, "A", "NGPA")]),
    ).toEqual({ gpaCredits: 3, ngpaCredits: 2, gradePoints: 0 });
  });
});
