# GCONT · Jornadas & Escalas

Simulador temporário, em português, para clientes compararem jornadas e cobertura operacional. A página é uma aplicação estática em HTML, CSS e JavaScript, sem dependências de build nem integração de servidor para os cálculos.

## Executar localmente

Com Python instalado, na pasta do projeto:

```powershell
python -m http.server 8080
```

Abra `http://localhost:8080`.
O atalho `http://localhost:8080/atual` abre a seção **Escala atual**.

## Privacidade da sessão

Empresas, CNPJ, nomes, jornadas e salários ficam em memória enquanto a página está aberta. A aplicação não usa banco de dados, cookies, `localStorage`, `sessionStorage` ou `IndexedDB`, não envia os campos e não implementa analytics ou telemetria. A política CSP bloqueia conexões de rede iniciadas pelo JavaScript (`connect-src 'none'`). Atualizar, fechar ou sair da página apaga os dados da sessão.

Os botões de exportação geram arquivos locais somente após ação do usuário. Excel, CSV, PDF e JSON podem conter dados empresariais e pessoais; guarde os arquivos com cuidado. O arquivo Excel inclui abas para empresas, operação, empregados e metas por faixa e pode ser importado novamente. Um arquivo JSON também pode restaurar uma sessão. **Limpar simulação** apaga os empregados, horários e resultados da empresa ativa, mantendo o cadastro das empresas até o fim da sessão.

## O que a tela oferece

- Parâmetros da operação: dias, abertura, fechamento, pessoas simultâneas necessárias, referência semanal opcional e ciclo de 1, 2 ou 4 semanas.
- Cadastro de várias empresas em memória, com validação de CNPJ numérico e alfanumérico e parâmetros informados de acordo/convenção por empresa.
- Cadastro de empregados com nome, código, admissão, cargo, equipe, salário e forma de pagamento.
- Meta de cobertura variável por dia e faixa horária, com uma meta padrão opcional repetida nas semanas do ciclo.
- Descrição da escala atual e proposta por empregado, com dias, horários, intervalo e equipe/turno opcional.
- Modelos configuráveis 5x2, 6x1, 12x36 e personalizado, com grade editável por semana.
- Comparação de horas líquidas, dias trabalhados, folgas, valores-hora informativos e cobertura por blocos de uma hora.
- Checklist de preenchimento, dimensionamento descritivo com demanda, lacunas de cobertura e equivalência horária indicativa.
- Importação de empregados por planilha, exportação Excel da sessão, CSV, backup JSON e relatório PDF com os dados e a cobertura.
- Alertas para dados ausentes, cobertura abaixo da meta e divergência entre o modelo escolhido e a grade.
- Fórmula explícita para a demanda bruta de cobertura: soma da duração de cada faixa multiplicada pela meta informada para aquele dia e horário.

## Premissas e limites

A grade de quatro semanas é uma aproximação de ciclo mensal, sem datas reais. A cobertura usa blocos de uma hora; se um intervalo cruza qualquer parte de um bloco, a pessoa não conta naquele bloco. A grade semanal não aplica feriados, faltas ou ausências. Os resultados são aritmética descritiva dos dados informados, sem inferência ou conclusão jurídica.

Os valores-hora são aritmética informativa baseada no salário e no divisor informados. A aplicação não determina horas extras devidas, custos de folha ou quadro definitivo e não presume limites legais.

## Identidade visual

A página usa preto, amarelo `#FAD32B`, branco e tons neutros. O cabeçalho exibe o logo completo original em `assets/GCONT.png`. O rodapé reserva um espaço separado para o símbolo isolado “G” (`assets/gcont-symbol.png`), que ainda não está disponível; até lá, usa fallback textual. A imagem completa é exibida como foi adicionada, sem recriação ou alteração.

## Bibliotecas locais

As bibliotecas de planilhas e PDF são servidas a partir de `assets/vendor`; não há carregamento de CDN durante o uso. Versões e licenças estão registradas em [THIRD_PARTY_NOTICES.md](assets/vendor/THIRD_PARTY_NOTICES.md).

A publicação em endereço de clientes e a configuração de hospedagem não fazem parte deste repositório.
