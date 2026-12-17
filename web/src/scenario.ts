import { ACCOUNTS, defaultScenario, project, validate, type Scenario } from "./model";

// Use the Python planner's input format for portable backups.
const fields: Record<string, string> = {
  asOf: "as_of", beforeReturn: "before_return_percent",
  retirementReturn: "retirement_return_percent", inflation: "inflation_percent",
  order: "withdrawal_order", retirementAge: "retirement_age", planEnd: "plan_end",
  pensionIndexationPercent: "pension_indexation_percent", cppPercent: "cpp_percent",
  cppAge: "cpp_age", oasPercent: "oas_percent", oasDeferral: "oas_deferral",
  indexationPercent: "indexation_percent",
};

function translate(value: unknown, names: Record<string, string>): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [Object.hasOwn(names, key) ? names[key] : key, translate(item, names)]));
}

export function backup({hasSpouse, spouse, ...rest}: Scenario) {
  return JSON.stringify(translate({...rest, spouse: hasSpouse ? spouse : null}, fields), null, 2);
}

export function restore(text: string): Scenario {
  const keys = Object.fromEntries(Object.entries(fields).map(([a,b]) => [b,a]));
  const raw = JSON.parse(text);
  if (!raw?.as_of || !Object.hasOwn(raw, "spouse")) throw new Error("Invalid backup");
  const data = translate(raw, keys) as Scenario;
  if (!data.asOf || !Array.isArray(data.order)) throw new Error("Invalid backup");
  data.hasSpouse = data.spouse !== null;
  if (!data.hasSpouse) data.spouse = defaultScenario().spouse;
  for (const person of [data.client, data.spouse]) {
    if (typeof person.dob !== "string" || typeof person.planEnd !== "string" ||
        Object.keys(person.accounts).length !== ACCOUNTS.length) throw new Error("Invalid person");
    if (person.pensionIndexationPercent === undefined) person.pensionIndexationPercent = 0;
  }
  if (typeof data.asOf !== "string" || Object.keys(validate(data)).length) throw new Error("Invalid scenario");
  project(data);
  return data;
}

export const storageKey = "fresh.scenario.v1";
export function loadScenario() {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) return {scenario: defaultScenario(), stored, note: "Fictional example · Valid edits save in this browser."};
    const {inputs, time} = JSON.parse(stored);
    return {scenario: restore(inputs), stored, note: savedNote(time)};
  } catch {
    return {scenario: defaultScenario(), stored: undefined, note: "Cannot load saved data. Autosave paused. Back up edits or reset."};
  }
}
export const savedNote = (time: number) => "Saved in this browser · " + new Date(time).toLocaleString();
