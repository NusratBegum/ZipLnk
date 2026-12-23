// Run daily by the Vercel schedule in vercel.json: one API request that reaches the database, so Supabase's
// free tier never sees the quiet week that makes it pause the project (which takes the API down).
export default async function handler(_req, res) {
  try {
    const api = await fetch(`${process.env.VITE_API_URL}/api/v1/analytics?codes=uptime-check`, { signal: AbortSignal.timeout(25_000) })
    res.status(api.ok ? 200 : 502).send(api.ok ? 'ok' : `api answered ${api.status}`)
  } catch (err) {
    res.status(502).send(`api unreachable: ${err.message}`)
  }
}
