# GCONT · Jornadas & Escalas

Simulador temporário, em português, para clientes compararem jornadas e cobertura operacional. A interface e os cálculos são HTML, CSS e JavaScript estáticos. `server.js` fornece a API própria de autenticação e protege as páginas internas. As bibliotecas de navegador são servidas localmente; as dependências npm são usadas apenas para gerar os bundles durante o desenvolvimento.

## Executar localmente

Para visualizar a interface sem iniciar a API, com Python instalado na pasta do projeto:

```powershell
python -m http.server 8080
```

Abra `http://localhost:8080`.
O atalho `http://localhost:8080/atual` abre a seção **Escala atual**.

Essa prévia estática não autentica usuários nem protege as páginas. Para executar a aplicação com autenticação, configure `AUTH_PASSWORD` no ambiente e inicie `node server.js` (ou `npm start`). Em produção, configure também `NODE_ENV`, `PORT` e `APP_ALLOWED_HOSTS` conforme [AUTHENTICATION.md](AUTHENTICATION.md).

## Privacidade da sessão

Empresas, CNPJ, nomes, jornadas e salários ficam em memória no navegador e não são enviados nem persistidos. O simulador não usa `localStorage`, `sessionStorage` ou `IndexedDB`, e não implementa analytics ou telemetria. A autenticação é separada: envia e-mail e senha à API da mesma origem, usa cookie de sessão `HttpOnly` e não grava credenciais no navegador. Em produção, o acesso exige HTTPS. Atualizar, fechar, sair da página ou encerrar sessão apaga os dados temporários do simulador.

Os botões de exportação geram arquivos locais somente após ação do usuário. Excel, CSV, PDF e JSON podem conter dados empresariais e pessoais; guarde os arquivos com cuidado. O arquivo Excel inclui abas para empresas, operação e empregados e pode ser importado novamente. Um arquivo JSON também pode restaurar uma sessão. **Limpar simulação** apaga os empregados, horários e resultados da empresa ativa, mantendo o cadastro das empresas até o fim da sessão.

## O que a tela oferece

- Parâmetros da operação: dias, abertura, fechamento, pessoas simultâneas necessárias, referência semanal opcional e ciclo de 1, 2 ou 4 semanas.
- Cadastro de várias empresas em memória, com validação de CNPJ numérico e alfanumérico e parâmetros informados de acordo/convenção por empresa.
- Cadastro de empregados com nome, código, admissão, cargo, equipe, salário e forma de pagamento.
- Meta geral opcional de pessoas simultâneas para calcular a demanda e comparar a cobertura nos horários de operação.
- Descrição da escala atual e proposta por empregado, com dias, horários, intervalo e equipe/turno opcional.
- Modelos configuráveis 5x2, 6x1, 12x36 e personalizado, com grade editável por semana.
- Comparação de horas líquidas, dias trabalhados, folgas, valores-hora informativos e cobertura por blocos de uma hora.
- Aba Cálculos por competência, com total estimado de salários, divisores e valores-hora para Hoje, Fase 1 (42h) e Fase 2 (40h), horas extras mensais projetadas e exportação dedicada em Excel e PDF.
- Calendário mensal com feriados nacionais e feriados locais informados pelo usuário; média mensal de horas extras e variáveis pode ser usada para mostrar uma estimativa separada do reflexo no DSR.
- Checklist de preenchimento, dimensionamento descritivo com demanda, lacunas de cobertura e equivalência horária indicativa.
- Importação de empregados por planilha, exportação Excel da sessão, CSV, backup JSON e relatório PDF com os dados e a cobertura.
- Alertas para dados ausentes, cobertura abaixo da meta e divergência entre o modelo escolhido e a grade.
- Fórmula explícita para a demanda bruta de cobertura: duração da operação multiplicada pela meta geral nos dias selecionados.

## Premissas e limites

A grade de quatro semanas é uma aproximação de ciclo mensal, sem datas reais. A cobertura usa blocos de uma hora; se um intervalo cruza qualquer parte de um bloco, a pessoa não conta naquele bloco. A grade semanal não aplica feriados, faltas ou ausências. Os resultados são aritmética descritiva dos dados informados, sem inferência ou conclusão jurídica.

Os valores-hora e custos da aba Cálculos são estimativas aritméticas: salário mensal dividido pelo divisor de referência da jornada, adicional informado no cadastro da empresa e horas extras mensais projetadas como a diferença semanal multiplicada por cinco. O custo estimado não inclui encargos ou reflexos. Quando há média mensal de variáveis informada, o DSR aparece separado pela proporção de domingos e feriados sobre os dias úteis da competência, seguindo a metodologia visual do sistema de referência. A Portaria MTE nº 2.041/2026, art. 11, § 7º, descreve o reflexo das parcelas variáveis como um sexto do total apurado na semana; confira a regra aplicável antes de usar a estimativa mensal. O calendário lista feriados nacionais e datas locais adicionadas. Os divisores de referência seguem o Decreto nº 13.173/2026, art. 5º, e podem ser afetados por condição mais favorável ou instrumento coletivo. A aplicação não determina horas extras devidas nem quadro definitivo. Consulte a [Portaria MTE nº 2.041/2026](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/legislacao/portarias-1/portarias-vigentes-3/Portaria2041de19denovembrode2026.pdf#page=5) e o [Decreto nº 13.173/2026](https://planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13173.htm) antes de aplicar a metodologia.

## Identidade visual

A página usa preto, amarelo `#FAD32B`, branco e tons neutros. O cabeçalho exibe o logo completo original em `assets/GCONT.png`. O rodapé reserva um espaço separado para o símbolo isolado “G” (`assets/gcont-symbol.png`), que ainda não está disponível; até lá, usa fallback textual. A imagem completa é exibida como foi adicionada, sem recriação ou alteração.

## Bibliotecas locais

As bibliotecas de planilhas, PDF e animação são servidas a partir de `assets/vendor`; não há carregamento de CDN durante o uso. A tela de login usa Motion para animar a confirmação de acesso. Para regenerar o bundle local após atualizar dependências, execute `npm install` e `npm run build:login-motion`. Versões e licenças estão registradas em [THIRD_PARTY_NOTICES.md](assets/vendor/THIRD_PARTY_NOTICES.md).

O `Dockerfile` prepara o serviço Node para o EasyPanel na porta `8080`. Configure a senha como segredo de ambiente e os domínios permitidos antes de publicar; os passos estão em [AUTHENTICATION.md](AUTHENTICATION.md).
