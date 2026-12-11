# PR #7 – Thiết lập Automations & MCP Servers (`chore/automations` → `main`)

## What
Thêm 2 công cụ tự động hóa chính (`.claude/commands/test-and-fix.md`, `.claude/agents/code-reviewer.md`), kết nối Playwright MCP (`.mcp.json`), MCP server tự viết cho bộ từ Pictionary (`tools/mcp-pictionary-words/`) và tài liệu `docs/automations.md`.

## How
- `.claude/commands/test-and-fix.md`: Tự động vòng chạy test → sửa code nguồn (cấm sửa `tests/`/`e2e/`) tối đa 3 vòng, `allowed-tools` thu gọn.
- `.claude/agents/code-reviewer.md`: Subagent chỉ đọc (`disallowedTools: Edit, Write`) rà soát diff theo `docs/PRD.md` và `CLAUDE.md`.
- `.mcp.json`: Cấu hình project-scope cho `@playwright/mcp@latest` và `pictionary-words` (đường dẫn tương đối `${CLAUDE_PROJECT_DIR:-.}`, không có API key).
- `server/tests/unit/pictionary-mcp.unit.test.ts`: Kiểm chứng tự động 3 tool của `pictionary-words` MCP server.

## Verification Checklist
- [x] Frontmatter đặt ngay dòng 1, đúng tên trường (`allowed-tools` cho command, `disallowedTools` cho subagent).
- [x] Không có khóa API hay đường dẫn tuyệt đối trong `.claude/` và `.mcp.json`.
- [x] `docs/automations.md` có đủ 5 mục (*Goal, Design, How to run it, Before vs. after, Safety*) cho từng công cụ.
