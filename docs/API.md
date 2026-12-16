# Library API Reference

Base URL (local): `http://localhost:3000`

This is the human-readable reference. The same contract is available as an
interactive page at **`/docs`** (Swagger UI) and as machine-readable JSON at
**`/openapi.json`** (source: [`openapi.yaml`](../openapi.yaml)).

## Contents

- [Conventions](#conventions)
- [Authors](#authors)
- [Books](#books)
- [Errors](#errors)
- [Validation rules](#validation-rules)

---

## Conventions

| Topic | Behaviour |
|---|---|
| Format | Requests and responses are JSON. Send `Content-Type: application/json` on `POST`, `PUT`, `PATCH`. |
| Success envelope | `{ "data": ... }`. Lists add `"meta": { page, limit, total, total_pages }`. |
| Timestamps | ISO-8601 UTC strings, e.g. `2026-12-15T12:29:08.233Z`. |
| Pagination | `?page=1&limit=10`. `limit` is 1-100 (default 10). |
| IDs | Positive integers, auto-assigned. |
| Created resources | `201 Created` plus a `Location` header. |
| Deletes | `204 No Content` with an empty body. |
| `PUT` vs `PATCH` | `PUT` replaces the whole resource (omitted optional fields become `null`). `PATCH` changes only the fields you send. |
| Unknown fields | Rejected with `400`, so typos never fail silently. |
| Strings | Leading/trailing whitespace is trimmed before validation and storage. |

### Status codes used

| Code | Meaning |
|---|---|
| 200 | OK |
| 201 | Created |
| 204 | Deleted, no body |
| 400 | Malformed JSON, bad parameter, or validation failure |
| 404 | Resource or route not found |
| 409 | Conflict (duplicate ISBN, or deleting an author who still has books) |
| 413 | Request body larger than 100 KB |
| 422 | Valid JSON that references something that does not exist (`author_id`) |
| 500 | Unexpected server error (details are logged, never returned) |

---

## Authors

### Author object

```json
{
  "id": 2,
  "name": "Jane Austen",
  "bio": "English novelist of manners and social comedy.",
  "birth_year": 1775,
  "book_count": 2,
  "created_at": "2026-12-15T12:29:08.233Z",
  "updated_at": "2026-12-15T12:29:08.233Z"
}
```

`book_count` is computed; it is read-only and cannot be sent in a request.

### `GET /api/authors`

List authors ordered by name (case-insensitive).

| Query | Type | Description |
|---|---|---|
| `search` | string | Substring match on name (case-insensitive) |
| `page`, `limit` | integer | Pagination |

```bash
curl "http://localhost:3000/api/authors?search=jane&limit=5"
```

```json
{
  "data": [ { "id": 2, "name": "Jane Austen", "book_count": 2, "...": "..." } ],
  "meta": { "page": 1, "limit": 5, "total": 1, "total_pages": 1 }
}
```

### `GET /api/authors/{id}`

```bash
curl http://localhost:3000/api/authors/2
```

Returns `{ "data": <Author> }`, or `404` if it does not exist, or `400` if `id` is not a positive integer.

### `GET /api/authors/{id}/books`

Lists that author's books. Accepts the same query parameters as
[`GET /api/books`](#get-apibooks) (other than `author_id`). `404` if the author does not exist.

### `POST /api/authors`

| Field | Type | Required | Rules |
|---|---|---|---|
| `name` | string | yes | 1-100 characters |
| `bio` | string or null | no | 1-2000 characters |
| `birth_year` | integer or null | no | 1000 to the current year |

```bash
curl -X POST http://localhost:3000/api/authors \
  -H "Content-Type: application/json" \
  -d '{"name":"Chinua Achebe","bio":"Nigerian novelist and critic.","birth_year":1930}'
```

`201 Created`, header `Location: /api/authors/4`:

```json
{
  "data": {
    "id": 4,
    "name": "Chinua Achebe",
    "bio": "Nigerian novelist and critic.",
    "birth_year": 1930,
    "book_count": 0,
    "created_at": "2026-12-15T12:29:09.805Z",
    "updated_at": "2026-12-15T12:29:09.805Z"
  }
}
```

### `PUT /api/authors/{id}`

Full replacement. Same body rules as `POST`. Any optional field you omit is reset to `null`.

```bash
curl -X PUT http://localhost:3000/api/authors/4 \
  -H "Content-Type: application/json" \
  -d '{"name":"Chinua Achebe"}'      # bio and birth_year become null
```

### `PATCH /api/authors/{id}`

Partial update. Send at least one field; `null` clears an optional field.

```bash
curl -X PATCH http://localhost:3000/api/authors/4 \
  -H "Content-Type: application/json" \
  -d '{"bio":"Author of Things Fall Apart."}'
```

### `DELETE /api/authors/{id}`

`204` on success. Returns `409 CONFLICT` if the author still has books
(delete or reassign those first), `404` if the author does not exist.

---

## Books

### Book object

The author is nested so clients do not need a second request.

```json
{
  "id": 3,
  "title": "Pride and Prejudice",
  "isbn": "9780141439518",
  "published_year": 1813,
  "genre": "Romance",
  "price": 399,
  "author": { "id": 2, "name": "Jane Austen" },
  "created_at": "2026-12-15T12:29:08.233Z",
  "updated_at": "2026-12-15T12:29:08.233Z"
}
```

### `GET /api/books`

| Query | Type | Description |
|---|---|---|
| `search` | string | Substring match on title (case-insensitive) |
| `genre` | string | Exact genre, case-insensitive |
| `author_id` | integer | Only books by this author |
| `published_year` | integer | Exact publication year |
| `sort` | `id` \| `title` \| `published_year` \| `price` \| `created_at` | Default `id` |
| `order` | `asc` \| `desc` | Default `asc` |
| `page`, `limit` | integer | Pagination |

Filters combine with AND.

```bash
# Romance books, most expensive first, two per page
curl "http://localhost:3000/api/books?genre=romance&sort=price&order=desc&limit=2"
```

### `GET /api/books/{id}`

Returns `{ "data": <Book> }` or `404`.

### `POST /api/books`

| Field | Type | Required | Rules |
|---|---|---|---|
| `title` | string | yes | 1-200 characters |
| `author_id` | integer | yes | Must reference an existing author |
| `isbn` | string or null | no | ISBN-10 or ISBN-13; hyphens/spaces allowed and stripped; **unique** |
| `published_year` | integer or null | no | 1000 to next year |
| `genre` | string or null | no | 1-50 characters |
| `price` | number or null | no | 0 to 100000, at most 2 decimal places |

```bash
curl -X POST http://localhost:3000/api/books \
  -H "Content-Type: application/json" \
  -d '{"title":"Things Fall Apart","isbn":"978-0-385-47454-2","published_year":1958,
       "genre":"Fiction","price":450,"author_id":4}'
```

Possible failures: `400` validation, `409` duplicate ISBN, `422` unknown `author_id`.

### `PUT /api/books/{id}`

Full replacement; `title` and `author_id` required, other fields reset to `null` if omitted.

### `PATCH /api/books/{id}`

```bash
curl -X PATCH http://localhost:3000/api/books/6 \
  -H "Content-Type: application/json" \
  -d '{"price":399.99}'
```

### `DELETE /api/books/{id}`

`204` on success, `404` if missing.

---

## Errors

Every error, from any endpoint, has this shape:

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

`details` appears only when there are field-level problems. Validation reports
**all** problems at once rather than one at a time. Branch on `code`, not on `message`.

| `code` | Status | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Body failed validation |
| `INVALID_BODY` | 400 | Body missing or not a JSON object |
| `INVALID_JSON` | 400 | Body is not parseable JSON |
| `INVALID_PARAMETER` | 400 | Bad path/query parameter (`id=abc`, `limit=500`, `sort=foo`) |
| `NOT_FOUND` | 404 | The requested record does not exist |
| `ROUTE_NOT_FOUND` | 404 | No such URL |
| `CONFLICT` | 409 | Duplicate ISBN, or author still has books |
| `UNPROCESSABLE_ENTITY` | 422 | `author_id` points to no author |
| `PAYLOAD_TOO_LARGE` | 413 | Body over 100 KB |
| `INTERNAL_ERROR` | 500 | Unexpected failure |

---

## Validation rules

Quick reference of every field-level rule.

**Author**

| Field | Rule |
|---|---|
| `name` | required string, 1-100 chars after trimming |
| `bio` | string 1-2000 chars, or `null` |
| `birth_year` | integer 1000..current year, or `null` |

**Book**

| Field | Rule |
|---|---|
| `title` | required string, 1-200 chars after trimming |
| `author_id` | required integer >= 1, must exist |
| `isbn` | `^(\d{9}[\dX]\|\d{13})$` after removing hyphens/spaces and upper-casing; unique; or `null` |
| `published_year` | integer 1000..current year + 1, or `null` |
| `genre` | string 1-50 chars, or `null` |
| `price` | number 0..100000 with at most 2 decimals, or `null` |
