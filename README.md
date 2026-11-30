# City service

A backend service for city data in the USA and Canada, built with **TypeScript,
NestJS and PostgreSQL**.

| Part | What it does                                              | Main endpoint              |
| ---- | --------------------------------------------------------- | -------------------------- |
| 1    | Admins create, read, update, delete and restore cities    | `/cities`                  |
| 2    | Public autocomplete with a relevance score from 0 to 1    | `GET /suggestions`         |
| 3    | Counts how often each city is suggested and ranks them    | `GET /suggestions/popular` |

All three share one PostgreSQL database, so an admin change is visible to the next
search. There is also a small [web console](#web-console) for trying everything in
a browser.

## Contents

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Part 1: city management](#part-1-city-management)
- [Part 2: suggestions](#part-2-suggestions)
- [Part 3: suggestion popularity](#part-3-suggestion-popularity)
- [Consistency and concurrency](#consistency-and-concurrency)
- [Performance and traffic](#performance-and-traffic)
- [Testing](#testing)
- [Design decisions](#design-decisions)
- [Assumptions and limitations](#assumptions-and-limitations)
- [Running in production](#running-in-production)
- [Reference](#reference)

## Quick start

**You need** Node.js 22.12 or newer, and Docker with Docker Compose.

```sh
cp .env.example .env            # once; holds the local admin API key
docker compose up -d --wait     # PostgreSQL
npm ci
npm run build
npm run start:prod
```

On start the service applies pending migrations, loads the data set if this
database has never had it (7,237 cities), and prints:

```
Server running at http://127.0.0.1:3000/suggestions
```

| Open                                                                                        | To see                                   |
| ------------------------------------------------------------------------------------------- | ---------------------------------------- |
| <http://127.0.0.1:3000/suggestions?q=Victor&latitude=49.24966&longitude=-123.11934>        | The sample suggestion request            |
| <http://127.0.0.1:3000/suggestions/popular>                                                 | The most suggested cities                |
| <http://127.0.0.1:3000/ui/>                                                                 | The web console                          |
| <http://127.0.0.1:3000/health>                                                              | 200 if the database answers, otherwise 503 |

- **Stop:** `Ctrl+C`, then `docker compose stop`.
- **Start from an empty database:** `docker compose down -v` (deletes all local
  data).
- **Port 5432 already in use:** set `POSTGRES_PORT` in `.env` and use the same
  port in `DATABASE_URL`.
- **After changing code:** run `npm run build` and restart the service.

### See all three parts in two minutes

The commands are for bash or Git Bash. The [web console](#web-console) does the
same in a browser.

```sh
BASE=http://127.0.0.1:3000
KEY=local-development-admin-key   # the value in .env

# Part 1: create a city. Note the "id" in the answer.
curl -X POST $BASE/cities \
  -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"name":"Testabad","country":"CA","region":"BC","latitude":49.3,"longitude":-123.1,"population":25000}'
ID=1000000000                     # replace with that id

# Part 2: it is suggested at once. Score 0.643, or 0.789 seen from Vancouver.
curl "$BASE/suggestions?q=testab"
curl "$BASE/suggestions?q=testab&latitude=49.24966&longitude=-123.11934"

# Part 3: it has been counted twice (counts are saved about once a second).
sleep 2 && curl "$BASE/suggestions/popular?limit=100"

# Hide it, check that it is gone, bring it back.
curl -X DELETE "$BASE/cities/$ID?soft=true" -H "X-API-Key: $KEY"
curl "$BASE/suggestions?q=testab"                      # {"suggestions":[]}
curl -X POST "$BASE/cities/$ID/restore" -H "X-API-Key: $KEY"

# Clean up for good.
curl -X DELETE "$BASE/cities/$ID?soft=false" -H "X-API-Key: $KEY"
```

On a database that has been searched a lot, a new city may rank below the first
100 in the popular list.

## Architecture

```mermaid
flowchart LR
    admin(["Admin<br/>X-API-Key"])
    user(["Public client"])

    subgraph service["City service (NestJS, one or more instances)"]
        direction TB
        limit["Rate limit per client IP"]
        cities["Cities module<br/>validation, admin guard, CRUD"]
        suggest["Suggestions module<br/>normalise, rank, name"]
        counter["Suggestion counter<br/>in-memory totals"]
        popular["Popularity query"]
    end

    subgraph db["PostgreSQL"]
        t1[("cities")]
        t2[("city_suggestion_counts")]
    end

    admin --> limit
    user --> limit
    limit --> cities
    limit --> suggest
    limit --> popular
    cities -- "read and write" --> t1
    suggest -- "one SELECT" --> t1
    suggest -. "city ids, no waiting" .-> counter
    counter -- "one batched upsert per second" --> t2
    popular --> t2
    popular --> t1
```

Two properties drive the design:

1. **One source of truth.** Suggestions read the same table admins write. There
   is no cache or copy that could show a deleted city.
2. **No writes on the search path.** A search does one read. Counting happens in
   memory and is saved later in batches.

### Request pipeline

Every API request passes the same steps, in this order. Each step can end the
request with the status shown.

```mermaid
flowchart LR
    a["Request"] --> b["Rate limit<br/>429"]
    b --> c["Admin guard<br/>401<br/>admin routes only"]
    c --> d["Validation<br/>400"]
    d --> e["Controller"] --> f["Service<br/>business rules<br/>400, 404, 409"] --> g["Repository<br/>SQL"] --> h[("PostgreSQL")]
```

The key is checked before the body is validated, so a caller without it learns
nothing about the input rules.

### Startup

```mermaid
sequenceDiagram
    participant S as Service
    participant D as PostgreSQL
    S->>S: Validate environment variables (fail fast)
    S->>D: Lock, then apply pending migrations in one transaction
    S->>D: Lock, then check the data_seeds marker
    alt data set never loaded
        S->>D: Insert 7,237 cities and the marker in one transaction
    else already loaded
        D-->>S: Nothing to do
    end
    S->>S: Listen and print "Server running at ..."
```

The locks are PostgreSQL advisory locks, so several instances can start at the
same time. The data is loaded only once: a restart never undoes an admin's edits
or brings back a deleted city.

### Data model

```mermaid
erDiagram
    cities ||--o| city_suggestion_counts : "has"
    cities {
        bigint id PK
        text name
        text search_name "normalised, indexed"
        text country "CA or US"
        text region "optional"
        double latitude
        double longitude
        bigint population
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "null means live"
    }
    city_suggestion_counts {
        bigint city_id PK, FK
        bigint suggestion_count
    }
    data_seeds {
        text name PK
        timestamptz applied_at
    }
```

| Choice                                        | Reason                                                             |
| --------------------------------------------- | ------------------------------------------------------------------ |
| Check constraints on country, ranges, region  | The database rejects bad data even if the application has a bug    |
| `deleted_at` instead of a boolean             | Records when, and drives the order of the deleted list             |
| Separate counter table                        | Frequent counter updates never lock or bloat city rows             |
| `ON DELETE CASCADE` on counts                 | A permanent delete removes the count automatically                 |
| New ids start at 1,000,000,000                | Loaded cities keep their GeoNames id and the two ranges never meet |
| Partial index on suggestable cities           | Small, and matches the exact filter of the search                  |

```sql
CREATE INDEX cities_suggestable_search_name_idx
  ON cities (search_name text_pattern_ops)
  WHERE deleted_at IS NULL AND population > 5000;
```

`text_pattern_ops` lets `LIKE 'abc%'` use the index under any collation.

### Code layout

```
src/
  cities/        Part 1: controller, service, repository, DTOs, data loader
  auth/          admin API key guard
  suggestions/   Part 2: endpoint, ranking query, scoring weights, names
  popularity/    Part 3: in-memory counter, most-suggested query
  database/      connection pool, transactions, migrations, startup
  config/        environment validation
  health/        GET /health
migrations/      plain SQL schema files
test/            integration tests (real HTTP, real PostgreSQL)
public/          web console
scripts/         load test
```

Controllers handle HTTP, services hold the rules, repositories hold the SQL.
Unit tests (`*.spec.ts`) sit next to the code they test.

## Part 1: city management

| Method and path                 | Admin | Success                                    |
| ------------------------------- | ----- | ------------------------------------------ |
| `POST /cities`                  | yes   | 201, the new city and a `Location` header  |
| `GET /cities/:id`               | no    | 200, exactly one city                      |
| `GET /cities?q=&limit=&offset=` | no    | 200, a page of cities, largest first       |
| `PATCH /cities/:id`             | yes   | 200, the updated city                      |
| `DELETE /cities/:id?soft=`      | yes   | 204                                        |
| `POST /cities/:id/restore`      | yes   | 200, the restored city                     |
| `GET /cities/deleted`           | yes   | 200, soft-deleted cities, newest first     |

Lists take `limit` (1 to 100, default 20) and `offset` (up to 100,000), and answer
`{ "items": [], "total": 0, "limit": 20, "offset": 0 }`.

```json
{
  "id": 6174041,
  "name": "Victoria",
  "country": "CA",
  "region": "BC",
  "latitude": 48.43294,
  "longitude": -123.3693,
  "population": 289625,
  "createdAt": "2026-11-30T20:10:09.532Z",
  "updatedAt": "2026-11-30T20:10:09.532Z"
}
```

### Admin access

Admin requests send `X-API-Key`. The task has one admin role and no user
accounts, so a shared secret is enough and easy to run.

- Required at startup, at least 16 characters, **no built-in default**.
- Compared in constant time (SHA-256 digests with `timingSafeEqual`).
- **Trade-off:** no per-person identity, audit trail or expiry. With several
  admins, use an identity provider and signed tokens.

### Input rules

| Field        | Rules                                                          |
| ------------ | -------------------------------------------------------------- |
| `name`       | Required. 1 to 200 characters with at least one letter or digit |
| `country`    | Required. `CA` or `US`                                         |
| `latitude`   | Required. Number from -90 to 90                                |
| `longitude`  | Required. Number from -180 to 180                              |
| `population` | Required. Whole number from 0 to 1,000,000,000                 |
| `region`     | Optional. A province or state of that country, or `null`       |

Unknown fields are rejected, so a misspelt field is never silently ignored. Ids
in the URL must be plain positive integers (`1e3` and `0x10` are rejected).

### Update flow

`PATCH` changes only the fields that are sent, so an admin can correct one value.

```mermaid
sequenceDiagram
    participant A as Admin
    participant S as Service
    participant D as PostgreSQL
    A->>S: PATCH /cities/42
    S->>S: Check key and fields
    S->>D: BEGIN, SELECT ... FOR UPDATE (live city only)
    D-->>S: Current row, now locked
    S->>S: Merge changes, check region belongs to country
    S->>D: UPDATE row and search_name, COMMIT
    S-->>A: 200 updated city
```

The row lock makes two updates of one city apply one after the other, so neither
is lost. Rules that span fields are checked on the merged result: changing only
the country can make the stored region invalid.

### Delete and restore

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Live : POST /cities
    Live --> Hidden : DELETE soft=true (default)
    Hidden --> Live : POST restore
    Live --> [*] : DELETE soft=false
    Hidden --> [*] : DELETE soft=false
```

|                               | `soft=true` (default)  | `soft=false`    |
| ----------------------------- | ---------------------- | --------------- |
| Row in the database           | Kept, marked deleted   | Removed         |
| Read, list, update, suggest   | Treated as absent      | Gone            |
| Can be restored               | Yes                    | No              |
| Suggestion count              | Hidden but kept        | Removed         |

**Without `soft`, the delete is soft**, because that can be undone. Any value
other than `true` or `false`, and any other parameter such as a misspelt `sfot`,
is rejected and nothing is deleted.

## Part 2: suggestions

`GET /suggestions?q=&latitude=&longitude=` (public)

```json
{
  "suggestions": [
    {
      "name": "Victoria, BC, Canada",
      "latitude": 48.43294,
      "longitude": -123.3693,
      "score": 0.813
    }
  ]
}
```

| Parameter               | Rules                                                          |
| ----------------------- | -------------------------------------------------------------- |
| `q`                     | Required, at most 200 characters. Matches the **start** of a name |
| `latitude`, `longitude` | Optional, sent together, plain decimal numbers in range        |

- Only cities with **more than** 5,000 residents that are not deleted.
- At most 10 results, highest score first. Equal scores: larger city first.
- Case, accents and punctuation are ignored. A term without letters or digits
  returns an empty list.
- Unknown parameters are rejected.

### Search flow

```mermaid
flowchart TD
    a["q=Montr%C3%A9al"] --> b{"Valid parameters?"}
    b -- no --> x["400 with the reason"]
    b -- yes --> c["Normalise: montreal"]
    c --> d{"Anything left?"}
    d -- no --> e["200, empty list"]
    d -- yes --> f["One SQL query<br/>prefix match through the partial index<br/>score, sort, top 10"]
    f --> g["Record the city ids in memory"]
    g --> h["Make display names distinct"]
    h --> i["200, Cache-Control: no-store"]
```

Stored names and search terms go through the same function
(`normalize-search-text.ts`), so they always compare alike. The result contains
only letters, digits and spaces, so input can never act as a `LIKE` wildcard.

### Scoring

Each signal lies between 0 and 1:

| Signal   | Formula                                                    | Why                                     |
| -------- | ---------------------------------------------------------- | --------------------------------------- |
| text     | `0.5 + 0.5 * typed length / name length`                   | An exact name beats a longer one        |
| size     | `ln(population / 5000) / ln(10,000,000 / 5000)`, 0 to 1    | Log scale: large cities do not drown out good matches |
| distance | `exp(-kilometres / 800)`, haversine                        | Falls smoothly, never below 0           |

| Request          | Score                                      |
| ---------------- | ------------------------------------------ |
| With location    | `0.4 text + 0.2 size + 0.4 distance`       |
| Without location | `0.65 text + 0.35 size`                    |

The weights add up to 1, so scores stay within 0 and 1 and mean the same from one
query to the next. They are **not** rescaled to the best result: a weak best match
should look weak.

The weights are judgement calls, checked against the sample request in the task.
With data on what users pick, they should be tuned. They live in
`src/suggestions/scoring.ts`.

For `q=Victor` from Vancouver the result is:

| Name                       | Score |
| -------------------------- | ----- |
| Victoria, BC, Canada       | 0.813 |
| Victorville, CA, USA       | 0.439 |
| Victoria, TX, USA          | 0.424 |
| Victoria, MN, USA          | 0.384 |
| Victoriaville, QC, Canada  | 0.347 |

The first three follow the order of the task's sample; the last two are swapped.
The sample is described as guidance.

### Telling similar cities apart

Names show region and country. Where two results would still read the same,
coordinates are added, and the id if even those match:

```
Langley, BC, Canada (49.083, -122.586)
Langley, BC, Canada (49.101, -122.659)
```

## Part 3: suggestion popularity

A city counts as suggested each time it appears in a `/suggestions` response.

`GET /suggestions/popular?limit=10` (public, limit 1 to 100)

```json
{
  "cities": [
    {
      "id": 6174041,
      "name": "Victoria, BC, Canada",
      "latitude": 48.43294,
      "longitude": -123.3693,
      "count": 12
    }
  ]
}
```

### Counting flow

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Search
    participant M as Counter (memory)
    participant D as PostgreSQL
    C->>S: GET /suggestions?q=vic
    S->>D: Ranking query
    D-->>S: Matching cities
    S->>M: record(ids), no await
    S-->>C: 200 response
    loop every COUNT_FLUSH_INTERVAL_MS (1 s)
        M->>M: Swap in an empty map
        M->>D: One upsert, count = count + added
        opt write fails
            M->>M: Put the batch back and retry next time
        end
    end
```

```sql
INSERT INTO city_suggestion_counts AS stored (city_id, suggestion_count)
SELECT cities.id, batch.added
  FROM unnest($1::bigint[], $2::bigint[]) AS batch (city_id, added)
  JOIN cities ON cities.id = batch.city_id
 ORDER BY cities.id
   FOR KEY SHARE OF cities
ON CONFLICT (city_id) DO UPDATE
  SET suggestion_count = stored.suggestion_count + excluded.suggestion_count
```

However many searches arrive in a second, they cost **one** write statement.

### Why the counts stay correct under load

| Risk                                         | Protection                                              |
| -------------------------------------------- | ------------------------------------------------------- |
| Two requests count at the same time          | Map updates run on Node's single JavaScript thread      |
| A request counts while a batch is written    | The map is swapped before the write starts              |
| Instances overwrite each other's totals      | The database does the addition                          |
| Instances deadlock on the same rows          | One batch at a time per instance, rows locked in id order |
| The write fails                              | The batch is merged back and retried                    |
| The service is stopped (`SIGINT`, `SIGTERM`) | Pending counts are written before the pool closes       |
| A city is permanently deleted before a write | It is skipped; the rest of the batch is saved           |

### Trade-offs

Speed was chosen over perfect precision, on purpose:

- **Counts lag** by up to the flush interval.
- **A crash or forced kill loses** the counts not yet written, normally at most one
  interval's worth.
- **A rare double count** is possible if the connection drops after the database
  commits but before the service hears of it.
- Memory use is bounded by the number of cities, not by traffic.

| Alternative                       | Why not here                                                |
| --------------------------------- | ----------------------------------------------------------- |
| Update rows during each request   | Adds a write to every search; popular rows become hot spots |
| Write one event row per response  | Exact and auditable, but a write per request and a table that must be aggregated and pruned |
| Redis counters                    | Fast, but another dependency to run and persist             |
| Durable queue or log              | The right choice if counts must be exact; more infrastructure |

## Consistency and concurrency

| Situation                                    | Behaviour                                                       |
| -------------------------------------------- | --------------------------------------------------------------- |
| Admin creates, edits, hides or removes a city | Every search that starts after the change commits reflects it  |
| Two admins update one city                   | The row lock applies the updates in turn                        |
| Update of a city that was just soft-deleted  | 404; a hidden city cannot be changed                            |
| Restore of a live city                       | 409                                                             |
| Several instances start together             | Advisory locks: migrations and loading happen once              |
| Several instances count together             | Atomic additions in the database                                |

## Performance and traffic

Built in for `/suggestions`:

- **Partial index** over exactly the suggestable cities. `EXPLAIN` shows it used
  for prefix searches, including one-letter terms.
- **Ranking in the database**: one round trip, at most 10 rows returned.
- **No write** on the request path.
- **Bounded resources**: connection pool (default 10), 5 s connection timeout,
  10 s statement timeout.
- **Rate limit** per client IP and endpoint (default 600 a minute). It is held in
  memory, so each instance counts separately. Behind a proxy set
  `TRUST_PROXY_HOPS`. `/health` is exempt.

**No result cache, on purpose.** A deleted city must never be suggested, several
instances would need reliable invalidation, and responses served by a CDN would go
uncounted. Responses say `Cache-Control: no-store`. The data set is small, so the
indexed query is cheap enough to run every time.

### Load test

```sh
RATE_LIMIT_PER_MINUTE=100000000 npm run start:prod
npm run load-test            # in a second terminal
```

`BASE_URL`, `CONNECTIONS` and `DURATION` change the target and the load. The mix
leans on one- and two-letter terms, which match the most cities.

Measured on a laptop (Ryzen 7 PRO 4750U, Windows) running one service instance,
the load generator and PostgreSQL in Docker together, with 50 connections:

| Measure             | Result                  |
| ------------------- | ----------------------- |
| Requests per second | about 440 to 640        |
| 99th percentile     | under 300 ms            |
| Failed requests     | none                    |

This shows the order of magnitude, not production capacity, and the limiting
component was not profiled.

### Scaling path

In this order, each only when measurements call for it:

1. Run more instances behind a load balancer.
2. Send suggestion reads to read replicas (this adds replication lag).
3. Keep the suggestable cities in memory in each instance, invalidated with
   PostgreSQL `LISTEN/NOTIFY`, accepting a very short delay after admin changes.

## Testing

```sh
npm test            # 46 unit tests, no database needed
npm run test:e2e    # 140 integration tests, PostgreSQL must be running
npm run typecheck
npm run lint
npm run format:check
```

Integration tests send real HTTP requests to the application against a real
PostgreSQL. Each file creates its own temporary database and drops it afterwards,
so development data is not touched. Tests use the server in `DATABASE_URL` (from
the environment or `.env`), or `TEST_DATABASE_URL` when set. Its user must be
allowed to create databases.

| Behaviour                                                         | Tests                                   |
| ----------------------------------------------------------------- | --------------------------------------- |
| CRUD, validation, admin access, soft and permanent delete         | `test/cities.e2e-spec.ts`               |
| Concurrent updates of one city                                    | `test/cities.e2e-spec.ts`               |
| Ranking, filters, response format, effect of admin changes        | `test/suggestions.e2e-spec.ts`          |
| Counting, simultaneous requests, several writers, deleted cities  | `test/popularity.e2e-spec.ts`           |
| Counts saved at shutdown                                          | `test/shutdown.e2e-spec.ts`             |
| Migrations, one-time loading, instances starting together         | `test/database-setup.e2e-spec.ts`       |
| Rate limit, health, web console                                   | the other files in `test/`              |
| Text normalisation, data parsing, names, counter, configuration   | `src/**/*.spec.ts`                      |

The line `Could not save suggestion counts, will retry` in the unit test output is
expected: a test simulates a failed write.

## Design decisions

| Decision                          | Reason                                                   | Cost                                      |
| --------------------------------- | -------------------------------------------------------- | ----------------------------------------- |
| One PostgreSQL database           | All parts share one truth; admin changes apply at once   | Search load and admin writes share it     |
| SQL with `pg`, no ORM             | Indexes, locks and upserts stay visible                  | Rows are mapped by hand                   |
| Ranking in SQL                    | Only the top 10 leave the database                       | Scoring is harder to unit test, so it is tested through the API |
| One admin API key                 | One role, no user accounts                               | No identity or audit trail                |
| `PATCH`, not `PUT`                | Change one field without resending the city              | `null` versus "not sent" must be handled  |
| Public reads                      | Only changes and the deleted list are sensitive          | City data is openly readable              |
| Soft delete by default            | Mistakes can be undone                                   | Permanent removal needs `soft=false`      |
| Batched counting                  | Searches stay fast                                       | Small delay, possible loss on a crash     |
| No cache                          | Never show deleted cities, count every response          | Every search reaches the database         |
| Setup at startup                  | One command runs the service                             | Large migrations belong in a release step |

## Assumptions and limitations

- "Large cities" means a population above 5,000, strictly. Every city in the data
  set qualifies; the filter matters for cities admins add or edit.
- Search matches the start of the main name only, not alternate names: "york"
  does not find "New York City".
- No spelling correction. "St." and "Saint" are different spellings.
- Names need not be unique, because real cities share names.
- A city counts as suggested when it is in a response, whether or not the user
  picks it.
- The city list is paged with offsets, capped at 100,000.

## Running in production

This repository runs locally. It does not include a container image, a deployment
pipeline or monitoring. The plan:

```mermaid
flowchart LR
    c(["Clients"]) --> g["Load balancer or API gateway<br/>TLS, shared rate limit"]
    g --> a["Instance 1"]
    g --> b["Instance 2"]
    a --> p[("Managed PostgreSQL<br/>primary")]
    b --> p
    p -.-> s[("Standby and backups")]
```

- **Build and run.** `npm ci && npm run build`; ship `dist/`, `migrations/`,
  `data/`, `public/` and production dependencies in a container. Run at least two
  instances with `/health` as the health check. Set `HOST=0.0.0.0` and
  `TRUST_PROXY_HOPS`.
- **Database.** Backups, point-in-time recovery and a standby. Keep instances ×
  `DB_POOL_MAX` below the connection limit, or add a pooler.
- **Security.** HTTPS only. Keep `ADMIN_API_KEY` and `DATABASE_URL` in a secret
  manager and rotate the key. Give the application a database user with only the
  rights it needs. Restrict or remove `/ui/` if it should not be public.
- **Releases.** Rolling deploys; send `SIGTERM` and allow time to finish requests
  and save counts. Run migrations as a separate step once they grow, and keep them
  compatible with the previous version.
- **Observability to add.** Structured logs; request rate, latency and error
  metrics; pool saturation; failed count writes; alerts on all of these.

## Reference

### Errors

Errors are JSON:

```json
{ "message": "City 999999999 was not found", "error": "Not Found", "statusCode": 404 }
```

`message` is a list for validation errors.

| Status | Meaning                                |
| ------ | -------------------------------------- |
| 400    | Invalid input                          |
| 401    | Missing or wrong admin key             |
| 404    | No such city, or it is soft-deleted    |
| 409    | Restore of a city that is not deleted  |
| 429    | Too many requests                      |
| 503    | `/health` only: database not reachable |

### Configuration

Set in the environment or `.env`. `ADMIN_API_KEY` is required; the rest are
optional. Invalid values stop the service at startup with a message.

| Variable                  | Default                                            | Meaning                                  |
| ------------------------- | -------------------------------------------------- | ---------------------------------------- |
| `ADMIN_API_KEY`           | none                                               | Admin key, at least 16 characters        |
| `HOST`                    | `127.0.0.1`                                        | Address to listen on                     |
| `PORT`                    | `3000`                                             | Port to listen on                        |
| `DATABASE_URL`            | `postgres://city:city@127.0.0.1:5432/city_service` | PostgreSQL connection string             |
| `DB_POOL_MAX`             | `10`                                               | Connections per instance, 1 to 100       |
| `COUNT_FLUSH_INTERVAL_MS` | `1000`                                             | How often counts are written, 50 to 60000 |
| `RATE_LIMIT_PER_MINUTE`   | `600`                                              | Requests per client IP and endpoint      |
| `TRUST_PROXY_HOPS`        | `0`                                                | Reverse proxies in front of the service  |
| `POSTGRES_PORT`           | `5432`                                             | Host port of the Docker Compose database |

### Data set

`data/cities_canada-usa.tsv` is the starting data, from
[GeoNames](https://download.geonames.org/export/dump/). Its columns are described
in [data/README.md](data/README.md).

- Loaded: `id`, `name`, `country`, `admin1` (stored as `region`), `lat`, `long`
  and `population`. The other columns are not used.
- Canadian rows give the province as a number, converted to the postal code (for
  example `02` becomes `BC`).
- The file is tab-separated without quoting; double quotes are ordinary
  characters. An invalid row stops the load, and nothing is half loaded.

### Web console

`/ui/` has one page per part: manage cities, try suggestions, and see the most
suggested cities. It calls the API above and lists each request with its response.
In the console, **Hide** is a soft delete and **Delete** is permanent. Enter the
admin API key to make changes. It is a convenience for trying the service and is
not part of the API.
