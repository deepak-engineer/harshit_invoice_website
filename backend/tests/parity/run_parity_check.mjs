#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');

// Parse 2026 holidays from canonical SQL seed 0007_seed_holidays_2026.sql
const holSql = fs.readFileSync(
  path.join(repoRoot, 'backend', 'migrations', '0007_seed_holidays_2026.sql'),
  'utf8'
);
const holidaysList = [];
const rowRe = /\('([^']+)',\s*'(\d{4}-\d{2}-\d{2})',\s*'([^']+)'\)/g;
let m;
while ((m = rowRe.exec(holSql)) !== null) {
  holidaysList.push({
    state_code: m[1],
    holiday_date: m[2],
    name: m[3].replace(/''/g, "'"),
  });
}

// 3-month exported sample covering real scenarios (2026-08, 2026-09, 2026-10)
const dataset = {
  as_of_utc: '2026-11-05T06:00:00Z',
  months: ['2026-08', '2026-09', '2026-10'],
  holidays: holidaysList,
  employees: [
    {
      id: 1,
      emp_id: 'EMP001',
      name: 'Rajesh Sharma',
      email: 'rajesh@example.com',
      state: 'Delhi',
      daily_salary: '600.00',
      joined_on: '2026-08-01',
      exited_on: null,
      salary_history: [
        { effective_from: '2026-08-01', daily_paise: 50000 },
        { effective_from: '2026-09-16', daily_paise: 60000 },
      ],
    },
    {
      id: 2,
      emp_id: 'EMP002',
      name: 'Vikram Patel',
      email: 'vikram@example.com',
      state: 'Maharashtra',
      daily_salary: '750.00',
      joined_on: '2026-08-10',
      exited_on: null,
      salary_history: [{ effective_from: '2026-08-10', daily_paise: 75000 }],
    },
  ],
  attendance: [
    // Aug 2026 (has Independence Day Aug 15 Sat, + Rajesh has unclosed WORKING + holiday PRESENT on Aug 15)
    { employee_id: 1, attendance_date: '2026-08-03', status: 'PRESENT', working_minutes: 480 },
    { employee_id: 1, attendance_date: '2026-08-04', status: 'HALF_DAY', working_minutes: 240 },
    { employee_id: 1, attendance_date: '2026-08-05', status: 'WORKING', working_minutes: 0 },
    { employee_id: 1, attendance_date: '2026-08-15', status: 'PRESENT', working_minutes: 480 }, // Worked on holiday!
    { employee_id: 2, attendance_date: '2026-08-11', status: 'PRESENT', working_minutes: 500 },
    // Sept 2026 (Rajesh receives mid-month raise 500 -> 600 on 2026-09-16; had PRESENT before AND after)
    { employee_id: 1, attendance_date: '2026-09-02', status: 'PRESENT', working_minutes: 480 },
    { employee_id: 1, attendance_date: '2026-09-18', status: 'PRESENT', working_minutes: 490 },
    { employee_id: 2, attendance_date: '2026-09-17', status: 'HALF_DAY', working_minutes: 240 },
    // Oct 2026 (Gandhi Jayanti Oct 02 Fri + Vijayadashami + Diwali)
    { employee_id: 1, attendance_date: '2026-10-05', status: 'PRESENT', working_minutes: 480 },
    { employee_id: 2, attendance_date: '2026-10-06', status: 'PRESENT', working_minutes: 480 },
  ],
};

// Reconstruct exact OLD algorithm: PHP legacy attendance_routes.php + JS holidays2026 add-on
function calcLegacyJsAndPhp(yearMonth) {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);

  return dataset.employees.map((emp) => {
    const records = dataset.attendance.filter(
      (a) => a.employee_id === emp.id && a.attendance_date.startsWith(`${yearMonth}-`)
    );
    const currentSalary = Number(emp.daily_salary); // Old system had no history -> overwrote history!
    let baseTotal = 0;
    let presentDays = 0;
    let halfDays = 0;

    for (const r of records) {
      if (r.status === 'PRESENT' || r.status === 'WORKING') {
        presentDays += 1;
        baseTotal += currentSalary;
      } else if (r.status === 'HALF_DAY') {
        halfDays += 1;
        baseTotal += 300; // legacy flat Rs 300
      }
    }

    // Old JS blindly looped all state holidays matching month without checking attendance_date collision or joined_on!
    let holDays = 0;
    for (const h of holidaysList) {
      if (h.state_code === emp.state && h.holiday_date.startsWith(`${yearMonth}-`)) {
        const dayNum = Number(h.holiday_date.split('-')[2]);
        const dt = new Date(Date.UTC(y, m - 1, dayNum));
        if (dt.getUTCDay() !== 0) {
          holDays += 1;
        }
      }
    }

    return {
      employee_id: emp.id,
      name: emp.name,
      old_paise: Math.round((baseTotal + holDays * currentSalary) * 100),
      present_days: presentDays,
      half_days: halfDays,
      holiday_days: holDays,
    };
  });
}

const phpBin = process.platform === 'win32' ? 'C:\\xampp\\php\\php.exe' : 'php';
const phpRaw = execFileSync(phpBin, [path.join(__dirname, 'eval_php_payroll.php')], {
  input: JSON.stringify(dataset),
  encoding: 'utf8',
});
const phpResults = JSON.parse(phpRaw);

console.log('=== 3-Month Payroll Parity Harness (OLD JS/PHP vs NEW PHP PayrollService) ===\n');
let diffCount = 0;

for (const ym of dataset.months) {
  const oldList = calcLegacyJsAndPhp(ym);
  const newList = phpResults[ym] || [];

  for (const oldRow of oldList) {
    const newRow = newList.find((r) => r.employee_id === oldRow.employee_id);
    const newPaise = newRow ? newRow.net_salary_paise : 0;
    const diffPaise = newPaise - oldRow.old_paise;
    if (diffPaise !== 0) diffCount++;

    console.log(
      `${ym} | ${oldRow.name.padEnd(15)} | OLD: ₹${(oldRow.old_paise / 100).toFixed(2).padStart(9)} | NEW: ₹${(newPaise / 100).toFixed(2).padStart(9)} | DIFF: ${(diffPaise >= 0 ? '+' : '')}₹${(diffPaise / 100).toFixed(2)}`
    );
  }
}

console.log(`\nTotal employee-month pairs with expected parity differences: ${diffCount}`);
