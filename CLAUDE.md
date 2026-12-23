# Claude Status Pet — Developer Guide for AI Coders

This document is for AI coding assistants (Claude Code, GitHub Copilot CLI, VS Code Copilot) working on this repo. Read this before making changes.

## What This Project Is

A desktop pet (Tauri app) that floats on screen and shows what an AI coding assistant is doing in real time. A single Rust binary handles everything: parsing hook events, writing status, downloading DLC, and rendering the UI.

```
Hook event → claude-status-pet write-status → status-{id}.json → claude-status-pet GUI (file watcher) → UI update
```

**Key principle**: Zero runtime dependencies. The binary is the only distributable — no scripts, no Node.js, no Python at runtime.

## Project Structure

```
claude-status-pet/
├── .claude-plugin/          # Claude Code marketplace
│   └── marketplace.json     # Marketplace registry (points to ./claude)
├── .claude/
│   └── skills/release.md    # /release command (project-level skill)
├── claude/                  # Claude Code plugin
│   ├── .claude-plugin/
│   │   └── plugin.json      # Plugin manifest (DO NOT add "hooks" — auto-discovered)
│   ├── hooks/
│   │   └── hooks.json       # Claude Code hooks → calls binary with --adapter claude
│   ├── skills/pet/SKILL.md  # /pet skill for Claude Code
│   └── skills/emote/SKILL.md # /emote skill: Claude asks the pet for an expression
├── copilot/
│   ├── plugin.json         # Copilot CLI plugin manifest
│   ├── hooks.json           # GitHub Copilot CLI hooks → calls binary with --adapter copilot
│   ├── scripts/
│   │   ├── hook.sh          # Bash hook handler (legacy, kept for backwards compatibility)
│   │   └── hook.ps1         # PowerShell hook handler (legacy, kept for backwards compatibility)
│   ├── skills/pet/SKILL.md  # /pet skill for Copilot CLI
│   └── README.md
├── vscode/
│   ├── plugin.json          # VS Code Copilot plugin manifest (has "hooks" field — required by VS Code)
│   ├── hooks/
│   │   └── hooks.json       # VS Code hooks → calls binary with --adapter vscode
│   └── skills/pet/SKILL.md  # /pet skill for VS Code Copilot
├── dlc/                     # DLC character configs (packaged into pet-assets.zip)
│   ├── mona.json            # Mona download URLs + state mapping
│   ├── kuromi.json          # Kuromi download URLs + state mapping
│   ├── gopher.json          # Go Gopher (CC0 SVGs)
│   ├── fluent-emoji.json    # Fluent Emoji faces (MIT PNGs)
│   └── fluent-cat.json      # Fluent Cat emoji (MIT PNGs)
├── docs/
│   ├── INSTALL.md           # Agent-readable install instructions
│   ├── CUSTOM-CHARACTERS.md
│   ├── HOOKS.md             # Hook event → status mapping reference
│   ├── FEATURE-PLAN.md      # Evaluated extensions and their status (Chinese)
│   └── images/              # Compressed showcase GIFs
├── pet-app/                 # Tauri desktop app
│   ├── src/                 # Frontend (HTML/CSS/JS — plain files, no framework)
│   │   ├── index.html
│   │   ├── style.css
│   │   ├── app.js           # Character rendering, status updates, 2-level right-click menu
│   │   ├── scene.js         # Pack desk scene: desk layer slides in, sit-down frames play forwards or backwards
│   │   ├── avatar-layer.js  # Packs with an "avatar" block: swaps the sprite for a live-drawn figure and back
│   │   ├── avatar/          # The figure itself (ES modules, WebGL2): AvatarStage is the entry, PoseFigure one pose
│   ├── debug/               # Debug page: the frontend in a plain browser with a status and emote panel
│   └── src-tauri/           # Rust backend
│       ├── src/
│       │   ├── lib.rs       # GUI mode + write-status CLI + DLC download + assets auto-download
│       │   ├── emote.rs     # Emote file format and the emotes hook events earn on their own
│       │   ├── adapter/     # Hook adapters (one per AI agent)
│       │   │   ├── mod.rs   # Adapter trait + registry + StdinInput struct
│       │   │   ├── claude.rs   # Claude Code adapter
│       │   │   └── copilot.rs  # GitHub Copilot CLI adapter
│       │   ├── status_map.rs   # Universal tool→state fuzzy matching
│       │   ├── session_meta.rs # Title, git branch and turn/state timing carried across events
│       │   ├── speech.rs    # Bubble texts: thought before a tool call (transcript tail), first sentence of the reply
│       │   └── tests.rs     # Unit tests
│       ├── Cargo.toml       # Dependencies: tauri, serde, notify, base64, ureq, zip
│       └── tauri.conf.json
├── .github/workflows/
│   ├── release.yml          # CI: builds binaries + asset zip on version tags
│   └── test.yml             # CI: runs cargo test on every push to main
├── CONTRIBUTING.md          # Adding characters + adapters
└── README.md                # User-facing (Chinese; this fork's install and usage)
```

