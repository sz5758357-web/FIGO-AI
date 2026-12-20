
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Dozwolone jest tylko POST."
    });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "Brak klucza OPENROUTER_API_KEY w Vercel."
    });
  }

  try {
    const { messages } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: "Nie otrzymałem żadnej wiadomości."
      });
    }

    const safeMessages = messages.slice(-12).map((msg) => {
      if (!["user", "assistant"].includes(msg.role)) {
        throw new Error("Nieprawidłowa rola wiadomości.");
      }

      let content = msg.content;

      if (typeof content === "string") {
        return {
          role: msg.role,
          content: content.slice(0, 12000)
        };
      }

      if (Array.isArray(content)) {
        const parts = content.filter((part) => {
          if (part.type === "text") {
            return typeof part.text === "string";
          }

          if (part.type === "image_url") {
            const url = part.image_url?.url;
            return typeof url === "string" &&
              url.startsWith("data:image/");
          }

          return false;
        });

        if (!parts.length) {
          throw new Error("Nieprawidłowa zawartość wiadomości.");
        }

        return {
          role: msg.role,
          content: parts
        };
      }

      throw new Error("Nieobsługiwany format wiadomości.");
    });

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "FIGO AI"
        },
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          messages: [
            {
              role: "system",
              content:
                "Jesteś FIGO, osobistym asystentem AI. " +
                "Mówisz po polsku, naturalnie, konkretnie i przyjaźnie. " +
                "Pomagasz w codziennych zadaniach. " +
                "Jeśli użytkownik prześle zdjęcie, dokładnie je analizujesz. " +
                "Nie udawaj, że wykonałeś czynności, których nie wykonałeś."
            },
            ...safeMessages
          ],
          max_tokens: 600,
          temperature: 0.6
        })
      }
    );

    const data = await response.json();

    const apiError =
      data.error ||
      data.choices?.[0]?.error;

    if (!response.ok || apiError) {
      const details = apiError?.message || "Nieznany błąd dostawcy.";
      const code = apiError?.code || response.status;
      const type = apiError?.metadata?.error_type || "nieznany";

      console.error("FIGO API ERROR:", {
        status: response.status,
        code,
        type,
        message: details
      });

      return res.status(502).json({
        error:
          `OpenRouter: ${details} | HTTP: ${response.status}` +
          ` | Kod: ${code} | Typ: ${type}`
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
    console.error("FIGO SERVER ERROR:", error.message);

    return res.status(500).json({
      error: error.message || "Wewnętrzny błąd FIGO."
    });
  }
}
