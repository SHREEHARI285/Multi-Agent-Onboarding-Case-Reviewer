# BankGuard AI workspace guidance

The user has authorized backend implementation. The frontend workspace is reserved for a later phase. [The backend README](readme.md) describes the implemented contract. The initial [planning proposals](docs/planning/) remain available for historical context, and the later backend requirements supersede them where they differ.

## Requirements for implementation

- Use React and TypeScript for the frontend, Node.js and TypeScript for the backend, a relational database, and explicit agent orchestration with an LLM or mock. The planning documents propose Vite, Express, Node.js SQLite, and a deterministic mock.
- Keep all cases, documents, and evidence synthetic. Use seeded fixtures with no uploads, external financial integrations, or API keys in the proposed assessment build.
- Keep agent outputs advisory. Only the workflow supervisor may apply the confirmed autonomy policy or persist a recorded disposition. Keep workflow state, recommendations, and dispositions distinct.
- Preserve typed and runtime-validated hand-offs, evidence references, bounded retries, and an audit trail.
- Keep the active contracts, schema, API documentation, and state transitions aligned. Use isolated databases for tests.
- Record verified facts and unresolved choices accurately. Attribute decisions and contributions only when supported by the project record.
