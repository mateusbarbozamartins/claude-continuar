import assert from "node:assert/strict";
import { execFileSync, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { real, slug } from "../skills/continuar/scripts/continuar.ts";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const INSTALL = join(RAIZ, "install.ts");
const ID = "11111111-2222-3333-4444-555555555555";
// Permite testar o script instalado em um Node mais antigo que o do instalador.
const NODE_SKILL = process.env.NODE_SKILL || process.execPath;

type Linha = string | Record<string, unknown>;

class Ambiente {
  readonly t = real(mkdtempSync(join(tmpdir(), "continuar-")));
  readonly a = join(this.t, "perfilA");
  readonly b = join(this.t, "perfilB");
  readonly proj = join(this.t, "gestão app");

  constructor(ctx: TestContext) {
    ctx.after(() => rmSync(this.t, { recursive: true, force: true }));
    for (const p of [join(this.a, "projects"), join(this.b, "projects"), this.proj]) {
      mkdirSync(p, { recursive: true });
    }
  }

  private rodar(node: string, args: string[], cwd: string): SpawnSyncReturns<string> {
    const env = { ...process.env, CLAUDE_CONFIG_DIR: this.b,
      CLAUDE_CONTINUAR_CONFIG: join(this.t, "cfg/config.json"), CLAUDE_CONTINUAR_APP: join(this.t, "app") };
    return spawnSync(node, args, { cwd, env, encoding: "utf8", maxBuffer: 1 << 26 });
  }

  install(...args: string[]) {
    return this.rodar(process.execPath, [INSTALL, ...args], this.proj);
  }

  instalar() {
    return this.install(`A=${this.a}`, `B=${this.b}`);
  }

  /** Roda a cópia instalada, que é a que a pessoa usa. */
  skill(args: string[], cwd = this.proj) {
    return this.rodar(NODE_SKILL, [join(this.b, "skills/continuar/scripts/continuar.mjs"), ...args], cwd);
  }

  preparar(): void {
    assert.equal(this.instalar().status, 0);
    assert.equal(this.skill(["liberar", this.proj]).status, 0);
  }

  /** Registro de uma sessão no índice do app desktop. */
  registro(n: number, conversa: string, extra = {}, app = "app"): void {
    const d = join(this.t, app, "claude-code-sessions/conta/org");
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, `local_${n}.json`), JSON.stringify({ sessionId: `local_${n}`, cliSessionId: conversa, ...extra }));
  }

  conversa(linhas: Linha[], cwd = this.proj, id = ID): string {
    const d = join(this.a, "projects", slug(real(cwd)));
    mkdirSync(d, { recursive: true });
    const f = join(d, `${id}.jsonl`);
    writeFileSync(f, linhas.map((x) => (typeof x === "string" ? x : JSON.stringify({ cwd, ...x }))).join("\n"));
    return f;
  }
}

const u = (t: string, k = {}): Linha => ({ type: "user", message: { content: t }, ...k });
const c = (blocos: object[], k = {}): Linha => ({ type: "assistant", message: { content: blocos }, ...k });
const tx = (text: string) => ({ type: "text", text });

function contem(s: string, ...partes: string[]): void {
  for (const p of partes) assert.ok(s.includes(p), `faltou "${p}" em:\n${s}`);
}

function semNada(s: string, ...partes: string[]): void {
  for (const p of partes) assert.ok(!s.includes(p), `não devia ter "${p}" em:\n${s}`);
}

