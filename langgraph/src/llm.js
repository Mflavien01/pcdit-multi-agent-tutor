import { GoogleGenAI } from "@google/genai";
import "dotenv/config";

const provider = process.env.LLM_PROVIDER ?? "gemini";

//Gemini :
const geminiKeys = (process.env.GEMINI_API_KEYS ?? "")
  .split(",")
  .map((key) => key.trim())
  .filter(Boolean);

async function callGemini(prompt) {
  if (geminiKeys.length === 0) {
    throw new Error("No Gemini API key configured.");
  }

  for (const apiKey of geminiKeys) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
      });

      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
        contents: prompt,
      });

      return response.text;
    } catch (error) {
      console.error("Gemini call failed with one key.");
    }
  }

  throw new Error("All Gemini API keys failed.");
}

// OpenRouter :

async function callOpenRouter(prompt) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL ?? "google/gemini-2.5-flash",

        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();

    throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
  }

  const data = await response.json();

  return data.choices[0].message.content;
}

//manage API :
export async function callLLM(prompt) {
  if (provider === "gemini") {
    return callGemini(prompt);
  }

  if (provider === "openrouter") {
    return callOpenRouter(prompt);
  }

  throw new Error(`Unknown LLM_PROVIDER: ${provider}`);
}