# PRD – <Product name>  (v1)

> Product Requirements Document written for **humans and coding agents**. Keep it short, specific and testable.
> Commit it as `docs/PRD.md` and update it whenever scope changes.

## 1. Goal
One or two sentences: what problem this product solves and for whom.

## 2. Users & roles
| Role | Description | What they can do |
|------|-------------|------------------|
| Guest | not signed in | view public pages |
| Member | signed in | … |
| Admin (optional) | … | … |

## 3. User stories & acceptance criteria
Use MoSCoW priority: **M**ust / **S**hould / **C**ould / **W**on't (this course).

### US-01 (Must) – <short title>
**As a** <role>, **I want** <action>, **so that** <benefit>.

Acceptance criteria (Given / When / Then):
- **Given** I am signed in, **when** I submit the form with an empty title, **then** I see "Title is required" and nothing is saved.
- **Given** …, **when** …, **then** …

### US-02 (Must) – …

## 4. Data model (first version)
| Entity | Key fields | Relations |
|--------|-----------|-----------|
| User | id, email, passwordHash, name, createdAt | 1–n Item |
| <Main entity> | id, title, status, ownerId, createdAt | n–1 User |

## 5. Main screens / flow
List the screens in the order a user sees them. A photo of a paper sketch is fine.

## 6. Non-functional requirements (keep them measurable)
- Main pages load in < 2 s on a normal connection.
- Passwords are hashed; users can only edit their own data (checked on the server).
- Works on a 375 px wide phone screen.

## 7. Out of scope
Things you will **not** build in this course (tell the agent this explicitly).

## 8. Constraints
Tech stack, deadlines, free-tier limits, no paid APIs, etc.

## 9. Open questions
