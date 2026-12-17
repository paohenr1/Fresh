import example from "./example.json" with { type: "json" };
export const ACCOUNTS = ["Cash", "RRSP", "TFSA"] as const;
export type AccountType = (typeof ACCOUNTS)[number];
export type Account = {
  balance: number;
  contribution: number;
  indexationPercent: number;
};
export type Person = {
  dob: string;
  retirementAge: number;
  planEnd: string;
  income: number;
  pension: number;
  pensionIndexationPercent: number;
  cppPercent: number;
  cppAge: number;
  oasPercent: number;
  oasDeferral: number;
  accounts: Record<AccountType, Account>;
};
export type Scenario = {
  client: Person;
  spouse: Person;
  hasSpouse: boolean;
  beforeReturn: number;
  retirementReturn: number;
  inflation: number;
  order: AccountType[];
  asOf?: string;
};

// Update these together when using newly published government reference amounts.
// These are the figures specified for this illustration, not a live rate feed.
export const GOVERNMENT = {
  referenceYear: 2026,
  cppAnnualMaximum: 18092,
  oasAnnualMaximum: 8908,
};

export const DISCLAIMER =
  "Values are estimates, not guarantees. This is a gross, pre-tax illustration. Income taxes, OAS clawback, GIS, RRIF minimums, LIF maximums, pension splitting, fees, survivor pensions and CPP survivor benefits are excluded. RRSP and TFSA balances do not represent equal spendable income after tax. Retirement and plan endpoints use annual approximations. Pensions follow each person’s entered indexation rate; government reference amounts are extrapolated with general inflation. Remaining savings are assumed available to a surviving spouse without modelling legal transfers or estate taxes.";

export type Row = {
  year: number;
  ages: (number | null)[];
  retired: boolean;
  need: number;
  employment: number;
  cpp: number;
  oas: number;
  pension: number;
  draw: number;
  shortage: number;
  contributions: number;
  balances: Record<AccountType, number>;
  total: number;
  openingBalances: Record<AccountType, number>;
  contributionsByAccount: Record<AccountType, number>;
  withdrawalsByAccount: Record<AccountType, number>;
  investmentReturns: Record<AccountType, number>;
  rawShortage: number;
};
export type Projection = {
  rows: Row[];
  startYear: number;
  endYear: number;
  retirementYears: number[];
  firstRetirementYear: number;
  savingsAtRetirement: number;
  startingSavings: number;
  finalBalance: number;
  firstTarget: number;
  fundedYears: number;
  retirementYearsCount: number;
  firstShortfall: Row | undefined;
  alreadyRetired: boolean;
};
export type ValidationErrors = Record<string, string>;

export const currency = (value: number) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(roundWholeDollar(value));
/** Match Python's ties-to-even whole-dollar display; don't round calculations. */
function roundWholeDollar(value: number) {
  const lower = Math.floor(value);
  return value - lower === 0.5
    ? lower + (Math.abs(lower) % 2)
    : Math.round(value);
}
export const compact = (value: number) => {
  if (Math.abs(value) >= 1e6) return `$${(value / 1e6).toFixed(1)}m`;
  if (Math.abs(value) >= 1e3) return `$${Math.round(value / 1e3)}k`;
  return currency(value);
};
export const yearOf = (date: string) => Number(date.slice(0, 4));
export const retirementYear = (person: Person) =>
  yearOf(person.dob) + person.retirementAge;
export const scenarioDate = (s: Scenario) =>
  s.asOf ? new Date(`${s.asOf}T12:00:00`) : new Date();

