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
  // mês em que vence a fatura que recebe uma compra feita na data d
  const fatura = (c, d) => soma(d.slice(0, 7), (+d.slice(8) <= Math.min(c.fecha, dias(d.slice(0, 7))) ? 0 : 1) + (c.dia > c.fecha ? 0 : 1));
  const mesDe = (T, x) => { if (x.rec) return x.comp; const c = cartao(T, x.via); return c ? fatura(c, x.data) : x.data.slice(0, 7); };
  const mensal = (r, m) => base(r, m) / (r.cada || 1);

  function itensCartao(T, c, m) {
    const r = [];
    for (const x of Object.values(T.movs)) if (!x.rec && x.via === c.id && fatura(c, x.data) === m) r.push({ nome: x.desc, cat: x.cat, v: x.valor, data: x.data, mov: x });
    for (const q of Object.values(T.contas)) if (q.via === c.id && q.tipo !== 'renda' && q.tipo !== 'cartao')
      for (let k = -2; k <= 0; k++) { const o = soma(m, k); if (!ocorre(q, o)) continue; const d = data(o, q.dia); if (fatura(c, d) === m) r.push({ nome: q.nome, cat: q.cat, v: base(q, o), data: d, conta: q }); }
    return r.sort((a, b) => a.data < b.data ? -1 : 1);
  }

  // Tudo o que entra e sai do bolso no mês
  function resumo(T, m) {
    const R = { ent: 0, sai: 0, pago: 0, falta: 0, solto: 0, cats: {}, linhas: [], soltos: [] };
    const cat = (c, v) => { R.cats[c] = (R.cats[c] || 0) + v; };
    for (const r of Object.values(T.contas)) {
      const p = pago(T, r, m), noCartao = cartao(T, r.via) && r.tipo !== 'cartao' && r.tipo !== 'renda';
      if (noCartao) continue;
      const itens = r.tipo === 'cartao' ? itensCartao(T, r, m) : null;
      if (!ocorre(r, m) && !p && !itens?.length) continue;
      const lanc = itens ? itens.reduce((a, x) => a + x.v, 0) : 0;
      const prev = itens ? Math.max(lanc, ocorre(r, m) ? base(r, m) : 0) : esperado(T, r, m);
      const v = p ? (p.pula ? 0 : p.valor) : prev;
      R.linhas.push({ r, p, v, prev, itens, lanc, data: data(m, r.dia) });
      if (r.tipo === 'renda') { R.ent += v; continue; }
      R.sai += v; if (p) R.pago += v; else R.falta += v;
      if (p?.pula) continue;
      if (itens) { itens.forEach(x => cat(x.cat, x.v)); if (v !== lanc) cat('cartao', v - lanc); } else cat(r.cat, v);
    }
    for (const x of Object.values(T.movs)) {
      if (x.rec) { if (!T.contas[x.rec] && x.comp === m && !x.pula) { x.ent ? R.ent += x.valor : (R.sai += x.valor, R.pago += x.valor, cat(x.cat, x.valor)); } continue; }
      if (mesDe(T, x) !== m) continue;
      R.soltos.push(x);
      if (x.ent) R.ent += x.valor;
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
    const R = { tot: 0, vir: 0, cats: {} }, por = (c, v, vir) => { R.tot += v; if (vir) R.vir += v; R.cats[c] = (R.cats[c] || 0) + v; };
    for (const l of resumo(T, m).linhas) { if (l.r.tipo === 'renda' || l.p?.pula) continue; if (l.itens) { if (l.v > l.lanc) por('cartao', l.v - l.lanc, !l.p); } else por(l.r.cat, l.v, !l.p); }
    for (const r of Object.values(T.contas)) if (cartao(T, r.via) && r.tipo !== 'renda' && r.tipo !== 'cartao' && ocorre(r, m)) por(r.cat, base(r, m), data(m, r.dia) > hoje());
    for (const x of Object.values(T.movs)) if (!x.ent && !x.pula && (x.rec ? !T.contas[x.rec] && x.comp === m : x.data.slice(0, 7) === m)) por(x.cat, x.valor);
    return R;
  }

  // Saldo: o valor que a pessoa informou, mais e menos o que mexeu no dinheiro depois disso
  const depois = (s, x) => x.data > s.data || x.data === s.data && x.ts > s.ts;
  function saldo(T, h) {
    const s = T.ajustes.saldo; if (!s) return null; let v = s.v;
    for (const x of Object.values(T.movs)) if (!x.pula && (x.rec || !cartao(T, x.via)) && x.data <= h && depois(s, x)) v += x.ent ? x.valor : -x.valor;
    return v;
  }
  // Dia a dia do saldo daqui até a data final, só com o que já está cadastrado
  function projecao(T, h, ate) {
    const evs = [], m0 = h.slice(0, 7);
    for (let m = m0; m <= ate.slice(0, 7); m = soma(m, 1)) for (const l of resumo(T, m).linhas) if (!l.p && l.v) evs.push({ d: l.data < h ? h : l.data, v: l.r.tipo === 'renda' ? l.v : -l.v, nome: l.itens ? 'Fatura ' + l.r.nome : l.r.nome });
    for (const x of Object.values(T.movs)) if (!x.pula && x.data > h && (x.rec || !cartao(T, x.via))) evs.push({ d: x.data, v: x.ent ? x.valor : -x.valor, nome: x.desc });
    const usa = evs.filter(e => e.d <= ate).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : b.v - a.v), ini = saldo(T, h) ?? 0, pts = []; let s = ini, i = 0;
    for (let d = new Date(h + 'T12:00'); hoje(d) <= ate; d.setDate(d.getDate() + 1)) { const k = hoje(d), dia = []; while (usa[i] && usa[i].d === k) { s += usa[i].v; dia.push(usa[i++]); } pts.push({ d: k, s, evs: dia }); }
    return { ini, pts, fim: s, entra: usa.reduce((a, e) => a + Math.max(0, e.v), 0), sai: usa.reduce((a, e) => a + Math.max(0, -e.v), 0), neg: pts.find(p => p.s < 0) || null };
  }

  // "mercado 45,90 ontem no cartão" vira lançamento
  const PAL = [['mercado', 'mercado|supermercado|feira|acougue|hortifruti|padaria|atacad|sacolao'], ['comer', 'ifood|pizza|lanche|almoco|jantar|restaurante|delivery|cafe|hamburguer|burger|sorvete|bar|acai|cerveja|marmita|sushi'], ['transporte', 'uber|99|taxi|onibus|metro|gasolina|combustivel|estacionamento|pedagio|passagem|posto|etanol|oficina'], ['saude', 'farmacia|remedio|medico|dentista|consulta|exame|drogaria|academia|psicolog|terapia'], ['lazer', 'cinema|show|ingresso|viagem|festa|jogo|teatro|passeio|hotel'], ['compras', 'roupa|sapato|tenis|shopee|amazon|shein|presente|loja|mercado livre|magalu|celular novo'], ['educacao', 'curso|livro|faculdade|escola|material|mensalidade'], ['casa', 'luz|agua|internet|gas|energia'], ['moradia', 'aluguel|condominio|movel|reforma'], ['dividas', 'juros|multa|imposto|taxa|emprestimo'], ['assinaturas', 'netflix|spotify|assinatura|streaming|disney|hbo']];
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
    const cr = tira(/ (?:n[oa] |com |pelo )?(?:cart[aã]o(?: de cr[eé]dito)?|cr[eé]dito)(?= )/i);
    if (nomeado) { via = nomeado.id; const i = sem(t).indexOf(' ' + sem(nomeado.nome) + ' '); t = t.slice(0, i) + ' ' + t.slice(i + nomeado.nome.length + 1); } else if (cr && cs.length === 1) via = cs[0].id;
    if (tira(/^ (?:eu )?(recebi|ganhei|entrou|entraram)(?= )/i)) ent = 1; else tira(/^ (?:eu )?(gastei|paguei|comprei)(?= )/i);
    const ns = [...t.matchAll(/(r\$ ?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:([.,])(\d{1,2}))?(?![\d])( ?(?:reais|real|conto|contos|pila))?/gi)].map(x => ({ x, p: (x[1] || x[5] ? 2 : 0) + (x[4] ? 1 : 0) }));
    const b = ns.sort((a, c) => c.p - a.p || c.x.index - a.x.index)[0]; let valor = 0;
    if (b) { valor = +b.x[2].replace(/\./g, '') * 100 + (b.x[4] ? +b.x[4].padEnd(2, '0') : 0); t = t.slice(0, b.x.index) + ' ' + t.slice(b.x.index + b.x[0].length); }
    let d = t.replace(/\s+/g, ' ').trim(), a; do { a = d; d = d.replace(/^(?:no|na|de|do|da|com|em|um|uma|o|a|pelo|pela|por)\s+/i, '').replace(/\s*(?:^|\s)(?:no|na|de|do|da|com|em|por|pelo|pela)$/i, '').replace(/^[-,.:\s]+|[-,.:\s]+$/g, ''); } while (a !== d);
    d = d.slice(0, 60); d = d && d[0].toUpperCase() + d.slice(1);
    return { valor: valor < 1e11 ? valor : 0, desc: d, data, via: ent ? '' : via, ent, cat: ent ? 'renda' : adivinha(T, d) };
  }
  return { consumo, saldo, projecao, entende, adivinha, sem, mi, ms, soma, dias, data, hoje, fim, ocorre, base, pago, ultimos, esperado, cartao, fatura, mesDe, mensal, itensCartao, resumo };
})();
if (typeof module !== 'undefined') module.exports = Calc;
