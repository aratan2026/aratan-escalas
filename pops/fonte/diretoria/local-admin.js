// Localização do condomínio, cadastrada à distância (sem precisar estar no local):
// 1) buscar pelo endereço ou nome (OpenStreetMap/Nominatim, gratuito, sem chave);
// 2) colar link do Google Maps ou coordenadas (o link curto do celular não traz coordenadas: aí usamos o texto que vem junto);
// 3) tocar no mapa ou arrastar o marcador para acertar o ponto exato.
import L from 'leaflet';
import leafletCss from 'leaflet/dist/leaflet.css';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let cssPronto = false;
function garantirCss() {
  if (cssPronto) return; cssPronto = true;
  const s = document.createElement('style');
  s.textContent = leafletCss + `
.lMapa{height:300px;border-radius:12px;margin-top:10px;border:1.5px solid var(--line);z-index:0}
.lRes{display:grid;gap:6px;margin-top:8px}.lRes button{text-align:left;background:#fff;border:1.5px solid var(--line);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;color:var(--text);cursor:pointer}
.lRes button:hover{border-color:var(--gold)}.lPasso{font-weight:700;color:var(--navy);font-size:14px;margin-top:12px}
.lOk{color:#1E6B3A;font-weight:700}.lAviso{color:var(--amber);font-weight:700}`;
  document.head.appendChild(s);
}

/** Acha coordenadas em links do Google Maps, Apple Maps, geo: ou em números colados. */
export function coordenadasDe(texto) {
  let t = String(texto || '');
  try { t = decodeURIComponent(t); } catch { /* texto com % solto */ }
  const pads = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|query|center|destination|daddr|sll)=(-?\d{1,2}\.\d+),\s*\+?(-?\d{1,3}\.\d+)/,
    /\/(?:search|place|dir)\/(?:[^/]*\/)?(-?\d{1,2}\.\d+),\s*\+?(-?\d{1,3}\.\d+)/,
    /geo:(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)/,
    /^\s*(-?\d{1,2}\.\d+)\s+(-?\d{1,3}\.\d+)\s*$/,
  ];
  for (const re of pads) {
    const m = t.match(re);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }; }
  }
  return null;
}
export const ehLinkCurto = (t) => /(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.apple\/)/i.test(t);
/** Texto que vem junto do link ao compartilhar pelo app do Maps (nome e endereço). */
export const textoSemLinks = (t) => String(t || '').replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
/** Nome do lugar dentro de um link longo do Google Maps (/maps/place/Nome+do+Lugar/...). */
export function lugarDoLink(t) {
  const m = String(t || '').match(/\/maps\/place\/([^/@?]+)/);
  if (!m) return '';
  try { return decodeURIComponent(m[1].replace(/\+/g, ' ')).trim(); } catch { return ''; }
}

async function nominatim(q) {
  const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=0&limit=6&countrycodes=br&accept-language=pt-BR&q=' + encodeURIComponent(q);
  const r = await fetch(u, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('nominatim ' + r.status);
  return (await r.json()).map((x) => ({ nome: x.display_name, lat: Number(x.lat), lng: Number(x.lon), tipo: x.addresstype || x.type || '' }));
}
// Photon (Komoot): mesma base do OpenStreetMap, mas acha nomes de lugares (hotéis, prédios) com mais tolerância.
async function photon(q) {
  const u = 'https://photon.komoot.io/api/?limit=6&lat=-15.8&lon=-47.9&q=' + encodeURIComponent(q);
  const r = await fetch(u);
  if (!r.ok) throw new Error('photon ' + r.status);
  return ((await r.json()).features || []).filter((f) => !f.properties.countrycode || f.properties.countrycode === 'BR').map((f) => {
    const p = f.properties;
    const nome = [p.name, [p.street, p.housenumber].filter(Boolean).join(', '), p.district, p.city || p.county, p.state].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    return { nome, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], tipo: p.osm_value || '' };
  });
}
const arred = (a) => ({ ...a, lat: Number(a.lat.toFixed(6)), lng: Number(a.lng.toFixed(6)) });

