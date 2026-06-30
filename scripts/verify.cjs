const { chromium } = require("playwright");

const url = process.env.URL || "http://localhost:4173";

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROMIUM_PATH ||
      "C:\\Users\\sanjana\\AppData\\Local\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe",
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const consoleErrors = [];
  const pageErrors = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(url, { waitUntil: "networkidle" });
  await page.locator("#sample-button").click();
  await page.locator(".primary-button").click();
  await page.waitForFunction(() => document.querySelector("#output")?.textContent.includes("High-Level Summary"));

  const title = await page.locator("h1").innerText();
  const status = await page.locator("#api-status").innerText();
  const output = await page.locator("#output").innerText();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

  await browser.close();

  console.log(
    JSON.stringify(
      {
        title,
        status,
        hasComplexity: output.includes("Time & Space Complexity"),
        hasEdgeCases: output.includes("Potential Edge Cases"),
        mobileOverflow,
        consoleErrors,
        pageErrors,
      },
      null,
      2,
    ),
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
