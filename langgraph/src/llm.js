import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import { readFileSync } from "node:fs";

const policyUrl = new URL(
  "../../shared/config/llm-policy.json",
  import.meta.url,
);

const llmPolicy = JSON.parse(readFileSync(policyUrl, "utf8"));

const provider = process.env.LLM_PROVIDER ?? "auto";

const geminiModel =
  process.env.GEMINI_MODEL ?? llmPolicy.development.geminiModel;

const openRouterModel =
  process.env.OPENROUTER_MODEL ?? llmPolicy.development.openrouterModel;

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
        model: process.env.GEMINI_MODEL ?? geminiModel,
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
        model: process.env.OPENROUTER_MODEL ?? openRouterModel,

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

async function callProvider(providerName, prompt) {
  if (providerName === "gemini") {
    return callGemini(prompt);
  }

  if (providerName === "openrouter") {
    return callOpenRouter(prompt);
  }

  throw new Error(`Unknown LLM provider: ${providerName}`);
}

//manage API :
export async function callLLM(prompt) {
  if (provider !== "auto") {
    return callProvider(provider, prompt);
  }

  let lastError;

  for (const providerName of llmPolicy.development.providerOrder) {
    try {
      return await callProvider(providerName, prompt);
    } catch (error) {
      lastError = error;
      console.error(
        `${providerName} failed. Trying the next configured provider.`,
      );
    }
  }

  throw new Error("All configured LLM providers failed.", {
    cause: lastError,
  });
}