## Binary Modes

```
claude-status-pet write-status --adapter claude         # CLI: parse stdin, write status, exit
claude-status-pet write-status --adapter copilot --copilot-event preToolUse  # CLI: Copilot with event arg
claude-status-pet write-status --adapter vscode          # CLI: VS Code Copilot (event from stdin)
claude-status-pet write-status --event tool --tool edit  # CLI: generic args, any agent
claude-status-pet run --status-file <path>                # GUI: launch Tauri window
claude-status-pet demo --assets-dir <path>               # GUI: cycle all states for recording
claude-status-pet emote <name> [--say <text>] [--ms <n>]  # CLI: ask the pet to play an emote
claude-status-pet emotes                                 # CLI: list the shown character's emotes
```

- `write-status` is the **hot path** — called on every hook event. Must complete in <100ms.
- `write-status` outputs `<status-file-path>\t<session-id>` to stdout (used by sessionStart hook to launch GUI).
- `write-status` ends with `process::exit(0)` to kill any lingering stdin reader thread.
- `write-status` does NOT spawn child processes (PowerShell `&` waits for all children).
- `run` is the long-lived GUI process that watches the status file.
- `emote` writes `emote-{session_id}.json` the same way (temp file + rename); the session comes from `--session-id`, else `CLAUDE_CODE_SESSION_ID`, else the calling Claude process. `write-status` writes one too when a hook event earns an emote (`emote.rs`).

## Adapter System

Three adapters in `src/adapter/`:

| Adapter | Event source | Tool names | Session ID | Quirks |
|---------|-------------|------------|------------|--------|
| `claude` | stdin `hook_event_name` (PascalCase) | `Edit`, `Read`, `Bash` | stdin `session_id` | None |
| `copilot` | `--copilot-event` CLI arg | stdin `toolName` (camelCase) | stdin `sessionId` | sessionStart=thinking, userPromptSubmitted=ignored, postToolUse=thinking |
| `vscode` | stdin `hookEventName` (PascalCase) | `replace_string_in_file`, `read_file` | stdin `sessionId` | PostToolUse=thinking, PreCompact=ignored |

### StdinInput parsing

`StdinInput` uses `serde(alias)` to handle both snake_case and camelCase:
- `tool_name` / `toolName` → same field
- `hook_event_name` / `hookEventName` → same field
- `session_id` / `sessionId` → same field
- `tool_args` / `toolArgs` → `Option<serde_json::Value>` (can be JSON string OR object)

**Critical**: `toolArgs` must be `Option<Value>` not `Option<String>`. Copilot CLI sends it as a JSON string for preToolUse, but as an object for postToolUse. If typed as `String`, serde silently fails on the object form, losing ALL fields including `sessionId`.

### Non-blocking stdin reader

`read_stdin()` reads byte-by-byte tracking `{}` depth. Returns immediately when outermost `}` closes — does NOT wait for EOF. 100ms timeout as safety net. Uses `Vec<u8>` + `from_utf8_lossy` (not `char` cast) for UTF-8 safety.

### Tool→State Mapping (`status_map.rs`)

Shared by all adapters. Uses fuzzy keyword matching:

- `edit`, `write`, `replace`, `create_file` → `editing`
- `read`, `view`, `fetch`, `list_dir` → `reading`
- `grep`, `search`, `find`, `glob` → `searching`
- `bash`, `terminal`, `run`, `shell` → `running`
- `agent`, `skill`, `delegate` → `delegating`
- anything else → `running` (fallback)

All `truncate()` functions use `is_char_boundary()` to avoid UTF-8 panics.

## Character System

Characters defined by `character.json` files:

- **Bundled**: no image character; the default and fallback is the ASCII buddy `chonk` (`DEFAULT_MODE` in app.js)
- **DLC**: `~/.claude/pet-data/assets/{mona,kuromi,gopher,fluent-emoji,...}/character.json` (downloaded by `download_dlc` Rust command using `ureq` HTTP client)
- **Custom**: `~/.claude/pet-data/characters/*/character.json` (user-installed packs)
- A pack may carry an `emotes` block (docs/CUSTOM-CHARACTERS.md). The GUI records the shown character in `~/.claude/pet-data/config.json` (`set_character`) so the `emotes` CLI can read that pack.
- A pack may carry an `avatar` block (docs/CUSTOM-CHARACTERS.md). `avatar-layer.js` then draws resting states and emotes on a canvas over the sprite; the desk transition in `scene.js` still plays pictures, and every handover between the two is a 110ms fade. The pet runs all day, so `FrameClock` draws 60 frames a second only while something moves on purpose, 30 at rest and 15 asleep; check processor use after touching the drawing code.

