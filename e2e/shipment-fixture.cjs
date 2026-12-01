const { resolve } = require('node:path');
const { test: base, expect } = require('@playwright/test');
const { createShipmentTestServer } = require('../backend/test/support/shipment-test-server.cjs');

const test = base.extend({
  baseURL: async ({}, use) => {
    const frontend = resolve(__dirname, '../dist/angular-ngxs/browser');
    const server = await createShipmentTestServer({ frontend });
    try {
      await use(server.url);
    } finally {
      await server.close();
    }
  },
});

module.exports = { test, expect };
