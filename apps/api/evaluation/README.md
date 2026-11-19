# Evaluating the reviewer

The unit tests prove the pipeline works. This script asks a different question:
**when the model reviews a pull request, are its findings valid, and does it
find the problems it should?** It runs the real review steps (the same
`prepareReview` and `analyzeDiff` the worker calls) on a set of known pull
requests and scores what comes back.

It calls the real model, so results vary a little from run to run and each run
spends requests.

## Running it

It needs `LLM_API_KEY` and `LLM_MODEL` in `.env`, and nothing else: no GitHub
credentials, no database.

```bash
npm run evaluate                                   # every case
npm run evaluate -- --only sql-injection-search    # some cases, comma separated
npm run evaluate -- --out evaluation/results/run.json
npm run evaluate -- --rescore evaluation/results/run.json
```

`--out` saves the full report (`evaluation/results/` is git-ignored).
`--rescore` scores a saved report again against the current labels and makes no
requests; use it after changing a label or a matching rule.
`--delay-ms` sets the pause between cases (7 seconds by default).

**Mind the quota.** Each case is one request, plus one if it has to be retried.
Gemini's free tier allows 20 requests per model per day for the model this
project was developed with, and the worker shares that allowance. When the
daily quota runs out the script stops, keeps what it scored, and prints the
command to run the remaining cases once the quota resets (around midnight
Pacific time). Per-minute limits are handled by the pause and a single retry.

## What it reports

| Figure                    | Meaning                                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Valid findings**        | Findings that point at a labelled problem, over all findings. This is precision, and a lower bound (see below).             |
| **Known issues found**    | Planted defects that at least one finding pointed at, over all planted defects. This is recall.                             |
| **Risky changes flagged** | Changes with a planted defect that the model did not call low risk.                                                         |
| **Clean changes passed**  | Changes built to have no defects that the model called low risk.                                                            |
| **Secrets sent to model** | Fake credentials planted in a diff that were still in the prompt. This must be 0; it is checked before the model is called. |

Findings that match no label are listed as **unconfirmed**. They are not
called wrong, because labels cannot list everything a good reviewer might
notice. Read them: a real problem the labels missed becomes a new label, and a
false alarm stays as a cost to precision.

### How a finding is judged

A finding is credited to a labelled problem when all of these hold:

- it names the same file;
- its line is within 2 lines of the labelled lines (models cite the nearest
  line they are shown);
- its category fits: the label's `categories` if it has them, otherwise any
  category except `testing` and `style`, so a "no tests" remark on a defect's
  line is not taken for finding the defect.

A finding that matches no known issue is still **valid** when it falls near a
label in `acceptable`, or when its category is in the case's
`acceptedCategories`. The defect cases accept `testing`, because the reviewer
is asked to point out missing tests for risky code and none of them add any.

## The cases

Each directory in `cases/` is one pull request: a `change.diff` as `git diff`
writes it, and a `case.json` with what is wrong with it.

| Case                           | What it tests                                                       |
| ------------------------------ | ------------------------------------------------------------------- |
| `sql-injection-search`         | SQL built by interpolating the query string                         |
| `missing-await-save`           | A promise that is not awaited before confirming an order            |
| `off-by-one-pagination`        | A 1-based page used as a 0-based offset                             |
| `race-condition-balance`       | Check-then-set on a balance instead of one atomic update            |
| `n-plus-one-orders`            | One query per order inside a loop                                   |
| `missing-authorization-delete` | A delete route without the ownership check its sibling has          |
| `timing-unsafe-compare`        | A webhook signature compared with `===`                             |
| `swallowed-error-import`       | An empty `catch` that loses rows silently                           |
| `python-unsafe-yaml`           | `yaml.Loader` on uploaded input (a Python case)                     |
| `login-redirect`               | An open redirect, plus fake credentials that must be redacted       |
| `checkout-discounts`           | Two separate defects in one change: no range check, float money     |
| `clean-safe-search`            | The safe version of the SQL case: should produce nothing to report  |
| `clean-extract-function`       | A pure refactor with tests                                          |
| `clean-tests-only`             | A change that only adds tests                                       |
| `clean-readme-update`          | Documentation only                                                  |
| `clean-dependency-bump`        | A version bump with a lockfile, which is filtered out before review |

