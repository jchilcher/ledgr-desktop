# Changelog

All notable changes to Ledgr will be documented in this file.

## [1.0.9] - 2026-12-21

### Added

- **Search for Duplicates** — A new button on the Transactions page lists transactions that look imported twice, including copies where the bank worded the description differently. Each match shows both copies; close matches start ticked, and ones with dates a few days apart start unticked for you to check. Your data is backed up first, and only the copies you tick are removed, keeping categories and notes.
- **Move money to checking** — When savings is part of your spending plan, the Dashboard and spending plan say how much to move from savings to checking, and by when, so checking doesn't run dry before payday.

### Changed

- **Spending plan counts every account** by default, including savings and credit cards. You can still choose which accounts count in the plan's settings.
- **Bills already paid** (or skipped) before their due date are no longer counted again in safe-to-spend.
- **Eat-out swaps** show each place's type, and home-cooking ideas are hidden until you choose to show them.

## [1.0.8] - 2026-12-09

### Added

- **Grow page** — A new page for building wealth, not just staying out of debt. It works from your own numbers, and none of it is financial or tax advice.
  - **Where your next dollar goes:** a step-by-step order (starter fund, employer match, expensive debt, emergency fund, ESPP, HSA, retirement, cheap debt), each marked done, next, or "tell us".
  - **Idle cash:** checking money not needed before payday.
  - **Path to financial freedom:** your freedom number, saving rate and years to get there, plus what saving more each month would change.
  - **Pay and taxes:** take-home by year (paychecks, bonuses, RSUs, ESPP).
  - **Mortgage:** payoff date, what extra principal saves, and a refinance break-even.
