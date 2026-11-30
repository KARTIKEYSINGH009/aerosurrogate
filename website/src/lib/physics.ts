/**
 * EV highway physics ported exactly from src/physics/ev_range.py.
 * Reference EV: 75 kWh battery, 90% usable, 1,850 kg, Crr 0.0085,
 * powertrain efficiency 0.92, 500 W auxiliary draw. Air density 1.225 kg/m3.
 * Default highway speed for this site is 110 km/h.
 */

export const AIR_DENSITY = 1.225;
export const EV_BATTERY_KWH = 75.0;
export const EV_USABLE_FRACTION = 0.9;
export const EV_MASS_KG = 1850.0;
export const EV_CRR = 0.0085;
export const EV_POWERTRAIN_EFFICIENCY = 0.92;
export const EV_AUX_POWER_W = 500.0;
export const HIGHWAY_SPEED_KMH = 110;
export const REFERENCE_CD = 0.285;

export function dragArea(cd: number, frontalAreaM2: number): number {
  return cd * frontalAreaM2;
}

export function aeroDragForceN(cd: number, frontalAreaM2: number, speedKmh: number): number {
  const v = speedKmh / 3.6;
  return 0.5 * AIR_DENSITY * dragArea(cd, frontalAreaM2) * v * v;
}

export function aeroPowerKw(cd: number, frontalAreaM2: number, speedKmh: number): number {
  const v = speedKmh / 3.6;
  return (aeroDragForceN(cd, frontalAreaM2, speedKmh) * v) / 1000;
}

export function rollingForceN(): number {
  return EV_CRR * EV_MASS_KG * 9.80665;
}

/** Electrical battery power draw in kW at steady speed. */
export function batteryPowerKw(cd: number, frontalAreaM2: number, speedKmh: number): number {
  const v = speedKmh / 3.6;
  const pAeroMech = aeroDragForceN(cd, frontalAreaM2, speedKmh) * v;
  const pRollMech = rollingForceN() * v;
  const pElectricalW = (pAeroMech + pRollMech) / EV_POWERTRAIN_EFFICIENCY + EV_AUX_POWER_W;
  return pElectricalW / 1000;
}

export function consumptionWhPerKm(cd: number, frontalAreaM2: number, speedKmh: number): number {
  return (batteryPowerKw(cd, frontalAreaM2, speedKmh) * 1000) / speedKmh;
}

export function cruisingRangeKm(cd: number, frontalAreaM2: number, speedKmh: number): number {
  const usableWh = EV_BATTERY_KWH * EV_USABLE_FRACTION * 1000;
  return usableWh / consumptionWhPerKm(cd, frontalAreaM2, speedKmh);
}

/** Range gain in km of the current design versus a reference Cd at the same frontal area. */
export function rangeDeltaKm(
  cd: number,
  frontalAreaM2: number,
  referenceCd: number,
  speedKmh: number,
): number {
  return (
    cruisingRangeKm(cd, frontalAreaM2, speedKmh) -
    cruisingRangeKm(referenceCd, frontalAreaM2, speedKmh)
  );
}
