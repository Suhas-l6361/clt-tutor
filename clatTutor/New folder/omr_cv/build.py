"""Copy the OMR reader and download Linux wheels for Lambda. Run with: python build.py"""
import shutil
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
src = root.parent / "crm_files" / "lib" / "omr_opencv.py"
dest = root / "omr_opencv.py"
vendor = root / "vendor"

if not src.is_file():
    sys.exit(f"Missing {src}")

shutil.copyfile(src, dest)
print(f"Copied {dest.name}")

if vendor.exists():
    shutil.rmtree(vendor)
vendor.mkdir()

cmd = [
    sys.executable,
    "-m",
    "pip",
    "install",
    "opencv-python-headless==4.10.0.84",
    "numpy==2.0.2",
    "--platform",
    "manylinux_2_17_x86_64",
    "--implementation",
    "cp",
    "--python-version",
    "3.12",
    "--only-binary=:all:",
    "--target",
    str(vendor),
]
print("Downloading Linux OpenCV packages...")
raise SystemExit(subprocess.call(cmd))
