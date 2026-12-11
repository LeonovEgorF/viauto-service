"""Разовый перенос CSS из утверждённых макетов в CSS Module.
usage: css-to-module.py <file.css|file.html> <out.module.css>
Глобальные правила (*, html, body, a, :root) и шапка/подвал отбрасываются."""
import re, sys, pathlib
src = pathlib.Path(sys.argv[1]).read_text()
m = re.search(r'<style>(.*?)</style>', src, re.S)
css = re.sub(r'/\*.*?\*/', '', m.group(1) if m else src, flags=re.S)

def parse(block):
    out, i = [], 0
    while True:
        j = block.find('{', i)
        if j < 0: break
        head = block[i:j].strip()
        if head.startswith('@'):
            depth, k = 1, j + 1
            while depth:
                depth += {'{': 1, '}': -1}.get(block[k], 0); k += 1
            out.append((head, parse(block[j+1:k-1]))); i = k
        else:
            k = block.find('}', j); out.append((head, block[j+1:k].strip())); i = k + 1
    return out

GLOBAL = {'*', 'html', 'body', 'a', ':root', 'button', 'button,input', 'input'}
DROP = re.compile(r'(^|[\s,>])(header|footer|nav)\b|\.(hdr|logo|phone|btn-ghost|icon-btn|ft|resched|legal|wrap)\b')
ELEM = ['h1', 'section', 'table']

def fix(sel):
    if re.match(r'^(th|td)\b', sel): sel = '.table ' + sel
    return re.sub(r'(^|[\s>,])(' + '|'.join(ELEM) + r')(?=$|[\s.:>{])', r'\1.\2', sel)

def emit(rules, indent=''):
    out = []
    for head, body in rules:
        if isinstance(body, list):
            inner = emit(body, '  ')
            if inner: out.append(head + '{\n' + '\n'.join(inner) + '\n}')
            continue
        sels = [fix(s.strip()) for s in head.split(',') if s.strip() not in GLOBAL and not DROP.search(s.strip())]
        sels = [s for s in sels if '.' in s]
        if sels: out.append(indent + ','.join(sels) + '{' + body + '}')
    return out

pathlib.Path(sys.argv[2]).parent.mkdir(parents=True, exist_ok=True)
pathlib.Path(sys.argv[2]).write_text('/* Перенесено из ' + pathlib.Path(sys.argv[1]).name + ' (утверждённый вариант A) */\n' + '\n'.join(emit(parse(css))) + '\n')
