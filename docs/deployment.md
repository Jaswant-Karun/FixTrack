# FixTrack Deployment Guide (MongoDB Atlas + Render + Vercel)

## 1. Database: MongoDB Atlas

1. Create a MongoDB Atlas cluster and database named `fixtrack`.
2. Create a database user with least-privilege `readWrite` permissions on the `fixtrack` database.
3. Configure Network Access to allow your Render outbound IP addresses (or `0.0.0.0/0` only if required by Render dynamic egress IPs, paired with strong credentials).
4. Copy the SRV connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/fixtrack?retryWrites=true&w=majority`). Never commit it to Git.

## 2. Backend: Render (`server/`)

This repository includes [render.yaml](../render.yaml) configured for the Express API:
- **Root Directory**: `server`
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`

Set the following environment variables in Render:
- `NODE_ENV=production`
- `MONGODB_URI=<MongoDB Atlas connection string>`
- `JWT_SECRET=<random 32+ character secret>`
- `JWT_EXPIRES_IN=1d`
- `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app` (supports comma-separated origins if needed)
- `COOKIE_SECURE=true`
- `COOKIE_SAME_SITE=none` (required for cross-origin Vercel ↔ Render cookies)

Once deployed, verify `https://<your-render-service>.onrender.com/api/health` returns `200` with `"database": "connected"`.

## 3. Frontend: Vercel (`client/`)

This repository includes [client/vercel.json](../client/vercel.json) so React Router client routes rewrite cleanly to `/index.html`.

Configure the Vercel project:
- **Root Directory**: `client`
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable**:
  - `VITE_API_URL=https://<your-render-service>.onrender.com/api`

Do not place `JWT_SECRET` or `MONGODB_URI` in Vercel environment variables.
