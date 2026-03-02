export type EmployeeRole =
  | "apprentice_yr1"
  | "apprentice_yr2"
  | "apprentice_yr3"
  | "apprentice_yr4"
  | "tradesperson";

export interface Employee {
  id: string;
  name: string;
  role: EmployeeRole;
  flatRateHourly: number;
}

export interface ClockEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  clockedInAt: string;   // ISO string
  clockedOutAt: string | null;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
  photoDataUrl: string | null;
}

export interface AwardRate {
  role: EmployeeRole;
  label: string;
  normalRate: number;
  rate1_5x: number;
  rate2x: number;
}

export interface SimproEntry {
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  jobCode: string;
  jobName: string;
  hours: number;
}
