// `npm run visualcmp [-- opcoes]` (em game/): roda tools/refcap/visualcmp.py com o Python do projeto (.venv na raiz do repositório,
// ou o da variável PYTHON, ou "python" do PATH). Opções: as do visualcmp.py (--capture, --url, --only, --no-compare, --notes ...).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cands = [process.env.PYTHON, path.join(root, ".venv/Scripts/python.exe"), path.join(root, ".venv/bin/python"), "python"].filter(Boolean);
const py = cands.find(p => p === "python" || existsSync(p));
const r = spawnSync(py, ["-X", "utf8", path.join(root, "tools/refcap/visualcmp.py"), ...process.argv.slice(2)], {
  cwd: root, stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" },
});
process.exit(r.status ?? 1);
