'use strict';

// Inserts a little sample data so the API has something to return.
// Safe to re-run: it does nothing if authors already exist.
const { createDb } = require('../src/db');

const db = createDb();

const { count } = db.prepare('SELECT COUNT(*) AS count FROM authors').get();
if (count > 0) {
  console.log(`Database already has ${count} author(s); skipping seed.`);
  process.exit(0);
}

const addAuthor = db.prepare('INSERT INTO authors (name, bio, birth_year) VALUES (?, ?, ?)');
const addBook = db.prepare(
  'INSERT INTO books (title, isbn, published_year, genre, price, author_id) VALUES (?, ?, ?, ?, ?, ?)'
);

db.transaction(() => {
  const narayan = addAuthor.run('R. K. Narayan', 'Indian novelist known for the fictional town of Malgudi.', 1906).lastInsertRowid;
  const austen = addAuthor.run('Jane Austen', 'English novelist of manners and social comedy.', 1775).lastInsertRowid;
  const tagore = addAuthor.run('Rabindranath Tagore', 'Bengali polymath, poet and Nobel laureate.', 1861).lastInsertRowid;

  addBook.run('Swami and Friends', null, 1935, 'Fiction', 299.0, narayan);
  addBook.run('The Guide', null, 1958, 'Fiction', 349.5, narayan);
  addBook.run('Pride and Prejudice', '9780141439518', 1813, 'Romance', 399.0, austen);
  addBook.run('Emma', null, 1815, 'Romance', 379.0, austen);
  addBook.run('Gitanjali', null, 1910, 'Poetry', 249.0, tagore);
})();

console.log('Seeded 3 authors and 5 books.');
db.close();
