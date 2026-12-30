"""Where the compiled native driver is: the optimised build, or an older debug build."""
from pathlib import Path

TARGET=Path(__file__).resolve().parents[1]/'turbo-kart-main/target'
NAME='ironhold-moq-driver'

def driver_path(target=TARGET):
    release,debug=target/'release'/NAME,target/'debug'/NAME
    return debug if debug.is_file() and not release.is_file() else release
