
export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb"
    }
  }
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Użyj metody POST."
    });
  }

  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "Brak GROQ_API_KEY w ustawieniach Vercel."
    });
  }

  try {
    const { audio, mimeType } = req.body || {};

    if (
      typeof audio !== "string" ||
      audio.length < 100 ||
      audio.length > 7500000
    ) {
      return res.status(400).json({
        error: "Nagranie jest puste lub za duże."
      });
    }

    const allowedTypes = [
      "audio/webm",
      "audio/mp4",
      "audio/ogg",
      "audio/wav",
      "audio/mpeg"
    ];

    const cleanMime = String(mimeType || "audio/mp4")
      .split(";")[0]
      .toLowerCase();

    if (!allowedTypes.includes(cleanMime)) {
      return res.status(400).json({
        error: "Nieobsługiwany format nagrania."
      });
    }

    const buffer = Buffer.from(audio, "base64");

    if (!buffer.length) {
      return res.status(400).json({
        error: "Nie udało się odczytać nagrania."
      });
    }

    const extensions = {
      "audio/webm": "webm",
      "audio/mp4": "mp4",
      "audio/ogg": "ogg",
      "audio/wav": "wav",
      "audio/mpeg": "mp3"
    };

    const file = new File(
      [buffer],
      `figo-recording.${extensions[cleanMime]}`,
      { type: cleanMime }
    );

    const form = new FormData();
    form.append("file", file);
    form.append("model", "whisper-large-v3-turbo");
    form.append("language", "pl");
    form.append("response_format", "json");

    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`
        },
        body: form
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("FIGO WHISPER:", data);

      return res.status(502).json({
        error: data.error?.message ||
          "Groq Whisper nie rozpoznał nagrania."
      });
    }

    return res.status(200).json({
      text: data.text || "",
      model: "Groq Whisper"
    });

  } catch (error) {
    console.error("FIGO TRANSCRIBE:", error);

    return res.status(500).json({
      error: error.message ||
        "Wewnętrzny błąd mikrofonu FIGO."
    });
  }
}
