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
  src/models/                Mongoose task, user, activity, and message schemas
  src/controllers/           API handlers
  src/routes/                REST endpoints and request validation
  src/realtime/              Authenticated Socket.io workspace events
  src/middleware/            CORS, error handling, request validation
  src/validators/            Strict Zod input schemas
  src/utils/                 Input sanitization
  tests/                     Vitest and Jest Supertest API tests (database mocked)
```

The frontend uses React, Vite, Socket.io Client, and Zod. The backend uses
Express 5, Socket.io, Mongoose, Helmet, CORS, dotenv, Zod, Vitest, Jest, and
Supertest.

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
| `pulseworks-backend/.env` | `JWT_SECRET` | HMAC key for signed sessions (at least 32 bytes) |
| `pulseworks-backend/.env` | `ADMIN_BOOTSTRAP_SECRET` | One-time secret used to create the initial administrator (at least 32 bytes) |
| `pulseworks-backend/.env` | `AI_API_URL` | Full HTTPS URL for an OpenAI-compatible chat-completions endpoint |
| `pulseworks-backend/.env` | `AI_API_KEY` | Server-side credential for the configured AI provider |
| `pulseworks-backend/.env` | `AI_MODEL` | Model identifier accepted by the configured provider |

Both `.env` files are ignored by Git. Vite embeds `VITE_` variables in frontend
code, so never put credentials or API secrets in them.

## Production deployment

The repository includes a Vercel configuration (`vercel.json`) and a Render
Blueprint (`render.yaml`). Deploy the frontend from the repository root and the
backend from the Blueprint; Render's `rootDir` points at `pulseworks-backend`.
Both platforms provide managed TLS and redirect HTTP requests to HTTPS. The
frontend sends an HSTS header, and the production API trusts Render's TLS
proxy so Helmet can send HSTS for HTTPS requests.

1. Create a MongoDB Atlas database and database user. Set Atlas Network Access
   to allow the Render service's outbound IP ranges (or use a fixed outbound
   IP configuration); avoid opening access to `0.0.0.0/0` for production.
2. Deploy the Render Blueprint. In its environment settings, provide the Atlas
   `MONGODB_URI`, a `FRONTEND_ORIGINS` value, and distinct random values of at
   least 32 bytes for `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET`. Configure
   Cloudinary and AI variables there too if those features are needed. Do not
   put backend secrets in Vercel.
3. Configure custom domains under the same registrable domain, for example
   `app.example.com` on Vercel and `api.example.com` on Render. This keeps the
   API's credentialed session cookie same-site while using the existing
   `SameSite=Lax` policy. The default `vercel.app` and `onrender.com`
   hostnames are cross-site and are not recommended for reliable cookie
   authentication.
4. In Render, set `FRONTEND_ORIGINS` to the exact frontend origin, such as
   `https://app.example.com` (no path or trailing slash). Production rejects
   wildcard and non-HTTPS origins. Wait until both custom domains have valid
   TLS certificates.
5. In Vercel, set `VITE_API_BASE_URL` to the Render API prefix, such as
   `https://api.example.com/api`, and set `VITE_APP_NAME` and
   `VITE_ANALYTICS_API_URL` if desired. Set these for the deployment
   environment and redeploy; Vite embeds them at build time. The frontend
   rejects a non-HTTPS API URL in production.
6. Confirm `https://api.example.com/api/health` returns the healthy response
   and that the browser's network panel shows successful credentialed API and
   Socket.io requests from the frontend origin. Register the initial admin
   using the Render bootstrap secret, then rotate/remove that secret after
   bootstrap according to your operations policy.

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

All task endpoints require an authenticated session cookie. Members can create,
list, update, delete, and attach images to their own tasks. Administrators can
manage every task. Tasks created before this change have no owner and are
visible only to administrators.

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
  -Body '{"title":"Plan release","description":"Prepare notes","category":"Product","status":"pending","priority":"medium","dueDate":"2026-12-10"}' `
  -WebSession $pulseworksSession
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

### AI task summaries

Authenticated task owners and administrators can request a concise AI summary
for an existing task:

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/tasks/:id/summarize` | Generate a task summary through the backend proxy |

The request has no body. A successful response is
`{ "success": true, "data": { "summary": "..." } }`. The route enforces task
ownership, limits each authenticated user to 10 requests per minute per
backend process, and returns a safe error if the provider is unavailable or
not configured. Task content is sent to the configured provider as untrusted
text and is not saved as a task field.

