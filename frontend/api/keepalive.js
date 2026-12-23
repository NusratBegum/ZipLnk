// Run daily by the Vercel schedule in vercel.json: one API request that reaches the database, so Supabase's
// free tier never sees the quiet week that makes it pause the project (which takes the API down).
// It opens a short link that doesn't exist: that needs no sign-in, and "not found" is the healthy answer.
export default async function handler(_req, res) {
  try {
    const api = await fetch(`${process.env.VITE_API_URL}/uptime-check`, { redirect: 'manual', signal: AbortSignal.timeout(25_000) })
    res.status(api.status < 500 ? 200 : 502).send(api.status < 500 ? 'ok' : `api answered ${api.status}`)
  } catch (err) {
    res.status(502).send(`api unreachable: ${err.message}`)
  }
}
