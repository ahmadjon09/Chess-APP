import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

let bundle;
async function loadPage(mode) {
  bundle ||= build({
    entryPoints: ["src/checkers/main.tsx"],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    loader: { ".css": "empty" },
    define: {
      "import.meta.glob": "window.__glob",
      "import.meta.env": JSON.stringify({
        DEV: true,
        PROD: false,
        VITE_GAME: "checkers",
        VITE_API_BASE: "",
      }),
    },
    logLevel: "silent",
  }).then((result) => result.outputFiles[0].text);
  const dom = new JSDOM('<div id="root"></div>', {
    url: `http://checkers.test/play/${mode}`,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  for (const key of [
    "Request",
    "Response",
    "Headers",
    "TextEncoder",
    "TextDecoder",
  ])
    w[key] = globalThis[key];
  w.fetch = async () =>
    new Response(JSON.stringify({ error: "LOGIN_REQUIRED" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  Object.defineProperty(w.navigator, "onLine", { value: false });
  w.__glob = () => ({});
  w.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  w.scrollTo = () => {};
  const errors = [];
  w.addEventListener("error", (event) => errors.push(event.message));
  w.eval(await bundle);
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { dom, w, errors };
}
for (const mode of ["local", "bot"])
  test(`independent ${mode} draughts client mounts shared shell and plays legal moves offline`, async () => {
    const { dom, w, errors } = await loadPage(mode);
    try {
      const board = w.document.querySelector(
        '[aria-label="Russian draughts board"]',
      );
      assert.equal(board?.querySelectorAll("button").length, 64);
      assert.match(w.document.body.textContent, /FARZIN · Shashka/);
      board.querySelector('[aria-label="a3 white man"]').click();
      await new Promise((resolve) => setTimeout(resolve, 30));
      board.querySelector('[aria-label="b4"]').click();
      await new Promise((resolve) =>
        setTimeout(resolve, mode === "bot" ? 900 : 50),
      );
      assert.match(w.document.body.textContent, /a3-b4/);
      if (mode === "bot")
        assert.ok(
          [...w.document.querySelectorAll("button")].some((button) =>
            /^2\. /.test(button.textContent),
          ),
          "Bot answers White with a legal move",
        );
      assert.deepEqual(errors, []);
    } finally {
      dom.window.close();
    }
  });
