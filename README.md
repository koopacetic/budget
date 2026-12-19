# Deficit Playground

A static site for exploring the federal budget. It shows FY2026 receipts and outlays as a Sankey diagram and the debt held by the public as a line chart (Treasury actuals, then the CBO baseline). Policy controls stack their effects, including the compounding interest, onto the debt line.

## Run

No build step. Serve the folder, or just open `index.html`:

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

d3 and d3-sankey load from CDNs. The state of the controls lives in the URL hash, so plans can be shared as links. Add `?debug` to the URL to show any JavaScript errors on the page.

## Files

- `js/data.js`: every sourced number, with its citation and the derivation of anything computed
- `js/model.js`: the math (pure functions: baseline, policy flows, interest compounding)
- `js/app.js`: the UI (controls, Sankey, debt chart, comparison chart, table)
- `tests/check.js`: checks the model against CBO and Treasury checkpoints (`node tests/check.js`)

## Updating the numbers

- **FY actuals:** Treasury's Monthly Treasury Statement for September, Table 9.
- **Debt history:** the Treasury Debt to the Penny API, using the last September record of each year.
- **Baseline:** CBO's Budget and Economic Outlook, which gives deficit % of GDP by year plus the GDP anchors.
- **Policy scores:** CBO's *Options for Reducing the Deficit*.

After changing any of these, run `node tests/check.js`.
