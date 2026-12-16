# Autenticação do Planeja Escala

## Conta única

O backend próprio está em `server.js` e aceita uma conta por instância. O e-mail inicial é `gcont@jornada.com`; a senha chega somente pela variável secreta `AUTH_PASSWORD`. A senha não fica no repositório nem no ZIP. O servidor deriva um hash scrypt com salt aleatório na inicialização, remove a variável do ambiente do processo e compara as tentativas em tempo constante.

Configure estas variáveis no serviço do EasyPanel antes do deploy:

| Variável | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `8080` |
| `AUTH_EMAIL` | `gcont@jornada.com` |
| `AUTH_PASSWORD` | Senha inicial, cadastrada no campo secreto do EasyPanel |
| `APP_ALLOWED_HOSTS` | `planejaescala.com,www.planejaescala.com` |

O exemplo sem segredo está em `.env.example`. Não copie a senha para o código, para um arquivo `.env` versionado ou para o ZIP. A senha fornecida é curta; antes de expor o endereço publicamente, recomendo trocá-la por uma senha longa e exclusiva.

## Sessões e proteção

- `POST /api/auth/login` valida o e-mail e a senha e cria uma sessão aleatória em memória. A resposta define um cookie `HttpOnly`, `Secure` em produção, `SameSite=Lax` e `Path=/`.
- `GET /api/auth/session` valida a sessão atual.
- `POST /api/auth/logout` revoga a sessão e expira o cookie.
- `POST /api/auth/password-reset` retorna indisponível enquanto um serviço de envio de e-mail não estiver configurado. O link da tela informa essa limitação; nenhum e-mail fictício é enviado.
- As páginas `/`, `/index.html`, `/atual` e `/atual/index.html`, além de `app.js`, `styles.css` e `auth-client.js`, exigem sessão. O servidor redireciona visitantes ao login antes de servir o simulador.
- As páginas e APIs aceitam somente a origem configurada. Em produção, o servidor recusa HTTP e espera HTTPS no proxy do EasyPanel.
- O botão **Sair** invalida a sessão e a navegação descarrega a página, acionando a limpeza dos dados temporários já existente no simulador.

As sessões ficam em memória: reiniciar ou recriar o contêiner encerra todas as sessões. Use uma réplica para este serviço; várias réplicas precisariam de um armazenamento de sessão compartilhado.

## Implantação no EasyPanel

O `Dockerfile` agora inicia o servidor Node na porta `8080`. No serviço App:

1. Configure as variáveis acima em **Environment**, marcando `AUTH_PASSWORD` como segredo.
2. Use a fonte ZIP/Git com `Dockerfile` na raiz e Build Path `/`.
3. Em **Domains**, configure o domínio e destino `8080`; habilite HTTPS/Let's Encrypt. Mantenha `APP_ALLOWED_HOSTS` alinhado ao hostname publicado.
4. Faça o deploy somente depois de salvar as variáveis. Sem `AUTH_PASSWORD` ou `APP_ALLOWED_HOSTS` em produção, o servidor encerra a inicialização.

Para testar localmente, defina `AUTH_PASSWORD` como variável temporária no shell e execute `npm start`. A prévia estática com `python -m http.server` continua útil para visualizar a interface, mas não fornece login real nem protege o simulador.
