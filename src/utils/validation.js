'use strict';

const { ApiError } = require('./errors');

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

/* ------------------------------------------------------------------ */
/* Path / query parameter helpers                                      */
/* ------------------------------------------------------------------ */

function invalidParam(field, message) {
  return new ApiError(400, 'INVALID_PARAMETER', `Invalid parameter "${field}": ${message}`, [
    { field, message },
  ]);
}

/** Parse a positive-integer path parameter such as :id. */
function parseId(raw, field = 'id') {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw invalidParam(field, 'must be a positive integer');
  }
  return Number(raw);
}

/** Parse an optional integer query parameter with bounds. */
function parseIntQuery(raw, { name, defaultValue, min, max }) {
  if (raw === undefined) return defaultValue;
  if (typeof raw !== 'string' || !/^-?\d+$/.test(raw)) {
    throw invalidParam(name, `must be an integer between ${min} and ${max}`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw invalidParam(name, `must be an integer between ${min} and ${max}`);
  }
  return n;
}

/** Parse an optional string query parameter (trimmed, length-limited). */
function optionalString(raw, name, maxLength = 100) {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') throw invalidParam(name, 'must be a single string value');
  const trimmed = raw.trim();
  if (trimmed.length > maxLength) throw invalidParam(name, `must be at most ${maxLength} characters`);
  return trimmed === '' ? undefined : trimmed;
}

/** Parse an optional query parameter restricted to a fixed set of values. */
function parseEnum(raw, allowed, name, defaultValue) {
  if (raw === undefined) return defaultValue;
  const value = typeof raw === 'string' ? raw.toLowerCase() : raw;
  if (!allowed.includes(value)) {
    throw invalidParam(name, `must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

function parsePagination(query) {
  const page = parseIntQuery(query.page, { name: 'page', defaultValue: 1, min: 1, max: 1e9 });
  const limit = parseIntQuery(query.limit, {
    name: 'limit',
    defaultValue: DEFAULT_LIMIT,
    min: 1,
    max: MAX_LIMIT,
  });
  return { page, limit, offset: (page - 1) * limit };
}

function paginationMeta(total, page, limit) {
  return { page, limit, total, total_pages: Math.ceil(total / limit) };
}

/** Escape % _ \ so user input is matched literally inside LIKE. */
function escapeLike(text) {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/* ------------------------------------------------------------------ */
/* Request-body validation                                             */
/* ------------------------------------------------------------------ */

function checkValue(rule, value, out, key) {
  switch (rule.type) {
    case 'string': {
      if (typeof value !== 'string') return 'must be a string';
      let text = value.trim();
      if (rule.normalize) text = rule.normalize(text);
      if (rule.minLength !== undefined && text.length < rule.minLength) {
        return rule.minLength === 1 ? 'must not be empty' : `must be at least ${rule.minLength} characters`;
      }
      if (rule.maxLength !== undefined && text.length > rule.maxLength) {
        return `must be at most ${rule.maxLength} characters`;
      }
      if (rule.pattern && !rule.pattern.test(text)) {
        return rule.patternMessage || 'has an invalid format';
      }
      out[key] = text;
      return null;
    }
    case 'integer': {
      if (typeof value !== 'number' || !Number.isInteger(value)) return 'must be an integer';
      if (rule.min !== undefined && value < rule.min) return `must be >= ${rule.min}`;
      if (rule.max !== undefined && value > rule.max) return `must be <= ${rule.max}`;
      out[key] = value;
      return null;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a number';
      if (rule.min !== undefined && value < rule.min) return `must be >= ${rule.min}`;
      if (rule.max !== undefined && value > rule.max) return `must be <= ${rule.max}`;
      if (rule.maxDecimals !== undefined) {
        const factor = 10 ** rule.maxDecimals;
        if (Math.round(value * factor) / factor !== value) {
          return `must have at most ${rule.maxDecimals} decimal places`;
        }
      }
      out[key] = value;
      return null;
    }
    default:
      return 'has an unsupported rule type';
  }
}

/**
 * Validate a JSON body against a schema.
 *
 *  schema  { field: { type, required, nullable, min, max, minLength, ... } }
 *  partial true for PATCH: required fields become optional, but at least
 *          one known field must be present.
 *
 * Returns an object containing only validated (and trimmed/normalised)
 * values. Unknown fields are rejected so typos never fail silently.
 * Throws ApiError(400, VALIDATION_ERROR) listing every problem found.
 */
function validateBody(schema, body, { partial = false } = {}) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(
      400,
      'INVALID_BODY',
      'Request body must be a JSON object (send the header Content-Type: application/json)'
    );
  }

  const errors = [];
  const out = {};

  for (const key of Object.keys(body)) {
    if (!Object.hasOwn(schema, key)) errors.push({ field: key, message: 'is not an allowed field' });
  }

  for (const [key, rule] of Object.entries(schema)) {
    const value = body[key];
    if (value === undefined) {
      if (rule.required && !partial) errors.push({ field: key, message: 'is required' });
      continue;
    }
    if (value === null) {
      if (rule.nullable) out[key] = null;
      else errors.push({ field: key, message: 'must not be null' });
      continue;
    }
    const problem = checkValue(rule, value, out, key);
    if (problem) errors.push({ field: key, message: problem });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', errors);
  }
  if (partial && Object.keys(out).length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', [
      { field: 'body', message: 'must contain at least one updatable field' },
    ]);
  }
  return out;
}

module.exports = {
  parseId,
  parseIntQuery,
  optionalString,
  parseEnum,
  parsePagination,
  paginationMeta,
  escapeLike,
  validateBody,
};
