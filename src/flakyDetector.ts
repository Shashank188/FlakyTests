import * as fs from 'fs';
import * as path from 'path';

interface TestResult {
  title: string;
  status: 'passed' | 'failed';
  duration: number;
  retries: number;
  failureMessages: string[];
}

interface TestRun {
  testResults: TestResult[];
  startTime: number;
  endTime: number;
  success: boolean;
}

interface FlakyTest {
  title: string;
  flakinessScore: number;
  failureRate: number;
  classifications: string[];
  recommendations: string[];
  passRuns: number;
  failRuns: number;
  avgDuration: number;
  durationVariance: number;
  retryRate: number;
}

const CLASSIFICATIONS = {
  PASS_FAIL_OSCILLATION: 'passFailOscillation',
  RETRY_ONLY_FAILURE: 'retryOnlyFailure',
  ORDER_DEPENDENT: 'orderDependent',
  NETWORK_DEPENDENCE: 'networkDependence',
  ASYNC_CLEANUP_LEAK: 'asyncCleanupLeak',
  ENV_SPECIFIC: 'environmentSpecific',
  HIGH_TIME_VARIANCE: 'highTimeVariance',
  TIME_SENSITIVE: 'timeSensitive'
};

function loadTestRuns(dir: string): TestRun[] {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Invalid test directory: ${dir}`);
  }
  const files = fs.readdirSync(dir).filter((f: string) => f.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`No JSON files found in ${dir}`);
  }
  return files.map((file: string) => {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    const parsed = JSON.parse(content);
    // Validate structure for Jest/Vitest/Mocha style
    if (!parsed || !Array.isArray(parsed.testResults)) {
      throw new Error(`Invalid test result format in ${file}: missing testResults array`);
    }
    parsed.testResults.forEach((test: any, idx: number) => {
      if (!test.title || !['passed', 'failed'].includes(test.status)) {
        throw new Error(`Invalid test entry in ${file} at index ${idx}`);
      }
    });
    return parsed;
  });
}

function analyzeFlakiness(runs: TestRun[]): FlakyTest[] {
  const testMap = new Map<string, { passes: number, fails: number, durations: number[], retries: number[], classifications: Set<string> }>();

  runs.forEach(run => {
    run.testResults.forEach(test => {
      if (!testMap.has(test.title)) {
        testMap.set(test.title, { passes: 0, fails: 0, durations: [], retries: [], classifications: new Set() });
      }
      const entry = testMap.get(test.title)!;
      if (test.status === 'passed') {
        entry.passes++;
      } else {
        entry.fails++;
      }
      entry.durations.push(test.duration);
      entry.retries.push(test.retries);

      // Classify based on patterns
      if (test.status === 'failed' && test.retries > 0) {
        entry.classifications.add(CLASSIFICATIONS.RETRY_ONLY_FAILURE);
      }
      if (test.failureMessages.some(msg => msg.toLowerCase().includes('network') || test.title.toLowerCase().includes('network'))) {
        entry.classifications.add(CLASSIFICATIONS.NETWORK_DEPENDENCE);
      }
      if (test.title.toLowerCase().includes('async') || test.title.toLowerCase().includes('cleanup')) {
        entry.classifications.add(CLASSIFICATIONS.ASYNC_CLEANUP_LEAK);
      }
      if (test.title.toLowerCase().includes('order') || test.title.toLowerCase().includes('dependent')) {
        entry.classifications.add(CLASSIFICATIONS.ORDER_DEPENDENT);
      }
      if (test.title.toLowerCase().includes('env') || test.title.toLowerCase().includes('specific')) {
        entry.classifications.add(CLASSIFICATIONS.ENV_SPECIFIC);
      }
      if (test.title.toLowerCase().includes('time')) {
        entry.classifications.add(CLASSIFICATIONS.TIME_SENSITIVE);
      }
    });
  });

  const flakyTests: FlakyTest[] = [];
  testMap.forEach((data, title) => {
    const totalRuns = data.passes + data.fails;
    if (totalRuns < 5) return; // Need enough runs

    const failureRate = data.fails / totalRuns;
    const avgDuration = data.durations.reduce((a, b) => a + b, 0) / data.durations.length;
    const variance = data.durations.reduce((sum, d) => sum + Math.pow(d - avgDuration, 2), 0) / data.durations.length;
    const durationVariance = Math.sqrt(variance);
    const retryRate = data.retries.reduce((a, b) => a + b, 0) / data.retries.length;

    let score = failureRate * 100;
    if (durationVariance > 50) {
      score += 30;
      data.classifications.add(CLASSIFICATIONS.HIGH_TIME_VARIANCE);
    }
    if (retryRate > 0.5) score += 20;
    if (data.passes > 0 && data.fails > 0) {
      score += 25;
      data.classifications.add(CLASSIFICATIONS.PASS_FAIL_OSCILLATION);
    }
    score = Math.min(100, Math.max(0, score));

    const classifications = Array.from(data.classifications);
    const recommendations = generateRecommendations(classifications);

    if (score > 20 || failureRate > 0.1) { // Threshold for flaky
      flakyTests.push({
        title,
        flakinessScore: Math.round(score),
        failureRate: Math.round(failureRate * 100),
        classifications,
        recommendations,
        passRuns: data.passes,
        failRuns: data.fails,
        avgDuration: Math.round(avgDuration),
        durationVariance: Math.round(durationVariance),
        retryRate: Math.round(retryRate * 100)
      });
    }
  });

  return flakyTests.sort((a, b) => b.flakinessScore - a.flakinessScore);
}

function generateRecommendations(classifications: string[]): string[] {
  const recs: string[] = [];
  if (classifications.includes(CLASSIFICATIONS.PASS_FAIL_OSCILLATION)) {
    recs.push('Run tests in isolation to avoid interference');
  }
  if (classifications.includes(CLASSIFICATIONS.RETRY_ONLY_FAILURE)) {
    recs.push('Investigate intermittent failures, add retries only as last resort');
  }
  if (classifications.includes(CLASSIFICATIONS.ORDER_DEPENDENT)) {
    recs.push('Make tests independent, avoid shared state');
  }
  if (classifications.includes(CLASSIFICATIONS.NETWORK_DEPENDENCE)) {
    recs.push('Use mocks for network calls, add retry logic with backoff');
  }
  if (classifications.includes(CLASSIFICATIONS.ASYNC_CLEANUP_LEAK)) {
    recs.push('Ensure proper cleanup in afterEach, use async/await correctly');
  }
  if (classifications.includes(CLASSIFICATIONS.ENV_SPECIFIC)) {
    recs.push('Standardize test environment, use env vars for config');
  }
  if (classifications.includes(CLASSIFICATIONS.HIGH_TIME_VARIANCE) || classifications.includes(CLASSIFICATIONS.TIME_SENSITIVE)) {
    recs.push('Increase timeouts, avoid time-based assertions, mock timers');
  }
  if (recs.length === 0) recs.push('Add more stability measures like retries and mocks');
  return recs;
}

function printSummary(flakyTests: FlakyTest[], totalRuns: number) {
  console.log('\n=== Flaky Tests Detector Report ===');
  console.log(`Analyzed ${totalRuns} test runs`);
  console.log(`Detected ${flakyTests.length} flaky tests\n`);

  flakyTests.forEach((test, i) => {
    console.log(`${i+1}. ${test.title}`);
    console.log(`   Flakiness Score: ${test.flakinessScore}/100`);
    console.log(`   Failure Rate: ${test.failureRate}% (${test.failRuns}/${test.passRuns + test.failRuns} runs)`);
    console.log(`   Classifications: ${test.classifications.join(', ')}`);
    console.log(`   Avg Duration: ${test.avgDuration}ms (variance: ${test.durationVariance}ms)`);
    console.log(`   Recommendations:`);
    test.recommendations.forEach(rec => console.log(`     - ${rec}`));
    console.log('');
  });

  if (flakyTests.length === 0) {
    console.log('No flaky tests detected. All tests are stable!');
  }
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function generateJSONReport(flakyTests: FlakyTest[], totalRuns: number, outputPath: string = 'generated/flaky-report.json') {
  ensureDir('generated');
  const report = {
    summary: {
      totalRuns,
      flakyTestsCount: flakyTests.length,
      topFlakyScore: flakyTests[0]?.flakinessScore || 0
    },
    flakyTests,
    generatedAt: new Date().toISOString()
  };
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  console.log(`\nJSON report saved to ${outputPath}`);
}

function printCIJSON(flakyTests: FlakyTest[], totalRuns: number) {
  const avgScore = flakyTests.length ? flakyTests.reduce((sum, t) => sum + t.flakinessScore, 0) / flakyTests.length : 0;
  const ciReport = {
    ciCompatible: true,
    totalRuns,
    flakyTestsCount: flakyTests.length,
    avgFlakinessScore: Math.round(avgScore),
    maxFlakinessScore: flakyTests[0]?.flakinessScore || 0,
    flakyTests: flakyTests.map(t => ({
      test: t.title,
      score: t.flakinessScore,
      failureRate: t.failureRate,
      classifications: t.classifications
    })),
    timestamp: new Date().toISOString()
  };
  console.log(JSON.stringify(ciReport));
}

function exportToCSV(flakyTests: FlakyTest[], outputPath: string = 'generated/flaky-report.csv') {
  ensureDir('generated');
  let csv = 'Test,FlakinessScore,FailureRate,Classifications,AvgDuration,DurationVariance,RetryRate,Recommendations\n';
  flakyTests.forEach(t => {
    const recs = t.recommendations.join('; ');
    const classes = t.classifications.join('; ');
    csv += `"${t.title}",${t.flakinessScore},${t.failureRate},"${classes}",${t.avgDuration},${t.durationVariance},${t.retryRate},"${recs}"\n`;
  });
  fs.writeFileSync(outputPath, csv);
  console.log(`\nCSV report saved to ${outputPath}`);
}

function generateHTMLReport(flakyTests: FlakyTest[]) {
  ensureDir('generated');
  const html = `<!DOCTYPE html>
<html>
<head><title>Flaky Tests Report</title>
<style>body{font-family:Arial;margin:20px} table{border-collapse:collapse;width:100%} th,td{border:1px solid #ddd;padding:8px;text-align:left} th{background:#f2f2f2}</style>
</head>
<body>
<h1>Flaky Tests Report</h1>
<p>Generated at: ${new Date().toISOString()}</p>
<table>
<tr><th>Test</th><th>Score</th><th>Failure %</th><th>Classifications</th><th>Avg Duration</th><th>Recommendations</th></tr>
${flakyTests.map(t => `
<tr>
<td>${t.title}</td>
<td>${t.flakinessScore}/100</td>
<td>${t.failureRate}%</td>
<td>${t.classifications.join(', ')}</td>
<td>${t.avgDuration}ms (var: ${t.durationVariance})</td>
<td>${t.recommendations.join('<br>')}</td>
</tr>`).join('')}
</table>
</body>
</html>`;
  fs.writeFileSync('generated/flaky-report.html', html);
  console.log('\nHTML report saved to generated/flaky-report.html');
}

export { analyzeFlakiness, loadTestRuns, printSummary, generateJSONReport, printCIJSON, exportToCSV, generateHTMLReport, generateRecommendations, type FlakyTest };
