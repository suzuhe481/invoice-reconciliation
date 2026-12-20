#!/usr/bin/env bash
# Renders the added fixture invoices with the UNCHANGED starter script.
#
# render_invoices.py renders every invoice in the seed.json beside it into
# images/. So we copy task/invoices/ to a temp folder, swap the copy's
# seed.json for fixtures/invoices-source.json, and run the copy. task/ is
# never written to. Nothing is random, so no seed is needed.
#
# Needs Python 3 with Pillow >= 10.1 (for ImageFont.load_default(size=...)).
# Set PYTHON to override, e.g. PYTHON="uv run --with pillow>=10.1 python".
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python="${PYTHON:-python3}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cp -r "$root/task/invoices" "$work/invoices"
cp "$root/fixtures/invoices-source.json" "$work/invoices/seed.json"
rm -rf "$work/invoices/images"

$python "$work/invoices/render_invoices.py"

out="$root/fixtures/invoices"
mkdir -p "$out"
cp "$work/invoices/images/qty-over-received.png" "$out/"
cp "$work/invoices/images/supplier-conflict.png" "$out/"

# INV-6 is the one PDF fixture: the rendered PNG saved as a single-page PDF.
$python - "$work/invoices/images/clean-pdf.png" "$out/clean-pdf.pdf" <<'PY'
import sys
import time
from PIL import Image
# Fixed dates so re-rendering gives a byte-identical PDF.
fixed = time.strptime("2026-01-01", "%Y-%m-%d")
Image.open(sys.argv[1]).convert("RGB").save(
    sys.argv[2], "PDF", resolution=100.0, creationDate=fixed, modDate=fixed
)
PY

echo "Rendered into $out:"
ls -1 "$out"
