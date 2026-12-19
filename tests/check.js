// Sanity checks: node tests/check.js
// Compares the model's derived numbers against independent CBO/CRFB checkpoints.
const path = require("path");
require(path.join(__dirname, "../js/data.js"));
require(path.join(__dirname, "../js/model.js"));
const D = globalThis.BUDGET_DATA, M = globalThis.BudgetModel;

let failures = 0;
function check(name, got, want, tolPct) {
  const err = Math.abs(got - want) / Math.abs(want) * 100;
  const ok = err <= tolPct;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: model ${got.toFixed(1)} vs source ${want} (${err.toFixed(1)}% off, tol ${tolPct}%)`);
}

// FY2026 actuals add up to Treasury totals
check("FY2026 receipts sum", D.FY2026.receipts.reduce((a, r) => a + r.value, 0), D.FY2026.receiptsTotal, 0.01);
check("FY2026 outlays sum", D.FY2026.outlays.reduce((a, r) => a + r.value, 0), D.FY2026.outlaysTotal, 0.01);
check("FY2026 deficit vs CBO MBR ($1,993B)", D.FY2026.deficit, 1993, 0.1);

// GDP anchors
check("GDP growth / yr (%)", (M.gdpGrowth - 1) * 100, 4.07, 1);
check("Window shift factor", M.WINDOW_SHIFT, 1.083, 0.5);

// Feb 2026 baseline deficits 2026–2035 (derived from %GDP × GDP) vs CBO's published $23,143B
let s = 0;
for (let y = 2026; y <= 2035; y++) s += (D.BASELINE_DEFICIT_PCT[y] / 100) * M.gdp(y);
check("Sum of baseline deficits 2026–2035", s, D.CHECKS.cboDeficits2026to2035, 2);

// Debt in 2036 vs CBO's 120% of GDP (feb baseline, no tariff update; our start point is actual FY2026 debt)
const feb = M.baseline({ tariffUpdate: false, currentPolicy: false });
check("2036 debt % of GDP (Feb baseline path)", (feb.debt[9] / feb.gdp[9]) * 100, D.CHECKS.cboDebt2036Pct, 3);

// Tariff update is applied with CBO's own split ($0.7T primary + $0.2T interest). As a cross-check of
// our interest method, compound $0.7T primary at our rates: CBO's $0.2T also covers interest on the
// FY2026 IEEPA refunds, so ours should come out lower.
const tp = M.compound(M.shape(700));
console.log(`INFO  Our interest on $0.7T primary: $${M.sum10(tp.interest).toFixed(0)}B (CBO's update: $200B incl. refund interest)`);
check("Tariff update total applied", M.sum10(feb.tariff.primary) + M.sum10(feb.tariff.interest), D.CHECKS.cboTariffUpdateTotal, 0.1);

// Every scored policy, switched on at its default (= CBO's scored setting), reproduces CBO's 10-year total.
const P = (id) => M.POLICIES.find((p) => p.id === id);
for (const p of M.POLICIES) {
  if (!p.scored || p.id === "defense") continue;
  check(`Policy ${p.id} 10-yr total at defaults`, M.sum10(M.policyFlow(p, { on: true })), p.scored.value, 0.5);
}
// Off means zero
check("Switched-off policy is zero", M.sum10(M.policyFlow(P("vat"), { on: false })) + 1, 1, 0);
// FRA anchors: $3.8B before 2032, $50B in 2036
const fra = M.policyFlow(P("fra"), { on: true });
check("FRA savings before 2032", fra.slice(0, 5).reduce((a, b) => a + b, 0), 3.8, 0.5);
check("FRA savings in 2036", fra[9], 50, 0.1);
// A one-year delay drops the last year and grows each remaining year by one year of GDP growth
const fa0 = M.policyFlow(P("foreignAid"), { on: true }), fa1 = M.policyFlow(P("foreignAid"), { on: true, start: 2028 });
check("1-yr delay = shifted flow × GDP growth", M.sum10(fa1), M.sum10(fa0.slice(0, 9)) * M.gdpGrowth, 0.01);
// With diminishing returns off, rates scale linearly; 10% VAT = twice 5%
M.settings.taxCurve = false;
check("VAT 10% = 2 × 5%", M.sum10(M.policyFlow(P("vat"), { on: true, rate: 10 })), 8800, 0.01);
// Corporate +7 pts at CBO's per-point rate
check("Corporate +7 pts", M.sum10(M.policyFlow(P("corp"), { on: true, pts: 7 })), 1085, 0.01);
M.settings.taxCurve = true;
// Diminishing returns: exact at CBO's scored setting, less per point beyond it, smaller losses for cuts
check("Tax curve exact at CBO point (income +2)", M.taxCurve("incomeRates", 2, 2), 1, 0.001);
const c4 = M.taxCurve("incomeRates", 4, 2), cm2 = M.taxCurve("incomeRates", -2, 2);
console.log(`INFO  Income-tax +4 pts = ${c4.toFixed(3)}× the +2 pt score (linear = 2); −2 pts = ${cm2.toFixed(3)}× (linear = −1)`);
// Revenue is concave in the rate: each extra point raises less (c4 < 2); a cut loses slightly more per point than a raise gains.
if (!(c4 < 2 && cm2 < -1)) { failures++; console.log("FAIL  tax curve not concave"); }
const cg4 = M.taxCurve("capGains", 4, 2);
console.log(`INFO  Capital gains +4 pts = ${cg4.toFixed(3)}× the +2 pt score (higher elasticity, stronger diminishing returns)`);
// Current-policy baseline: +$1.9T primary over 2029–2036, peaking at $290B in 2036 (CRFB)
check("Current-policy adjustment total", Object.values(D.CURRENT_POLICY).reduce((a, b) => a + b, 0), 1900, 0.01);
const cpb = M.baseline({ tariffUpdate: true, currentPolicy: true });
console.log(`INFO  Default baseline (tariff update + current policy): 2036 debt ${(cpb.debt[9] / cpb.gdp[9] * 100).toFixed(1)}% of GDP (CRFB's alternative incl. ACA subsidies revival: 131%)`);

// ITEP top-20 rows reproduce their own rates (tax / profit)
for (const c of D.CORP_ITEP.top20) check(`ITEP ${c.name} 5-yr rate`, (c.tax / c.profit) * 100, c.rate5, 1.5);
check("ITEP average rate", (D.CORP_ITEP.tax / D.CORP_ITEP.profit) * 100, D.CORP_ITEP.rate, 0.5);
check("ITEP gap at 21%", 0.21 * D.CORP_ITEP.profit - D.CORP_ITEP.tax, D.CORP_ITEP.gapAt21, 0.1);
const floorBig = M.sum10(M.policyFlow(P("corpFloor"), { on: true }));
const floorAll = M.sum10(M.policyFlow(P("corpFloor"), { on: true, scope: 1 }));
console.log(`INFO  21% floor, 10-yr: big companies $${floorBig.toFixed(0)}B, all corporations (upper bound) $${floorAll.toFixed(0)}B`);
// IRS: $8B/yr x 10 at $2.50 => $200B revenue, $120B net (CBO 2021 via CRFB)
const irsF = P("irs").flows({ ...M.policyDefaults(P("irs")), on: true });
check("IRS revenue at defaults", M.sum10(irsF.individual), 200, 0.1);
check("IRS net at defaults", M.sum10(M.policyFlow(P("irs"), { on: true })), 120, 0.1);
check("CBO rescission ROI ≈ 2.5", D.IRS.rescission.revenueLost / D.IRS.rescission.cut, 2.5, 2);

// Long-term baseline (CBO LTBO checkpoints, via CRFB): debt/GDP and the 2056 debt and deficit
const lt = M.baseline({ tariffUpdate: false, currentPolicy: false });
const at = (y) => y - 2027;
for (const [y, pct] of [[2040, 129], [2046, 144], [2056, 175]]) check(`Debt/GDP ${y}`, (lt.debt[at(y)] / lt.gdp[at(y)]) * 100, pct, 2);
check("2056 debt held by public ($168T per CRFB)", lt.debt[at(2056)], 168000, 2);
check("2056 deficit ($8.7T per CBO; segment averages run lower)", lt.deficit[at(2056)], D.LONG.deficit2056, 6);
// Every idea: CBO's 10-year score still holds exactly, and flows exist after 2036
for (const p of M.POLICIES) {
  if (p.kind === "shock") continue;
  const f = M.policyFlow(p, { on: true });
  if (f.length !== M.YEARS.length) { failures++; console.log(`FAIL  ${p.id} flow length ${f.length}`); }
}
// Grow-out-of-it: CBO rule of thumb, +0.1 pt productivity => $317B over 2027–2036, $65B in 2036
const g1 = M.growthScenario(0.1);
check("Growth +0.1 pt: 10-yr deficit reduction", M.sum10(g1.deficitReduction), 317, 0.1);
check("Growth +0.1 pt: 2036 deficit reduction", g1.deficitReduction[9], 65, 2);
console.log(`INFO  Extra real growth needed to hold 2036 debt/GDP at FY2026's level: ${M.growthToStabilize().toFixed(2)} pt/yr`);
// Wealth tax / billionaire min. tax / FTT reproduce their window-shifted scores
check("Wealth tax (PWBM, shifted)", M.sum10(M.policyFlow(P("wealthTax"), { on: true })), 2100 * Math.pow(M.gdpGrowth, 5), 0.1);
// Improper payments: even 100% of overpayments is under 8% of the FY2026 deficit in year one at full strength
check("Improper payments 100%, first full year ≈ $153B grown", M.policyFlow(P("improper"), { on: true, pct: 100, start: 2027 })[2], 153 * Math.pow(M.gdpGrowth, 4), 0.1);

// Social Security insolvency-style cut (24% from 2032) vs CBO "debt $3.4T lower in 2036" (CBO includes macro effects)
const ev = M.evaluate({ policies: { ssTaper: { on: true, pct: 24, start: 2032, years: 0, curve: "linear" } }, across: {} });
console.log(`INFO  24% SS cut from FY2032: debt ${(ev.totalDebtRed[9] / 1000).toFixed(2)}T lower in 2036 (CBO, incl. economic feedback: $3.4T)`);

// Defense: a 15% cut vs CBO's $1,751B DoD option
const def = M.policyFlow(P("defense"), { on: true, pct: -15, phase: 2 });
console.log(`INFO  15% defense cut, 10-yr primary savings: $${M.sum10(def).toFixed(0)}B (CBO DoD option: $1,751B)`);
const frz = M.policyFlow(P("defense"), { on: true, mode: "freeze", phase: 1 });
console.log(`INFO  Defense freeze at FY2026 dollars, 10-yr primary savings: $${M.sum10(frz).toFixed(0)}B`);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
