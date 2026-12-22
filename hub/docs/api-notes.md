# Hub API status

The [OpenAPI draft](../../docs/api/mitty-hub-openapi.yaml) is the contract for the hub's API, including the parts still planned. This page says which endpoints the hub serves today and where it differs from the draft. Shapes not mentioned here follow the draft.

A change to an endpoint in `src/api.cpp` updates this page in the same commit.

## Conventions

- **Token.** Every request except `GET /health` needs `Authorization: Bearer <token>`, with the token the hub reads from `MITTY_TOKEN` at startup. The draft's session endpoints are not served, so there is no sign-in call. A missing or wrong token gets 401 `unauthorized`. The [hub README](../README.md#how-the-dashboard-authenticates) covers how the dashboard handles the token.
- **Errors.** Every error body is `{code, message}`, and `message` is written for a person. A path the hub does not serve gets 404 `not_found`, and a served path called with another method gets 405 `method_not_allowed`.
- **Request bodies.** `POST` and `PUT` need `Content-Type: application/json`, or get 415 `unsupported_media_type`. A body that is not a JSON object gets 400 `bad_request`.
- **Times.** UTC ISO 8601, such as `2026-11-28T18:00:00Z`.
- **Paging.** No endpoint pages yet, so `nextCursor` is always `null` and a `cursor` parameter is ignored.
- **Empty fields.** A field the hub has no data for yet is `null`. The endpoint table names each one.
- `HEAD` works wherever `GET` does.

## Served endpoints

| Endpoint | Differences from the draft |
| --- | --- |
| `GET /health` | None |
| `GET /api/v1/system` | `onBattery` is `null` |
| `GET /api/v1/space` | `builds` holds one hard-coded build, Fern. Buds, parts and faults are as in their own endpoints |
| `GET /api/v1/buds` | `batteryPercent` and `firmwareVersion` are `null` |
| `GET /api/v1/parts` | Filters by `kind` only, and ignores `budId` and `buildId`. Parts are as in `GET /api/v1/parts/{partId}` |
| `GET /api/v1/parts/{partId}` | `hardwareUnit` is `null`, `properties` is empty, and `buildIds` is always Fern |
| `GET /api/v1/parts/{partId}/readings` | Sensors only, and an actor gets 400. See [History](#history) |
| `GET /api/v1/parts/{partId}/state-history` | Not in the draft. Actors only, and a sensor gets 400. See [History](#history) |
| `POST /api/v1/parts/{partId}/commands` | See [Commands](#commands) |
| `GET /api/v1/commands/{commandId}` | The hub keeps the latest 500 commands, and an older one gets 404 |
| `GET /api/v1/automations` | None |
| `PUT /api/v1/automations/{automationId}` | None |
| `DELETE /api/v1/automations/{automationId}` | None |
| `GET /api/v1/activity` | Accepts `limit` only, from 1 to 500 with a default of 100, and ignores the other filters. `buildId`, `actionId` and `detail` are `null` |
| `GET /api/v1/faults` | `buildId` is `null` |
| `POST /dev/sim` | Not in the draft. See [Dev controls](#dev-controls) |

### History

The two history endpoints take the same query parameters.

| Parameter | Hub behavior |
| --- | --- |
| `from`, `to` | Default to the last 24 hours. `from` after `to` gets 400 |
| `limit` | 1 to 2000, default 500 |
| `resolution` | `raw` only, and any other value gets 400 |
| `property` | Readings only. It must name the part's own reading |

A reading point is `{at, value, min, max}`, with `min` and `max` always `null`.

`state-history` answers `{partId, points, nextCursor}`. Each point is `{at, value, source}`, where `value` is `"on"`, `"off"` or `null`, and `source` is `"person"` or `"system"`. It goes into the draft once its shape is settled.

### Commands

The hub accepts `"on"` and `"off"` as `state` and ignores `level`. `"on"` needs `durationSeconds`, from 1 to the actor's `maxRunSeconds` and at most 3600. `expiresAt` must be later than the hub's time and at most 5 minutes after it.

A repeated request with the same `Idempotency-Key`, of up to 100 characters, for the same part answers with the first command. A new command replaces one still waiting for confirmation.

| Status | Code | Cause |
| --- | --- | --- |
| 400 | `invalid_state` | `state` is not `"on"` or `"off"` |
| 404 | `not_found` | The part does not exist |
| 409 | `not_actor` | The part is a sensor |
| 409 | `safety_limit` | A safety check blocks the command, and `message` says which |
| 409 | `actor_busy` | The actor is already running or waiting for confirmation |
| 422 | `clock_untrusted` | The hub's clock is not set |
| 422 | `expired_command` | `expiresAt` has passed |
| 422 | `expiry_too_far` | `expiresAt` is more than 5 minutes ahead |
| 422 | `invalid_duration` | `durationSeconds` is out of range |
| 503 | `bud_unavailable` | The part's bud is offline |

### Dev controls

`POST /dev/sim` changes the simulated bud. It exists only when the hub runs with `--sim --dev`, which also requires binding to `127.0.0.1`, and it needs the token like the API. [BUILDING.md](../../BUILDING.md#5-try-the-simulation) lists its fields.

## Not served yet

The hub answers these draft endpoints with 404, or with 405 where it serves another method on the same path.

| Area | Endpoints |
| --- | --- |
| Sessions, users and PIN | `/api/v1/auth/sessions`, `/api/v1/auth/sessions/current`, `/api/v1/users`, `/api/v1/users/{userId}`, `/api/v1/auth/local-pin` |
| Pairing | `/api/v1/pairing`, `/api/v1/pairing/candidates/{candidateId}/approve` |
| Buds and parts | `/api/v1/buds/{budId}`, `/api/v1/part-types`, `PATCH /api/v1/parts/{partId}` |
| Builds and blueprints | `/api/v1/builds` and the paths under it, `/api/v1/blueprints` and the paths under it |
| Household data | `/api/v1/audit-log`, `/api/v1/settings`, `/api/v1/data/delete` |
| Live updates | `/api/v1/live`, the WebSocket. Clients poll instead |
