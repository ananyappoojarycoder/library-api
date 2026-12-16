'use strict';

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

let db;
let api;

// A fresh in-memory database for every test keeps tests independent.
beforeEach(() => {
  if (db) db.close();
  db = createDb(':memory:');
  api = request(createApp(db));
});
after(() => db && db.close());

const makeAuthor = async (overrides = {}) =>
  (await api.post('/api/authors').send({ name: 'Jane Austen', birth_year: 1775, ...overrides })).body.data;

const makeBook = async (author_id, overrides = {}) =>
  (await api.post('/api/books').send({ title: 'Emma', author_id, ...overrides })).body.data;

/* ------------------------------ system ------------------------------ */

test('GET /health reports ok', async () => {
  const res = await api.get('/health').expect(200);
  assert.equal(res.body.status, 'ok');
});

test('GET /openapi.json serves the spec', async () => {
  const res = await api.get('/openapi.json').expect(200);
  assert.equal(res.body.info.title, 'Library API');
});

test('unknown route returns a JSON 404', async () => {
  const res = await api.get('/api/nope').expect(404);
  assert.equal(res.body.error.code, 'ROUTE_NOT_FOUND');
});

/* ------------------------------ authors ----------------------------- */

test('POST /api/authors creates an author (201 + Location)', async () => {
  const res = await api.post('/api/authors').send({ name: '  Jane Austen  ', birth_year: 1775 }).expect(201);
  assert.equal(res.body.data.name, 'Jane Austen'); // trimmed
  assert.equal(res.body.data.book_count, 0);
  assert.equal(res.headers.location, `/api/authors/${res.body.data.id}`);
});

test('POST /api/authors reports every validation problem at once', async () => {
  const res = await api.post('/api/authors').send({ birth_year: 'old', extra: 1 }).expect(400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  const fields = res.body.error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ['birth_year', 'extra', 'name']);
});

test('POST rejects a future birth_year and a blank name', async () => {
  const res = await api.post('/api/authors').send({ name: '   ', birth_year: 3000 }).expect(400);
  assert.equal(res.body.error.details.length, 2);
});

test('malformed JSON returns INVALID_JSON', async () => {
  const res = await api.post('/api/authors').set('Content-Type', 'application/json').send('{"name": ').expect(400);
  assert.equal(res.body.error.code, 'INVALID_JSON');
});

test('missing body returns INVALID_BODY', async () => {
  const res = await api.post('/api/authors').expect(400);
  assert.equal(res.body.error.code, 'INVALID_BODY');
});

test('GET /api/authors/:id returns 404 for unknown and 400 for bad ids', async () => {
  assert.equal((await api.get('/api/authors/999').expect(404)).body.error.code, 'NOT_FOUND');
  assert.equal((await api.get('/api/authors/abc').expect(400)).body.error.code, 'INVALID_PARAMETER');
  await api.get('/api/authors/0').expect(400);
  await api.get('/api/authors/-1').expect(400);
});

test('GET /api/authors paginates, sorts by name and searches', async () => {
  for (const name of ['Charlie', 'alice', 'Bob', 'Alicia']) await makeAuthor({ name });

  const page1 = await api.get('/api/authors?limit=2').expect(200);
  assert.deepEqual(page1.body.data.map((a) => a.name), ['alice', 'Alicia']); // case-insensitive order
  assert.deepEqual(page1.body.meta, { page: 1, limit: 2, total: 4, total_pages: 2 });

  const page2 = await api.get('/api/authors?limit=2&page=2').expect(200);
  assert.deepEqual(page2.body.data.map((a) => a.name), ['Bob', 'Charlie']);

  const found = await api.get('/api/authors?search=ALI').expect(200);
  assert.equal(found.body.meta.total, 2);
});

test('search treats % and _ literally', async () => {
  await makeAuthor({ name: 'Plain Name' });
  const res = await api.get('/api/authors?search=%25').expect(200);
  assert.equal(res.body.meta.total, 0);
});

test('invalid pagination parameters are rejected', async () => {
  await api.get('/api/authors?limit=0').expect(400);
  await api.get('/api/authors?limit=101').expect(400);
  await api.get('/api/authors?page=-2').expect(400);
  await api.get('/api/authors?page=x').expect(400);
});

