'use strict';

const { createDb } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

const db = createDb();
const app = createApp(db);

const server = app.listen(PORT, () => {
  console.log(`Library API listening on http://localhost:${PORT}`);
  console.log(`Interactive docs:        http://localhost:${PORT}/docs`);
});

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
