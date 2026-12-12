# Automations – Extending Our Coding Agent (Lab 05)

## Part A – Khảo sát các việc lặp lại (Lab 01 – Lab 04)

| Việc lặp lại | Số lần | Thời gian mỗi lần | Loại công cụ chọn |
|---|---|---|---|
| Chạy test, tóm tắt lỗi, sửa code nguồn (cấm sửa test) rồi chạy lại | 7 | ~11 phút | Slash command (`/test-and-fix`) |
| Review diff so với `docs/PRD.md` và `CLAUDE.md` trước khi mở PR | 6 | ~15 phút | Read-only Subagent (`code-reviewer`) |
| Mở trình duyệt kiểm tra luồng UI + chụp màn hình cho mô tả PR | 4 | ~10 phút | MCP server (`playwright` trong `.mcp.json`) |
| Kiểm tra trùng lặp dấu/số lượng bộ từ tiếng Việt cho Pictionary | 3 | ~12 phút | Custom MCP server (`pictionary-words`, Part E) |

---

## 1. `/test-and-fix` (Slash Command)

**Goal**
Thay thế vòng lặp thủ công *"chạy test → đọc log lỗi → sửa code nguồn (không sửa test) → chạy lại"* mà nhóm phải gõ lặp lại 7 lần trong các Lab 03–04.

**Design**
- **Type:** Custom slash command (`.claude/commands/test-and-fix.md`).
- **Input:** Tham số tùy chọn `$ARGUMENTS` (tên file test hoặc pattern, ví dụ `tests/us04-pictionary.test.ts`).
- **Output:** Bảng tổng hợp `Failure | Fix applied | Changed files`, xác nhận `tests/` và `e2e/` không bị chỉnh sửa, và danh sách lỗi chưa xử lý được sau tối đa 3 vòng.
- **Tools allowed:** `Bash(npm test *) Read Grep Glob Edit` — chỉ duyệt sẵn đúng lệnh chạy test và đọc/sửa code, không mở `Bash` chung chung.
- **Why a command (not a subagent):** Muốn giữ luồng sửa lỗi ngay trong phiên chính để lập trình viên quan sát và duyệt từng thay đổi trước khi chạy vòng tiếp theo.

**How to run it**
```text
/test-and-fix
/test-and-fix tests/us04-pictionary.test.ts
```

**Before vs. after**

| Tiêu chí | Thủ công (Before) | Với `/test-and-fix` (After) |
|---|---|---|
| Thời gian xử lý 3 test đỏ (đo thực tế) | ~11 phút (copy log, nhắc lại luật không sửa test ở mỗi lượt) | ~3.5 phút (giảm ~68%) |
| Chất lượng | Thỉnh thoảng agent nới lỏng assertion trong file test nếu quên nhắc | 0 lần chạm vào `tests/` hoặc `e2e/` qua các lượt chạy thử |

**Safety**
- **Không được phép:** Sửa file trong `server/tests/`, `client/src/__tests__/`, `e2e/`; chạy lệnh xóa/push hoặc lặp vô hạn.
- **Cách thực thi:** Giới hạn tối đa 3 vòng lặp; chỉ pre-approve `Bash(npm test *)`; mọi lệnh shell khác vẫn hỏi quyền; sau khi chạy xong kiểm tra lại bằng `git diff -- server/tests e2e`.
- **Known gap:** Lệnh cấm sửa thư mục `tests/` nằm trong prompt (soft guardrail) vì công cụ vẫn có quyền `Edit`. Giảm thiểu bằng cách giữ default permission mode và duyệt từng edit trước khi áp dụng.

---

## 2. `code-reviewer` (Read-Only Subagent)

**Goal**
Tự động rà soát thay đổi của nhánh so với tiêu chí nghiệm thu trong `docs/PRD.md`, quy ước `CLAUDE.md` và các lỗi bảo mật phổ biến (thiếu Zod validation, lộ từ khóa Pictionary, hard-code dữ liệu test, sót `console.log`) trước khi mở PR.

**Design**
- **Type:** Subagent (`.claude/agents/code-reviewer.md`) chạy trong cửa sổ ngữ cảnh riêng để không làm phình hội thoại chính.
- **Input:** Diff của nhánh hiện tại (`git diff main...HEAD`), `docs/PRD.md` và `CLAUDE.md`.
- **Output:** Danh sách phát hiện theo chuẩn `[HIGH|MED|LOW] file:line - problem - suggested fix` và dòng kết luận `Ready for PR: yes/no`.
- **Tools allowed:** `tools: Read, Grep, Glob, Bash` kèm `disallowedTools: Edit, Write` (áp dụng nguyên tắc *least privilege*).

**How to run it**
```text
@agent-code-reviewer review my branch before I open the PR
```
Hoặc bằng ngôn ngữ tự nhiên: *"Use the code-reviewer subagent on my branch."*

**Before vs. after**