/** Busca o lugar em duas bases gratuitas; se não achar o nome, acha ao menos a rua/bairro/cidade (aproximado). */
export async function buscarEndereco(q) {
  const [a, b] = await Promise.allSettled([nominatim(q), photon(q)]);
  if (a.status === 'rejected' && b.status === 'rejected') throw new Error('busca indisponível');
  const todos = [...(a.value || []), ...(b.value || [])].map(arred);
  const unicos = todos.filter((x, i) => todos.findIndex((y) => Math.abs(y.lat - x.lat) < 0.0005 && Math.abs(y.lng - x.lng) < 0.0005) === i);
  if (unicos.length) return { achados: unicos.slice(0, 6), aproximado: '' };
  // Nada com o texto todo: tira palavras do começo (o nome do lugar) até achar a rua/bairro/cidade.
  const palavras = q.split(/[\s,]+/).filter(Boolean);
  for (let i = 1; i < palavras.length && i <= 4; i++) {
    const resto = palavras.slice(i).join(' ');
    if (resto.length < 3) break;
    const [c, d] = await Promise.allSettled([nominatim(resto), photon(resto)]);
    const r = [...(c.value || []), ...(d.value || [])].map(arred);
    if (r.length) return { achados: r.slice(0, 4), aproximado: resto };
  }
  return { achados: [], aproximado: '' };
}

export function cartaoLocal(condo) {
  const tem = condo.latitude != null;
  return `<section class="card"><div class="kicker">Condomínio</div><h3>${esc(condo.nome)}</h3><div class="dLocal" id="loc-${condo.id}">
      <div class="muted">${tem ? `${ic('local')}Localização cadastrada (${condo.latitude.toFixed(5)}, ${condo.longitude.toFixed(5)} · raio de ${condo.raio_m || 300} m)` : ic('alerta') + 'Sem localização: o app não reconhece este condomínio pelo GPS e ninguém consegue registrar ponto aqui.'}</div>
      <details${tem ? '' : ' open'}><summary class="dLink">${tem ? 'Alterar localização' : 'Cadastrar localização'}</summary>
        <div class="lPasso">1. Busque pelo nome do lugar ou pelo endereço</div>
        <form class="conv-f lBuscaF"><input class="lBusca" placeholder="Nome do lugar ou endereço, com a cidade (ex.: Brumar Inn, Angra dos Reis)" value="${esc(condo.endereco || '')}"><button class="ghost" type="submit">Buscar</button></form>
        <div class="lRes"></div>
        <div class="lPasso">ou cole o link do Google Maps / as coordenadas</div>
        <div class="conv-f"><input class="lLink" placeholder="Link do Google Maps ou -7.1195, -34.8450"></div>
        <div class="lPasso">2. Confira no mapa: toque no ponto certo ou arraste o marcador</div>
        <div class="lMapa"></div>
        <div class="conv-f" style="align-items:center">
          <label class="muted" style="display:flex;align-items:center;gap:6px">Raio <input class="lRaio" type="number" min="50" max="3000" step="50" value="${condo.raio_m || 300}" style="width:90px;min-width:0"> m</label>
          <button class="primary lSalvar" type="button">Salvar localização</button>
          <button class="ghost lGps" type="button" style="font-size:13px">Estou no local: usar minha localização</button></div>
        <div class="lMsg muted"></div></details></div></section>`;
}

