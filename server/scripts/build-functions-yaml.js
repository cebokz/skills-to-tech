/**
 * Writes server/functions.yaml - the list of Cloud Functions to deploy.
 *
 * Why: on this Windows laptop the Firebase CLI times out asking our code which
 * functions exist. If functions.yaml is present the CLI reads it instead.
 * Run this whenever functions.js changes, then deploy:
 *   node scripts/build-functions-yaml.js
 *   firebase deploy --only functions:skillstotech      (from expo-app/)
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const port = 8900 + Math.floor(Math.random() * 90);
const child = spawn(process.execPath, [path.join(root, 'node_modules/firebase-functions/lib/bin/firebase-functions.js'), root], {
  env: { ...process.env, PORT: String(port), FUNCTIONS_CONTROL_API: 'true', GCLOUD_PROJECT: 'eduapp-5aa3d' },
  stdio: 'ignore',
});

(async () => {
  try {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await fetch(`http://127.0.0.1:${port}/__/functions.yaml`, { signal: AbortSignal.timeout(20000) });
        if (res.ok) {
          const spec = await res.text();
          fs.writeFileSync(path.join(root, 'functions.yaml'), spec + '\n'); // JSON is valid YAML
          console.log('functions.yaml written:', Object.keys(JSON.parse(spec).endpoints).join(', '));
          return;
        }
      } catch {
        /* not up yet */
      }
    }
    throw new Error('discovery server did not answer');
  } finally {
    child.kill();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
