/**
 * Run the free exam voucher scan once, from this computer (server/vouchers/run.js).
 *   node server/scripts/scan-vouchers.js                 saves to Firestore vouchers/latest
 *   node server/scripts/scan-vouchers.js --file out.json saves to a file instead (and reuses it next
 *                                                        time); the next-build helper can serve it
 *                                                        to Expo Go with VOUCHERS_FILE=out.json
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs');
const { runVoucherScan } = require('../vouchers/run');

const i = process.argv.indexOf('--file');
const file = i > 0 ? process.argv[i + 1] : null;

(async () => {
  if (file) {
    const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    const result = await runVoucherScan({ previous });
    fs.writeFileSync(file, JSON.stringify(result, null, 1));
    console.log(`saved to ${file}`);
    return;
  }
  const { initializeApp, cert } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
  const ref = getFirestore().doc('vouchers/latest');
  const result = await runVoucherScan({ previous: (await ref.get()).data() });
  await ref.set(result);
  console.log('saved to Firestore vouchers/latest');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
