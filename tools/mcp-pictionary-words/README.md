# Pictionary Words MCP Server (Part E)

MCP server cục bộ đọc-chỉ (`read-only`) hỗ trợ quản lý và kiểm tra bộ từ tiếng Việt cho **US-04 (Vẽ đoán chữ / Pictionary)** tại `server/src/data/words.vi.json`.

## Các tool được cung cấp
1. `list_word_categories`: Liệt kê danh mục và số lượng từ của từng nhóm.
2. `search_words(category?, query?)`: Tìm từ theo danh mục hoặc từ khóa không phân biệt dấu/hoa thường; trả thông báo lỗi thân thiện khi nhập sai danh mục.
3. `check_word_pack_quality`: Kiểm tra trùng lặp từ (sau khi bỏ dấu), từ rỗng và xác nhận tổng số từ nằm trong chuẩn 100–200 từ.

## Cấu hình
Đã khai báo sẵn theo đường dẫn tương đối trong `.mcp.json` ở thư mục gốc repo (không cần khóa API, không cần cài thêm gói ngoài).
