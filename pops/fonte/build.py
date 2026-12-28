# Gera pops/index.html (arquivo único) a partir de template.html e regras.js.
# O texto dos POPs NÃO entra na página: fica só no banco (diretoria/supabase-pops-textos.sql), porque a página e o repositório são públicos.
# Uso: python3 pops/fonte/build.py
import base64, os, json, hashlib, datetime
d = os.path.dirname(os.path.abspath(__file__)) + '/'
b64 = lambda f: base64.b64encode(open(d + f, 'rb').read()).decode()
# Supabase do app de POPs (projeto "Aratan Pops"): URL e chave PUBLICÁVEL, feitas para ficar no navegador. Nunca coloque a service_role aqui.
SB_URL = 'https://trnifuwkcrftwugjoprn.supabase.co'
SB_KEY = open(d + 'diretoria/chave-publicavel.txt').read().strip()
h = open(d + 'template.html', encoding='utf-8').read()
h = (h.replace('__LATO_R__', b64('lato-Regular.woff2')).replace('__LATO_B__', b64('lato-Bold.woff2'))
      .replace('__LATO_K__', b64('lato-Black.woff2')).replace('__LOGO__', b64('logo.jpg'))
      .replace('__REGRAS__', open(d + 'regras.js', encoding='utf-8').read())
      .replace('__CONV__', open(d + 'acesso.js', encoding='utf-8').read() + open(d + 'diretoria/conv.js', encoding='utf-8').read().replace('__SB_URL__', SB_URL).replace('__SB_KEY__', SB_KEY))
      .replace('__ICONES__', open(d + 'icones.svg', encoding='utf-8').read())
      .replace('__INSTALAR__', open(d + 'instalar.js', encoding='utf-8').read())
      .replace('__PONTO__', open(d + 'relogio.js', encoding='utf-8').read() + open(d + 'frases.js', encoding='utf-8').read() + open(d + 'fila.js', encoding='utf-8').read() + open(d + 'biometria.js', encoding='utf-8').read() + open(d + 'localizacao.js', encoding='utf-8').read() + open(d + 'ponto.js', encoding='utf-8').read() + open(d + 'leitura.js', encoding='utf-8').read() + open(d + 'estudo.js', encoding='utf-8').read() + open(d + 'prova.js', encoding='utf-8').read() + open(d + 'prof.js', encoding='utf-8').read())
      .replace('__DIR_LOADER__', open(d + 'diretoria/loader.js', encoding='utf-8').read().replace('__DIR_VER__', __import__('hashlib').sha1(open(d + '../diretoria.js','rb').read()).hexdigest()[:10]))
      .replace('__JARVIS_POPS__', open(d + 'jarvis-pops.js', encoding='utf-8').read())
      .replace('__JARVIS__', open(d + '../../jarvis/jarvis.js', encoding='utf-8').read()))
h = h.replace('__ATUALIZAR__', open(d + 'atualizar.js', encoding='utf-8').read())
# Versão = conteúdo da página. versao.json é o que o app aberto consulta para saber se precisa se atualizar. A data só muda quando a página muda.
v = hashlib.sha1(h.encode()).hexdigest()[:12]
try: ver = json.load(open(d + '../versao.json', encoding='utf-8'))
except (OSError, ValueError): ver = {}
if ver.get('v') != v:
    ver = {'v': v, 'em': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).strftime('%d/%m/%Y, %H:%M')}
    json.dump(ver, open(d + '../versao.json', 'w', encoding='utf-8'))
h = h.replace('__VERSAO__', v).replace('__VERSAO_EM__', ver['em'])
open(d + '../ponto-fila.js', 'w', encoding='utf-8').write(open(d + 'fila.js', encoding='utf-8').read())  # para o service worker
open(d + '../index.html', 'w', encoding='utf-8').write(h)
print('pops/index.html:', len(h), 'bytes')
