import { Employee, AwardRate, SimproEntry } from "./types";

export const EMPLOYEES: Employee[] = [
  { id: "e1", name: "Jake Thompson",   role: "tradesperson",   flatRateHourly: 55 },
  { id: "e2", name: "Liam Carter",     role: "tradesperson",   flatRateHourly: 52 },
  { id: "e3", name: "Noah Williams",   role: "apprentice_yr4", flatRateHourly: 38 },
  { id: "e4", name: "Ethan Brown",     role: "apprentice_yr3", flatRateHourly: 32 },
  { id: "e5", name: "Mason Davis",     role: "apprentice_yr3", flatRateHourly: 31 },
  { id: "e6", name: "Oliver Wilson",   role: "apprentice_yr2", flatRateHourly: 26 },
  { id: "e7", name: "Lucas Moore",     role: "apprentice_yr2", flatRateHourly: 25 },
  { id: "e8", name: "Aiden Taylor",    role: "apprentice_yr1", flatRateHourly: 20 },
  { id: "e9", name: "Caleb Anderson",  role: "apprentice_yr1", flatRateHourly: 20 },
  { id: "e10", name: "Dylan Thomas",   role: "tradesperson",   flatRateHourly: 50 },
];

export const DEFAULT_AWARD_RATES: AwardRate[] = [
  { role: "tradesperson",   label: "Tradesperson",      normalRate: 38.20, rate1_5x: 57.30, rate2x: 76.40 },
  { role: "apprentice_yr4", label: "Apprentice Year 4", normalRate: 29.50, rate1_5x: 44.25, rate2x: 59.00 },
  { role: "apprentice_yr3", label: "Apprentice Year 3", normalRate: 24.80, rate1_5x: 37.20, rate2x: 49.60 },
  { role: "apprentice_yr2", label: "Apprentice Year 2", normalRate: 20.10, rate1_5x: 30.15, rate2x: 40.20 },
  { role: "apprentice_yr1", label: "Apprentice Year 1", normalRate: 15.20, rate1_5x: 22.80, rate2x: 30.40 },
];

// Mock Simpro timesheet entries for this week
const today = new Date();
const weekDates = Array.from({ length: 5 }, (_, i) => {
  const d = new Date(today);
  d.setDate(today.getDate() - today.getDay() + 1 + i);
  return d.toISOString().split("T")[0];
});

export const MOCK_SIMPRO: SimproEntry[] = [
  { employeeId: "e1", employeeName: "Jake Thompson",  date: weekDates[0], jobCode: "JB-2241", jobName: "Westfield Rewire",      hours: 8.5 },
  { employeeId: "e1", employeeName: "Jake Thompson",  date: weekDates[1], jobCode: "JB-2241", jobName: "Westfield Rewire",      hours: 9.0 },
  { employeeId: "e2", employeeName: "Liam Carter",    date: weekDates[0], jobCode: "JB-2189", jobName: "Harbour St Fitout",     hours: 7.6 },
  { employeeId: "e2", employeeName: "Liam Carter",    date: weekDates[1], jobCode: "JB-2189", jobName: "Harbour St Fitout",     hours: 8.0 },
  { employeeId: "e3", employeeName: "Noah Williams",  date: weekDates[0], jobCode: "JB-2241", jobName: "Westfield Rewire",      hours: 7.6 },
  { employeeId: "e4", employeeName: "Ethan Brown",    date: weekDates[0], jobCode: "JB-2305", jobName: "North Ryde Residential", hours: 8.0 },
  { employeeId: "e5", employeeName: "Mason Davis",    date: weekDates[0], jobCode: "JB-2305", jobName: "North Ryde Residential", hours: 7.6 },
  { employeeId: "e6", employeeName: "Oliver Wilson",  date: weekDates[0], jobCode: "JB-2189", jobName: "Harbour St Fitout",     hours: 9.5 },
  { employeeId: "e7", employeeName: "Lucas Moore",    date: weekDates[1], jobCode: "JB-2241", jobName: "Westfield Rewire",      hours: 7.6 },
  { employeeId: "e8", employeeName: "Aiden Taylor",   date: weekDates[0], jobCode: "JB-2305", jobName: "North Ryde Residential", hours: 8.5 },
  { employeeId: "e9", employeeName: "Caleb Anderson", date: weekDates[1], jobCode: "JB-2189", jobName: "Harbour St Fitout",     hours: 7.6 },
  { employeeId: "e10", employeeName: "Dylan Thomas",  date: weekDates[0], jobCode: "JB-2241", jobName: "Westfield Rewire",      hours: 10.0 },
];
