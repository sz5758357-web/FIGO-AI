
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { messages } = req.body || {};

    if (!Array.isArray(messages)) {
      return res.status(400).json({ error: "Nieprawidłowe wiadomości." });
    }

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-Title": "FIGO AI"
        },
        body: JSON.stringify({
          model: "openrouter/free",
          messages: [
            {
              role: "system",
              content: "Jesteś FIGO, osobistym asystentem AI. Mówisz po polsku, naturalnie i konkretnie. Pomagasz użytkownikowi w codziennych zadaniach. Nie udawaj, że wykonałeś czynności, których nie wykonałeś."
            },
            ...messages.slice(-20)
          ]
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
      answer: data.choices?.[0]?.message?.content || "Brak odpowiedzi."
    });

  } catch (error) {
    return res.status(500).json({
      error: "Wystąpił błąd FIGO."
    });
  }
}
