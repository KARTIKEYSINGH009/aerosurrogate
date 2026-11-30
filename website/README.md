# AeroSurrogate Website (`website/`)

Next.js (App Router) + Tailwind CSS + React Three Fiber frontend for AeroSurrogate.

## Local Development & Build

```bash
cd website
npm install
npm run build
npm run dev
```

## FastAPI Connection

Set `NEXT_PUBLIC_API_URL` (e.g. `https://your-fastapi-host`) in `.env.local` or Vercel Environment Variables to connect `/predict` and `/optimize`. When unset or unreachable, the UI displays the measured fastback sample values (`Cd 0.264`, `Cl 0.082`, `2.21 m²`, `9.8 kW @ 110 km/h`) and clearly labels panels as Sample Data.

## Vercel Deployment

1. Import `https://github.com/KARTIKEYSINGH009/aerosurrogate` in Vercel.
2. Set **Root Directory** to `website`.
3. Deploy (uses `next build` automatically).
