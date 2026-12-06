### Changed

- Agents use fewer model tokens. A repeated tool search no longer sends the full tool schemas and guidance again in the same conversation.
- ACP agents get their OpenBot instructions again after a failed prompt only when the agent may not have kept them. A small change to the instructions now sends only the changed parts.
- Codex background calls, such as finish checks, memory reviews, summaries and the live voice relay, send a shorter prompt without the skills, permissions, environment and collaboration sections and without the plan tool.
- Browser snapshots attach a page image for an embedded frame only when the frame fills more than 15% of the visible page, and the automatic image is a JPEG of at most 1568 pixels on its long side. Explicit screenshots do not change.
- Teammate messages no longer repeat rules that the agent instructions already give, and a turn that starts with several teammate messages writes their shared rules once.
- Notes that continue an unfinished request are shorter: they state the approval and stop rule once and no longer repeat the language rule.
- A saved memory that is not essential no longer makes agents with turn context resend their memory block.
- The browser `list_tabs` and `status` tools send each tab with only its id, title, URL and chat, plus the fields that are not at their default value.
- `query_data` answers are at most about 28 KB, and each text value is cut at 500 characters. A note tells the agent how many rows came back and how to read the rest of a cut value.
- History tools leave out message fields that are at their default value, and their cursors are about half as long.
- Results from MCP tools are cut at 40,000 characters per item, with a note on how to read more. Audio and binary resource data is replaced by its size.
- Browser snapshots give each embedded frame's URL once in a frames list, instead of on every element in the frame.
- `channel_history` sends each message once, without a copy of the channel, and leaves out message and task fields that are at their default value.
- Codex main sessions turn off Codex's own memory feature, so a user config that turns it on no longer adds Codex memory calls beside OpenBot's memory.
- The finish check gives its fixed rules before the request and the work of the agent, so the start of its prompt is the same on each check and can be cached.
- `list_routines`, `list_tables` and `list_channels` leave out fields that the agent already knows or that are empty: the agent id and save times of a routine, an empty webhook list, a null table owner, and a channel title that repeats the name.
- Browser snapshots and action results leave out loading, truncated, focus, diagnostics and actions when they are at their default value.
- Memory update blocks no longer repeat the memory rules and the byte limit of the full block, and the home skill list gives the skills folder once instead of a path on each skill.