Configure `AI_API_URL`, `AI_API_KEY`, and `AI_MODEL` in
`pulseworks-backend\.env`. Use the complete chat-completions URL; the key and
model stay on the backend and must not be added to root `.env`, any `VITE_`
variable, or frontend code. The AI integration uses the platform `fetch` API
and does not require another package. The TaskCard â€œSummarize with AIâ€ button
shows the returned summary in the current page; it does not modify the task.

### Live activity, notifications, and chat

The Activity & chat page uses Socket.io, authenticated with the existing
HttpOnly `pulseworks_session` cookie. It reconnects automatically and loads
the latest 50 activity entries and chat messages from MongoDB. Creating,
updating, deleting, or changing attachments on a task records an activity;
the navbar bell shows unread task updates and marks them read when opened.

Each account has a private workspace channel, matching the current task access
model: a task's activity belongs to its creator, and chat messages are visible
only to that account's signed-in sessions. No client-supplied workspace ID or
sender identity is trusted. Chat messages are limited to 1,000 characters.
Socket connections use the same explicit `FRONTEND_ORIGINS` allowlist as the
HTTP API.

### Users

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register a member and sign in |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Clear the session cookie |
| GET | `/api/auth/me` | Return the current authenticated profile |
| POST | `/api/auth/bootstrap-admin` | Create the first administrator using the bootstrap secret |
| POST | `/api/users` | Admin-only user creation |
| GET | `/api/users` | Admin-only user list |
| GET | `/api/users/:id` | Admin-only user lookup |
| PUT | `/api/users/:id` | Admin-only profile or role update |
| DELETE | `/api/users/:id` | Admin-only user deletion |

Public registration always creates a `member`; it rejects client-supplied
roles. Passwords are hashed with Node.js `scrypt`. Login and registration
return a signed JWT in an HttpOnly, SameSite=Lax cookie; the JWT secret is
server-only. The cookie is marked Secure in production and expires after one
hour. Logout clears it.

Set distinct, random values for `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET` in
`pulseworks-backend\.env`; each must be at least 32 bytes. Generate them
locally, for example with `openssl rand -base64 48`. Never put either secret
in the frontend environment or source control. With the backend running, use
the bootstrap secret once to create the initial administrator:

```powershell
$bootstrapSecret = 'the-value-from-pulseworks-backend-.env'
$body = @{
  name = 'Workspace Admin'
  email = 'admin@example.com'
  password = 'choose-a-unique-password'
  bootstrapSecret = $bootstrapSecret
} | ConvertTo-Json
Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/auth/bootstrap-admin `
  -ContentType 'application/json' `
  -Body $body `
  -SessionVariable pulseworksSession
```

The bootstrap endpoint is one-use and refuses to run once an administrator is
present. Use the returned PowerShell session variable to call protected
endpoints. Existing legacy `user` roles are interpreted as `member`; members
cannot access user-management endpoints.

## Security

- Helmet is applied globally, including a restrictive API Content Security
  Policy, referrer policy, and standard security headers; Express disclosure
  headers are disabled.
- CORS allows credentialed requests only from explicit origins in
  `FRONTEND_ORIGINS`. The defaults are `http://localhost:5173` and
  `http://localhost:5174`; wildcard CORS is rejected.
- Zod strict schemas reject unexpected fields and validate params/query/body.
- Input strings are trimmed, email addresses are normalized, and `$` operator,
  dotted, and prototype-sensitive keys are rejected.
- Database updates use validated field allowlists, and Mongoose schemas are
  strict. User responses omit MongoDB internals.
- Authenticated user identity is loaded from MongoDB for each request; JWT role
  claims are not trusted. Admin-only user routes and member task ownership are
  enforced on the API. The final administrator cannot be deleted or demoted.
- API text values are treated as plain text by the React UI (normal React text
  interpolation; no HTML injection). Consumers must keep rendering them as
  text and must not inject task/user strings as HTML.
- Errors do not return stack traces, database URIs, internal paths, or server
  exception details.

## Tests and checks

Backend Vitest and Jest tests mock Mongoose models, so they do not connect to
or alter a real database. The AI summarizer tests mock the provider request and
do not require AI credentials:

```powershell
Set-Location .\pulseworks-backend
npm test
```

`npm test` runs both the Vitest regression suite and the Jest Auth/CRUD route
suite.

Frontend checks:

```powershell
Set-Location ..
npm run lint
npm run build
```

## Limitations

The API requires a separately running MongoDB service and a configured
`MONGODB_URI`; this repository does not bundle MongoDB or seed records.
Existing tasks without an owner require an administrator to manage. Analytics
remains connected to the configured external JSON API and is not derived from
MongoDB task records.
