/*
 * Every number in this file is either copied from a cited source or derived
 * from cited numbers by the arithmetic shown next to it. Dollar amounts are
 * in billions of nominal dollars unless noted. Fiscal years (Oct–Sep).
 */
(function (root) {
  const SOURCES = {
    mts: {
      label: "U.S. Treasury, Monthly Treasury Statement for September 2026 (FY2026 final), Table 9",
      url: "https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_202609.pdf",
    },
    dtp: {
      label: "U.S. Treasury, Debt to the Penny: debt held by the public, last record of each September",
      url: "https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/debt-to-the-penny",
    },
    cboMbr: {
      label: "CBO, Monthly Budget Review: Summary for Fiscal Year 2026 (Nov 2026)",
      url: "https://www.cbo.gov/publication/61986",
    },
    cboOutlook: {
      label: "CBO, The Budget and Economic Outlook: 2026 to 2036 (Feb 2026)",
      url: "https://www.cbo.gov/publication/61882",
    },
    crfbOutlook: {
      label: "CRFB, Analysis of CBO's February 2026 Budget and Economic Outlook (deficit-by-year figures 2 and 3)",
      url: "https://www.crfb.org/papers/cbos-february-2026-budget-and-economic-outlook",
    },
    houseBudget: {
      label: "House Budget Committee, summary of CBO's February 2026 baseline",
      url: "https://budget.house.gov/imo/media/doc/cbo_baseline_february_2026.pdf",
    },
    cboTariff: {
      label: "CBO, Updated Budgetary Projections of Tariffs as of July 31, 2026",
      url: "https://www.cbo.gov/publication/62704",
    },
    cboOptions2026: {
      label: "CBO, Options for Reducing the Deficit: 2027 to 2036 (Dec 2026)",
      url: "https://www.cbo.gov/publication/62259",
    },
    cboOptions2024: {
      label: "CBO, Options for Reducing the Deficit: 2025 to 2034 (Dec 2024)",
      url: "https://www.cbo.gov/system/files/2024-12/60557-budget-options.pdf",
    },
    ntu: {
      label: "NTU Foundation, summary of CBO's 2027–2036 budget options (Dec 2026)",
      url: "https://www.ntu.org/foundation/detail/cbos-new-budget-options-report-shows-where-congress-can-reduce-spending",
    },
    jtn: {
      label: "The Center Square, CBO's five Social Security options (Dec 2026)",
      url: "https://justthenews.com/nation/states/center-square/cbo-five-social-security-options-only-tax-hike-delays-2032-benefit-cut",
    },
    kff: {
      label: "KFF Health Tracking Poll, Feb 2025: public views on foreign aid",
      url: "https://www.kff.org/global-health-policy/poll-finding/kff-health-tracking-poll-february-2025-the-publics-views-on-global-health-and-usaid/",
    },
    itep: {
      label: "ITEP, Corporate Tax Avoidance in the First Five Years of the Trump Tax Law (Feb 2024)",
      url: "https://itep.org/corporate-tax-avoidance-trump-tax-law/",
    },
    itepTable: {
      label: "ITEP company table: Effective Federal Corporate Income Tax Rates of Corporations, 2018–2022",
      url: "https://itep.org/wp-content/uploads/Effective-Federal-Corporate-Income-Tax-Rates-of-Corporations-2018-2022-in-Alphabetical-Order.pdf",
    },
    irsGap: {
      label: "IRS, 2022 tax gap projections (Oct 2024); CRFB summary",
      url: "https://www.crfb.org/blogs/irs-estimates-606-billion-tax-gap-2022",
    },
    bpcIrs: {
      label: "Bipartisan Policy Center, The State of IRS Funding in 2026",
      url: "https://bipartisanpolicy.org/explainer/the-state-of-irs-funding-in-2026/",
    },
    cboRules: {
      label: "CBO, How Changes in Economic Conditions Might Affect the Federal Budget: 2026 to 2036 (rules of thumb, Apr 2026)",
      url: "https://www.cbo.gov/publication/62257",
    },
    acalinBall: {
      label: "Acalin & Ball, Did the U.S. Really Grow Out of Its World War II Debt? (IMF WP 2024/005)",
      url: "https://www.imf.org/en/publications/wp/issues/2024/01/12/did-the-u-s-542865",
    },
    gaoImproper: {
      label: "GAO, Improper payments rose to an estimated $186 billion in FY2025",
      url: "https://www.gao.gov/press-release/gao-reports-improper-payments-rose-estimated-186-billion-across-federal-government-fiscal-year-2025",
    },
    crsForeign: {
      label: "CRS, Foreign Holdings of Federal Debt (RS22331, Apr 2026)",
      url: "https://www.everycrsreport.com/reports/RS22331.html",
    },
    pwbmWealth: {
      label: "Penn Wharton Budget Model, Budgetary Effects of Sen. Warren's Wealth Tax (2021)",
      url: "https://budgetmodel.wharton.upenn.edu/p/2021-03-15-conventional-budgetary-effects-of-senator-elizabeth-warrens-wealth-tax-legislation/",
    },
    warrenWealth: {
      label: "Sen. Warren, Ultra-Millionaire Tax Act (2021) with Saez–Zucman estimate",
      url: "https://www.warren.senate.gov/newsroom/press-releases/senator-warren-unveils-proposal-to-tax-wealth-of-ultra-rich-americans",
    },
    oecdWealth: {
      label: "OECD, The Role and Design of Net Wealth Taxes in the OECD (2018)",
      url: "https://www.oecd.org/tax/the-role-and-design-of-net-wealth-taxes-in-the-oecd-9789264290303-en.htm",
    },
    treasuryBMT: {
      label: "U.S. Treasury, FY2025 Revenue Proposals (Greenbook): billionaire minimum income tax",
      url: "https://home.treasury.gov/news/press-releases/jy2169",
    },
    canadaIfG: {
      label: "Institute for Government, Program Review: The Government of Canada's 1994–99 expenditure cuts",
      url: "https://www.instituteforgovernment.org.uk/sites/default/files/publications/Program%20Review.pdf",
    },
    canadaFraser: {
      label: "Fraser Institute, The Budget that Changed Canada (2020)",
      url: "https://www.fraserinstitute.org/sites/default/files/budget-that-changed-canada.pdf",
    },
    swissSweden: {
      label: "Coming Back from the Brink (Springer, 2025): Sweden and Switzerland fiscal rules",
      url: "https://link.springer.com/chapter/10.1007/978-3-031-91938-1_3",
    },
    higgins: {
      label: "Higgins Strategy, The Interest Bill (summarizing CBO's rules of thumb)",
      url: "https://higginsstrategy.com/studies/the-interest-bill/",
    },
    ticHolders: {
      label: "U.S. Treasury, TIC: Major Foreign Holders of Treasury Securities",
      url: "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.html",
    },
    crfbAlt: {
      label: "CRFB, Debt Could Reach 131% of GDP Under an Alternative Scenario (2026)",
      url: "https://www.crfb.org/blogs/debt-could-reach-131-gdp-under-alternative-scenario",
    },
    crfbObbba: {
      label: "CRFB, What's In the One Big Beautiful Bill Act? (expiring provisions)",
      url: "https://www.crfb.org/blogs/whats-one-big-beautiful-bill-act",
    },
    crfbLtbo: {
      label: "CRFB, Debt Rises to 175% of GDP Under CBO's Long-Term Outlook (Mar 2026)",
      url: "https://www.crfb.org/blogs/debt-rises-175-gdp-under-cbos-long-term-outlook",
    },
    cboRates: {
      label: "CBO, Federal Debt and Interest Rates (working paper: 2–3 bp per point of debt/GDP)",
      url: "https://www.cbo.gov/system/files/2019-03/55018-Debt%20Rates%20WP.pdf",
    },
    eti: {
      label: "Saez, Slemrod & Giertz, The Elasticity of Taxable Income (Journal of Economic Literature, 2012)",
      url: "https://www.aeaweb.org/articles?id=10.1257/jel.50.1.3",
    },
    cboIran: {
      label: "CBO, Estimating the Cost of Combat Operations Against Iran (2026)",
      url: "https://www.cbo.gov/publication/62756",
    },
    wikiIran: { label: "Wikipedia, 2026 Iran war (Pentagon cost estimate)", url: "https://en.wikipedia.org/wiki/2026_Iran_war" },
    cboGolden: {
      label: "CBO, Potential Costs of a National Missile Defense System (May 2026)",
      url: "https://www.cbo.gov/publication/62379",
    },
    asce: {
      label: "ASCE, 2025 Report Card for America's Infrastructure: investment gap",
      url: "https://infrastructurereportcard.org/wp-content/uploads/2025/03/Investment-Pays.pdf",
    },
    gaoIT: {
      label: "GAO-25-107795, Federal IT: $100B+ a year, ~80% on operating existing systems",
      url: "https://www.gao.gov/products/gao-25-107795",
    },
    goldmanAI: {
      label: "Goldman Sachs, Global AI investment forecast to exceed $1 trillion in 2026",
      url: "https://www.goldmansachs.com/insights/articles/global-investment-is-forecast-to-exceed-1-trillion-in-2026",
    },
    crfbCovid: { label: "CRFB, Breaking Down $3.4 Trillion in COVID Relief", url: "https://www.crfb.org/blogs/breaking-down-3-4-trillion-covid-relief" },
    crsKatrina: { label: "CRS RS22239, Emergency Supplemental Appropriations for Hurricane Katrina Relief", url: "https://www.everycrsreport.com/reports/RS22239.html" },
    cboTarp: { label: "CBO, Final Report on the Troubled Asset Relief Program ($31B net cost)", url: "https://cbo.gov/publication/59919" },
    cboHist: { label: "CBO, Historical Budget Data (deficits as % of GDP)", url: "https://www.cbo.gov/data/budget-economic-data#2" },
    bpcRules: {
      label: "Bipartisan Policy Center, Fiscal Rules: International Strategies for Managing Debt and Deficits",
      url: "https://bipartisanpolicy.org/issue-brief/fiscal-rules-international-strategies-for-managing-government-debt-and-deficits/",
    },
    crfbIrs: {
      label: "CRFB, CBO Estimates $120 Billion from IRS Funding Boost (2021)",
      url: "https://www.crfb.org/blogs/cbo-estimates-120-billion-irs-funding-boost",
    },
  };

  // ---- Corporate effective tax rates (ITEP, from SEC filings, 2018–2022) ----
  // 342 consistently profitable large companies. Totals from ITEP's report; rows copied from ITEP's
  // company table ($ millions), the 20 largest by five-year U.S. pretax profit.
  const CORP_ITEP = {
    companies: 342,
    profit: 3989440, // $M, five-year U.S. pretax profit
    tax: 562288, // $M, five-year current federal income tax
    rate: 14.1, // %
    gapAt21: 275480, // $M: 21% of profits minus tax paid ("tax subsidies")
    zeroOneYear: 109, // companies paying $0 or less in at least one year
    zeroAllYears: 23, // paid $0 or less over all five years despite profits every year
    shareOfCollections: 0.4, // their tax = 40% of federal corporate income tax collections, 2018–2022
    top20: [
      ["J.P. Morgan Chase & Co.", 176464.5, 20368.0, 11.5, 16.0],
      ["Microsoft", 169280.0, 33378.0, 19.7, 27.6],
      ["Apple", 159021.0, 24136.0, 15.2, 12.0],
      ["Bank of America", 138911.0, 5277.0, 3.8, 4.1],
      ["Verizon Communications", 111872.8, 9818.0, 8.8, 10.2],
      ["Meta", 105547.2, 20430.0, 19.4, 24.6],
      ["AT&T", 96279.5, 2536.0, 2.6, 3.1],
      ["Comcast", 84286.0, 13315.0, 15.8, 21.9],
      ["Walmart", 83420.0, 13478.0, 16.2, 11.7],
      ["Home Depot", 80891.0, 16373.0, 20.2, 19.5],
      ["Morgan Stanley", 48957.0, 8272.0, 16.9, 28.2],
      ["Procter & Gamble", 48686.4, 8212.0, 16.9, 19.6],
      ["Visa", 48482.0, 8947.0, 18.5, 19.0],
      ["CVS Health", 45622.0, 11633.0, 25.5, 26.2],
      ["Capital One Financial", 43677.2, 7391.0, 16.9, 21.1],
      ["Cisco Systems", 42918.0, 7842.9, 18.3, 16.8],
      ["U.S. Bancorp", 39895.0, 6164.0, 15.5, 17.5],
      ["United Parcel Service", 39101.1, 4892.0, 12.5, 18.0],
      ["Union Pacific", 38531.0, 6081.0, 15.8, 16.8],
      ["Walt Disney", 38437.9, 2979.0, 7.8, 8.1],
    ].map(([name, profit, tax, rate5, rate22]) => ({ name, profit, tax, rate5, rate22 })),
  };

  // ---- "Grow out of it": CBO rule of thumb (Apr 2026) ----
  // Productivity growth 0.1 pt/yr faster than CBO's baseline: 2027–2036 deficits $317B smaller,
  // with the annual effect reaching $65B in 2036 (CBO says the effect is roughly symmetric).
  // CBO's baseline real GDP growth: 1.8%/yr after 2026.
  const GROWTH_RULE = { perTenth: 317, perTenth2036: 65, baselineRealGrowth: 1.8 };

  // ---- Interest-rate shock: CBO rule of thumb (Apr 2026), as summarized by Higgins Strategy ----
  // Rates 0.1 pt higher than CBO projects: 2027–2036 deficits about $379B larger.
  // 2036 baseline: net interest $2.1T, revenue $8.3T (CBO via CRFB) -> 25%; House Budget summary: 26%.
  const RATE_RULE = { perTenth: 379, interest2036: 2100, revenue2036: 8300 };

  // ---- CBO Long-Term Budget Outlook: 2026 to 2056 (Mar 2026), via CRFB ----
  // Debt held by the public, % of GDP: 120 (2036, Feb baseline), 129 (2040), 144 (2046), 175 (2056).
  // 2056: deficit $8.7T = 9.1% of GDP (-> GDP ≈ $95.6T); net interest 6.9% of GDP.
  const LONG = {
    debtPct: { 2036: 120, 2040: 129, 2046: 144, 2056: 175 },
    gdp2056: 8700 / 0.091,
    deficit2056: 8700,
    deficit2056Pct: 9.1,
    interest2056Pct: 6.9,
  };

  // ---- Current-policy adjustment (default on) ----
  // CRFB: making OBBBA's temporary provisions permanent adds $1.9T to primary deficits through 2036,
  // about $290B in FY2036 alone. Most provisions expire after 2028 (tips, overtime, seniors, car loans)
  // or 2029 (SALT cap reverts to $10K in 2030), so the cost starts in FY2029 and ramps to $290B:
  // 185 + 200 + … + 290 = 1,900.
  const CURRENT_POLICY = { 2029: 185, 2030: 200, 2031: 215, 2032: 230, 2033: 245, 2034: 260, 2035: 275, 2036: 290 };

  // ---- Economic feedback: CBO rule, interest rates move 2 bp per point of debt/GDP (CBO uses 2; range 2–3) ----
  const RATE_FEEDBACK_BP = 2;

  // ---- Diminishing returns on bigger tax increases (elasticity of taxable income, assumed) ----
  // Literature range for the ETI is roughly 0.12–0.40 (Saez, Slemrod & Giertz 2012). tau0 = starting rate.
  const TAX_CURVE = {
    incomeRates: { tau0: 0.24, eps: 0.25 },
    corp: { tau0: 0.21, eps: 0.3 },
    capGains: { tau0: 0.238, eps: 0.7 },
    vat: { tau0: 0.0, eps: 0.1 },
  };

  // ---- Historical shocks (for scale) ----
  // Deficit as % of GDP: FY2007 1.1, FY2008 3.1, FY2009 9.8, FY2010 8.6, FY2011 8.4, FY2012 6.7, FY2013 4.1;
  // FY2019 4.6, FY2020 14.7, FY2021 12.1, FY2022 5.4 (CBO historical data). Shock patterns below are the
  // increases over the pre-shock year, in % of GDP, applied from the chosen start year.
  const SHOCKS = {
    mild: { label: "Mild recession (2001-style)", pattern: [1.0, 2.0, 1.5, 0.5] },
    severe: { label: "Severe recession (2008-style, incl. response)", pattern: [2.0, 8.7, 7.5, 7.3, 5.6, 3.0] },
    pandemic: { label: "Pandemic (2020-style)", pattern: [10.1, 7.5, 0.8] },
    aiBust: { label: "AI bust + bailout (this site's hypothetical)", pattern: [2.5, 5.5, 4.0, 2.5, 1.0] },
  };

  // ---- IRS enforcement ----
  const IRS = {
    grossGap2022: 696, // $B, IRS projection for tax year 2022
    netGap2022: 606, // $B, after enforcement and late payments
    roiNewFunding: 2.5, // CBO's average return on additional enforcement funding (CRFB 2021)
    roiBenchmark: 6.4, // CBO benchmark return on enforcement spending (BPC 2026)
    // CBO: $35B rescission of IRS mandatory funding reduces revenue $89B over 10 years (BPC) -> 2.54
    rescission: { cut: 35, revenueLost: 89 },
  };

  // ---- FY2026 actuals (Treasury MTS Table 9, $ millions -> $ billions) ----
  const FY2026 = {
    source: "mts",
    receipts: [
      { id: "individual", short: "Individual income", label: "Individual income taxes", value: 2845.527 },
      // Social insurance = employment & general retirement 1,754,273 + unemployment 49,090 + other retirement 8,431
      { id: "payroll", short: "Payroll taxes", label: "Payroll (social insurance) taxes", value: 1754.273 + 49.09 + 8.431 },
      { id: "corporate", short: "Corporate", label: "Corporate income taxes", value: 381.415 },
      { id: "customs", short: "Tariffs", label: "Customs duties (tariffs)", value: 173.219 },
      { id: "excise", short: "Excise", label: "Excise taxes", value: 105.995 },
      { id: "estate", short: "Estate & gift", label: "Estate & gift taxes", value: 38.72 },
      { id: "misc", short: "Misc.", label: "Misc. (incl. Fed remittances)", value: 46.657 },
    ],
    receiptsTotal: 5403.327,
    outlays: [
      { id: "socsec", short: "Social Security", label: "Social Security", value: 1667.097 },
      { id: "medicare", label: "Medicare", value: 1072.626 },
      { id: "interest", label: "Net interest", value: 1051.754 },
      { id: "health", short: "Medicaid & health", label: "Health (Medicaid, ACA, etc.)", value: 1025.587 },
      { id: "defense", label: "National defense", value: 965.16 },
      { id: "income", label: "Income security", value: 694.224 },
      { id: "veterans", label: "Veterans", value: 416.204 },
      { id: "intl", short: "Int’l affairs", label: "International affairs", value: 48.015 },
      // Sum of the remaining Table 9 functions: science 39.877, energy 20.971, natural resources 57.098,
      // agriculture 52.566, commerce & housing credit -15.465, transportation 142.864, community dev 62.43,
      // education/training 107.551, justice 109.915, general government 32.343,
      // undistributed offsetting receipts -155.019
      {
        id: "other", short: "Everything else", label: "Everything else (transport, education, justice, science…)",
        value: 39.877 + 20.971 + 57.098 + 52.566 - 15.465 + 142.864 + 62.43 + 107.551 + 109.915 + 32.343 - 155.019,
      },
    ],
    outlaysTotal: 7395.8,
    deficit: 7395.8 - 5403.327, // 1,992.473 (matches MTS Table 2 reconciliation line)
  };

  // ---- Debt held by the public, end of fiscal year, $B (Treasury Debt to the Penny) ----
  const DEBT_HISTORY = {
    2000: 3405, 2001: 3339, 2002: 3553, 2003: 3924, 2004: 4307, 2005: 4601, 2006: 4843,
    2007: 5049, 2008: 5809, 2009: 7552, 2010: 9023, 2011: 10127, 2012: 11270, 2013: 11976,
    2014: 12785, 2015: 13124, 2016: 14173, 2017: 14673, 2018: 15761, 2019: 16809,
    2020: 21019, 2021: 22283, 2022: 24299, 2023: 26330, 2024: 28307, 2025: 30278, 2026: 32425,
  };

  // ---- CBO February 2026 baseline ----
  // Deficits as % of GDP by fiscal year (CRFB fig. 3, reproducing CBO).
  const BASELINE_DEFICIT_PCT = {
    2026: 5.8, 2027: 5.7, 2028: 6.0, 2029: 5.6, 2030: 5.9, 2031: 5.9,
    2032: 6.1, 2033: 6.7, 2034: 6.5, 2035: 6.2, 2036: 6.7,
  };
  // Nominal GDP anchors (House Budget Committee summary of the same CBO report):
  //   2026: gross debt $38.6T = 123.1% of GDP  -> GDP = 38,600 / 1.231 = $31,357B
  //   2036: gross debt $63.7T = 136.4% of GDP  -> GDP = 63,700 / 1.364 = $46,701B
  // Years in between use the constant growth rate implied by the two anchors (~4.07%/yr).
  const GDP_2026 = 38600 / 1.231;
  const GDP_2036 = 63700 / 1.364;

  // Effective interest rate on debt held by the public (CBO/CRFB):
  //   2026: net interest $1.0T on end-2025 debt $30.3T  -> 3.30%
  //   2036: net interest $2.1T on end-2035 debt ≈ $56T − $3.1T deficit ≈ $52.9T -> 3.97%
  // Linearly interpolated between. Used to compound the interest effect of policy changes.
  const RATE_2026 = 1000 / 30278;
  const RATE_2036 = 2100 / 52900;

  // Growth rates used to project individual budget buckets forward from FY2026 actuals.
  const GROWTH = {
    // Social Security + health care: $3.4T (2025) -> $5.9T (2036), CRFB/CBO  -> (5.9/3.4)^(1/11)
    entitlements: Math.pow(5.9 / 3.4, 1 / 11),
    // Veterans mandatory: $251B (2025) -> $491B (2036), CRFB/CBO
    veterans: Math.pow(491 / 251, 1 / 11),
    // Discretionary programs grow with inflation in CBO baselines; CPI averages 2.3%/yr (House Budget summary)
    discretionary: 1.023,
  };

  // CBO tariff update: trade-policy changes through July 31, 2026 (mainly the Supreme Court
  // striking IEEPA tariffs) raise 2027–2036 deficits by $0.9T: $0.7T primary + $0.2T debt service.
  const TARIFF_UPDATE_PRIMARY = 700;
  const TARIFF_UPDATE_INTEREST = 200;

  root.BUDGET_DATA = {
    SOURCES, FY2026, DEBT_HISTORY, BASELINE_DEFICIT_PCT, CORP_ITEP, IRS, GROWTH_RULE, RATE_RULE, CURRENT_POLICY, RATE_FEEDBACK_BP, TAX_CURVE, SHOCKS, LONG,
    GDP_2026, GDP_2036, RATE_2026, RATE_2036, GROWTH, TARIFF_UPDATE_PRIMARY, TARIFF_UPDATE_INTEREST,
    FIRST_YEAR: 2027, LAST_YEAR: 2056,
    // Checkpoints used by the self-test (tests/check.js)
    CHECKS: {
      cboDeficits2026to2035: 23143, // CRFB fig. 7, "Deficit in February 2026 Baseline"
      cboDebt2036Pct: 120,
      cboTariffUpdateTotal: 900,
      cboTariffUpdateInterest: 200,
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