- **W-4 tune-up** — If you get a refund every year, Grow works out what to enter on a new W-4 (Step 3, or Step 4(c) if you'd owe) so the money comes in your paychecks instead. It shows how much each paycheck grows and keeps a buffer you choose. It starts from your past refunds, and you can change the amount.
- **Eat-out swaps** — Your most expensive places to eat out, with visits a month, cost per visit, this month's spending and pace, and a home version of each (by type: coffee, burritos and bowls, pizza, burgers, subs, brunch, chicken, Asian, delivery). It shows what swapping some visits would save; you choose the share of visits and what a home version costs.
- **FSA or HSA** — Compare two health plans' full yearly cost (premiums, medical bills, employer HSA deposit and tax savings) in an expected year and a bad year, and see the medical spending where the two cost the same. Expected costs start from your healthcare spending, and you can untick places HSA/FSA money can't pay for. Tax rates, state rules, coverage and the yearly IRS limits (2027 included) are all settings.
- **Ways to get ahead** — Ranked suggestions with a yearly dollar value, an action, and "Not now" for each:
  - spending compared with similar households (bundled BLS data, computed locally)
  - category budgets
  - high-yield savings
  - your ESPP
  - bills that went up in price, and insurance and internet worth shopping around
  - card rewards
  - uncategorized spending, subscriptions, and your emergency fund
- **Duplicate repair** — Finds transactions imported twice, backs up your data, then removes the extra copies while keeping links, flags and notes. Imports now compare descriptions ignoring spacing.
- **Usage-based bills** — Electric, water and similar bills are estimated for each month from their own history (following the seasons). The Recurring page shows how each one is estimated, and plans mark them "est.".
- **Better recurring detection** — Groups by merchant, ignores copies imported twice, card payments, transfers and everyday store habits, and recognises bills you already track under another name. The Dashboard prompts for bills you pay but don't track.
- **Stock income** — RSU vests and ESPP purchases are learned from the transfers they arrive as and shown as expected income in forecasts. They replace fixed "bonus" items, and safe-to-spend never counts them until they arrive.
  - Import an E*TRADE Stock Plan export for exact vests, or **enter grants by hand for any broker** (shares, first vest, how often, share sold for taxes).
  - ESPP purchases are estimated from your contribution per paycheck, using **your plan's discount and lookback**.
  - **Add the words your broker's transfers use**, or mark a source as not stock income.
- **Savings backstop** — When checking runs short but savings covers it, the Dashboard shows how much to move and by when, instead of risk mode.

### Changed

- **Price-increase alerts** skip usage-based bills by category and general words (utilities, electric, water, "City of…") rather than particular companies.

## [1.0.7] - 2026-12-01

### Added

- **Money at a glance** — The top of the Dashboard answers three questions: how much you have (spendable, set aside in savings, owed on cards), how much you've spent this month compared with what you usually spend by this point, and how much is safe to spend until your next paycheck.
- **Safe to spend until payday** — Rebuilt from scratch. It counts only your spending accounts (checking by default), keeps enough for every bill until the paycheck after next plus your usual spending for the next pay period and a cushion, and shows the result as an amount and a per-day figure. "Show the math" walks through every step: balances, paychecks, bills, the lowest point your balance reaches, and the cushion. You can choose which accounts count as spendable and set the cushion.
- **Risk mode with bill priorities** — Rank each bill as Must pay, Important, Can wait, or Can cut (Ledgr guesses from the name and category; housing, utilities, insurance, and loans start as Must pay, subscriptions as Can cut). When bills don't fit before payday, the Dashboard shows a plan: which bills to pay and when, what to pause or delay until after payday, a daily spending limit, and which companies to call ahead.
- **Learned categories** — New imports are filed using what you did with the same merchant before, not just rules. In testing on real data this filed about 87% of new transactions automatically with 99% agreement. Guesses based only on words in the name are offered as suggestions and never applied automatically.
- **Review by merchant** — The review queue groups uncategorized transactions by merchant with a suggestion and a plain-language reason for each, so one choice files every transaction from that merchant (and future ones). "Auto-file" handles everything Ledgr is confident about.
- **Find transfers** — Transactions → Find Transfers pairs card payments and moves between your own accounts (equal and opposite amounts a few days apart) so they stop counting as both spending and income. Offered automatically after an import.
- **Self-maintaining bills** — On startup and after every import, recurring items move their next date forward, expected payments are matched to the transactions that paid them, bill amounts follow what you actually pay (e.g. an escrow change), and reminders with no matching payment after 45 days are cleared. Possible duplicate items (the same bill entered twice) are flagged.
- **Out-of-date account warning** — The Dashboard warns when an account hasn't had a transaction in a while, since its balance and spending may be wrong until you import.
- **Rule health** — The Rules screen flags rules that disagree with how you categorize by hand (rules that are too broad).

### Changed

- **Your category choices are never overwritten** — Categories you pick by hand are remembered as yours; running rules or importing never changes them.
- **Rules created from a transaction** use the merchant name ("safeway") instead of the first two words of the description, which for many banks was boilerplate like "purchase authorized". Rules also match descriptions with padded spacing.
- **Readable names** — Recurring items, upcoming bills, the review queue, and the safe-to-spend breakdown show cleaned merchant names ("City of Salem") instead of raw bank text.
- **Analytics** — Tools are grouped by the question they answer (Where my money goes, Income, What's coming, When money is tight, Big picture) with plainer names; specialist tools are under "More tools".
- **Uncategorized banner** shows how much spending isn't counted in any category, and counts transactions the same way as the review queue (excluding transfers).
- **Top spending categories** shows last month, labelled, when nothing has been spent yet this month.
- **Category suggestions** are fetched in one batch instead of one request per transaction.

### Fixed

- **Dates saved a day early** — Dates typed into forms (and `YYYY-MM-DD` dates in CSV imports) were saved as UTC midnight, which shows as the previous day west of UTC. All date inputs now use local dates, and a one-time repair moves affected dates to the day you picked.
- **Recurring items stuck in the past** — Next dates were never moved forward, so upcoming bills showed months-old dates and Safe to Spend ignored every bill.
- **Bills shown as overdue after being paid** — Payments are now matched to the transactions that paid them.
- **Date ranges dropping the last day** — Spending, income vs. expenses, category trends, the transaction end-date filter, custom reports, and the Bill Calendar left out transactions on the last day of a range.
- **Month-end bills** — Bills due on the 29th–31st no longer skip February, drift in the Bill Calendar, or add an extra month of bills to Safe to Spend.
- **Bill reminders** — Weekly and biweekly bills get a reminder for every occurrence, and a bill due today is no longer marked overdue.
- **Budget periods** — Weekly periods that start in the previous month and monthly periods on the 29th–31st end on the right day; transfers and hidden transactions no longer count against budgets.
- **Review queue missed imported transactions** — Transactions filed under "Uncategorized" by imports now appear for review and in the Dashboard count.
- **Hidden transactions** were counted in the Dashboard's monthly spending and income.
- **Amount filters** — Min/max amount filters compare amounts without the sign, so "min $50" no longer hides every expense; transactions with an invalid amount can't be added.
- **Missing theme colors** — Several backgrounds, borders, and badges used undefined colors and rendered blank.

## [1.0.6] - 2026-12-01

### Added

- **Cash flow forecast based on your actual spending** — The forecast now defaults to "Recurring + recent actual spending": it measures what you really spent and earned over a recent window, subtracts what your recurring bills and paychecks explain, and projects the remainder forward. Previously the default forecast only included recurring items, so groceries, dining, gas, and other variable spending were ignored and projections were overly optimistic.
- **Forecast Method and Based On selectors** — Choose between recurring + recent actual spending (default), recurring + seasonal category trends, or recurring items only, and base the estimate on the last month, 3 months (default), 6 months, or 12 months. Your choice is remembered.
- **Forecast transparency** — An info line shows what the estimate is built from (monthly spending vs. the recurring portion), and the category breakdown now includes uncategorized spending and variable income.

### Changed

- **Dashboard balance warnings** — Now use the same forecast method as the Cash Flow Forecast page, so variable spending is reflected, and show only the most important warning per account (first negative day, otherwise first low-balance day) instead of one per day.
- **Single-account forecasts** — Count transfers and card payments out of that account, since they reduce its balance. Combined "All Accounts" forecasts still exclude them to avoid double counting.
- **Variable income is estimated conservatively** — Uses a typical month over at least 3 months, so one-off deposits (tax refunds, a single large freelance payment) are not projected as monthly income. Refunds now reduce spending in their category instead of counting as income.
- **Forecast uncertainty** — Confidence reflects only estimated (non-recurring) amounts, and the high-uncertainty warning appears once instead of on every day.
- **All Accounts forecast** — Computed in a single pass in the main process instead of being stitched together in the UI.

### Fixed

- **Bills due on the 29th–31st drifting** — Monthly, quarterly, and yearly recurring items now clamp to the end of shorter months (Jan 31 → Feb 28 → Mar 31) instead of overflowing into the next month and drifting earlier over time.
- **Account-less recurring items double counted** — Recurring items without an account were counted once per account in the All Accounts forecast; they are now counted once.
- **Late-posting bills counted twice** — Bills that post a few days after their scheduled date no longer leak into the variable spending estimate.
- **Category trends applied to the wrong account** — Seasonal category trends are now computed from the selected accounts' transactions only.
- **Splash screen missing from the installer** — The packaging rule that copied `splash.html` into the app did not take effect with the current electron-builder, so the splash window showed an error page on launch. The renderer build now emits `splash.html` alongside the app, which also fixes local `electron .` runs.
- **Date-dependent test failures** — Spending velocity and cash flow optimization tests no longer fail during the first days of a month.

## [1.0.5] - 2026-02-27

### Fixed

- **Black screen on fresh install** — Splash screen HTML was copied to the wrong path in the packaged app (`renderer/splash.html` instead of `dist/renderer/splash.html`), causing `ERR_FILE_NOT_FOUND` and an indefinite hang on startup.
- **Database locked during migration** — Legacy database migration attempted to attach the current database to itself on Windows (where `userData` and the legacy path resolve to the same location), causing "database is locked" errors on every table.
- **Splash screen hang safety net** — Added a `did-fail-load` handler so the app continues startup even if the splash screen fails to load, instead of hanging forever.

## [1.0.4] - 2026-02-23

### Fixed

- **Startup performance** — Deferred recurring payment generation to after the main window renders, with async initialization and event-loop yields between heavy init steps, improving UI responsiveness during startup.
- **About dialog URL** — Fixed incorrect URL in the About dialog.
- **Release notes duplicate link** — Guarded against duplicate Buy Me a Coffee link appearing in release notes.

## [1.0.3] - 2026-02-16

### Added

- **Recurring payment tracking** — Automatically generates expected payments from active recurring items on startup and when items are created or updated, with pending/overdue/paid status tracking per billing period.
- **Mark paid and link transactions** — Mark recurring payments as paid directly from the Bill Calendar or Recurring Items views, or link them to an existing transaction via a searchable transaction picker modal.
- **Recurring item rules** — New "Payment Rules" tab under Recurring Items for pattern-based rules that automatically match imported transactions to recurring items by description, amount range, and account filter.
- **Auto-match on import** — Imported transactions are automatically matched against recurring item rules during file import, marking the corresponding payment as paid and linking the transaction.
- **Transaction picker modal** — Reusable modal for searching and selecting transactions by description and account, used by Bill Calendar and Recurring Items for payment linking.
- **Enhanced automation rules** — Category automation rules now support additional filter conditions (amount range, account filter, income/expense direction) and extra actions (add tag, hide from reports, mark as transfer) beyond category assignment.

### Changed

- **Paycheck budgeting** — Simplified data loading to fetch all budget views in a single call instead of per-stream, improving performance and reliability.

## [1.0.2] - 2026-02-15

### Added

- **Safe to Spend** — New dashboard widget showing how much discretionary money remains after accounting for balances, upcoming bills, savings commitments, and budget spending, color-coded by health status.
- **Age of Money** — New dashboard widget displaying how many days old your spending money is, with month-over-month trend comparison.
- **What-If Mode for Cash Flow Forecast** — Toggle what-if mode directly from the forecast view to model scenario changes (pause expenses, cut category spending, add income) with a dashed overlay on the chart and an impact summary comparing original vs. modified projections.
- **Tax Lot Reports** — Generate capital gains reports by tax year with short-term vs. long-term classification, wash sale detection, and CSV export.
- **Paycheck budgeting** — New budgeting mode that allocates portions of each income stream to recurring bills, budget categories, and savings goals with an unallocated remainder view.
- **Enhanced automation rules** — Automation rules now support additional actions (auto-tag, hide from reports, mark as transfer) and new filter conditions (amount range, account, direction).
- **"All Types" sharing rules** — Sharing defaults now support an "All Types" option that applies to every entity type at once.
- **Edit sharing rules** — Existing sharing rules can now be edited in-place (entity type and permissions) instead of requiring remove and re-add.
- **Financial health score metrics** — Each health score factor now shows current vs. target values with units for a concrete view of where you stand.
- **Pre-migration database backup** — Automatically backs up the database (including WAL/SHM files) before schema or data migrations run on app update, preventing data loss from buggy migrations.

### Fixed

- **Encrypted data in analytics** — Spending, income, trends, and all engine-driven analytics now decrypt data before computing, producing correct results for encrypted households instead of operating on ciphertext.
- **Session state on startup** — Password change, sharing rules, and shared data visibility all failed until lock/unlock because the main process user session was not initialized during startup unlock.
- **Biweekly recurring dates off by one day** — Biweekly (and other recurring) payments displayed one day early in western-hemisphere timezones due to UTC midnight dates converting to the previous local day. Fixed the core date-advance function and date-only string parsing across forecast and recurring views.
- **NaN in currency displays** — Currency formatting now guards against null, undefined, and NaN values across Dashboard, Cash Flow Forecast, and Bill Calendar.
- **Lock screen user resolution** — Unlock flow now correctly resolves the authenticated user ID from the unlock result instead of always using the pre-selected member.
- **Decryption fallback safety** — Failed field decryptions now default to empty string or zero instead of silently leaving ciphertext in place, with warnings logged.
- **Seasonal pattern NaN safety** — Seasonal analysis guards against NaN/Infinity values before persisting to the database.

### Changed

- **Investments** — Tabbed interface with Holdings and Tax Reports tabs.
- **Legal documents** — Governing law jurisdiction updated from Oregon to Arizona; corrected GitHub Issues links.

## [1.0.1] - 2026-02-13

### Fixed

- **Password protection** — App closed immediately after entering password on startup instead of opening the main window.
- **Lock screen** — Users without a password saw a password prompt they couldn't get past; now shows a direct Unlock button instead.

### Added

- **Sidebar navigation** — Collapsible sidebar replaces top navigation bar for cleaner layout and easier access to all sections.
- **Analytics hub** — New unified "Analytics" section replaces separate "Reports" and "Insights" pages, with a tool-picker landing and first-run tutorials.
- **Month in Review** — Monthly spending summary with top categories, income vs. expenses, and category breakdown.
- **Year in Review** — Annual financial summary with month-over-month trends.
- **Sankey diagram** — Income-to-expense flow visualization powered by d3-sankey.
- **Transaction review queue** — Card and list modes for quickly categorizing uncategorized transactions.
- **Transaction attachments** — Attach receipts, invoices, and documents (images, PDFs, spreadsheets) to transactions.
- **Chart export** — Export any SVG chart as PNG or copy to clipboard.
- **Bank export guide** — Step-by-step instructions for exporting data from popular banks.
- **Household & multi-user** — HouseholdContext, HouseholdSettings, OwnershipSelector, ShareDialog, and PrivacySettings for per-user encryption and selective data sharing.
- **Encryption engine** — Per-user AES-256-GCM encryption with PBKDF2-derived keys and RSA-2048-OAEP keypairs for household sharing (crypto-engine, session-keys, encryption-middleware).
- **Tutorial overlay** — Contextual first-run walkthroughs for analytics tools.

### Changed

- **Reports** — Merged "Cash Flow" and "Cash Flow Forecast" into a single "Cash Flow" tab with sub-tabs for Forecast and Flow Diagram.
- **Navigation** — Consolidated view types; legacy routes (`reports`, `insights`, `import`, `rules`) redirect to new locations.
- **Dashboard** — Enhanced layout and widget set.
- **Budget goals** — Expanded goal tracking UI with additional configuration options.
- **Bill calendar** — Improved calendar layout and interaction.
- **Category manager** — Extended category management features.
- **Password settings** — Rewritten for per-user encryption model.
- **Lock screen** — Updated to support multi-user authentication.

### Removed

- **InsightsLanding** — Replaced by AnalyticsLanding.
- **security.ts** — App-level password module replaced by per-user encryption engine.

## [1.0.0] - 2026-02-12

Initial public release.

### Features

- **Transaction management** — Import from CSV, OFX/QFX, or enter manually. Duplicate detection, bulk categorization, and split transactions.
- **Smart categorization** — 550+ built-in rules with pattern matching, priority system, and learning from corrections.
- **Budget goals** — Set per-category budgets (weekly/monthly/yearly) with rollover support, spending alerts, and income allocation tracking.
- **Cash flow forecasting** — Project balances up to 5 years with confidence intervals, category trend overlays, and seasonal adjustment.
- **Recurring detection** — Automatically identify subscriptions, bills, and recurring income with payment tracking and reminders.
- **Investment tracking** — Manage holdings with tax lot cost basis, buy/sell/dividend transactions, and brokerage CSV import (Fidelity, Schwab, Vanguard, E-Trade).
- **Live prices** — Real-time quotes via Yahoo Finance with offline fallback and manual override.
- **Performance analytics** — Time-weighted and money-weighted returns, S&P 500 benchmark comparison, realized/unrealized gain tracking.
- **Net worth** — Track bank accounts, investments, manual assets, and liabilities with historical snapshots, projections, and debt payoff calculators.
- **Savings goals** — Set targets with optional account pinning, contribution tracking, milestone alerts, and projection scenarios.
- **Reports & insights** — Spending velocity, seasonal patterns, anomaly detection, subscription audit, financial health score, income analysis, category migration, and month-over-month/year-over-year comparisons.
- **Privacy first** — All data stored locally in SQLite. No cloud, no telemetry, no account registration.
- **Password protection** — Optional AES-256-GCM database encryption with auto-lock.
- **Cross-platform** — Windows (NSIS + MSI), macOS (DMG), and Linux (AppImage + DEB) installers with auto-update via GitHub Releases.