/** Rate inputs are percentage numbers: 2.5 means 2.5%, never 250%. */
export function indexedAmount(
  amount: number,
  annualPercent: number,
  years: number,
) {
  if (
    !Number.isFinite(annualPercent) ||
    annualPercent < -100 ||
    !Number.isInteger(years) ||
    years < 0
  )
    throw new Error(
      "Indexation requires a finite percentage of at least -100 and nonnegative whole years.",
    );
  const factor = Math.pow(1 + annualPercent / 100, years);
  const value = amount * factor;
  if (!Number.isFinite(factor) || !Number.isFinite(value))
    throw new Error("Indexed amount exceeds numeric capacity.");
  return value;
}
export function currentAge(dob: string, now = new Date()) {
  const [year, month, day] = dob.split("-").map(Number);
  if (!year || !month || !day || Number.isNaN(now.getTime())) return null;
  return (
    now.getFullYear() -
    year -
    (now.getMonth() + 1 < month ||
    (now.getMonth() + 1 === month && now.getDate() < day)
      ? 1
      : 0)
  );
}
export function defaultScenario(now?: Date): Scenario {
  // Match examples/fictional.json exactly. Opening the page doesn't advance
  // the base date or quietly change birthdays and contribution base amounts.
  const s = structuredClone(example) as Scenario;
  if (now)
    s.asOf = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return s;
}
const validDate = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
};
export function validate(s: Scenario, now = scenarioDate(s)): ValidationErrors {
  const errors: ValidationErrors = {};
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const check = (
    key: string,
    n: number,
    min: number,
    max = Number.MAX_SAFE_INTEGER,
  ) => {
    if (!Number.isFinite(n) || n < min || n > max)
      errors[key] = max === Number.MAX_SAFE_INTEGER
        ? n > max ? "Enter a smaller dollar amount." : "Enter $0 or more."
        : !Number.isFinite(max)
          ? `Enter ${min}% or more.`
          : `Enter a number from ${min.toLocaleString()} to ${max.toLocaleString()}.`;
  };
  if (s.asOf !== undefined && !validDate(s.asOf))
    errors.asOf = "Invalid stored scenario start date.";
  (
    [["client", s.client], ...(s.hasSpouse ? [["spouse", s.spouse]] : [])] as [
      string,
      Person,
    ][]
  ).forEach(([key, p]) => {
    if (!validDate(p.dob) || p.dob > today)
      errors[`${key}.dob`] =
        "Enter a valid date of birth, no later than today.";
    if (!validDate(p.planEnd))
      errors[`${key}.planEnd`] = "Enter a valid plan end date.";
    check(`${key}.retirementAge`, p.retirementAge, 0, 120);
    if (!Number.isInteger(p.retirementAge))
      errors[`${key}.retirementAge`] = "Use a whole age.";
    if (validDate(p.planEnd) && validDate(p.dob)) {
      if (yearOf(p.planEnd) < now.getFullYear())
        errors[`${key}.planEnd`] =
          "Plan end must be in the current year or later.";
      if (yearOf(p.planEnd) <= retirementYear(p))
        errors[`${key}.planEnd`] =
          "Plan end must be after the retirement year.";
      if (yearOf(p.planEnd) - yearOf(p.dob) > 120)
        errors[`${key}.planEnd`] = "Choose a planning age of 120 or younger.";
      if (retirementYear(p) < yearOf(p.dob))
        errors[`${key}.retirementAge`] = "Retirement must follow birth.";
    }
    for (const name of ["income", "pension"] as const)
      check(`${key}.${name}`, p[name], 0);
    check(
      `${key}.pensionIndexationPercent`,
      p.pensionIndexationPercent,
      -100,
      Infinity,
    );
    check(`${key}.cppPercent`, p.cppPercent, 0, 100);
    check(`${key}.oasPercent`, p.oasPercent, 0, 100);
    check(`${key}.cppAge`, p.cppAge, 60, 70);
    check(`${key}.oasDeferral`, p.oasDeferral, 0, 5);
    if (!Number.isInteger(p.cppAge))
      errors[`${key}.cppAge`] = "Use a whole age from 60 to 70.";
    if (!Number.isInteger(p.oasDeferral))
      errors[`${key}.oasDeferral`] = "Use whole years from 0 to 5.";
    for (const type of ACCOUNTS) {
      check(`${key}.${type}.balance`, p.accounts[type].balance, 0);
      check(`${key}.${type}.contribution`, p.accounts[type].contribution, 0);
      check(
        `${key}.${type}.indexationPercent`,
        p.accounts[type].indexationPercent,
        -100,
        Infinity,
      );
    }
  });
  check("beforeReturn", s.beforeReturn, -100, 100);
  check("retirementReturn", s.retirementReturn, -100, 100);
  check("inflation", s.inflation, -99, 100);
  if (
    s.order.length !== 3 ||
    new Set(s.order).size !== 3 ||
    s.order.some((x) => !ACCOUNTS.includes(x))
  )
    errors.order = "Use Cash, RRSP and TFSA exactly once.";
  return errors;
}

