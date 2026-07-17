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

import re
import unicodedata


NON_WORD_RE = re.compile(r"[^\w]+", flags=re.UNICODE)


def fold_diacritics(value: str) -> str:
    """Remove combining diacritical marks while preserving letter case.

    NFKD handles both precomposed text (``Mercédès``) and compatibility
    characters.  Keeping this operation separate from punctuation cleanup lets
    the mention exporter use the same Unicode rules while preserving exact
    source offsets.
    """
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def normalize(name: str) -> str:
    """Reduce an entity surface form to a comparison key.

    Applied to BOTH the raw extracted titles and the alias lists in
    aliases.yaml, so aliases can be written naturally ("M. Morrel").

    Matching deliberately does not remove honorifics or leading articles:
    aliases must opt into those equivalences explicitly.  This prevents broad
    rules from collapsing distinct characters such as Madame de Villefort and
    Villefort.
    """
    folded = fold_diacritics(unicodedata.normalize("NFC", name)).casefold()
    return " ".join(NON_WORD_RE.sub(" ", folded).split())


def matches(raw_title: str, aliases: list[str]) -> bool:
    """True if an extracted entity title belongs to the character whose
    alias list this is.

    Matching remains exact after normalization; there is intentionally no
    fuzzy or honorific-aware fallback.
    """
    key = normalize(raw_title)
    return any(key == normalize(alias) for alias in aliases)
