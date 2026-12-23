export const SOIL_PARAM_CONFIG = [
  {
    key: "N",
    label: "Nitrogen",
    short: "N",
    unit: "kg/ha",
    min: 0,
    max: 200,
    step: 1,
    group: "soil",
    optMin: 21,
    optMax: 84,
    help: "Primary vegetative & chlorophyll driver",
  },
  {
    key: "P",
    label: "Phosphorus",
    short: "P",
    unit: "kg/ha",
    min: 0,
    max: 150,
    step: 1,
    group: "soil",
    optMin: 28,
    optMax: 68,
    help: "Root vigor, flowering & seed set",
  },
  {
    key: "K",
    label: "Potassium",
    short: "K",
    unit: "kg/ha",
    min: 0,
    max: 220,
    step: 1,
    group: "soil",
    optMin: 20,
    optMax: 49,
    help: "Water regulation & disease resistance",
  },
  {
    key: "ph",
    label: "Soil pH",
    short: "pH",
    unit: "pH",
    min: 3.5,
    max: 9.5,
    step: 0.1,
    group: "soil",
    optMin: 6.0,
    optMax: 6.9,
    help: "Nutrient bioavailability threshold",
  },
  {
    key: "rainfall",
    label: "Rainfall",
    short: "Rain",
    unit: "mm",
    min: 10,
    max: 320,
    step: 1,
    group: "climate",
    optMin: 65,
    optMax: 124,
    help: "Expected seasonal/monthly precipitation",
  },
  {
    key: "temperature",
    label: "Temperature",
    short: "Temp",
    unit: "°C",
    min: 5,
    max: 48,
    step: 0.5,
    group: "climate",
    optMin: 22.8,
    optMax: 28.6,
    help: "Mean canopy ambient temperature",
  },
  {
    key: "humidity",
    label: "Humidity",
    short: "RH",
    unit: "%",
    min: 10,
    max: 100,
    step: 0.5,
    group: "climate",
    optMin: 60,
    optMax: 90,
    help: "Relative humidity during vegetative stage",
  },
];

export const PRIMARY_SEASONS = ["Kharif", "Rabi", "Summer", "Whole Year"];

export function formatINR(value, decimals = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const num = Number(value);
  const absFormatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(Math.abs(num));
  return `${num < 0 ? "-" : ""}₹${absFormatted}`;
}

export function formatINRCompact(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const num = Number(value);
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatNumber(value, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(Number(value));
}

export function formatMonthShort(ym) {
  if (!ym || typeof ym !== "string") return "";
  const [year, month] = ym.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mIdx = parseInt(month, 10) - 1;
  if (mIdx < 0 || mIdx > 11) return ym;
  return `${months[mIdx]} '${year.slice(2)}`;
}