test('PUT replaces an author and resets omitted optional fields', async () => {
  const a = await makeAuthor({ bio: 'Old bio' });
  const res = await api.put(`/api/authors/${a.id}`).send({ name: 'J. Austen' }).expect(200);
  assert.equal(res.body.data.name, 'J. Austen');
  assert.equal(res.body.data.bio, null);
  assert.equal(res.body.data.birth_year, null);
  await api.put(`/api/authors/${a.id}`).send({ bio: 'no name' }).expect(400);
  await api.put('/api/authors/999').send({ name: 'X' }).expect(404);
});

test('PATCH changes only the supplied fields', async () => {
  const a = await makeAuthor({ bio: 'Keep me' });
  const res = await api.patch(`/api/authors/${a.id}`).send({ name: 'New Name' }).expect(200);
  assert.equal(res.body.data.name, 'New Name');
  assert.equal(res.body.data.bio, 'Keep me');
  const cleared = await api.patch(`/api/authors/${a.id}`).send({ bio: null }).expect(200);
  assert.equal(cleared.body.data.bio, null);
  await api.patch(`/api/authors/${a.id}`).send({}).expect(400);
  await api.patch(`/api/authors/${a.id}`).send({ name: null }).expect(400);
});

test('DELETE author: 204, then 404; blocked with 409 while books exist', async () => {
  const withBook = await makeAuthor();
  await makeBook(withBook.id);
  const blocked = await api.delete(`/api/authors/${withBook.id}`).expect(409);
  assert.equal(blocked.body.error.code, 'CONFLICT');

  const lonely = await makeAuthor({ name: 'No Books' });
  await api.delete(`/api/authors/${lonely.id}`).expect(204);
  await api.get(`/api/authors/${lonely.id}`).expect(404);
  await api.delete(`/api/authors/${lonely.id}`).expect(404);
});

/* ------------------------------- books ------------------------------ */

test('POST /api/books creates a book with nested author and normalised ISBN', async () => {
  const a = await makeAuthor();
  const res = await api
    .post('/api/books')
    .send({ title: 'Pride and Prejudice', isbn: '978-0-14-143951-8', price: 399.5, author_id: a.id })
    .expect(201);
  assert.equal(res.body.data.isbn, '9780141439518');
  assert.deepEqual(res.body.data.author, { id: a.id, name: 'Jane Austen' });
  assert.equal(res.headers.location, `/api/books/${res.body.data.id}`);
  assert.equal((await api.get(`/api/authors/${a.id}`)).body.data.book_count, 1);
});

test('POST /api/books validates fields', async () => {
  const a = await makeAuthor();
  const res = await api
    .post('/api/books')
    .send({ title: '', isbn: '12345', price: -5, published_year: 1.5, author_id: a.id })
    .expect(400);
  const fields = res.body.error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ['isbn', 'price', 'published_year', 'title']);
  await api.post('/api/books').send({ title: 'X', price: 1.999, author_id: a.id }).expect(400);
});

test('POST /api/books with an unknown author returns 422', async () => {
  const res = await api.post('/api/books').send({ title: 'Orphan', author_id: 999 }).expect(422);
  assert.equal(res.body.error.details[0].field, 'author_id');
});

test('duplicate ISBN returns 409 on create and update', async () => {
  const a = await makeAuthor();
  await makeBook(a.id, { title: 'One', isbn: '9780141439518' });
  const dup = await api.post('/api/books').send({ title: 'Two', isbn: '978-0-14-143951-8', author_id: a.id }).expect(409);
  assert.equal(dup.body.error.message, 'A book with this ISBN already exists');

  const other = await makeBook(a.id, { title: 'Three' });
  await api.patch(`/api/books/${other.id}`).send({ isbn: '9780141439518' }).expect(409);
});

