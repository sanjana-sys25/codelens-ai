# CodeLens AI

A streaming code explanation tool for developers. Paste a snippet, choose a language and explanation depth, then get a Markdown explanation with summary, walkthrough, complexity, and edge cases.

## Features

- Split-screen editor and explanation workspace
- Streaming `/api/explain` backend route
- Server-side OpenAI integration with `OPENAI_API_KEY`
- Dependency-free local fallback for demos
- Beginner and senior explanation modes
- Responsive layout for desktop and mobile

## Run Locally

```bash
npm start
```

Open `http://localhost:4173`.

To enable AI explanations, set an API key before starting the server:

```bash
OPENAI_API_KEY=your_key_here npm start
```

On Windows PowerShell:

```powershell
$env:OPENAI_API_KEY="your_key_here"; npm start
```

You can also set `OPENAI_MODEL`; otherwise the server uses `gpt-4o-mini`.

## Verify

Start the server, then run:

```bash
npm run verify
```

The verification script opens the app, loads the sample code, requests an explanation, and checks desktop/mobile rendering.
