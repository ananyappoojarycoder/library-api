'use strict';

const express = require('express');
const { NOW } = require('../db');
const { ApiError, notFound } = require('../utils/errors');
const {
  validateBody,
  parseId,
  parsePagination,
  paginationMeta,
  optionalString,
  escapeLike,
} = require('../utils/validation');
const { authorSchema } = require('../schemas');
const { listBooks } = require('../services/books');

const AUTHOR_SELECT = `
  SELECT a.id, a.name, a.bio, a.birth_year, a.created_at, a.updated_at,
         (SELECT COUNT(*) FROM books b WHERE b.author_id = a.id) AS book_count
  FROM authors a`;

module.exports = function authorsRouter(db) {
  const router = express.Router();

  const findAuthor = (id) => db.prepare(`${AUTHOR_SELECT} WHERE a.id = ?`).get(id);
  const getOr404 = (id) => {
    const author = findAuthor(id);
    if (!author) throw notFound('Author', id);
    return author;
  };

  // GET /api/authors?search=&page=&limit=
  router.get('/', (req, res) => {
    const { page, limit, offset } = parsePagination(req.query);
    const search = optionalString(req.query.search, 'search');
    const where = search ? "WHERE a.name LIKE @search ESCAPE '\\'" : '';
    const params = search ? { search: `%${escapeLike(search)}%` } : {};

    const { total } = db.prepare(`SELECT COUNT(*) AS total FROM authors a ${where}`).get(params);
    const data = db
      .prepare(`${AUTHOR_SELECT} ${where} ORDER BY a.name COLLATE NOCASE, a.id LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset });

    res.json({ data, meta: paginationMeta(total, page, limit) });
  });

  // GET /api/authors/:id
  router.get('/:id', (req, res) => {
    res.json({ data: getOr404(parseId(req.params.id)) });
  });

  // GET /api/authors/:id/books  (same filters as GET /api/books)
  router.get('/:id/books', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    res.json(listBooks(db, req.query, { authorId: id }));
  });

  // POST /api/authors
  router.post('/', (req, res) => {
    const data = validateBody(authorSchema, req.body);
    const info = db
      .prepare('INSERT INTO authors (name, bio, birth_year) VALUES (@name, @bio, @birth_year)')
      .run({ name: data.name, bio: data.bio ?? null, birth_year: data.birth_year ?? null });
    res.status(201).location(`/api/authors/${info.lastInsertRowid}`).json({
      data: findAuthor(info.lastInsertRowid),
    });
  });

  // PUT /api/authors/:id  (full replacement: omitted optional fields become null)
  router.put('/:id', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    const data = validateBody(authorSchema, req.body);
    db.prepare(
      `UPDATE authors SET name = @name, bio = @bio, birth_year = @birth_year, updated_at = ${NOW} WHERE id = @id`
    ).run({ id, name: data.name, bio: data.bio ?? null, birth_year: data.birth_year ?? null });
    res.json({ data: findAuthor(id) });
  });

  // PATCH /api/authors/:id  (partial update: only supplied fields change)
  router.patch('/:id', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    const data = validateBody(authorSchema, req.body, { partial: true });
    // Column names come from the validated schema keys, never from raw input.
    const assignments = Object.keys(data).map((col) => `${col} = @${col}`).join(', ');
    db.prepare(`UPDATE authors SET ${assignments}, updated_at = ${NOW} WHERE id = @id`).run({ ...data, id });
    res.json({ data: findAuthor(id) });
  });

  // DELETE /api/authors/:id  (refused while the author still has books)
  router.delete('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const author = getOr404(id);
    if (author.book_count > 0) {
      throw new ApiError(
        409,
        'CONFLICT',
        `Cannot delete author ${id}: ${author.book_count} book(s) still reference this author. Delete or reassign them first.`
      );
    }
    db.prepare('DELETE FROM authors WHERE id = ?').run(id);
    res.status(204).end();
  });

  return router;
};
