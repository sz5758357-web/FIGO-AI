
const providers = {
  gemini: {
    name: "Google Gemini",
    key: process.env.GEMINI_API_KEY,
    enabled: Boolean(process.env.GEMINI_API_KEY),
    features: ["chat", "vision"]
  },

  groq: {
    name: "Groq",
    key: process.env.GROQ_API_KEY, 
    enabled: Boolean(process.env.GROQ_API_KEY),
    features: ["chat", "speech-to-text"]
  },

  tavily: {
    name: "Tavily Search",
    key: tvly-1NMQs0-pvEe5EbtFFTlcUn9oZRuHFytc99c0CsvQx1IPIXVoF,
    enabled: Boolean(process.env.TAVILY_API_KEY),
    features: ["web-search"]
  },

  openrouter: {
    name: "OpenRouter",
    key: process.env.OPENROUTER_API_KEY,
    enabled: Boolean(process.env.OPENROUTER_API_KEY),
    features: ["chat", "vision"]
  },

  cloudflare: {
    name: "Cloudflare Workers AI",
    key: process.env.CLOUDFLARE_API_TOKEN,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    enabled: Boolean(
      process.env.CLOUDFLARE_API_TOKEN &&
      process.env.CLOUDFLARE_ACCOUNT_ID
    ),
    features: ["chat", "vision"]
  }
};

export default providers;

export function getProviders(feature) {
  return Object.entries(providers)
    .filter(([name, provider]) =>
      provider.enabled && provider.features.includes(feature)
    )
    .map(([name, provider]) => ({
      id: name,
      name: provider.name
    }));
}
