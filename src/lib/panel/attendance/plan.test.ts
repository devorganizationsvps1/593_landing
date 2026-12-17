import { describe, expect, it } from "vitest";
import { ATTENDANCE, attendanceWindow, isAttendanceDay, nextPollMs, planTimes } from "./plan";

const DAY = "2026-12-16"; // Çarşamba
const MIN = 60_000;
const at = (hm: string) => new Date(`${DAY}T${hm}:00+03:00`);

describe("planTimes", () => {
  it("her zaman 3 saat, en az 20 dk arayla, onay süresi 10:30'u aşmadan", () => {
    const { start, end } = attendanceWindow(DAY);
    for (let i = 0; i < 2000; i++) {
      const t = planTimes(DAY, at("08:30")).map((d) => d.getTime());
      expect(t).toHaveLength(3);
      expect(t[0]).toBeGreaterThanOrEqual(start.getTime());
      expect(t[2] + ATTENDANCE.responseMin * MIN).toBeLessThanOrEqual(end.getTime());
      expect(t[1] - t[0]).toBeGreaterThanOrEqual(ATTENDANCE.minGapMin * MIN - 1);
      expect(t[2] - t[1]).toBeGreaterThanOrEqual(ATTENDANCE.minGapMin * MIN - 1);
    }
  });

  it("uç rastgele değerlerde sınırda kalır", () => {
    expect(planTimes(DAY, at("08:30"), () => 0)).toEqual([at("09:00"), at("09:20"), at("09:40")]);
  });

  it("pencere ortasında kurulursa geçmiş saat üretmez, sığan kadar planlar", () => {
    const t = planTimes(DAY, at("10:00"));
    expect(t).toHaveLength(1);
    expect(t[0].getTime()).toBeGreaterThanOrEqual(at("10:00").getTime());
    expect(planTimes(DAY, at("10:20"))).toEqual([]);
  });
});

describe("isAttendanceDay", () => {
  it("hafta sonu ve resmî tatilde yoklama yok", () => {
    expect(isAttendanceDay(DAY)).toBe(true);
    expect(isAttendanceDay("2026-12-19")).toBe(false);
    expect(isAttendanceDay("2027-01-01")).toBe(false);
  });
});

describe("nextPollMs", () => {
  it("pencerede sık, öncesinde tam başlangıca kadar, sonrasında seyrek", () => {
    expect(nextPollMs(DAY, at("09:30"))).toBe(15_000);
    expect(nextPollMs(DAY, at("08:58"))).toBe(2 * MIN);
    expect(nextPollMs(DAY, at("14:00"))).toBe(5 * MIN);
  });
});
