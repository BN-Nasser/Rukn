#!/usr/bin/env python3
"""Generate per-surah tajweed coloring data for Rukn (tadabbur).

Source of the rules: the `quranic-phonemizer` engine (Quran Lab) — its
rule engine is implemented directly from the classical tajweed
literature (al-Shatibiyyah and commentaries, Ibn al-Jazari's al-Nashr,
al-Dani's al-Taysir, Tuhfat al-Atfal, ...), Hafs 'an 'Asim via
al-Shatibiyyah. Nothing here is guessed: every colored letter carries
a rule id from the engine's published 44-rule catalogue.

Alignment: the engine analyses its own Uthmani corpus text. Rukn
displays quran.json (also Uthmani, KFGQPC font). The two encodings
differ in diacritic spelling (e.g. U+0652 sukoon vs U+06E1, dagger
alef forms), so alignment is done on BASE LETTERS (diacritics
stripped), word by word, ayah by ayah. A word whose base-letter
sequence differs between the two texts is skipped and logged — its
ayah keeps the other words' coloring.

Output: resources/data/tadabbur/tajweed/NNN.json per surah:
  {"v": 1, "ayahs": {"<ayah>": [[start, end, "<cat>"], ...]}}
start/end are JS string indices into quran.json's ayah text (all
Arabic chars here are BMP, so Python code-point indices == JS
UTF-16 indices; asserted per ayah).

Categories (legend): madd, ghunna, ikhfa, idgham, qalqala, iqlab.
"""
import json
import os
import re
import sys
import unicodedata

QURAN_JSON = os.path.expanduser('~/workspace/rukn/source/resources/data/quran.json')
OUT_DIR = os.path.expanduser('~/workspace/rukn/source/resources/data/tadabbur/tajweed')

CATEGORY_OF_RULE = {}
for r in ('madd_tabii', 'madd_muttasil', 'madd_munfasil', 'madd_lazim',
          'madd_arid_lissukun', 'madd_leen', 'madd_iwad', 'madd_badal', 'madd_silah'):
    CATEGORY_OF_RULE[r] = 'madd'
CATEGORY_OF_RULE['ghunnah_mushaddadah'] = 'ghunna'
for r in ('ikhfaa', 'ikhfaa_shafawi'):
    CATEGORY_OF_RULE[r] = 'ikhfa'
for r in ('idgham_bi_ghunnah', 'idgham_bila_ghunnah', 'idgham_shafawi',
          'idgham_mutamathilayn', 'idgham_mutaqaribayn',
          'idgham_mutajanisayn_kamil', 'idgham_mutajanisayn_naqis',
          'lam_shamsiyyah'):
    CATEGORY_OF_RULE[r] = 'idgham'
for r in ('qalqala_sughra', 'qalqala_kubra', 'qalqala_akbar'):
    CATEGORY_OF_RULE[r] = 'qalqala'
CATEGORY_OF_RULE['iqlab'] = 'iqlab'

# Priority when one letter carries several rules (first wins).
PRIORITY = ['qalqala', 'madd', 'idgham', 'ikhfa', 'iqlab', 'ghunna']

# Arabic diacritics / marks stripped for base-letter comparison.
DIACRITICS = set(chr(c) for c in range(0x064B, 0x0660)) | {
    '\u0670',  # dagger alef
    '\u0640',  # tatweel
    '\u06D6', '\u06D7', '\u06D8', '\u06D9', '\u06DA', '\u06DB', '\u06DC',
    '\u06DF', '\u06E0', '\u06E1', '\u06E2', '\u06E3', '\u06E4', '\u06E5',
    '\u06E6', '\u06E7', '\u06E8', '\u06E9', '\u06EA', '\u06EB', '\u06EC',
    '\u06ED',
    '\u08D3', '\u08D4', '\u08D5', '\u08D6', '\u08D7', '\u08D8', '\u08D9',
    '\u08DA', '\u08DB', '\u08DC', '\u08DD', '\u08DE', '\u08DF', '\u08E0',
    '\u08E1', '\u08E2',
    '\u0610', '\u0611', '\u0612', '\u0613', '\u0614', '\u0615', '\u0616',
    '\u0617', '\u0618', '\u0619', '\u061A',
    '\u0653', '\u0654', '\u0655', '\u0656', '\u0657', '\u0658', '\u0659',
    '\u065A', '\u065B', '\u065C', '\u065D', '\u065E', '\u065F',
    '\u06D6', '\u06DC', '\u06DF', '\u06E0',
    '\u06E1',  # small high ligature (quran.json sukoon form)
    '\u06E2', '\u06E3', '\u06E4', '\u06E5', '\u06E6', '\u06E7', '\u06E8',
}


