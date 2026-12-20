const SYSTEM_PROMPT = `
Jesteś FIGO, osobistym asystentem AI.
Odpowiadasz po polsku, naturalnie i konkretnie.
Pomagasz w codziennych zadaniach.
Jeśli otrzymasz zdjęcie, analizujesz jego zawartość.
Nie twierdzisz, że wykonałeś czynności, których nie wykonałeś.
Jeśli dostaniesz wyniki wyszukiwania, korzystaj z nich
i podawaj linki do źródeł. Nie wymyślaj źródeł.
`;

const OPENROUTER_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
];

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite"
];

function getTextFromMessage(content) {
  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    return content
      .filter(p => p.type === "text" && typeof p.text === "string")
      .map(p => p.text)
      .join(" ");
  }

  return "";
}

function getImageParts(content) {
  if (!Array.isArray(content)) return [];

  return content
    .filter(p =>
      p.type === "image_url" &&
      typeof p.image_url?.url === "string" &&
      /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(p.image_url.url)
    )
    .map(p => {
      const match = p.image_url.url.match(
        /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i
      );

      if (!match) return null;

      return {
        mimeType: match[1],
        data: match[2]
      };
    })
    .filter(Boolean);
}

function toGeminiContents(messages) {
  return messages.map(msg => {
    const parts = [];

    if (typeof msg.content === "string") {
      parts.push({ text: msg.content });
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part.type === "text" && typeof part.text === "string") {
          parts.push({ text: part.text });
        }

        if (part.type === "image_url") {
          const image = getImageParts([part])[0];

          if (image) {
            parts.push({
              inlineData: {
                mimeType: image.mimeType,
                data: image.data
              }
            });
          }
        }
      }
    }

    return {
      role: msg.role === "assistant" ? "model" : "user",
      parts
    };
  }).filter(item => item.parts.length);
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function searchWeb(query) {
  const key = process.env.TAVILY_API_KEY;

  if (!key || !query) {
    return { context: "", sources: [] };
  }

  const response = await fetch(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 5,
        include_answer: true
      }),
      signal: AbortSignal.timeout(20000)
    }
  );

  const data = await readJson(response);

  if (!response.ok) {
    throw new Error(data.error || `Tavily HTTP ${response.status}`);
  }

  const sources = (data.results || []).slice(0, 5).map(item => ({
    title: item.title || "Źródło",
    url: item.url,
    content: item.content || ""
  }));

  const context = [
    data.answer ? `Podsumowanie wyszukiwania: ${data.answer}` : "",
    ...sources.map((item, index) =>
      `[${index + 1}] ${item.title}\n${item.content}\nURL: ${item.url}`
    )
  ].filter(Boolean).join("\n\n");

  return { context, sources };
}

async function askGemini(messages, searchContext) {
  const key = process.env.GEMINI_API_KEY;

  if (!key) throw new Error("Brak klucza Gemini.");

  const customModel = process.env.GEMINI_MODEL;

  const models = [
    ...(customModel ? [customModel] : []),
    ...GEMINI_MODELS
  ].filter((model, index, array) =>
    array.indexOf(model) === index
  );

  const contents = toGeminiContents(messages);

  if (searchContext && contents.length) {
    contents[contents.length - 1].parts.push({
      text: `\n\nWYNIKI WYSZUKIWANIA:\n${searchContext}`
    });
  }

  const errors = [];

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: SYSTEM_PROMPT }]
            },
            contents,
            generationConfig: {
              temperature: 0.6,
              maxOutputTokens: 900
            }
          }),
          signal: AbortSignal.timeout(45000)
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data.error?.message || `Gemini HTTP ${response.status}`
        );
      }

      const answer = (data.candidates?.[0]?.content?.parts || [])
        .map(part => part.text || "")
        .join("")
        .trim();

      if (!answer) {
        throw new Error("Gemini nie zwrócił odpowiedzi.");
      }

      return { answer, model };

    } catch (error) {
      console.error(`FIGO Gemini ${model}:`, error.message);
      errors.push(`${model}: ${error.message}`);
    }
  }

  throw new Error(errors.join(" | "));
}

