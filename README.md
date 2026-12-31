# monthly-budget

Monthly Budget Dashboard: totals, a month-by-month strip and a Sankey diagram of where the money goes, fed by your own Google Sheet, a CSV file or sample data.

**Only sample data belongs in this repository.** A published GitHub Pages site is public. Your real budget stays in your Google Sheet, and only people you share the sheet with can open it.

Both pages can be viewed **Monthly**, **Quarterly** or **Annual**. A quarter or year always covers its whole calendar period, so an item without a month counts 3 times in a quarter and 12 times in a year.

The diagram has five styles, chosen beside its title: **Flow**, **Classic** (the first Sankey, with a column for each level), **Steps** (from income down to what is left), **Map** (a bigger tile means more money) and **Ring** (categories inside, items outside). In the last three, and in Classic when not all levels fit the screen, "Look inside" opens the deeper levels of one part.

Flow shows income in one block on the left, a stream to a card for each category, and the total and what is left at the bottom. Stream widths are in proportion to the amounts. An arrow beside an item opens the levels inside it.

## PDF report

The button beside the amount and % switch exports an A4 landscape report of the period on screen, monthly, quarterly or annual: cover, contents, executive summary, points to review, charts with takeaways and explanations, lists of every item, and definitions. Either page and the item lists can be left out.

The PDF is made in the browser and is not sent anywhere. Its text and page titles are written from the figures by fixed rules in `report.js`; the last chapter of the report lists them.

## Turn on GitHub Pages

1. GitHub Free only publishes public repositories. If this one is private: Settings > General > Danger Zone > Change visibility.
2. Settings > Pages > Source: **Deploy from a branch**, branch **main**, folder **/ (root)**, Save.
3. After a few minutes the dashboard is at <https://mlwithsandy.github.io/monthly-budget/>.

## Connect Google Sheets

Until this is done, the page works with sample data and CSV files only.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and [enable the Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
2. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), register the app with audience **External**. Under Audience, add each person's Google address as a test user.
3. Under Clients, create a client of type **Web application** with the authorized JavaScript origin `https://mlwithsandy.github.io` (no path).
4. Put the client ID in `config.js`. The ID is not a secret. Do not add the client secret; it is not used.

Each visit asks which Google account to use. The sign-in is kept in memory only and ends when the page is closed or reloaded.

To go straight to one sheet, bookmark `https://mlwithsandy.github.io/monthly-budget/?sheet=<sheet ID>`, or use Copy link in Settings.

## The sheet

A tab named `Budget` with the headings in `dummy-budget.csv`. The Settings panel can add one to your sheet for you.

- **Month**: such as `2026-12`; blank means every month.
- **Type**: Income, Deduction, Expense or Savings.
- **Frequency** (optional): Recurring or One-off; blank decides automatically.

### Real estate

The Real Estate Cash Flow page keeps its items in a tab named `Real Estate` in the same sheet. The page offers to add it. One row is one item of one property:

- **Property**, **Category**, **Note**: free text.
- **Type**: Income, Lost rent, Running cost, Tax, Mortgage or Improvement. Lost rent is taken off income.
- **Amount**: what is paid each time.
- **Repeats**: Monthly, Quarterly, Yearly or Once, counted from the month in **From**.
- **From**, **Until**: such as `2026-12`. Until is the last month; blank means it is ongoing.

These items are not added to the budget.

Settings such as included incomes, levels, appearance, currency, amounts or %, the monthly, quarterly or annual view and the diagram style are saved in a tab named `Preferences`, which the page adds the first time one is changed. It holds one set, shared by everyone who uses the sheet.

Before saving, the page checks that the row has not changed in the sheet since it was read.

## Files

- `index.html`: the page
- `sheets.js`: Google sign-in, reading and saving
- `charts.js`: the Steps, Map and Ring diagrams
- `classic.js`: the Classic Sankey
- `realestate.js`, `realestate.css`: the Real Estate Cash Flow page. The Sankey diagram and item list are shared with the budget page and live in `index.html`
- `report.js`: the PDF report
- `lib/`: [jsPDF](https://github.com/parallax/jsPDF) 4.2.1 (MIT) and the DM Sans letters for the PDF (SIL Open Font License), loaded only when a report is made
- `config.js`: the OAuth client ID
- `dummy-budget.csv`: made-up data in the sheet's format

Icons are from [Lucide](https://lucide.dev), see `lucide-LICENSE.txt`.
