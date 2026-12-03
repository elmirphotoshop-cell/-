#!/usr/bin/env python3
"""Собирает src/ в один самостоятельный index.html (без внешних файлов и CDN)."""
import base64, re, urllib.request, pathlib, sys
root = pathlib.Path(__file__).parent
src = root / 'src'
b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()

html = (src / 'index.html').read_text(encoding='utf-8')

# --- шрифт Lobster внутрь (base64 woff2), берём из кэша fonts/ или скачиваем ---
fontcss_path = root / 'fonts' / 'lobster.css'
if fontcss_path.exists():
    fontcss = fontcss_path.read_text(encoding='utf-8')
else:
    req = urllib.request.Request('https://fonts.googleapis.com/css2?family=Lobster&display=swap',
                                 headers={'User-Agent': 'Mozilla/5.0 Chrome/120 Safari/537.36'})
    fontcss = urllib.request.urlopen(req).read().decode()
def inline_font(m):
    url = m.group(1)
    fp = root / 'fonts' / url.rsplit('/', 1)[-1]
    data = fp.read_bytes() if fp.exists() else urllib.request.urlopen(url).read()
    return 'url(data:font/woff2;base64,' + base64.b64encode(data).decode() + ')'
fontcss = re.sub(r'url\((https://[^)]+\.woff2)\)', inline_font, fontcss)
html = re.sub(r'<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*', '', html)
html = html.replace('<style>', '<style>\n' + fontcss + '\n', 1)

# --- фото в рамках ---
for name in ('p1', 'p2'):
    html = html.replace(f'src="photos/{name}.jpg"', f'src="data:image/jpeg;base64,{b64(src / "photos" / (name + ".jpg"))}"')

# --- скрипты внутрь ---
def safe(js): return js.replace('</script', '<\\/script')
three = safe((src / 'vendor' / 'three.cjs.js').read_text(encoding='utf-8'))
html = html.replace('<script src="vendor/three.cjs.js"></script>', '<script>\n' + three + '\n</script>')
html = html.replace('<script src="assets.js"></script>', '<script>\n' + safe((src / 'assets.js').read_text(encoding='utf-8')) + '\n</script>')

# --- музыка: mp3 лежит внутри файла, превращается в blob при загрузке ---
mp3 = b64(src / 'music.mp3')
loader = ("<script>\n(function(){var b=atob('" + mp3 + "'),n=b.length,u=new Uint8Array(n);"
          "for(var i=0;i<n;i++)u[i]=b.charCodeAt(i);"
          "var a=document.getElementById('music');a.src=URL.createObjectURL(new Blob([u],{type:'audio/mpeg'}));})();\n</script>\n")
html = html.replace('<script src="main.js"></script>', loader + '<script>\n' + safe((src / 'main.js').read_text(encoding='utf-8')) + '\n</script>')
html = html.replace('<audio id="music" src="music.mp3" preload="auto" autoplay loop></audio>', '<audio id="music" preload="auto" loop></audio>')

# --- проверка: внешних зависимостей не осталось ---
left = re.findall(r'(?:src|href)="(?!data:|#)[^"]+"', html)
assert not left, left
assert 'music.mp3' not in html and 'photos/' not in html
(root / 'index.html').write_text(html, encoding='utf-8')
print('index.html:', round(len(html.encode()) / 1e6, 2), 'MB')
