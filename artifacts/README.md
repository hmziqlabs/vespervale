# VESPERVALE — redacted agent-session artifacts

Clean, human-readable transcripts of five VESPERVALE build experiments. Each experiment started from the same 22 KB `TASK.md` brief. The artifacts are generated from the original harness logs, with reasoning omitted and private values normalized.

The human-readable entry point for each run is `transcript.md` (for `run-subq`, the main high-thinking run; the initial attempt has its own file).

## Experiments

| Run | Harness | Model | Effort | Project |
| --- | --- | --- | --- | --- |
| `run-kimi` | OpenCode Go | `opencode-go/kimi-k3.1-pro#max` | max | `vespervale-opencode-go` |
| `run-deepseek` | OpenCode Go | `opencode-go/deepseek-v4.1-flash#max` | max | `vespervale-opencode-deepseek` |
| `run-sonnet` | Claude Code | `claude-sonnet-5-5` | medium | `vespervale-claude-sonnet` |
| `run-haiku` | Claude Code | `claude-haiku-5-5` | max | `vespervale-claude-haiku` |
| `run-subq` | Pi | `subq/subq-savant-1.4` | max (initial) / high (main) | `vespervale-subq` |

## The `run-subq` split

Pi writes a new session file when a run is restarted. `run-subq` therefore contains two sessions from the same project:

- `transcript-initial-max.md` — the initial max-thinking attempt. It ends without a final report; the last assistant turn is empty, and the only later activity is an orchestrator follow-up.
- `transcript.md` — the later high-thinking run. It built the site and includes the mountain overhaul requested at 01:41 UTC on 2026-12-03.

They are kept separate rather than merged because the second session does not continue the first one's context; it starts from a short code-first brief.

## Method

1. **Locate.** Sources were selected by project directory. OpenCode sessions were matched in the `session_v2` table by `directory` and exported from `session_message` / `session_part`; no unrelated sessions were read into the artifacts.
2. **Normalize.** Each harness format was mapped to one event stream: timestamp, role, kind, tool, text, truncation flag, and metadata. Kinds are `message`, `assistant_text`, `reasoning`, `tool_call`, `tool_result`, `compaction`, `notice`, and `idle`.
3. **Trim.** Tool calls are capped at 3 KB and tool results at 4 KB. Context-compaction summaries are capped at 2.5 KB. Every truncation carries a character-count note. Assistant prose is capped at 8 KB.
4. **Omit reasoning.** Visible reasoning is replaced with a character-count marker. Opaque provider reasoning tokens are removed entirely. Claude Code's synthetic replay messages and REPL-internal tool echoes are omitted; their results are folded into the preceding REPL call. Poll/event envelopes are attached to the call that produced them.
5. **Redact.** See below. Redaction runs before the transcript is rendered.
6. **Package.** One gzipped JSONL event stream per session, one metadata file per run, per-run zips, and a combined zip.

## Redaction

The following are replaced throughout: home-directory paths and the local username; API-key and token-shaped strings; authorization and cookie header values; private-key blocks; password and secret assignments; email addresses; UUIDs and session/message identifiers; organization and account identifiers; IPv4/IPv6 addresses; private hostnames; terminal handles; inline images and base64 payloads; opaque reasoning tokens; and transport nonces.

Public package names, CDN domains, model names, harness names, project labels, commands, file names, scores, and timings are retained because they are the technical substance of the archive.

## Included and omitted

- **Included:** user/orchestrator messages, assistant prose, tool names, commands and paths, truncated tool output, compaction markers, session notices, final reports, and timing metadata.
- **Omitted:** system prompts, tool schemas, harness bookkeeping, API request bodies, skill listings, file-read attachments that duplicate tool output, synthetic message replays, raw images, and full reasoning traces.
- **Not used:** OpenCode's `shell/` sidecar files. The matching sessions did not reference them; their outputs are embedded in the session parts.

## Manifest

| Run | Messages | Tool calls | Transcript | Events (gz) |
| --- | ---: | ---: | ---: | ---: |
| `run-kimi` | 70 | 70 | 222.1 KB | 51.2 KB |
| `run-deepseek` | 126 | 123 | 268.1 KB | 65.1 KB |
| `run-sonnet` | 178 | 633 | 128.5 KB | 36.9 KB |
| `run-haiku` | 540 | 2,866 | 421.5 KB | 121.5 KB |
| `run-subq` | 239 | 225 | 257.4 KB (2 files) | 76.5 KB (2 files) |

Full file sizes and SHA-256 digests are in `manifest.json`.

## Validation

Final artifacts (including zip contents) were scanned for forbidden patterns. Counts are occurrences, not files:

| Check | Count |
| --- | ---: |
| api-key prefix (token start) | 0 |
| authorization token | 0 |
| home path | 0 |
| local username | 0 |
| session-id key | 0 |
| session-id prefix | 0 |
| email address | 0 |
| IPv4 address | 0 |
| opaque reasoning token | 0 |

## Missing or incomplete

None. All five experiments and both Pi sessions were located and parsed.

## Notes

- The Claude Code runs recorded many synthetic replay messages; message counts in `meta.json` distinguish real assistant turns from omitted replays.
- The OpenCode runs used a code-execution tool that batched inner `read`, `shell`, and `write` calls. The transcript shows the outer call and its combined result; `meta.inner_tools` lists the inner tool names where the harness recorded them.
- Timestamps are UTC as recorded by each harness.
