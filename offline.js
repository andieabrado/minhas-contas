// Só na versão offline: guarda o app no aparelho e troca pela versão nova assim que ela chega
{
  const avisa = t => { const e = document.getElementById('pronto'); e.textContent = t; e.hidden = false; setTimeout(() => { e.hidden = true; }, 6000); };
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker, nova = !sw.controller; let reg = null, trocar = false, foi = false;
    const livre = () => !document.querySelector('dialog[open]') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const troca = () => { if (trocar && !foi && livre()) { foi = true; location.reload(); } };   // nunca no meio de um lançamento
    if (!nova) sw.addEventListener('controllerchange', () => { trocar = true; troca(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { troca(); reg?.update().catch(() => {}); } });
    setInterval(troca, 2000);
    sw.register('sw.js').then(r => { reg = r; r.update().catch(() => {}); return sw.ready; }).then(() => { if (nova) avisa('Tudo guardado: já funciona sem internet.'); }).catch(() => avisa('Não consegui guardar o app. Verifique a internet e abra de novo.'));
    window.atualizaApp = diz => { diz('Procurando…'); (reg ? reg.update() : Promise.reject()).then(r => diz(r.installing || r.waiting || trocar ? 'Achei uma versão nova. O app vai recarregar sozinho.' : 'Você já tem a versão mais nova.')).catch(() => diz('Não consegui verificar. Confira a internet.')); };
  }
  navigator.storage?.persist?.().catch(() => {});
}
