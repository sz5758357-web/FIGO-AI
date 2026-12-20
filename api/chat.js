
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const key = process.env.OPENROUTER_API_KEY;

  if (!key) {
    return res.status(500).json({
      error: "Brak klucza API w Vercel."
    });
  }

  try {
    const { messages } = req.body || {};

    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({
        error: "Brak wiadomości."
      });
    }

    const safeMessages = messages.slice(-12).map((msg) => {
      if (!["user", "assistant"].includes(msg.role)) {
        throw new Error("Nieprawidłowa rola wiadomości.");
      }

      if (typeof msg.content === "string") {
        return {
          role: msg.role,
          content: msg.content.slice(0, 12000)
        };
      }

      if (Array.isArray(msg.content)) {
        return {
          role: msg.role,
          content: msg.content.filter((part) => {
            if (part.type === "text") {
              return typeof part.text === "string";
            }

            if (part.type === "image_url") {
              return typeof part.image_url?.url === "string" &&
                part.image_url.url.startsWith("data:image/");
            }

            return false;
          })
        };
      }

      throw new Error("Nieobsługiwana wiadomość.");
    });

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "X-Title": "FIGO AI"
        },
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",

          // Zapasowy model dobierany do rodzaju zapytania.
          models: [
            "nvidia/nemotron-3.5-super-vl:free",
            "openrouter/free"
          ],

          provider: {
            allow_fallbacks: true
          },

          messages: [
            {
              role: "system",
              content:
                "Jesteś FIGO, osobistym asystentem AI. " +
                "Mówisz po polsku, naturalnie i konkretnie. " +
                "Analizujesz zdjęcia, jeśli użytkownik je prześle. " +
                "Nie udajesz wykonywania czynności."
            },
            ...safeMessages
          ],

          max_tokens: 700,
          temperature: 0.6
        })
      }
    );

    const data = await response.json();

    if (!response.ok || data.error) {
      const error = data.error || {};

      console.error("FIGO OpenRouter:", response.status, error);

      return res.status(502).json({
        error:
          `${error.message || "Błąd dostawcy"} | ` +
          `HTTP: ${response.status} | ` +
          `Kod: ${error.code || "brak"}`
      });
    }

    const answer = data.choices?.[0]?.message?.content;

    if (!answer) {
      return res.status(502).json({
        error: "Model nie zwrócił odpowiedzi."
      });
    }

    return res.status(200).json({
      answer,
      model: data.model || "unknown"
    });

  } catch (error) {
    console.error("FIGO:", error);

    return res.status(500).json({
      error: error.message || "Błąd serwera FIGO."
    });
  }
}