DLC download is async (`spawn_blocking`) with 30s HTTP timeout per file. Auto-downloads missing DLC on startup if selected character requires it.

### Assets auto-download
On GUI startup, if the `assets/dlc/` directory is empty or missing, the binary automatically downloads `pet-assets.zip` from GitHub releases and extracts it. Users can also manually update assets via Settings → Update Assets in the right-click menu. Download failures are shown in the speech bubble and do not crash the app.

## States

| State | Animation | Label Color | Trigger |
|-------|-----------|-------------|---------|
| idle | gentle float | orange | done event |
| thinking | slow tilt | yellow | prompt event |
| reading | gentle float (fast) | blue | read/fetch tools |
| editing | wiggle | green | edit/write tools |
| searching | tilt (fast) | purple | grep/search tools |
| running | fast wiggle | orange | bash/terminal/other tools |
| delegating | bounce side-to-side | blue | agent/subagent |
| waiting | pulse | orange | permission prompt |
| error | shake 3x | red | error event |
| offline | slow breathing | grey | offline event |

Speech bubble: always visible for active states, 30s timeout for idle/offline.

## Key Design Decisions

### Single binary, zero runtime deps
All hook processing and DLC download in Rust (using `ureq` for HTTP). No Node.js, Python, or shell scripts at runtime. Build-time still needs Node.js (`npx tauri build`).

### Hooks must not block
- Claude Code hooks: `"async": true`, `"shell": "bash"`
- GitHub Copilot hooks: `"timeoutSec": 1`
- `write-status` reads stdin (100ms timeout), writes file, calls `process::exit(0)` — total <100ms
- GUI launch: handled by `sessionStart` hook via `Start-Process` (non-blocking), NOT inside the binary

**Critical**: write-status must NEVER spawn child processes. PowerShell `&` waits for all children to exit.

### Session ID tracking
- `write-status` outputs `<status-file-path>\t<session-id>` to stdout
- `sessionStart` hook captures this output and passes the exact file path to `run` via `Start-Process`
- No guessing, no `.last-session` files, no `ls -t`

### Copilot-specific quirks (in adapter/copilot.rs)
- `sessionStart`: writes `thinking` — GUI launch handled by hook script
- `userPromptSubmitted`: returns `None` (ignored) — avoids overwriting sessionStart's thinking
- `postToolUse`: mapped to `thinking` — avoids idle flash between tools
- `sessionEnd`: depends on `reason`: `complete`→idle, `error`→error, `abort`/`user_exit`→idle, `timeout`→offline
- `stop`: maps to `idle`
- Event name from `--copilot-event` CLI arg (stdin may not have `hookEventName`)

### Image licensing
- **Go Gopher SVGs** (CC0) from egonelbre/gophers — downloaded at runtime via `download_dlc`
- **Fluent Emoji PNGs** (MIT) from microsoft/fluentui-emoji — downloaded at runtime via `download_dlc`
- **Mona/Kuromi GIFs** (GIPHY) are NOT in the repo — downloaded at runtime via `download_dlc`

### Window transparency
`transparent: true`, `decorations: false`, `shadow: false`, `skipTaskbar: true` in tauri.conf.json.

### External assets via base64 data URLs
WebView2 blocks `file://` URLs. Assets loaded via `load_asset` Tauri command → base64 data URLs, cached in frontend memory.

## Common Pitfalls