def norm_letter(ch):
    """Normalize orthographic variants of one base letter for
    comparison: alif-maksura ي/ى, hamza-carrying alefs, waw/yeh hamza."""
    return {
        '\u0649': '\u064a',  # ى -> ي
        '\u0623': '\u0627',  # أ -> ا
        '\u0625': '\u0627',  # إ -> ا
        '\u0622': '\u0627',  # آ -> ا
        '\u0671': '\u0627',  # ٱ -> ا
        '\u0624': '\u0648',  # ؤ -> و
        '\u0626': '\u064a',  # ئ -> ي
    }.get(ch, ch)


def is_arabic_letter(ch):
    """True for a base Arabic letter (not a mark, tatweel, space, or
    the ۞ rub-el-hizb marker / U+2009 thin space that quran.json
    embeds inside some words)."""
    o = ord(ch)
    return (
        0x0621 <= o <= 0x064A
        or 0x066E <= o <= 0x06D3
        or 0x06FA <= o <= 0x06FC
        or o == 0x06FF
        or 0x0750 <= o <= 0x077F
        or 0x08A0 <= o <= 0x08FF
        or 0xFB50 <= o <= 0xFDFF
        or 0xFE70 <= o <= 0xFEFF
    )


def letter_spans(text):
    """Grapheme spans whose base char is a letter (tatweel and marks
    excluded), as [(span_index, normalized_letter, start, end)]."""
    out = []
    for idx, (s, e, b) in enumerate(grapheme_spans(text)):
        if not is_arabic_letter(b):
            continue
        out.append((idx, norm_letter(b), s, e))
    return out


def base_letters(text):
    """Normalized base letters of a word (diacritics stripped,
    orthographic variants unified) — for grouping engine words."""
    return ''.join(l for _i, l, _s, _e in letter_spans(text))


def align_spans(p_text, q_text):
    """Align phonemizer-word spans to quran.json-word spans by their
    normalized base letters. A hamza-carrying alef in Q with no
    counterpart in P (P writes it as a combining hamza on the
    previous letter) is skipped. Returns {p_span_idx: q_span_idx}
    or None when the sequences cannot be aligned."""
    p_letters = letter_spans(p_text)
    q_letters = letter_spans(q_text)
    mapping = {}
    i = j = 0
    while i < len(p_letters) and j < len(q_letters):
        if p_letters[i][1] == q_letters[j][1]:
            mapping[p_letters[i][0]] = q_letters[j][0]
            i += 1
            j += 1
        elif q_letters[j][1] == '\u0627' and q_text[q_letters[j][2]] in '\u0623\u0625\u0622':
            # Q hamza-alef with no P counterpart: skip it.
            j += 1
        else:
            return None
    if i != len(p_letters) or j != len(q_letters):
        return None
    return mapping


def grapheme_spans(text):
    """Split an ayah/word string into grapheme clusters: a base char
    plus its following combining marks. Returns [(start, end, base_char)]."""
    spans = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in DIACRITICS or unicodedata.category(ch).startswith('M'):
            # stray mark with no base: attach to previous span
            if spans:
                s, e, b = spans[-1]
                spans[-1] = (s, i + 1, b)
            i += 1
            continue
        j = i + 1
        while j < n and (text[j] in DIACRITICS or unicodedata.category(text[j]).startswith('M')):
            j += 1
        spans.append((i, j, ch))
        i = j
    return spans


def verses_of(surah):
    holder = surah['Array_Verses'][0] if isinstance(surah.get('Array_Verses'), list) else surah.get('Array_Verses')
    vs = list(holder.values()) if isinstance(holder, dict) else holder
    return sorted(vs, key=lambda v: v['id'])