test("lista e lê só depois de liberar, sem alterar a conversa", (ctx) => {
  const e = new Ambiente(ctx);
  assert.equal(e.instalar().status, 0);
  const f = e.conversa([
    u("criar login"), u("SEGREDO-META", { isMeta: true }), "linha quebrada {",
    c([tx("feito"), { type: "tool_use", name: "Edit", input: { file_path: "/x/a.py" } }]),
    { type: "user", message: { content: [{ type: "tool_result", content: "SAIDA" }] } },
    c([tx("SUBAGENTE")], { isSidechain: true }),
    u("agora o logout <system-reminder>RUIDO</system-reminder>"),
    { type: "custom-title", customTitle: "Login" },
    c([tx("You've hit your session limit")], { isApiErrorMessage: true, error: "rate_limit" })]);
  const antes = readFileSync(f);
  let r = e.skill(["listar"]);
  assert.equal(r.status, 3);
  semNada(r.stdout, "criar login");
  assert.equal(e.skill(["ler", ID]).status, 3);
  assert.equal(e.skill(["liberar", e.proj]).status, 0);
  r = e.skill(["listar"]);
  contem(r.stdout, ID, "Login", "parou no limite", "agora o logout");
  semNada(r.stdout, "ATENÇÃO");
  r = e.skill(["ler", ID.slice(0, 8)]);
  contem(r.stdout, "criar login", "feito", "[ferramenta Edit: /x/a.py]", "agora o logout");
  semNada(r.stdout, "SEGREDO-META", "SAIDA", "SUBAGENTE", "RUIDO");
  assert.deepEqual(readFileSync(f), antes);
  assert.equal(e.skill(["bloquear", e.proj]).status, 0);
  assert.equal(e.skill(["ler", ID]).status, 3);
});

test("usa o resumo da compactação e corta as mensagens antigas", (ctx) => {
  const e = new Ambiente(ctx);
  e.preparar();
  e.conversa([u("pedido um"), c([tx("ANTES")]), u("RESUMO", { isCompactSummary: true }),
    ...Array.from({ length: 50 }, (_, i) => u(`msg${i} ${"x".repeat(500)}`))]);
  const s = e.skill(["ler", ID, "--max", "3000"]).stdout;
  contem(s, "pedido um", "RESUMO", "msg49", "mensagens antigas fora do limite");
  semNada(s, "ANTES", "msg0 ");
  assert.ok(s.length < 5000);
});

test("lê linhas maiores que o pedaço de leitura e não corta saída grande", (ctx) => {
  const e = new Ambiente(ctx);
  e.preparar();
  e.conversa([u("início"), { type: "outro", x: "é".repeat(1_500_000) }, c([tx("ação".repeat(400_000))]),
    ...Array.from({ length: 300 }, (_, i) => u(`m${i} ${"ç".repeat(3000)}`)), u("FIM")]);
  const s = e.skill(["ler", ID, "--max", "2000000"]).stdout;
  contem(s, "início", "caracteres cortados", "m0 ", "m299 ", "FIM");
  semNada(s, "\uFFFD");
});

test("não mostra conversas de pasta vizinha com nome parecido", (ctx) => {
  const e = new Ambiente(ctx);
  e.preparar();
  const vizinha = join(e.t, "gestão app 2");
  mkdirSync(vizinha);
  e.conversa([u("de outro projeto")], vizinha);
  contem(e.skill(["listar"]).stdout, "NENHUMA_CONVERSA");
  assert.equal(e.skill(["ler", ID]).status, 3);
});

test("encontra a raiz do projeto a partir de um worktree e avisa se está em uso", (ctx) => {
  const e = new Ambiente(ctx);
  const git = (...args: string[]) => execFileSync("git",
    ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: e.proj, stdio: "pipe" });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "x");
  git("worktree", "add", "-q", join(e.t, "wt"));
  e.preparar();
  e.conversa([u("na raiz")]);
  const s = e.skill(["listar"], join(e.t, "wt")).stdout;
  contem(s, "na raiz", "ATENÇÃO");
  semNada(s, "parou no limite");
});

test("busca pelo título em qualquer pasta, sem mostrar conteúdo antes de liberar", (ctx) => {
  const e = new Ambiente(ctx);
  assert.equal(e.instalar().status, 0);
  const solta = join(e.t, "sem-pasta");
  mkdirSync(solta);
  e.conversa([u("CONTEUDO"), { type: "custom-title", customTitle: "Gestão - Time" }], solta);
  let r = e.skill(["buscar", "gestao - time"]);
  contem(r.stdout, ID, "Gestão - Time", "PASTA_NAO_LIBERADA", solta);
  semNada(r.stdout, "CONTEUDO");
  assert.equal(e.skill(["ler", ID]).status, 3);
  assert.equal(e.skill(["liberar", solta]).status, 0);
  r = e.skill(["buscar", "GESTÃO"]);
  contem(r.stdout, "CONTEUDO");
  assert.equal(e.skill(["ler", ID]).status, 0);
  contem(e.skill(["buscar", "outra coisa"]).stdout, "NENHUMA_CONVERSA");
});

