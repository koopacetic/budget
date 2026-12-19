/*
 * Budget model. Pure functions only, with no DOM access, so it can be checked in Node (tests/check.js).
 *
 * Conventions: a "flow" is an array over YEARS (FY2027..FY2056) of primary-deficit
 * REDUCTION in $B (positive = saves money / lowers debt). Interest is never part of a
 * flow; it is computed here by compounding each flow at the projected rate on debt.
 */
(function (root) {
  const D = root.BUDGET_DATA;
  const YEARS = [];
  for (let y = D.FIRST_YEAR; y <= D.LAST_YEAR; y++) YEARS.push(y);
  const WIN_END = 2036; // end of CBO's 10-year scoring window
  const WIN = YEARS.filter((y) => y <= WIN_END).length; // number of years in 2027–2036

  // ---- GDP ----
  // 2026–2036: constant growth between CBO's 2026 and 2036 levels (≈4.07%/yr).
  // 2036–2056: constant growth to CBO's 2056 level ($8.7T deficit = 9.1% of GDP -> ≈$95.6T), ≈3.65%/yr.
  const gdpGrowth = Math.pow(D.GDP_2036 / D.GDP_2026, 1 / 10);
  const gdpGrowthLong = Math.pow(D.LONG.gdp2056 / D.GDP_2036, 1 / 20);
  const gdp = (y) => (y <= WIN_END ? D.GDP_2026 * Math.pow(gdpGrowth, y - 2026) : D.GDP_2036 * Math.pow(gdpGrowthLong, y - WIN_END));

  // ---- Long-term baseline calibration (CBO Long-Term Budget Outlook checkpoints) ----
  // Debt/GDP follows d[t] = d[t-1]/G + x[t] (x = deficit/GDP). For each stretch between CBO's checkpoints
  // (2036 → 2040 → 2046 → 2056) solve for the constant deficit ratio x that lands exactly on the next one.
  const LONG_SEGMENTS = [];
  {
    const pts = D.LONG.debtPct; // {2036:120, 2040:129, 2046:144, 2056:175}
    const yrs = Object.keys(pts).map(Number).sort((a, b) => a - b);
    for (let j = 1; j < yrs.length; j++) {
      const a = yrs[j - 1], b = yrs[j], n = b - a, G = gdpGrowthLong;
      let S = 0;
      for (let k = 0; k < n; k++) S += Math.pow(G, -k);
      const x = (pts[b] / 100 - pts[a] / 100 / Math.pow(G, n)) / S;
      LONG_SEGMENTS.push({ from: a + 1, to: b, x });
    }
  }
  const longDeficitPct = (y) => LONG_SEGMENTS.find((sg) => y >= sg.from && y <= sg.to).x;

  // ---- Interest rate on debt ----
  // 2026→2036: CBO net interest / debt (3.30% → 3.97%). 2036→2056: to CBO's 2056 net interest (6.9% of GDP)
  // divided by 2055 debt from the calibrated path: r = 0.069 / (1.75 − x2056).
  const RATE_2056 = D.LONG.interest2056Pct / 100 / (D.LONG.debtPct[2056] / 100 - LONG_SEGMENTS[LONG_SEGMENTS.length - 1].x);
  const rate = (y) => (y <= WIN_END
    ? D.RATE_2026 + ((D.RATE_2036 - D.RATE_2026) * (y - 2026)) / 10
    : D.RATE_2036 + ((RATE_2056 - D.RATE_2036) * (y - WIN_END)) / 20);

  // Window shift for CBO's Dec 2024 scores (2025–2034) applied to 2027–2036:
  // scale by the ratio of summed nominal GDP in the two windows (= gdpGrowth^2).
  const WINDOW_SHIFT = Math.pow(gdpGrowth, 2);

  /** Growth of a base from 2026 to year y: nominal GDP by default, or a constant factor. */
  const grow = (y, growth) => (growth == null || growth === gdpGrowth ? gdp(y) / gdp(2026) : Math.pow(growth, y - 2026));

  /** Shape a CBO 10-year total into annual amounts over the whole timeline.
   *  The amounts in 2027–2036 add up exactly to `total`; later years continue the same pattern
   *  (the policy stays in place and its base keeps growing).
   *  start: first year with any effect; ramp: years to reach full strength (linear);
   *  firstFrac: fraction of the first year in effect; growth: base growth (nominal GDP by default). */
  function shape(total, { start = 2027, ramp = 1, firstFrac = 1, growth = null } = {}) {
    const w = YEARS.map((y) => {
      if (y < start) return 0;
      let level = Math.min(1, (y - start + 1) / ramp) * grow(y, growth);
      if (y === start) level *= firstFrac;
      return level;
    });
    const s = w.slice(0, WIN).reduce((a, b) => a + b, 0);
    return w.map((x) => (s ? (x * total) / s : 0));
  }

  /** Delay a flow by d years. Each year's amount keeps its size relative to the economy. */
  function delay(flow, d) {
    if (d <= 0) return flow.slice();
    return flow.map((_, i) => (i - d >= 0 ? (flow[i - d] * gdp(YEARS[i])) / gdp(YEARS[i - d]) : 0));
  }
  /** Scale a flow by a linear phase-in that reaches full strength after `years` years. */
  function phaseIn(flow, firstYear, years) {
    if (!years || years <= 1) return flow.slice();
    return flow.map((x, i) => {
      const k = YEARS[i] - firstYear + 1;
      return k <= 0 ? x : x * Math.min(1, k / years);
    });
  }

  /** Project a FY2026 bucket forward (nominal GDP growth by default, or a constant factor). */
  const bucketPath = (amount2026, growth) => YEARS.map((y) => amount2026 * grow(y, growth));
  const fy = (id) =>
    (D.FY2026.receipts.find((r) => r.id === id) || D.FY2026.outlays.find((o) => o.id === id)).value;

  const zeros = () => YEARS.map(() => 0);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const sum10 = (a) => sum(a.slice(0, WIN));

  /** Compound a primary-savings flow into debt and interest effects. */
  function compound(flow) {
    let debt = 0;
    const interest = [], cum = [];
    YEARS.forEach((y, i) => {
      const int = debt * rate(y); // interest saved this year on last year's lower debt
      debt = debt + flow[i] + int;
      interest.push(int);
      cum.push(debt);
    });
    return { primary: flow, interest, debtReduction: cum };
  }

  // ---------------------------------------------------------------------------
  // Baseline
  // ---------------------------------------------------------------------------
  function baseline({ tariffUpdate = true, currentPolicy = true } = {}) {
    // CBO Feb 2026 deficits to 2036; after that, the deficit ratios calibrated to CBO's long-term checkpoints.
    const febDeficit = YEARS.map((y) => (y <= WIN_END ? D.BASELINE_DEFICIT_PCT[y] / 100 : longDeficitPct(y)) * gdp(y));
    // Tariff update raises deficits by CBO's own figures: $0.7T primary (shaped with GDP) plus
    // $0.2T debt service through 2036 (spread in proportion to the cumulative primary increase; CBO's
    // interest also covers the FY2026 IEEPA refunds). After 2036 the lost revenue keeps growing with
    // GDP and its interest is compounded at our rate.
    const tPrim = shape(D.TARIFF_UPDATE_PRIMARY);
    let c = 0;
    const tCum = tPrim.map((x) => (c += x));
    const cumSum = tCum.slice(0, WIN - 1).reduce((a, b) => a + b, 0);
    const tInt = [];
    let tDebt = 0;
    YEARS.forEach((y, i) => {
      const int = y <= WIN_END ? (i === 0 ? 0 : (D.TARIFF_UPDATE_INTEREST * tCum[i - 1]) / cumSum) : tDebt * rate(y);
      tInt.push(int);
      tDebt += tPrim[i] + int;
    });
    const tariff = { primary: tPrim, interest: tInt };
    // Current policy: temporary 2025 tax provisions are extended (CRFB: +$1.9T primary through 2036,
    // $290B in 2036, growing with GDP after). Its interest is compounded at our average rate.
    const cpFlow = YEARS.map((y) => (y <= WIN_END ? D.CURRENT_POLICY[y] || 0 : D.CURRENT_POLICY[WIN_END] * (gdp(y) / gdp(WIN_END))));
    const cp = compound(cpFlow.map((x) => -x));
    const deficit = febDeficit.map((d, i) => d + (tariffUpdate ? tPrim[i] + tInt[i] : 0) +
      (currentPolicy ? -(cp.primary[i] + cp.interest[i]) : 0));
    const debt = [];
    let prev = D.DEBT_HISTORY[2026];
    deficit.forEach((d) => { prev += d; debt.push(prev); });
    return { years: YEARS, deficit, debt, gdp: YEARS.map(gdp), febDeficit, tariff, currentPolicy, cpFlow };
  }

  // ---------------------------------------------------------------------------
  // Policy ideas.
  //   controls: parameters shown on the card (defaults = the setting CBO scored).
  //   start:    the year CBO assumes the policy begins; the card's "Start in" control delays it.
  //   flow(p):  primary savings by year for params p (p.start is the chosen start year).
  //   scored:   CBO's 10-year number at the reference setting (for the comparison chart).
  // ---------------------------------------------------------------------------
  const B = (x) => `$${Math.round(x)}B`;
  const settings = { taxCurve: true, currentPolicy: true };
  /** Diminishing returns: revenue change from raising a rate by `pts` points, relative to CBO's
   *  scored change of `pts0` points (so the curve matches CBO exactly at its scored setting).
   *  Taxable base shrinks with the net-of-tax rate: B(τ) ∝ (1 − τ)^ε (elasticity of taxable income). */
  function taxCurve(id, pts, pts0) {
    if (!settings.taxCurve || !pts) return pts / pts0;
    const { tau0, eps } = D.TAX_CURVE[id];
    const R = (t) => t * Math.pow((1 - t) / (1 - tau0), eps);
    return (R(tau0 + pts / 100) - R(tau0)) / (R(tau0 + pts0 / 100) - R(tau0));
  }
  const POLICIES = [
    {
      id: "foreignAid",
      name: "Cut foreign aid", short: "Foreign aid",
      bucket: "intl", popularity: "popular", start: 2027,
      blurb: "Cut International Affairs: foreign aid, the State Department, and global health.",
      context: [
        "FY2026 International Affairs outlays: $48B, or 0.65% of the $7.4T budget (Treasury).",
        "In KFF's 2025 poll the public's average guess for foreign aid was 26% of the budget. 58% said the U.S. spends too much; told the real share, that fell to 34%.",
        "Even a 100% cut covers less than 3% of one year's deficit.",
      ],
      controls: [{ key: "cut", type: "range", label: "Cut", min: 5, max: 100, step: 5, default: 25, unit: "%" }],
      // CBO 2027–2036: reduce international affairs funding 25% -> $106B. Scaled linearly; outlays lag ~3 yrs.
      flow: (p) => delay(shape((106 * p.cut) / 25, { ramp: 3 }), p.start - 2027),
      scored: { value: 106, setting: "25% cut", source: "ntu" },
      extraSources: ["kff"],
    },
    {
      id: "fedPay",
      name: "Trim federal civilian pay raises", short: "Federal pay",
      bucket: "other", popularity: "popular", start: 2027,
      blurb: "Give federal civilian workers smaller raises each year than currently scheduled.",
      context: [
        "Each year's smaller raise carries into every later year, so the savings grow over time.",
        "Civilian pay is a small slice of the budget. Most spending goes to benefits, health care, defense and interest.",
      ],
      controls: [{
        key: "amt", type: "select", label: "Annual raise", default: 126,
        options: [{ label: "0.5 pt smaller each year ($64B)", value: 64 }, { label: "1 pt smaller each year ($126B)", value: 126 }],
      }],
      // Smaller raises compound: the gap keeps widening after 2036 (ramp continues to 2056).
      flow: (p) => delay(shape(p.amt, { ramp: 30 }), p.start - 2027),
      scored: { value: 126, setting: "1 pt smaller raises", source: "ntu" },
    },
    {
      id: "carried",
      name: "Tax carried interest as ordinary income", short: "Carried interest",
      bucket: "individual", popularity: "popular", start: 2027,
      blurb: "Tax fund managers' share of investment profits like wages, not as capital gains.",
      context: [
        "A favorite example of a loophole, and very popular.",
        "CBO: $13B over 2025–2034. Managers restructure deals, and few taxpayers have carried interest.",
      ],
      controls: [],
      flow: (p) => delay(shape(13 * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 13 * WINDOW_SHIFT, setting: "enacted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "capGains",
      name: "Raise capital-gains & dividend rates", short: "Capital gains",
      bucket: "individual", popularity: "popular", start: 2027,
      blurb: "Raise the tax rates on long-term capital gains and qualified dividends.",
      context: [
        "Investors decide when to sell. Higher rates mean fewer sales, which eats into the revenue.",
        "CBO: +2 points raises $103B over 2025–2034. Here it is scaled per point, which overstates large increases.",
      ],
      controls: [{ key: "pts", type: "range", label: "Rate increase", min: 1, max: 4, step: 1, default: 2, unit: " pts" }],
      flow: (p) => delay(shape(103 * WINDOW_SHIFT * taxCurve("capGains", p.pts, 2)), p.start - 2027),
      scored: { value: 103 * WINDOW_SHIFT, setting: "+2 pts", source: "cboOptions2024", shifted: true },
    },
    {
      id: "corpFloor",
      name: "Make big companies actually pay 21%", short: "21% floor",
      bucket: "corporate", popularity: "popular", start: 2027,
      blurb: "Large profitable companies paid an average of 14.1% of their U.S. profits in federal income tax, not 21%. This closes that gap.",
      context: [
        "ITEP studied 342 companies that were profitable every year from 2018 to 2022. Their profits were $3.99T and they paid $562B in federal income tax (14.1%). At a full 21% they would have paid $275B more, about 49% more tax.",
        "Most of the gap is legal: accelerated depreciation, stock-option deductions, R&D and other credits. Closing it means repealing or limiting those breaks.",
        "Here the 49% is applied to projected corporate receipts. These companies paid 40% of corporate tax, so that scope is 40% of receipts; the 'all corporations' scope is an upper bound. FY2026 receipts already reflect the 2025 law's new breaks, which likely widen the gap.",
        "This overlaps with the statutory-rate and minimum-tax controls on the next card. Don't stack them.",
      ],
      controls: [
        {
          key: "scope", type: "select", label: "Applies to", default: 0.4,
          options: [{ label: "Big profitable companies, like ITEP's 342", value: 0.4 }, { label: "All corporations (upper bound)", value: 1 }],
        },
        { key: "close", type: "range", label: "Share of gap closed", min: 10, max: 100, step: 10, default: 100, unit: "%" },
      ],
      // Extra tax = gap/paid (275.48/562.29 = 49.0%) × scope × projected corporate receipts (FY2026 $381B grown with GDP).
      flow: (p) => {
        const ratio = D.CORP_ITEP.gapAt21 / D.CORP_ITEP.tax;
        const base = bucketPath(fy("corporate"), gdpGrowth);
        return base.map((b, i) => (YEARS[i] >= p.start ? b * ratio * p.scope * (p.close / 100) : 0));
      },
      scored: null,
      deepDive: "corp",
      extraSources: ["itep", "itepTable"],
    },
    {
      id: "irs",
      name: "Expand IRS enforcement", short: "IRS enforcement",
      bucket: "individual", popularity: "mixed", start: 2027,
      blurb: "Fund more IRS audits and collections, so more of the taxes already owed get paid. No new taxes.",
      context: [
        "Tax gap, tax year 2022: $696B owed but not paid on time, $606B after enforcement and late payments (IRS). Most of it is underreported individual and business income.",
        "CBO puts the return on new enforcement money at about $2.50 per $1 over a decade (2021: about $80B of funding brought in about $200B, $120B net). Returns fall as audits reach less-promising cases, and new agents take years to train.",
        "CBO's benchmark return for existing enforcement is $6.40 per $1. That's optimistic for new money.",
        "About two-thirds of the $80B the 2022 Inflation Reduction Act gave the IRS has since been rescinded (BPC). CBO: a $35B rescission costs $89B in revenue.",
      ],
      controls: [
        { key: "fund", type: "range", label: "Extra funding", min: 2, max: 20, step: 1, default: 8, unit: "", fmt: (v) => `$${v}B/yr` },
        {
          key: "roi", type: "select", label: "Revenue per $1", default: 2.5,
          options: [{ label: "$2.50: CBO, new funding", value: 2.5 }, { label: "$4.00: OMB's 2021 estimate", value: 4 }, { label: "$6.40: CBO benchmark, existing work", value: 6.4 }, { label: "$1.50: pessimistic", value: 1.5 }],
        },
      ],
      // Cost: flat nominal funding per year (as in the 2021 proposal CBO scored). Revenue: ROI × funding.
      // Net = revenue − cost. Revenue lands in individual income taxes, the cost in "everything else".
      flows: (p) => {
        const cost = YEARS.map((y) => (y >= p.start ? p.fund : 0));
        return { individual: cost.map((c) => c * p.roi), other: cost.map((c) => -c) };
      },
      flow(p) { const f = this.flows(p); return f.individual.map((r, i) => r + f.other[i]); },
      scored: { value: 120, setting: "$80B over 10 yrs (≈$8B/yr) at $2.50", source: "crfbIrs", note: "net" },
      extraSources: ["irsGap", "bpcIrs"],
    },
    {
      id: "corp",
      name: "Corporate taxes: rate & minimum tax", short: "Corporate rate",
      bucket: "corporate", popularity: "popular", start: 2027,
      blurb: "Change the 21% statutory rate and the 15% minimum tax on large companies' book profits.",
      context: [
        "FY2026 corporate receipts: $381B, down from $452B in FY2025 (Treasury).",
        "The rate was 35% before 2018. Going back to 28% (+7 pts) raises about $1.1T over 10 years at CBO's per-point rate, before behavioral effects.",
        "The minimum-tax slider is a rough estimate. It scales JCT's 2022 score of the 15% minimum tax ($222B, 2022–2031) per point to this window. CBO has not scored a change to it.",
      ],
      controls: [
        { key: "pts", type: "range", label: "Statutory rate", min: -4, max: 7, step: 1, default: 2, unit: " pts", fmt: (v) => `${21 + v}%` },
        { key: "camt", type: "range", label: "Minimum tax rate", min: 15, max: 21, step: 1, default: 15, unit: "%", fmt: (v) => `${v}%` },
      ],
      // CBO 2027–2036: +2 pts (to 23%) -> $310B, linear per point.
      // CAMT (rough): $222.2B / 15 pts over FY2022–2031, shifted 5 years by nominal GDP growth.
      flow: (p) => delay(shape(310 * taxCurve("corp", p.pts, 2) + (222.2 / 15) * (p.camt - 15) * Math.pow(gdpGrowth, 5)), p.start - 2027),
      scored: { value: 310, setting: "+2 pts (to 23%)", source: "cboOptions2026" },
    },
    {
      id: "payrollCap",
      name: "Lift the Social Security payroll-tax cap", short: "Payroll cap",
      bucket: "payroll", popularity: "popular", start: 2027,
      blurb: "Wages above the cap (about $190K) owe no Social Security tax. This applies the 12.4% tax to all earnings.",
      context: [
        "FY2026 payroll taxes: $1.81T (Treasury).",
        "Removing the cap pushes the retirement trust fund's depletion from 2032 to 2038 (CBO).",
        "If the newly taxed wages earn higher benefits, net savings are a little smaller.",
      ],
      controls: [
        {
          key: "amt", type: "select", label: "Version", default: 1893,
          options: [{ label: "No added benefits ($1.89T)", value: 1893 }, { label: "Count toward benefits ($1.83T)", value: 1827 }],
        },
        { key: "phase", type: "range", label: "Phase in over", min: 1, max: 10, step: 1, default: 1, unit: " yr", fmt: (v) => (v === 1 ? "at once" : `${v} yrs`) },
      ],
      flow: (p) => phaseIn(delay(shape(p.amt), p.start - 2027), p.start, p.phase),
      scored: { value: 1893, setting: "all earnings taxed", source: "cboOptions2026", extra: "jtn" },
    },
    {
      id: "tariffs",
      name: "Restore tariff revenue", short: "Tariffs",
      bucket: "customs", popularity: "mixed", start: 2027,
      blurb: "Bring back tariff revenue lost after the Supreme Court struck down the IEEPA tariffs. The baseline already reflects the ruling.",
      context: [
        "$166B was collected under the IEEPA tariffs, and most of it was refunded in FY2026. Customs receipts fell to $173B (Treasury, CBO).",
        "CBO: trade-policy changes through July 31, 2026 add $0.7T to primary deficits over 2027–2036. Restoring 100% undoes that.",
        "Economic effects such as higher prices and retaliation are not included.",
      ],
      controls: [{ key: "pct", type: "range", label: "Revenue restored", min: 10, max: 100, step: 10, default: 100, unit: "%" }],
      flow: (p) => delay(shape((700 * p.pct) / 100), p.start - 2027),
      scored: { value: 700, setting: "restore IEEPA-scale revenue", source: "cboTariff" },
    },
    {
      id: "defense",
      name: "Change the military budget", short: "Defense",
      bucket: "defense", popularity: "mixed", start: 2027,
      blurb: "Change national-defense spending, starting from FY2026's $965B.",
      context: [
        "FY2026 national defense: $965B, up 5%. Net interest ($1,052B) was larger (Treasury).",
        "CBO's option to cut the DoD budget saves $1.75T over 2027–2036, about a 15% cut in outlays.",
        "A freeze holds spending at $965B a year, letting inflation shrink it in real terms.",
      ],
      controls: [
        {
          key: "mode", type: "select", label: "Approach", default: "pct",
          options: [{ label: "Change by a percent", value: "pct" }, { label: "Freeze at FY2026 dollars", value: "freeze" }],
        },
        { key: "pct", type: "range", label: "Change", min: -30, max: 30, step: 1, default: -10, unit: "%", fmt: (v) => `${v > 0 ? "+" : ""}${v}%`, showIf: (p) => p.mode === "pct" },
        { key: "phase", type: "range", label: "Phase in over", min: 1, max: 5, step: 1, default: 2, unit: " yr", fmt: (v) => `${v} yr${v > 1 ? "s" : ""}` },
      ],
      flow: (p) => {
        const base = bucketPath(fy("defense"), D.GROWTH.discretionary);
        return base.map((b, i) => {
          const k = YEARS[i] - p.start + 1;
          if (k <= 0) return 0;
          const ph = Math.min(1, k / p.phase);
          return p.mode === "freeze" ? (b - fy("defense")) * ph : -(p.pct / 100) * b * ph;
        });
      },
      scored: { value: 1751, setting: "CBO's DoD cut (≈15% of outlays)", source: "cboOptions2026", extra: "ntu" },
    },
    {
      id: "medAdv",
      name: "Pay Medicare Advantage plans less", short: "Medicare Adv.",
      bucket: "medicare", popularity: "mixed", start: 2027,
      blurb: "Lower the benchmarks and the risk-coding adjustments that set payments to private Medicare plans.",
      context: [
        "FY2026 Medicare outlays: $1,073B (Treasury).",
        "Few voters know about it, insurers lobby hard against it, and the dollars are large.",
      ],
      controls: [{
        key: "amt", type: "select", label: "Scope", default: 524,
        options: [{ label: "Low end of CBO range ($136B)", value: 136 }, { label: "High end of CBO range ($524B)", value: 524 }],
      }],
      flow: (p) => delay(shape(p.amt, { ramp: 2 }), p.start - 2027),
      scored: { value: 524, setting: "high end", source: "ntu" },
    },
    {
      id: "carbon",
      name: "Tax greenhouse-gas emissions", short: "Carbon tax",
      bucket: "excise", popularity: "mixed", start: 2027,
      blurb: "A tax of about $25 per ton of emissions, rising over time.",
      context: [
        "CBO's range ($645B–$919B over 2025–2034) depends on which emissions are taxed. Shown here window-shifted.",
        "The revenue declines as emissions fall.",
      ],
      controls: [{
        key: "amt", type: "select", label: "Scope", default: 919,
        options: [{ label: "Low end of CBO range ($699B)", value: 645 }, { label: "High end of CBO range ($995B)", value: 919 }],
      }],
      flow: (p) => delay(shape(p.amt * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 919 * WINDOW_SHIFT, setting: "high end", source: "cboOptions2024", shifted: true },
    },
    {
      id: "incomeRates",
      name: "Change every income-tax bracket", short: "Income-tax rates",
      bucket: "individual", popularity: "unpopular", start: 2027,
      blurb: "Add or remove points on every ordinary income-tax bracket, not just the top one.",
      context: [
        "Individual income taxes: $2.85T in FY2026, 53% of all federal revenue (Treasury).",
        "CBO: +2 pts on every bracket raises $2.93T over 2027–2036. Negative values model an across-the-board cut at the same rate per point.",
      ],
      controls: [{ key: "pts", type: "range", label: "Every bracket", min: -3, max: 3, step: 0.5, default: 2, unit: " pts", fmt: (v) => `${v > 0 ? "+" : ""}${v} pts` }],
      flow: (p) => delay(shape(2933 * taxCurve("incomeRates", p.pts, 2)), p.start - 2027),
      scored: { value: 2933, setting: "+2 pts, all brackets", source: "cboOptions2026", extra: "ntu" },
    },
    {
      id: "vat",
      name: "Add a value-added tax (VAT)", short: "VAT",
      bucket: "vat", popularity: "unpopular", start: 2028,
      blurb: "A national consumption tax collected at each stage of production. CBO's version starts in January 2028.",
      context: [
        "The U.S. is the only OECD country without a VAT.",
        "CBO: a 5% VAT raises $2.75T with a narrow base (exempting groceries, health care, new housing and tuition) to $4.40T with a broad base over 2027–2036. Other rates are scaled linearly.",
        "It is regressive unless paired with rebates, which reduce the net revenue.",
      ],
      controls: [
        { key: "amt", type: "select", label: "Base", default: 4400, options: [{ label: "Broad base", value: 4400 }, { label: "Narrow base (exempts groceries etc.)", value: 2750 }] },
        { key: "rate", type: "range", label: "Rate", min: 1, max: 10, step: 0.5, default: 5, unit: "%", fmt: (v) => `${v}%` },
      ],
      minStart: 2028,
      flow: (p) => delay(shape(p.amt * taxCurve("vat", p.rate, 5), { start: 2028, firstFrac: 0.75 }), p.start - 2028),
      scored: { value: 4400, setting: "5%, broad base", source: "cboOptions2026", extra: "ntu" },
    },
    {
      id: "partB",
      name: "Raise Medicare Part B premiums", short: "Part B premiums",
      bucket: "medicare", popularity: "unpopular", start: 2027,
      blurb: "Seniors pay a larger share of the cost of doctor visits and outpatient care.",
      context: ["Part B premiums now cover about a quarter of the program's cost. Taxpayers cover the rest."],
      controls: [],
      flow: (p) => delay(shape(575, { ramp: 5 }), p.start - 2027),
      scored: { value: 575, setting: "enacted", source: "ntu" },
    },
    {
      id: "medicaidCap",
      name: "Cap federal Medicaid spending per enrollee", short: "Medicaid cap", chartName: "Cap Medicaid spending per enrollee",
      bucket: "health", popularity: "unpopular", start: 2028,
      blurb: "Federal payments per enrollee grow at a fixed rate instead of with actual costs. States absorb the difference.",
      context: ["FY2026 Health outlays (mostly Medicaid): $1,026B (Treasury).", "The savings grow over time as costs outpace the cap."],
      controls: [{
        key: "amt", type: "select", label: "Cap grows at", default: 729,
        options: [{ label: "Inflation ($729B)", value: 729 }, { label: "Inflation + 1 pt ($324B)", value: 324 }],
      }],
      minStart: 2028,
      // The gap between capped payments and actual costs keeps widening after 2036.
      flow: (p) => delay(shape(p.amt, { start: 2028, ramp: 20 }), p.start - 2028),
      scored: { value: 729, setting: "inflation-indexed cap", source: "ntu" },
    },
    {
      id: "ssTaper",
      name: "Taper Social Security benefits", short: "SS taper",
      bucket: "socsec", popularity: "unpopular", start: 2029,
      blurb: "Cut scheduled benefits by a target percent, phased in on a schedule you choose.",
      context: [
        "FY2026 Social Security: $1,667B, the largest single program (Treasury).",
        "If Congress does nothing, the retirement trust fund runs out in FY2032 and the law cuts those benefits about 28%. That is roughly 24% of all Social Security spending (CBO, CRFB).",
        "CBO: limiting benefits to revenue would leave 2036 debt $3.4T lower, including economic feedback.",
      ],
      controls: [
        { key: "pct", type: "range", label: "Cut benefits by", min: 1, max: 40, step: 1, default: 10, unit: "%" },
        { key: "years", type: "range", label: "Phase in over", min: 0, max: 10, step: 1, default: 5, unit: " yr", fmt: (v) => (v ? `${v} yrs` : "at once") },
        {
          key: "curve", type: "select", label: "Curve", default: "linear",
          options: [{ label: "Steady (linear)", value: "linear" }, { label: "Gentle first, steep later", value: "ease-in" }, { label: "Steep first, gentle later", value: "ease-out" }],
        },
      ],
      presets: [{ label: "The law's automatic cut (24% from FY2032)", values: { pct: 24, start: 2032, years: 0, curve: "linear" } }],
      flow: (p) => {
        const base = bucketPath(fy("socsec"), D.GROWTH.entitlements);
        return base.map((b, i) => (p.pct / 100) * b * taperPhase(YEARS[i], p));
      },
      scored: null,
      extraSources: ["crfbOutlook"],
    },
    {
      id: "fra",
      name: "Raise the Social Security retirement age to 70", short: "Retire at 70",
      bucket: "socsec", popularity: "unpopular", start: 2027,
      blurb: "Raise the full retirement age 2 months per birth year, starting with people born in 1966, until it reaches 70.",
      context: [
        "Very unpopular, and small within 10 years: $3.8B before 2032, rising to $50B in 2036 alone (CBO).",
        "The savings keep growing for decades as more retirees fall under the higher age.",
      ],
      controls: [],
      // CBO: $127.1B total 2027–2036; $0.1B in 2028, $3.8B before 2032, $50B in 2036.
      // Intermediate years interpolated to match those anchors exactly.
      // After 2036 (estimate): savings rise from CBO's 2036 share of Social Security outlays (~1.8%) to 12% by
      // 2056, as more retirees fall under the higher age. Each year of FRA ≈ a 6–7% benefit cut, so the full
      // 3-year increase is ≈20% for fully affected cohorts, who are most beneficiaries by the 2050s.
      flow: (p) => {
        const ss = bucketPath(fy("socsec"), D.GROWTH.entitlements);
        const cbo = [0, 0.1, 0.5, 1.2, 2.0, 6.0, 12.3, 22.0, 33.0, 50.0];
        const share36 = 50 / ss[WIN - 1];
        const f = YEARS.map((y, i) => (i < WIN ? cbo[i] : ss[i] * (share36 + ((0.12 - share36) * (y - WIN_END)) / 20)));
        return delay(f, p.start - 2027);
      },
      scored: { value: 127.1, setting: "enacted", source: "jtn", extra: "cboOptions2026" },
    },
    {
      id: "chainedCpi",
      name: "Index COLAs to chained CPI", short: "Chained CPI",
      bucket: "socsec", popularity: "unpopular", start: 2027,
      blurb: "Use a slightly slower measure of inflation for cost-of-living increases in Social Security and other benefits.",
      context: [
        "Chained CPI runs roughly 0.25 pt a year below the CPI now used. The gap compounds, so the cut grows the longer someone collects.",
        "CBO: $278B over 2025–2034, shown here window-shifted.",
      ],
      controls: [],
      // The COLA gap compounds each year a retiree collects, so savings keep growing after 2036.
      flow: (p) => delay(shape(278 * WINDOW_SHIFT, { ramp: 25 }), p.start - 2027),
      scored: { value: 278 * WINDOW_SHIFT, setting: "enacted", source: "cboOptions2024", shifted: true },
    },

    // ---- Fringe and international ideas ----
    {
      id: "wealthTax",
      name: "Annual wealth tax on the ultra-rich", short: "Wealth tax",
      bucket: "individual", popularity: "popular", start: 2027,
      blurb: "Tax household net worth above $50 million at 2% a year, plus an extra 1% on billionaires (the Ultra-Millionaire Tax Act design).",
      context: [
        "Estimates for the 2021 bill differ by avoidance assumptions: Penn Wharton $2.1T over 2022–2031 under official scoring conventions, against 'at least $3T' from Saez and Zucman, cited by Sen. Warren.",
        "Shown here scaled from that 2022–2031 window to 2027–2036 by nominal GDP growth (×1.22).",
        "Valuing private assets is hard, and constitutionality is contested. Most European countries that had wealth taxes have repealed them: 12 OECD countries in 1990, 4 in 2017 (OECD).",
      ],
      controls: [{
        key: "amt", type: "select", label: "Estimate", default: 2100,
        options: [{ label: "Penn Wharton ($2.1T, 2022–31)", value: 2100 }, { label: "Saez–Zucman, cited by Warren (≥$3T, 2022–31)", value: 3000 }],
      }],
      flow: (p) => delay(shape(p.amt * Math.pow(gdpGrowth, 5)), p.start - 2027),
      scored: { value: 2100 * Math.pow(gdpGrowth, 5), setting: "Penn Wharton, window-shifted", source: "pwbmWealth", note: "(est.)" },
      extraSources: ["warrenWealth", "oecdWealth"],
    },
    {
      id: "billionaireMin",
      name: "Billionaire minimum income tax", short: "Billionaire min. tax",
      bucket: "individual", popularity: "popular", start: 2027,
      blurb: "Households worth over $100M pay at least 25% on their full income, including unrealized gains on assets they haven't sold.",
      context: [
        "Treasury's FY2025 Greenbook scored it at $503B over 2025–2034. Shown here window-shifted.",
        "Taxing unrealized gains is new territory: it raises valuation, liquidity and constitutional questions, and the Tax Foundation calls the revenue untested.",
      ],
      controls: [],
      flow: (p) => delay(shape(503 * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 503 * WINDOW_SHIFT, setting: "Treasury estimate, window-shifted", source: "treasuryBMT" },
    },
    {
      id: "ftt",
      name: "Financial-transactions tax", short: "Trading tax",
      bucket: "excise", popularity: "mixed", start: 2027,
      blurb: "A 0.1% tax on the value of stock, bond and derivative trades.",
      context: [
        "CBO: $297B over 2025–2034 (window-shifted here). Trading volume falls as the tax rises, which limits the revenue.",
        "Critics point to Sweden's 1980s trading tax, which pushed trading to London and raised far less than expected.",
      ],
      controls: [],
      flow: (p) => delay(shape(297 * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 297 * WINDOW_SHIFT, setting: "0.1% rate, window-shifted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "spendRule",
      name: "Spending-growth rule (Canada / Sweden / Swiss style)", short: "Spending rule", chartName: "Spending-growth rule (intl. style)",
      bucket: "other", popularity: "mixed", start: 2028,
      blurb: "Hold total non-interest spending growth a set amount below the baseline each year, the way other countries' spending ceilings and debt brakes work.",
      context: [
        "Canada's 1995 Program Review cut program spending across departments. Federal debt peaked at about 67% of GDP in 1995–96 and fell below 30% by 2007–08.",
        "Sweden added a spending ceiling and a 2%-of-GDP surplus target after its 1990s crisis; debt fell from 69% to 50% of GDP, 1996–2000. Switzerland's 2003 debt brake ties spending to revenue over the cycle; debt fell from 56% (1998) to 33% of GDP (2023).",
        "This control is a mechanical model of such a rule. Which programs get cut is left open; in practice that is the hard part.",
      ],
      controls: [{ key: "gap", type: "range", label: "Growth below baseline", min: 0.25, max: 2, step: 0.25, default: 1, unit: " pt/yr", fmt: (v) => `${v} pt/yr` }],
      // Baseline non-interest outlays: FY2026 outlays minus net interest, grown with GDP (CBO holds them near 20% of GDP).
      // Each year in effect, spending grows `gap` points slower: savings = base × (1 − (1 − gap)^years).
      flow: (p) => {
        const nonInt = D.FY2026.outlaysTotal - fy("interest");
        return YEARS.map((y) => {
          const k = y - p.start + 1;
          return k <= 0 ? 0 : nonInt * (gdp(y) / gdp(2026)) * (1 - Math.pow(1 - p.gap / 100, k));
        });
      },
      scored: null,
      extraSources: ["canadaIfG", "canadaFraser", "swissSweden", "bpcRules"],
    },
    {
      id: "improper",
      name: "Recover improper payments (“waste, fraud and abuse”)", short: "Improper payments", chartName: "Recover improper payments",
      bucket: "other", popularity: "popular", start: 2027,
      blurb: "Stop a share of the federal government's estimated overpayments.",
      context: [
        "GAO: an estimated $186B in improper payments in FY2025, of which $153B were overpayments. Medicare was $57B and Medicaid $37B (CRFB).",
        "Improper is not the same as fraud: much of it is missing paperwork or payments that were owed but documented wrong.",
        "The share you can stop is an assumption, not a CBO estimate. Even stopping every overpayment would cover under 8% of the FY2026 deficit.",
      ],
      controls: [{ key: "pct", type: "range", label: "Overpayments stopped", min: 5, max: 100, step: 5, default: 20, unit: "%" }],
      // $153B overpayments (FY2025) grown with GDP; ramp over 3 years as controls are put in place.
      flow: (p) => YEARS.map((y) => (y >= p.start ? (p.pct / 100) * 153 * (gdp(y) / gdp(2025)) * Math.min(1, (y - p.start + 1) / 3) : 0)),
      scored: null,
      extraSources: ["gaoImproper"],
    },

    // ---- Levers that turn off things making the deficit worse ----
    {
      id: "expireTemp",
      name: "Let the 2025 law's temporary tax breaks expire", short: "Let breaks expire", chartName: "Let 2025 temporary tax breaks expire",
      bucket: "individual", popularity: "unpopular", start: 2029, noStart: true,
      blurb: "Let tax breaks expire as scheduled: no tax on tips and overtime, the senior deduction and car-loan interest (end of 2028), and the $40K SALT cap (back to $10K in 2030).",
      context: [
        "This site assumes they get extended (see Assumptions at the top), as CRFB's current-policy scenario does. Extending them costs about $1.9T through 2036, $290B in 2036 alone (CRFB).",
        "Letting them lapse means tax increases for tipped and hourly workers, seniors, and high-tax-state homeowners, which is why extensions usually pass.",
        "Has no effect if you switch the current-policy assumption off.",
      ],
      controls: [],
      flow: () => (settings.currentPolicy ? baseline().cpFlow : zeros()),
      scored: { value: 1900, setting: "all temporary provisions lapse", source: "crfbAlt" },
      extraSources: ["crfbObbba"],
    },
    {
      id: "itemized",
      name: "Limit itemized deductions", short: "Itemized deductions",
      bucket: "individual", popularity: "unpopular", start: 2027,
      blurb: "Shrink deductions for mortgage interest, state and local taxes, charity and medical costs, either by capping their value or ending them.",
      context: [
        "CBO's range: $736B to $3.42T over 2025–2034 depending on the design. Window-shifted here.",
        "Scored before the 2025 law changed the SALT cap and standard deduction, so treat it as approximate.",
        "This is 'spending through the tax code': like a program, it costs money every year, but it never shows up as an outlay.",
      ],
      controls: [{ key: "amt", type: "select", label: "Design", default: 736, options: [{ label: "Cap their value (low end, $797B)", value: 736 }, { label: "Eliminate them (high end, $3.70T)", value: 3420 }] }],
      flow: (p) => delay(shape(p.amt * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 736 * WINDOW_SHIFT, setting: "low end, window-shifted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "healthExcl",
      name: "Cap the tax break for employer health insurance", short: "Health-plan tax break", chartName: "Cap employer health-plan tax break",
      bucket: "payroll", popularity: "unpopular", start: 2027,
      blurb: "Employer health premiums are exempt from income and payroll taxes, the largest single tax break. This caps how much is tax-free.",
      context: [
        "CBO: $521B to $965B over 2025–2034 depending on the cap. Window-shifted here.",
        "The ACA's 'Cadillac tax' tried a version of this; Congress repealed it in 2019 before it took effect.",
      ],
      controls: [{ key: "amt", type: "select", label: "Cap level", default: 521, options: [{ label: "Higher cap (low end, $564B)", value: 521 }, { label: "Lower cap (high end, $1.05T)", value: 965 }] }],
      flow: (p) => delay(shape(p.amt * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 521 * WINDOW_SHIFT, setting: "low end, window-shifted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "stepUp",
      name: "Tax capital gains at death (end the step-up)", short: "Step-up at death", chartName: "Tax gains at death (step-up)",
      bucket: "individual", popularity: "mixed", start: 2027,
      blurb: "Today, gains on assets held until death are never taxed: heirs' cost basis steps up to market value. This taxes those gains (or carries over the original basis).",
      context: ["CBO: $197B to $536B over 2025–2034 depending on the design. Window-shifted here.", "Family farms and small businesses are usually given exemptions, which lower the revenue."],
      controls: [{ key: "amt", type: "select", label: "Design", default: 536, options: [{ label: "Carry over basis (low end, $213B)", value: 197 }, { label: "Tax gains at death (high end, $581B)", value: 536 }] }],
      flow: (p) => delay(shape(p.amt * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 536 * WINDOW_SHIFT, setting: "high end, window-shifted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "niit",
      name: "Close the investment-tax gap for business owners", short: "NIIT loophole", chartName: "Close business investment-tax gap",
      bucket: "individual", popularity: "popular", start: 2027,
      blurb: "Owners active in S corporations and partnerships can avoid both the 3.8% investment tax and Medicare payroll tax on much of their income. This applies the 3.8% tax to it.",
      context: ["CBO: $420B over 2025–2034. Window-shifted here.", "Mostly affects high-income business owners."],
      controls: [],
      flow: (p) => delay(shape(420 * WINDOW_SHIFT), p.start - 2027),
      scored: { value: 420 * WINDOW_SHIFT, setting: "window-shifted", source: "cboOptions2024", shifted: true },
    },
    {
      id: "immigration",
      name: "Reverse the 2025 immigration restrictions", short: "Immigration",
      bucket: "individual", popularity: "mixed", start: 2027,
      blurb: "Fewer immigrant workers means fewer taxpayers. CBO counts the 2025 restrictions and enforcement as adding to deficits.",
      context: [
        "CBO (via CRFB): immigration restrictions and enforcement add about $0.5T to 2026–2035 deficits, including interest and economic effects.",
        "Applied here as a $0.5T revenue gain, which slightly overstates the primary effect because CBO's figure includes interest.",
        "Immigration is mostly argued about on grounds other than the budget. This shows only the fiscal side.",
      ],
      controls: [{ key: "pct", type: "range", label: "Share reversed", min: 10, max: 100, step: 10, default: 100, unit: "%" }],
      flow: (p) => delay(shape(500 * gdpGrowth * (p.pct / 100), { ramp: 3 }), p.start - 2027),
      scored: { value: 500 * gdpGrowth, setting: "fully reversed", source: "crfbOutlook" },
    },

    // ---- Stress tests: shocks and big upcoming costs (they add to the debt) ----
    {
      id: "recession", kind: "shock",
      name: "A recession or crisis", short: "Recession",
      bucket: "other", popularity: "mixed", start: 2028,
      blurb: "The baseline assumes no recession for 10 years. History says to expect one or two per decade.",
      context: [
        "Patterns are the rise in the deficit (% of GDP) over the year before the shock. 2008: from 1.1% (2007) to 9.8% (2009). 2020: from 4.6% (2019) to 14.7%. These include the policy responses, such as the stimulus law (about $830B) and TARP, which netted $31B after repayments.",
        "AI bust (this site's hypothetical): U.S. AI investment is about $581B in 2026 (Goldman Sachs), about 2% of GDP, and roughly a third of hyperscaler spending is debt-financed. A hard bust could look like 2001 made worse by credit losses. Assumed: a recession deeper than 2001 plus about 1% of GDP for two years in rescue lending and stimulus. Total about 15.5% of GDP, roughly $5.5–6T.",
      ],
      controls: [{ key: "kind", type: "select", label: "Scenario", default: "aiBust", options: Object.entries(D.SHOCKS).map(([k, v]) => ({ label: v.label, value: k })) }],
      flow: (p) => YEARS.map((y) => { const k = y - p.start; const pat = D.SHOCKS[p.kind].pattern; return k >= 0 && k < pat.length ? -(pat[k] / 100) * gdp(y) : 0; }),
      scored: null,
      extraSources: ["cboHist", "cboTarp", "goldmanAI", "crfbCovid"],
    },
    {
      id: "iranWar", kind: "shock",
      name: "Iran war continues", short: "Iran war",
      bucket: "defense", popularity: "mixed", start: 2027,
      blurb: "Keep paying for combat operations against Iran beyond FY2026.",
      context: [
        "Pentagon estimate: $48.3B so far (Nov 2026). About $29B of that is for replacing munitions and is still unfunded. Independent estimates run much higher, up to $1T including long-term costs (Bilmes).",
        "CBO: about $2–3B a month depending on intensity.",
      ],
      controls: [
        { key: "monthly", type: "select", label: "Intensity", default: 2.5, options: [{ label: "Lower ($2B/month)", value: 2 }, { label: "Middle ($2.5B/month)", value: 2.5 }, { label: "Higher ($3B/month)", value: 3 }] },
        { key: "years", type: "range", label: "Lasts", min: 1, max: 6, step: 1, default: 2, unit: " yrs", fmt: (v) => `${v} yr${v > 1 ? "s" : ""}` },
        { key: "munitions", type: "select", label: "Replace munitions", default: 29, options: [{ label: "Yes, $29B in year one", value: 29 }, { label: "No", value: 0 }] },
      ],
      flow: (p) => YEARS.map((y) => { const k = y - p.start; return k >= 0 && k < p.years ? -(p.monthly * 12 + (k === 0 ? p.munitions : 0)) : 0; }),
      scored: null,
      extraSources: ["cboIran", "wikiIran"],
    },
    {
      id: "goldenDome", kind: "shock",
      name: "Build the Golden Dome missile shield", short: "Golden Dome",
      bucket: "defense", popularity: "mixed", start: 2027,
      blurb: "A national missile-defense system including space-based interceptors.",
      context: [
        "CBO: about $1.2T over 20 years to develop, deploy and operate. The administration says $175–185B; the gap may reflect scope.",
        "Spread here as $60B a year on average, ramping up over 3 years. Part of the newer military spending that modern warfare (drones, missiles, space) is pushing for.",
      ],
      controls: [{ key: "share", type: "range", label: "Share of CBO's cost", min: 15, max: 100, step: 5, default: 100, unit: "%" }],
      flow: (p) => YEARS.map((y) => { const k = y - p.start + 1; return k > 0 && k <= 20 ? -60 * (p.share / 100) * Math.min(1, k / 3) : 0; }),
      scored: null,
      extraSources: ["cboGolden"],
    },
    {
      id: "infra", kind: "shock",
      name: "Close the infrastructure gap", short: "Infrastructure",
      bucket: "other", popularity: "popular", start: 2027,
      blurb: "Fund repairs and upgrades to roads, bridges, water, power grids and more. The 2021 infrastructure law's authorization expired September 30, 2026.",
      context: [
        "ASCE: needs of $9.1T over 2024–2033 against $5.4T planned (public and private), a $3.7T gap.",
        "The slider sets how much of that gap the federal government fills, spread evenly over 10 years.",
      ],
      controls: [{ key: "pct", type: "range", label: "Federal share of the gap", min: 10, max: 100, step: 10, default: 25, unit: "%" }],
      flow: (p) => YEARS.map((y) => (y >= p.start && y < p.start + 10 ? -(3689 / 10) * (p.pct / 100) : 0)),
      scored: null,
      extraSources: ["asce"],
    },
    {
      id: "itCyber", kind: "shock", eventLabel: "IT & cyber push",
      name: "Modernize federal IT and cyber defenses", short: "IT & cyber",
      bucket: "other", popularity: "popular", start: 2028,
      blurb: "Replace aging federal systems and harden them against AI-powered cyberattacks.",
      context: [
        "GAO: the government spends over $100B a year on IT and cyber, about 80% of it just running existing systems, some decades old and with known security holes.",
        "The extra amount per year is your assumption. There is no official estimate of what a full modernization would cost.",
      ],
      controls: [{ key: "amt", type: "range", label: "Extra per year", min: 5, max: 50, step: 5, default: 15, unit: "", fmt: (v) => `$${v}B/yr` }],
      flow: (p) => YEARS.map((y) => { const k = y - p.start + 1; return k > 0 ? -p.amt * Math.min(1, k / 2) : 0; }),
      scored: null,
      extraSources: ["gaoIT"],
    },
  ];

  // Where to read more, and who has championed each idea.
  const W = (t) => `https://en.wikipedia.org/wiki/${t}`;
  const LEARN = {
    expireTemp: [W("One_Big_Beautiful_Bill_Act"), "Wikipedia: One Big Beautiful Bill Act", "Budget-reform groups such as CRFB urge letting them lapse or paying for extensions; few elected officials back letting them lapse"],
    itemized: [W("Itemized_deduction"), "Wikipedia: Itemized deduction", "The 1986 Tax Reform Act (Reagan, bipartisan) traded fewer deductions for lower rates; Simpson–Bowles proposed the same"],
    healthExcl: [W("Health_insurance_in_the_United_States"), "Wikipedia: Health insurance in the U.S.", "Economists across the spectrum; the ACA's repealed 'Cadillac tax'; Sen. John McCain's 2008 campaign"],
    stepUp: [W("Stepped-up_basis"), "Wikipedia: Stepped-up basis", "President Biden's 2021 American Families Plan"],
    niit: [W("Affordable_Care_Act_tax_provisions"), "Wikipedia: ACA tax provisions (net investment income tax)", "President Biden's budgets; congressional Democrats"],
    immigration: [W("Immigration_policy_of_the_second_Trump_administration"), "Wikipedia: Immigration policy (2nd Trump administration)", "Congressional Democrats; business groups such as the U.S. Chamber of Commerce"],
    recession: [W("Great_Recession"), "Wikipedia: Great Recession", ""],
    iranWar: [W("2026_Iran_war"), "Wikipedia: 2026 Iran war", "The administration; critics in Congress have pushed war-powers votes to require authorization"],
    goldenDome: [W("Golden_Dome_(missile_defense_system)"), "Wikipedia: Golden Dome", "President Trump (2025 executive order); defense hawks"],
    infra: [W("Infrastructure_Investment_and_Jobs_Act"), "Wikipedia: Infrastructure Investment and Jobs Act", "ASCE; both parties backed the 2021 infrastructure law"],
    itCyber: ["https://www.gao.gov/products/gao-25-107795", "GAO: federal IT and legacy systems", "GAO; the Federal CIO Council; the Technology Modernization Fund's backers in both parties"],
    foreignAid: [W("United_States_foreign_aid"), "Wikipedia: U.S. foreign aid", "Sen. Rand Paul; the Trump administration, which dismantled USAID in 2025"],
    fedPay: [W("United_States_federal_civil_service"), "Wikipedia: U.S. federal civil service", "Heritage Foundation and other conservative groups, which argue federal pay outpaces the private sector"],
    carried: [W("Carried_interest"), "Wikipedia: Carried interest", "Presidents Obama and Biden; Donald Trump in his 2016 campaign; Sen. Tammy Baldwin's Carried Interest Fairness Act"],
    capGains: [W("Capital_gains_tax_in_the_United_States"), "Wikipedia: Capital gains tax in the U.S.", "President Biden's budgets; most congressional Democrats"],
    corp: [W("Corporate_tax_in_the_United_States"), "Wikipedia: Corporate tax in the U.S.", "President Biden and Kamala Harris (28% rate); the 15% minimum tax came from the Inflation Reduction Act"],
    corpFloor: [W("Corporate_tax_in_the_United_States"), "Wikipedia: Corporate tax in the U.S.", "ITEP; Americans for Tax Fairness; Sen. Elizabeth Warren"],
    payrollCap: [W("Social_Security_(United_States)"), "Wikipedia: Social Security (U.S.)", "Sen. Bernie Sanders (Social Security Expansion Act); Rep. John Larson (Social Security 2100 Act)"],
    tariffs: [W("Tariffs_in_the_second_Trump_administration"), "Wikipedia: Tariffs in the second Trump administration", "President Trump"],
    defense: [W("Military_budget_of_the_United_States"), "Wikipedia: U.S. military budget", "Cuts: Sen. Bernie Sanders, the Congressional Progressive Caucus, the Cato Institute. Increases: most Republicans and defense hawks"],
    irs: [W("Internal_Revenue_Service"), "Wikipedia: Internal Revenue Service", "The Biden administration and congressional Democrats (Inflation Reduction Act funding)"],
    medAdv: [W("Medicare_Advantage"), "Wikipedia: Medicare Advantage", "MedPAC, Congress's Medicare advisers; Sens. Bill Cassidy and Jeff Merkley (No UPCODE Act)"],
    carbon: [W("Carbon_tax"), "Wikipedia: Carbon tax", "Climate Leadership Council (the Baker–Shultz plan); Citizens' Climate Lobby"],
    incomeRates: [W("Income_tax_in_the_United_States"), "Wikipedia: Income tax in the U.S.", "Few politicians back raising every bracket; the 1990 and 1993 deficit deals raised top rates"],
    vat: [W("Value-added_tax"), "Wikipedia: Value-added tax", "Andrew Yang (2020 campaign); Sen. Ben Cardin (Progressive Consumption Tax Act); economist Michael Graetz"],
    partB: [W("Medicare_(United_States)"), "Wikipedia: Medicare (U.S.)", "Bipartisan deficit commissions such as Simpson–Bowles proposed shifting more Medicare costs to beneficiaries"],
    medicaidCap: [W("Medicaid"), "Wikipedia: Medicaid", "House Republicans (the 2017 American Health Care Act included per-enrollee caps)"],
    ssTaper: [W("Social_Security_debate_in_the_United_States"), "Wikipedia: Social Security debate", "Simpson–Bowles (slower benefit growth for higher earners); Republican Study Committee budgets"],
    fra: [W("Retirement_age"), "Wikipedia: Retirement age", "Republican Study Committee budgets; Chris Christie (2016 campaign, age 69)"],
    chainedCpi: [W("United_States_Chained_Consumer_Price_Index"), "Wikipedia: Chained CPI", "President Obama's FY2014 budget; the Simpson–Bowles commission"],
    wealthTax: [W("Wealth_tax"), "Wikipedia: Wealth tax", "Sen. Elizabeth Warren; Sen. Bernie Sanders; economists Emmanuel Saez and Gabriel Zucman"],
    billionaireMin: ["https://home.treasury.gov/news/press-releases/jy2169", "Treasury: FY2025 revenue proposals", "President Biden; Kamala Harris's 2024 campaign"],
    ftt: [W("Financial_transaction_tax"), "Wikipedia: Financial transaction tax", "Sen. Bernie Sanders and Rep. Barbara Lee (Inclusive Prosperity Act)"],
    spendRule: [W("Balanced_budget_amendment"), "Wikipedia: Balanced budget amendment (debt brakes)", "Switzerland and Germany (debt brakes), Sweden (spending ceiling); in the U.S., backers of a balanced-budget amendment and the 2011 'Cut, Cap and Balance' bill"],
    improper: ["https://www.gao.gov/improper-payments", "GAO: Improper payments", "GAO; both parties; the 2025 Department of Government Efficiency (DOGE)"],
  };
  for (const p of POLICIES) {
    const l = LEARN[p.id];
    if (l) { p.learn = { url: l[0], label: l[1] }; p.advocates = l[2]; }
  }

  function taperPhase(y, { start, years, curve }) {
    if (y < start) return 0;
    if (years <= 0) return 1;
    const t = Math.min(1, (y - start + 1) / years);
    if (curve === "ease-in") return t * t; // slow start, steep finish
    if (curve === "ease-out") return Math.sqrt(t); // fast start, gentle finish
    return t;
  }

  /** Default parameters for a policy (the setting CBO scored), switched off. */
  function policyDefaults(p) {
    const o = { on: false, start: p.start };
    for (const c of p.controls) o[c.key] = c.default;
    return o;
  }
  /** Flow for a policy's parameters, or zeros if switched off. */
  function policyFlow(p, params) {
    const full = { ...policyDefaults(p), ...params };
    return full.on ? p.flow(full) : zeros();
  }
  /** Flows split by Sankey bucket (most policies touch one bucket; IRS touches two). */
  function policyBucketFlows(p, params) {
    const full = { ...policyDefaults(p), ...params };
    if (!full.on) return {};
    return p.flows ? p.flows(full) : { [p.bucket]: p.flow(full) };
  }

  // Across-the-board % adjustments to whole buckets (no behavioral effects).
  // "Make your own fix": one slider per Sankey box (net interest is computed, not set).
  const ACROSS = [
    { id: "individual", side: "revenue", short: "Indiv. taxes", label: "Individual income taxes", growth: gdpGrowth },
    { id: "payroll", side: "revenue", short: "Payroll taxes", label: "Payroll taxes", growth: gdpGrowth },
    { id: "corporate", side: "revenue", short: "Corp. taxes", label: "Corporate income taxes", growth: gdpGrowth },
    { id: "customs", side: "revenue", short: "Tariffs", label: "Customs duties (tariffs)", growth: gdpGrowth },
    { id: "excise", side: "revenue", short: "Excise", label: "Excise taxes", growth: gdpGrowth },
    { id: "estate", side: "revenue", short: "Estate tax", label: "Estate & gift taxes", growth: gdpGrowth },
    { id: "misc", side: "revenue", short: "Misc. receipts", label: "Misc. (incl. Fed remittances)", growth: gdpGrowth },
    { id: "socsec", side: "outlay", short: "Social Security", label: "Social Security", growth: D.GROWTH.entitlements },
    { id: "medicare", side: "outlay", short: "Medicare", label: "Medicare", growth: D.GROWTH.entitlements },
    { id: "health", side: "outlay", short: "Medicaid & health", label: "Medicaid & health", growth: D.GROWTH.entitlements },
    { id: "defense", side: "outlay", short: "Defense", label: "National defense", growth: D.GROWTH.discretionary },
    { id: "income", side: "outlay", short: "Income security", label: "Income security (SNAP, UI, EITC…)", growth: gdpGrowth },
    { id: "veterans", side: "outlay", short: "Veterans", label: "Veterans", growth: D.GROWTH.veterans },
    { id: "other", side: "outlay", short: "Other spending", label: "Everything else (transport, education…)", growth: D.GROWTH.discretionary },
    { id: "intl", side: "outlay", short: "Int'l affairs", label: "International affairs", growth: D.GROWTH.discretionary },
  ];
  function acrossFlow(item, pct) {
    const base = bucketPath(fy(item.id), item.growth);
    const sign = item.side === "outlay" ? -1 : 1; // spending up = costs; revenue up = saves
    return base.map((b) => sign * (pct / 100) * b);
  }

  /** Evaluate a full plan. state = { policies: {id: params}, across: {id: pct}, tariffUpdate } */
  function evaluate(state) {
    settings.taxCurve = state.taxCurve !== false;
    settings.currentPolicy = state.currentPolicy !== false;
    const base = baseline({ tariffUpdate: state.tariffUpdate !== false, currentPolicy: state.currentPolicy !== false });
    const items = [];
    for (const p of POLICIES) {
      const flow = policyFlow(p, state.policies[p.id] || {});
      if (flow.some((x) => Math.abs(x) > 1e-9))
        items.push({ id: p.id, name: p.name, short: p.short, bucket: p.bucket, bucketFlows: policyBucketFlows(p, state.policies[p.id] || {}), ...compound(flow) });
    }
    for (const a of ACROSS) {
      const pct = (state.across || {})[a.id] || 0;
      if (pct) {
        const f = acrossFlow(a, pct);
        items.push({ id: "across-" + a.id, name: `${a.label} ${pct > 0 ? "+" : ""}${pct}%`, short: `${a.short} ${pct > 0 ? "+" : ""}${pct}%`, bucket: a.id, bucketFlows: { [a.id]: f }, ...compound(f) });
      }
    }
    const totalPrimary = zeros(), totalInterest = zeros(), totalDebtRed = zeros();
    for (const it of items) YEARS.forEach((_, i) => {
      totalPrimary[i] += it.primary[i];
      totalInterest[i] += it.interest[i];
      totalDebtRed[i] += it.debtReduction[i];
    });
    // Economic feedback (CBO rule): interest rates fall ~2 bp per point of lower debt/GDP (rise if higher).
    // Applied to the whole plan's debt, one year after the debt change, and compounded.
    if (state.feedback !== false && items.length) {
      const fb = zeros(), fbDebt = zeros();
      let extra = 0;
      YEARS.forEach((y, i) => {
        if (i > 0) {
          const red = totalDebtRed[i - 1] + extra; // lower debt at end of last year
          const dRate = (D.RATE_FEEDBACK_BP / 10000) * (red / base.gdp[i - 1]) * 100;
          const planPrev = base.debt[i - 1] - red;
          fb[i] = dRate * planPrev + extra * rate(y);
        }
        extra += fb[i];
        fbDebt[i] = extra;
      });
      if (fbDebt.some((x) => Math.abs(x) > 0.5)) {
        items.push({ id: "feedback", name: "Interest-rate feedback (CBO rule: 2 bp per point of debt/GDP)", short: "Rate feedback", bucket: "interest", bucketFlows: {}, primary: zeros(), interest: fb, debtReduction: fbDebt });
        YEARS.forEach((_, i) => { totalInterest[i] += fb[i]; totalDebtRed[i] += fbDebt[i]; });
      }
    }
    const planDeficit = base.deficit.map((d, i) => d - totalPrimary[i] - totalInterest[i]);
    const planDebt = base.debt.map((d, i) => d - totalDebtRed[i]);
    return { base, items, totalPrimary, totalInterest, totalDebtRed, planDeficit, planDebt };
  }

  // ---------------------------------------------------------------------------
  // "Grow out of it": CBO rule of thumb. Each 0.1 pt/yr of faster productivity growth lowers
  // 2027–2036 deficits by $317B (reaching $65B in 2036; these totals include interest effects),
  // and the economy is larger by (1 + Δ)^years. Applied linearly to larger changes, which is
  // an extrapolation of CBO's rule.
  // ---------------------------------------------------------------------------
  function growthScenario(deltaPts, planDebt) {
    const k = deltaPts / 0.1;
    const red = shape(D.GROWTH_RULE.perTenth * k, { ramp: 10 });
    let c = 0;
    const cum = red.map((x) => (c += x));
    const base = baseline();
    const debts = planDebt || base.debt;
    const gdpG = YEARS.map((y, i) => base.gdp[i] * Math.pow(1 + deltaPts / 100, y - 2026));
    // CBO's rule of thumb covers 2027–2036 only, so this scenario stops there.
    return {
      deficitReduction: red.slice(0, WIN),
      debtPct: debts.slice(0, WIN).map((d, i) => ((d - cum[i]) / gdpG[i]) * 100),
      basePct: debts.slice(0, WIN).map((d, i) => (d / base.gdp[i]) * 100),
    };
  }
  /** Extra growth (pts/yr) needed for 2036 debt/GDP to equal FY2026's, given a debt path. */
  function growthToStabilize(planDebt) {
    const target = (D.DEBT_HISTORY[2026] / D.GDP_2026) * 100;
    let lo = 0, hi = 6;
    const at = (d) => growthScenario(d, planDebt).debtPct[WIN - 1];
    if (at(0) <= target) return 0;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(mid) > target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // ---------------------------------------------------------------------------
  // Interest-rate shock: CBO rule of thumb, rates 0.1 pt higher than projected add about $379B
  // to 2027–2036 deficits (via Higgins Strategy's summary of CBO). Effects build as debt rolls over;
  // scaled linearly for bigger shocks (an extrapolation).
  // ---------------------------------------------------------------------------
  function rateScenario(deltaPts, planDebt) {
    const add = shape(D.RATE_RULE.perTenth * (deltaPts / 0.1), { ramp: 3 });
    let c = 0;
    const cum = add.map((x) => (c += x));
    const base = baseline();
    const debts = planDebt || base.debt;
    return {
      extraDeficit: add.slice(0, WIN),
      debtPct: debts.slice(0, WIN).map((d, i) => ((d + cum[i]) / base.gdp[i]) * 100),
      basePct: debts.slice(0, WIN).map((d, i) => (d / base.gdp[i]) * 100),
      // 2036 net interest as a share of revenue (CBO: $2.1T on $8.3T revenue in the baseline)
      interestShare2036: ((D.RATE_RULE.interest2036 + add[WIN - 1]) / D.RATE_RULE.revenue2036) * 100,
    };
  }

  root.BudgetModel = {
    WIN, WIN_END, sum10, LONG_SEGMENTS, RATE_2056, gdpGrowthLong, settings, taxCurve, rateScenario, growthScenario, growthToStabilize,
    YEARS, gdp, rate, gdpGrowth, WINDOW_SHIFT, shape, delay, phaseIn, compound, baseline, evaluate,
    POLICIES, ACROSS, acrossFlow, taperPhase, policyDefaults, policyFlow, policyBucketFlows, sum, fy, bucketPath, B,
  };
})(typeof window !== "undefined" ? window : globalThis);
