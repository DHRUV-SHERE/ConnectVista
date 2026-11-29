# Backend integration tests

`npm test` runs end-to-end flows (`tests/flows/*.test.js`, node:test + fetch, no extra dependencies) against the real
Express app on an ephemeral port and a real MongoDB.

## Database (safety)
- Uses **only** the database `ConnectVista_test`. Provide `MONGODB_TEST_URI` (must end in `/ConnectVista_test`), or the
  runner derives it from `MONGODB_URI` by replacing the database name `ConnectVista` (query string preserved).
- The harness throws unless the connected db name is exactly `ConnectVista_test`. The runner wipes that database before the
  run and drops it afterwards (`KEEP_TEST_DB=1` keeps it). If the Atlas user lacks `dropDatabase`, collections are dropped instead.
- Indexes are built with `AUTO_INDEX=true`; the partial unique booking-slot index needs MongoDB >= 6.0.

## Stubbed services
Razorpay (orders/payments.fetch/refund; checkout and webhook HMACs are computed with fake secrets), Cloudinary uploads,
nodemailer / email service, geocoding, and every outbound http(s) request is blocked. JWT secrets etc. are set in the test process only.

## Socket flow
`09-socket` needs `socket.io-client` (not a project dependency): `npm i --no-save socket.io-client`, or point
`SOCKET_IO_CLIENT_PATH` at a `node_modules` directory containing it. It is skipped otherwise.

Run one flow: `node tests/run.js tests/flows/03-bookings.test.js`. Never run two runners at once (they share the test db).