- **`.claude-plugin/plugin.json`**: Do NOT add `"hooks"` field — `hooks/hooks.json` is auto-discovered by Claude Code. Plugin manifest is at `claude/.claude-plugin/plugin.json`. (`vscode/plugin.json` DOES need `"hooks"` — VS Code requires explicit declaration.)
- **Building**: Use `npx tauri build` from `pet-app/`, NOT `cargo build` from `src-tauri/`
- **Hook blocking**: write-status must never block. No network calls, no spawning children. Write file → `process::exit(0)`
- **Status file writes**: Always go through `write_status_file` (temp file + rename). Parallel tool calls fire concurrent hooks, and a plain `fs::write` lets readers see a half-written file. On Windows the rename reports `Remove` before `Modify(Name(To))`, so the watcher only treats a status file as closed if it is still missing after 300ms
- **PowerShell `&`**: Waits for ALL child processes. NEVER spawn GUI from inside `& binary.exe`
- **Claude Code hooks pin `"shell": "bash"`**: they call the extension-less `~/.claude/pet-data/bin/claude-status-pet`, which only Git Bash can run. When Claude Code cannot find Git Bash (seen in a `claude -p` started from another session's Bash tool) it falls back to PowerShell, which hands the file to Windows and pops an "open with" dialog on every hook event; with the pin those hooks fail quietly instead. Claude Code hooks have no per-OS command, unlike the Copilot and VS Code hooks that call the `.exe` from PowerShell
- **toolArgs type**: Must be `Option<Value>` not `Option<String>` (Copilot sends both formats)
- **UTF-8 safety**: All `truncate()` must use `is_char_boundary()`. stdin reader uses `Vec<u8>` not `char` cast
- **Debug logging**: Disabled by default. Set env var `PET_DEBUG=1` to enable. Logs to `pet-debug.log`
- **SKILL uses native commands**: PowerShell on Windows, bash on Unix. No Node.js in SKILL
- **Stale status files**: Cleaned up on GUI startup (>24h old). Each session writes its own file

## Building

```bash
cd pet-app
npm install
npx tauri build  # requires Rust toolchain + MSVC on Windows
```

## Testing

```bash
cd pet-app/src-tauri
cargo fmt --check
cargo test
cargo clippy --all-targets -- -D warnings
```

CI runs all three on Ubuntu, Windows and macOS; any rustfmt diff or clippy warning fails the build.

Frontend, without rebuilding the app: `node pet-app/debug/serve.mjs` serves http://localhost:1421/ with the real `app.js`, `scene.js` and `avatar-layer.js`, a stand-in for the Tauri API (`debug/shim.js`) and a panel that sends the same status and emote events the backend does. Packs come from `~/.claude/pet-data`; the page has its own localStorage.

## Releasing

Use the `/release` skill or manually:

1. Update version in: `claude/.claude-plugin/plugin.json`, `copilot/plugin.json`, `vscode/plugin.json`, `tauri.conf.json`, `Cargo.toml`, `package.json`
2. Commit, tag: `git tag v0.X.0 && git push origin --tags`
3. CI builds binaries + asset zip. Pre-release tags (`-rc`, `-beta`) marked as pre-release.

## Status File Format

`~/.claude/pet-data/status-{session_id}.json`:

```json
{
  "state": "editing",
  "detail": "Editing app.js",
  "tool": "Edit",
  "event": "tool",
  "session_id": "abc123",
  "session_name": "my-project",
  "timestamp": "2026-04-02T10:30:00Z",
  "claude_pid": 34732,
  "claude_started": 134363328502453608,
  "title": "fix the login bug",
  "branch": "main",
  "turn_started": 1791863087864,
  "state_since": 1791863090101,
  "thought": "Let me check the config first.",
  "reply": null
}
```

- `claude_pid` / `claude_started`: the `claude.exe` ancestor (Windows only), reused from the previous status while that process still runs.
- `title`, `branch`, `turn_started`, `state_since`: carried across events by `session_meta.rs`. `title` is the `/rename` name or else the first prompt; `turn_started` resets on each prompt; `state_since` resets only when the state group changes (all busy states form one "working" group). Times are Unix ms.
- `thought` / `reply` (Claude Code only, never carried over): `thought` is the text Claude wrote before this tool call, found by `tool_use_id` within the last 256KB of `transcript_path`; null when it wrote nothing or the transcript has not caught up (it is written asynchronously, never wait for it). `reply` is the first sentence of `last_assistant_message` on Stop, markdown stripped, at most 120 chars.

## Emote File Format

`~/.claude/pet-data/emote-{session_id}.json`, written by `emote` and by `write-status` for the automatic emotes (session start → wave, failed turn → sorry, a turn of five minutes or more → cheer, thanks or praise in a short prompt → thanks or blush):

```json
{"emote": "cheer", "say": "搞定了", "ms": null, "at": 1791863090101, "session_id": "abc123"}
```

- `ms` null lets the character pack's `emotes.<name>.ms` decide the play time; `at` is Unix ms, and the GUI ignores files older than 10 s so a pet started later does not replay them.
- The watcher emits an `emote` event in both the per-session and the aggregate pet; the aggregate pet shows the emote's session while it plays. The frontend keeps the emote picture through status updates and redraws the current state when it ends; a desk transition cancels it.
- Stale emote files are cleaned up with the status files (>24h).
