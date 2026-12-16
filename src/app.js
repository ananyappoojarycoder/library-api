'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const authorsRouter = require('./routes/authors');
const booksRouter = require('./routes/books');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

/**
 * Build the Express app around an already-open database.
 * Keeping this a factory lets tests inject an in-memory database.
 */
function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - started} ms)`);
      });
      next();
    });
  }

  // Interactive documentation generated from openapi.yaml
  const openapi = YAML.parse(fs.readFileSync(path.join(__dirname, '..', 'openapi.yaml'), 'utf8'));
  app.get('/openapi.json', (req, res) => res.json(openapi));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'Library API docs' }));

  app.get('/', (req, res) => {
    res.json({
      name: 'Library API',
      version: openapi.info.version,
      documentation: '/docs',
      endpoints: { authors: '/api/authors', books: '/api/books', health: '/health' },
    });
  });

  app.get('/health', (req, res) => {
    db.prepare('SELECT 1').get(); // proves the database is reachable
    res.json({ status: 'ok', uptime_seconds: Math.round(process.uptime()) });
  });

  app.use('/api/authors', authorsRouter(db));
  app.use('/api/books', booksRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