/** Birthday payment starts on the birthday, inclusive. UTC avoids DST errors. */
export function birthdayFraction(dob: string, age: number, year: number) {
  const [birthYear, month, day] = dob.split("-").map(Number);
  if (year < birthYear + age) return 0;
  if (year > birthYear + age) return 1;
  // A February 29 birthday uses February 28 in non-leap start years.
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  const birthday = Date.UTC(
    year,
    month - 1,
    month === 2 && day === 29 && !leap ? 28 : day,
  );
  return (
    (Date.UTC(year + 1, 0, 1) - birthday) /
    (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1))
  );
}
export function benefit(
  p: Person,
  type: "cpp" | "oas",
  year: number,
  inflation: number,
) {
  if (year > yearOf(p.planEnd)) return 0;
  const cpp = type === "cpp";
  const age = cpp ? p.cppAge : 65 + p.oasDeferral;
  const adjustment = cpp
    ? Math.min(
        1.42,
        Math.max(0.64, 1 + (age - 65) * 12 * (age < 65 ? 0.006 : 0.007)),
      )
    : 1 + p.oasDeferral * 12 * 0.006;
  const maximum = cpp
    ? GOVERNMENT.cppAnnualMaximum
    : GOVERNMENT.oasAnnualMaximum;
  return (
    ((maximum * (cpp ? p.cppPercent : p.oasPercent)) / 100) *
    adjustment *
    Math.pow(1 + inflation / 100, year - GOVERNMENT.referenceYear) *
    birthdayFraction(p.dob, age, year)
  );
}

