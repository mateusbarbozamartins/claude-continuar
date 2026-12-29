#!/usr/bin/env python3
"""Instala a skill /continuar em dois ou mais perfis do Claude.

Uso: python3 install.py "Empresa=~/.claude" "Pessoal=~/.claude-profiles/Pessoal"
     python3 install.py --desinstalar
"""
import shutil
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI / "skills/continuar/scripts"))
sys.dont_write_bytecode = True
import continuar  # noqa: E402


def destino(perfil):
    d = Path(continuar.real(perfil)) / "skills/continuar"
    if d.is_symlink() or (d.exists() and not (d / "scripts/continuar.py").is_file()):
        sys.exit(f"ERRO: já existe outra skill em {d}. Nada foi alterado.")
    return d


def main(args):
    cfg = continuar.carregar()
    if args == ["--desinstalar"]:
        for d in [destino(p) for p in cfg["perfis"].values()]:
            if d.exists():
                shutil.rmtree(d)
                print(f"Removida: {d}")
        print(f"A configuração ficou em {continuar.arquivo_config()}")
        return
    perfis = dict(cfg["perfis"])
    for a in args:
        nome, sep, caminho = a.partition("=")
        if not sep or not nome.strip() or not caminho.strip():
            sys.exit(__doc__)
        p = continuar.real(caminho)
        if not Path(p, "projects").is_dir():
            sys.exit(f"ERRO: {p} não parece um perfil do Claude Code (falta a pasta projects). "
                     "Abra uma sessão de Code nesse perfil e tente de novo.")
        perfis[nome.strip()] = p
    if len(set(perfis.values())) < 2:
        sys.exit(__doc__)
    destinos = [destino(p) for p in perfis.values()]
    for d in destinos:
        shutil.copytree(AQUI / "skills/continuar", d, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("__pycache__"))
        print(f"Instalada: {d}")
    cfg["perfis"] = perfis
    continuar.salvar(cfg)
    print("Pronto. Abra uma sessão nova em cada Claude e digite /continuar.")


if __name__ == "__main__":
    main(sys.argv[1:])
