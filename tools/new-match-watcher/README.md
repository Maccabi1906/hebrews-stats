# New-match watcher

EA has no webhook. This Cloudflare Worker checks our newest match id every 5 minutes and, only when it is new,
sends `repository_dispatch` (`new-match`) to GitHub, which runs `update.yml` (data, then the coach summary).

One-time setup (owner only; Claude never handles the token):
1. GitHub > Settings > Developer settings > Fine-grained tokens > Generate: repository `Maccabi1906/hebrews-stats` only,
   permission **Contents: Read and write**. Copy the token.
2. Cloudflare (free) > Workers & Pages > Create > Worker. Paste `worker.js`, Deploy.
3. Storage > KV > create a namespace; in the worker: Settings > Bindings > KV namespace, name it `SEEN`.
4. Worker > Settings > Variables and secrets > add a **Secret** `GITHUB_TOKEN` with the token.
5. Worker > Settings > Triggers > Cron Triggers > `*/5 * * * *`.
6. Open the worker's address once: it should answer "new match ..." (first time) and then "no new match ...".
   An answer like `EA ...: HTTP 403` means EA blocks Cloudflare; then tell Claude.
