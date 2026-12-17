import { backup, loadScenario, restore, savedNote, storageKey } from "./scenario";
import { useEffect, useRef, useId, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  Check,
  ChevronDown,
  Download,
  Leaf,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Users,
  CircleAlert,
} from "lucide-react";
import {
  ACCOUNTS,
  DISCLAIMER,
  GOVERNMENT,
  currency,
  currentAge,
  defaultScenario,
  project,
  scenarioDate,
  scenarioFacts,
  summaryCards,
  validate,
  yearOf,
  type AccountType,
  type Person,
  type Scenario,
} from "./model";
import { Chart, Table } from "./Charts";
import { exportPDF } from "./pdf";

function Field({
  label,
  value,
  onChange,
  type = "number",
  prefix,
  suffix,
  error,
  ariaLabel,
  min,
  max,
  step = "any",
}: {
  label: string;
  value: number | string;
  onChange: (v: string) => void;
  type?: string;
  prefix?: string;
  suffix?: string;
  error?: string;
  ariaLabel?: string;
  min?: number;
  max?: number;
  step?: string;
}) {
  const id = useId();
  return (
    <div className={`field ${error ? "field-invalid" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className={`input-wrap ${type === "date" ? "date-wrap" : ""}`}>
        {prefix && <span>{prefix}</span>}
        <input
          id={id}
          type={type}
          value={
            typeof value === "number" && !Number.isFinite(value) ? "" : value
          }
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel ?? label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          min={min}
          max={max}
          step={step}
          inputMode={type === "number" ? "decimal" : undefined}
        />
        {suffix && <span>{suffix}</span>}
      </div>
      {error && (
        <span id={`${id}-error`} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

function InputCard({
  number,
  title,
  subtitle,
  children,
  initiallyOpen = true,
}: {
  number: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const id = useId();
  return (
    <section className={`input-card ${open ? "is-open" : ""}`}>
      <button
        className="card-toggle"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={id}
      >
        <span className="step-number">{number}</span>
        <span>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
        <ChevronDown size={16} className={open ? "rotated" : ""} />
      </button>
      <div id={id} className="input-card-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

const ORDERS: AccountType[][] = [
  ["Cash", "RRSP", "TFSA"],
  ["Cash", "TFSA", "RRSP"],
  ["RRSP", "Cash", "TFSA"],
  ["RRSP", "TFSA", "Cash"],
  ["TFSA", "Cash", "RRSP"],
  ["TFSA", "RRSP", "Cash"],
];

export default function App() {
  const [initial] = useState(loadScenario);
  const [scenario, setScenario] = useState(initial.scenario);
  const [note, setNote] = useState(initial.note);
  const stored = useRef(initial.stored);
  const baseline = useRef(initial.scenario);
  const picker = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const [personKey, setPersonKey] = useState<"client" | "spouse">("client");
  const [tableOpen, setTableOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const now = scenarioDate(scenario);
  const errors = useMemo(() => validate(scenario), [scenario]);
  const calculation = useMemo(() => {
    if (Object.keys(errors).length) return { projection: null, error: "" };
    try {
      return { projection: project(scenario), error: "" };
    } catch (error) {
      return {
        projection: null,
        error: error instanceof Error ? error.message : "Unable to calculate.",
      };
    }
  }, [scenario, errors]);
  const projection = calculation.projection;
  const person = scenario[personKey];
  const who = personKey === "client" ? "Client" : "Spouse";
  const age = currentAge(person.dob, now);
  const setPerson = <K extends keyof Person>(key: K, value: Person[K]) =>
    setScenario((s) => ({
      ...s,
      [personKey]: { ...s[personKey], [key]: value },
    }));
  const numeric = (v: string) => (v.trim() === "" ? NaN : Number(v));
  const personField = (
    key: keyof Person,
    label: string,
    options: {
      type?: string;
      prefix?: string;
      suffix?: string;
      min?: number;
      max?: number;
      step?: string;
    } = {},
  ) => (
    <Field
      label={label}
      ariaLabel={`${who} ${label}`}
      value={person[key] as number | string}
      {...options}
      error={errors[`${personKey}.${key}`]}
      onChange={(v) => setPerson(key, options.type === "date" ? v : numeric(v))}
    />
  );
  const ageField = (
    label: string,
    value: number | null,
    key: "dob" | "planEnd",
    dateLabel: string,
  ) => (
    <div className="field">
      <label>
        {label}
        <span className="input-wrap">
          <input readOnly aria-label={`${who} ${label}`} value={value ?? "—"} />
        </span>
      </label>
      <details className="date-edit" key={`${personKey}-${key}`}>
        <summary>Edit {dateLabel.toLowerCase()}</summary>
        {personField(key, dateLabel, { type: "date" })}
      </details>
    </div>
  );
  const toggleSpouse = () => {
    setScenario((s) => ({ ...s, hasSpouse: !s.hasSpouse }));
    if (scenario.hasSpouse) setPersonKey("client");
  };
  useEffect(() => {
    if (scenario === baseline.current || stored.current === undefined) return;
    if (!projection) {
      setNote("Invalid edits not saved. Correct the highlighted fields.");
      return;
    }
    try {
      if (stored.current !== localStorage.getItem(storageKey)) {
        setNote("Changed in another tab. Back up edits and reload.");
        return;
      }
      const time = Date.now();
      const record = JSON.stringify({time, inputs: backup(scenario)});
      localStorage.setItem(storageKey, record);
      stored.current = record;
      setNote(savedNote(time));
    } catch {
      setNote("Unable to save in this browser. Back up JSON to keep edits.");
    }
  }, [scenario, projection]);

  const saveBackup = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([backup(scenario)], {type: "application/json"}));
    link.download = "fresh-scenario.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
  const importBackup = async (file: File) => {
    try {
      if (file.size > 50000) throw new Error();
      const next = restore(await file.text());
      if (!confirm("Replace the current scenario with this backup?")) return;
      setPersonKey("client");
      setScenario(next);
      setExportError("");
    } catch {
      setExportError("Invalid Fresh backup. Your scenario is unchanged.");
    }
  };
  const reset = () => {
    if (!confirm("Clear the saved scenario in this browser and restore the fictional example?")) return;
    try {
      if (stored.current !== undefined && stored.current !== localStorage.getItem(storageKey)) {
        setNote("Changed in another tab. Reload before resetting.");
        return;
      }
      localStorage.removeItem(storageKey);
      stored.current = null;
    } catch {
      setExportError("Unable to clear browser storage.");
      return;
    }
    baseline.current = defaultScenario();
    setScenario(baseline.current);
    setNote("Fictional example · Valid edits save in this browser.");
    setPersonKey("client");
    setExportError("");
  };
  const download = async (kind: "client" | "advisor") => {
    setExporting(true);
    setExportError("");
    try {
      await exportPDF(structuredClone(scenario), kind, false);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Unable to export. Please try again.",
      );
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="wordmark" href="#" aria-label="Fresh home">
            <span className="brand-icon">
              <Leaf size={22} strokeWidth={1.7} />
            </span>
            fresh<span className="wordmark-dot">.</span>
          </a>
          <div className="header-divider" />
          <span className="header-name">Retirement planner</span>
          <span className="privacy-badge">
            <LockKeyhole size={13} /> Private by design
          </span>
        </div>
      </header>
      <main className="page-shell">
        <section className="hero">
          <div>
            <h1>Your future, <em>in perspective.</em></h1>
          </div>
          <div className="hero-actions">
            <span className="live-note">
              <span /> Updates as you go
            </span>
            <div className="action-row">
              <a className="edit-jump" href="#inputs">Edit inputs</a>
              <button
                className="button button-subtle"
                onClick={reset}
                disabled={exporting}
              >
                <RotateCcw size={15} />
                Reset example
              </button>
              <details className="file-menu" ref={menu}
                onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
                <summary className="button button-primary">Export &amp; restore ▾</summary>
                <div onClick={() => { if (menu.current) menu.current.open = false; }}>
                  <button
                    className="button button-primary"
                    onClick={() => download("advisor")}
                    disabled={!projection || exporting}
                  >
                    <Download size={16} />
                    {exporting ? "Preparing PDF…" : "Export advisor PDF"}
                  </button>
                  <button
                    className="button button-primary"
                    onClick={() => download("client")}
                    disabled={!projection || exporting}
                  >
                    <Download size={16} />
                    Export client PDF
                  </button>
                  <button disabled={!projection || exporting} onClick={saveBackup}>Back up JSON</button>
                  <button disabled={exporting} onClick={() => picker.current?.click()}>Restore JSON</button>
                </div>
              </details>
              <input hidden type="file" ref={picker} accept=".json" aria-label="Scenario backup"
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importBackup(file);
                }} />
            </div>
            <span className="actions-note" role="status">{note}</span>
          </div>
        </section>
        {exportError && (
          <div role="alert" className="error-banner">
            {exportError}
          </div>
        )}
        <div className="planner-layout">
          <aside id="inputs"
            className="inputs-column"
            aria-label="Scenario inputs"
            inert={exporting}
          >
            <div className="column-heading">
              <SlidersHorizontal size={16} />
              <h2>Your scenario</h2>
              <span>Make it yours</span>
            </div>
            <InputCard
              number="01"
              title="Your household"
              subtitle="The people and the plan"
            >
              <div className="spouse-toggle">
                <span>
                  <Users size={15} />
                  Include spouse
                </span>
                <button
                  role="switch"
                  aria-label="Include spouse"
                  aria-checked={scenario.hasSpouse}
                  className={`switch ${scenario.hasSpouse ? "checked" : ""}`}
                  onClick={toggleSpouse}
                >
                  <span />
                </button>
              </div>
              {scenario.hasSpouse && (
                <div
                  className="person-tabs"
                  role="tablist"
                  aria-label="Person to edit"
                >
                  <button
                    role="tab"
                    aria-selected={personKey === "client"}
                    onClick={() => setPersonKey("client")}
                  >
                    You
                  </button>
                  <button
                    role="tab"
                    aria-selected={personKey === "spouse"}
                    onClick={() => setPersonKey("spouse")}
                  >
                    Spouse
                  </button>
                </div>
              )}
              {ageField("Current age", age, "dob", "Birth date")}
              <div className="two-fields">
                {personField("retirementAge", "Retirement age", {
                  min: 0,
                  max: 120,
                  step: "1",
                })}
                {personField("income", "Current income", {
                  prefix: "$",
                  min: 0,
                })}
              </div>
              <p className="field-note">
                Current income is annual, before tax.
              </p>
              {ageField(
                "Age at plan end",
                currentAge(person.dob, new Date(`${person.planEnd}T12:00:00`)),
                "planEnd",
                "End date",
              )}
              <p className="field-note">
                Income ends after this year. Savings remain available to a
                surviving spouse.
              </p>
              <div className="quiet-callout">
                <span className="tiny-icon">
                  <TrendingUp size={14} />
                </span>
                <p>
                  Your target is <strong>100% of current income</strong>,
                  adjusted for inflation.
                </p>
              </div>
            </InputCard>
            <InputCard
              number="02"
              title="Savings & contributions"
              subtitle={`${who === "Client" ? "Your" : "Spouse’s"} accounts, today and tomorrow`}
            >
              {ACCOUNTS.map((type) => (
                <div className="account-group" key={type}>
                  <div className="account-title">
                    <i className={`account-dot ${type.toLowerCase()}`} />
                    <h3>{type}</h3>
                    <span>
                      {type === "Cash"
                        ? "Cash savings"
                        : type === "RRSP"
                          ? "Retirement savings"
                          : "Tax-free savings"}
                    </span>
                  </div>
                  <div className="two-fields">
                    {(["balance", "contribution"] as const).map((key) => (
                      <div key={key}>
                        <Field
                          label={
                            key === "balance"
                              ? "Current balance"
                              : "Annual contribution"
                          }
                          ariaLabel={`${who} ${type} ${key === "balance" ? "current balance" : "annual contribution"}`}
                          prefix="$"
                          min={0}
                          value={person.accounts[type][key]}
                          error={errors[`${personKey}.${type}.${key}`]}
                          onChange={(v) =>
                            setPerson("accounts", {
                              ...person.accounts,
                              [type]: {
                                ...person.accounts[type],
                                [key]: numeric(v),
                              },
                            })
                          }
                        />
                        {key === "contribution" && (
                          <details
                            className="date-edit indexation-edit"
                            key={`${personKey}-${type}`}
                          >
                            <summary>
                              Edit indexation
                              {Number.isFinite(
                                person.accounts[type].indexationPercent,
                              )
                                ? ` · ${person.accounts[type].indexationPercent}%/year`
                                : ""}
                            </summary>
                            <Field
                              label="Annual contribution increase"
                              ariaLabel={`${who} ${type} annual contribution increase`}
                              suffix="%"
                              min={-100}
                              value={person.accounts[type].indexationPercent}
                              error={
                                errors[`${personKey}.${type}.indexationPercent`]
                              }
                              onChange={(v) =>
                                setPerson("accounts", {
                                  ...person.accounts,
                                  [type]: {
                                    ...person.accounts[type],
                                    indexationPercent: numeric(v),
                                  },
                                })
                              }
                            />
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <p className="field-note">
                Contributions stop in each person’s retirement year. Once either
                person retires, income above the household retirement target is
                automatically added to Cash.
              </p>
            </InputCard>
            <InputCard
              number="03"
              title="Pension & benefits"
              subtitle="Income alongside your savings"
              initiallyOpen={false}
            >
              {personField("pension", "Annual pension payable at retirement", {
                prefix: "$",
                min: 0,
              })}
              <details
                className="date-edit indexation-edit"
                key={`${personKey}-pension`}
              >
                <summary>
                  Edit indexation
                  {Number.isFinite(person.pensionIndexationPercent)
                    ? ` · ${person.pensionIndexationPercent}%/year`
                    : ""}
                </summary>
                {personField(
                  "pensionIndexationPercent",
                  "Annual pension increase",
                  { suffix: "%", min: -100 },
                )}
              </details>
              <p className="field-note pension-note">
                The entered pension is the retirement-year amount. Annual
                increases start the following year. No survivor pension is
                modeled.
              </p>
              <div className="benefit-heading">CPP</div>
              <div className="two-fields">
                {personField("cppPercent", "% of maximum CPP", {
                  suffix: "%",
                  min: 0,
                  max: 100,
                })}
                {personField("cppAge", "CPP start age", {
                  min: 60,
                  max: 70,
                  step: "1",
                })}
              </div>
              <div className="benefit-heading">OAS</div>
              <div className="two-fields">
                {personField("oasPercent", "% of maximum OAS", {
                  suffix: "%",
                  min: 0,
                  max: 100,
                })}
                {personField("oasDeferral", "OAS deferral years", {
                  min: 0,
                  max: 5,
                  step: "1",
                })}
              </div>
              <p className="field-note">
                OAS starts at age{" "}
                {65 +
                  (Number.isFinite(person.oasDeferral)
                    ? person.oasDeferral
                    : 0)}
                . Start-year payments are prorated by birthday.
              </p>
              <div className="reference-note">
                {GOVERNMENT.referenceYear} reference maximums
                <br />
                CPP {currency(GOVERNMENT.cppAnnualMaximum)} · OAS{" "}
                {currency(GOVERNMENT.oasAnnualMaximum)} / year
                <br />
                Projected forward with your inflation assumption.
              </div>
            </InputCard>
            <InputCard
              number="04"
              title="Shared assumptions"
              subtitle="A consistent lens for your plan"
            >
              <div className="two-fields">
                {(["beforeReturn", "retirementReturn"] as const).map((key) => (
                  <Field
                    key={key}
                    label={
                      key === "beforeReturn"
                        ? "Return before retirement"
                        : "Return during retirement"
                    }
                    suffix="%"
                    value={scenario[key]}
                    min={-100}
                    max={100}
                    error={errors[key]}
                    onChange={(v) =>
                      setScenario((s) => ({ ...s, [key]: numeric(v) }))
                    }
                  />
                ))}
              </div>
              <p className="field-note">
                Each person’s accounts switch rates at their own retirement.
              </p>
              <Field
                label="Annual inflation"
                suffix="%"
                value={scenario.inflation}
                min={-99}
                max={100}
                error={errors.inflation}
                onChange={(v) =>
                  setScenario((s) => ({ ...s, inflation: numeric(v) }))
                }
              />
              <label className="select-field">
                Withdrawal order
                <select
                  aria-label="Withdrawal order"
                  value={scenario.order.join(",")}
                  onChange={(e) =>
                    setScenario((s) => ({
                      ...s,
                      order: e.target.value.split(",") as AccountType[],
                    }))
                  }
                >
                  {ORDERS.map((o) => (
                    <option key={o.join(",")} value={o.join(",")}>
                      {o.join(" → ")}
                    </option>
                  ))}
                </select>
              </label>
              <p className="field-note">
                Within each account type, withdrawals are proportional to both
                people’s balances.
              </p>
            </InputCard>
            <div className="privacy-note">
              <ShieldCheck size={18} />
              <p>
                <strong>Your numbers stay yours.</strong> Everything runs in
                your browser. Anyone using this browser profile can reopen saved inputs. Reset to clear them.
              </p>
            </div>
          </aside>

          <section className="results-column" aria-label="Projection results">
            <div className="column-heading">
              <span className="result-indicator" />
              <h2>Your retirement picture</h2>
              <span>Pre-tax illustration</span>
            </div>
            {!projection ? (
              <div className="validation-state" role="alert">
                <CircleAlert size={28} />
                <h2>A few details need a second look.</h2>
                <p>
                  {calculation.error ||
                    "Correct the highlighted fields to update your projection."}
                </p>
                <ul>
                  {Object.entries(errors).map(([key, error]) => (
                    <li key={key}>
                      <strong>{key.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll(".", " · ")}:</strong> {error}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                <div
                  className={`verdict ${projection.firstShortfall ? "verdict-shortfall" : ""}`}
                  data-testid="verdict"
                  aria-live="polite"
                >
                  <div className="verdict-icon">
                    {projection.firstShortfall ? (
                      <CircleAlert size={22} />
                    ) : (
                      <Check size={23} strokeWidth={2} />
                    )}
                  </div>
                  <div>
                    <p className="eyebrow">
                      {projection.firstShortfall
                        ? "Shortfall in this scenario"
                        : "On track in this scenario"}
                    </p>
                    <h2>
                      {projection.firstShortfall
                        ? `First shortfall in ${projection.firstShortfall.year}`
                        : `All ${projection.retirementYearsCount} retirement years covered`}
                    </h2>
                    <p>
                      {projection.firstShortfall ? (
                        <>
                          Projected gap of {currency(projection.firstShortfall.shortage)} in that year.
                        </>
                      ) : (
                        <>
                          Projected balance at plan end: {currency(projection.finalBalance)} before tax.
                        </>
                      )}
                    </p>
                  </div>
                  <span className="verdict-tag">Your scenario</span>
                </div>
                <div className="metrics-grid">
                  {summaryCards(scenario, projection).map(([label, value]) => (
                    <Metric key={label} label={label} value={value} detail="" />
                  ))}
                </div>
                <p className="summary-note">
                  Current savings includes starting Cash, RRSP and TFSA
                  balances. The annual income target is the initial
                  retirement-year amount; subsequent targets follow general
                  inflation.
                </p>
                <section className="results-card glance-card">
                  <div className="section-heading">
                    <div>
                      <span className="section-kicker">The essentials</span>
                      <h2>Scenario at a glance</h2>
                    </div>
                    <span className="subtle-chip">
                      {scenario.hasSpouse
                        ? "Two-person household"
                        : "Your individual plan"}
                    </span>
                  </div>
                  <dl className="facts-grid">
                    {scenarioFacts(scenario, projection).map(
                      ([label, value]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ),
                    )}
                  </dl>
                </section>
                <section className="results-card charts-card">
                  <div className="section-heading">
                    <div>
                      <span className="section-kicker">
                        See the bigger picture
                      </span>
                      <h2>How your plan unfolds</h2>
                    </div>
                    <span className="subtle-chip">Annual projection</span>
                  </div>
                  <Chart projection={projection} kind="balance" />
                  <div className="chart-divider" />
                  <Chart
                    projection={projection}
                    kind="income"
                    planEnds={[
                      {
                        year: yearOf(scenario.client.planEnd),
                        person: "Client",
                      },
                      ...(scenario.hasSpouse
                        ? [
                            {
                              year: yearOf(scenario.spouse.planEnd),
                              person: "Spouse",
                            },
                          ]
                        : []),
                    ]}
                  />
                </section>
                <div className="method-note">
                  <span className="method-icon">
                    <Leaf size={20} />
                  </span>
                  <div>
                    <h3>A picture of possibilities, not a promise.</h3>
                    <p>
                      These are nominal, pre-tax estimates using constant
                      returns. A zero savings balance isn’t a shortfall if
                      income still covers your target.
                    </p>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
        {projection && (
          <section className="results-card annual-section">
            <button
              className="annual-toggle"
              aria-expanded={tableOpen}
              aria-controls="annual-table"
              onClick={() => setTableOpen(!tableOpen)}
            >
              <div>
                <span className="section-kicker">
                  Every year, accounted for
                </span>
                <h2>Your year-by-year projection</h2>
                <p>
                  Explore the numbers behind the picture. All balances are after
                  annual growth.
                </p>
              </div>
              <span className="table-toggle-label">
                {tableOpen ? "Hide details" : "View all years"}
                <ArrowDown size={17} className={tableOpen ? "rotated" : ""} />
              </span>
            </button>
            <div id="annual-table" hidden={!tableOpen}>
              <Table projection={projection} hasSpouse={scenario.hasSpouse} />
              <p className="table-note">
                <span className="row-marker" /> Retirement year{" "}
                <span className="shortage-key" /> Unfunded shortage ·
                Income-target years begin at the first retirement. Ages are
                blank after a person’s plan ends. Amounts are nominal CAD.
              </p>
            </div>
          </section>
        )}
        <section className="disclaimer-section">
          <div className="disclaimer-heading">
            <ShieldCheck size={17} />
            <h2>A few things to keep in mind</h2>
          </div>
          <p>{DISCLAIMER}</p>
          <p>
            The current year counts as a full year. Each person retires at the
            start of their selected retirement year. Working income counts
            during partial retirement. Once either person retires, income above
            the household target is added to Cash before annual growth. Before
            either person retires, only entered contributions add to savings.
            The survivor’s target uses their own original current income,
            adjusted for inflation.
          </p>
        </section>
        <footer className="site-footer">
          <a href="#" className="footer-brand">
            fresh.
          </a>
          <span>A clearer view. A more considered future.</span>
          <span>Made for exploring, not predicting.</span>
        </footer>
      </main>
    </>
  );
}

function Metric({
  label,
  value,
  valueSuffix,
  detail,
  icon,
}: {
  label: string;
  value: string;
  valueSuffix?: string;
  detail: string;
  icon?: ReactNode;
}) {
  return (
    <div className="metric">
      <div className="metric-top">
        <span>{label}</span>
        {icon}
      </div>
      <p className="metric-value">
        {value}
        {valueSuffix && <small>{valueSuffix}</small>}
      </p>
      <span className="metric-detail">{detail}</span>
    </div>
  );
}
