# Security Report – <Product name>

> Combine findings from Semgrep (SAST), `npm audit`, AI security review, and the 5 manual self-checks into one triage table.

## 1. Scan sources
- **Semgrep (SAST):** `<command and date>`
- **npm audit:** `<command and summary>`
- **AI security review:** `docs/notes/ai-security-review.md`

## 2. Triage table
| Source | Finding | File:line | Real issue? | Severity | Decision |
|---|---|---|---|---|---|
| … | … | … | Yes / False positive | H / M / L / - | Fix now (F1) / Later / Ignore + reason |

## 3. Five manual self-checks
1. Broken access control (ownership check on update/delete)
2. Password hashing (`bcrypt`/`argon2`)
3. Secrets in code or Git history
4. `dangerouslySetInnerHTML` XSS check
5. Stack trace / internal error leakage on 500

## 4. Root-cause fixes (before → after)
### F1 – <Title> (<Severity>)
- **Risk:** …
- **Before → after:** …
- **Why the fix works:** …
- **Evidence:** …

## 5. Prompt injection reflection (Part D)
- Notes from demo + untrusted text sources in our project & mitigations.

## 6. Prevention (Part E)
- CI security job + `npm audit` + `CLAUDE.md` Security rules.
