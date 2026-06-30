const form = document.querySelector("#explain-form");
const codeInput = document.querySelector("#code");
const languageInput = document.querySelector("#language");
const output = document.querySelector("#output");
const outputTitle = document.querySelector("#output-title");
const loader = document.querySelector("#loader");
const statusPill = document.querySelector("#api-status");
const sampleButton = document.querySelector("#sample-button");
const clearButton = document.querySelector("#clear-button");

const sampleCode = `function twoSum(nums, target) {
  const seen = new Map();

  for (let i = 0; i < nums.length; i += 1) {
    const complement = target - nums[i];

    if (seen.has(complement)) {
      return [seen.get(complement), i];
    }

    seen.set(nums[i], i);
  }

  return [];
}`;

let activeController = null;

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderInline(value) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function renderMarkdown(markdown) {
  const blocks = markdown.trim().split(/\n{2,}/);
  let inCode = false;
  let html = "";

  markdown.split("\n").forEach((line) => {
    if (line.startsWith("```")) {
      html += inCode ? "</code></pre>" : "<pre><code>";
      inCode = !inCode;
      return;
    }

    if (inCode) {
      html += `${escapeHtml(line)}\n`;
      return;
    }

    if (/^#{1,3}\s/.test(line)) {
      const text = line.replace(/^#{1,3}\s/, "");
      html += `<h3>${renderInline(text)}</h3>`;
      return;
    }

    if (/^\d+\.\s/.test(line)) {
      html += `<p class="numbered">${renderInline(line)}</p>`;
      return;
    }

    if (/^[-*]\s/.test(line)) {
      html += `<p class="bullet">${renderInline(line.replace(/^[-*]\s/, ""))}</p>`;
      return;
    }

    if (line.trim()) {
      html += `<p>${renderInline(line)}</p>`;
    }
  });

  if (!html && blocks.length > 0) {
    return `<p>${renderInline(blocks[0])}</p>`;
  }

  return html;
}

function setLoading(isLoading) {
  loader.classList.toggle("is-visible", isLoading);
  form.querySelector(".primary-button").disabled = isLoading;
}

function setOutput(markdown, isEmpty = false) {
  output.classList.toggle("empty", isEmpty);
  output.innerHTML = renderMarkdown(markdown);
}

async function explainCode(event) {
  event.preventDefault();

  const code = codeInput.value.trim();
  if (!code) {
    codeInput.focus();
    setOutput("Paste a code snippet first, then I can explain it.", true);
    return;
  }

  activeController?.abort();
  activeController = new AbortController();

  const depth = new FormData(form).get("depth");
  let markdown = "";

  setLoading(true);
  outputTitle.textContent = "Reading the code...";
  setOutput("Starting explanation stream...", true);

  try {
    const response = await fetch("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code,
        language: languageInput.value,
        depth,
      }),
      signal: activeController.signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(await response.text());
    }

    statusPill.textContent = response.headers.get("x-explainer-mode") === "ai" ? "AI streaming" : "Local fallback";
    outputTitle.textContent = "Explanation";

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      markdown += decoder.decode(value, { stream: true });
      setOutput(markdown);
    }
  } catch (error) {
    if (error.name === "AbortError") return;
    outputTitle.textContent = "Could not explain this yet";
    setOutput(`**Error:** ${error.message || "The explanation request failed."}`, true);
  } finally {
    setLoading(false);
  }
}

sampleButton.addEventListener("click", () => {
  codeInput.value = sampleCode;
  languageInput.value = "JavaScript";
  codeInput.focus();
});

clearButton.addEventListener("click", () => {
  activeController?.abort();
  codeInput.value = "";
  outputTitle.textContent = "Ready when you are.";
  setOutput(
    "Your explanation will stream here with a high-level summary, sequential breakdown, complexity notes, and possible edge cases.",
    true,
  );
  setLoading(false);
});

form.addEventListener("submit", explainCode);
