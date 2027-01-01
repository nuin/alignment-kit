import gzip

import pytest

from msa_canvas import to_wire


@pytest.mark.parametrize("compressed", [False, True])
def test_shared_stockholm_fixtures(repo, tmp_path, compressed):
    def load(name):
        path = repo / "tests" / "fixtures" / "stockholm" / f"{name}.sto"
        if compressed:
            dest = tmp_path / f"{name}.sto.gz"
            dest.write_bytes(gzip.compress(path.read_bytes()))
            path = dest
        return to_wire(path)["alignment"]

    assert load("interleaved") == {
        "name": "Family",
        "rows": [
            {"name": "x/5-8", "sequence": "ACGT", "metadata": {"start": 5}},
            {"name": "y", "sequence": "A-GT"},
        ],
    }
    with pytest.raises(ValueError, match="missing its // terminator"):
        load("missing")
    with pytest.raises(ValueError, match="Multiple Stockholm alignments"):
        load("multiple")
