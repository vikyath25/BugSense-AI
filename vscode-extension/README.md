# BugSense AI — VS Code Extension

Captures real JavaScript runtime errors directly while running code inside VS Code using the embedded BugSense SDK (`sdk/bugsense-sdk.js` + `sdk/preload-hook.js`), pushes them to BugSense AI for local Ollama triage, semantic duplicate checking, and automatic developer assignment (`Vinay`, `Shreesha`, `Vikki`, `Shivu`, `Ashish`, `Kushith`).

## Setup & Demo Steps
1. Sign in as an **Admin** on the BugSense AI dashboard (`http://127.0.0.1:5173/`).
2. Open your **Profile Dashboard** (click your name/role pill in the top-right header) and reveal/copy your Project SDK Key.
3. In VS Code, click **BugSense AI** in the bottom-right status bar (or run `BugSense AI: Set SDK API Key` from the Command Palette) and paste your SDK Key when prompted.
4. Open any `.js` file (or run `BugSense AI: Create Sample Buggy File for Demo`) and click the **Play** button in the top-right editor title bar (`BugSense AI: Run Active JS File (Live Bug Capture)`).
5. Watch the runtime crash get captured in the `"BugSense AI"` output panel and appear live on the Kanban board auto-assigned to the matching developer!
