'use strict';

const currentYear = new Date().getFullYear();

/** Validation rules for author request bodies. */
const authorSchema = {
  name: { type: 'string', required: true, minLength: 1, maxLength: 100 },
  bio: { type: 'string', nullable: true, minLength: 1, maxLength: 2000 },
  birth_year: { type: 'integer', nullable: true, min: 1000, max: currentYear },
};

/** Validation rules for book request bodies. */
const bookSchema = {
  title: { type: 'string', required: true, minLength: 1, maxLength: 200 },
  isbn: {
    type: 'string',
    nullable: true,
    // "978-0-14-143951-8" and "9780141439518" are both accepted and stored without separators.
    normalize: (s) => s.replace(/[-\s]/g, '').toUpperCase(),
    pattern: /^(\d{9}[\dX]|\d{13})$/,
    patternMessage: 'must be a valid ISBN-10 or ISBN-13 (hyphens allowed)',
  },
  published_year: { type: 'integer', nullable: true, min: 1000, max: currentYear + 1 },
  genre: { type: 'string', nullable: true, minLength: 1, maxLength: 50 },
  price: { type: 'number', nullable: true, min: 0, max: 100000, maxDecimals: 2 },
  author_id: { type: 'integer', required: true, min: 1 },
};

module.exports = { authorSchema, bookSchema };