export function project(s: Scenario, now = scenarioDate(s)): Projection {
  const errors = validate(s, now);
  if (Object.keys(errors).length)
    throw new Error("Correct the input errors before projecting.");
  const people = [s.client, ...(s.hasSpouse ? [s.spouse] : [])];
  const startYear = now.getFullYear();
  const retirementYears = people.map(retirementYear);
  const firstRetirementYear = Math.min(...retirementYears);
  const endYear = Math.max(...people.map((p) => yearOf(p.planEnd)));
  const balances = people.map(
    (p) =>
      Object.fromEntries(
        ACCOUNTS.map((t) => [t, p.accounts[t].balance]),
      ) as Record<AccountType, number>,
  );
  const sumBalances = () =>
    Object.fromEntries(
      ACCOUNTS.map((t) => [t, balances.reduce((sum, b) => sum + b[t], 0)]),
    ) as Record<AccountType, number>;
  const startingSavings = Object.values(sumBalances()).reduce(
    (a, b) => a + b,
    0,
  );
  let savingsAtRetirement = startingSavings;
  let firstTarget = 0;
  const rows: Row[] = [];
  for (let year = startYear; year <= endYear; year++) {
    const active = people.map((p) => year <= yearOf(p.planEnd));
    // Transfer before the year after a plan ends, retaining account categories.
    if (people.length === 2)
      for (let i = 0; i < 2; i++) {
        if (!active[i] && active[1 - i])
          for (const type of ACCOUNTS) {
            balances[1 - i][type] += balances[i][type];
            balances[i][type] = 0;
          }
      }
    const retired = year >= firstRetirementYear;
    if (year === Math.max(startYear, firstRetirementYear))
      savingsAtRetirement = Object.values(sumBalances()).reduce(
        (a, b) => a + b,
        0,
      );
    const openingBalances = sumBalances();
    const contributionsByAccount = Object.fromEntries(
      ACCOUNTS.map((t) => [t, 0]),
    ) as Record<AccountType, number>;
    const withdrawalsByAccount = { ...contributionsByAccount };
    const investmentReturns = { ...contributionsByAccount };
    const inflationFactor = Math.pow(1 + s.inflation / 100, year - startYear);
    let contributions = 0;
    people.forEach((p, i) => {
      if (active[i] && year < retirementYears[i])
        for (const type of ACCOUNTS) {
          const amount = indexedAmount(
            p.accounts[type].contribution,
            p.accounts[type].indexationPercent,
            year - startYear,
          );
          balances[i][type] += amount;
          contributions += amount;
          contributionsByAccount[type] += amount;
        }
    });
    const need = retired
      ? people.reduce(
          (sum, p, i) => sum + (active[i] ? p.income * inflationFactor : 0),
          0,
        )
      : 0;
    const employmentByPerson = people.map((p, i) =>
      active[i] && year < retirementYears[i] ? p.income * inflationFactor : 0,
    );
    const employment = employmentByPerson.reduce(
      (sum, value) => sum + value,
      0,
    );
    // Pension t=0 is the retirement year, including for already-retired people.
    const pensionByPerson = people.map((p, i) =>
      active[i] && year >= retirementYears[i]
        ? indexedAmount(
            p.pension,
            p.pensionIndexationPercent,
            year - retirementYears[i],
          )
        : 0,
    );
    const pension = pensionByPerson.reduce((sum, value) => sum + value, 0);
    const cppByPerson = people.map((p) => benefit(p, "cpp", year, s.inflation));
    const oasByPerson = people.map((p) => benefit(p, "oas", year, s.inflation));
    const cpp = cppByPerson.reduce((sum, value) => sum + value, 0);
    const oas = oasByPerson.reduce((sum, value) => sum + value, 0);
    let remaining = retired
      ? Math.max(0, need - employment - pension - cpp - oas)
      : 0;
    // Save the net household excess. Allocate using positive personal excesses,
    // after funding everyone's target, retaining each Cash owner's return regime.
    // Entered contributions retain their meaning; no surplus output column.
    const surplus = retired
      ? Math.max(0, employment + pension + cpp + oas - need)
      : 0;
    if (surplus > 0) {
      const excesses = people.map((p, i) =>
        active[i]
          ? Math.max(
              0,
              employmentByPerson[i] +
                pensionByPerson[i] +
                cppByPerson[i] +
                oasByPerson[i] -
                p.income * inflationFactor,
            )
          : 0,
      );
      const totalExcess = excesses.reduce((sum, value) => sum + value, 0);
      if (!Number.isFinite(totalExcess) || totalExcess <= 0)
        throw new Error(
          "Income surplus cannot be allocated at this numeric precision.",
        );
      excesses.forEach((excess, i) => {
        balances[i].Cash += surplus * (excess / totalExcess);
      });
    }
    let draw = 0;
    for (const type of s.order) {
      const total = balances.reduce((sum, b) => sum + b[type], 0);
      const withdrawal = Math.min(remaining, total);
      if (total > 0)
        balances.forEach((b) => {
          b[type] = Math.max(0, b[type] - (withdrawal * b[type]) / total);
        });
      remaining = Math.max(0, remaining - withdrawal);
      draw += withdrawal;
      withdrawalsByAccount[type] = withdrawal;
    }
    people.forEach((_, i) => {
      const rate =
        year < retirementYears[i] ? s.beforeReturn : s.retirementReturn;
      for (const type of ACCOUNTS) {
        const before = balances[i][type];
        balances[i][type] *= 1 + rate / 100;
        investmentReturns[type] += balances[i][type] - before;
      }
    });
    const totals = sumBalances();
    const row: Row = {
      year,
      ages: people.map((p, i) => (active[i] ? year - yearOf(p.dob) : null)),
      retired,
      need,
      employment,
      pension,
      cpp,
      oas,
      contributions,
      draw,
      shortage: remaining < 0.000001 ? 0 : remaining,
      balances: totals,
      openingBalances,
      contributionsByAccount,
      withdrawalsByAccount,
      investmentReturns,
      rawShortage: remaining,
      total: Object.values(totals).reduce((a, b) => a + b, 0),
    };
    if (year === Math.max(startYear, firstRetirementYear)) firstTarget = need;
    rows.push(row);
    // Reject unrepresentable results rather than rendering Infinity or NaN.
    if (
      ![
        need,
        employment,
        pension,
        cpp,
        oas,
        contributions,
        draw,
        remaining,
        row.total,
        ...Object.values(totals),
        ...Object.values(investmentReturns),
      ].every(Number.isFinite)
    )
      throw new Error(
        "Projection exceeds numeric capacity. Please reduce extreme inputs.",
      );
  }
  const retirementRows = rows.filter((r) => r.retired);
  return {
    rows,
    startYear,
    endYear,
    retirementYears,
    firstRetirementYear,
    startingSavings,
    savingsAtRetirement,
    firstTarget,
    finalBalance: rows.at(-1)!.total,
    fundedYears: retirementRows.filter((r) => r.shortage === 0).length,
    retirementYearsCount: retirementRows.length,
    firstShortfall: retirementRows.find((r) => r.shortage > 0),
    alreadyRetired: firstRetirementYear < startYear,
  };
}

