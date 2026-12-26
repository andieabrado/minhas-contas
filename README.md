# Minhas contas

App para organizar o dinheiro do mês: saldo, contas, assinaturas, parcelas, cartões e gastos. Funciona sem internet depois da primeira abertura.

**Abrir o app:** https://andieabrado.github.io/minhas-contas/

- Os dados ficam só no aparelho de quem usa. Nada é enviado a servidores, e nada pessoal fica neste repositório.
- **Análise**: mostra para onde vai o dinheiro, com contas feitas no próprio aparelho. Para perguntar ao Claude, o app copia a pergunta com um resumo dos dados, e a pessoa decide onde colar.
- Em **Ajustes**: planilha, cópia de segurança, código para levar os dados de uma versão para outra e modo escuro.

## Para alterar

São arquivos simples, sem etapa de montagem. As regras de cálculo estão em `calculo.js` e as telas em `app.js`. Depois de mudar qualquer arquivo, troque o valor de `VERSAO` em `sw.js`; sem isso, os celulares continuam com a versão guardada.
