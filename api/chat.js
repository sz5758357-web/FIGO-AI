
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Użyj metody POST." });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "Brak OPENROUTER_API_KEY w ustawieniach Vercel."
    });
  }

  try {
    const { messages } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: "Nie otrzymałem wiadomości."
      });
    }

    const safeMessages = messages.slice(-10).map(msg => {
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
        const parts = msg.content.filter(part => {
          if (part.type === "text") {
            return typeof part.text === "string";
          }

          if (part.type === "image_url") {
            const url = part.image_url?.url;

            return typeof url === "string" &&
              /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url);
          }

          return false;
        });

        if (!parts.length) {
          throw new Error("Wiadomość ze zdjęciem jest nieprawidłowa.");
        }

        return {
          role: msg.role,
          content: parts
        };
      }

      throw new Error("Nieobsługiwany format wiadomości.");
    });

    const hasImage = safeMessages.some(msg =>
      Array.isArray(msg.content) &&
      msg.content.some(part => part.type === "image_url")
    );

    const models = hasImage
      ? [
          "nvidia/nemotron-3.5-super-vl:free",
          "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
          "openrouter/free"
        ]
      : [
          "openrouter/free",
          "nvidia/nemotron-3.5-super-vl:free",
          "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
        ];

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "FIGO SPACE"
        },
        body: JSON.stringify({
          models,
          messages: [
            {
              role: "system",
              content:
                "Jesteś FIGO, osobistym asystentem AI. " +
                "Mówisz po polsku, naturalnie, konkretnie i przyjaźnie. " +
                "Pomagasz w codziennych zadaniach. " +
                "Jeśli otrzymasz zdjęcie, analizujesz jego zawartość. " +
                "Nie twierdzisz, że wykonałeś czynności, których nie wykonałeś."
            },
            ...safeMessages
          ],
          provider: {
            allow_fallbacks: true
          },
          max_tokens: 700,
          temperature: 0.6
        })
      }
    );

    const data = await response.json();

    if (!response.ok || data.error) {
      const err = data.error || {};

      console.error("FIGO OpenRouter:", {
        status: response.status,
        error: err
      });

      return res.status(502).json({
        error:
          `${err.message || "Dostawca AI jest niedostępny."} ` +
          `| HTTP: ${response.status} ` +
          `| Kod: ${err.code || "brak"}`
      });
    }

    const answer = data.choices?.[0]?.message?.content;

    if (!answer || typeof answer !== "string") {
      return res.status(502).json({
        error: "Model nie zwrócił tekstowej odpowiedzi."
      });
    }

    return res.status(200).json({
      answer,
      model: data.model || "OpenRouter"
    });

  } catch (error) {
    console.error("FIGO SERVER:", error);

    return res.status(500).json({
      error: error.message || "Wewnętrzny błąd FIGO."
    });
  }
}
