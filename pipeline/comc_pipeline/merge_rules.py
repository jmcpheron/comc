"""★ Your contribution: the name-matching rules that decide when two extracted
entities are the same character.

GraphRAG extracts surface forms verbatim: "DANTÈS", "Edmond Dantès",
"M. DE VILLEFORT", "Mlle. Danglars". The merge step (merge_aliases.py) compares
each raw entity title against the alias lists in curated/aliases.yaml — but the
comparison goes through YOUR normalize() first.

The design tension:
  - Too loose (e.g. strip all accents AND honorifics AND first names) and
    "Madame de Villefort" (Héloïse, the poisoner!) merges into her husband,
    or "Albert" (de Morcerf) merges into "Albert" the hotel keeper.
  - Too strict (bare lowercasing) and "M. Morrel" never matches "Morrel",
    and the triage report stays noisy forever.

Things worth considering (pick your line):
  - case folding                      "DANTÈS" vs "Dantès"
  - accent folding                    "Mercedes" vs "Mercédès" — safe? the text
                                      is consistent about accents... mostly.
  - honorific stripping               M. / Mme. / Madame / Mlle. / Abbé /
                                      Count / Comte / Baron / Captain —
                                      BUT "Madame de Villefort" ≠ "Villefort"!
  - leading articles                  "The Count of Monte Cristo" vs
                                      "Count of Monte Cristo"
  - punctuation/whitespace            "Dantès's Father", trailing periods

Keep it explainable: exact match after normalization. Fuzzy matching
(edit distance) buys little here and makes wrong merges hard to debug.
"""

from __future__ import annotations


def normalize(name: str) -> str:
    """Reduce an entity surface form to a comparison key.

    Applied to BOTH the raw extracted titles and the alias lists in
    aliases.yaml, so aliases can be written naturally ("M. Morrel").

    TODO(you): implement. ~5-10 lines. unicodedata and re are your friends.
    """
    raise NotImplementedError("write me — see the module docstring")


def matches(raw_title: str, aliases: list[str]) -> bool:
    """True if an extracted entity title belongs to the character whose
    alias list this is.

    TODO(you): implement — probably one line once normalize() exists,
    but you might want honorific-aware fallbacks here instead.
    """
    raise NotImplementedError("write me")
