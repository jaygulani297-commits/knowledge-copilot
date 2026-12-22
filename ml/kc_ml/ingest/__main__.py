"""Usage: python -m kc_ml.ingest <stored path> <original file name>. Prints JSON."""

import json
import sys
from pathlib import Path

from . import RejectedFile, ingest

if __name__ == "__main__":
    try:
        print(json.dumps(ingest(Path(sys.argv[1]), sys.argv[2])))
    except RejectedFile as error:
        print(json.dumps({"error": str(error)}))
        sys.exit(2)
