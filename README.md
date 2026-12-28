# BugSense AI

**Real-Time Semantic Error Deduplication, Local LLM Triage, and Role-Based Bug Tracking Platform**

BugSense AI is a full-stack MERN error intelligence and issue-tracking system that captures live runtime crashes from Express applications and Visual Studio Code, eliminates duplicate active tickets using local 384-dimensional Transformer embeddings, triages novel defects offline with Ollama (`llama3.2:latest`), and enforces strict Admin / Developer / Tester visibility and QA resolution gates over real-time Socket.IO rooms.

---

## Key Features

- **Automated Crash Capture (`SDK` & `VS Code Extension`):**
  - Express error middleware & `uncaughtException` hook ([`sdk/bugsense-sdk.js`](sdk/bugsense-sdk.js)).
  - Installable VS Code extension ([`vscode-extension/bugsense-ai-1.0.0.vsix`](vscode-extension/bugsense-ai-1.0.0.vsix)) with encrypted `SecretStorage` API key prompt and one-click `node -r preload-hook.js` execution.
- **Boilerplate-Aware Semantic Deduplication:**
  - Local `Xenova/all-MiniLM-L6-v2` embeddings (`384-d` L2-normalized vectors via `@xenova/transformers`).
  - Strips `node_modules` and `node:internal` frames before embedding so distinct Express routes do not collide (`0.8410` -> `0.2859` cosine similarity), skipping active duplicates (`Open` / `In Progress`) above `0.80`.
- **Privacy-Preserving Local LLM Triage & QA Verify:**
  - Runs `llama3.2:latest` on local Ollama (`http://localhost:11434/api/generate`) with structured JSON output (`title`, `description`, `severity`, `possibleCause`, `debuggingSteps`, `tags`) and a deterministic `25s` timeout fallback.
  - Testing-phase `AI Verify` inspects optional test logs and forces unresolved bugs back to `In Progress`.
- **Strict Role-Based Workflow & Isolation:**
  - **Admin:** Full project visibility, manual assignee controls, `Resolved` deletion, and Admin-only SDK API key reveal inside the **Profile Dashboard**.
  - **Developer:** Sees only assigned tickets (`Open` / `In Progress`), pushes fixes to `Testing`.
  - **Tester (QA):** Auto-assigned `Testing` tickets; passes verified fixes to `Resolved` or rejects (`Not Solved -> Dev`) back to a Developer.
  - **Real-Time Scoped Sync:** Authenticated Socket.IO rooms (`project:<id>:admins` and `project:<id>:user:<userId>`) plus per-tab `sessionStorage` for side-by-side multi-role testing.

---

## Application Preview

| Admin Kanban & Live Auto-Assignment | QA Verification Bounce-Back Gate |
| :---: | :---: |
| ![Admin Kanban Dashboard](report/screenshot_kanban.png) | ![QA Verification Gate](report/screenshot_qa_gate.png) |

---

## Architecture & Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Axios, `lucide-react`, `socket.io-client` |
| **Backend** | Node.js, Express.js, Mongoose, Socket.IO, `bcryptjs`, `jsonwebtoken` |
| **Database** | MongoDB Atlas / Local MongoDB (`users`, `projects`, `issues` with 384-d `embedding`) |
| **Local AI** | `@xenova/transformers` (`Xenova/all-MiniLM-L6-v2`), Ollama (`llama3.2:latest`) |
| **IDE & Capture** | `bugsense-sdk.js`, VS Code Extension (`bugsense-ai-1.0.0.vsix`) |

---

## Project Structure

```text
BugSense/
├── backend/
│   ├── middleware/auth.js          # JWT protect & RBAC authorize(...roles)
│   ├── models/                     # User, Project, Issue Mongoose schemas
│   ├── routes/                     # auth.js, projects.js, issues.js, sdk.js
│   ├── services/                   # duplicateDetector.js, ollamaTriage.js,
│   │                               # autoAssigner.js, socketEmitter.js
│   ├── .env.example                # Environment template
│   └── server.js                   # Express, MongoDB, Socket.IO, warmup
├── frontend/
│   └── src/                        # React Vite console (AnalyticsBar, KanbanBoard,
│                                   # CreateBugModal, ProfileModal)
├── sdk/                            # Express errorHandler & crash capture SDK
├── vscode-extension/               # VS Code extension source & .vsix package
├── demo-target-app/                # Sample Express server with intentional bug routes
├── enterprise-demo.js              # 2,349-line Node.js demo with 3 bug scenarios
├── payment-gateway-demo.js         # FinPay demo service with 4 bug scenarios
└── report/                         # VTU/AJIET LaTeX project report & screenshots
```

---

## Quick Start

### 1. Prerequisites
- **Node.js** `v18+`
- **MongoDB** (MongoDB Atlas URI or local MongoDB on `mongodb://127.0.0.1:27017/bugsense`)
- **Ollama** running locally with `llama3.2:latest`:
  ```bash
  ollama pull llama3.2:latest
  ollama serve
  ```

### 2. Configure & Start Backend (`:5000`)
```bash
cd backend
cp .env.example .env
# Edit .env with your MONGO_URI and JWT_SECRET
npm install
node server.js
```

### 3. Start Frontend (`:5173`)
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser, register an **Admin** (plus **Developer** and **Tester** accounts in separate tabs), and create a project.

### 4. Run Live Bug Capture in VS Code
1. Install the extension:
   ```bash
   code --install-extension vscode-extension/bugsense-ai-1.0.0.vsix --force
   ```
2. Sign in as **Admin** at `http://localhost:5173`, open **Profile Dashboard**, and reveal/copy your project's `bs_...` SDK key.
3. In VS Code, press `Ctrl + Shift + P` -> **`BugSense AI: Set SDK API Key`** and paste your key.
4. Open [`enterprise-demo.js`](enterprise-demo.js) or [`payment-gateway-demo.js`](payment-gateway-demo.js) and click the **Play (`▶`)** button in the editor title bar to trigger and auto-triage a live runtime bug onto the Kanban board.

---

## Team & Academic Details

- **Institution:** A. J. Institute of Engineering & Technology (AJIET), Mangaluru — Dept. of CSE (Affiliated to VTU Belagavi)
- **Team Members:**
  - Vikyath Kumar (`4JK24CS143`)
  - Shreesha (`4JK24CS127`)
  - Vikki Chavan (`4JK24CS142`)
- **Guide & Coordinator:** Mr. VijayKumar Dhudnikar, Assistant Professor, Dept. of CSE
