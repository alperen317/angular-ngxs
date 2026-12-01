const { fork } = require('node:child_process');
const { once } = require('node:events');
const { access, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) {
    return;
  }
  const exited = once(child, 'exit');
  if (child.connected) {
    child.disconnect();
  }
  const forceStop = setTimeout(() => child.kill(), 5_000);
  try {
    const [code, signal] = await exited;
    if (code !== 0) {
      throw new Error(`Shipment test server stopped with ${signal ?? code}.`);
    }
  } finally {
    clearTimeout(forceStop);
  }
}

async function startServer(env) {
  const child = fork(join(__dirname, 'start-server.cjs'), [], {
    env,
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  let timeout;
  try {
    const url = await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Shipment test server did not start.')), 10_000);
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`Shipment test server exited with ${code}.`)));
      child.once('message', resolve);
    });
    return { child, url };
  } catch (error) {
    await stopServer(child).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function createShipmentTestServer({ frontend, count = 4 } = {}) {
  if (frontend) {
    await access(join(frontend, 'index.html'));
  }
  const directory = await mkdtemp(join(tmpdir(), 'angular-ngxs-'));
  const databasePath = join(directory, 'shipments.sqlite');
  const env = {
    ...process.env,
    SHIPMENTS_DB_PATH: databasePath,
    MOCK_SHIPMENT_COUNT: String(count),
    SHIPMENT_TEST_FRONTEND: frontend ?? '',
  };

  let server;
  async function restart() {
    if (server) {
      await stopServer(server.child);
    }
    server = await startServer(env);
  }
  async function close() {
    try {
      if (server) {
        await stopServer(server.child);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  try {
    await restart();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    get url() {
      return server.url;
    },
    databasePath,
    restart,
    close,
  };
}

module.exports = { createShipmentTestServer };
