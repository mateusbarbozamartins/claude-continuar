import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SCRIPT = RAIZ / "skills/continuar/scripts/continuar.py"
sys.dont_write_bytecode = True
sys.path.insert(0, str(SCRIPT.parent))
import continuar  # noqa: E402

ID = "11111111-2222-3333-4444-555555555555"


class Base(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.t = Path(continuar.real(t.name))
        self.a, self.b = self.t / "perfilA", self.t / "perfilB"
        self.proj = self.t / "gestão app"
        for p in (self.a / "projects", self.b / "projects", self.proj):
            p.mkdir(parents=True)
        self.env = dict(os.environ, CLAUDE_CONFIG_DIR=str(self.b), PYTHONDONTWRITEBYTECODE="1",
                        CLAUDE_CONTINUAR_CONFIG=str(self.t / "cfg/config.json"))

    def run_(self, script, *args, cwd=None):
        return subprocess.run([sys.executable, str(script), *map(str, args)], env=self.env,
                              cwd=cwd or self.proj, capture_output=True, text=True, encoding="utf-8")

    def instalar(self):
        return self.run_(RAIZ / "install.py", f"A={self.a}", f"B={self.b}")

    def conversa(self, linhas, cwd=None, ident=ID):
        cwd = str(cwd or self.proj)
        d = self.a / "projects" / continuar.slug(continuar.real(cwd))
        d.mkdir(exist_ok=True)
        f = d / f"{ident}.jsonl"
        f.write_text("\n".join(x if isinstance(x, str) else json.dumps({"cwd": cwd, **x})
                               for x in linhas), encoding="utf-8")
        return f


def u(t, **k):
    return {"type": "user", "message": {"content": t}, **k}


def c(*blocos, **k):
    return {"type": "assistant", "message": {"content": list(blocos)}, **k}


def tx(t):
    return {"type": "text", "text": t}


class Testes(Base):
    def test_fluxo(self):
        self.assertEqual(self.instalar().returncode, 0)
        f = self.conversa([
            u("criar login"), u("SEGREDO-META", isMeta=True), "linha quebrada {",
            c(tx("feito"), {"type": "tool_use", "name": "Edit", "input": {"file_path": "/x/a.py"}}),
            {"type": "user", "message": {"content": [{"type": "tool_result", "content": "SAIDA"}]}},
            c(tx("SUBAGENTE"), isSidechain=True),
            u("agora o logout <system-reminder>RUIDO</system-reminder>"),
            {"type": "custom-title", "customTitle": "Login"},
            c(tx("You've hit your session limit"), isApiErrorMessage=True,
              error="rate_limit")])
        antes = f.read_bytes()
        r = self.run_(SCRIPT, "listar")
        self.assertEqual(r.returncode, 3)
        self.assertNotIn("criar login", r.stdout)
        self.assertEqual(self.run_(SCRIPT, "ler", ID).returncode, 3)
        self.assertEqual(self.run_(SCRIPT, "liberar", self.proj).returncode, 0)
        r = self.run_(SCRIPT, "listar")
        for s in (ID, "Login", "parou no limite", "agora o logout"):
            self.assertIn(s, r.stdout)
        self.assertNotIn("ATENÇÃO", r.stdout)
        r = self.run_(SCRIPT, "ler", ID[:8])
        for s in ("criar login", "feito", "[ferramenta Edit: /x/a.py]", "agora o logout"):
            self.assertIn(s, r.stdout)
        for s in ("SEGREDO-META", "SAIDA", "SUBAGENTE", "RUIDO"):
            self.assertNotIn(s, r.stdout)
        self.assertEqual(antes, f.read_bytes())
        self.run_(SCRIPT, "bloquear", self.proj)
        self.assertEqual(self.run_(SCRIPT, "ler", ID).returncode, 3)

    def test_compactacao_e_corte(self):
        self.instalar()
        self.run_(SCRIPT, "liberar", self.proj)
        self.conversa([u("pedido um"), c(tx("ANTES")), u("RESUMO", isCompactSummary=True)]
                      + [u(f"msg{i} " + "x" * 500) for i in range(50)])
        r = self.run_(SCRIPT, "ler", ID, "--max", "3000").stdout
        for s in ("pedido um", "RESUMO", "msg49", "mensagens antigas fora do limite"):
            self.assertIn(s, r)
        self.assertNotIn("ANTES", r)
        self.assertNotIn("msg0 ", r)
        self.assertLess(len(r), 5000)

    def test_vizinha_nao_aparece(self):
        self.instalar()
        self.run_(SCRIPT, "liberar", self.proj)
        viz = self.t / "gestão app 2"
        viz.mkdir()
        self.conversa([u("de outro projeto")], cwd=viz)
        self.assertIn("NENHUMA_CONVERSA", self.run_(SCRIPT, "listar").stdout)
        self.assertEqual(self.run_(SCRIPT, "ler", ID).returncode, 3)

    def test_worktree(self):
        self.instalar()
        g = ["git", "-c", "user.name=t", "-c", "user.email=t@t"]
        for cmd in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"],
                    ["worktree", "add", "-q", str(self.t / "wt")]):
            subprocess.run(g + cmd, cwd=self.proj, check=True, capture_output=True)
        self.run_(SCRIPT, "liberar", self.proj)
        self.conversa([u("na raiz")])
        r = self.run_(SCRIPT, "listar", cwd=self.t / "wt").stdout
        self.assertIn("na raiz", r)
        self.assertIn("ATENÇÃO", r)
        self.assertNotIn("parou no limite", r)

    def test_recusas(self):
        self.instalar()
        self.assertNotEqual(self.run_(SCRIPT, "ler", "../../etc/passwd").returncode, 0)
        self.assertNotEqual(self.run_(SCRIPT, "liberar", Path.home()).returncode, 0)

    def test_instalador(self):
        alheia = self.b / "skills/continuar"
        alheia.mkdir(parents=True)
        (alheia / "SKILL.md").write_text("minha")
        self.assertNotEqual(self.instalar().returncode, 0)
        self.assertFalse((self.a / "skills").exists())
        self.assertEqual((alheia / "SKILL.md").read_text(), "minha")
        (alheia / "SKILL.md").unlink()
        alheia.rmdir()
        for _ in range(2):
            self.assertEqual(self.instalar().returncode, 0)
        self.assertTrue((self.a / "skills/continuar/SKILL.md").is_file())
        self.assertEqual(self.run_(RAIZ / "install.py", "--desinstalar").returncode, 0)
        self.assertFalse(alheia.exists())


if __name__ == "__main__":
    unittest.main()
