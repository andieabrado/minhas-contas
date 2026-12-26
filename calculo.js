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

  // Observações sobre os gastos. Só entra o que os dados sustentam; cada uma traz os números que a tela explica.
  function analise(T, h) {
    const m = h.slice(0, 7), dia = +h.slice(8), r = [], livres = Object.values(T.movs).filter(x => !x.rec && !x.ent && x.data <= h), soma1 = l => l.reduce((a, x) => a + x.valor, 0);
    const Q = consumo(T, m), cats = Object.entries(Q.cats).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), tot = cats.reduce((a, x) => a + x[1], 0);
    // mesmo pedaço do mês (do dia 1 até hoje) contra até 3 meses anteriores que tenham lançamentos
    const ate = (k, c) => livres.filter(x => x.data.slice(0, 7) === k && +x.data.slice(8) <= dia && (!c || x.cat === c)), ant = [1, 2, 3].map(i => soma(m, -i)).filter(k => livres.some(x => x.data.slice(0, 7) === k));
    if (ant.length) for (const c of new Set(livres.filter(x => x.data.slice(0, 7) >= ant.at(-1)).map(x => x.cat))) { const v = soma1(ate(m, c)), med = Math.round(ant.reduce((a, k) => a + soma1(ate(k, c)), 0) / ant.length), d = v - med; if (Math.abs(d) >= 3000 && Math.abs(d) >= med * .25) r.push({ k: d > 0 ? 'subiu' : 'caiu', cat: c, v, med, d: Math.abs(d), n: ant.length, peso: Math.abs(d) * (d > 0 ? 1.5 : .6) }); }
    for (const a of Object.values(T.ajustes)) if (a.id.startsWith('lim-') && a.v) { const c = a.id.slice(4), v = Q.cats[c] || 0; if (v > a.v) r.push({ k: 'limite', cat: c, v, lim: a.v, d: v - a.v, peso: (v - a.v) * 3 + 1e5 }); }
    const mes = livres.filter(x => x.data.slice(0, 7) === m), peq = mes.filter(x => x.valor <= 3000); if (peq.length >= 5) r.push({ k: 'pequenos', n: peq.length, v: soma1(peq), cat: 'outros', peso: soma1(peq) });
    if (dia >= 7 && dia < dias(m) && mes.length >= 5) r.push({ k: 'ritmo', cat: 'compras', v: soma1(mes), fim: Math.round(soma1(mes) / dia * dias(m)), pd: Math.round(soma1(mes) / dia), peso: soma1(mes) * .5 });
    const d0 = new Date(h + 'T12:00'); d0.setDate(d0.getDate() - 59); const rec = livres.filter(x => x.data >= hoje(d0)), g = {}; rec.forEach(x => { if (x.desc) { const q = g[sem(x.desc)] ||= { nome: x.desc, cat: x.cat, n: 0, v: 0 }; q.n++; q.v += x.valor; } });
    const lugares = Object.values(g).sort((a, b) => b.v - a.v), f = lugares.find(x => x.n >= 4); if (f) r.push({ k: 'lugar', ...f, peso: f.v * .7 });
    const fds = rec.filter(x => [0, 6].includes(new Date(x.data + 'T12:00').getDay())); if (rec.length >= 10 && soma1(fds) >= soma1(rec) * .45) r.push({ k: 'fds', cat: 'lazer', v: soma1(fds), p: Math.round(soma1(fds) / soma1(rec) * 100), peso: soma1(fds) * .4 });
    const vivas = Object.values(T.contas).filter(c => c.tipo !== 'renda' && c.tipo !== 'cartao' && c.ini <= m && (!fim(c) || fim(c) >= m)), ass = vivas.filter(c => c.tipo === 'assinatura'), va = ass.reduce((a, c) => a + mensal(c, m), 0); if (ass.length) r.push({ k: 'assina', cat: 'assinaturas', n: ass.length, v: Math.round(va), ano: Math.round(va * 12), peso: va });
    for (const c of vivas) { const l = c.vals.filter(x => x.de <= m); if (l.length > 1 && l.at(-1).v > l.at(-2).v && mi(m) - mi(l.at(-1).de) < 4) r.push({ k: 'aumento', cat: c.cat, nome: c.nome, de: l.at(-2).v, v: l.at(-1).v, ano: Math.round((l.at(-1).v - l.at(-2).v) * 12 / (c.cada || 1)), peso: (l.at(-1).v - l.at(-2).v) * 6 }); }
    const ent = resumo(T, m).ent, fixo = Math.round(vivas.reduce((a, c) => a + (c.tipo === 'variavel' ? esperado(T, c, m) / (c.cada || 1) : mensal(c, m)), 0)); if (ent && fixo) r.push({ k: 'peso', cat: 'moradia', v: fixo, p: Math.round(fixo / ent * 100), peso: fixo * .3 });
    return { cats, tot, obs: r.sort((a, b) => b.peso - a.peso), lugares: lugares.slice(0, 12) };
  }
  // Resumo em texto para o Claude ler
  function dossie(T, h, nomeCat) {
    const R$ = c => (c < 0 ? '-' : '') + 'R$ ' + (Math.abs(c) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'), m = h.slice(0, 7), s = saldo(T, h), l = [], A = analise(T, h), limpo = t => String(t || '').replace(/[\r\n<>]/g, ' ').slice(0, 60);
    l.push('Data de hoje: ' + h.split('-').reverse().join('/')); if (s !== null) { l.push('Saldo hoje: ' + R$(s)); for (const [n, i] of [['fim deste mês', 0], ['fim do 3º mês', 2], ['fim do 6º mês', 5]]) { const J = projecao(T, h, data(soma(m, i), 31)); l.push(`Saldo previsto no ${n}, contando só contas cadastradas: ${R$(J.fim)}${J.neg ? ' (fica negativo em ' + J.neg.d.split('-').reverse().join('/') + ')' : ''}`); } }
    if (T.ajustes.guardar?.v) l.push('Quer guardar por mês: ' + R$(T.ajustes.guardar.v));
    const v = Object.values(T.contas).filter(r => !fim(r) || fim(r) >= m); if (v.length) l.push('', 'CONTAS QUE SE REPETEM (nome; tipo; valor; dia; frequência):', ...v.map(r => `- ${limpo(r.nome)}; ${r.tipo}; ${r.tipo === 'variavel' ? 'cerca de ' + R$(esperado(T, r, m)) : r.tipo === 'cartao' ? 'fatura do mês ' + R$(itensCartao(T, r, m).reduce((a, x) => a + x.v, 0)) + ' já lançada' : R$(base(r, m))}; dia ${r.dia}; ${r.cada > 1 ? 'a cada ' + r.cada + ' meses' : 'todo mês'}${r.tipo === 'parcela' ? `; termina em ${fim(r)}` : ''}${cartao(T, r.via) ? '; no cartão ' + limpo(cartao(T, r.via).nome) : ''}`));
    l.push('', 'GASTOS POR CATEGORIA (pela data da compra; o mês atual inclui contas ainda não pagas):'); for (let i = 0; i < 4; i++) { const k = soma(m, -i), q = consumo(T, k), c = Object.entries(q.cats).filter(x => x[1]).sort((a, b) => b[1] - a[1]); if (c.length) l.push(`${k}${i ? '' : ' (mês atual, até agora ' + R$(q.tot - q.vir) + ')'}: total ${R$(q.tot)}; ` + c.map(([x, y]) => limpo(nomeCat(x)) + ' ' + R$(y)).join(', ') + '; entrou ' + R$(resumo(T, k).ent)); }
    const lim = Object.values(T.ajustes).filter(a => a.id.startsWith('lim-') && a.v); if (lim.length) l.push('', 'LIMITES MENSAIS: ' + lim.map(a => limpo(nomeCat(a.id.slice(4))) + ' ' + R$(a.v)).join(', '));
    if (A.lugares.length) l.push('', 'ONDE MAIS GASTOU NO DIA A DIA, ÚLTIMOS 60 DIAS (descrição; vezes; total):', ...A.lugares.map(x => `- ${limpo(x.nome)}; ${x.n}; ${R$(x.v)}`));
    const g = Object.values(T.movs).filter(x => !x.rec && !x.ent && x.data.slice(0, 7) === m).sort((a, b) => b.valor - a.valor).slice(0, 15); if (g.length) l.push('', 'MAIORES GASTOS DO DIA A DIA NESTE MÊS:', ...g.map(x => `- ${x.data.slice(8)}/${x.data.slice(5, 7)}; ${limpo(x.desc) || limpo(nomeCat(x.cat))}; ${limpo(nomeCat(x.cat))}; ${R$(x.valor)}${cartao(T, x.via) ? '; cartão' : ''}`));
    return l.join('\n');
  }
  return { analise, dossie, consumo, saldo, projecao, entende, adivinha, sem, mi, ms, soma, dias, data, hoje, fim, ocorre, base, pago, ultimos, esperado, cartao, fatura, mesDe, mensal, itensCartao, resumo };
})();
if (typeof module !== 'undefined') module.exports = Calc;
