'use strict';

const {
  parsePagination,
  paginationMeta,
  parseIntQuery,
  parseEnum,
  optionalString,
  escapeLike,
} = require('../utils/validation');

const BOOK_SELECT = `
  SELECT b.id, b.title, b.isbn, b.published_year, b.genre, b.price,
         b.author_id, a.name AS author_name, b.created_at, b.updated_at
  FROM books b
  JOIN authors a ON a.id = b.author_id`;

// Whitelist: user input only ever selects a key, never becomes raw SQL.
const SORTABLE = {
  id: 'b.id',
  title: 'b.title COLLATE NOCASE',
  published_year: 'b.published_year',
  price: 'b.price',
  created_at: 'b.created_at',
};

/** Turn a joined DB row into the public JSON shape (author nested). */
function toBook(row) {
  if (!row) return row;
  const { author_id, author_name, ...book } = row;
  return { ...book, author: { id: author_id, name: author_name } };
}

function findBook(db, id) {
  return toBook(db.prepare(`${BOOK_SELECT} WHERE b.id = ?`).get(id));
}

/**
 * Shared by GET /api/books and GET /api/authors/:id/books.
 * Supports: search, genre, author_id, published_year, sort, order, page, limit.
 */
function listBooks(db, query, { authorId } = {}) {
  const { page, limit, offset } = parsePagination(query);
  const conditions = [];
  const params = {};

  const search = optionalString(query.search, 'search');
  if (search) {
    conditions.push("b.title LIKE @search ESCAPE '\\'");
    params.search = `%${escapeLike(search)}%`;
  }

  const genre = optionalString(query.genre, 'genre', 50);
  if (genre) {
    conditions.push('b.genre = @genre COLLATE NOCASE');
    params.genre = genre;
  }

  let filterAuthor = authorId;
  if (filterAuthor === undefined && query.author_id !== undefined) {
    filterAuthor = parseIntQuery(query.author_id, {
      name: 'author_id',
      min: 1,
      max: Number.MAX_SAFE_INTEGER,
    });
  }
  if (filterAuthor !== undefined) {
    conditions.push('b.author_id = @author_id');
    params.author_id = filterAuthor;
  }

  if (query.published_year !== undefined) {
    params.published_year = parseIntQuery(query.published_year, {
      name: 'published_year',
      min: 1000,
      max: 9999,
    });
    conditions.push('b.published_year = @published_year');
  }

  const sort = parseEnum(query.sort, Object.keys(SORTABLE), 'sort', 'id');
  const order = parseEnum(query.order, ['asc', 'desc'], 'order', 'asc').toUpperCase();

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM books b ${where}`).get(params);
  const rows = db
    .prepare(
      `${BOOK_SELECT} ${where}
       ORDER BY ${SORTABLE[sort]} ${order}, b.id ASC
       LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit, offset });

  return { data: rows.map(toBook), meta: paginationMeta(total, page, limit) };
}

module.exports = { BOOK_SELECT, toBook, findBook, listBooks };
