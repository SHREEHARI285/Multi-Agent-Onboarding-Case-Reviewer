# AI usage disclosure

## Tools used

ChatGPT was used for initial planning and coding prompts. OpenAI Codex was used in the shared workspace for planning documents, implementation, debugging, verification and submission documentation. The application itself uses a deterministic mock. It makes no calls to an OpenAI model or other external AI provider.

## AI-assisted work

- Drafted the engineering plan, architecture, agent design, database design, and workflow design.
- Implemented the React UI and API client, Express API, typed contracts, SQLite schema and repositories, synthetic fixtures, agents and supervisor.
- Added and ran automated tests and used Chrome tools to verify the local workflow. Documented observed results and limitations in the [test report](TEST_REPORT.md).
- Fixed verified issues involving startup recovery, evidence attribution, request handling and narrow navigation, and prepared the submission documentation.

## Candidate involvement and review

The candidate supplied the assessment objectives, stack, functional requirements, and acceptance criteria in the project conversation. No separate candidate manual review of code, architecture, tests, browser results, or this disclosure is recorded. The verification described in the test report was AI-assisted. The candidate should add only reviews or contributions that they actually performed and can describe.

## Decisions for candidate confirmation

- Confirm the single-process, inline supervisor and SQLite design as intentional assessment trade-offs.
- Confirm the synthetic-only scope, deterministic mock, and use of the two demonstration routing modes.
- Confirm the intended production controls and which architecture decisions the candidate is prepared to defend.
- Confirm that this disclosure matches the candidate's own record of tool use and any subsequent review.
