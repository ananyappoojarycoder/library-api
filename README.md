# Library API

A RESTful API for managing **authors** and their **books**, built with **Node.js**, **Express 5** and **SQLite** (`better-sqlite3`).

It demonstrates clean route design, request validation, centralised error handling, consistent JSON responses, relational data with foreign keys, interactive OpenAPI documentation, and an automated test suite.

- **10 endpoints** with full CRUD on two related resources (plus search, filtering, sorting, pagination)
- **Validation** on bodies, path parameters and query strings, with field-level error messages
- **One error format** for every failure (`400/404/409/413/422/500`)
- **Interactive docs** at `/docs` (Swagger UI) generated from [`openapi.yaml`](openapi.yaml)
- **25 automated tests** (Node's built-in test runner + Supertest) on an in-memory database

## Quick start

Requires **Node.js 18 or newer**.

```bash
git clone https://github.com/ananyappoojarycoder/library-api.git
cd library-api
npm install
npm run seed     # optional: adds 3 sample authors and 5 books
npm start        # http://localhost:3000
```

Then open **http://localhost:3000/docs** to try every endpoint in the browser, or:

```bash
curl http://localhost:3000/api/books
```

The SQLite database is created automatically at `data/library.db` on first run.

| Script | What it does |
|---|---|
| `npm start` | Start the server |
| `npm run dev` | Start with auto-restart on file changes |
| `npm run seed` | Insert sample data (does nothing if authors already exist) |
| `npm test` | Run the test suite |

Configuration (environment variables): `PORT` (default `3000`), `DB_PATH` (default `./data/library.db`).

## Data models

One author has many books. A book belongs to exactly one author.

```mermaid
erDiagram
    AUTHORS ||--o{ BOOKS : writes
    AUTHORS {
        integer id PK
        text name "required, 1-100 chars"
        text bio "nullable, max 2000"
        integer birth_year "nullable"
        text created_at
        text updated_at
    }
    BOOKS {
        integer id PK
        text title "required, 1-200 chars"
        text isbn "nullable, UNIQUE"
        integer published_year "nullable"
        text genre "nullable"
        real price "nullable, >= 0"
        integer author_id FK "required"
        text created_at
        text updated_at
    }
```

**Relationship rules**

- `books.author_id` is a foreign key to `authors.id` with `ON DELETE RESTRICT`.
  Deleting an author who still has books returns `409 Conflict` instead of silently orphaning or cascading away data.
- Creating or moving a book to a non-existent author returns `422`.
- `isbn` is unique. Hyphens are accepted on input and stripped before storing.

Full field-by-field rules are in [`docs/API.md`](docs/API.md#validation-rules).

## Endpoints

| Method | Path | Description | Success |
|---|---|---|---|
| GET | `/api/authors` | List authors (`search`, `page`, `limit`) | 200 |
| POST | `/api/authors` | Create an author | 201 |
| GET | `/api/authors/:id` | Get one author | 200 |
| PUT | `/api/authors/:id` | Replace an author | 200 |
| PATCH | `/api/authors/:id` | Partially update an author | 200 |
| DELETE | `/api/authors/:id` | Delete an author (blocked if they have books) | 204 |
| GET | `/api/authors/:id/books` | List one author's books | 200 |
| GET | `/api/books` | List books (`search`, `genre`, `author_id`, `published_year`, `sort`, `order`, `page`, `limit`) | 200 |
| POST | `/api/books` | Create a book | 201 |
| GET | `/api/books/:id` | Get one book (author nested) | 200 |
| PUT | `/api/books/:id` | Replace a book | 200 |
| PATCH | `/api/books/:id` | Partially update a book | 200 |
| DELETE | `/api/books/:id` | Delete a book | 204 |
| GET | `/health` | Health check (also verifies the database) | 200 |

Documentation:

- **Interactive:** `http://localhost:3000/docs` (Swagger UI)
- **Reference with examples:** [`docs/API.md`](docs/API.md)
- **OpenAPI 3 spec:** [`openapi.yaml`](openapi.yaml), also served at `/openapi.json`

## Examples

Create an author, then a book that belongs to them:

```bash
curl -X POST http://localhost:3000/api/authors \
  -H "Content-Type: application/json" \
  -d '{"name":"Chinua Achebe","birth_year":1930}'

curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -d '{"title":"Things Fall Apart","isbn":"978-0-385-47454-2","genre":"Fiction","price":450,"author_id":4}'
```

Search, filter and sort:

```bash
curl "http://localhost:3000/api/books?genre=romance&sort=price&order=desc&limit=2"
```

A validation failure (every problem is reported at once):

```bash
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" -d '{"title":"","price":-1}'
```

```json
{
  "error": {
    "status": 400,
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "title", "message": "must not be empty" },
      { "field": "price", "message": "must be >= 0" },
      { "field": "author_id", "message": "is required" }
    ]
  }
}
```

## Response and error format

Success responses wrap the payload in `data`; lists add pagination `meta`:

```json
{ "data": [ ... ], "meta": { "page": 1, "limit": 10, "total": 25, "total_pages": 3 } }
```

Every error uses one envelope with a stable machine-readable `code`:

```json
{ "error": { "status": 404, "code": "NOT_FOUND", "message": "Book with id 99 not found" } }
```

See [`docs/API.md`](docs/API.md#errors) for the complete table of codes.

## Project structure

```
library-api/
├── src/
│   ├── server.js              # Starts the HTTP server, handles shutdown
│   ├── app.js                 # Builds the Express app (testable factory)
│   ├── db.js                  # SQLite connection and schema
│   ├── schemas.js             # Validation rules for author and book bodies
│   ├── routes/
│   │   ├── authors.js         # /api/authors endpoints
│   │   └── books.js           # /api/books endpoints
│   ├── services/books.js      # Shared book query logic (filters, sort, paging)
│   ├── middleware/
│   │   └── errorHandler.js    # 404 handler and the central error handler
│   └── utils/
│       ├── errors.js          # ApiError class
│       └── validation.js      # Body, path and query validation helpers
├── tests/api.test.js          # 25 integration tests
├── scripts/seed.js            # Sample data
├── docs/API.md                # Endpoint reference with examples
├── openapi.yaml               # OpenAPI 3 specification
└── package.json
```

## Design decisions

- **Resource-oriented routes.** Nouns in the URL, HTTP verbs for the action, correct status codes (`201` + `Location` on create, `204` on delete).
- **`PUT` and `PATCH` are different.** `PUT` replaces the resource; `PATCH` updates only what is sent.
- **Validation lives at the edge.** A small schema-driven validator trims strings, rejects unknown fields and collects all errors, so clients fix everything in one round trip. Database `CHECK` constraints back it up.
- **SQL injection safe.** All values go through parameterised statements. The only text interpolated into SQL (sort columns, `PATCH` column names) comes from fixed whitelists, never from user input. `LIKE` wildcards in search terms are escaped.
- **Referential integrity is enforced by the database.** `PRAGMA foreign_keys = ON` is set explicitly because SQLite leaves it off by default.
- **Errors never leak internals.** Unexpected exceptions are logged server-side and returned as a generic `500`.
- **App factory.** `createApp(db)` takes a database, so tests run against a fresh in-memory SQLite instance with no mocking.

## Testing

```bash
npm test
```

The suite covers CRUD for both resources, every validation rule, pagination, filtering and sorting, the `409` and `422` relationship rules, malformed JSON, invalid IDs, unknown routes, timestamp behaviour, and SQL-injection attempts.

## Publishing to GitHub

```bash
git init -b main
git add .
git commit -m "Library REST API with Express and SQLite"
git remote add origin https://github.com/ananyappoojarycoder/library-api.git
git push -u origin main
```

(Create an empty repository named `library-api` on GitHub first, without a README, so the push is not rejected.)

## Troubleshooting

- **`npm install` fails while building `better-sqlite3`.** It normally downloads a prebuilt binary, but if none exists for your Node version it compiles from source, which needs Python and a C++ toolchain (on Windows, the "Desktop development with C++" workload from Visual Studio Build Tools). The simplest fix is to use an LTS release of Node (20 or 22), for which prebuilt binaries are available.
- **Port already in use.** Run on another port: `PORT=4000 npm start` (macOS/Linux) or `set PORT=4000 && npm start` (Windows cmd).
- **Start with a clean database.** Stop the server and delete `data/library.db*`, then run `npm run seed` again.

## Possible next steps

Authentication (JWT), rate limiting, a `members`/`loans` resource, and a Dockerfile would be natural extensions.

## License

MIT
