const fs = require('fs');
const path = require('path');

const testRunsDir = path.join(__dirname, 'test_runs');
if (!fs.existsSync(testRunsDir)) {
  fs.mkdirSync(testRunsDir);
}

const tests = [
  'userLogin',
  'dataFetch',
  'paymentProcess',
  'asyncCleanup',
  'networkCall',
  'orderDependent',
  'timeSensitive',
  'envSpecific',
  'stableTest1',
  'stableTest2'
];

const causes = ['passFailOscillation', 'retryOnly', 'orderDependent', 'networkDependence', 'asyncCleanup', 'envSpecific', 'highTimeVariance'];

for (let run = 1; run <= 20; run++) {
  const results = {
    testResults: tests.map(test => {
      let status = 'passed';
      let duration = Math.floor(Math.random() * 100) + 50;
      
      // Introduce flakiness
      if (test === 'userLogin' && run % 3 === 0) status = 'failed';
      if (test === 'dataFetch' && run % 5 === 0) status = 'failed';
      if (test === 'paymentProcess' && run > 10 && run % 2 === 0) status = 'failed';
      if (test === 'asyncCleanup' && run % 4 === 0) status = 'failed';
      if (test === 'networkCall' && run % 7 === 0) status = 'failed';
      if (test === 'orderDependent' && run % 2 === 0) status = 'failed';
      if (test === 'timeSensitive' && Math.random() > 0.7) status = 'failed';
      if (test === 'envSpecific' && run % 6 === 0) status = 'failed';
      
      // Sometimes retry
      const retries = status === 'failed' && Math.random() > 0.5 ? 1 : 0;
      
      return {
        title: test,
        status,
        duration,
        retries,
        failureMessages: status === 'failed' ? [`Failed in run ${run}`] : []
      };
    }),
    startTime: Date.now() - Math.random() * 100000,
    endTime: Date.now(),
    success: Math.random() > 0.3
  };
  
  const fileName = `test-run-${run.toString().padStart(2, '0')}.json`;
  fs.writeFileSync(path.join(testRunsDir, fileName), JSON.stringify(results, null, 2));
  console.log(`Generated ${fileName}`);
}
