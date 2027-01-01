const perResident = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, useGrouping: "always" });
const whole = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const count = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

export const euroPerResident = (value: number | null) => (value === null ? "n.d." : perResident.format(value));
export const euro = (value: number | null) => (value === null ? "n.d." : whole.format(value));
export const integer = (value: number) => count.format(value);
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, useGrouping: "always" });
export const tick = (value: number) => decimal.format(value);
export const millions = (value: number) =>
  `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(value / 1e6)} mln €`;
export const date = (iso: string) => iso.split("-").reverse().join("/");
const change = new Intl.NumberFormat("it-IT", { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });
export const difference = (value: number, reference: number) => change.format(value / reference - 1);
export const wholeNumber = (value: number | null) => (value === null ? "n.d." : count.format(value));
