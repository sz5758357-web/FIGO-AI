
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Niedozwolona metoda" });
  }

  try {
    const { messages = [] } = req.body || {};

    if (!process.env.OPENROUTER_API_KEY) {
      return res.status(500).json({ error: "Brak klucza API" });
    }

    const safeMessages = messages
      .filter(m => ["user", "assistant"].includes(m.role))
      .slice(-8)
      .map(m => {
        if (typeof m.content === "string") {
          return { role: m.role, content: m.content.slice(0, 3000) };
        }

        if (m.role === "user" && Array.isArray(m.content)) {
          const parts = m.content.filter(p =>
            p.type === "text" ||
            (p.type === "image_url" &&
             typeof p.image_url?.url === "string" &&
             p.image_url.url.startsWith("data:image/"))
          ).slice(0, 2);

          return { role: m.role, content: parts };
        }

        return null;
      }).filter(Boolean);

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-Title": "FIGO SPACE"
        },
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          messages: [
            {
              role: "system",
              content: "Jesteś FIGO, inteligentnym polskim asystentem. Mów naturalnie, konkretnie i przyjaźnie. Odpowiadaj raczej krótko. Jeśli użytkownik wysyła zdjęcie, dokładnie opisz to, co rzeczywiście na nim widzisz. Nie wymyślaj szczegółów. Nie twierdź, że wykonujesz czynności, do których nie masz dostępu."
            },
            ...safeMessages
          ],
          temperature: 0.5,
          max_tokens: 450
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({
        error: data.error?.message || "Błąd AI"
      });
    }

    return res.status(200).json({
      answer: data.choices?.[0]?.message?.content || "Brak odpowiedzi"
    });

  } catch (error) {
    return res.status(500).json({ error: "Błąd FIGO" });
  }
}