test("mostra as subsessões e esconde as partes antigas da mesma sessão", (ctx) => {
  const e = new Ambiente(ctx);
  const id = (n: number) => `${n}`.repeat(8) + "-aaaa-bbbb-cccc-dddddddddddd";
  const fora = join(e.t, "fora");
  mkdirSync(fora);
  e.conversa([u("principal")]);
  e.conversa([u("parte velha")], e.proj, id(2));
  e.conversa([u("PEDIDO-FILHA")], e.proj, id(3));
  e.conversa([u("PEDIDO-NETA")], fora, id(4));
  e.conversa([u("PEDIDO-SOLTA")], e.proj, id(5));
  e.registro(1, ID, { title: "Mãe", priorCliSessionIds: [id(2)] });
  e.registro(3, id(3), { title: "Filha", spawnedFrom: { sessionId: "local_1" } });
  e.registro(4, id(4), { title: "Neta", isArchived: true, spawnedFrom: { sessionId: "local_3" } }, "app2");
  e.registro(5, id(5), { title: "Solta" });
  writeFileSync(join(e.t, "app/claude-code-sessions/conta/org/local_9.json"), "{quebrado");
  e.preparar();
  assert.equal(e.install(`--app=${join(e.t, "nada")}`).status, 1);
  assert.equal(e.install(`--app=${join(e.t, "app2")}`).status, 0);

  let s = e.skill(["subsessoes", ID]).stdout;
  contem(s, "Filha", "PEDIDO-FILHA", "Neta", "arquivada", "PASTA_NAO_LIBERADA");
  semNada(s, "PEDIDO-NETA", "Solta", "Mãe", "parte velha");
  contem(e.skill(["ler", ID]).stdout, "SUBSESSOES: 2");
  contem(e.skill(["subsessoes", id(5)]).stdout, "NENHUMA_SUBSESSAO");
  s = e.skill(["listar"]).stdout;
  contem(s, "título: Mãe", "Solta");
  semNada(s, "parte velha");
});

test("libera worktree fora do projeto pela pasta do projeto", (ctx) => {
  const e = new Ambiente(ctx);
  const git = (...args: string[]) => execFileSync("git",
    ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: e.proj, stdio: "pipe" });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "x");
  git("worktree", "add", "-q", join(e.t, "wt"));
  assert.equal(e.instalar().status, 0);
  e.conversa([u("no worktree")], join(e.t, "wt"));
  assert.equal(e.skill(["ler", ID]).status, 3);
  assert.equal(e.skill(["liberar", join(e.t, "wt")]).status, 0);
  contem(e.skill(["ler", ID]).stdout, "no worktree");
});

test("recusa entradas inválidas", (ctx) => {
  const e = new Ambiente(ctx);
  e.preparar();
  for (const args of [["ler", "../../etc/passwd"], ["liberar", homedir()], ["liberar", dirname(homedir())],
    ["liberar", join(e.t, "nada")], ["listar", "--limite", "x"], ["status", "--max", "1"], ["toString"], []]) {
    const r = e.skill(args);
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, /^ERRO: /);
  }
});

test("instala, atualiza da versão em Python e desinstala sem tocar em skill alheia", (ctx) => {
  const e = new Ambiente(ctx);
  const alheia = join(e.b, "skills/continuar");
  mkdirSync(alheia, { recursive: true });
  writeFileSync(join(alheia, "SKILL.md"), "minha");
  assert.equal(e.instalar().status, 1);
  assert.ok(!existsSync(join(e.a, "skills")));
  assert.equal(readFileSync(join(alheia, "SKILL.md"), "utf8"), "minha");

  mkdirSync(join(alheia, "scripts"));
  writeFileSync(join(alheia, "scripts/continuar.py"), "");
  for (let i = 0; i < 2; i++) assert.equal(e.instalar().status, 0);
  assert.ok(!existsSync(join(alheia, "scripts/continuar.py")));
  assert.ok(existsSync(join(e.a, "skills/continuar/SKILL.md")));

  assert.equal(e.install("--desinstalar").status, 0);
  assert.ok(!existsSync(alheia));
});
