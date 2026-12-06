### Changed

- Agents use fewer model tokens. A repeated tool search no longer sends the full tool schemas and guidance again in the same conversation.
- ACP agents get their OpenBot instructions again after a failed prompt only when the agent may not have kept them. A small change to the instructions now sends only the changed parts.
- Codex background calls, such as finish checks, memory reviews, summaries and the live voice relay, send a shorter prompt without the skills, permissions, environment and collaboration sections and without the plan tool.
