AGENDA CRAN — PORTAL DO PROFISSIONAL
Versão 1.1.0
Firebase: cran2026

OBJETIVO
Este é um PWA separado do Sistema CRAN principal. Ele foi feito para fisioterapeutas,
psicólogos, fonoaudiólogos, nutricionistas e demais profissionais acessarem somente:
- agenda do dia e da semana;
- pacientes atribuídos ao próprio usuário;
- telefone, modalidade, classificação e observações;
- registro de realizado, falta e cancelamento;
- observações profissionais;
- solicitação de alta.

O portal NÃO mostra fila de espera, arquivo morto, usuários, profissionais, relatórios
administrativos ou pacientes de outros profissionais.

TESTE IMEDIATO NO VS CODE
1. Extraia todos os arquivos em uma pasta.
2. Abra a pasta completa no VS Code.
3. Abra index.html com a extensão Live Server.
4. Na tela de login, clique em "Abrir demonstração".
5. O sistema carregará 8 pacientes fictícios e 15 agendamentos simulados.
6. Teste marcação de realizado, falta, cancelamento, observações e solicitação de alta.

O modo demonstração usa somente o localStorage do navegador e NÃO grava dados no Firebase.
Para voltar ao estado inicial, use o botão "Reiniciar dados" no aviso de demonstração.

TESTE COM DADOS REAIS
1. No Sistema CRAN principal, cadastre um profissional.
2. Crie um usuário com perfil "Profissional" e vincule-o ao cadastro profissional.
3. Encaminhe pacientes da fila para esse profissional.
4. Faça agendamentos para os pacientes vinculados.
5. Entre neste portal usando o mesmo e-mail e senha do profissional.

O portal consulta o mesmo Firebase cran2026. As mudanças feitas pelo profissional aparecem
no sistema principal e nos relatórios.

REGRAS DO FIRESTORE
A versão atual das regras do Sistema CRAN já permite:
- leitura de pacientes, atendimentos e agendamentos do próprio profissional;
- alteração de situação e observação dos próprios agendamentos;
- observação profissional e solicitação de alta no próprio atendimento.

O arquivo firestore-rules-necessarias.txt contém uma cópia para conferência. Não publique
regras antigas por cima de alterações mais recentes sem revisar primeiro.

PUBLICAR NO GITHUB PAGES
Os caminhos do PWA são relativos, portanto o portal pode funcionar em um repositório do
GitHub Pages.

Depois da publicação, adicione o domínio do site em:
Firebase > Authentication > Configurações > Domínios autorizados

Exemplo de domínio:
99eliel.github.io

PUBLICAR EM UM SEGUNDO FIREBASE HOSTING
ATENÇÃO: não publique este portal sobre o Hosting do sistema administrativo.
O firebase.json usa o target "agenda-cran" justamente para exigir um site separado.

1. Entre no Firebase Console > Hosting e crie um novo site.
   Sugestão de ID: agenda-cran-profissional
   O ID precisa estar disponível globalmente.

2. No terminal da pasta, execute:
   firebase login

3. Vincule o target ao ID criado:
   firebase target:apply hosting agenda-cran agenda-cran-profissional

4. Publique somente o portal:
   firebase deploy --only hosting:agenda-cran

Se você escolher outro ID para o site, substitua agenda-cran-profissional no comando.

ARQUIVOS
- index.html: estrutura visual.
- styles.css: layout responsivo.
- app.js: login, agenda, pacientes, ações e modo demonstração.
- firebase-config.js: conexão com cran2026.
- manifest.webmanifest: instalação PWA.
- sw.js: cache do aplicativo e atualização.
- icon-192.png e icon-512.png: ícones do PWA.
- version.json: controle de versão.
- firebase.json: configuração segura para um segundo Hosting.
- .firebaserc: projeto Firebase padrão.
- dados-simulados.json: referência dos dados fictícios incluídos.
- firestore-rules-necessarias.txt: regras necessárias para o portal.

SEGURANÇA
Mesmo que alguém altere o código no navegador, as regras do Firestore devem limitar o acesso
pelos campos profissionalId e pelo perfil vinculado em usuarios/{UID}.

Os dados demonstrativos são totalmente fictícios. Não coloque exportações reais de pacientes
no repositório público.

CRÉDITO
Sistema desenvolvido e emprestado por Eliel do Carmo.
