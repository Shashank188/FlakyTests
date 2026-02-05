// Unit tests for Flaky Detector (ESM compatible via ts-node)
const assert = require('assert');
const { loadTestRuns, analyzeFlakiness, generateRecommendations } = require('../dist/flakyDetector.js'); // built ESM but wrapped

// Run tests
console.log('Running unit tests...');
const runs = loadTestRuns('test_runs');
assert(runs.length > 0, 'Loads test runs');
assert(runs[0].testResults, 'Has testResults structure');

const sampleRuns = [{
  testResults: [
    { title: 'flakyTest', status: 'passed', duration: 100, retries: 0, failureMessages: [] },
    { title: 'flakyTest', status: 'failed', duration: 150, retries: 1, failureMessages: ['network'] }
  ]
}];
const result = analyzeFlakiness(sampleRuns);
assert(result.length > 0, 'Analyzes flakiness');
assert(result[0].flakinessScore > 20, 'Computes score');

const recs = generateRecommendations(['asyncCleanupLeak', 'highTimeVariance']);
assert(recs.length > 1, 'Generates recs');
assert(recs.includes('Ensure proper cleanup in afterEach, use async/await correctly'), 'Has cleanup rec');

console.log('All unit tests passed!');
