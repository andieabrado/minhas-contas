# Minhas contas

App para organizar o dinheiro do mês: saldo, contas, assinaturas, parcelas, cartões e gastos. Funciona sem internet depois da primeira abertura.

**Abrir o app:** https://andieabrado.github.io/minhas-contas/

- Os dados ficam só no aparelho de quem usa. Nada é enviado a servidores, e nada pessoal fica neste repositório.
- **Fechar no azul**: compara o começo do mês com a previsão do fim e mostra quanto dá para gastar sem terminar com menos.
- **Entradas**: salário, comissões e outras rendas variáveis, com o que já caiu separado do que ainda vai cair. Vale-refeição tem saldo próprio, e reembolsos ficam ligados à compra.
- **Como usar**: tutorial dentro do app para o dia, a semana e o mês.
- **Trazer pagamentos**: lê os avisos de pagamento que o app Atalhos juntou num arquivo e mostra tudo para conferir antes de lançar.
- **Análise**: mostra para onde vai o dinheiro, com contas feitas no próprio aparelho. Para perguntar ao Claude, o app copia a pergunta com um resumo dos dados, e a pessoa decide onde colar.
- **Extrato**: lê arquivos OFX e CSV baixados do banco, no próprio aparelho.
- **Metas e patrimônio**, conferência de cobranças repetidas, revisão de assinaturas e lembretes para o calendário.
- Em **Ajustes**: planilha, cópia de segurança, código para levar os dados de uma versão para outra e modo escuro.

## Para alterar

São arquivos simples, sem etapa de montagem. As regras de cálculo estão em `calculo.js` e as telas em `app.js`. Depois de mudar qualquer arquivo, troque o valor de `VERSAO` em `sw.js`; sem isso, os celulares continuam com a versão guardada.