export function scenarioFacts(s: Scenario, p: Projection) {
  const people = [s.client, ...(s.hasSpouse ? [s.spouse] : [])];
  return [
    [
      "Timeline",
      `${p.startYear}–${p.endYear} · ${s.hasSpouse ? "First retirement" : "Retirement"} ${p.firstRetirementYear}`,
    ],
    ["Starting savings", currency(p.startingSavings)],
    [
      "Current income",
      `${currency(people.reduce((n, x) => n + x.income, 0))}/year · 100% target`,
    ],
    [
      "Returns",
      `${s.beforeReturn}% before · ${s.retirementReturn}% during retirement`,
    ],
    ["Inflation", `${s.inflation}% annually`],
    [
      "Contributions",
      `${currency(people.reduce((n, x) => n + ACCOUNTS.reduce((a, t) => a + x.accounts[t].contribution, 0), 0))}/year initially`,
    ],
    ["Withdrawal order", s.order.join(" → ")],
    ...people.map((x, i) => [
      i === 0 ? "Client plan" : "Spouse plan",
      `Current age ${currentAge(x.dob, scenarioDate(s))} · retirement age ${x.retirementAge} · age at plan end ${currentAge(x.dob, new Date(`${x.planEnd}T12:00:00`))}`,
    ]),
    [
      "Pension",
      "Retirement-year payment, increased by each person’s pension indexation rate",
    ],
  ];
}

/** Shared labels and values keep dashboard and both PDFs consistent. */
export function summaryCards(s: Scenario, p: Projection): [string, string][] {
  const first = Math.max(p.startYear, p.firstRetirementYear);
  const retirement = p.alreadyRetired
    ? `Savings at projection start · ${first}`
    : `Savings at retirement · ${s.hasSpouse ? first : `age ${s.client.retirementAge}`}`;
  return [
    [`Current savings · ${p.startYear}`, currency(p.startingSavings)],
    [retirement, currency(p.savingsAtRetirement)],
    [
      `Balance at plan end · ${s.hasSpouse ? p.endYear : `age ${currentAge(s.client.dob, new Date(`${s.client.planEnd}T12:00:00`))}`}`,
      currency(p.finalBalance),
    ],
    ["Years covered", `${p.fundedYears} of ${p.retirementYearsCount}`],
    ["Annual income target", `${currency(p.firstTarget)}/yr`],
  ];
}
