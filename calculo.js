// Regras de dinheiro, sem nada de tela. Valores sempre em centavos; meses como 'AAAA-MM'; datas como 'AAAA-MM-DD'.
const Calc = (() => {
  const p2 = n => String(n).padStart(2, '0');
  const mi = m => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1;
  const ms = i => Math.floor(i / 12) + '-' + p2(i % 12 + 1);
  const soma = (m, n) => ms(mi(m) + n);
  const dias = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  const data = (m, d) => m + '-' + p2(Math.min(d, dias(m)));
  const diaMes = data;
  const hoje = (d = new Date()) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());

  // T = { contas, movs, ajustes }, cada um um objeto por id
  const fim = r => r.tipo === 'parcela' ? [soma(r.ini, (r.n || 1) - (r.pn || 1)), r.fim].filter(Boolean).sort()[0] : r.fim || null;
  const ocorre = (r, m) => { const f = fim(r), d = mi(m) - mi(r.ini); return d >= 0 && (!f || m <= f) && d % (r.cada || 1) === 0; };
  const base = (r, m) => { let v = r.vals[0]?.v || 0; for (const x of r.vals) if (x.de <= m) v = x.v; return v; };
  const pago = (T, r, m) => T.movs['p-' + r.id + '-' + m];
  const ultimos = (T, r, m, n) => Object.values(T.movs).filter(x => x.rec === r.id && !x.pula && x.comp < m).sort((a, b) => a.comp < b.comp ? 1 : -1).slice(0, n);
  // conta variável: média dos 3 últimos pagamentos; sem histórico, o valor informado
  const esperado = (T, r, m) => { if (r.tipo !== 'variavel') return base(r, m); const u = ultimos(T, r, m, 3); return u.length ? Math.round(u.reduce((a, x) => a + x.valor, 0) / u.length) : base(r, m); };
  const cartao = (T, id) => id && T.contas[id]?.tipo === 'cartao' ? T.contas[id] : null;
  // vale: saldo à parte (cartão iFood, refeição). Nunca entra no dinheiro da conta
  const vale = (T, id) => id && T.contas[id]?.tipo === 'vale' ? T.contas[id] : null;
  // o lançamento mexe no dinheiro da conta? Não mexe: compra no cartão, uso do vale, entrada que ainda não caiu
  const noCaixa = (T, x) => !x.pula && !x.esp && !x.fora && (x.rec ? !vale(T, x.rec) : !cartao(T, x.via) && !vale(T, x.via));
  // compra devolvida custa só o que não voltou
  const volta = (T, x) => T.movs['r-' + x.id]?.valor || 0;
  const liq = (T, x) => Math.max(0, x.valor - volta(T, x));
  const esperaVolta = (T, x) => !x.ent && x.dev && !T.movs['r-' + x.id] ? x.dev : 0;
  // mês em que vence a fatura que recebe uma compra feita na data d
  const fatura = (c, d) => soma(d.slice(0, 7), (+d.slice(8) <= Math.min(c.fecha, dias(d.slice(0, 7))) ? 0 : 1) + (c.dia > c.fecha ? 0 : 1));
  const mesDe = (T, x) => { if (x.rec) return x.comp; const c = cartao(T, x.via); return c ? fatura(c, x.data) : x.data.slice(0, 7); };
  const mensal = (r, m) => base(r, m) / (r.cada || 1);

  function itensCartao(T, c, m) {
    const r = [];
    for (const x of Object.values(T.movs)) if (!x.rec && !x.pula && x.via === c.id && fatura(c, x.data) === m) r.push({ nome: x.reem ? 'Reembolso ' + (x.desc || '') : x.desc, cat: x.cat, v: x.ent ? -x.valor : x.valor, data: x.data, mov: x });
    for (const q of Object.values(T.contas)) if (q.via === c.id && q.tipo !== 'renda' && q.tipo !== 'cartao')
      for (let k = -2; k <= 0; k++) { const o = soma(m, k); if (!ocorre(q, o)) continue; const d = data(o, q.dia); if (fatura(c, d) === m) r.push({ nome: q.nome, cat: q.cat, v: base(q, o), data: d, conta: q }); }
    return r.sort((a, b) => a.data < b.data ? -1 : 1);
  }

  // Tudo o que entra e sai do bolso no mês
  function resumo(T, m) {
    const R = { ent: 0, sai: 0, pago: 0, falta: 0, solto: 0, cats: {}, linhas: [], soltos: [] };
    const cat = (c, v) => { R.cats[c] = (R.cats[c] || 0) + v; };
    for (const r of Object.values(T.contas)) {
      if (r.tipo === 'vale') continue;
      const p = pago(T, r, m), noCartao = cartao(T, r.via) && r.tipo !== 'cartao' && r.tipo !== 'renda';
      if (noCartao) continue;
      const itens = r.tipo === 'cartao' ? itensCartao(T, r, m) : null;
      if (!ocorre(r, m) && !p && !itens?.length) continue;
      const lanc = itens ? itens.reduce((a, x) => a + x.v, 0) : 0;
      const prev = itens ? Math.max(0, lanc, ocorre(r, m) ? base(r, m) : 0) : esperado(T, r, m);
      const v = p ? (p.pula ? 0 : p.valor) : prev;
      R.linhas.push({ r, p, v, prev, itens, lanc, data: data(m, r.dia) });
      if (r.tipo === 'renda') { R.ent += v; continue; }
      R.sai += v; if (p) R.pago += v; else R.falta += v;
      if (p?.pula) continue;
      if (itens) { itens.forEach(x => cat(x.cat, x.v)); if (v !== lanc) cat('cartao', v - lanc); } else cat(r.cat, v);
    }
    for (const x of Object.values(T.movs)) {
      if (x.rec) { if (!T.contas[x.rec] && x.comp === m && !x.pula) { x.ent ? R.ent += x.valor : (R.sai += x.valor, R.pago += x.valor, cat(x.cat, x.valor)); } continue; }
      if (x.pula || x.esp || x.fora || vale(T, x.via) || mesDe(T, x) !== m) continue;
      R.soltos.push(x);
      if (x.reem) { if (!cartao(T, x.via)) { R.sai -= x.valor; R.solto -= x.valor; cat(x.cat, -x.valor); } }
      else if (x.ent) R.ent += x.valor;
      else if (!cartao(T, x.via)) { R.sai += x.valor; R.solto += x.valor; cat(x.cat, x.valor); }
    }
    R.linhas.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.r.nome.localeCompare(b.r.nome));
    R.soltos.sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : b.ts - a.ts);
    const g = T.ajustes.guardar?.v || 0;
    R.guardar = g; R.sobra = R.ent - R.sai; R.livre = R.sobra - g;
    return R;
  }

  // Quanto a pessoa gastou no mês, pela data da compra (cartão incluído). Contas ainda não pagas entram como previstas.
  function consumo(T, m) {
    // itens: o que compõe cada categoria, uma entrada por conta (pelo id) ou por descrição de gasto avulso
    const R = { tot: 0, vir: 0, cats: {}, itens: {} }, por = (c, v, vir, k, nome, conta, mov) => { R.tot += v; if (vir) R.vir += v; R.cats[c] = (R.cats[c] || 0) + v; const i = (R.itens[c] ||= {})[k] ||= { k, nome, conta, v: 0, vir: 0, n: 0 }; if (mov) i.mov = mov; i.v += v; i.n++; if (vir) i.vir += v; };
    for (const l of resumo(T, m).linhas) { if (l.r.tipo === 'renda' || l.p?.pula) continue; if (l.itens) { if (l.v > l.lanc) por('cartao', l.v - l.lanc, !l.p, 'c:' + l.r.id, l.r.nome, l.r.id); } else por(l.r.cat, l.v, !l.p, 'c:' + l.r.id, l.r.nome, l.r.id); }
    for (const r of Object.values(T.contas)) if (cartao(T, r.via) && r.tipo !== 'renda' && r.tipo !== 'cartao' && ocorre(r, m)) por(r.cat, base(r, m), data(m, r.dia) > hoje(), 'c:' + r.id, r.nome, r.id);
    for (const x of Object.values(T.movs)) if (!x.ent && !x.pula && (x.rec ? !T.contas[x.rec] && x.comp === m : x.data.slice(0, 7) === m)) por(x.cat, liq(T, x), 0, chave(x), (x.desc || '').trim(), '', x);
    return R;
  }
  const chave = x => (x.desc || '').trim() ? 'd:' + sem(x.desc.trim()) : 'm:' + x.id;   // sem nome, cada gasto fica por si
  const itensDe = (Q, c) => Object.values(Q.itens[c] || {}).filter(i => i.v > 0).sort((a, b) => b.v - a.v);

  // Saldo: o valor que a pessoa informou, mais e menos o que mexeu no dinheiro depois disso
  const depois = (s, x) => x.data > s.data || x.data === s.data && x.ts > s.ts;
  function saldo(T, h) {
    const s = T.ajustes.saldo; if (!s) return null; let v = s.v;
    for (const x of Object.values(T.movs)) if (noCaixa(T, x)) { const q = x.ent ? x.valor : -x.valor; if (depois(s, x)) { if (x.data <= h) v += q; } else if (x.data > h) v -= q; }   // antes da data informada, desfaz o que aconteceu no meio
    return v;
  }
  const saldoVale = (T, id, h) => {
    const r = T.contas[id], s = T.ajustes['sv-' + id] || { v: 0, data: data(r.ini, 1), ts: 0 }; let v = s.v;
    for (let m = s.data.slice(0, 7); m <= h.slice(0, 7); m = soma(m, 1)) { const d = data(m, r.dia); if (ocorre(r, m) && d > s.data && d <= h) v += base(r, m); }
    for (const x of Object.values(T.movs)) if (!x.rec && x.via === id && !x.pula && !x.esp && x.data <= h && depois(s, x)) v += x.ent ? x.valor : -x.valor;
    return v;
  };
  // ---------- Fechar no azul: terminar o mês com mais do que começou
  const comeco = (T, m) => T.ajustes['ini-' + m]?.v ?? saldo(T, data(soma(m, -1), 31));
  function pendentes(T) {
    const l = []; for (const x of Object.values(T.movs)) { if (x.ent && x.esp && !x.pula) l.push({ k: 'ent', x, v: x.valor, data: x.data }); else if (esperaVolta(T, x)) l.push({ k: 'volta', x, v: x.dev, data: x.data }); }
    return l.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.x.ts - b.x.ts);
  }
  function azul(T, h) {
    if (!T.ajustes.saldo) return null; const m = h.slice(0, 7), J = projecao(T, h, data(m, 31)), ini = comeco(T, m), g = T.ajustes.guardar?.v || 100, p1 = soma(m, 1);
    // reembolso no cartão ou no vale não vira dinheiro na conta
    const rec = pendentes(T).filter(p => p.k === 'ent' || !cartao(T, p.x.via) && !vale(T, p.x.via)).reduce((a, p) => a + p.v, 0);
    const fat = Object.values(T.contas).filter(c => c.tipo === 'cartao').reduce((a, c) => a + Math.max(0, itensCartao(T, c, p1).reduce((b, i) => b + i.v, 0)), 0);
    return { m, J, ini, g, fim: J.fim, sobra: J.fim - ini, livre: J.fim - ini - g, rec, fat, dito: !!T.ajustes['ini-' + m] };
  }
  // meses que já terminaram e dá para comparar: quanto a mais ou a menos ficou
  function fechados(T, h, n = 6) {
    if (!T.ajustes.saldo) return []; const m = h.slice(0, 7), l = Object.values(T.movs).filter(x => noCaixa(T, x)).map(x => x.data).sort()[0], r = [];
    for (let i = n; i > 0; i--) { const k = soma(m, -i); if ((T.ajustes['ini-' + k] || l && l.slice(0, 7) <= k) && entradas(T, k).tot) r.push({ m: k, v: comeco(T, soma(k, 1)) - comeco(T, k) }); }
    return r;
  }
  // de onde vem o dinheiro
  const FON = [['tiktok', 'comiss|tiktok|tik tok|afiliad'], ['monet', 'monetiz|adsense|publi|recompensa|criador']];
  const fonteDe = x => x.fon || (FON.find(([, p]) => p.split('|').some(w => sem(x.desc || '').includes(w))) || ['outras'])[0];
  function entradas(T, m) {
    const R = { tot: 0, var: 0, fixo: 0, fontes: {}, dias: {} };
    for (const x of Object.values(T.movs)) {
      if (!x.ent || x.pula || x.esp || x.reem || x.fora || vale(T, x.rec) || (x.rec ? x.comp : x.data.slice(0, 7)) !== m) continue;
      const k = x.rec ? 'c:' + x.rec : fonteDe(x), f = R.fontes[k] ||= { k, v: 0, n: 0, nome: x.desc }; f.v += x.valor; f.n++; R.tot += x.valor;
      if (x.rec) R.fixo += x.valor; else { R.var += x.valor; R.dias[x.data] = (R.dias[x.data] || 0) + x.valor; }
    }
    return R;
  }
  // Dia a dia do saldo daqui até a data final, só com o que já está cadastrado
  function projecao(T, h, ate) {
    const evs = [], m0 = h.slice(0, 7);
    for (let m = m0; m <= ate.slice(0, 7); m = soma(m, 1)) for (const l of resumo(T, m).linhas) if (!l.p && l.v) evs.push({ d: l.data < h ? h : l.data, v: l.r.tipo === 'renda' ? l.v : -l.v, nome: l.itens ? 'Fatura ' + l.r.nome : l.r.nome });
    for (const x of Object.values(T.movs)) if (noCaixa(T, x) && x.data > h) evs.push({ d: x.data, v: x.ent ? x.valor : -x.valor, nome: x.desc });
    const usa = evs.filter(e => e.d <= ate).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : b.v - a.v), ini = saldo(T, h) ?? 0, pts = []; let s = ini, i = 0;
    for (let d = new Date(h + 'T12:00'); hoje(d) <= ate; d.setDate(d.getDate() + 1)) { const k = hoje(d), dia = []; while (usa[i] && usa[i].d === k) { s += usa[i].v; dia.push(usa[i++]); } pts.push({ d: k, s, evs: dia }); }
    return { ini, pts, fim: s, entra: usa.reduce((a, e) => a + Math.max(0, e.v), 0), sai: usa.reduce((a, e) => a + Math.max(0, -e.v), 0), neg: pts.find(p => p.s < 0) || null };
  }

  // "mercado 45,90 ontem no cartão" vira lançamento
  const PAL = [['mercado', 'mercado|supermercado|feira|acougue|hortifruti|padaria|atacad|sacolao'], ['comer', 'ifood|pizza|lanche|almoco|jantar|restaurante|delivery|cafe|hamburguer|burger|sorvete|bar|acai|cerveja|marmita|sushi'], ['transporte', 'uber|99|taxi|onibus|metro|gasolina|combustivel|estacionamento|pedagio|passagem|posto|etanol|oficina'], ['saude', 'farmacia|remedio|medico|dentista|consulta|exame|drogaria|academia|smart fit|smartfit|wellhub|gympass|totalpass|crossfit|pilates|musculacao|psicolog|terapia|plano de saude'], ['lazer', 'cinema|show|ingresso|viagem|festa|jogo|teatro|passeio|hotel'], ['compras', 'roupa|sapato|tenis|shopee|amazon|shein|presente|loja|mercado livre|magalu|celular novo'], ['educacao', 'curso|livro|faculdade|escola|material|mensalidade'], ['casa', 'luz|agua|internet|gas|energia'], ['moradia', 'aluguel|condominio|iptu|faxina|faxineir|diarista|movel|reforma'], ['dividas', 'juros|multa|imposto|taxa|emprestimo'], ['assinaturas', 'netflix|spotify|assinatura|streaming|disney|hbo']];
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function adivinha(T, desc) {
    const q = sem(desc.trim()); if (!q) return '';
    const x = Object.values(T.movs).filter(m => !m.rec && !m.ent && sem(m.desc || '') === q).sort((a, b) => b.ts - a.ts)[0]; if (x) return x.cat;
    const s = ' ' + q + ' '; let r = '', n = 0;
    for (const [c, l] of PAL) for (const w of l.split('|')) if (w.length > n && (w.length > 4 ? s.includes(' ' + w) : s.includes(' ' + w + ' '))) { r = c; n = w.length; }
    return r;
  }
  function entende(T, txt, h) {
    let t = ' ' + txt.trim().replace(/\s+/g, ' ') + ' ', data = h, via = '', ent = 0; const m0 = h.slice(0, 7), tira = re => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
    const menos = n => { const d = new Date(h + 'T12:00'); d.setDate(d.getDate() - n); return hoje(d); }; let m;
    if (tira(/ (anteontem|antes de ontem)(?= )/i)) data = menos(2); else if (tira(/ ontem(?= )/i)) data = menos(1); else if (tira(/ hoje(?= )/i)) data = h;
    else if ((m = tira(/ (?:em |dia )?(\d{1,2})\/(\d{1,2})(?= )/i)) && +m[1] && +m[2] && +m[2] < 13) { const a = h.slice(0, 4) + '-' + p2(+m[2]); data = diaMes(a, +m[1]); if (data > h) data = diaMes(soma(a, -12), +m[1]); }
    else if ((m = tira(/ (?:no )?dia (\d{1,2})(?= )/i)) && +m[1] && +m[1] < 32) { data = diaMes(m0, +m[1]); if (data > h) data = diaMes(soma(m0, -1), +m[1]); }
    const cs = Object.values(T.contas).filter(r => r.tipo === 'cartao' && (!r.fim || r.fim >= m0)), nomeado = cs.find(c => sem(t).includes(' ' + sem(c.nome) + ' '));
    const crRe = / (?:n[oa] |com |pelo )?(?:cart[aã]o(?: de cr[eé]dito)?|cr[eé]dito)(?= )/i;
    const vs = Object.values(T.contas).filter(r => r.tipo === 'vale' && (!r.fim || r.fim >= m0)), vl = vs.length && !nomeado && tira(/ (?:n[oa] |com |pelo |do )?(?:vale(?: ?(?:ifood|refei[cç][aã]o|alimenta[cç][aã]o))?|cart[aã]o (?:d[oa] )?(?:ifood|empresa|benef[ií]cio))(?= )/i) ? vs[0] : null;
    if (vl) via = vl.id; else if (nomeado) { via = nomeado.id; const i = sem(t).indexOf(' ' + sem(nomeado.nome) + ' '); t = t.slice(0, i) + ' ' + t.slice(i + nomeado.nome.length + 1); } else if (tira(crRe) && cs.length === 1) via = cs[0].id;
    if (tira(/^ (?:eu )?(recebi|ganhei|entrou|entraram|caiu|ca[ií]ram)(?= )/i)) ent = 1; else tira(/^ (?:eu )?(gastei|paguei|comprei)(?= )/i);
    if (/ (comiss[aãoõ]\S*|monetiza\S*) /i.test(t)) ent = 1;
    const ns = [...t.matchAll(/(r\$ ?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:([.,])(\d{1,2}))?(?![\d])( ?(?:reais|real|conto|contos|pila))?/gi)].map(x => ({ x, p: (x[1] || x[5] ? 2 : 0) + (x[4] ? 1 : 0) }));
    const b = ns.sort((a, c) => c.p - a.p || c.x.index - a.x.index)[0]; let valor = 0;
    if (b) { valor = +b.x[2].replace(/\./g, '') * 100 + (b.x[4] ? +b.x[4].padEnd(2, '0') : 0); t = t.slice(0, b.x.index) + ' ' + t.slice(b.x.index + b.x[0].length); }
    let d = t.replace(/\s+/g, ' ').trim(), a; do { a = d; d = d.replace(/^(?:no|na|de|do|da|com|em|um|uma|o|a|pelo|pela|por)\s+/i, '').replace(/\s*(?:^|\s)(?:no|na|de|do|da|com|em|por|pelo|pela)$/i, '').replace(/^[-,.:\s]+|[-,.:\s]+$/g, ''); } while (a !== d);
    d = d.slice(0, 60); d = d && d[0].toUpperCase() + d.slice(1);
    return { valor: valor < 1e11 ? valor : 0, desc: d, data, via: ent ? '' : via, ent, cat: ent ? 'renda' : adivinha(T, d), ...(ent ? { fon: fonteDe({ desc: d }) } : {}) };
  }

  // ---------- Extrato do banco (OFX ou CSV)
  const longe = (a, b) => Math.abs(new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5;
  const marca = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(36) + b.toString(36); };
  function centavos(t) {
    t = String(t ?? '').replace(/[−–]/g, '-').trim(); const neg = /^-|-$|^\(|\bD$/i.test(t.replace(/^R\$\s*/i, '')), n = t.replace(/[^\d.,]/g, ''); if (!/\d/.test(n)) return null;
    const m = n.match(/[.,](\d{1,2})$/), v = m ? +n.slice(0, m.index).replace(/\D/g, '') * 100 + +m[1].padEnd(2, '0') : +n.replace(/\D/g, '') * 100; return neg ? -v : v;
  }
  function dataDe(t) {
    t = String(t ?? '').trim(); let m = t.match(/^(\d{4})-?(\d\d)-?(\d\d)/), a, b, c; if (m) [, a, b, c] = m; else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d\d)\b/))) { [, c, b, a] = m; if (a.length === 2) a = '20' + a; } else return '';
    return +b >= 1 && +b <= 12 && +c >= 1 && +c <= dias(a + '-' + p2(+b)) ? a + '-' + p2(+b) + '-' + p2(+c) : '';
  }
  const enxuga = t => { t = String(t || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().replace(/^(compra (?:no|com|de) (?:d[eé]bito|cart[aã]o|cr[eé]dito)(?: via nupay)?|transfer[eê]ncia (?:enviada|recebida)(?: pelo pix)?|pagamento de boleto efetuado|pix (?:enviado|recebido|transf)|pagamento efetuado)\s*[-:]\s*/i, ''); const p = t.split(' - '); return (p.length > 2 ? p[0] : t).slice(0, 60); };
  function linhasCsv(txt, s) { const r = []; let l = [], c = '', q = false; for (let i = 0; i < txt.length; i++) { const x = txt[i]; if (q) { if (x === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === s) { l.push(c); c = ''; } else if (x === '\n') { l.push(c); r.push(l); l = []; c = ''; } else if (x !== '\r') c += x; } if (c || l.length) { l.push(c); r.push(l); } return r; }
  // devolve { itens: [{ id, data, desc, valor, ent }], cartao }, ou null se não entender o arquivo
  function extrato(txt) {
    const cru = []; let cc = false;
    if (/<OFX>|OFXHEADER/i.test(txt)) {
      cc = /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(txt);
      for (const b of txt.split(/<STMTTRN>/i).slice(1)) { const f = n => (b.match(new RegExp('<' + n + '>([^<\\r\\n]*)', 'i')) || [])[1] || '', v = centavos(f('TRNAMT')), d = dataDe(f('DTPOSTED')); if (v && d) cru.push([d, f('MEMO') || f('NAME'), v, f('FITID')]); }
    } else {
      for (const s of [';', ',', '\t']) {
        const l = linhasCsv(txt.replace(/^\ufeff/, ''), s), h = l.slice(0, 40).findIndex(x => x.some(c => /^(data|date|dt)\b/i.test(sem(c.trim()))) && x.some(c => /^(valor|amount|value|debito|credito|saida|entrada)/.test(sem(c.trim())))); if (h < 0) continue;
        const cab = l[h].map(c => sem(c.trim())), ix = re => cab.findIndex(c => re.test(c)), iD = ix(/^(data|date|dt)\b/), iV = ix(/^(valor|amount|value)/), iT = ix(/desc|title|titulo|hist|estabelec|lancamento$|detalhe|memo/), iS = ix(/^(debito|saida)/), iE = ix(/^(credito|entrada)/);
        for (const x of l.slice(h + 1)) { const d = dataDe(x[iD]); let v = iV >= 0 ? centavos(x[iV]) : null; if (iV < 0) { const a = centavos(x[iS]), b = centavos(x[iE]); v = a ? -Math.abs(a) : b ? Math.abs(b) : null; } if (d && v && !/^saldo\b/.test(sem(x[iT] || '').trim())) cru.push([d, x[iT] || '', v, '']); }
        cc = cab.includes('title') && cab.includes('amount'); if (iV >= 0 && (cc || cru.length && cru.every(x => x[2] > 0))) cru.forEach(x => { x[2] = -x[2]; }); break;
      }
    }
    if (!cru.length) return null; const vez = {};
    return { cartao: cc, itens: cru.map(([d, t, v, f]) => { const k = f ? 'f' + f + d + v : d + v + sem(t), n = vez[k] = (vez[k] || 0) + 1; return { id: 'x-' + marca(k + '#' + n), data: d, desc: enxuga(t), cru: String(t).slice(0, 120), valor: Math.abs(v), ent: v > 0 ? 1 : 0 }; }).sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0) };
  }
  // ---------- Avisos do celular: um atalho junta o texto das notificações num arquivo
  const MESES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function quando(t, h) {   // acha data e hora no texto; devolve também o que casou, para sair do nome
    let d = '', hr = '', m; const fora = [], q = sem(t);
    if ((m = q.match(/\b(\d{4})-(\d\d)-(\d\d)/))) d = dataDe(m[0]);
    else if ((m = q.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d\d))?\b/))) { d = dataDe(m[1] + '/' + m[2] + '/' + (m[3] || h.slice(0, 4))); if (!m[3] && d > h) d = dataDe(m[1] + '/' + m[2] + '/' + (h.slice(0, 4) - 1)); }
    else if ((m = q.match(/\b(\d{1,2})(?:º)? (?:de )?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?: (?:de )?(\d{4}))?/))) d = dataDe(m[1] + '/' + (MESES3.indexOf(m[2]) + 1) + '/' + (m[3] || h.slice(0, 4)));
    if (d) fora.push(t.substr(m.index, m[0].length));
    if ((m = q.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?h?\b/))) { hr = p2(+m[1]) + ':' + m[2]; fora.push(t.substr(m.index, m[0].length)); }
    return { d, hr, fora };
  }
  const CHAVE = /^(?:#|o |a |seu |sua |um |uma |conta|cart[aã]o|cr[eé]dito|d[eé]bito|dia\b|valor|app\b|aplicativo|pix\b|compra|transfer|pagamento|final|r\$|\d+\s*(?:x|vezes)\b|\d{1,4}$|ita[uú]\b|ifood benef|minutos|instantes|acordo|hoje|ontem|voc[eê]|limite|saldo|benef|refei|aliment|moment|at[eé]|caso|breve)/i;
  function quem(t, ent) {
    const fim = /(?:\s+(?:foi|no valor|na conta|na sua|no seu|no cart|com o? ?(?:seu|cart)|usando|via|por meio|pelo|pela|realizad\S*|aprovad\S*|efetuad\S*|enviad\S*|recebid\S*|conclu\S*|[aà]s|dia|em \d|em$|de$|no$|na$|para$)(?=\s|$)|[,;|#\n!?]|\.(?=\s|$)|\s[-–—]\s).*$/is, acha = re => { for (const m of t.matchAll(re)) { const n = m[1].replace(fim, '').trim(); if (n.length > 1 && !CHAVE.test(n)) return n; } return ''; };
    return acha(/(?:estabelecimento|loja|favorecido|destinat[aá]rio|pagador|remetente|local)\s*:?\s+(?=(.{2,80}))/gi) || (ent ? acha(/(?:^|[.!:\n]\s*)([^.!:\n]{2,60}?) (?:te |lhe )?(?:enviou|mandou|transferiu|fez)(?=\s)/gi) || acha(/(?:\bde|\bpor)\s+(?=(.{2,80}))/gi) : acha(/(?:\bpara|\bem|\bno|\bna)\s+(?=(.{2,80}))/gi) || acha(/\b(?:de|a|ao)\s+(?=(.{2,80}))/gi));
  }
  // cada aviso vira { id, data, hora, desc, valor, ent, via, cru, st, cat }; sem = avisos sem valor nenhum
  function avisos(T, txt, h) {
    const l = [], pula = [], vez = {}, junto = txt.includes('@@'), ps = (junto ? txt.split('@@').slice(1) : txt.split(/\r?\n(?:\s*\r?\n)*/)).map(x => x.replace(/\ufeff/g, '').replace(/[\u00a0\u202f]/g, ' ').trim()).filter(Boolean);
    const cs = Object.values(T.contas).filter(c => c.tipo === 'cartao' && !(c.fim && c.fim < h.slice(0, 7))), vs = Object.values(T.contas).filter(c => c.tipo === 'vale' && !(c.fim && c.fim < h.slice(0, 7)));
    for (const p of ps) {
      const cab = junto ? (p.match(/^\s*(ita[uú](?: cart[oõ]es)?|ifood(?: benef[ií]cios)?)(?=[\s|:,-]|$)[\s|:,-]*/i) || [''])[0] : '', app = sem(cab), corpo = p.slice(cab.length), q = quando(corpo, h); let t = corpo; q.fora.forEach(x => { t = t.replace(x, ' '); }); t = t.replace(/^[\s,|-]*(?:[aà]s(?=\s))?[\s,|-]*/i, ''); t = t.replace(/[ \t]+/g, ' ').trim();
      const vals = [...t.matchAll(/([^.!?;\n]{0,28})R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/gi)].map(m => ({ a: sem(m[1]), v: +m[2].replace(/\./g, '') * 100 + (m[3] ? +m[3].padEnd(2, '0') : 0) })).filter(x => x.v), val = vals.find(x => !/limite|saldo|disponivel|restam|resta /.test(x.a)); if (!val) { pula.push(t); continue; }
      const n = sem(t), est = /estorn|reembols|devolvid|devolucao/.test(n), ent = est || /\brecebeu\b|\brecebid[oa]\b|creditad|deposit|\bcaiu\b|\bentrou\b|(te|lhe) (enviou|mandou|transferiu)|enviou .*(para voce|pra voce)/.test(n) ? 1 : 0, ifood = /ifood/.test(app) || !app && /ifood benef|vale[- ](refei|alimen)/.test(n), pix = /\bpix\b|transferencia|\bted\b|\bboleto\b|debito/.test(n);
      const cc = !ifood && !pix && /credito|cartao|compra|estorn/.test(n) || !ifood && /cartao de credito/.test(n), c = cs.length === 1 ? cs[0] : cs.find(x => n.includes(sem(x.nome))) || cs.find(x => /ita/.test(sem(x.nome))) || cs[0];
      const via = ifood ? vs[0]?.id || '' : cc ? c?.id || '' : '', data = q.d && q.d <= h ? q.d : h, limpo = t.replace(/R\$\s*\d[\d.]*(?:,\d{1,2})?/gi, ' # ').replace(/cart[aã]o[^,.;\n]{0,30}?(?:final|terminad[oa] em|\*+)\s*\d{4}/gi, 'cartão').replace(/ +/g, ' ');
      const nome = quem(limpo, ent), desc = nome ? enxuga(nome) : est ? 'Estorno' : pix ? ent ? 'Pix recebido' : 'Pix enviado' : ent ? 'Dinheiro recebido' : 'Compra', k = corpo.replace(/\s+/g, ' ') + app, z = vez[k] = (vez[k] || 0) + 1;
      const x = { id: 'n-' + marca(k + '#' + z), data, hora: q.hr, semdata: q.d ? 0 : 1, desc, cru: t.slice(0, 220), valor: val.v, ent, via }; const px = n.match(/\b(\d{1,2}) ?(?:x|vezes|parcelas)\b/);
      if (/nao (foi )?(autorizad|aprovad|realizad|conclu)|recusad|negad|agendad|tentativa|suspeit|oferta|emprestimo|pre-?aprovad|aproveite|ganhe|cupom|desconto de|ate r\$|fatura (fech|dispon|venc|de |no valor|do seu)|vence (hoje|amanha|em)|lembrete/.test(n)) x.st = 'fora';
      else if (ifood && ent && !est) x.st = 'recarga'; else if ((ifood && !vs.length) || cc && !c) x.st = 'semvia'; else if (cc && !ent && px && +px[1] > 1) x.st = 'parc';
      l.push(x);
    }
    // o mesmo gasto avisado por dois apps, quase no mesmo minuto
    const min = x => x.hora ? new Date(x.data + 'T' + x.hora) / 6e4 : null;
    l.forEach((x, i) => { if (!x.st && x.hora && l.slice(0, i).some(y => !y.st && y.valor === x.valor && y.ent === x.ent && y.data === x.data && y.hora && y.cru !== x.cru && Math.abs(min(y) - min(x)) <= 2)) x.st = 'dobro'; });
    return { itens: casa(T, l), pula };
  }
  // compara com o que já existe, cada um no seu lugar: conta, cartão ou vale
  function casa(T, l) {
    const o = {}; for (const v of new Set(l.map(x => x.via))) for (const x of confere(T, l.filter(x => x.via === v && !x.st), v, 1)) o[x.id] = x.st === 'novo' && x.ent && x.via ? { ...x, st: 'est' } : x;
    return l.map(x => o[x.id] || { ...x, cat: x.ent ? 'renda' : adivinha(T, x.desc) || 'outros' }).sort((a, b) => a.data + a.hora < b.data + b.hora ? 1 : -1);
  }

  // compara o extrato com o que já existe: ja = repetido, conta = paga uma conta cadastrada, fora = não é gasto, novo
  const meioId = (T, id) => (cartao(T, id) || vale(T, id))?.id || '';
  function confere(T, itens, via, aviso) {   // aviso: dois avisos iguais são duas compras, nunca a mesma
    const usados = new Set(), movs = Object.values(T.movs).filter(x => !x.pula && !x.esp && !x.fora && !vale(T, x.rec)), espera = pendentes(T), pagas = new Set(), nome = (a, b) => { a = sem(a); b = sem(b); return a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a)); };
    return itens.map(i => {
      const r = { ...i, st: 'novo', cat: i.ent ? 'renda' : adivinha(T, i.desc) || 'outros' }, t = sem(i.cru || i.desc);
      const par = T.movs[i.id] || movs.filter(x => !usados.has(x.id) && !x.id.startsWith('x-') && !(aviso && x.id.startsWith('n-')) && x.valor === i.valor && !!x.ent === !!i.ent && longe(x.data, i.data) <= 3 && (x.rec || meioId(T, x.via) === via)).sort((a, b) => longe(a.data, i.data) - longe(b.data, i.data))[0];
      if (par && !usados.has(par.id)) { usados.add(par.id); return { ...r, st: 'ja' }; }
      if (i.ent) { const e = espera.find(p => !usados.has(p.x.id) && p.v === i.valor && p.data <= i.data && longe(p.data, i.data) <= 60 && (p.k === 'ent' ? !via : meioId(T, p.x.via) === via)); if (e) { usados.add(e.x.id); return { ...r, st: e.k === 'ent' ? 'caiu' : 'volta', mid: e.x.id }; } }
      if (/fatura|pagamento recebido|pagto cartao|pag(amento|to)? (de |do )?cartao/.test(t)) {
        const cs = Object.values(T.contas).filter(c => c.tipo === 'cartao'), m = i.data.slice(0, 7);
        if (!via && !i.ent && cs.length === 1 && !pago(T, cs[0], m) && !pagas.has(cs[0].id + m)) { pagas.add(cs[0].id + m); return { ...r, st: 'conta', rid: cs[0].id, comp: m }; } return { ...r, st: 'fora' };
      }
      if (/aplicacao|resgate|\brdb\b|\bcdb\b|poupanca|dinheiro guardado/.test(t)) return { ...r, st: 'fora' };
      for (const c of Object.values(T.contas)) {
        if (c.tipo === 'cartao' || c.tipo === 'vale' || !!i.ent !== (c.tipo === 'renda')) continue; const noC = cartao(T, c.via)?.id || ''; if (noC !== via) continue;
        for (const m of [i.data.slice(0, 7), soma(i.data.slice(0, 7), 1), soma(i.data.slice(0, 7), -1)]) {
          if (!ocorre(c, m) || pago(T, c, m) || pagas.has(c.id + m)) continue; const dd = longe(data(m, c.dia), i.data), v = esperado(T, c, m), n = nome(c.nome, i.desc);
          if (dd > 12 || !(n && Math.abs(v - i.valor) <= Math.max(v * (c.tipo === 'variavel' ? 1 : .3), 500) || c.tipo !== 'variavel' && v === i.valor && dd <= 5)) continue;
          pagas.add(c.id + m); return noC ? { ...r, st: 'ja' } : { ...r, st: 'conta', rid: c.id, comp: m };
        }
      }
      return r;
    });
  }

  // ---------- Cobranças para conferir e assinaturas não cadastradas
  function suspeitas(T, h) {
    const l = Object.values(T.movs).filter(x => !x.rec && !x.ent && !x.dev && x.desc && x.data <= h && longe(x.data, h) <= 200).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.ts - b.ts), r = [];
    l.forEach((x, i) => {
      if (longe(x.data, h) > 45 || T.ajustes['ok-' + x.id]) return; const q = sem(x.desc), iguais = l.filter(y => sem(y.desc) === q);
      if (x.valor >= 500 && iguais.filter(y => y.valor === x.valor && longe(y.data, h) <= 60).length < 3) { const y = l.slice(0, i).reverse().find(y => sem(y.desc) === q && y.valor === x.valor && longe(y.data, x.data) <= 2); if (y) return r.push({ k: 'dupla', x, y }); }
      const a = iguais.filter(y => y.data < x.data).map(y => y.valor).sort((a, b) => a - b); if (a.length >= 3) { const med = a[a.length >> 1]; if (x.valor >= med * 2.5 && x.valor - med >= 3000) r.push({ k: 'estranho', x, med }); }
    });
    return r.reverse();
  }
  function novasAss(T, h) {
    const g = {}, m = h.slice(0, 7), nomes = Object.values(T.contas).map(c => sem(c.nome)); for (const x of Object.values(T.movs)) if (!x.rec && !x.ent && x.desc && x.data <= h && mi(m) - mi(x.data.slice(0, 7)) < 5) (g[sem(x.desc)] ||= []).push(x);
    return Object.entries(g).filter(([q, l]) => { if (T.ajustes['ok-a-' + marca(q)] || nomes.some(n => n && (n.includes(q) || q.includes(n)))) return false; l.sort((a, b) => a.data < b.data ? -1 : 1); const ms_ = new Set(l.map(x => x.data.slice(0, 7))), u = l.at(-1), ds = l.map(x => +x.data.slice(8)), vs = l.map(x => x.valor); return ms_.size === l.length && l.length >= (adivinha({ movs: {} }, u.desc) === 'assinaturas' ? 2 : 3) && mi(u.data.slice(0, 7)) - mi(l[0].data.slice(0, 7)) === l.length - 1 && mi(m) - mi(u.data.slice(0, 7)) < 2 && Math.max(...ds) - Math.min(...ds) <= 4 && Math.max(...vs) <= Math.min(...vs) * 1.1; }).map(([q, l]) => ({ q, id: 'ok-a-' + marca(q), x: l.at(-1), n: l.length }));
  }

  // ---------- Metas, patrimônio e fechamento do mês
  const lista = (T, p) => Object.values(T.ajustes).filter(a => a.id.startsWith(p)).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  function patrimonio(T, h) {
    const metas = lista(T, 'meta-'), itens = lista(T, 'pat-'), s = saldo(T, h) || 0, tem = itens.filter(x => x.tipo !== 'divida').reduce((a, x) => a + x.v, 0), deve = itens.filter(x => x.tipo === 'divida').reduce((a, x) => a + x.v, 0), g = metas.reduce((a, x) => a + x.v, 0);
    return { metas, itens, saldo: s, guardado: g, tem, deve, tot: s + g + tem - deve };
  }
  // quanto guardar por mês para chegar na data
  const porMes = (a, h) => { const f = Math.max(0, a.alvo - a.v); if (!f || !a.ate) return 0; return Math.ceil(f / Math.max(1, mi(a.ate) - mi(h.slice(0, 7)))); };
  function fechamento(T, m) {
    const l = Object.values(T.movs).filter(x => !x.rec && !x.ent && x.data.slice(0, 7) === m).map(x => ({ ...x, valor: liq(T, x) })).filter(x => x.valor); if (l.length < 3) return null;
    const Q = consumo(T, m), A = consumo(T, soma(m, -1)), top = Object.entries(Q.cats).sort((a, b) => b[1] - a[1])[0], R = resumo(T, m), tinha = Object.values(T.movs).some(x => !x.rec && !x.ent && x.data.slice(0, 7) === soma(m, -1));
    return { m, tot: Q.tot, ant: tinha ? A.tot : null, top, maior: [...l].sort((a, b) => b.valor - a.valor)[0], sem: dias(m) - new Set(l.map(x => x.data)).size, n: l.length, ent: R.ent, sobra: R.ent - Q.tot };
  }

  // ---------- Lembretes: arquivo de calendário com aviso na véspera
  function agenda(T, h, texto) {
    const e = t => String(t).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' '), c = d => d.replace(/-/g, ''), l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Minhas contas//PT-BR', 'CALSCALE:GREGORIAN'], m = h.slice(0, 7); let n = 0;
    for (const r of Object.values(T.contas)) {
      if (r.tipo === 'renda' || r.tipo === 'vale' || cartao(T, r.via) || fim(r) && fim(r) < m) continue; let k = m; while (!ocorre(r, k) || data(k, r.dia) < h) { k = soma(k, 1); if (mi(k) - mi(m) > 13) break; } if (!ocorre(r, k)) continue;
      const d = data(k, r.dia), prox = new Date(d + 'T12:00'); prox.setDate(prox.getDate() + 1); n++;
      l.push('BEGIN:VEVENT', 'UID:' + r.id + '@minhas-contas', 'DTSTAMP:' + c(h) + 'T120000Z', 'DTSTART;VALUE=DATE:' + c(d), 'DTEND;VALUE=DATE:' + c(hoje(prox)), 'RRULE:FREQ=MONTHLY;INTERVAL=' + (r.cada || 1) + (r.dia > 28 ? ';BYMONTHDAY=' + Array.from({ length: r.dia - 27 }, (_, i) => 28 + i).join(',') + ';BYSETPOS=-1' : ';BYMONTHDAY=' + r.dia) + (fim(r) ? ';UNTIL=' + c(data(fim(r), 31)) : ''), 'SUMMARY:' + e('Pagar ' + (r.tipo === 'cartao' ? 'fatura ' : '') + r.nome), 'DESCRIPTION:' + e(texto(r, k)), 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(r.nome + ' vence amanhã'), 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
    }
    const dobra = s => { const u = [...s]; let o = '', b = 0; for (const x of u) { const t = new TextEncoder().encode(x).length; if (b + t > 73) { o += '\r\n '; b = 1; } o += x; b += t; } return o; };
    return { n, txt: [...l, 'END:VCALENDAR'].map(dobra).join('\r\n') + '\r\n' };
  }

  // Observações sobre os gastos. Só entra o que os dados sustentam; cada uma traz os números que a tela explica.
  function analise(T, h) {
    const m = h.slice(0, 7), dia = +h.slice(8), r = [], livres = Object.values(T.movs).filter(x => !x.rec && !x.ent && x.data <= h).map(x => ({ ...x, valor: liq(T, x) })).filter(x => x.valor), soma1 = l => l.reduce((a, x) => a + x.valor, 0);
    const Q = consumo(T, m), cats = Object.entries(Q.cats).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), tot = cats.reduce((a, x) => a + x[1], 0);
    // mesmo pedaço do mês (do dia 1 até hoje) contra até 3 meses anteriores que tenham lançamentos
    const ate = (k, c) => livres.filter(x => x.data.slice(0, 7) === k && +x.data.slice(8) <= dia && (!c || x.cat === c)), ant = [1, 2, 3].map(i => soma(m, -i)).filter(k => livres.some(x => x.data.slice(0, 7) === k));
    if (ant.length) for (const c of new Set(livres.filter(x => x.data.slice(0, 7) >= ant.at(-1)).map(x => x.cat))) { const v = soma1(ate(m, c)), med = Math.round(ant.reduce((a, k) => a + soma1(ate(k, c)), 0) / ant.length), d = v - med; if (Math.abs(d) >= 3000 && Math.abs(d) >= med * .25) r.push({ k: d > 0 ? 'subiu' : 'caiu', cat: c, v, med, d: Math.abs(d), n: ant.length, peso: Math.abs(d) * (d > 0 ? 1.5 : .6) }); }
    for (const a of Object.values(T.ajustes)) if (a.id.startsWith('lim-') && a.v) { const c = a.id.slice(4), v = Q.cats[c] || 0; if (v <= a.v && v >= a.v * .8) r.push({ k: 'quase', cat: c, v, lim: a.v, d: a.v - v, peso: 5e4 }); if (v > a.v) r.push({ k: 'limite', cat: c, v, lim: a.v, d: v - a.v, peso: (v - a.v) * 3 + 1e5 }); }
    const mes = livres.filter(x => x.data.slice(0, 7) === m), peq = mes.filter(x => x.valor <= 3000); if (peq.length >= 5) r.push({ k: 'pequenos', n: peq.length, v: soma1(peq), cat: 'outros', peso: soma1(peq) });
    if (dia >= 7 && dia < dias(m) && mes.length >= 5) r.push({ k: 'ritmo', cat: 'compras', v: soma1(mes), fim: Math.round(soma1(mes) / dia * dias(m)), pd: Math.round(soma1(mes) / dia), peso: soma1(mes) * .5 });
    const d0 = new Date(h + 'T12:00'); d0.setDate(d0.getDate() - 59); const rec = livres.filter(x => x.data >= hoje(d0)), g = {}; rec.forEach(x => { if (x.desc) { const q = g[sem(x.desc)] ||= { nome: x.desc, cat: x.cat, n: 0, v: 0 }; q.n++; q.v += x.valor; } });
    const lugares = Object.values(g).sort((a, b) => b.v - a.v), f = lugares.find(x => x.n >= 4); if (f) r.push({ k: 'lugar', ...f, peso: f.v * .7 });
    const fds = rec.filter(x => [0, 6].includes(new Date(x.data + 'T12:00').getDay())); if (rec.length >= 10 && soma1(fds) >= soma1(rec) * .45) r.push({ k: 'fds', cat: 'lazer', v: soma1(fds), p: Math.round(soma1(fds) / soma1(rec) * 100), peso: soma1(fds) * .4 });
    const vivas = Object.values(T.contas).filter(c => c.tipo !== 'renda' && c.tipo !== 'vale' && c.tipo !== 'cartao' && c.ini <= m && (!fim(c) || fim(c) >= m)), ass = vivas.filter(c => c.tipo === 'assinatura'), va = ass.reduce((a, c) => a + mensal(c, m), 0); if (ass.length) r.push({ k: 'assina', cat: 'assinaturas', n: ass.length, v: Math.round(va), ano: Math.round(va * 12), peso: va });
    for (const c of vivas) { const l = c.vals.filter(x => x.de <= m); if (l.length > 1 && l.at(-1).v > l.at(-2).v && mi(m) - mi(l.at(-1).de) < 4) r.push({ k: 'aumento', cat: c.cat, nome: c.nome, de: l.at(-2).v, v: l.at(-1).v, ano: Math.round((l.at(-1).v - l.at(-2).v) * 12 / (c.cada || 1)), peso: (l.at(-1).v - l.at(-2).v) * 6 }); }
    const ent = resumo(T, m).ent, fixo = Math.round(vivas.reduce((a, c) => a + (c.tipo === 'variavel' ? esperado(T, c, m) / (c.cada || 1) : mensal(c, m)), 0)); if (ent && fixo) r.push({ k: 'peso', cat: 'moradia', v: fixo, p: Math.round(fixo / ent * 100), peso: fixo * .3 });
    return { cats, tot, obs: r.sort((a, b) => b.peso - a.peso), lugares: lugares.slice(0, 12) };
  }
  // Resumo em texto para o Claude ler
  function dossie(T, h, nomeCat) {
    const R$ = c => (c < 0 ? '-' : '') + 'R$ ' + (Math.abs(c) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'), m = h.slice(0, 7), s = saldo(T, h), l = [], A = analise(T, h), limpo = t => String(t || '').replace(/[\r\n<>]/g, ' ').slice(0, 60);
    l.push('Data de hoje: ' + h.split('-').reverse().join('/')); if (s !== null) { l.push('Saldo hoje: ' + R$(s)); for (const [n, i] of [['fim deste mês', 0], ['fim do 3º mês', 2], ['fim do 6º mês', 5]]) { const J = projecao(T, h, data(soma(m, i), 31)); l.push(`Saldo previsto no ${n}, contando só contas cadastradas: ${R$(J.fim)}${J.neg ? ' (fica negativo em ' + J.neg.d.split('-').reverse().join('/') + ')' : ''}`); } }
    const Az = azul(T, h); if (Az) l.push(`OBJETIVO PRINCIPAL: terminar o mês com mais dinheiro do que começou. Começou o mês com ${R$(Az.ini)}; previsão de fechar com ${R$(Az.fim)} (${Az.sobra < 0 ? R$(-Az.sobra) + ' a menos' : R$(Az.sobra) + ' a mais'}), sem contar o que ainda é incerto; quer que sobrem ao menos ${R$(Az.g)}.${Az.fat ? ' Próxima fatura do cartão já tem ' + R$(Az.fat) + '.' : ''}`);
    const Pe = pendentes(T); if (Pe.length) l.push('A RECEBER, INCERTO (fora das previsões): entradas ' + R$(Pe.filter(p => p.k === 'ent').reduce((a, p) => a + p.v, 0)) + '; reembolsos ' + R$(Pe.filter(p => p.k === 'volta').reduce((a, p) => a + p.v, 0)));
    for (let i = 0; i < 3; i++) { const e = entradas(T, soma(m, -i)); if (e.tot) l.push(`Entrou em ${soma(m, -i)}: ${R$(e.tot)}, sendo ${R$(e.fixo)} fixo e ${R$(e.var)} variável (comissões, monetização e outras)`); }
    for (const q of Object.values(T.contas)) if (q.tipo === 'vale' && (!q.fim || q.fim >= m)) l.push(`Vale ${limpo(q.nome)}, separado do dinheiro da conta: saldo ${R$(saldoVale(T, q.id, h))}, recarga de ${R$(base(q, m))} por mês`);
    const v = Object.values(T.contas).filter(r => r.tipo !== 'vale' && (!fim(r) || fim(r) >= m)); if (v.length) l.push('', 'CONTAS QUE SE REPETEM (nome; tipo; categoria; valor; dia; frequência):', ...v.map(r => `- ${limpo(r.nome)}; ${r.tipo}; categoria ${limpo(nomeCat(r.cat))}; ${r.tipo === 'variavel' ? 'cerca de ' + R$(esperado(T, r, m)) : r.tipo === 'cartao' ? 'fatura do mês ' + R$(itensCartao(T, r, m).reduce((a, x) => a + x.v, 0)) + ' já lançada' : R$(base(r, m))}; dia ${r.dia}; ${r.cada > 1 ? 'a cada ' + r.cada + ' meses' : 'todo mês'}${r.tipo === 'parcela' ? `; termina em ${fim(r)}` : ''}${cartao(T, r.via) ? '; no cartão ' + limpo(cartao(T, r.via).nome) : ''}`));
    l.push('', 'GASTOS POR CATEGORIA (pela data da compra; o mês atual inclui contas ainda não pagas):'); for (let i = 0; i < 4; i++) { const k = soma(m, -i), q = consumo(T, k), c = Object.entries(q.cats).filter(x => x[1]).sort((a, b) => b[1] - a[1]); if (c.length) l.push(`${k}${i ? '' : ' (mês atual, até agora ' + R$(q.tot - q.vir) + ')'}: total ${R$(q.tot)}; ` + c.map(([x, y]) => limpo(nomeCat(x)) + ' ' + R$(y)).join(', ') + '; entrou ' + R$(resumo(T, k).ent)); }
    const Qm = consumo(T, m), den = A.cats.map(([c]) => [c, itensDe(Qm, c)]).filter(x => x[1].length > 1); if (den.length) l.push('', 'O QUE COMPÕE CADA CATEGORIA NESTE MÊS:', ...den.map(([c, i]) => `- ${limpo(nomeCat(c))}: ` + i.slice(0, 8).map(x => (limpo(x.nome) || 'sem descrição') + ' ' + R$(x.v)).join(', ')));
    const lim = Object.values(T.ajustes).filter(a => a.id.startsWith('lim-') && a.v); if (lim.length) l.push('', 'LIMITES MENSAIS: ' + lim.map(a => limpo(nomeCat(a.id.slice(4))) + ' ' + R$(a.v)).join(', '));
    const Z = patrimonio(T, h); if (Z.metas.length) l.push('', 'METAS (nome; guardado; alvo; até):', ...Z.metas.map(a => `- ${limpo(a.nome)}; ${R$(a.v)}; ${R$(a.alvo)}; ${a.ate || 'sem data'}${porMes(a, h) ? '; precisa guardar ' + R$(porMes(a, h)) + ' por mês' : ''}`));
    if (Z.itens.length) l.push('', 'O QUE TEM E O QUE DEVE, FORA DO SALDO:', ...Z.itens.map(a => `- ${limpo(a.nome)}; ${a.tipo === 'divida' ? 'dívida' : a.tipo}; ${R$(a.v)}`));
    const nao = Object.values(T.contas).filter(c => c.uso === 'nao' && (!fim(c) || fim(c) >= m)); if (nao.length) l.push('', 'ASSINATURAS QUE A PESSOA DISSE QUE NÃO USA: ' + nao.map(c => limpo(c.nome) + ' ' + R$(Math.round(mensal(c, m))) + ' por mês').join(', '));
    const sp = suspeitas(T, h); if (sp.length) l.push('', 'COBRANÇAS QUE O APP SUGERIU CONFERIR:', ...sp.slice(0, 6).map(o => `- ${limpo(o.x.desc)}; ${o.x.data}; ${R$(o.x.valor)}; ${o.k === 'dupla' ? 'igual a outra de ' + o.y.data : 'o normal é cerca de ' + R$(o.med)}`));
    if (A.lugares.length) l.push('', 'ONDE MAIS GASTOU NO DIA A DIA, ÚLTIMOS 60 DIAS (descrição; vezes; total):', ...A.lugares.map(x => `- ${limpo(x.nome)}; ${x.n}; ${R$(x.v)}`));
    const g = Object.values(T.movs).filter(x => !x.rec && !x.ent && x.data.slice(0, 7) === m).sort((a, b) => b.valor - a.valor).slice(0, 15); if (g.length) l.push('', 'MAIORES GASTOS DO DIA A DIA NESTE MÊS:', ...g.map(x => `- ${x.data.slice(8)}/${x.data.slice(5, 7)}; ${limpo(x.desc) || limpo(nomeCat(x.cat))}; ${limpo(nomeCat(x.cat))}; ${R$(x.valor)}${cartao(T, x.via) ? '; cartão' : ''}`));
    return l.join('\n');
  }
  return { vale, noCaixa, volta, liq, esperaVolta, saldoVale, comeco, pendentes, azul, fechados, fonteDe, entradas, chave, itensDe, extrato, avisos, casa, confere, suspeitas, novasAss, patrimonio, porMes, fechamento, agenda, longe, centavos, analise, dossie, consumo, saldo, projecao, entende, adivinha, sem, mi, ms, soma, dias, data, hoje, fim, ocorre, base, pago, ultimos, esperado, cartao, fatura, mesDe, mensal, itensCartao, resumo };
})();
if (typeof module !== 'undefined') module.exports = Calc;
