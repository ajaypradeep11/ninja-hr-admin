# NinjaHR Admin

The control plane for the NinjaHR platform: view every company and its users, create companies, delete companies and users, and read cross-company system logs. Deliberately narrow — it is not an HR product, it is the operator's console over one.

## Run locally

```bash
npm install
cp .env.example .env.local   # then fill in the two keys, see below
npm run dev -- --port 3001
```

Open [http://localhost:3001](http://localhost:3001). Port 3001 because 3000 is usually `ninja-hr-frontend`.

## Configuration

```env
NINJA_HR_API_URL=http://localhost:4000/api/v1
NINJA_HR_INTERNAL_KEY=dev-internal-key
NINJA_HR_PLATFORM_KEY=<matches PLATFORM_ADMIN_KEY in ninja-hr-backend/.env>
```

**Both keys are required.** The backend guards `platform-admin` twice: a global check on `x-internal-key`, and a second one on `x-platform-admin-key`. They are separate secrets on purpose — the internal key is shared with the BFF, seeds and e2e, while these routes read across every tenant and can cascade-delete a company. With only one set, every request 401s.

Credentials are injected only by the server-side `/api/hr/*` proxy and never reach the browser.

There is **no demo mode**. If the API can't be reached the console shows an error and no data — it will not invent companies, because a fallback that looks like real data hides a broken backend.

## Requires

`ninja-hr-backend` running with a `PLATFORM_ADMIN_KEY` set. Note that backend's `.env` may point at the live database (`DB_LIVE=true`) — deletes from this console cascade to real data.

## Checks

```bash
npm run lint
npm run build
```
