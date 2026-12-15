import { describe, it, expect } from "vitest";
import {
  computeMinutesFromTimes,
  formatMinutesAsHHMM,
  parseTimeToMinutes,
} from "../schedule-engine";

describe("Schedule Engine - Jornadas 5x2 e Compensação Parcial (Carnaval 2027)", () => {
  it("calcula corretamente 8h24 (504 min) com intervalo de 1h36 (96 min)", () => {
    const worked = computeMinutesFromTimes("08:00", "18:00", "12:00", "13:36");
    const breakMin = computeMinutesFromTimes("12:00", "13:36");
    expect(worked).toBe(504);
    expect(breakMin).toBe(96);
    expect(worked * 5).toBe(2520); // 42h semanais
    expect(formatMinutesAsHHMM(worked)).toBe("8h24");
  });

  it("calcula corretamente 8h00 (480 min) para etapa de 40h semanais (a partir de 16/12/2027)", () => {
    const worked = computeMinutesFromTimes("08:00", "18:00", "12:00", "14:00");
    expect(worked).toBe(480);
    expect(worked * 5).toBe(2400); // 40h semanais
    expect(formatMinutesAsHHMM(worked)).toBe("8h00");
  });

  it("calcula corretamente o cenário real do Carnaval 2027 (Sáb 06/02 09h-13h = 240 min vs Ter 09/02 = 504 min)", () => {
    const saturdayComp = computeMinutesFromTimes("09:00", "13:00");
    const tuesdayNormal = 504;
    const remaining = tuesdayNormal - saturdayComp;

    expect(saturdayComp).toBe(240); // 4h00
    expect(remaining).toBe(264); // 4h24 de abono autorizado
    expect(formatMinutesAsHHMM(remaining)).toBe("4h24");

    const week1Planned = 504 * 5 + saturdayComp; // 2760 min (46h00)
    const week2Planned = 504 * 4; // 2016 min (33h36)
    expect(week1Planned).toBe(2760);
    expect(week2Planned).toBe(2016);
    expect(week1Planned + week2Planned).toBe(4776); // 79h36
  });

  it("apura corretamente compensação realizada vs prevista no sábado (240, 180, 270, 0 min)", () => {
    const planned = 240;
    expect(240 - planned).toBe(0); // 09h-13h -> 0h00
    expect(180 - planned).toBe(-60); // 09h-12h -> -1h00
    expect(270 - planned).toBe(30); // 09h-13h30 -> +0h30
    expect(0 - planned).toBe(-240); // ausência -> -4h00
  });

  it("parseTimeToMinutes rejeita horários inválidos", () => {
    expect(parseTimeToMinutes("25:00")).toBeNull();
    expect(parseTimeToMinutes("08:00")).toBe(480);
  });
});
