export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Użyj metody GET." });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return res.status(500).json({
      error: "Brak konfiguracji Supabase w Vercel."
    });
  }

  return res.status(200).json({
    supabaseUrl: url,
    supabaseKey: key
  });
}
