# Gera pops/index.html (arquivo único) a partir de template.html, regras.js e pops.json.
# Uso: python3 pops/fonte/build.py
import json, base64, os
d = os.path.dirname(os.path.abspath(__file__)) + '/'
b64 = lambda f: base64.b64encode(open(d + f, 'rb').read()).decode()
h = open(d + 'template.html', encoding='utf-8').read()
pops = json.load(open(d + 'pops.json', encoding='utf-8'))
h = (h.replace('__LATO_R__', b64('lato-Regular.woff2')).replace('__LATO_B__', b64('lato-Bold.woff2'))
      .replace('__LATO_K__', b64('lato-Black.woff2')).replace('__LOGO__', b64('logo.jpg'))
      .replace('__POPS__', json.dumps(pops, ensure_ascii=False)).replace('__REGRAS__', open(d + 'regras.js', encoding='utf-8').read())
      .replace('__JARVIS_POPS__', open(d + 'jarvis-pops.js', encoding='utf-8').read())
      .replace('__JARVIS__', open(d + '../../jarvis/jarvis.js', encoding='utf-8').read()))
open(d + '../index.html', 'w', encoding='utf-8').write(h)
print('pops/index.html:', len(h), 'bytes')