test('GET /api/books supports filtering, sorting and pagination', async () => {
  const austen = await makeAuthor({ name: 'Jane Austen' });
  const narayan = await makeAuthor({ name: 'R. K. Narayan' });
  await makeBook(austen.id, { title: 'Emma', genre: 'Romance', published_year: 1815, price: 300 });
  await makeBook(austen.id, { title: 'Persuasion', genre: 'Romance', published_year: 1817, price: 250 });
  await makeBook(narayan.id, { title: 'The Guide', genre: 'Fiction', published_year: 1958, price: 350 });

  const byGenre = await api.get('/api/books?genre=romance').expect(200);
  assert.equal(byGenre.body.meta.total, 2);

  const byAuthor = await api.get(`/api/books?author_id=${narayan.id}`).expect(200);
  assert.deepEqual(byAuthor.body.data.map((b) => b.title), ['The Guide']);

  const bySearch = await api.get('/api/books?search=pers').expect(200);
  assert.deepEqual(bySearch.body.data.map((b) => b.title), ['Persuasion']);

  const byYear = await api.get('/api/books?published_year=1958').expect(200);
  assert.equal(byYear.body.meta.total, 1);

  const priceDesc = await api.get('/api/books?sort=price&order=desc').expect(200);
  assert.deepEqual(priceDesc.body.data.map((b) => b.title), ['The Guide', 'Emma', 'Persuasion']);

  const paged = await api.get('/api/books?sort=title&limit=2&page=2').expect(200);
  assert.deepEqual(paged.body.data.map((b) => b.title), ['The Guide']);
  assert.equal(paged.body.meta.total_pages, 2);

  await api.get('/api/books?sort=password').expect(400); // not in the whitelist
  await api.get('/api/books?order=sideways').expect(400);
  await api.get('/api/books?author_id=abc').expect(400);
});

test('GET /api/authors/:id/books lists only that author\'s books', async () => {
  const a = await makeAuthor();
  const b = await makeAuthor({ name: 'Someone Else' });
  await makeBook(a.id, { title: 'Mine' });
  await makeBook(b.id, { title: 'Theirs' });
  const res = await api.get(`/api/authors/${a.id}/books`).expect(200);
  assert.deepEqual(res.body.data.map((x) => x.title), ['Mine']);
  await api.get('/api/authors/999/books').expect(404);
});

test('PUT /api/books/:id replaces; PATCH updates part; both re-check the author', async () => {
  const a = await makeAuthor();
  const b = await makeAuthor({ name: 'Second' });
  const book = await makeBook(a.id, { genre: 'Drama', price: 10 });

  const put = await api.put(`/api/books/${book.id}`).send({ title: 'Renamed', author_id: b.id }).expect(200);
  assert.equal(put.body.data.title, 'Renamed');
  assert.equal(put.body.data.genre, null);
  assert.equal(put.body.data.author.id, b.id);

  const patch = await api.patch(`/api/books/${book.id}`).send({ price: 12.5 }).expect(200);
  assert.equal(patch.body.data.price, 12.5);
  assert.equal(patch.body.data.title, 'Renamed');

  await api.patch(`/api/books/${book.id}`).send({ author_id: 999 }).expect(422);
  await api.put(`/api/books/${book.id}`).send({ author_id: a.id }).expect(400);
  await api.put('/api/books/999').send({ title: 'X', author_id: a.id }).expect(404);
  await api.patch(`/api/books/${book.id}`).send({}).expect(400);
});

test('updated_at changes after an update while created_at does not', async () => {
  const a = await makeAuthor();
  const book = await makeBook(a.id);
  await new Promise((r) => setTimeout(r, 15));
  const updated = (await api.patch(`/api/books/${book.id}`).send({ title: 'Changed' })).body.data;
  assert.equal(updated.created_at, book.created_at);
  assert.notEqual(updated.updated_at, book.updated_at);
});

test('DELETE /api/books/:id returns 204 then 404', async () => {
  const a = await makeAuthor();
  const book = await makeBook(a.id);
  await api.delete(`/api/books/${book.id}`).expect(204);
  await api.get(`/api/books/${book.id}`).expect(404);
  await api.delete(`/api/books/${book.id}`).expect(404);
  // once its books are gone the author can be deleted
  await api.delete(`/api/authors/${a.id}`).expect(204);
});

test('SQL injection attempts are treated as plain data', async () => {
  const a = await makeAuthor({ name: "Robert'); DROP TABLE authors;--" });
  assert.equal(a.name, "Robert'); DROP TABLE authors;--");
  const res = await api.get("/api/authors?search=' OR 1=1 --").expect(200);
  assert.equal(res.body.meta.total, 0);
  assert.equal((await api.get('/api/authors')).body.meta.total, 1);
});
