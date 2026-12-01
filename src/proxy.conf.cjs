const port = Number(process.env.SHIPMENTS_API_PORT ?? 3001);
if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
  throw new Error('SHIPMENTS_API_PORT must be an integer between 1 and 65535.');
}

module.exports = {
  '/api/**': { target: `http://127.0.0.1:${port}` },
};
