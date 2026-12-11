# Zeus Espeteria - prototipo de testes (Spark)
Somente projeto zeus-espeteria-teste. Nao usar em producao.
1. Publique firestore.rules no Firestore do projeto de TESTES.
2. Authentication > Usuarios: crie o administrador (email e senha). Copie o UID.
3. Firestore > crie colecao admins, documento com ID igual ao UID do administrador, campo active boolean true.
4. Envie os arquivos da raiz deste ZIP ao repositorio de testes e habilite Pages (main / root).
5. Entre como administrador, cadastre produtos ficticios e inicie as vendas.
6. Authentication > crie funcionario com email joao@zeus-teste.invalid e senha de pelo menos 6 caracteres. Copie UID. No menu Funcionarios do app, vincule UID e nome. Login do funcionario: joao e senha.
7. Mantenha a pagina principal do administrador aberta e conectada durante os testes. Ela processa as solicitacoes dos funcionarios em transacoes. Abra funcionario em outro navegador/perfil. Nao use a mesma sessao de navegador.
8. Teste abertura, produtos, pagamento, uniao, historico, encerramento e desativacao.
Limitacoes: prototipo sem servidor pago. Administrador offline = pedidos pendentes; nao ha garantia de processamento em segundo plano. Logout bloqueado na interface, nao impede limpeza de dados; encerramento automatico depende de conexao. Sem relatorio filtrado, sessao persistente por expediente ou auditoria completa. Comandas a pagar, cancelamento e transferencias ficam com administrador. Regras nao validadas no emulador; nao implantar em producao antes de testes. Nao copie dados reais. O documento unico original continua sujeito ao limite de tamanho do Firestore.
