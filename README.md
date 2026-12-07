# Paperflow

A MERN starter for everyday PDF page tasks. The frontend is designed for Vercel and the Express API for Render. The project is split into two apps:

- `frontend/` — React and Vite web interface
- `server/` — Express API and MongoDB model

## Included tools

- Merge PDFs (change file order before processing)
- Split a PDF into one-page files in a ZIP archive
- Extract or remove selected pages
- Reorder all pages
- Rotate pages
- Add a text watermark or page numbers

Page selections use one-based numbers, for example `1, 3-5`. Reordering expects every page number exactly once, for example `3, 1, 2`.

Each operation prepares a result preview first. Review the first page, then choose **Export PDF** or **Export ZIP** to download it.

## Run locally

Install Node.js 20 or newer. MongoDB is optional; recent activity is disabled if it is unavailable.

In one terminal:

```powershell
cd server
npm install
Copy-Item .env.example .env
npm run dev
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite development server forwards `/api` requests to the Express server on port `4000`. The frontend also accepts `VITE_API_URL` for a separately hosted API.

Set `MONGODB_URI` in `server/.env` if you want recent activity saved in MongoDB.

## Deploy the frontend to Vercel and the API to Render

1. Push this project to a GitHub repository.
2. In Vercel, import the repository and set **Root Directory** to `frontend`. Vercel detects Vite; use `npm run build` and `dist` if it asks for build settings.
3. In Render, create a Blueprint from the repository. The included `render.yaml` creates the Node API service with `server/` as its root. Set `MONGODB_URI` if you want MongoDB history.
4. Copy the Render service URL (for example, `https://paperflow-api.onrender.com`). Set it as `VITE_API_URL` in the Vercel project environment variables, without a trailing slash, then redeploy the frontend.
5. In Render, set `CLIENT_ORIGINS` to the exact Vercel site URL and `http://localhost:5173`, separated by commas. Include both your Vercel production domain and any preview domain you plan to use.

The frontend sends uploads directly to Render. CORS only allows origins listed in `CLIENT_ORIGINS`.

## Notes

- Uploads are held in server memory while an operation runs; the API does not write uploaded PDFs to disk.
- Uploads are limited to 40 MB per PDF and 30 files per request at the API layer.
- Recent activity stores filenames and operation names, never PDF contents.
- PDF compression and office-format conversion are not included. Image-heavy PDFs need image re-encoding to meaningfully reduce size, which `pdf-lib` does not provide by itself.