export function ligarLocal(raiz, sb, condo, aoSalvar) {
  const box = raiz.querySelector(`#loc-${condo.id}`); if (!box) return;
  garantirCss();
  const msg = box.querySelector('.lMsg'), res = box.querySelector('.lRes'), det = box.querySelector('details');
  const raioInput = box.querySelector('.lRaio');
  let coord = condo.latitude != null ? { lat: condo.latitude, lng: condo.longitude } : null;
  let mapa = null, marca = null, circ = null;
  const dizer = (h) => { msg.innerHTML = h; };

  const desenhar = (centralizar) => {
    if (!mapa) return;
    const raio = Number(raioInput.value) || 300;
    if (!coord) return;
    const p = [coord.lat, coord.lng];
    if (!marca) {
      marca = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: '<div style="font-size:32px;line-height:32px;transform:translate(-50%,-100%)">📍</div>', iconSize: [0, 0] }) }).addTo(mapa);
      marca.on('dragend', () => { const q = marca.getLatLng(); definir({ lat: q.lat, lng: q.lng }, 'Ponto ajustado no mapa.', false); });
      circ = L.circle(p, { radius: raio, color: '#BF9349', weight: 2, fillOpacity: 0.12 }).addTo(mapa);
    } else { marca.setLatLng(p); circ.setLatLng(p); }
    circ.setRadius(raio);
    if (centralizar) mapa.setView(p, 17);
  };
  const definir = (c, texto, centralizar = true) => {
    coord = { lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) };
    desenhar(centralizar);
    dizer(`<span class="lOk">${esc(texto)}</span> Coordenadas: ${coord.lat}, ${coord.lng}. Confira no mapa e toque em <b>Salvar localização</b>.`);
  };
  const abrirMapa = () => {
    if (mapa) { mapa.invalidateSize(); return; }
    const el = box.querySelector('.lMapa');
    mapa = L.map(el, { zoomControl: true, attributionControl: true }).setView(coord ? [coord.lat, coord.lng] : [-14.2, -51.9], coord ? 17 : 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
    mapa.on('click', (e) => definir({ lat: e.latlng.lat, lng: e.latlng.lng }, 'Ponto marcado no mapa.', false));
    desenhar(false);
    setTimeout(() => mapa.invalidateSize(), 50);
  };
  if (det.open) setTimeout(abrirMapa, 0);
  det.addEventListener('toggle', () => { if (det.open) setTimeout(abrirMapa, 0); });
  raioInput.oninput = () => desenhar(false);

  const buscar = async (q, origem) => {
    q = q.trim(); if (q.length < 3) { dizer('Escreva o endereço ou o nome do condomínio.'); return; }
    res.innerHTML = '<div class="muted">Buscando…</div>';
    try {
      const { achados, aproximado } = await buscarEndereco(q);
      if (!achados.length) { res.innerHTML = ''; abrirMapa(); dizer(`<span class="lAviso">Não encontrei "${esc(q)}" nos mapas gratuitos.</span> Escreva a cidade junto (ex.: Brumar Inn, Angra dos Reis) ou a rua, e depois toque no ponto certo do mapa.`); return; }
      if (aproximado) {
        abrirMapa();
        const a = achados[0];
        mapa.setView([a.lat, a.lng], /^(city|town|municipality|administrative|county|state)$/.test(a.tipo) ? 14 : 16);
        res.innerHTML = `<div class="muted">Mais perto que achei de "${esc(aproximado)}":</div>` + achados.map((x, i) => `<button type="button" data-i="${i}">${ic('busca')}${esc(x.nome)}</button>`).join('');
        res.querySelectorAll('button').forEach((b) => { b.onclick = () => { const x = achados[Number(b.dataset.i)]; mapa.setView([x.lat, x.lng], 16); dizer('Mapa levado para lá. <b>Toque no ponto exato do condomínio</b> e depois em Salvar localização.'); }; });
        dizer(`<span class="lAviso">Os mapas gratuitos não têm o nome "${esc(q.replace(aproximado, '').trim() || q)}" cadastrado.</span> Levei o mapa para <b>${esc(a.nome)}</b>. Aproxime e <b>toque no ponto exato do condomínio</b>, depois em Salvar localização.`);
        return;
      }
      res.innerHTML = (origem ? `<div class="muted">${esc(origem)}</div>` : '') + achados.map((a, i) => `<button type="button" data-i="${i}">${ic('local')}${esc(a.nome)}</button>`).join('');
      res.querySelectorAll('button').forEach((b) => { b.onclick = () => { const a = achados[Number(b.dataset.i)]; res.innerHTML = ''; abrirMapa(); definir(a, 'Lugar encontrado.'); }; });
      if (achados.length === 1) res.querySelector('button').click();
      else dizer('Escolha o lugar certo na lista.');
    } catch (e) { res.innerHTML = ''; dizer(`<span class="lAviso">A busca de endereço não respondeu agora (${esc(e.message)}).</span> Tente de novo em alguns segundos, cole as coordenadas ou toque no mapa.`); }
  };
  box.querySelector('.lBuscaF').onsubmit = (e) => { e.preventDefault(); buscar(box.querySelector('.lBusca').value); };

  box.querySelector('.lLink').oninput = (e) => {
    const v = e.target.value; if (!v.trim()) { dizer(''); return; }
    const c = coordenadasDe(v);
    if (c) { abrirMapa(); definir(c, 'Coordenadas lidas do que você colou.'); return; }
    const resto = textoSemLinks(v), lugar = lugarDoLink(v);
    if (lugar || (resto.length >= 6 && !/^[\d\s.,-]+$/.test(resto))) {
      const q = lugar || resto;
      box.querySelector('.lBusca').value = q;
      buscar(q, ehLinkCurto(v) ? 'O link curto do celular não traz as coordenadas, então busquei pelo nome/endereço que veio junto:' : 'Busquei pelo lugar do link:');
      return;
    }
    if (ehLinkCurto(v)) {
      dizer('<span class="lAviso">Esse é o link curto do celular (maps.app.goo.gl) e ele não traz as coordenadas.</span> Faça de um destes jeitos: digite o endereço no passo 1 e toque em Buscar; ou, no app do Google Maps, toque e segure em cima do condomínio até aparecer o alfinete vermelho, copie os números que aparecem na barra de pesquisa (ex.: -7.1195, -34.8450) e cole aqui; ou toque no ponto certo do mapa abaixo.');
      abrirMapa();
      return;
    }
    dizer('<span class="lAviso">Não achei coordenadas nesse texto.</span> Digite o endereço no passo 1, cole os números da localização (ex.: -7.1195, -34.8450) ou toque no mapa.');
  };

  box.querySelector('.lGps').onclick = () => {
    if (!navigator.geolocation) { dizer('Este aparelho não informa a localização.'); return; }
    dizer('Buscando sua localização…');
    navigator.geolocation.getCurrentPosition((p) => { abrirMapa(); definir({ lat: p.coords.latitude, lng: p.coords.longitude }, `Localização capturada (precisão de ${Math.round(p.coords.accuracy)} m).`); },
      () => dizer('Não consegui a localização. Use a busca por endereço ou toque no mapa.'), { enableHighAccuracy: true, timeout: 15000 });
  };

  box.querySelector('.lSalvar').onclick = async () => {
    const raio = Math.max(50, Math.min(3000, Number(raioInput.value) || 300));
    if (!coord) { dizer('<span class="lAviso">Falta o ponto.</span> Busque o endereço, cole as coordenadas ou toque no mapa antes de salvar.'); return; }
    const upd = { raio_m: raio, latitude: coord.lat, longitude: coord.lng };
    const end = box.querySelector('.lBusca').value.trim();
    if (end && !coordenadasDe(end)) upd.endereco = end;
    const b = box.querySelector('.lSalvar'); b.disabled = true; b.textContent = 'Salvando…';
    const { error } = await sb.from('condominios').update(upd).eq('id', condo.id);
    b.disabled = false; b.textContent = 'Salvar localização';
    if (error) { dizer('Erro ao salvar: ' + esc(error.message)); return; }
    aoSalvar();
  };
}
