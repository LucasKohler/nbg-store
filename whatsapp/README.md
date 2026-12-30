# nbg-whatsapp

Serviço base em Cloudflare Worker (TypeScript, sem dependências) para avisos de pedidos da NBG Store no Telegram.

## Publicação

1. Criar o banco D1:

   ```
   npx wrangler d1 create nbg-whatsapp
   ```

2. Copiar o `database_id` devolvido para `wrangler.jsonc`, no lugar de `PREENCHER`.
3. Aplicar a migração no banco remoto:

   ```
   npx wrangler d1 migrations apply nbg-whatsapp --remote
   ```

4. Publicar o Worker:

   ```
   npx wrangler deploy
   ```

5. Cadastrar os segredos, um por vez, sem colocá-los no repositório:

   ```
   npx wrangler secret put NUVEMSHOP_TOKEN
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_SEGREDO
   ```

   Os demais segredos previstos no contrato (`META_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`) entram quando as etapas da Meta forem publicadas.

6. Ajustar os valores comuns em `vars` no `wrangler.jsonc` (`NUVEMSHOP_LOJA_ID`, `TELEGRAM_CHAT_ID`, `URL_PUBLICA`, `FRETES_MOTOBOY`, `INSTRUCOES_RETIRADA` etc.). Enquanto faltar a configuração essencial o ciclo não faz nada.

## Conferir

- Logs ao vivo: `npx wrangler tail`.
- Descobrir o id do grupo: com `TELEGRAM_CHAT_ID` vazio e o webhook registrado via `URL_PUBLICA`, enviar `/id` no grupo.
- Conferir o banco:

  ```
  npx wrangler d1 execute nbg-whatsapp --remote --command "select nome, valor from estado"
  ```

- Testes locais (da raiz do repositório): `npm test`.

No atendimento pelo Telegram, a reação de aceite usa 👍.
