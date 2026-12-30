import { describe, expect, it } from "vitest";
import { applyStatusChange, computeNumbers, isOverdue, leadTitle, sortForColumn, todayIn, type StagePatch } from "@/lib/pipeline";

const T1 = new Date("2026-12-01T10:00:00Z");
const T2 = new Date("2026-12-05T10:00:00Z");
const fresh: StagePatch = { status: "new", contactedAt: null, repliedAt: null, wonAt: null };

describe("applyStatusChange", () => {
  it("new -> won stamps contacted, replied and won", () => {
    expect(applyStatusChange(fresh, "won", T1)).toEqual({
      status: "won",
      contactedAt: T1.toISOString(),
      repliedAt: T1.toISOString(),
      wonAt: T1.toISOString(),
    });
  });

  it("keeps the first date when a stage is reached again", () => {
    const contacted = applyStatusChange(fresh, "contacted", T1);
    const replied = applyStatusChange(contacted, "replied", T2);
    expect(replied.contactedAt).toBe(T1.toISOString());
    expect(replied.repliedAt).toBe(T2.toISOString());
  });

  it("moving back clears later stages (undo a mistaken click)", () => {
    const won = applyStatusChange(fresh, "won", T1);
    expect(applyStatusChange(won, "meeting", T2)).toMatchObject({ status: "meeting", repliedAt: T1.toISOString(), wonAt: null });
    expect(applyStatusChange(won, "new", T2)).toEqual(fresh);
  });

  it("lost keeps the stages already reached", () => {
    const replied = applyStatusChange(fresh, "replied", T1);
    expect(applyStatusChange(replied, "lost", T2)).toEqual({ ...replied, status: "lost" });
    expect(applyStatusChange(fresh, "lost", T2)).toEqual({ ...fresh, status: "lost" });
  });
});

describe("todayIn / isOverdue", () => {
  it("uses the business time zone, not UTC", () => {
    const lateUtc = new Date("2026-12-30T19:00:00Z"); // 01:00 on the 31st in Dhaka
    expect(todayIn("Asia/Dhaka", lateUtc)).toBe("2026-12-31");
    expect(todayIn("UTC", lateUtc)).toBe("2026-12-30");
  });

  it("overdue = follow-up before today on an open lead", () => {
    expect(isOverdue({ nextFollowUp: "2026-12-29", status: "contacted" }, "2026-12-30")).toBe(true);
    expect(isOverdue({ nextFollowUp: "2026-12-30", status: "contacted" }, "2026-12-30")).toBe(false); // due today
    expect(isOverdue({ nextFollowUp: "2026-12-29", status: "won" }, "2026-12-30")).toBe(false);
    expect(isOverdue({ nextFollowUp: "2026-12-29", status: "lost" }, "2026-12-30")).toBe(false);
    expect(isOverdue({ nextFollowUp: null, status: "new" }, "2026-12-30")).toBe(false);
  });
});

describe("sortForColumn", () => {
  it("puts overdue first, then soonest follow-up, then no date (newest first)", () => {
    const mk = (id: string, nextFollowUp: string | null, updatedAt = "2026-12-01") => ({ id, nextFollowUp, status: "contacted" as const, updatedAt });
    const sorted = sortForColumn(
      [mk("none-old", null, "2026-11-01"), mk("future", "2027-01-10"), mk("overdue2", "2026-12-20"), mk("soon", "2027-01-02"), mk("none-new", null, "2026-12-20"), mk("overdue1", "2026-12-01")],
      "2026-12-30",
    );
    expect(sorted.map((x) => x.id)).toEqual(["overdue1", "overdue2", "soon", "future", "none-new", "none-old"]);
  });
});

describe("computeNumbers", () => {
  const base = { contactedAt: null, repliedAt: null, wonAt: null, dealUpfront: null, dealMonthly: null, currency: null };
  it("counts stages reached and sums won deals per currency", () => {
    const n = computeNumbers([
      { ...base, status: "new" },
      { ...base, status: "contacted", contactedAt: "x" },
      { ...base, status: "lost", contactedAt: "x", repliedAt: "x" }, // lost after replying
      { ...base, status: "won", contactedAt: "x", repliedAt: "x", wonAt: "x", dealUpfront: 25000, dealMonthly: 3000, currency: "BDT" },
      { ...base, status: "won", contactedAt: "x", repliedAt: "x", wonAt: "x", dealUpfront: 15000.5, currency: "BDT" },
      { ...base, status: "won", contactedAt: "x", repliedAt: "x", wonAt: "x", dealUpfront: 300, dealMonthly: 50, currency: "USD" },
      { ...base, status: "meeting", contactedAt: "x", repliedAt: "x", dealUpfront: 99999, currency: "BDT" }, // not won: excluded
    ]);
    expect(n).toEqual({
      contacted: 6,
      replied: 5,
      won: 3,
      upfront: { BDT: 40000.5, USD: 300 },
      monthly: { BDT: 3000, USD: 50 },
    });
  });

  it("empty pipeline is all zeros", () => {
    expect(computeNumbers([])).toEqual({ contacted: 0, replied: 0, won: 0, upfront: {}, monthly: {} });
  });
});

describe("leadTitle", () => {
  it("uses my verified name, never a Google name", () => {
    expect(leadTitle({ verifiedName: "Smile Dental", niche: "dentist", city: "Dhaka" })).toBe("Smile Dental");
    expect(leadTitle({ verifiedName: "  ", niche: "dentist", city: "Dhaka" })).toBe("Unnamed dentist · Dhaka");
  });
});
