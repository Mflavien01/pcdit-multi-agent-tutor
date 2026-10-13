# PCDIT Multi-Agent Tutor

Prototype de tuteur multi-agent pour accompagner les étudiants dans les étapes PCDIT : Problem, Concrete cases, Design, Implementation et Testing.

Le dépôt regroupe deux implémentations, LangGraph et CrewAI, qui utilisent les mêmes problèmes, prompts et réponses de référence.

## Structure

- `langgraph/` : prototype JavaScript avec LangGraph.
- `crewai/` : prototype Python avec CrewAI.
- `shared/prompts/` : prompts communs aux deux implémentations.
- `shared/datasets/` : problèmes, tests et interactions de référence.
- `shared/schemas/` : formats des données partagées.
- `docs/` : diagrammes, résultats et rapports.
- `shared/config/` : politique commune de sélection des fournisseurs et des modèles.

Les clés API doivent rester dans des fichiers `.env` locaux et ne doivent pas être ajoutées au dépôt.

## LLM configuration

LangGraph and CrewAI use the same public model policy defined in
`shared/config/llm-policy.json`.

In development, providers are tried in this order:

1. Gemini, using the available free API keys.
2. OpenRouter, only if all Gemini keys fail.

For framework comparisons, LangGraph and CrewAI must use the same provider and
the same model. The provider, model, framework, problem ID and run ID must be
recorded with every benchmark result.

Each implementation keeps its own private API keys in a local `.env` file:

```text
LLM_PROVIDER=auto
GEMINI_API_KEYS=
GEMINI_MODEL=gemini-2.5-flash
OPENROUTER_API_KEY=
OPENROUTER_MODEL=google/gemini-2.5-flash
```

Valid values for LLM_PROVIDER are:

- `auto`: Gemini first, then OpenRouter as fallback.
- `gemini`: Gemini only.
- `openrouter`: OpenRouter only.

API keys must never be added to Git. Only .env.example files without real
keys may be committed.
