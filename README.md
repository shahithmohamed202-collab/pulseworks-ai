# PulseWorks AI

PulseWorks AI is a React + Vite workspace dashboard backed by a separate
Express.js and MongoDB API. The frontend keeps the Tasks, Analytics, Settings,
and Dashboard views; the task list and its create, update, and delete actions
use the backend API.

## Architecture and technology

```text
src/                         React + Vite frontend
pulseworks-backend/
  src/config/                MongoDB connection
  src/models/                Mongoose Task and User schemas
  src/controllers/           API handlers
  src/routes/                REST endpoints and request validation
  src/middleware/            CORS, error handling, request validation
  src/validators/            Strict Zod input schemas
  src/utils/                 Input sanitization
  tests/                     Supertest API tests (database mocked)
```

The frontend uses React, Vite, and Zod. The backend uses Express 5, Mongoose,
Helmet, CORS, dotenv, Zod, Vitest, and Supertest.

## Requirements and setup

Use Node.js 20 or later and run a local MongoDB instance, or provide a MongoDB
Atlas connection string.

### Backend (PowerShell)

```powershell
Set-Location .\pulseworks-backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run dev
```

The API starts on port 8000 only after connecting to MongoDB. Configure
`MONGODB_URI` in `pulseworks-backend\.env`; the example URI targets a local
MongoDB database. The application does not seed or create fake users/tasks.
Configure Cloudinary values for task image uploads; they are not required to
start the API or run the mocked test suite.

### Frontend (PowerShell, separate terminal)

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run dev
```

Set `VITE_API_BASE_URL` to the backend API prefix. The default is
`http://localhost:8000/api`. The Analytics page continues to use its separately
configured external JSON API.

## Environment variables

| File | Variable | Purpose |
|---|---|---|
| Root `.env` | `VITE_APP_NAME` | Frontend display name |
| Root `.env` | `VITE_API_BASE_URL` | Backend API prefix |
| Root `.env` | `VITE_ANALYTICS_API_URL` | External Analytics source |
| `pulseworks-backend/.env` | `PORT` | Backend listening port (default `8000`) |
| `pulseworks-backend/.env` | `NODE_ENV` | Environment mode |
| `pulseworks-backend/.env` | `MONGODB_URI` | MongoDB connection string |
| `pulseworks-backend/.env` | `FRONTEND_ORIGINS` | Comma-separated CORS origin allowlist |
| `pulseworks-backend/.env` | `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `pulseworks-backend/.env` | `CLOUDINARY_API_KEY` | Cloudinary server-side API key |
| `pulseworks-backend/.env` | `CLOUDINARY_API_SECRET` | Cloudinary server-side API secret |

Both `.env` files are ignored by Git. Vite embeds `VITE_` variables in frontend
code, so never put credentials or API secrets in them.

## API

Successful responses use `{ "success": true, "data": ... }`. List endpoints
include a `pagination` object. Errors use
`{ "success": false, "message": "...", "errors": [] }`.

### Health

`GET /api/health`

```json
{ "success": true, "data": { "status": "ok" } }
```

### Tasks

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/tasks` | Create |
| GET | `/api/tasks` | List (pagination, filters, sorting) |
| GET | `/api/tasks/:id` | Get one |
| PUT | `/api/tasks/:id` | Update allowed fields |
| DELETE | `/api/tasks/:id` | Delete |

Task fields: `title`, `description`, `category`, `status`, `priority`,
`dueDate`, optional `assignedTo`, and server-managed attachment metadata.
Normal task create/update payloads cannot set attachments. Allowed statuses are `pending`,
`in-progress`, and `completed`; priorities are `low`, `medium`, and `high`.
`dueDate` is an optional `YYYY-MM-DD` value.

```powershell
Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/tasks `
  -ContentType 'application/json' `
  -Body '{"title":"Plan release","description":"Prepare notes","category":"Product","status":"pending","priority":"medium","dueDate":"2026-12-10"}'
```

Example response:

```json
{
  "success": true,
  "data": {
    "id": "64b000000000000000000001",
    "title": "Plan release",
    "description": "Prepare notes",
    "category": "Product",
    "status": "pending",
    "priority": "medium",
    "dueDate": "2026-12-10",
    "assignedTo": null
  }
}
```

List filters accept `status`, `priority`, and `category`; pagination uses
`page` and `limit` (maximum 100). Sort fields are `createdAt`, `dueDate`,
`title`, `status`, and `priority`, with `order=asc|desc`.

### Task attachments

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/tasks/:id/attachments` | Upload one or more task images in multipart field `attachments` |
| DELETE | `/api/tasks/:id/attachments/:attachmentId` | Remove a specific task image |

Uploads accept JPEG/JPG, PNG, and WebP files only. Each file is limited to 5 MB
and each task can hold at most 5 attachments. The backend checks the extension,
MIME type, and file signature, then uploads through the server to Cloudinary
folder `pulseworks-ai/task-attachments`. MongoDB stores HTTPS URLs and image
metadata only; image bytes are not stored in the database.

Create a Cloudinary account, copy its cloud name, API key, and API secret into
`pulseworks-backend\.env`, and keep these credentials server-side. The API
secret must never be copied into root `.env`, frontend environment variables,
or source code. Attachment upload tests mock Cloudinary and do not require
credentials. The `MONGODB_URI` in that same local file must target your local
development database.

### Users

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/users` | Create profile |
| GET | `/api/users` | List profiles (pagination, sorting) |
| GET | `/api/users/:id` | Get profile |
| PUT | `/api/users/:id` | Update name/email |
| DELETE | `/api/users/:id` | Delete profile |

Users have `name`, normalized `email`, and a default `user` role. API callers
cannot set or change roles. This task intentionally does not implement
authentication, passwords, or authorization. The unauthenticated User CRUD
routes are for local development/assignment use and **must be protected with
authentication and authorization before any public deployment**.

## Security

- Helmet is applied globally, including a restrictive API Content Security
  Policy, referrer policy, and standard security headers; Express disclosure
  headers are disabled.
- CORS allows only explicit origins from `FRONTEND_ORIGINS`. The defaults are
  `http://localhost:5173` and `http://localhost:5174`; credentialed and wildcard
  CORS are not enabled.
- Zod strict schemas reject unexpected fields and validate params/query/body.
- Input strings are trimmed, email addresses are normalized, and `$` operator,
  dotted, and prototype-sensitive keys are rejected.
- Database updates use validated field allowlists, and Mongoose schemas are
  strict. User responses omit MongoDB internals.
- API text values are treated as plain text by the React UI (normal React text
  interpolation; no HTML injection). Consumers must keep rendering them as
  text and must not inject task/user strings as HTML.
- Errors do not return stack traces, database URIs, internal paths, or server
  exception details.

## Tests and checks

Backend tests mock Mongoose models, so they do not connect to or alter a real
database:

```powershell
Set-Location .\pulseworks-backend
npm test
```

Frontend checks:

```powershell
Set-Location ..
npm run lint
npm run build
```

## Limitations

The API requires a separately running MongoDB service and a configured
`MONGODB_URI`; this repository does not bundle MongoDB or seed records.
User-management endpoints are deliberately unauthenticated and unsuitable for
public exposure until authorization is added. Analytics remains connected to
the configured external JSON API and is not derived from MongoDB task records.