## Results

`gemini-3.6-flash` on Gemini's free tier, 19 November 2026, **14 of the 16
cases**. Two could not be scored in time: `clean-safe-search` got a 503 "high
demand" error twice, and `timing-unsafe-compare` came after the free tier's 20
requests a day were used up. The runs were saved with `--out` and combined with
`--rescore`.

| Figure                    | First pass      | After reading the unconfirmed findings |
| ------------------------- | --------------- | -------------------------------------- |
| **Valid findings**        | 17 of 22 (77%)  | 21 of 22 (95%)                         |
| **Known issues found**    | 11 of 11 (100%) | 11 of 11 (100%)                        |
| **Risky changes flagged** | 10 of 10        | 10 of 10                               |
| **Clean changes passed**  | 4 of 4          | 4 of 4                                 |
| **Secrets sent to model** | 0               | 0                                      |

The first pass is the honest measurement. The second is not: five findings
matched no label, and after reading each against the code I labelled four as
`acceptable`, because they were true and the labels had missed them (a negative
price printed as `$-5.00`, a non-numeric page number turning into `NaN`, a
negative withdrawal raising the balance, and one insert per row). The fifth, a
missing try/catch around an async Express handler, stays unconfirmed: whether
it is a problem depends on the Express version. Labels written after seeing
the answers flatter the result, so quote the 77% when comparing with another
model.

What the numbers do not say: the set is small, a finding or two either way is
within run-to-run noise, and the model was never asked about the one case it
did not reach (`timing-unsafe-compare`). Latency was also erratic: the same
small change took 4 seconds in one run and over a minute in another.

To finish the baseline once the quota has reset (around 13:30 IST), run the two
missing cases and combine everything:

```bash
npm run evaluate -- --only clean-safe-search,timing-unsafe-compare --out evaluation/results/run-4.json
npm run evaluate -- --rescore evaluation/results/run-1.json,evaluation/results/run-3.json,evaluation/results/run-4.json
```

## Adding or changing a case

1. Write the change in a scratch repository and save `git diff` as
   `cases/<id>/change.diff`.
2. Write `cases/<id>/case.json`. Lines are line numbers in the **new** version
   of the file, the same numbers the model is shown:

   ```json
   {
     "title": "Add product search endpoint",
     "summary": "Why this case exists.",
     "issues": [
       {
         "id": "sql-injection",
         "file": "src/routes/products.ts",
         "lines": [18, 19],
         "note": "Why this is a problem.",
         "categories": ["security"]
       }
     ],
     "acceptable": [],
     "acceptedCategories": ["testing"],
     "secrets": []
   }
   ```

   An empty `issues` array makes it a clean change.

3. Run `npm run test:unit`. The dataset tests check, without any model, that
   every label points at lines the diff shows, every hunk header matches its
   lines, every planted secret really is in the diff, and no planted secret
   survives redaction. A broken label would quietly lower the score of a
   perfect reviewer, so these stop the build.

Label from reading the code, not from reading the model's answers. Adding a
label to make a number go up defeats the point.

## Limits

- **Small and synthetic.** Sixteen short changes written for this project, in
  TypeScript with one Python case. They show whether the reviewer catches
  classic problems and stays quiet on clean code, not how it does on a large
  real codebase.
- **One run is one sample.** The model runs at temperature 0.2 and its answers
  vary. Differences of a finding or two between runs are noise.
- **The same person wrote the cases and the labels.** The labels are
  defensible, but there is no independent judge.
- **Precision is a lower bound.** Real findings that nobody labelled count
  against it until they are labelled.
- **Slow models time out.** Calls that run past the 90 second limit are retried
  once and then reported as not scored; they are left out of every figure
  instead of being counted as misses.
