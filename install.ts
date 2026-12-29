// Instala a skill /continuar em dois ou mais perfis do Claude.
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import * as modulo from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { arquivoConfig, carregar, executar, Falha, real, salvar } from "./skills/continuar/scripts/continuar.ts";

const USO = `Uso: node install.ts "Empresa=~/.claude" "Pessoal=~/.claude-profiles/Pessoal"
     node install.ts --app="~/ClaudePessoal"   (pasta usada em --user-data-dir)
     node install.ts --desinstalar`;
const ORIGEM = join(dirname(fileURLToPath(import.meta.url)), "skills/continuar");
const SCRIPT = "scripts/continuar.mjs";
const SCRIPT_ANTIGO = "scripts/continuar.py"; // Versões anteriores eram em Python.

function destino(perfil: string): string {
  const d = join(real(perfil), "skills/continuar");
  const link = lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  const nossa = [SCRIPT, SCRIPT_ANTIGO].some((s) => existsSync(join(d, s)));
  if (link || (existsSync(d) && !nossa)) {
    throw new Falha(`já existe outra skill em ${d}. Nada foi alterado.`);
  }
  return d;
}

function desinstalar(): void {
  for (const d of Object.values(carregar().perfis).map(destino)) {
    if (!existsSync(d)) continue;
    rmSync(d, { recursive: true });
    console.log(`Removida: ${d}`);
  }
  console.log(`A configuração ficou em ${arquivoConfig()}`);
}

function instalar(args: string[]): void {
  const cfg = carregar();
  const perfis = { ...cfg.perfis };
  const apps = new Set(cfg.apps ?? []);
  for (const a of args) {
    if (a.startsWith("--app=")) {
      const p = real(a.slice("--app=".length));
      if (!statSync(join(p, "claude-code-sessions"), { throwIfNoEntry: false })?.isDirectory()) {
        throw new Falha(`${p} não parece uma pasta de dados do Claude (falta claude-code-sessions).`);
      }
      apps.add(p);
      continue;
    }
    const i = a.indexOf("=");
    const nome = a.slice(0, Math.max(i, 0)).trim();
    const caminho = a.slice(i + 1).trim();
    if (!nome || !caminho) throw new Falha(`argumento inválido: ${a}\n${USO}`);
    const p = real(caminho);
    if (!statSync(join(p, "projects"), { throwIfNoEntry: false })?.isDirectory()) {
      throw new Falha(`${p} não parece um perfil do Claude Code (falta a pasta projects). `
        + "Abra uma sessão de Code nesse perfil e tente de novo.");
    }
    perfis[nome] = p;
  }
  if (new Set(Object.values(perfis)).size < 2) throw new Falha(`informe pelo menos dois perfis.\n${USO}`);

  // Sem os tipos, o script instalado roda também em versões antigas do Node,
  // que podem estar ativas na pasta do projeto em que a pessoa usa a skill.
  const js = modulo.stripTypeScriptTypes(readFileSync(join(ORIGEM, "scripts/continuar.ts"), "utf8"));
  const destinos = Object.values(perfis).map(destino);
  for (const d of destinos) {
    mkdirSync(join(d, "scripts"), { recursive: true });
    copyFileSync(join(ORIGEM, "SKILL.md"), join(d, "SKILL.md"));
    writeFileSync(join(d, SCRIPT), js);
    rmSync(join(d, SCRIPT_ANTIGO), { force: true });
    console.log(`Instalada: ${d}`);
  }
  salvar({ ...cfg, perfis, apps: [...apps] });
  console.log("Pronto. Abra uma sessão nova em cada Claude e digite /continuar.");
}

const args = process.argv.slice(2);
executar(() => (args.length === 1 && args[0] === "--desinstalar" ? desinstalar() : instalar(args)));