async function askGroq(messages, searchContext) {
  const key = process.env.GROQ_API_KEY;

  if (!key) throw new Error("Brak klucza Groq.");

  const model = process.env.GROQ_MODEL ||
    "llama-3.3-70b-versatile";

  const groqMessages = [
    {
      role: "system",
      content: SYSTEM_PROMPT +
        (searchContext
          ? `\n\nWYNIKI WYSZUKIWANIA:\n${searchContext}`
          : "")
    },
    ...messages.map(msg => ({
      role: msg.role,
      content: getTextFromMessage(msg.content)
    }))
  ];

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: groqMessages,
        temperature: 0.6,
        max_tokens: 900
      }),
      signal: AbortSignal.timeout(45000)
    }
  );

  const data = await readJson(response);

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Groq HTTP ${response.status}`
    );
  }

  const answer = data.choices?.[0]?.message?.content;

  if (!answer || typeof answer !== "string") {
    throw new Error("Groq nie zwrócił odpowiedzi.");
  }

  return {
    answer,
    model: data.model || model
  };
}

async function askOpenRouter(messages, searchContext) {
  const key = process.env.OPENROUTER_API_KEY;

  if (!key) throw new Error("Brak klucza OpenRouter.");

  const routerMessages = [
    {
      role: "system",
      content: SYSTEM_PROMPT +
        (searchContext
          ? `\n\nWYNIKI WYSZUKIWANIA:\n${searchContext}`
          : "")
    },
    ...messages
  ];

  const requests = [
    {
      models: OPENROUTER_MODELS,
      provider: { allow_fallbacks: true }
    },
    {
      model: "openrouter/free"
    }
  ];

  const errors = [];

  for (const routing of requests) {
    try {
      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            "X-Title": "FIGO SPACE"
          },
          body: JSON.stringify({
            ...routing,
            messages: routerMessages,
            max_tokens: 900,
            temperature: 0.6
          }),
          signal: AbortSignal.timeout(45000)
        }
      );

      const data = await readJson(response);

      if (!response.ok || data.error) {
        throw new Error(
          data.error?.message || `OpenRouter HTTP ${response.status}`
        );
      }

      const answer = data.choices?.[0]?.message?.content;

      if (!answer || typeof answer !== "string") {
        throw new Error("OpenRouter nie zwrócił odpowiedzi.");
      }

      return {
        answer,
        model: data.model || "OpenRouter"
      };

    } catch (error) {
      console.error("FIGO OpenRouter:", error.message);
      errors.push(error.message);
    }
  }

  throw new Error(errors.join(" | "));
}

async function verifyUser(req) {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7);
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Brak konfiguracji Supabase.");
  }

  const response = await fetch(
    `${url}/auth/v1/user`,
    {
      method: "GET",
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) return null;

  const user = await readJson(response);

  return user?.id ? user : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Użyj metody POST."
    });
  }

  try {
    const user = await verifyUser(req);

    if (!user) {
      return res.status(401).json({
        error: "Zaloguj się do FIGO, aby korzystać z asystenta."
      });
    }

    const body = req.body || {};
    const { messages } = body;

    const webSearch =
      body.webSearch === true || body.search === true;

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
            return getImageParts([part]).length > 0;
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
      getImageParts(msg.content).length > 0
    );

    const lastUserMessage = [...safeMessages]
      .reverse()
      .find(msg => msg.role === "user");

    const query = getTextFromMessage(
      lastUserMessage?.content
    ).slice(0, 500);

    let searchContext = "";
    let searchSources = [];
    let searchUsed = false;

    if (webSearch && query && process.env.TAVILY_API_KEY) {
      try {
        const search = await searchWeb(query);

        searchContext = search.context;
        searchSources = search.sources;
        searchUsed = searchSources.length > 0;

      } catch (error) {
        console.error("FIGO SEARCH:", error.message);
      }
    }

    const providers = [];

    if (process.env.GEMINI_API_KEY) {
      providers.push({
        name: "Gemini",
        run: () => askGemini(safeMessages, searchContext)
      });
    }

    if (!hasImage && process.env.GROQ_API_KEY) {
      providers.push({
        name: "Groq",
        run: () => askGroq(safeMessages, searchContext)
      });
    }

    if (process.env.OPENROUTER_API_KEY) {
      providers.push({
        name: "OpenRouter",
        run: () => askOpenRouter(safeMessages, searchContext)
      });
    }

    if (!providers.length) {
      return res.status(500).json({
        error: "Nie znaleziono aktywnego dostawcy AI w Vercel."
      });
    }

    const errors = [];

    for (const provider of providers) {
      try {
        const result = await provider.run();

        return res.status(200).json({
          answer: result.answer,
          model: result.model,
          provider: provider.name,
          searchUsed,
          searchSources
        });

      } catch (error) {
        console.error(
          `FIGO ${provider.name}:`,
          error.message
        );

        errors.push(`${provider.name}: ${error.message}`);
      }
    }

    return res.status(502).json({
      error: "Nie udało się połączyć z dostawcami AI.",
      details: errors
    });

  } catch (error) {
    console.error("FIGO SERVER:", error);

    return res.status(500).json({
      error: error.message || "Wewnętrzny błąd FIGO."
    });
  }
}
