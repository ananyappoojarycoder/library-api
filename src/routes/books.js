'use strict';

const express = require('express');
const { NOW } = require('../db');
const { ApiError, notFound } = require('../utils/errors');
const { validateBody, parseId } = require('../utils/validation');
const { bookSchema } = require('../schemas');
const { findBook, listBooks } = require('../services/books');

module.exports = function booksRouter(db) {
  const router = express.Router();

  const getOr404 = (id) => {
    const book = findBook(db, id);
    if (!book) throw notFound('Book', id);
    return book;
  };

  // A book must point at an existing author; report it as a field-level error.
  const assertAuthorExists = (authorId) => {
    const exists = db.prepare('SELECT 1 FROM authors WHERE id = ?').get(authorId);
    if (!exists) {
      throw new ApiError(422, 'UNPROCESSABLE_ENTITY', 'Referenced author does not exist', [
        { field: 'author_id', message: `author ${authorId} does not exist` },
      ]);
    }
  };

  // GET /api/books?search=&genre=&author_id=&published_year=&sort=&order=&page=&limit=
  router.get('/', (req, res) => {
    res.json(listBooks(db, req.query));
  });

  // GET /api/books/:id
  router.get('/:id', (req, res) => {
    res.json({ data: getOr404(parseId(req.params.id)) });
  });

  // POST /api/books
  router.post('/', (req, res) => {
    const data = validateBody(bookSchema, req.body);
    assertAuthorExists(data.author_id);
    const info = db
      .prepare(
        `INSERT INTO books (title, isbn, published_year, genre, price, author_id)
         VALUES (@title, @isbn, @published_year, @genre, @price, @author_id)`
      )
      .run({
        title: data.title,
        isbn: data.isbn ?? null,
        published_year: data.published_year ?? null,
        genre: data.genre ?? null,
        price: data.price ?? null,
        author_id: data.author_id,
      });
    res.status(201).location(`/api/books/${info.lastInsertRowid}`).json({
      data: findBook(db, info.lastInsertRowid),
    });
  });

  // PUT /api/books/:id  (full replacement)
  router.put('/:id', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    const data = validateBody(bookSchema, req.body);
    assertAuthorExists(data.author_id);
    db.prepare(
      `UPDATE books SET title = @title, isbn = @isbn, published_year = @published_year,
              genre = @genre, price = @price, author_id = @author_id, updated_at = ${NOW}
       WHERE id = @id`
    ).run({
      id,
      title: data.title,
      isbn: data.isbn ?? null,
      published_year: data.published_year ?? null,
      genre: data.genre ?? null,
      price: data.price ?? null,
      author_id: data.author_id,
    });
    res.json({ data: findBook(db, id) });
  });

  // PATCH /api/books/:id  (partial update)
  router.patch('/:id', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    const data = validateBody(bookSchema, req.body, { partial: true });
    if (data.author_id !== undefined) assertAuthorExists(data.author_id);
    const assignments = Object.keys(data).map((col) => `${col} = @${col}`).join(', ');
    db.prepare(`UPDATE books SET ${assignments}, updated_at = ${NOW} WHERE id = @id`).run({ ...data, id });
    res.json({ data: findBook(db, id) });
  });

  // DELETE /api/books/:id
  router.delete('/:id', (req, res) => {
    const id = parseId(req.params.id);
    getOr404(id);
    db.prepare('DELETE FROM books WHERE id = ?').run(id);
    res.status(204).end();
  });

  return router;
};
