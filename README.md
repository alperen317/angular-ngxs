# Angular NGXS

A step-by-step shipment tracking application. Each development step is a focused,
independently verifiable commit.

## Step 1: Angular setup

The standalone project uses Angular 20 and Angular CLI 20.3.43. This step sets up
Angular Router, SCSS, and the starter tests.

```sh
npm ci
npm start
```

The development server runs at `http://localhost:4200` by default.

## Verification

```sh
npm run build
npm test -- --watch=false --browsers=ChromeHeadless
```

The browser tests require Chrome. If Chrome is installed in a nonstandard
location, set the `CHROME_BIN` environment variable.
