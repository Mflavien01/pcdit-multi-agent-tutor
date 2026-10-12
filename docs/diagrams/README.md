# Graph comparison

`current.mmd` is the graph designed manually from the current implementation. `generated-current.mmd` is exported directly by LangGraph with `getGraphAsync().drawMermaid()`.

Both diagrams contain the same nodes and transitions: Start, P, C, D, I, T, and End. This confirms that the manual diagram matches the current LangGraph implementation.

The main differences are visual. The manual diagram is horizontal and uses the full names of the PCDIT stages, while the generated diagram is vertical and uses the technical node identifiers. LangGraph also adds its own styles for the start and end nodes.

`target.mmd` represents the planned architecture. Its P stage contains a tutor, a regex safeguard, a verifier, human validation, and correction loops. These elements are not implemented in the LangGraph prototype yet.
