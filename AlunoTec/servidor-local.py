"""Atalho opcional para o mesmo backend Node.js usado pelo INICIAR.bat."""
from pathlib import Path
import shutil
import subprocess

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    node = shutil.which("node")
    if not node:
        raise SystemExit("Instale Node.js 22.16 ou superior para iniciar o AlunoTec.")

    # Um servidor de arquivos separado não atende às rotas de autenticação.
    # Todos os atalhos usam o backend que protege o .env e os dados locais.
    try:
        # O ZIP não inclui node_modules. Prepara a mesma dependência usada
        # pelos atalhos do Windows antes de iniciar pelo Python.
        if not (root / "backend" / "node_modules" / "pg" / "package.json").exists():
            npm = shutil.which("npm.cmd") or shutil.which("npm")
            if not npm:
                raise SystemExit("Instale o Node.js com o npm incluído.")
            print("Preparando a dependência PostgreSQL do AlunoTec.")
            dependency = subprocess.run(
                [npm, "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"],
                cwd=root / "backend",
                check=False,
            )
            if dependency.returncode:
                raise SystemExit(dependency.returncode)
        result = subprocess.run(
            [node, str(root / "backend" / "server.js")],
            cwd=root / "backend",
            check=False,
        )
        raise SystemExit(result.returncode)
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    except OSError as error:
        raise SystemExit(f"Não foi possível iniciar o Node.js: {error}")
