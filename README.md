# FlakyTests

Flaky tests detector CLI tool for analyzing JSON test results from Jest/Vitest/Mocha.

## Usage
```bash
npm run build
npx flaky-detector --test-path test_runs --fail-on-score 30 --ci-json --html --csv out.csv
```

## Params & Features
- `--test-path <dir>`: Test JSON dir (default: test_runs; validated)
- `--output <path>`: JSON report path (default: generated/flaky-report.json)
- `--fail-on-score <num>`: Threshold (default 20; validated number >=0, fails CI if avg > it)
- `--ci-json`: Print CI JSON to stdout
- `--csv <path>`: Optional CSV export
- `--html`: Optional HTML report (viewer)
- All params validated; unit tests for core funcs; supports Jest/etc JSON; ESM; outputs in generated/.

JSON always; others optional. Includes 20 mocks.