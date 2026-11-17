import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import { readFileSync } from "node:fs";
import net from "node:net";

// Node's default per-address connect timeout (250 ms) is too short on slow
// networks: every attempt gets aborted and fetch fails with ETIMEDOUT.
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);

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


export const llmMetrics = {
  calls: 0,
  failedCalls: 0,
  promptTokens: 0,
  answerTokens: 0,
  totalTokens: 0,
  timeInLLMCallsMs: 0,
  provider: undefined,
  model: undefined,
};

//Gemini :
const geminiKeys = (process.env.GEMINI_API_KEYS ?? "")
  .split(",")
  .map((key) => key.trim())
  .filter(Boolean);

let geminiKeyIndex = 0;

async function callGemini(prompt) {
  if (geminiKeys.length === 0) {
    throw new Error("No Gemini API key configured.");
  }

  for (let attempt = 0; attempt < geminiKeys.length; attempt += 1) {
    const apiKey = geminiKeys[geminiKeyIndex];
    const startedAt = performance.now();

    try {
      const ai = new GoogleGenAI({
        apiKey,
      });

      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: prompt,
      });

      const usage = response.usageMetadata ?? {};

      llmMetrics.calls += 1;
      llmMetrics.promptTokens += usage.promptTokenCount ?? 0;
      llmMetrics.answerTokens += usage.candidatesTokenCount ?? 0;
      llmMetrics.totalTokens += usage.totalTokenCount ?? 0;
      llmMetrics.timeInLLMCallsMs += performance.now() - startedAt;
      llmMetrics.provider = "gemini";
      llmMetrics.model = geminiModel;

      return response.text;
    } catch (error) {
      llmMetrics.failedCalls += 1;
      llmMetrics.timeInLLMCallsMs += performance.now() - startedAt;

      console.error(
        `Gemini call failed with key #${geminiKeyIndex}: ${error?.cause?.code ?? error?.message ?? error}`,
      );
      geminiKeyIndex = (geminiKeyIndex + 1) % geminiKeys.length;
    }
  }

  throw new Error("All Gemini API keys failed.");
}

// OpenRouter :

async function callOpenRouterOnce(prompt) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }
  const startedAt = performance.now();

  try {
    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: openRouterModel,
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

      const error = new Error(`OpenRouter error ${response.status}: ${errorText}`);
      error.status = response.status;
      throw error;
    }

    const data = await response.json();
    const usage = data.usage ?? {};

    llmMetrics.calls += 1;
    llmMetrics.promptTokens += usage.prompt_tokens ?? 0;
    llmMetrics.answerTokens += usage.completion_tokens ?? 0;
    llmMetrics.totalTokens += usage.total_tokens ?? 0;
    llmMetrics.timeInLLMCallsMs += performance.now() - startedAt;
    llmMetrics.provider = "openrouter";
    llmMetrics.model = openRouterModel;

    return data.choices[0].message.content;
  } catch (error) {
    llmMetrics.failedCalls += 1;
    llmMetrics.timeInLLMCallsMs += performance.now() - startedAt;

    throw error;
  }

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

// The shared pool of a model can be rate-limited upstream (429) or briefly down (5xx):
// wait and retry the same call, so one busy minute does not end a whole scripted run.
// Each failed attempt still counts in failedCalls; the waiting time is not LLM time.
const retryWaitsSeconds = [15, 30, 60, 90, 120];

async function callOpenRouter(prompt) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await callOpenRouterOnce(prompt);
    } catch (error) {
      const wait = retryWaitsSeconds[attempt];
      const retryable = error.status === 429 || error.status >= 500;
      if (!retryable || wait === undefined) throw error;
      console.error(`OpenRouter ${error.status}: retry ${attempt + 1}/${retryWaitsSeconds.length} in ${wait} s`);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
  }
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
        `${providerName} failed (${error?.cause?.code ?? error?.message}). Trying the next configured provider.`,
      );
    }
  }

  throw new Error("All configured LLM providers failed.", {
    cause: lastError,
  });
}