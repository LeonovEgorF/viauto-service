"""One-off: split the approved design CSS (design/index.html) into CSS Modules."""
import re, pathlib
src = pathlib.Path('/workspace/viauto-project/design/index.html').read_text()
css = re.search(r'<style>(.*?)</style>', src, re.S).group(1)
css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)

def parse(block):
    out, i = [], 0
    while True:
        j = block.find('{', i)
        if j < 0: break
        head = block[i:j].strip()
        if head.startswith('@media'):
            depth, k = 1, j + 1
            while depth:
                if block[k] == '{': depth += 1
                elif block[k] == '}': depth -= 1
                k += 1
            out.append((head, parse(block[j+1:k-1])))
            i = k
        else:
            k = block.find('}', j)
            out.append((head, block[j+1:k].strip()))
            i = k + 1
    return out

GLOBAL = {'*', 'html', 'body', 'a', ':root'}
ELEM = ['header', 'nav', 'h1', 'section', 'footer', 'table']
HDR = re.compile(r'\.(hdr|logo|phone|btn-ghost|icon-btn|header|nav)\b')
FTR = re.compile(r'\.(footer|ft|resched|legal|brand)\b')

def fix(sel):
    sel = sel.strip()
    if re.match(r'^(th|td)\b', sel): sel = '.table ' + sel
    sel = re.sub(r'(^|[\s>,])(' + '|'.join(ELEM) + r')(?=$|[\s.:>{])', r'\1.\2', sel)
    return sel

def route(sel):
    if HDR.search(sel): return 'header'
    if FTR.search(sel): return 'footer'
    return 'home'

buckets = {k: [] for k in ('header', 'footer', 'home')}
UTIL = ('.only-m', '.only-d', 'span.only-m', 'br.only-m', 'span.only-d', 'svg.i', '.i')

def emit(rules, media=None):
    per = {k: [] for k in buckets}
    for head, body in rules:
        if isinstance(body, list):
            flush(per, media); per = {k: [] for k in buckets}
            emit(body, head); continue
        sels = [s.strip() for s in head.split(',')]
        keep = [s for s in sels if s not in GLOBAL]
        if not keep: continue
        groups = {}
        for s in keep:
            fs = fix(s)
            targets = buckets.keys() if fs in UTIL else [route(fs)]
            for t in targets: groups.setdefault(t, []).append(fs)
        for t, ss in groups.items():
            per[t].append(','.join(ss) + '{' + body + '}')
    flush(per, media)

def flush(per, media):
    for t, lines in per.items():
        if not lines: continue
        if media: buckets[t].append(media + '{\n  ' + '\n  '.join(lines) + '\n}')
        else: buckets[t].extend(lines)

emit(parse(css))
base = pathlib.Path('/workspace/viauto-project/web/src')
dest = {'header': base/'components/Header.module.css', 'footer': base/'components/Footer.module.css', 'home': base/'app/page.module.css'}
for t, p in dest.items():
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text('/* Сгенерировано из design/index.html (утверждённый вариант A), правится вручную дальше */\n' + '\n'.join(buckets[t]) + '\n')
    print(t, len(buckets[t]))
