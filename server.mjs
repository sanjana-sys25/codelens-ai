import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { createServer } from "node:http";

const root = resolve(".");
const port = Number.parseInt(process.env.PORT ?? "4173", 10);

const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const systemPrompt = `You are an expert software engineering instructor. Explain the provided code snippet clearly to a junior developer.

Provide your response in clean Markdown with this structure:
1. **High-Level Summary**: What does this code do in plain English? (1-2 sentences)
2. **Step-by-Step Breakdown**: Explain the logic sequentially or line-by-line.
3. **Time & Space Complexity**: Provide Big-O notation with a brief justification.
4. **Potential Edge Cases/Bugs**: Point out risks or areas of improvement.`;

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > 120_000) {
      throw new Error("Code snippet is too large. Keep it under 120 KB.");
    }
    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function buildUserPrompt({ code, language, depth }) {
  const audience =
    depth === "senior"
      ? "Assume the reader is an experienced engineer. Be concise and point out design tradeoffs."
      : "Assume the reader is a junior developer. Explain terminology briefly without being patronizing.";

  return `${audience}

Language: ${language}

Code:
\`\`\`${language}
${code}
\`\`\``;
}

function createLocalExplanation({ code, language, depth }) {
  const lines = code.split("\n").filter((line) => line.trim().length > 0);
  const hasLoop = /\b(for|while|forEach|map|reduce|filter)\b/.test(code);
  const hasMap = /\b(Map|Set|dict|hash|HashMap|unordered_map)\b/.test(code);
  const hasAsync = /\b(async|await|Promise|fetch)\b/.test(code);
  const hasReturn = /\breturn\b/.test(code);
  const hasFunction = /\b(function|def|class|=>|func|fn)\b/.test(code);
  const tone =
    depth === "senior"
      ? "The explanation is compact and focuses on flow, complexity, and review risks."
      : "The explanation walks through the code in beginner-friendly terms.";

  return `## 1. High-Level Summary
This ${language} snippet ${hasFunction ? "defines reusable logic" : "runs a sequence of statements"} across ${lines.length} meaningful line${lines.length === 1 ? "" : "s"}. ${tone}

## 2. Step-by-Step Breakdown
1. The code starts by setting up the main operation${hasFunction ? ", most likely through a function or class boundary" : ""}.
2. It processes the available values in order${hasLoop ? ", using an iteration construct to visit multiple items" : ""}.
3. ${hasMap ? "A lookup structure such as a map or set is used, which usually helps avoid repeated scanning." : "State is tracked through variables and expressions as execution moves forward."}
4. ${hasAsync ? "Some work is asynchronous, so callers need to account for waiting, rejection, or network failure." : "The snippet appears to run synchronously from top to bottom."}
5. ${hasReturn ? "The result is returned to the caller once a matching condition or final value is reached." : "There is no obvious explicit return, so the main effect may be mutation, output, or side effects."}

## 3. Time & Space Complexity
${hasLoop ? "**Time:** likely O(n), because the code iterates over input values. " : "**Time:** likely O(1) unless hidden helper calls scale with input size. "}${hasMap ? "**Space:** likely O(n), because a lookup collection can grow with the input." : "**Space:** likely O(1) unless arrays, objects, or recursion grow with input size."}

## 4. Potential Edge Cases/Bugs
- Validate empty, null, or malformed inputs before running the core logic.
- Check whether duplicate values, missing values, or unexpected types change the result.
- Add tests for the smallest input, a typical input, and a case where no match/result exists.

> Local fallback generated this explanation. Set \`OPENAI_API_KEY\` on the server for full AI-powered explanations.`;
}

async function streamOpenAiExplanation(response, payload) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: true,
      temperature: 0.25,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: buildUserPrompt(payload) },
      ],
    }),
  });

  if (!aiResponse.ok || !aiResponse.body) {
    throw new Error(`OpenAI request failed with status ${aiResponse.status}.`);
  }

  response.writeHead(200, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-explainer-mode": "ai",
  });

  const decoder = new TextDecoder();
  let buffer = "";

  for await (const chunk of aiResponse.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const event of events) {
      const line = event
        .split("\n")
        .find((item) => item.startsWith("data: "))
        ?.slice(6);

      if (!line || line === "[DONE]") continue;

      const parsed = JSON.parse(line);
      const token = parsed.choices?.[0]?.delta?.content;
      if (token) response.write(token);
    }
  }

  response.end();
}

async function handleExplain(request, response) {
  try {
    const payload = await readJson(request);
    const code = String(payload.code ?? "").trim();
    const language = String(payload.language ?? "Other").slice(0, 40);
    const depth = String(payload.depth ?? "beginner");

    if (!code) {
      sendJson(response, 400, { error: "Code is required." });
      return;
    }

    const safePayload = { code, language, depth };

    if (process.env.OPENAI_API_KEY) {
      await streamOpenAiExplanation(response, safePayload);
      return;
    }

    response.writeHead(200, {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-explainer-mode": "local",
    });

    const explanation = createLocalExplanation(safePayload);
    for (const token of explanation.match(/.{1,48}(\s|$)/gs) ?? [explanation]) {
      response.write(token);
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 18));
    }
    response.end();
  } catch (error) {
    sendJson(response, 500, { error: error.message || "Explanation failed." });
  }
}

function handleStatic(request, response) {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  const decoded = decodeURIComponent(url.pathname);
  const requested = decoded === "/" ? "/index.html" : decoded;
  const filePath = normalize(join(root, requested));
  const insideRoot = filePath === root || filePath.startsWith(`${root}${sep}`);

  if (!insideRoot || !existsSync(filePath) || !statSync(filePath).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "content-type": types[extname(filePath)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(filePath).pipe(response);
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);

  if (request.method === "POST" && url.pathname === "/api/explain") {
    handleExplain(request, response);
    return;
  }

  if (request.method === "GET" || request.method === "HEAD") {
    handleStatic(request, response);
    return;
  }

  response.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
  response.end("Method not allowed");
}).listen(port, () => {
  console.log(`CodeLens AI running at http://localhost:${port}`);
});
