"""Rebuild with uv run --no-project --with hictkpy==1.4.0 --with pyarrow generate.py."""
from pathlib import Path

import hictkpy
import pyarrow as pa

path = Path(__file__).with_name("independent-v9.hic")
data = [
    (i, j, (i * 17 + j * 11) % 79 + 1)
    for i in range(4000)
    for j in range(i, min(i + 80, 4000), 47)
]
with hictkpy.hic.FileWriter(
    path,
    {"chrA": 4000000, "chrB": 2000000},
    [1000, 5000, 10000],
    n_threads=1,
    assembly="synthetic",
) as writer:
    writer.add_pixels(pa.table({
        key: pa.array([row[i] for row in data], type=pa.int64())
        for i, key in enumerate(["bin1_id", "bin2_id", "count"])
    }))
