/* UI layer: controls, Sankey, debt chart, overview chart, table. Math lives in model.js. */
if (location.search.includes("debug")) {
  window.addEventListener("error", (e) => {
    const pre = document.createElement("pre");
    pre.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99;background:#fee;color:#900;padding:8px;font-size:14px;white-space:pre-wrap";
    pre.textContent = `${e.message}\n${e.filename}:${e.lineno}:${e.colno}\n${e.error && e.error.stack}`;
    document.body.appendChild(pre);
  });
}
(function () {
  const D = window.BUDGET_DATA, M = window.BudgetModel;
  const YEARS = M.YEARS;
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ state
  const defaults = () => ({
    horizon: 2056,
    currentPolicy: true, feedback: true, taxCurve: true,
    policies: Object.fromEntries(M.POLICIES.map((p) => [p.id, M.policyDefaults(p)])),
    across: Object.fromEntries(M.ACROSS.map((a) => [a.id, 0])),
  });
  let state = loadState();

  function loadState() {
    const s = defaults();
    try {
      if (location.hash.length > 1) {
        const parsed = JSON.parse(decodeURIComponent(atob(location.hash.slice(1))));
        if (parsed.horizon) s.horizon = parsed.horizon;
        for (const k of ["currentPolicy", "feedback", "taxCurve"]) if (typeof parsed[k] === "boolean") s[k] = parsed[k];
        for (const [id, v] of Object.entries(parsed.policies || {}))
          if (s.policies[id] && v && typeof v === "object") Object.assign(s.policies[id], v);
        Object.assign(s.across, parsed.across || {});
      }
    } catch (e) { /* ignore malformed links */ }
    return s;
  }
  function saveState() {
    try { history.replaceState(null, "", "#" + btoa(encodeURIComponent(JSON.stringify(state)))); } catch (e) {}
  }

  // ------------------------------------------------------------------ format
  const fmtB = (b, { sign = false } = {}) => {
    const s = sign ? (b > 0.05 ? "+" : b < -0.05 ? "−" : "") : b < 0 ? "−" : "";
    const a = Math.abs(b);
    if (a >= 1000) return `${s}$${(a / 1000).toFixed(a >= 10000 ? 1 : 2)}T`;
    if (a >= 10) return `${s}$${Math.round(a)}B`;
    return `${s}$${a.toFixed(1)}B`;
  };
  const pct = (x, d = 1) => `${x.toFixed(d)}%`;
  const idx = (y) => y - YEARS[0];
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const popInfo = {
    popular: { label: "Polls well", var: "--pop" },
    mixed: { label: "Split / partisan", var: "--mixed" },
    unpopular: { label: "Polls badly", var: "--unpop" },
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ------------------------------------------------------------------ idea cards
  /** Reference size for each idea: CBO's 10-year score, or this site's estimate at the card's default
   *  setting where CBO has none (marked *). Fixed, so the ordering doesn't jump while you slide. */
  function refRows() {
    return M.POLICIES.filter((p) => p.kind !== "shock").map((p) => p.scored
      ? { p, v: p.scored.value, est: false, setting: p.scored.setting }
      : { p, v: M.sum10(M.policyFlow(p, { on: true })), est: true, setting: "this site's estimate at the default setting" })
      .sort((a, b) => b.v - a.v);
  }
  const policyById = Object.fromEntries(M.POLICIES.map((p) => [p.id, p]));

  function srcLink(key) {
    const s = D.SOURCES[key];
    return `<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label.split(",")[0])}</a>`;
  }

  function buildCards() {
    const root = $("ideas");
    root.innerHTML = "";
    const sec = document.createElement("section");
    sec.className = "group";
    sec.innerHTML = `<h2>All proposed fixes, card by card</h2>
      <p>Sorted by 10-year size, the same order as the chart above. The colored tag shows how each idea polls: big savings mostly come from ideas that poll badly.</p>
      <div class="cards"></div>`;
    const cards = sec.querySelector(".cards");
    refRows().forEach((row, i) => cards.appendChild(buildCard(row.p, i + 1, row)));
    root.appendChild(sec);
    const sh = $("shocks");
    sh.innerHTML = "";
    for (const p of M.POLICIES.filter((x) => x.kind === "shock")) sh.appendChild(buildCard(p, 0, null));
  }

  function fmtCtl(c, v) {
    if (c.fmt) return c.fmt(v);
    return `${v}${c.unit || ""}`;
  }

  function buildCard(p, rank, row) {
    const el = document.createElement("article");
    el.className = "card";
    el.id = "card-" + p.id;
    const pi = popInfo[p.popularity];
    let cite;
    if (p.scored) {
      cite = `CBO: ${fmtB(p.scored.value)}${p.scored.note ? " " + p.scored.note : ""} over 2027–2036 (${esc(p.scored.setting)})${p.scored.shifted ? ", window-shifted" : ""}. ${srcLink(p.scored.source)}`;
      if (p.scored.extra) cite += ` · ${srcLink(p.scored.extra)}`;
    } else if (p.id === "corpFloor") {
      cite = "Model estimate: ITEP's gap (49% more tax at 21%) applied to FY2026 corporate receipts ($381B), grown with GDP. Not a CBO score.";
    } else if (p.kind === "shock") {
      cite = "Sources";
    } else if (p.id === "spendRule") {
      cite = "Model estimate: FY2026 non-interest outlays ($6,344B) grown with GDP, then grown the chosen amount slower each year. Not a CBO score.";
    } else if (p.id === "improper") {
      cite = "Model estimate: GAO's $153B of FY2025 overpayments, grown with GDP, times the share you choose to stop (phased in over 3 years). Not a CBO score.";
    } else {
      cite = "Baseline: FY2026 Social Security outlays ($1,667B), growing at CBO's projected rate.";
    }
    const links = (p.extraSources || []).map(srcLink);
    if (p.kind !== "shock") links.push(srcLink("mts"));
    cite += (p.kind === "shock" ? ": " : " · ") + links.join(" · ");

    const startMin = p.minStart || p.start;
    const startOpts = [];
    for (let y = startMin; y <= 2035; y++) startOpts.push(`<option value="${y}">FY${y}${y === p.start && p.kind !== "shock" ? " (CBO)" : ""}</option>`);

    el.innerHTML = `
      <div class="card-head">
        <div>
          <div class="chip">${p.kind === "shock" ? `<i style="background:var(--cost-1)"></i>Stress test: adds to the debt` : `<span class="rank">#${rank}</span><i style="background:var(${pi.var})"></i>${pi.label} · ${fmtB(row.v)}${row.est ? "*" : ""} over 10 yrs`}</div>
          <h3>${esc(p.name)}</h3>
        </div>
        <label class="onoff"><input type="checkbox" data-on><span class="track"></span><span class="onoff-lbl">Off</span></label>
      </div>
      <div class="card-body">
        <div>
          <p class="blurb">${esc(p.blurb)}</p>
          ${p.advocates ? `<p class="advocates"><b>Championed by:</b> ${esc(p.advocates)}</p>` : ""}
          ${p.learn ? `<p class="learn"><a href="${p.learn.url}" target="_blank" rel="noopener">Learn more: ${esc(p.learn.label)} ↗</a></p>` : ""}
          <ul class="context">${p.context.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
        </div>
        <div>
          <div class="ctl-list">
            ${p.controls.map((c) => ctlHtml(c)).join("")}
            ${p.noStart ? "" : `<span>Start in</span><select data-k="start" aria-label="Start year">${startOpts.join("")}</select>`}
          </div>
          ${p.presets ? `<div class="presets">${p.presets.map((pr, i) => `<button type="button" class="btn btn-small" data-preset="${i}">Preset: ${esc(pr.label)}</button>`).join("")}</div>` : ""}
          <div class="mini" aria-hidden="true"></div>
          <div class="effect" aria-live="polite"></div>
        </div>
      </div>
      ${p.deepDive === "corp" ? corpDeepDiveHtml() : ""}
      <div class="card-foot"><div class="cite">${cite}</div><a href="#overview" class="backlink">↑ All ideas</a></div>`;

    // Wire controls
    const params = state.policies[p.id];
    const onInput = el.querySelector("[data-on]");
    onInput.addEventListener("change", () => { params.on = onInput.checked; syncCard(p); update(); });
    el.querySelectorAll("[data-k]").forEach((inp) => {
      const k = inp.dataset.k;
      const c = p.controls.find((x) => x.key === k);
      const isNum = !c || c.type === "range" || (c.options && typeof c.options[0].value === "number");
      inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
        params[k] = isNum ? +inp.value : inp.value;
        params.on = true; // adjusting a control switches the idea on
        syncCard(p); update();
      });
    });
    el.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => {
      Object.assign(params, p.presets[+b.dataset.preset].values, { on: true });
      syncCard(p); update();
    }));
    el.querySelector(".backlink").addEventListener("click", (e) => { e.preventDefault(); scrollToEl($("overview")); });
    wireDeepDive(el);
    return el;
  }

  // ------------------------------------------------------------------ corporate deep dive
  function corpDeepDiveHtml() {
    const C = D.CORP_ITEP;
    const top = C.top20;
    const topProfit = M.sum(top.map((c) => c.profit)), topTax = M.sum(top.map((c) => c.tax));
    const topExtra = 0.21 * topProfit - topTax;
    const fmtM = (m) => fmtB(m / 1000);
    return `
      <details class="deep" open>
        <summary>Deep dive: what the 20 most profitable U.S. companies actually paid</summary>
        <div class="deep-stats">
          <div><b>${C.rate}%</b><span>average federal rate paid, 342 big profitable companies, 2018–2022</span></div>
          <div><b>${fmtM(C.gapAt21)}</b><span>more they'd have paid at a full 21% over five years (≈${fmtM(C.gapAt21 / 5)}/yr)</span></div>
          <div><b>${C.zeroOneYear}</b><span>paid $0 or less in at least one year; ${C.zeroAllYears} paid $0 over all five</span></div>
          <div><b>${fmtM(topExtra)}</b><span>more from just these 20 companies at 21% (${((topTax / topProfit) * 100).toFixed(1)}% paid on ${fmtM(topProfit)} of profit)</span></div>
        </div>
        <div class="deep-tabs" role="group" aria-label="Rate period">
          <button type="button" data-period="rate5" class="on">2018–2022 average</button>
          <button type="button" data-period="rate22">2022 only</button>
        </div>
        <div class="deep-chart"></div>
        <p class="sub">Federal income tax paid as a share of U.S. pretax profit, from SEC filings. Sorted by five-year U.S. profit; the dashed line is the 21% statutory rate. "Extra at 21%" = 21% of five-year profit minus tax paid.
        Amazon, Tesla, Berkshire Hathaway and others are not in ITEP's sample: they had a loss year or missing data.
        Source: ${srcLink("itepTable")}.</p>
      </details>`;
  }

  function renderCorpChart(card, period) {
    const node = card.querySelector(".deep-chart");
    if (!node) return;
    const rows = D.CORP_ITEP.top20;
    const W = Math.max(320, Math.floor(node.clientWidth) || 600);
    const narrow = W < 560;
    const rowH = narrow ? 34 : 22, m = { t: 18, r: 136, b: 20, l: narrow ? 4 : 170 };
    const H = m.t + m.b + rows.length * rowH;
    const maxR = Math.max(28, d3.max(rows, (r) => r[period]));
    const x = d3.scaleLinear().domain([Math.min(0, d3.min(rows, (r) => r[period])), maxR]).range([m.l, W - m.r]);
    const svg = d3.select(node).selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", "Effective federal tax rates of the 20 most profitable U.S. companies");
    svg.selectAll("*").remove();
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat((d) => d + "%").tickSize(0).tickPadding(6))
      .call((g) => g.select(".domain").remove());
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${m.t + i * rowH})`);
    const barY = narrow ? 16 : 4, barH = narrow ? 12 : rowH - 8;
    g.append("text").attr("x", narrow ? m.l : m.l - 8).attr("y", narrow ? 8 : rowH / 2).attr("dy", "0.35em")
      .attr("text-anchor", narrow ? "start" : "end").attr("class", "lbl-strong").text((d) => d.name);
    g.append("rect").attr("x", (d) => x(Math.min(0, d[period]))).attr("y", barY).attr("height", barH)
      .attr("width", (d) => Math.max(2, Math.abs(x(d[period]) - x(0)))).attr("rx", 3)
      .attr("fill", (d) => (d[period] < 21 ? css("--unpop") : css("--pop")));
    g.append("text").attr("x", W - 84).attr("y", barY + barH / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .attr("class", "lbl-strong").text((d) => `${d[period].toFixed(1)}%`);
    g.append("text").attr("x", W - 2).attr("y", barY + barH / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .text((d) => { const e = 0.21 * d.profit - d.tax; return `${e >= 0 ? "+" : "−"}${fmtB(Math.abs(e) / 1000)}`; });
    g.append("title").text((d) => `${d.name}: 5-yr U.S. profit ${fmtB(d.profit / 1000)}, federal tax ${fmtB(d.tax / 1000)} (${d.rate5}%); 2022 rate ${d.rate22}%`);
    svg.append("line").attr("x1", x(21)).attr("x2", x(21)).attr("y1", m.t - 4).attr("y2", H - m.b)
      .attr("stroke", css("--ink")).attr("stroke-dasharray", "4 3").attr("stroke-width", 1.5);
    svg.append("text").attr("x", x(21)).attr("y", m.t - 7).attr("text-anchor", "middle").attr("class", "lbl-strong").text("21%");
    svg.append("text").attr("x", W - 2).attr("y", m.t - 7).attr("text-anchor", "end").text("Extra at 21%");
    svg.append("text").attr("x", W - 84).attr("y", m.t - 7).attr("text-anchor", "end").text("Rate");
  }

  function wireDeepDive(card) {
    if (!card.querySelector(".deep")) return;
    let period = "rate5";
    card.querySelectorAll("[data-period]").forEach((b) => b.addEventListener("click", () => {
      period = b.dataset.period;
      card.querySelectorAll("[data-period]").forEach((x) => x.classList.toggle("on", x === b));
      renderCorpChart(card, period);
    }));
    card._renderDeep = () => renderCorpChart(card, period);
  }

  function ctlHtml(c) {
    if (c.type === "range")
      return `<span data-row="${c.key}">${esc(c.label)}</span><input data-row="${c.key}" type="range" data-k="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" aria-label="${esc(c.label)}"><output data-row="${c.key}" data-o="${c.key}"></output>`;
    return `<span data-row="${c.key}">${esc(c.label)}</span><select data-row="${c.key}" data-k="${c.key}" aria-label="${esc(c.label)}">${c.options.map((o) => `<option value="${o.value}">${esc(o.label)}</option>`).join("")}</select>`;
  }

  /** Push state values into a card's inputs. */
  function syncCard(p) {
    const el = $("card-" + p.id), params = state.policies[p.id];
    el.querySelector("[data-on]").checked = !!params.on;
    el.querySelector(".onoff-lbl").textContent = params.on ? "On" : "Off";
    el.classList.toggle("active", !!params.on);
    el.querySelectorAll("[data-k]").forEach((inp) => { inp.value = params[inp.dataset.k]; });
    for (const c of p.controls) {
      const o = el.querySelector(`[data-o="${c.key}"]`);
      if (o) o.textContent = fmtCtl(c, params[c.key]);
      const visible = !c.showIf || c.showIf(params);
      el.querySelectorAll(`[data-row="${c.key}"]`).forEach((n) => (n.style.display = visible ? "" : "none"));
    }
  }

  // "Make your own fix": one slider per Sankey box, in two columns (money in / money out).
  const acrossOut = {};
  function buildAcross() {
    $("acrossIn").innerHTML = ""; $("acrossOut").innerHTML = "";
    for (const a of M.ACROSS) {
      const lab = document.createElement("label");
      const amt = M.fy(a.id);
      lab.innerHTML = `<span>${esc(a.label)} <span class="sub">FY2026 ${fmtB(amt)}</span></span><output></output>
        <input type="range" min="-50" max="50" step="1" aria-label="${esc(a.label)} change">
        <span class="fix-dollars sub"></span>`;
      const input = lab.querySelector("input"), out = lab.querySelector("output");
      input.value = state.across[a.id] || 0;
      const show = () => (out.textContent = `${+input.value > 0 ? "+" : ""}${input.value}%`);
      show();
      input.addEventListener("input", () => { state.across[a.id] = +input.value; show(); update(); });
      acrossOut[a.id] = lab.querySelector(".fix-dollars");
      $(a.side === "revenue" ? "acrossIn" : "acrossOut").appendChild(lab);
    }
  }
  function renderAcrossDollars() {
    const i = idx(state.horizon);
    for (const a of M.ACROSS) {
      const pct = state.across[a.id] || 0;
      const el = acrossOut[a.id];
      if (!el) continue;
      if (!pct) { el.textContent = ""; continue; }
      const d = (pct / 100) * M.bucketPath(M.fy(a.id), a.growth)[i];
      const good = a.side === "revenue" ? d > 0 : d < 0;
      el.innerHTML = `<span class="${good ? "good" : "bad"}">${fmtB(d, { sign: true })}</span> in FY${state.horizon}`;
    }
  }

  function buildSources() {
    $("sources").innerHTML = Object.values(D.SOURCES)
      .map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join("");
  }

  /** Scroll so `el` sits just below everything pinned at the top (control bar, plus the debt
   *  chart when it is pinned above the content on narrow screens). */
  function scrollToEl(el, instant) {
    const pinned = $("controlbar").offsetHeight + (narrowMq.matches ? $("results").offsetHeight : 0);
    const top = el.getBoundingClientRect().top + scrollY - pinned - 12;
    window.scrollTo({ top, behavior: instant ? "auto" : "smooth" });
  }
  function jumpToCard(id, instant) {
    const card = $("card-" + id);
    scrollToEl(card, instant);
    card.classList.remove("flash");
    void card.offsetWidth;
    card.classList.add("flash");
    setTimeout(() => card.classList.remove("flash"), 1600);
  }

  // ------------------------------------------------------------------ render: tiles
  function renderTiles(r) {
    const i = idx(state.horizon), y = state.horizon;
    const g = r.base.gdp[i];
    const bDebt = r.base.debt[i], pDebt = r.planDebt[i];
    const red = r.totalDebtRed[i];
    const bDef = r.base.deficit[i], pDef = r.planDeficit[i];
    const intSaved = M.sum(r.totalInterest.slice(0, i + 1));
    const cls = (x) => (x > 0.5 ? "good" : x < -0.5 ? "bad" : "");
    $("tiles").innerHTML = `
      <div class="tile"><div class="k">Debt in FY${y}, your plan</div><div class="v">${fmtB(pDebt)}</div>
        <div class="d">${pct((pDebt / g) * 100, 0)} of GDP · baseline ${fmtB(bDebt)} (${pct((bDebt / g) * 100, 0)})</div></div>
      <div class="tile"><div class="k">Change vs. baseline</div><div class="v ${cls(red)}">${red > 0.5 ? "−" : red < -0.5 ? "+" : ""}${fmtB(Math.abs(red))}</div>
        <div class="d">${red > 0.5 ? "less debt" : red < -0.5 ? "more debt" : "no change"} · ${pct((Math.abs(red) / bDebt) * 100)} of baseline</div></div>
      <div class="tile"><div class="k">Deficit in FY${y}</div><div class="v">${pct((pDef / g) * 100)} <span style="font-size:13px;font-weight:500">of GDP</span></div>
        <div class="d">${fmtB(pDef)} · baseline ${pct((bDef / g) * 100)} · ~3% stabilizes debt</div></div>
      <div class="tile"><div class="k">Interest ${intSaved >= -0.5 ? "saved" : "added"}, 2027–${y}</div><div class="v ${cls(intSaved)}">${fmtB(Math.abs(intSaved))}</div>
        <div class="d">${intSaved >= -0.5 ? "Smaller debt, smaller interest bills" : "More debt, bigger interest bills"}</div></div>`;

    $("summaryLine").innerHTML = `FY${y}: <b>${fmtB(pDebt)}</b> (${pct((pDebt / g) * 100, 0)} of GDP)` +
      (Math.abs(red) > 0.5 ? ` · <span class="${cls(red)}">${red > 0 ? "−" : "+"}${fmtB(Math.abs(red))} vs. baseline</span>` : " · baseline") +
      ` · deficit ${pct((pDef / g) * 100)} of GDP`;
  }

  // ------------------------------------------------------------------ render: sankey
  function renderSankey(r) {
    const i = idx(state.horizon), N = state.horizon;
    const scale = M.gdp(2026) / M.gdp(N); // express year-N changes at FY2026 economy size
    const delta = {}; // bucket -> primary savings (FY2026 $)
    for (const it of r.items)
      for (const [b, f] of Object.entries(it.bucketFlows)) delta[b] = (delta[b] || 0) + f[i] * scale;
    const interestSaved = r.totalInterest[i] * scale;

    const rev = D.FY2026.receipts.map((x) => ({ ...x, base: x.value, value: Math.max(0, x.value + (delta[x.id] || 0)) }));
    if (delta.vat) rev.push({ id: "vat", short: "VAT", label: "Value-added tax", base: 0, value: Math.max(0, delta.vat) });
    const out = D.FY2026.outlays.map((x) => {
      const d = (delta[x.id] || 0) + (x.id === "interest" ? interestSaved : 0);
      return { ...x, base: x.value, value: Math.max(0, x.value - d) };
    });
    const R = M.sum(rev.map((x) => x.value)), O = M.sum(out.map((x) => x.value));
    const borrow = O - R;
    $("sankeySub").innerHTML = r.items.length
      ? `FY2026 actuals with your plan's FY${N} changes applied, scaled to FY2026's economy (×${scale.toFixed(2)}).`
      : `FY2026 actuals, from Treasury's final <a href="${D.SOURCES.mts.url}" target="_blank" rel="noopener">Monthly Treasury Statement</a>.`;

    const nodes = [], links = [];
    rev.filter((x) => x.value > 0.5).forEach((x) => { nodes.push({ ...x, id: "r-" + x.id, kind: "rev" }); links.push({ source: "r-" + x.id, target: "budget", value: x.value }); });
    if (borrow > 0.5) { nodes.push({ id: "borrow", kind: "borrow", label: "Borrowing (the deficit)", short: "Borrowing", value: borrow, base: D.FY2026.deficit }); links.push({ source: "borrow", target: "budget", value: borrow }); }
    nodes.push({ id: "budget", kind: "mid", label: "" });
    [...out].sort((a, b) => b.value - a.value).filter((x) => x.value > 0.5).forEach((x) => { nodes.push({ ...x, id: "o-" + x.id, kind: "out" }); links.push({ source: "budget", target: "o-" + x.id, value: x.value }); });
    if (borrow < -0.5) { nodes.push({ id: "surplus", kind: "surplus", label: "Surplus (pays down debt)", short: "Surplus", value: -borrow, base: 0 }); links.push({ source: "budget", target: "surplus", value: -borrow }); }

    // The Sankey needs room for labels on both sides; below 560px wide it scrolls inside its panel.
    const W = chartWidth("sankey", 560), H = 400, padL = 200, padR = 180;
    const sk = d3.sankey().nodeId((d) => d.id).nodeWidth(10).nodePadding(11).nodeSort(null).linkSort(null)
      .extent([[padL, 18], [W - padR, H - 4]]);
    const g = sk({ nodes: nodes.map((d) => ({ ...d })), links: links.map((d) => ({ ...d })) });
    const color = (n) => n.kind === "rev" ? css("--revenue") : n.kind === "borrow" ? css("--borrow") : n.kind === "mid" ? css("--muted") : n.kind === "surplus" ? css("--save-1") : css("--outlay");

    const svg = d3.select("#sankey").selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", "Sankey diagram of federal receipts and borrowing flowing into outlays");
    svg.selectAll("*").remove();
    svg.append("g").attr("fill", "none").selectAll("path").data(g.links).join("path")
      .attr("d", d3.sankeyLinkHorizontal())
      .attr("stroke", (l) => color(l.source.kind === "mid" ? l.target : l.source))
      .attr("stroke-opacity", 0.22)
      .attr("stroke-width", (l) => Math.max(1, l.width))
      .append("title").text((l) => `${(l.source.label || "Budget")} → ${(l.target.label || "Budget")}: ${fmtB(l.value)}`);
    svg.append("g").selectAll("rect").data(g.nodes).join("rect")
      .attr("x", (n) => n.x0).attr("y", (n) => n.y0).attr("width", (n) => n.x1 - n.x0)
      .attr("height", (n) => Math.max(1, n.y1 - n.y0)).attr("rx", 2).attr("fill", color)
      .append("title").text((n) => `${n.label || "Federal budget"}: ${fmtB(n.value)}`);
    const lab = svg.append("g").selectAll("text").data(g.nodes.filter((n) => n.kind !== "mid")).join("text")
      .attr("x", (n) => (n.kind === "rev" || n.kind === "borrow" ? n.x0 - 6 : n.x1 + 6))
      .attr("y", (n) => (n.y0 + n.y1) / 2).attr("dy", "0.35em")
      .attr("text-anchor", (n) => (n.kind === "rev" || n.kind === "borrow" ? "end" : "start"));
    lab.append("tspan").attr("class", "lbl-strong").text((n) => `${n.short || n.label} `);
    lab.append("tspan").text((n) => {
      const d = n.value - (n.base || 0);
      return fmtB(n.value) + (Math.abs(d) >= 0.5 ? ` (${fmtB(d, { sign: true })})` : "");
    });
    const mid = g.nodes.find((n) => n.kind === "mid");
    svg.append("text").attr("x", (mid.x0 + mid.x1) / 2).attr("y", mid.y0).attr("dy", "-0.5em")
      .attr("text-anchor", "middle").attr("class", "lbl-strong").text(`${fmtB(O)} spent`);
  }

  // ------------------------------------------------------------------ render: debt chart
  function renderDebt(r) {
    const W = chartWidth("debt", 300);
    // Height: fill what the pinned panel can spare. Compact mode keeps the chart short and skinny.
    const H = chartHeight(W);
    const m = { t: 14, r: 64, b: 26, l: 46 };
    const hist = Object.entries(D.DEBT_HISTORY).filter(([y]) => +y >= 2010).map(([y, v]) => ({ y: +y, v }));
    // The chart ends at the year chosen with the "Show effects through" slider.
    const N = state.horizon, iN = idx(N), K = iN + 1;
    const items = r.items;

    // ---- Bands: whichever side is bigger in a given year (savings or costs) stacks solid from the
    // baseline; the smaller side is drawn hatched back from that stack's far edge, so the stack always
    // ends exactly on your plan line ("offset by the other side").
    const projYears = [2026, ...YEARS.slice(0, K)];
    const bands = items.map((it) => ({ it, pts: [], save: it.debtReduction[iN] >= 0 }));
    projYears.forEach((yy, k) => {
      const base = k === 0 ? D.DEBT_HISTORY[2026] : r.base.debt[k - 1];
      const vals = items.map((it) => (k === 0 ? 0 : it.debtReduction[k - 1]));
      const S = M.sum(vals.filter((v) => v > 0)), C = -M.sum(vals.filter((v) => v < 0));
      const saveFirst = S >= C;
      let lvl = base; // dominant side, solid, moving away from the baseline
      let back = saveFirst ? base - S : base + C; // smaller side, drawn back toward the plan line
      vals.forEach((v, j) => {
        let a, b;
        if (v > 0 && saveFirst) { a = lvl; b = lvl - v; lvl = b; }
        else if (v < 0 && !saveFirst) { a = lvl; b = lvl - v; lvl = b; }
        else if (v > 0) { a = back; b = back - v; back = b; }
        else if (v < 0) { a = back; b = back - v; back = b; }
        else { a = b = base - (S - C); }
        bands[j].pts.push({ yy, a, b });
      });
    });
    // Which side is the "offset" (hatched) one is judged in the last year shown.
    const lastVals = items.map((it) => it.debtReduction[iN]);
    const S_N = M.sum(lastVals.filter((v) => v > 0)), C_N = -M.sum(lastVals.filter((v) => v < 0));
    const blues = ["--save-1", "--save-2", "--save-3", "--save-4"].map(css);
    const reds = ["--cost-1", "--cost-2", "--cost-3"].map(css);
    let si = 0, ci = 0;
    for (const b of bands) {
      b.fill = b.save ? blues[si++ % blues.length] : reds[ci++ % reds.length];
      b.offset = b.save ? S_N < C_N : S_N >= C_N;
    }

    const allY = [...hist.map((d) => d.v), ...r.base.debt.slice(0, K), ...r.planDebt.slice(0, K), ...bands.flatMap((b) => b.pts.flatMap((p) => [p.a, p.b]))];
    const x = d3.scaleLinear().domain([2010, N]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(allY) * 1.05]).nice().range([H - m.b, m.t]);

    const svg = d3.select("#debt").selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", `Line chart of federal debt held by the public, 2010 to ${N}, with your plan's changes`);
    svg.selectAll("*").remove();
    const defs = svg.append("defs");
    bands.forEach((b, i) => {
      const pat = defs.append("pattern").attr("id", "dh-" + i).attr("width", 6).attr("height", 6)
        .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
      pat.append("rect").attr("width", 6).attr("height", 6).attr("fill", b.fill).attr("opacity", 0.25);
      pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6).attr("stroke", b.fill).attr("stroke-width", 2.5);
    });

    // Year ticks that fit the visible span, always ending on the chosen year.
    let ticks = (W < 480 ? [2010, 2026, 2036, 2046, 2056] : [2010, 2018, 2026, 2031, 2036, 2041, 2046, 2051, 2056]).filter((t) => t < N);
    while (ticks.length && N - ticks[ticks.length - 1] < (W < 480 ? 5 : 3)) ticks.pop();
    ticks.push(N);
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(H < 170 ? 3 : 5)).join("line")
      .attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(H < 170 ? 3 : 5).tickFormat((d) => `$${d / 1000}T`).tickSize(0).tickPadding(6))
      .call((g) => g.select(".domain").remove());

    svg.append("rect").attr("x", x(2026)).attr("y", m.t).attr("width", x(N) - x(2026)).attr("height", H - m.b - m.t)
      .attr("fill", css("--grid")).attr("opacity", 0.35);
    if (H >= 170 && x(N) - x(2026) > 90) svg.append("text").attr("x", x(2026) + 6).attr("y", m.t + 12).text("CBO projection");

    renderDebtLegend(bands, iN, N);
    const area = d3.area().x((d) => x(d.yy)).y0((d) => y(d.a)).y1((d) => y(d.b));
    const order = [...bands.filter((b) => !b.offset), ...bands.filter((b) => b.offset)];
    svg.append("g").selectAll("path").data(order).join("path")
      .attr("d", (b) => area(b.pts)).attr("fill", (b) => (b.offset ? `url(#dh-${bands.indexOf(b)})` : b.fill))
      .attr("stroke", (b) => (b.offset ? b.fill : css("--surface"))).attr("stroke-width", 0.75)
      .append("title").text((b) => `${b.it.name}: debt ${fmtB(-b.it.debtReduction[iN], { sign: true })} by FY${N}${b.offset ? " (offsets the other side)" : ""}`);

    const line = d3.line().x((d) => x(d.y)).y((d) => y(d.v));
    const baseSeries = [{ y: 2026, v: D.DEBT_HISTORY[2026] }, ...YEARS.slice(0, K).map((yy, k) => ({ y: yy, v: r.base.debt[k] }))];
    const planSeries = [{ y: 2026, v: D.DEBT_HISTORY[2026] }, ...YEARS.slice(0, K).map((yy, k) => ({ y: yy, v: r.planDebt[k] }))];
    svg.append("path").attr("d", line(hist)).attr("fill", "none").attr("stroke", css("--ink")).attr("stroke-width", 2);
    svg.append("path").attr("d", line(baseSeries)).attr("fill", "none").attr("stroke", css("--ink-2")).attr("stroke-width", 2).attr("stroke-dasharray", "5 4");
    if (items.length) svg.append("path").attr("d", line(planSeries)).attr("fill", "none").attr("stroke", css("--ink")).attr("stroke-width", 2.5);

    // CBO's 10-year window ends in 2036; after that the baseline follows CBO's long-term checkpoints.
    if (N > 2036) {
      svg.append("line").attr("x1", x(2036)).attr("x2", x(2036)).attr("y1", m.t).attr("y2", H - m.b)
        .attr("stroke", css("--axis")).attr("stroke-dasharray", "1 3");
      if (H >= 170 && x(N) - x(2036) > 120) svg.append("text").attr("x", x(2036) + 4).attr("y", m.t + 12).text("CBO long-term outlook");
    }
    // Stress-test events, flagged at their start year (only those inside the visible span)
    const events = M.POLICIES.filter((p) => p.kind === "shock" && state.policies[p.id].on && state.policies[p.id].start <= N)
      .map((p) => ({ y: state.policies[p.id].start, label: p.short }))
      .sort((a, b) => a.y - b.y);
    events.forEach((ev, j) => {
      svg.append("line").attr("x1", x(ev.y)).attr("x2", x(ev.y)).attr("y1", m.t + 18).attr("y2", H - m.b)
        .attr("stroke", css("--cost-1")).attr("stroke-width", 1).attr("stroke-dasharray", "3 3").attr("opacity", 0.8);
      // On a short (compact) chart, show just the flag; the event's name is in the legend below.
      svg.append("text").attr("x", x(ev.y) + 3).attr("y", H < 170 ? m.t + 10 : m.t + 30 + j * 12).attr("class", "event-lbl")
        .style("fill", css("--bad-text")).text(H < 170 ? "⚑" : `⚑ ${ev.label} ${ev.y}`)
        .append("title").text(`${ev.label}, starting FY${ev.y}`);
    });

    const LAST = N;
    const bEnd = r.base.debt[iN], pEnd = r.planDebt[iN];
    const gap = Math.abs(y(bEnd) - y(pEnd));
    const showPlan = items.length && gap >= 0.5;
    const close = showPlan && gap < 26;
    const lbl = (v, a, b, dy1, dy2) => {
      svg.append("text").attr("x", x(LAST) + 6).attr("y", y(v)).attr("dy", dy1).attr("class", "lbl-strong").text(a);
      svg.append("text").attr("x", x(LAST) + 6).attr("y", y(v)).attr("dy", dy2).text(b);
    };
    if (!close) {
      lbl(bEnd, fmtB(bEnd), "baseline", "0.35em", "1.5em");
      if (showPlan) lbl(pEnd, fmtB(pEnd), "your plan", "0.35em", "1.5em");
    } else {
      const top = Math.min(y(bEnd), y(pEnd));
      const [hi, lo] = bEnd > pEnd ? [[bEnd, "baseline"], [pEnd, "your plan"]] : [[pEnd, "your plan"], [bEnd, "baseline"]];
      svg.append("text").attr("x", x(LAST) + 6).attr("y", top - 16).attr("class", "lbl-strong").text(fmtB(hi[0]));
      svg.append("text").attr("x", x(LAST) + 6).attr("y", top - 5).text(hi[1]);
      svg.append("text").attr("x", x(LAST) + 6).attr("y", top + gap + 14).attr("class", "lbl-strong").text(fmtB(lo[0]));
      svg.append("text").attr("x", x(LAST) + 6).attr("y", top + gap + 25).text(lo[1]);
    }

    // Hover layer
    const tip = $("debtTip");
    const cross = svg.append("line").attr("y1", m.t).attr("y2", H - m.b).attr("stroke", css("--axis")).style("display", "none");
    const dot = svg.append("circle").attr("r", 4).attr("fill", css("--ink")).attr("stroke", css("--surface")).attr("stroke-width", 2).style("display", "none");
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", H - m.t - m.b)
      .attr("fill", "transparent")
      .on("pointermove", (ev) => {
        const [px] = d3.pointer(ev);
        const yr = Math.round(x.invert(px));
        if (yr < 2010 || yr > LAST) return;
        const isProj = yr > 2026;
        const k = yr - 2027;
        const v = isProj ? r.planDebt[k] : D.DEBT_HISTORY[yr];
        cross.attr("x1", x(yr)).attr("x2", x(yr)).style("display", null);
        dot.attr("cx", x(yr)).attr("cy", y(v)).style("display", null);
        let html = `<div class="t">FY${yr}${isProj ? " (projected)" : ""}</div>`;
        if (!isProj) html += row("Debt held by public", fmtB(v));
        else {
          const gdp = r.base.gdp[k];
          html += row("Baseline", `${fmtB(r.base.debt[k])} · ${pct((r.base.debt[k] / gdp) * 100, 0)}`);
          if (items.length) {
            html += row("Your plan", `${fmtB(v)} · ${pct((v / gdp) * 100, 0)}`);
            const top = items.map((it) => ({ n: it.short || it.name, d: it.debtReduction[k] })).filter((o) => Math.abs(o.d) >= 0.5)
              .sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 6);
            if (top.length) html += "<hr>" + top.map((o) => row(esc(o.n), fmtB(-o.d, { sign: true }))).join("");
          }
        }
        tip.innerHTML = html;
        tip.hidden = false;
        const box = $("debt").getBoundingClientRect();
        const fig = tip.parentElement.getBoundingClientRect();
        let left = box.left - fig.left + x(yr) + 14;
        if (left + tip.offsetWidth > fig.width) left = box.left - fig.left + x(yr) - 14 - tip.offsetWidth;
        tip.style.left = Math.max(4, left) + "px";
        tip.style.top = box.top - fig.top + 20 + "px";
      })
      .on("pointerleave", () => { tip.hidden = true; cross.style("display", "none"); dot.style("display", "none"); });
  }
  function renderDebtLegend(bands, iN, N) {
    const el = $("debtLegend");
    if (!bands.length) { el.innerHTML = `<span class="sub">Switch on an idea to see its band here.</span>`; return; }
    el.innerHTML = `<span class="sub">By FY${N}:</span>` + bands.map((b) => {
      const d = -b.it.debtReduction[iN];
      const sw = b.offset ? `repeating-linear-gradient(45deg, ${b.fill} 0 2px, transparent 2px 5px)` : b.fill;
      return `<button type="button" class="lg" data-id="${esc(b.it.id)}" title="${esc(b.it.name)}${b.offset ? " (hatched: offsets the other side)" : ""}"><i style="background:${sw}"></i>${esc(b.it.short || b.it.name)} <span class="${d <= 0 ? "good" : "bad"}">${fmtB(d, { sign: true })}</span></button>`;
    }).join("") + (bands.some((b) => b.offset) ? `<span class="sub">Hatched = offsets the other side; your plan line is where the stack ends.</span>` : "");
    el.querySelectorAll(".lg").forEach((btn) => btn.addEventListener("click", () => {
      if (policyById[btn.dataset.id]) jumpToCard(btn.dataset.id);
      else if (btn.dataset.id === "feedback") scrollToEl($("assumptions"));
      else scrollToEl($("acrossPanel"));
    }));
  }
  const row = (a, b) => `<div class="row"><span>${a}</span><span>${b}</span></div>`;
  function stackTops(r) {
    return YEARS.map((_, k) => r.base.debt[k] + M.sum(r.items.map((it) => Math.max(0, -it.debtReduction[k]))));
  }
  /** Chart width in CSS pixels = its container's width, so text stays at its real size. */
  function chartWidth(id, min) {
    const w = Math.floor($(id).clientWidth) || 600;
    return Math.max(min, w);
  }

  // ------------------------------------------------------------------ render: overview (clickable)
  function renderGlance() {
    const rows = refRows().map((r) => {
      const params = state.policies[r.p.id];
      return { ...r, on: !!params.on, cur: params.on ? M.sum10(M.policyFlow(r.p, params)) : null };
    });
    const W = chartWidth("glance", 300);
    const narrow = W < 560; // put each name above its bar
    const rowH = narrow ? 38 : 26, m = { t: 4, r: narrow ? 8 : 150, b: 22, l: narrow ? 4 : Math.min(280, W * 0.38) };
    const H = m.t + m.b + rows.length * rowH;
    const lo = Math.min(0, d3.min(rows, (d) => (d.on ? d.cur : 0)));
    const hi = d3.max(rows, (d) => Math.max(d.v, d.on ? d.cur : 0));
    const x = d3.scaleLinear().domain([lo, hi]).nice().range([m.l, W - m.r - (narrow ? 110 : 0)]);
    const svg = d3.select("#glance").selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("aria-label", "10-year size of each idea, with your setting where switched on. Each row links to its card.");
    svg.selectAll("*").remove();
    // Hatch patterns for "beyond the reference amount"
    const defs = svg.append("defs");
    for (const [k, info] of Object.entries(popInfo)) {
      const col = css(info.var);
      const pat = defs.append("pattern").attr("id", "hatch-" + k).attr("width", 6).attr("height", 6)
        .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
      pat.append("rect").attr("width", 6).attr("height", 6).attr("fill", col).attr("opacity", 0.35);
      pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6).attr("stroke", col).attr("stroke-width", 3);
    }
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(4)).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", m.t).attr("y2", H - m.b);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(4).tickFormat((d) => (d ? `${d < 0 ? "−" : ""}$${Math.abs(d) / 1000}T` : "0")).tickSize(0).tickPadding(6))
      .call((g) => g.select(".domain").remove());
    const g = svg.append("g").selectAll("g").data(rows).join("g")
      .attr("class", "row-hit").attr("tabindex", 0).attr("role", "link")
      .attr("aria-label", (d) => `${d.p.name}, ${fmtB(d.v)}${d.on ? `, your setting ${fmtB(d.cur)}` : ""}. Open card.`)
      .attr("transform", (d, i) => `translate(0,${m.t + i * rowH})`)
      .on("click", (ev, d) => jumpToCard(d.p.id))
      .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); jumpToCard(d.p.id); } });
    g.append("rect").attr("class", "hl").attr("x", 0).attr("y", 1).attr("width", W).attr("height", rowH - 2).attr("rx", 4).attr("fill", "transparent");
    const barY = narrow ? 19 : 6, barH = narrow ? 12 : rowH - 12;
    g.append("text").attr("x", narrow ? m.l : m.l - 8).attr("y", narrow ? 10 : rowH / 2).attr("dy", "0.35em")
      .attr("text-anchor", narrow ? "start" : "end").attr("class", "lbl-strong").text((d) => (d.on ? "✓ " : "") + (d.p.chartName || d.p.name));
    const x0 = x(0);
    g.each(function (d) {
      const row = d3.select(this);
      const col = css(popInfo[d.p.popularity].var);
      const bar = (a, b, attrs) => {
        const r = row.append("rect").attr("x", Math.min(x(a), x(b))).attr("y", barY).attr("height", barH)
          .attr("width", Math.max(2, Math.abs(x(b) - x(a)))).attr("rx", 3);
        for (const [k, v] of Object.entries(attrs)) r.attr(k, v);
        return r;
      };
      if (!d.on) { bar(0, d.v, { fill: col }); return; }
      // Reference amount as a faded ghost, your setting drawn over it.
      bar(0, d.v, { fill: col, opacity: 0.28 });
      if (d.cur > 0) bar(0, Math.min(d.cur, d.v), { fill: col });
      if (d.cur > d.v) bar(d.v, d.cur, { fill: `url(#hatch-${d.p.popularity})`, stroke: col, "stroke-width": 1 });
      if (d.cur < 0) bar(d.cur, 0, { fill: css("--cost-1") });
      row.append("line").attr("x1", x(d.cur)).attr("x2", x(d.cur)).attr("y1", barY - 3).attr("y2", barY + barH + 3)
        .attr("stroke", css("--ink")).attr("stroke-width", 2);
    });
    const lbl = g.append("text").attr("x", (d) => Math.max(x(d.v), d.on ? x(Math.max(d.cur, 0)) : 0) + 6)
      .attr("y", barY + barH / 2).attr("dy", "0.35em");
    lbl.append("tspan").text((d) => fmtB(d.v) + (d.est ? "*" : ""));
    lbl.filter((d) => d.on).append("tspan").attr("class", "lbl-strong").text((d) => ` → ${fmtB(d.cur)}`);
    lbl.filter((d) => d.on && Math.abs(d.cur - d.v) >= 0.5).append("tspan")
      .attr("fill", (d) => (d.cur > d.v ? css("--good-text") : css("--bad-text")))
      .text((d) => ` (${fmtB(d.cur - d.v, { sign: true })})`);
    g.append("title").text((d) => `${d.p.name}: reference ${fmtB(d.v)} (${d.setting})${d.on ? `; your setting ${fmtB(d.cur)}` : ""} · ${popInfo[d.p.popularity].label}. Click to open.`);
    $("glanceLegend").innerHTML = Object.values(popInfo)
      .map((p) => `<span><i style="background:var(${p.var})"></i>${p.label}</span>`).join("") +
      `<span><i class="sw-ghost"></i>Reference amount when your setting is lower</span>` +
      `<span><i class="sw-hatch"></i>Beyond the reference amount</span>` +
      `<span><i class="sw-tick"></i>Your setting (switched on)</span>`;
  }

  // ------------------------------------------------------------------ render: grow-out-of-it chart
  let growDelta = 0.5;
  function renderGrowth(r) {
    const node = $("growChart");
    const W = chartWidth("growChart", 300), H = Math.round(Math.min(320, Math.max(220, W * 0.45)));
    const m = { t: 14, r: 120, b: 26, l: 44 };
    const hasPlan = r.items.length > 0;
    const sBase = M.growthScenario(growDelta);
    const sPlan = hasPlan ? M.growthScenario(growDelta, r.planDebt) : null;
    const today = (D.DEBT_HISTORY[2026] / D.GDP_2026) * 100;
    const yrs = [2026, ...YEARS];
    const series = [
      { key: "base", label: "CBO baseline", vals: [today, ...sBase.basePct], color: css("--ink-2"), dash: "5 4", w: 2 },
      { key: "grow", label: `Baseline + ${growDelta.toFixed(1)} pt growth`, vals: [today, ...sBase.debtPct], color: css("--accent"), dash: null, w: 2.5 },
    ];
    if (hasPlan) series.push({ key: "plan", label: `Your plan + ${growDelta.toFixed(1)} pt`, vals: [today, ...sPlan.debtPct], color: css("--ink"), dash: null, w: 2.5 });
    const all = series.flatMap((s) => s.vals);
    const x = d3.scaleLinear().domain([2026, 2036]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([Math.min(80, d3.min(all)) - 2, Math.max(125, d3.max(all)) + 2]).nice().range([H - m.b, m.t]);
    const svg = d3.select(node).selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", "Debt as a share of GDP under faster growth");
    svg.selectAll("*").remove();
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line")
      .attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues([2026, 2028, 2030, 2032, 2034, 2036]).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat((d) => d + "%").tickSize(0).tickPadding(6)).call((g) => g.select(".domain").remove());
    svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(today)).attr("y2", y(today))
      .attr("stroke", css("--muted")).attr("stroke-dasharray", "2 3");
    svg.append("text").attr("x", W - m.r - 4).attr("y", y(today) + 14).attr("text-anchor", "end").text(`Today: ${today.toFixed(0)}%`);
    const line = d3.line().x((d, i) => x(yrs[i])).y((d) => y(d));
    // End labels, nudged apart so they don't collide
    const ends = series.map((s) => ({ s, y: y(s.vals[s.vals.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 26) ends[i].y = ends[i - 1].y + 26;
    for (const sObj of series) {
      svg.append("path").attr("d", line(sObj.vals)).attr("fill", "none").attr("stroke", sObj.color)
        .attr("stroke-width", sObj.w).attr("stroke-dasharray", sObj.dash);
    }
    for (const e of ends) {
      const v = e.s.vals[e.s.vals.length - 1];
      svg.append("text").attr("x", W - m.r + 6).attr("y", e.y).attr("dy", "0.35em").attr("class", "lbl-strong").text(`${v.toFixed(0)}%`);
      svg.append("text").attr("x", W - m.r + 6).attr("y", e.y + 12).attr("dy", "0.35em").text(e.s.label);
    }
    $("growOut").textContent = `+${growDelta.toFixed(1)} pt (${(D.GROWTH_RULE.baselineRealGrowth + growDelta).toFixed(1)}%/yr)`;
    const need = M.growthToStabilize();
    const needPlan = hasPlan ? M.growthToStabilize(r.planDebt) : null;
    const g10 = M.sum(sBase.deficitReduction);
    $("growRead").innerHTML = `At +${growDelta.toFixed(1)} pt, 2027–2036 deficits fall by about ${fmtB(g10)} and debt reaches ${sBase.debtPct[9].toFixed(0)}% of GDP in 2036 (baseline ${sBase.basePct[9].toFixed(0)}%). ` +
      `Just holding debt at today's ${today.toFixed(0)}% would take <b>${need.toFixed(1)} pt faster growth every year</b>, ${(D.GROWTH_RULE.baselineRealGrowth + need).toFixed(1)}% instead of 1.8%, for ten straight years.` +
      (hasPlan ? (needPlan > 0.05 ? ` With your plan, it would take ${needPlan.toFixed(1)} pt.` : " Your plan already holds debt at or below today's share of GDP without any extra growth.") : "");
  }

  // ------------------------------------------------------------------ render: interest-rate shock chart
  let rateDelta = 1;
  function renderRates(r) {
    const node = $("rateChart");
    const W = chartWidth("rateChart", 300), H = Math.round(Math.min(300, Math.max(210, W * 0.42)));
    const m = { t: 14, r: 130, b: 26, l: 44 };
    const hasPlan = r.items.length > 0;
    const sb = M.rateScenario(rateDelta);
    const sp = hasPlan ? M.rateScenario(rateDelta, r.planDebt) : null;
    const today = (D.DEBT_HISTORY[2026] / D.GDP_2026) * 100;
    const yrs = [2026, ...YEARS];
    const series = [
      { label: "CBO baseline", vals: [today, ...sb.basePct], color: css("--ink-2"), dash: "5 4", w: 2 },
      { label: `Baseline, rates +${rateDelta.toFixed(1)} pt`, vals: [today, ...sb.debtPct], color: css("--cost-1"), dash: null, w: 2.5 },
    ];
    if (hasPlan) series.push({ label: `Your plan, rates +${rateDelta.toFixed(1)} pt`, vals: [today, ...sp.debtPct], color: css("--ink"), dash: null, w: 2.5 });
    const all = series.flatMap((x) => x.vals);
    const x = d3.scaleLinear().domain([2026, 2036]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([Math.min(90, d3.min(all)) - 2, Math.max(125, d3.max(all)) + 2]).nice().range([H - m.b, m.t]);
    const svg = d3.select(node).selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", "Debt as a share of GDP if interest rates run above CBO's projection");
    svg.selectAll("*").remove();
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line")
      .attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues([2026, 2028, 2030, 2032, 2034, 2036]).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat((d) => d + "%").tickSize(0).tickPadding(6)).call((g) => g.select(".domain").remove());
    const line = d3.line().x((d, i) => x(yrs[i])).y((d) => y(d));
    for (const sObj of series) svg.append("path").attr("d", line(sObj.vals)).attr("fill", "none")
      .attr("stroke", sObj.color).attr("stroke-width", sObj.w).attr("stroke-dasharray", sObj.dash);
    const ends = series.map((sObj) => ({ s: sObj, y: y(sObj.vals[sObj.vals.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 26) ends[i].y = ends[i - 1].y + 26;
    for (const e of ends) {
      const v = e.s.vals[e.s.vals.length - 1];
      svg.append("text").attr("x", W - m.r + 6).attr("y", e.y).attr("dy", "0.35em").attr("class", "lbl-strong").text(`${v.toFixed(0)}%`);
      svg.append("text").attr("x", W - m.r + 6).attr("y", e.y + 12).attr("dy", "0.35em").text(e.s.label);
    }
    $("rateOut").textContent = `+${rateDelta.toFixed(1)} pt`;
    const extra = M.sum(sb.extraDeficit);
    $("rateRead").innerHTML = `Rates ${rateDelta.toFixed(1)} point${rateDelta === 1 ? "" : "s"} above CBO's projection add about <b>${fmtB(extra)}</b> to 2027–2036 deficits. ` +
      `Interest would take <b>${sb.interestShare2036.toFixed(0)}%</b> of federal revenue in 2036, against 25% in CBO's baseline and 9% in 2021.` +
      (hasPlan ? ` With your plan in place, debt in 2036 would be ${sp.debtPct[9].toFixed(0)}% of GDP even with the higher rates.` : "");
  }

  // ------------------------------------------------------------------ render: emergency-cost comparison (static)
  function renderCatastrophes() {
    const ai = D.SHOCKS.aiBust.pattern.reduce((a, pct, k) => a + (pct / 100) * M.gdp(2028 + k), 0);
    const rows = [
      { n: "Iran war so far (Pentagon, Nov 2026)", v: 48.3, k: "past" },
      { n: "TARP bank rescue, net cost (2008)", v: 31, k: "past" },
      { n: "Hurricane Katrina supplementals (2005)", v: 62.3, k: "past" },
      { n: "2009 stimulus (ARRA)", v: 831, k: "past" },
      { n: "Golden Dome, 20 years (CBO)", v: 1200, k: "ahead" },
      { n: "COVID relief, net (2020–21)", v: 3415, k: "past" },
      { n: "Infrastructure gap, 10 years (ASCE)", v: 3689, k: "ahead" },
      { n: "AI bust + bailout (hypothetical)", v: ai, k: "ahead" },
    ].sort((a, b) => b.v - a.v);
    const W = chartWidth("catChart", 300), narrow = W < 560;
    const rowH = narrow ? 36 : 24, m = { t: 4, r: 70, b: 22, l: narrow ? 4 : 250 };
    const H = m.t + m.b + rows.length * rowH;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.v)]).nice().range([m.l, W - m.r]);
    const svg = d3.select("#catChart").selectAll("svg").data([0]).join("svg").attr("viewBox", `0 0 ${W} ${H}`)
      .attr("role", "img").attr("aria-label", "Federal cost of past emergencies and pending big-ticket items");
    svg.selectAll("*").remove();
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(4)).join("line").attr("x1", x).attr("x2", x).attr("y1", m.t).attr("y2", H - m.b);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(4).tickFormat((d) => (d ? `$${d / 1000}T` : "0")).tickSize(0).tickPadding(6)).call((g) => g.select(".domain").remove());
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${m.t + i * rowH})`);
    const barY = narrow ? 18 : 5, barH = narrow ? 12 : rowH - 10;
    g.append("text").attr("x", narrow ? m.l : m.l - 8).attr("y", narrow ? 9 : rowH / 2).attr("dy", "0.35em")
      .attr("text-anchor", narrow ? "start" : "end").attr("class", "lbl-strong").text((d) => d.n);
    g.append("rect").attr("x", x(0)).attr("y", barY).attr("height", barH).attr("rx", 3)
      .attr("width", (d) => Math.max(2, x(d.v) - x(0))).attr("fill", (d) => (d.k === "past" ? css("--muted") : css("--cost-1")));
    g.append("text").attr("x", (d) => x(d.v) + 6).attr("y", barY + barH / 2).attr("dy", "0.35em").text((d) => fmtB(d.v));
    $("catChart").insertAdjacentHTML("afterbegin", "");
    let lg = $("catLegend");
    if (!lg) { lg = document.createElement("div"); lg.id = "catLegend"; lg.className = "legend"; $("catChart").before(lg); }
    lg.innerHTML = `<span><i style="background:var(--muted)"></i>Already happened</span><span><i style="background:var(--cost-1)"></i>Pending or hypothetical</span>`;
  }

  // ------------------------------------------------------------------ render: card effects + mini charts
  function renderCardEffects(r) {
    const i = idx(state.horizon), N = state.horizon;
    for (const p of M.POLICIES) {
      const card = $("card-" + p.id);
      const params = state.policies[p.id];
      const flow = M.policyFlow(p, { ...params, on: true }); // preview even when off
      const c = M.compound(flow);
      const prim = M.sum(flow.slice(0, i + 1)), deb = c.debtReduction[i];
      const word = deb >= 0 ? "lower" : "higher";
      const eff = card.querySelector(".effect");
      if (params.on) {
        eff.innerHTML = `<span class="${deb >= 0 ? "good" : "bad"}">Debt <b>${fmtB(Math.abs(deb))} ${word}</b> by FY${N}</span>
          <span class="sub"><br>${fmtB(Math.abs(prim))} ${prim >= 0 ? "saved" : "cost"} + ${fmtB(Math.abs(deb - prim))} interest · ${pct((Math.abs(deb) / r.base.debt[i]) * 100)} of baseline debt</span>`;
      } else {
        eff.innerHTML = `<span class="sub">Off. Switched on, debt would be <b>${fmtB(Math.abs(deb))} ${word}</b> by FY${N}.</span>`;
      }
      drawMini(card.querySelector(".mini"), flow, params.on, N);
    }
  }

  function drawMini(node, flow, on, N) {
    const w = 320, h = 84, top = 12, bot = 16, n = YEARS.length, bw = w / n;
    const mx = Math.max(1, ...flow.map(Math.abs));
    const hasNeg = flow.some((v) => v < -1e-9), hasPos = flow.some((v) => v > 1e-9);
    const zeroY = hasNeg && hasPos ? top + (h - top - bot) / 2 : hasNeg ? top : h - bot;
    const span = hasNeg && hasPos ? (h - top - bot) / 2 : h - top - bot;
    const bars = flow.map((v, i) => {
      const bh = (Math.abs(v) / mx) * span;
      const yy = v >= 0 ? zeroY - bh : zeroY;
      return `<rect class="${v >= 0 ? "bar-save" : "bar-cost"}" x="${(i * bw + 3).toFixed(1)}" y="${yy.toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="2"><title>FY${YEARS[i]}: ${fmtB(v, { sign: true })} ${v >= 0 ? "saved" : "cost"}</title></rect>`;
    }).join("");
    const iN = idx(N);
    const peak = flow.reduce((a, v, i) => (Math.abs(v) > Math.abs(flow[a]) ? i : a), 0);
    node.className = "mini" + (on ? "" : " off");
    node.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <text x="0" y="9">${flow.every((v) => v <= 0) ? "Cost" : "Savings"} by year${on ? "" : " (preview)"}</text>
      <text x="${w}" y="9" text-anchor="end">FY${YEARS[peak]}: ${fmtB(flow[peak], { sign: true })}</text>
      ${bars}
      <line class="zero" x1="0" x2="${w}" y1="${zeroY}" y2="${zeroY}"/>
      <line class="hz" x1="${(iN + 1) * bw}" x2="${(iN + 1) * bw}" y1="${top}" y2="${h - bot}"/>
      <text x="${bw / 2}" y="${h - 3}" text-anchor="middle">2027</text>
      <text x="${w - bw / 2}" y="${h - 3}" text-anchor="middle">${YEARS[YEARS.length - 1]}</text>
    </svg>`;
  }

  // ------------------------------------------------------------------ render: table
  function renderTable(r) {
    const head = ["", ...YEARS.map((y) => "FY" + y)];
    const rows = [
      ["Baseline deficit", r.base.deficit],
      ["Your primary savings", r.totalPrimary],
      ["Your interest savings", r.totalInterest],
      ["Your plan's deficit", r.planDeficit],
      ["Baseline debt", r.base.debt],
      ["Your plan's debt", r.planDebt],
      ["Plan debt, % of GDP", r.planDebt.map((d, k) => (d / r.base.gdp[k]) * 100), 1],
      ["GDP", r.base.gdp],
      ["Avg. interest rate on debt", YEARS.map((y) => M.rate(y) * 100), 2],
    ];
    $("table").innerHTML =
      `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>` +
      rows.map(([lbl, arr, dp]) => `<tr><th scope="row">${lbl}</th>${arr.map((v) => `<td>${dp ? v.toFixed(dp) + "%" : Math.round(v).toLocaleString()}</td>`).join("")}</tr>`).join("") +
      "</tbody>";
  }

  // ------------------------------------------------------------------ pinned debt panel
  const narrowMq = matchMedia("(max-width: 1099px)");
  let compact = false;
  function chartHeight(W) {
    const barH = $("controlbar").offsetHeight;
    if (narrowMq.matches) {
      // Pinned under the control bar on narrow screens: keep it skinny so the controls stay usable.
      return compact ? 110 : Math.round(Math.min(300, Math.max(200, innerHeight * 0.38)));
    }
    // Right column: the chart gets whatever the viewport leaves after the header, tiles and legend
    // (measured from the live panel, minus the chart's own current height).
    const fig = $("debtFig"), chart = $("debt");
    const other = fig.offsetHeight - chart.offsetHeight + 40;
    const avail = innerHeight - barH - other;
    return Math.round(Math.max(compact ? 160 : 220, Math.min(avail, W * (compact ? 0.45 : 0.75))));
  }
  function setCompact(v, persist) {
    compact = v;
    $("results").classList.toggle("compact", v);
    const b = $("caret");
    b.setAttribute("aria-expanded", String(!v));
    b.querySelector(".caret-lbl").textContent = v ? "Expand" : "Shrink";
    if (persist) try { localStorage.setItem("debtCompact", v ? "1" : "0"); } catch (e) {}
  }
  function measureBar() {
    document.documentElement.style.setProperty("--barH", $("controlbar").offsetHeight + "px");
  }

  // ------------------------------------------------------------------ update loop
  let raf = 0;
  function update() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = M.evaluate(state);
      $("horizonOut").textContent = "FY" + state.horizon;
      // The debt chart sizes itself to the space left in its panel; the second pass measures
      // the freshly rendered legend so the whole panel fits the viewport.
      renderTiles(r); renderDebt(r); if (!narrowMq.matches) renderDebt(r); renderSankey(r); renderCardEffects(r); renderTable(r); renderGlance(); renderGrowth(r); renderRates(r); renderAcrossDollars();
      saveState();
      if (location.search.includes("probe")) probe();
    });
  }
  // Debug: ?debug&probe writes layout measurements into the header text after each render.
  function probe() {
    const r = (id) => $(id).getBoundingClientRect();
    document.querySelector(".lede").textContent = `PROBE scrollY=${Math.round(scrollY)} viewport=${innerHeight} ` +
      `debtFig=${Math.round(r("debtFig").top)}..${Math.round(r("debtFig").bottom)} chartH=${Math.round(r("debt").height)} ` +
      `resultsScrollH=${$("results").scrollHeight} resultsClientH=${$("results").clientHeight} acrossAbsTop=${Math.round(r("acrossPanel").top + scrollY)}`;
  }

  function syncAll() { M.POLICIES.forEach(syncCard); }
  function renderDeep() { document.querySelectorAll(".card").forEach((c) => c._renderDeep && c._renderDeep()); }

  function init() {
    measureBar();
    const hz = $("horizon");
    hz.value = state.horizon;
    hz.addEventListener("input", () => { state.horizon = +hz.value; update(); });
    $("reset").addEventListener("click", () => {
      state = defaults(); hz.value = state.horizon; buildCards(); syncAll(); buildAcross(); renderDeep();
      for (const k of ["currentPolicy", "feedback", "taxCurve"]) $("opt-" + k).checked = state[k];
      update();
    });
    $("allOff").addEventListener("click", () => {
      M.POLICIES.forEach((p) => (state.policies[p.id].on = false));
      Object.keys(state.across).forEach((k) => (state.across[k] = 0));
      syncAll(); buildAcross(); update();
    });
    $("share").addEventListener("click", async (e) => {
      saveState();
      try { await navigator.clipboard.writeText(location.href); e.target.textContent = "Link copied"; }
      catch { e.target.textContent = "Copy the address bar"; }
      setTimeout(() => (e.target.textContent = "Copy link"), 1800);
    });
    // Compact/expanded debt panel. Default: expanded on wide screens, compact on narrow ones.
    let saved = null;
    try { saved = localStorage.getItem("debtCompact"); } catch (e) {}
    setCompact(saved === null ? narrowMq.matches : saved === "1", false);
    $("caret").addEventListener("click", () => { setCompact(!compact, true); update(); });
    narrowMq.addEventListener("change", () => { measureBar(); update(); });

    for (const k of ["currentPolicy", "feedback", "taxCurve"]) {
      const cb = $("opt-" + k);
      cb.checked = state[k];
      cb.addEventListener("change", () => { state[k] = cb.checked; renderGlance(); update(); });
    }
    // Sections menu: jump below the pinned bar and chart, then close the menu.
    document.querySelectorAll("#toc nav a").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      $("toc").open = false;
      scrollToEl(document.querySelector(a.getAttribute("href")));
    }));
    document.addEventListener("click", (e) => { if (!$("toc").contains(e.target)) $("toc").open = false; });
    // Open the menu toward whichever side has room, so it never runs off screen.
    $("toc").addEventListener("toggle", () => {
      if (!$("toc").open) return;
      const nav = $("toc").querySelector("nav"), btn = $("toc").querySelector("summary").getBoundingClientRect();
      const wNav = Math.min(280, innerWidth - 16);
      nav.style.width = wNav + "px";
      const fitsRight = btn.left + wNav <= innerWidth - 8;
      nav.style.left = fitsRight ? "0" : "auto";
      nav.style.right = fitsRight ? "auto" : "0";
      if (!fitsRight && btn.right - wNav < 8) { nav.style.right = "auto"; nav.style.left = 8 - btn.left + "px"; }
    });
    $("rateSlider").value = rateDelta;
    $("rateSlider").addEventListener("input", (e) => { rateDelta = +e.target.value; update(); });
    $("resetFix").addEventListener("click", () => { Object.keys(state.across).forEach((k) => (state.across[k] = 0)); buildAcross(); update(); });
    $("growSlider").value = growDelta;
    $("growSlider").addEventListener("input", (e) => { growDelta = +e.target.value; update(); });
    document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => jumpToCard(b.dataset.jump)));

    buildCards(); syncAll(); buildAcross(); buildSources(); renderGlance(); renderDeep(); renderCatastrophes(); update();

    if (location.search.includes("debug") && location.search.includes("toc")) $("toc").open = true; // debug: show the menu
    // Deep link: ?jump=<ideaId> opens that idea's card.
    const jump = new URLSearchParams(location.search).get("jump");
    // Wait for the first render so the pinned chart's height is known before scrolling.
    if (jump && policyById[jump]) requestAnimationFrame(() => requestAnimationFrame(() => {
      jumpToCard(jump, true);
      if (location.search.includes("probe")) {
        const resB = Math.round($("results").getBoundingClientRect().bottom);
        const cardT = Math.round($("card-" + jump).getBoundingClientRect().top);
        document.querySelector(".lede").textContent += ` | JUMP pinnedBottom=${narrowMq.matches ? resB : $("controlbar").offsetHeight} cardTop=${cardT}`;
      }
    }));

    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { renderGlance(); update(); });
    let lastW = innerWidth;
    addEventListener("resize", () => {
      measureBar();
      if (Math.abs(innerWidth - lastW) < 8) { update(); return; }
      lastW = innerWidth; renderGlance(); renderDeep(); renderCatastrophes(); update();
    });
  }
  init();
})();