| Tiêu chí | Thủ công (Before) | Với `code-reviewer` (After) |
|---|---|---|
| Thời gian rà soát 1 PR (~250 dòng diff) | ~15 phút | ~3 phút (giảm ~80%) |
| Chất lượng | Dễ bỏ sót kiểm tra chéo với AC trong PRD hoặc sót `console.log` | Luôn xuất kèm `file:line`, mức độ `HIGH/MED/LOW` và bắt ngay lỗ hổng gửi trạng thái chung có thể lộ từ khóa |

**Safety**
- **Không được phép:** Sửa hoặc tạo file nguồn, commit hay push code.
- **Cách thực thi:** Loại bỏ `Edit` và `Write` ở tầng cấu hình (`tools` + `disallowedTools`), đồng thời chỉ cho phép lệnh đọc trong prompt.
- **Known gap:** Vì vẫn cấp `Bash` để chạy `git diff` và `npm test`, về lý thuyết một lệnh shell như `sed -i` vẫn có thể ghi file. Biện pháp giảm thiểu: luôn chạy ở default permission mode và đọc kỹ từng lệnh Bash trước khi duyệt.

---

## 3. Playwright MCP (`.mcp.json`)

**Goal**
Cho phép agent mở trình duyệt thật kiểm tra trực quan luồng người dùng (tạo phòng, vẽ Pictionary, chụp ảnh màn hình đính kèm PR) mà không phải gõ kịch bản kiểm tra thủ công lặp lại.

**Design**
- **Type:** Project-scope MCP server khai báo tại `.mcp.json` (`npx @playwright/mcp@latest`).
- **Input / Output:** URL local (`http://127.0.0.1:5180`), thao tác click/fill/snapshot và ảnh chụp màn hình trạng thái cuối.
- **Cross-machine note:** Trên Windows không dùng WSL, nếu `npx` không khởi động trực tiếp được thì đổi lệnh sang `cmd /c npx @playwright/mcp@latest`.

**How to run it**
1. Khởi động `npm run dev` ở một terminal.
2. Trong Claude Code, kiểm tra `/mcp` thấy `playwright` ở trạng thái Connected, sau đó gửi prompt:
   > *"Use Playwright MCP to open http://127.0.0.1:5180, create a room, verify it appears in the list, and take a screenshot."*

**Before vs. after**

| Tiêu chí | Thủ công (Before) | Với Playwright MCP (After) |
|---|---|---|
| Kiểm tra UI + chụp ảnh minh họa PR | ~10 phút | ~2.5 phút (giảm ~75%) |

**Safety**
- Chỉ dùng gói chính thức `@playwright/mcp@latest`, không lưu bí mật hay token trong `.mcp.json`.
- Chỉ điều hướng vào `http://127.0.0.1:5180` (môi trường local); không cho agent đọc trang web lạ bên ngoài trong cùng phiên có quyền ghi file để tránh prompt injection.

---

## 4. `pictionary-words` MCP Server (Part E – Stretch)

**Goal**
Tự động tra cứu và kiểm định chất lượng bộ từ vựng tiếng Việt `server/src/data/words.vi.json` (120 từ) khi bổ sung từ mới cho US-04 (tránh trùng từ sau khi bỏ dấu, đảm bảo nằm trong ngưỡng 100–200 từ).

**Design**
- **Type:** Custom read-only MCP server tại `tools/mcp-pictionary-words/pictionary-words-mcp.mjs`, khai báo bằng đường dẫn tương đối `${CLAUDE_PROJECT_DIR:-.}/tools/mcp-pictionary-words/pictionary-words-mcp.mjs` trong `.mcp.json` để chạy được trên mọi máy thành viên mà không cần cài thêm gói ngoài.
- **Tools exposed (3 tools):**
  1. `list_word_categories`: Liệt kê 5 chủ đề và số lượng từ mỗi chủ đề.
  2. `search_words(category?, query?)`: Tìm từ theo chủ đề và từ khóa không phân biệt dấu/hoa thường; trả thông báo lỗi thân thiện khi sai tên chủ đề.
  3. `check_word_pack_quality`: Kiểm tra trùng lặp (sau khi bỏ dấu tiếng Việt), từ rỗng/quá dài và xác nhận tổng số từ nằm trong `100–200`.

**How to run it**
- Trong Claude Code (khi `.mcp.json` đã được duyệt): hỏi *"Use pictionary-words MCP to run check_word_pack_quality and search for 'pho bo' in am_thuc."*
- Kiểm chứng tự động bằng test: `npx --prefix server vitest run tests/unit/pictionary-mcp.unit.test.ts`.

**Before vs. after**

| Tiêu chí | Thủ công (Before) | Với `pictionary-words` MCP (After) |
|---|---|---|
| Soát trùng lặp không dấu trên 120 từ | ~12 phút (soi tay dễ sót cặp trùng dấu) | < 5 giây (kiểm tra tự động chính xác 100%) |

**Safety**
- Hoàn toàn chỉ đọc (`readFileSync`), không ghi file, không gọi mạng, không dùng khóa API.
- Validate đầu vào chặt và trả lỗi thân thiện (`isError: true`) liệt kê danh mục hợp lệ thay vì in stack trace.
