'use strict';

const { ApiError } = require('../utils/errors');

/** Fallback for any URL that no route matched. */
function notFoundHandler(req, res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `Cannot ${req.method} ${req.path}`));
}

/**
 * Central error handler. Every failure leaves the API in one shape:
 *
 *   { "error": { "status": 400, "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details;

  if (err instanceof ApiError) {
    ({ status, code, message, details } = err);
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body contains malformed JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  } else if (typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    status = 409;
    code = 'CONFLICT';
    if (/books\.isbn/.test(err.message)) {
      message = 'A book with this ISBN already exists';
      details = [{ field: 'isbn', message: 'must be unique' }];
    } else if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      message = 'The operation conflicts with a related record';
    } else {
      message = 'The operation violates a database constraint';
    }
  } else {
    console.error(err); // unexpected: log server-side, never leak internals to the client
  }

  const body = { error: { status, code, message } };
  if (details) body.error.details = details;
  res.status(status).json(body);
}

module.exports = { notFoundHandler, errorHandler };
