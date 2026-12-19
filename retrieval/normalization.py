"""Conservative matching. Keep display names and original evidence untouched."""
import re
import unicodedata


def normalize(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    text = re.sub(r"['’]s\b", "", text)
    return " ".join(re.findall(r"[^\W_]+", text))


def mentioned(text, name):
    return bool(name) and f" {name} " in f" {text} "


def identifiers(text):
    # PU-317, PU–317 and PU 317 refer to the same code. Preserve the digits.
    return {a + "-" + b for a, b in re.findall(r"\b([a-z]{1,8}) ?(\d{2,})\b", normalize(text))
            if a not in {"at", "in", "on", "of", "for", "to", "from", "by"}}


def combine_org_words(g, text):
    # Addresses often omit spaces. Match only complete consecutive words.
    names = {normalize(d["name"]) for _, d in g.nodes(data=True) if d["kind"] == "Organization"}
    words = text.split()
    out = []
    while words:
        for size in (3, 2, 1):
            phrase = "".join(words[:size])
            if size == 1 or phrase in names:
                out.append(phrase)
                del words[:size]
                break
    return " ".join(out)


def matching(g, kind, question):
    """Prefer the longest product name. 'Common sage' must not match plain 'sage'."""
    names = {n: normalize(d["name"]) for n, d in g.nodes(data=True)
             if d["kind"] == kind}
    hits = {n: name for n, name in names.items()
            if mentioned(question, name) or
            (kind == "Organization" and mentioned(question, normalize(n.split(".")[0])))}
    return [n for n, name in hits.items()
            if not any(name != other and mentioned(other, name) for other in hits.values())]