def main():
    surahs = [int(x) for x in sys.argv[1:]] or list(range(1, 115))
    from quranic_phonemizer import Phonemizer
    pm = Phonemizer()
    quran = json.load(open(QURAN_JSON, encoding='utf-8'))
    os.makedirs(OUT_DIR, exist_ok=True)
    stats = {'ayahs': 0, 'colored_letters': 0, 'skipped_words': 0, 'skipped_ayahs': 0}
    for sno in surahs:
        surah = next(s for s in quran if s['Number'] == sno)
        verses = verses_of(surah)
        res = pm.analyse(str(sno))
        occ_rule = {}
        for occ in res.rule_occurrences:
            occ_rule[int(occ.id.value)] = str(occ.rule_id.value)
        cells = res.cells(spelling='source')
        # word ref -> {column list}; word ref 'S:A:W'
        word_cols = {}
        for w in cells.words:
            word_cols[int(w.word_id.value)] = w.columns
        # word_id -> ref
        word_ref = {int(w.id.value): str(w.ref) for w in res.words}
        # letter index (among letter-columns) per column id, per word
        out_ayahs = {}
        # Group engine words into quran.json words per ayah. The mushaf
        # sometimes joins two words the engine splits (e.g. «لَّوْمَا»
        # in 15:7 is one quran word but two engine words «لَّوْ» +
        # «مَا»); greedy base-letter matching merges them back, so the
        # whole ayah colors instead of being skipped. A group is joined
        # with a space so the engine's char ids still line up.
        words_by_ayah = {}
        for w in res.words:
            m = re.match(r'(\d+):(\d+):(\d+)', str(w.ref))
            if not m:
                continue
            words_by_ayah.setdefault(int(m.group(2)), []).append(w)
        for ano, ewords in sorted(words_by_ayah.items()):
            verse = next((v for v in verses if v['id'] == ano), None)
            if verse is None:
                continue
            q_words = verse['ar'].split(' ')
            groups = []  # (quran word index, [engine words])
            qi = 0
            acc, acc_letters = [], ''
            for w in ewords:
                acc.append(w)
                acc_letters += base_letters(str(w.text))
                if qi < len(q_words) and acc_letters == base_letters(q_words[qi]):
                    groups.append((qi, acc))
                    qi += 1
                    acc, acc_letters = [], ''
            if acc or qi != len(q_words):
                # Greedy match failed for this ayah — fall back to the
                # old 1:1-by-index behavior (skips counted as before).
                for w in ewords[len(q_words):]:
                    stats['skipped_words'] += 1
                groups = [(i, [w]) for i, w in enumerate(ewords[:len(q_words)])]
            for q_idx, gwords in groups:
                wno = q_idx + 1
                ref = f'{sno}:{ano}:{wno}'
                q_word = q_words[q_idx]
                cols = [c for w in gwords for c in word_cols.get(int(w.id.value), [])]
                # Base-letter alignment for this word (phonemizer text vs
                # quran.json text). Span sequences must match 1:1; tatweel
                # counts as a diacritic so 'مَـٰ' and 'مَٰ' align.
                p_word_text = ' '.join(str(w.text) for w in gwords)
                p_spans = grapheme_spans(p_word_text)
                q_spans = grapheme_spans(q_word)
                span_map = align_spans(p_word_text, q_word)
                if span_map is None:
                    stats['skipped_words'] += 1
                    continue
                # char offset of this word's first source char in the surah text
                col_char_ids = [int(x.value) for c in cols for x in c.source_character_ids]
                if not col_char_ids:
                    continue
                p_word_start = min(col_char_ids)
                # char offset of this word inside the ayah text
                word_offset = 0
                for qw in q_words[:wno - 1]:
                    word_offset += len(qw) + 1
                # collect rule categories per quran span index
                per_span = {}
                for col in cols:
                    if not col.rule_occurrence_ids:
                        continue
                    ids = [int(x.value) for x in col.source_character_ids]
                    if not ids:
                        continue
                    p_off = ids[0] - p_word_start
                    # span of P containing p_off
                    si = None
                    for idx, (s, e, _b) in enumerate(p_spans):
                        if s <= p_off < e:
                            si = idx
                            break
                    if si is None or si not in span_map:
                        continue
                    qsi = span_map[si]
                    for oid in col.rule_occurrence_ids:
                        rid = occ_rule.get(int(oid.value))
                        cat = CATEGORY_OF_RULE.get(rid)
                        if cat:
                            per_span.setdefault(qsi, set()).add(cat)
                ayah_runs = out_ayahs.setdefault(str(ano), {})
                for si, cats in per_span.items():
                    cat = sorted(cats, key=lambda c: PRIORITY.index(c))[0]
                    s, e, _ = q_spans[si]
                    ayah_runs[word_offset + s] = (word_offset + e, cat)
                    stats['colored_letters'] += 1
        # merge per-ayah runs into [start, end, cat] with adjacency merge
        ayahs_out = {}
        for ano, marks in out_ayahs.items():
            runs = []
            for s in sorted(marks):
                e, cat = marks[s]
                if runs and runs[-1][1] == s and runs[-1][2] == cat:
                    runs[-1][1] = e
                else:
                    runs.append([s, e, cat])
            ayahs_out[ano] = runs
            stats['ayahs'] += 1
        # sanity: all ayah indices must be BMP (== JS UTF-16 indices)
        for v in verses:
            assert max((ord(c) for c in v['ar']), default=0) < 0x10000, f'surah {sno} ayah {v["id"]} has non-BMP char'
        out = {'v': 1, 'ayahs': ayahs_out}
        path = os.path.join(OUT_DIR, f'{sno:03d}.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        print(f'surah {sno}: {len(ayahs_out)} ayahs, {sum(len(r) for r in ayahs_out.values())} runs -> {path} ({os.path.getsize(path)} B)', flush=True)
    print('STATS:', json.dumps(stats))


if __name__ == '__main__':
    main()
