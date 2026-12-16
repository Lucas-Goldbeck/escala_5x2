# Autenticação do Planeja Escala

## Estado atual

O repositório contém uma aplicação estática servida pelo Nginx. Não há backend, banco de usuários, provedor de identidade, rotas de sessão nem proteção de páginas. A tela visual está em `login.html`, mas não está incluída no `Dockerfile` e não autentica usuários. O formulário falha de forma fechada enquanto os endpoints de autenticação estiverem vazios em `login-config.js`.

O simulador atual mantém os dados somente em memória e os limpa ao sair ou recarregar a página. Essa lógica permanece separada da tela de login.

## Requisitos para ativar o acesso

1. Escolher e configurar um backend de autenticação real, com cadastro/gestão de usuários, recuperação de senha, expiração e revogação de sessões, limitação de tentativas e registros de auditoria.
2. Publicar a API sob a mesma origem do site (por exemplo, `/api/auth/...`) e servir o site exclusivamente por HTTPS em produção.
3. Implementar estes contratos, ou adaptar `login.js` ao contrato do provedor escolhido:
   - `POST /api/auth/login`: recebe `{ email, password, rememberMe }`; em sucesso retorna `{ authenticated: true }` e define uma sessão em cookie `HttpOnly`, `Secure`, `SameSite=Lax` e `Path=/`. Retorna `401` genérico para credenciais inválidas e `429` quando houver limitação de tentativas.
   - `POST /api/auth/password-reset`: recebe `{ email }` e retorna uma resposta genérica para evitar revelar se a conta existe.
   - `POST /api/auth/logout`: revoga a sessão no servidor e expira o cookie.
   - `GET /api/auth/session`: permite validar a sessão no servidor.
4. Proteger `/`, `/atual`, qualquer página interna e APIs no servidor ou proxy. Uma página estática/Nginx sem middleware não consegue impedir acesso direto ao simulador.
5. Adicionar no sistema um controle de encerramento de sessão que chame o endpoint de logout. Isso exige um ponto de acesso visível dentro da área autenticada.
6. Configurar proteção contra CSRF/validação de `Origin`, políticas de cookies e HTTPS no backend/proxy. O token e a senha nunca devem ser guardados em `localStorage` ou `sessionStorage`.
7. Preencher em `login-config.js` somente os caminhos públicos dos endpoints e a rota interna protegida; nenhum segredo deve ser colocado no frontend.

O login só deve ser incluído no `Dockerfile` e disponibilizado aos clientes depois que os endpoints, o bloqueio de rotas, a recuperação de senha e o logout estiverem implantados e testados em HTTPS.
