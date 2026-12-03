# Provenance pilot protocol: moved to the research repository

The frozen protocol (version 1.1) and its case generator moved to `ai-safety` on 2026-12-04, under the [research organization strategy](STRATEGY-research-organization.md). Research protocols, cases and scripts no longer live in this repository.

| Was here | Now in `ai-safety` |
| --- | --- |
| `docs/work/PROTOCOL-provenance-pilot.md` | `projects/2026-12-provenance-pilot/design/PROTOCOL-provenance-pilot.md` |
| `scripts/research/provenance_pilot.py` | `projects/2026-12-provenance-pilot/design/provenance_pilot.py` |

Both are byte-for-byte copies of commit `8e70bd81` of this repository. The README in that folder records their hashes, and the originals stay in this repository's history at that commit. The copy and the original print the same scoring key and the same packets for trials 1, 24, 25 and 72.

No model response has been collected. Run the generator from the new folder.
