'use strict';
/**
 * npm test entry: guards the connection to ConnectVista_test, wipes it, runs every flow file serially
 * with node:test, then drops ConnectVista_test again (set KEEP_TEST_DB=1 to keep it for inspection).
 */
const { spawnSync } = require('child_process');
const path = require('path');
const h = require('./helpers/harness');

(async () => {
  await h.dropTestDb();
  console.log(`MongoDB server version: ${await h.serverVersion()} (db: ${h.TEST_DB})`);
  await h.mongoose.disconnect();

  const files = process.argv.slice(2);
  const targets = files.length ? files : ['tests/flows/*.test.js'];
  const res = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=180000', ...targets], {
    stdio: 'inherit',
    env: process.env,
    cwd: path.join(__dirname, '..')
  });

  if (!process.env.KEEP_TEST_DB) {
    await h.dropTestDb();
    console.log(`Dropped database ${h.TEST_DB}`);
  }
  await h.mongoose.disconnect();
  process.exit(res.status === null ? 1 : res.status);
})().catch((e) => {
  console.error('Test runner failed:', e.message);
  process.exit(1);
});
