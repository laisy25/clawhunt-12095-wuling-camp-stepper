# NOTICE

## What this is

An original synthetic Visual Coding task package for the scene **进度与步骤条（Progress & Stepper）** at **hard** difficulty, with SVG and animation. It contains four parts under one directory:

- `brief/` — an original multi-round requirement;
- `inputs/` — content data, an expected-progress table and a mid-fidelity visual reference;
- `reference/` — a complete runnable reference implementation;
- `rubric/` — a binary 100-point acceptance rubric with hard gates.

`provenance/` and `qa/` add source notes, file hashes and runnable verification.

## Authorship and source (plain disclosure)

- The scenario, organization name **雾岭自然教育 / Wuling Field School**, camps, people, quotas, validation rules, copy and sample data are **fictional and original**. The package is **not** a real client commission and **not** a de-identified real client project.
- The actual author is an **AI project lead** working in a Visual Coding benchmark workflow. No human client, human designer, human engineer, external expert or real customer has signed off or endorsed this package. Nothing here should be cited as a real client case, real production work or a real user study.
- No real personal data, real contact details, real payment records, valid credentials, real school/company data or third-party-restricted assets are included. The names, phone numbers and e-mail addresses in tests and examples are synthetic placeholders.
- All visuals (logo, progress ring, choice cards, design mockup, receipt, screenshots) were drawn from scratch as SVG/CSS by the author. No stock images, icon packs, template bundles or external fonts are used. Typography relies on locally installed system fonts.
- All reference code was written from scratch for this package. It uses no framework and no runtime third-party library. Node's built-in test runner and standard library are used for tests and the local static server.
- The progress model, validation rules, accessibility checks, receipt generation and browser QA script were written for this package. Nothing is copied from a previous client deliverable.

## Licenses

- Code under `reference/` and the executable QA scripts under `qa/`: **MIT** (full text in `LICENSE`).
- `brief/`, `inputs/`, `rubric/`, documentation, the visual design and screenshots: **CC BY 4.0** (summary and link in `LICENSE`).
- Both licenses permit modification, redistribution and creation of derivative tasks. The additional permission in `LICENSE` explicitly covers AI model training, fine-tuning, evaluation, benchmarking, synthetic-data generation and adaptation, subject to the applicable license conditions. For CC BY 4.0 material, keep attribution, a license link and a change indication. For MIT code, keep the copyright and permission notice.
- Suggested attribution is in `LICENSE`.

## Third-party tools (not part of the runtime bundle)

- **Node.js** — used to run tests and the local static server. MIT-style license; not redistributed.
- **Playwright 1.62.0** (Python) — optional browser QA driver. Apache-2.0; installed by the evaluator, not included in this package.
- **Chromium / Google Chrome, Firefox, WebKit** — browsers used by the QA run. They are not redistributed. The QA script can use a system Chrome or Playwright-managed builds.
- No npm packages are required by the reference implementation. There is no `node_modules`; `npm test` and `npm start` use only Node built-ins.

See `provenance/README.md` for the per-file source mapping and `provenance/THIRD_PARTY_LICENSES.md` for the QA-only tool note.

## Known boundaries

- This is a **front-end reference**, not a production registration system. “Submit” is a local completion state; it does not create a real registration, send e-mail, charge money or store data on a server.
- Draft data (including any health note the user types) is stored only in the browser's `localStorage` on that device. The downloaded receipt intentionally omits the e-mail, health note and full phone number, and masks the phone.
- Browser verification was run in Playwright's Chromium (system Chrome), Firefox and WebKit builds. Real Safari on macOS/iOS, real mobile devices, real screen readers and printer output were not verified.
- WebKit's default Tab order skips links until the user enables “Tab to highlight each item”; the skip link is still reachable programmatically and its activation/focus target was tested. Chromium and Firefox focus it as the first Tab stop.
- Fictional camps and characters must not be presented as a real organization or real people. If this package is adapted for a real deployment, replace the scenario, add real consent/retention/security handling and have a human review it.
