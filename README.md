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

Les clés API doivent rester dans des fichiers `.env` locaux et ne doivent pas être ajoutées au dépôt.
