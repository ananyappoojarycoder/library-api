'use strict';

/**
 * Application error that carries an HTTP status and a stable,
 * machine-readable `code` so clients never have to parse messages.
 */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const notFound = (resource, id) =>
  new ApiError(404, 'NOT_FOUND', `${resource} with id ${id} not found`);

module.exports = { ApiError, notFound };
