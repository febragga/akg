import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../out", import.meta.url));
const type = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
  ".glb": "model/gltf-binary", ".webp": "image/webp", ".avif": "image/avif",
};
// The glTF loader fetches embedded buffers from local data URLs.
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; "
  + "connect-src 'self' data:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; object-src 'none'";
const port = Number(process.env.GEOGEN_V012_STATIC_PORT ?? "3421");
createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://127.0.0.1").pathname;
    let file = resolve(root, "." + decodeURIComponent(path));
    if (file !== root && !file.startsWith(root + sep)) throw new Error("Invalid path");
    if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
    const fileStat = await stat(file);
    if (!fileStat.isFile()) throw new Error("Missing file");
    // The upstream Rhino binding generates Embind wrappers with Function().
    // The document and IFC Worker keep the policy without JavaScript eval.
    const rhinoWorker = /^\/_akg\/rhino-[\d.]+\/geogen\/importers\/rhino\/worker\.js$/.test(path);
    const contentPolicy = rhinoWorker ? policy.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'") : policy;
    response.writeHead(200, { "Content-Security-Policy": contentPolicy,
      "Content-Type": type[extname(file)] ?? "application/octet-stream", "Content-Length": fileStat.size });
    if (request.method === "HEAD") response.end();
    else createReadStream(file).on("error", () => response.destroy()).pipe(response);
  } catch { response.writeHead(404).end(); }
}).listen(port, "127.0.0.1", () => console.log("Exportação estática em http://127.0.0.1:" + port));
