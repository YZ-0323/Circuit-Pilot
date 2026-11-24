from fnmatch import fnmatchcase
import os
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {'__pycache__', 'venv', 'env', 'node_modules', 'outputs',
                 'checkpoints', 'history'}
PRIVATE_PATTERNS = ('*.pyc', '*.pyo', '*.log', '*.bak', '*.backup', '*.tmp',
                    '*.swp', '*~', '*.pem', '*.key', '*.p12', '*.pfx',
                    '*.keystore', '*.sqlite*', '*.db', '*.local', '*.local.*',
                    '*credentials*', '*secrets*', 'id_rsa*', 'id_ed25519*',
                    '*.zip', 'thumbs.db')


def excluded(name):
    name = name.lower()
    return ((name.startswith('.') and name != '.gitignore')
            or name in EXCLUDED_DIRS
            or any(fnmatchcase(name, pattern) for pattern in PRIVATE_PATTERNS))


def is_link(path):
    return path.is_symlink() or getattr(path, 'is_junction', lambda: False)()


def package(root=ROOT, output=None):
    root = Path(root).resolve()
    output = Path(output) if output is not None else root.parent / 'Circuit_Pilot_Tinkercad_v0.1.0.zip'
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for directory, dirs, files in os.walk(root, followlinks=False):
            parent = Path(directory)
            dirs[:] = sorted(name for name in dirs
                             if not excluded(name) and not is_link(parent / name))
            for name in sorted(files):
                path = parent / name
                if excluded(name) or is_link(path) or path.resolve() == output.resolve():
                    continue
                archive.write(path, (Path('Circuit_Pilot') / path.relative_to(root)).as_posix())
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise RuntimeError('Package integrity check failed')
    return output


if __name__ == '__main__':
    print(package().name)
