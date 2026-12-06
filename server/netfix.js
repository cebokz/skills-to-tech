/**
 * Network patience for slow / high-latency connections.
 *
 * Node 20+ tries each IP address of a host for only 250 ms ("happy eyeballs")
 * before giving up on it. On a slow line (home Wi-Fi, mobile data, load-
 * shedding routers) every attempt can miss that window and the whole request
 * fails with ETIMEDOUT - even though curl/browsers connect fine. That broke
 * Firebase sign-in, Firestore, DeepSeek and SMTP intermittently (2026-12-04).
 * Giving each attempt 2.5 s fixes it; fast connections are unaffected.
 *
 * Required FIRST by index.js, functions.js and scripts.
 */
require('net').setDefaultAutoSelectFamilyAttemptTimeout(2500);
