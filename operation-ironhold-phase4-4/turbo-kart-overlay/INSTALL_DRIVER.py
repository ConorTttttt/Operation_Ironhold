#!/usr/bin/env python3
"""Install the Ironhold driver source into a clean extracted Turbo Kart checkout.

Source installer only. It never runs Cargo, rebuilds a DNA, or edits user data
other than the specified Turbo Kart workspace, and refuses to overwrite a driver.
"""
import argparse
from pathlib import Path
import shutil
import sys

p=argparse.ArgumentParser()
p.add_argument('turbo_kart_root', type=Path)
p.add_argument('--dry-run', action='store_true')
a=p.parse_args()
root=a.turbo_kart_root.resolve()
workspace=root/'Cargo.toml'
crate_source=Path(__file__).resolve().parent/'apps'/'ironhold-moq-driver'
crate_target=root/'apps'/'ironhold-moq-driver'
if not workspace.exists() or not (root/'crates'/'mesh-iroh'/'src'/'lib.rs').exists():
    sys.exit('Not a Turbo Kart workspace containing the uploaded mesh-iroh implementation')
if crate_target.exists():
    sys.exit(f'Refusing to overwrite existing driver at {crate_target}')
text=workspace.read_text()
marker='    "apps/turbo-kart-desktop/sidecar",'
if marker not in text or 'apps/ironhold-moq-driver' in text:
    sys.exit('Unexpected or already modified workspace members; aborting')
newtext=text.replace(marker,marker+'\n    "apps/ironhold-moq-driver",',1)
print(f'Install {crate_source} -> {crate_target}')
print(f'Add workspace member to {workspace}')
if a.dry_run:
    sys.exit(0)
backup=root/'Cargo.toml.pre-ironhold-driver.bak'
if backup.exists():
    sys.exit(f'Refusing to overwrite existing backup {backup}')
shutil.copy2(workspace,backup)
shutil.copytree(crate_source,crate_target)
workspace.write_text(newtext)
print('Source installed. Run cargo test -p ironhold-moq-driver on Linux; compilation not yet verified.')
