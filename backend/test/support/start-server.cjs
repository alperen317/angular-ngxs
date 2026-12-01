require('reflect-metadata');

const { join } = require('node:path');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../../dist/app.module');

async function start() {
  if (!process.send || !process.env.SHIPMENTS_DB_PATH) {
    throw new Error('Start this server through the shipment test fixture.');
  }
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  try {
    app.setGlobalPrefix('api');
    const frontend = process.env.SHIPMENT_TEST_FRONTEND;
    if (frontend) {
      app.useStaticAssets(frontend);
      app.use((request, response, next) => {
        if (request.method === 'GET' && request.accepts('html') && !/^\/api(?:\/|$)/.test(request.path)) {
          response.sendFile(join(frontend, 'index.html'));
        } else {
          next();
        }
      });
    }

    await app.listen(0, '127.0.0.1');
    if (!process.connected) {
      await app.close();
      return;
    }
    process.once('disconnect', () => {
      app.close().catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
    });
    process.send(await app.getUrl());
  } catch (error) {
    await app.close();
    throw error;
  }
}

start().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  if (process.connected) {
    process.disconnect();
  }
});
