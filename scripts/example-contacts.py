"""Generate the synthetic Hi-C example with uv run --no-project --with hictkpy==1.4.0 --with pyarrow scripts/example-contacts.py."""

from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

import hictkpy
import pyarrow as pa


def contacts():
    """Two thousand 1 kb bins. All values are invented for the display."""
    rnd = Random(193)
    for i in range(2000):
        for j in range(i, min(i + 160, 2000)):
            distance = j - i
            same = i // 35 == j // 35
            count = int(
                (95 if same else 12) * rnd.uniform(0.35, 1) / (1 + distance / 3)
            )
            if i % 250 == 12 and distance == 39:
                count = 180
            if count:
                yield i, j, count


rows = list(contacts())
with TemporaryDirectory() as work:
    path = Path(work) / "contacts.hic"
    with hictkpy.hic.FileWriter(
        path, {"chrA": 2000000}, [1000, 5000, 10000], n_threads=1, assembly="synthetic"
    ) as writer:
        writer.add_pixels(
            pa.table(
                {
                    key: pa.array([row[k] for row in rows], type=pa.int64())
                    for k, key in enumerate(["bin1_id", "bin2_id", "count"])
                }
            )
        )
    target = Path(__file__).resolve().parents[1] / "demo" / "contacts.hic"
    target.write_bytes(path.read_bytes())
