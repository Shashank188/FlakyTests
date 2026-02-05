import { program } from 'commander';
import { loadTestRuns, analyzeFlakiness, printSummary, generateJSONReport, printCIJSON, exportToCSV, generateHTMLReport } from './flakyDetector.js';

program
  .name('flaky-detector')
  .description('CLI tool to detect flaky tests from JSON test results')
  .version('1.0.0')
  .option('--test-path <dir>', 'directory containing test run JSON files', 'test_runs')
  .option('-o, --output <path>', 'output JSON report path', 'generated/flaky-report.json')
  .option('--fail-on-score <threshold>', 'fail process (exit 1) if avg flakiness score > threshold', '20')
  .option('--ci-json', 'print CI-compatible JSON to stdout')
  .option('--csv <path>', 'export report to CSV file')
  .option('--html', 'generate HTML report')
  .action((options) => {
    try {
      // Validate params
      const testDir = options.testPath;
      if (!testDir || typeof testDir !== 'string') {
        throw new Error('Invalid --test-path: must be valid directory string');
      }
      const thresholdStr = options.failOnScore;
      const threshold = parseInt(thresholdStr, 10);
      if (isNaN(threshold) || threshold < 0) {
        throw new Error('Invalid --fail-on-score: must be non-negative number');
      }
      if (options.output && typeof options.output !== 'string') {
        throw new Error('Invalid --output: must be valid path string');
      }
      const runs = loadTestRuns(testDir);
      const flakyTests = analyzeFlakiness(runs);
      printSummary(flakyTests, runs.length);
      generateJSONReport(flakyTests, runs.length, options.output);
      if (options.html) {
        generateHTMLReport(flakyTests);
      }
      if (options.ciJson) {
        printCIJSON(flakyTests, runs.length);
      }
      if (options.csv) {
        if (typeof options.csv !== 'string') throw new Error('Invalid --csv: must be valid path');
        exportToCSV(flakyTests, options.csv);
      }
      const avgScore = flakyTests.length ? flakyTests.reduce((sum, t) => sum + t.flakinessScore, 0) / flakyTests.length : 0;
      if (avgScore > threshold) {
        console.error(`\nFailing due to avg flakiness score ${avgScore} > ${threshold}`);
        process.exit(1);
      }
    } catch (error) {
      console.error('Error:', (error as Error).message);
      process.exit(1);
    }
  });

program.parse();
