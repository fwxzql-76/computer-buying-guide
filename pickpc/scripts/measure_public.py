"""Run the same public, anonymous, read-only comparison as the local website."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from batch_prices import measure

if __name__ == "__main__":
    report, _ = measure()
    print(json.dumps(report, ensure_ascii=False, indent=2))
