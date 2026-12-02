# Security

Report vulnerabilities privately. Do not open public issues for security problems.

## Notes
- This package renders untrusted dataset content. Cell values are rendered as text; nested JSON is stringified; images/audio `src` are passed through (use a trusted backend + `Content-Security-Policy`).
- **Never ship your HF `token` to untrusted clients.** Prefer a **same-origin server proxy** that injects `Authorization` server-side.
- SQL runs **read-only in your browser** via DuckDB-WASM; it cannot write to the dataset. SQL injection does not affect the dataset, only your own local in-memory copy. The `where` clause sent to `/filter` is your input forwarded to your backend — proxy/validate as needed.
- **DuckDB-WASM / squirreling** load WASM/JS from your bundle or a CDN (`jsDelivr` by default). Self-host bundles and lock `Content-Security-Policy` for production. Parquet URLs are fetched client-side and require CORS + HTTP Range.
- Backend security (auth, rate limits, blocked datasets) is the responsibility of your `huggingface/dataset-viewer` deployment.

## XSS safety

`{@html}` is used only for search-result highlighting in string cells. All content passed through it is fully HTML-escaped via the internal `escHtml()` helper before highlighting markup is inserted — raw dataset values are never rendered as HTML.

## Token safety

`Authorization: Bearer` tokens passed via the `token` prop are used only for outbound API requests. They are never logged, included in error messages, or exposed in stack traces. The `ViewerClient` redacts tokens from all error surfaces.

## Content Security Policy

DuckDB-WASM requires WebAssembly compilation. Add the following to your CSP:

```
script-src 'wasm-unsafe-eval'
```

For stricter setups, self-host the DuckDB-WASM bundle and pass it via the `sqlEngine` factory prop so you control the bundle URL.

## CORS

The component is backend-agnostic and makes all requests client-side. The official `https://datasets-server.huggingface.co` sends permissive CORS headers, but for production use a **same-origin proxy** (see the README) to avoid CORS entirely and to keep your HF token server-side.

## Gated and private datasets

Pass your HF token via the `token` prop. It is stored in component memory only and is not persisted to `localStorage`, `sessionStorage`, or any other browser storage. Never pass a token in a URL parameter — use the prop.

