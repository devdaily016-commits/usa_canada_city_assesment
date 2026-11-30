# Backend Coding Challenge — Senior Backend Engineer

Nov 25, 2026 · @Reese Friesen

## Overview

Build a small backend service for city data in the USA and Canada. The service has three parts:

1. An admin API to create, read, update and delete cities.
2. A public autocomplete endpoint that suggests cities as a user types.
3. A record of how often each city is suggested, and an endpoint that returns the most popular ones.

All three parts share one data store. A city an admin creates, updates or deletes must show up correctly in suggestions.

We prefer TypeScript, NestJS and PostgreSQL, because that is our stack. You may use another language, framework or database if you explain why. Where the requirements leave a choice open, make a sensible decision and write it down in your README. We value clearly stated assumptions and trade-offs as much as working code.

## Part 1 — City management API

Design and build a CRUD API for cities and their locations. Only an **admin** may create, update or delete a city. How you restrict those endpoints is up to you. Explain your choice in the README.

The rest of the design is yours, within these requirements:

- **Create.** A new city needs at least a name, country, latitude, longitude and population. Reject invalid input with a clear error.
- **Read.** Given a unique identifier, the endpoint returns exactly one city.
- **Update.** An admin can change any of the fields above.
- **Delete.** The delete endpoint takes a `soft` query parameter (`?soft=true` or `?soft=false`).
  - `soft=true` hides the city. The API no longer returns it, but an admin can restore it later. Provide a way to restore it.
  - `soft=false` removes the city permanently.
  - Choose a default for when `soft` is missing, and document it.

## Part 2 — Suggestions endpoint

Build a public endpoint (no admin access needed) that gives autocomplete suggestions for large cities.

- The endpoint is `GET /suggestions`.
- The query parameter `q` holds the partial or complete search term.
- The caller may send their location as `latitude` and `longitude` query parameters. Use the location, when present, to improve the relative scores.
- Only suggest cities with a population above 5,000.
- Never suggest a city that is deleted, including a soft-deleted one.
- The response is JSON with an array of scored matches:
  - The suggestions are sorted by descending score.
  - Each suggestion has a score from 0 to 1 inclusive, where 1 is the most confident.
  - Each suggestion has a name that tells apart cities with similar names (for example, Victoria, BC, Canada).
  - Each suggestion has a latitude and a longitude.

### Sample responses

These responses are guidance only. Exact values depend on your scoring algorithm.

**Near match**

```
GET /suggestions?q=Victor&latitude=49.24966&longitude=-123.11934
```

```json
{
  "suggestions": [
    {
      "name": "Victoria, BC, Canada",
      "latitude": 48.43294,
      "longitude": -123.3693,
      "score": 0.9
    },
    {
      "name": "Victorville, CA, USA",
      "latitude": 34.53611,
      "longitude": -117.29116,
      "score": 0.5
    },
    {
      "name": "Victoria, TX, USA",
      "latitude": 28.80527,
      "longitude": -97.0036,
      "score": 0.4
    },
    {
      "name": "Victoriaville, QC, Canada",
      "latitude": 46.05007,
      "longitude": -71.96579,
      "score": 0.3
    },
    {
      "name": "Victoria, MN, USA",
      "latitude": 44.85857,
      "longitude": -93.66163,
      "score": 0.3
    }
  ]
}
```

**No match**

```
GET /suggestions?q=Qwertyville
```

```json
{
  "suggestions": []
}
```

## Part 3 — Suggestion popularity

Keep a count of how often each city is suggested. A city counts as suggested each time it appears in a `/suggestions` response.

Add an endpoint that returns the most-suggested cities and the count for each.

The rest of the design is yours. Two things matter to us:

- Counting must not slow down `/suggestions` noticeably.
- The counts must stay correct when many requests arrive at the same time.

In your README, explain how you record the counts and what trade-offs you made, for example between exact counts and speed.

## Non-functional requirements

- **Traffic.** `/suggestions` must handle high traffic. Build in the mitigations you think fit, and explain them in the README.
- **Tests.** Write automated tests for the behavior in Parts 1 to 3. Choose the mix of unit and integration tests you think fits.
- **Running locally.** We must be able to start your service and its dependencies with a short, documented set of commands. When it starts, the service prints a line similar to this:

```
Server running at http://127.0.0.1:3000/suggestions
```

- **Documentation.** Your README covers how to run the service and the tests, your design decisions, the assumptions you made, and how you would deploy and run the service in production.

## Dataset

The attached file `cities_canada-usa.tsv` holds the starting city data, and its README.md describes the columns. Load this data into your data store when the service starts or through a seed script.

## Submission

- Share a private GitHub repository with the reviewers we send you, and keep your commit history. It holds everything needed to run your solution: code, scripts, the dataset, and the README.
- Submit by the due date in your invitation.

## Evaluation

We evaluate your solution on these criteria:

- **Following instructions.** The solution meets each stated requirement.
- **Correctness.** The endpoints return the right results, including the edge cases.
- **API and data design.** The endpoints, data model, indexes and validation fit the problem.
- **Concurrency and consistency.** Admin changes, suggestions and counts stay correct under load.
- **Performance.** `/suggestions` stays fast under high traffic.
- **Tests.** The tests are good quality and cover the important behaviour.
- **Code quality.** The code is clean, consistent and easy to change.
- **Developer experience.** The solution is easy to run locally, and the documentation is clear.
- **Judgment.** The assumptions are sensible, and the README explains the trade-offs.
- **Attention to detail. Edge cases, input validation, error messages, and naming are handled with care.**

## The follow-up interview

After you submit, we'll schedule a 90-minute video call with members of our engineering team. You'll walk us through your solution, and we'll ask follow-up questions. We may ask you to explain your design decisions, or how you would extend, scale or run the service over time. You don't need to prepare slides. You may use AI tools. Be ready to explain and defend every decision in the walkthrough.
