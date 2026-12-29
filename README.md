# claude-continuar

Comando `/continuar` para retomar, em uma conta do Claude, o trabalho que parou na outra. Feito para quem usa o Claude Code no app desktop com duas contas abertas no mesmo Mac.

*English: a Claude Code skill that lets a session on one Claude account pick up the work from a session on another account on the same machine. It only reads the local transcripts, and only for folders you allow. The skill and its messages are in Portuguese.*

## O meu problema

Eu tenho duas contas do Claude, com e-mails e planos diferentes: uma da empresa e uma pessoal. Preciso das duas separadas por causa do faturamento, e deixo as duas abertas ao mesmo tempo, cada uma no seu projeto.

Gosto muito de usar o Claude Code pelo app desktop. As pastas, as sessões, os artefatos e o terminal já estão ali, então eu não queria trocar de ferramenta.

Só que às vezes eu estava no meio de um trabalho e a cota da conta acabava, a de 5 horas ou a semanal. A outra conta tinha cota sobrando, mas não sabia nada daquela conversa. Eu tinha que explicar tudo de novo ou esperar.

Procurei uma solução pronta com a ajuda do Claude. Achei ferramentas para o terminal, ferramentas que pedem para fechar o app e ferramentas que sincronizam arquivos internos do Claude. Não achei uma que funcionasse no desktop com os dois apps abertos.

## Como eu resolvi

O Claude Code grava as conversas em arquivos no próprio computador. Cada conta grava na sua pasta, e por isso uma não enxerga a outra. Mas os arquivos estão todos no mesmo Mac.

O `/continuar` lê a conversa gravada pela outra conta. No dia a dia fica assim:

1. A cota acaba em uma das contas.
2. Abro a mesma pasta de projeto no outro Claude e digito `/continuar`.
3. Ele mostra as últimas conversas da outra conta naquele projeto e eu escolho uma.
4. Ele lê a conversa, confere o estado dos arquivos, diz onde parou e segue.

Não preciso preparar nada antes de a cota acabar. Funciona nos dois sentidos.

## O que você precisa ter

- macOS. Os testes automáticos rodam também no Linux, mas eu só uso no Mac.
- Node 22.18 ou mais novo para instalar. Confira com `node --version`. Depois de instalado, o `/continuar` roda a partir do Node 18.
- Duas contas do Claude com acesso ao Claude Code.
- Um perfil separado para cada conta, como explico abaixo.
- O projeto em uma pasta do computador que as duas contas consigam abrir. Sessões na nuvem não aparecem.

## Como deixar os dois Claudes abertos

Se você já tem isso, pule para a instalação.

Eu não dupliquei o aplicativo. É o mesmo `Claude.app`, aberto duas vezes com pastas de dados diferentes. A primeira conta usa o Claude normal. A segunda abre com este comando:

```bash
open -n -a Claude --env CLAUDE_CONFIG_DIR="$HOME/.claude-profiles/Pessoal" --args --user-data-dir="$HOME/ClaudePessoal"
```

São duas pastas porque cada uma guarda uma coisa. `--user-data-dir` separa o login e a janela do app. `CLAUDE_CONFIG_DIR` separa as conversas, as skills e as configurações do Claude Code.

Para não digitar isso toda vez, transformei o comando em um aplicativo com ícone próprio:

1. Abra o Editor de Script do macOS e cole:

   ```applescript
   do shell script "open -n -a 'Claude' --env CLAUDE_CONFIG_DIR=$HOME/.claude-profiles/Pessoal --args --user-data-dir=$HOME/ClaudePessoal"
   ```

2. Em Arquivo > Exportar, escolha o formato Aplicativo e salve em `~/Applications` com o nome "Claude Pessoal".
3. Abra por esse ícone, entre com a segunda conta e abra uma sessão de Code. Isso cria as pastas do perfil.

Se o login pelo navegador voltar para a janela errada, feche o outro Claude enquanto entra.

Abrir o app duas vezes desse jeito não é um recurso oficial e pode mudar em uma atualização. O [claude-multiprofile](https://github.com/jmdarre-v/claude-multiprofile) automatiza essa parte.

## Instalação

```bash
git clone https://github.com/mateusbarbozamartins/claude-continuar.git
```

```bash
cd claude-continuar
```

Informe um nome e a pasta de cada perfil. O Claude normal usa `~/.claude`:

```bash
node install.ts "Empresa=~/.claude" "Pessoal=~/.claude-profiles/Pessoal"
```

O projeto é em TypeScript e não precisa de `npm install` nem de build para usar. O instalador tira os tipos do script, copia a skill para `skills/continuar` de cada perfil e grava a lista de perfis em `~/.config/claude-continuar/config.json`. Para o nome das sessões e as subsessões da segunda conta, informe também a pasta que você usou em `--user-data-dir`:

```bash
node install.ts --app="~/ClaudePessoal"
```

Se já existir outra skill com esse nome, ele para sem alterar nada. Depois, abra uma sessão nova em cada Claude.

Para atualizar, rode `git pull` e o mesmo comando de novo. Se você tinha a primeira versão, em Python, ela é trocada automaticamente. Para remover:

```bash
node install.ts --desinstalar
```

## Uso

Na pasta do projeto, digite `/continuar`. Também dá para pedir com suas palavras, como "continua o que eu estava fazendo na outra conta".

Se a sessão foi criada sem pasta, ou se você quer uma específica, diga o nome que aparece na barra lateral:

```text
/continuar Nome da sessão
```

Se a sessão tinha subsessões, ele mostra a lista e pergunta quais você quer continuar. Elas não aparecem sozinhas na barra lateral: cada uma continua em uma sessão nova.

Na primeira vez em cada projeto, ele pergunta se pode liberar a pasta. Nenhuma pasta vem liberada. Para ver ou tirar pastas da lista, use o script na pasta deste repositório:

```bash
node skills/continuar/scripts/continuar.ts status
```

```bash
node skills/continuar/scripts/continuar.ts bloquear ~/projetos/loja
```

## Privacidade e regras

O script só lê as conversas, não acessa a internet e não mexe em login, senha ou token. Mas o trecho lido entra na sessão atual e, como qualquer mensagem, vai para a Anthropic pela conta que está em uso.

Por isso, se uma das contas é da empresa, confirme se você pode levar aquele projeto para a sua conta pessoal. Libere só as pastas em que isso é permitido. A lista vale para o `/continuar`; ela não impede que o Claude leia arquivos do seu computador por outros caminhos.

Conversas podem ter senhas que você colou. O script deixa de fora os resultados das ferramentas, mas não procura nem esconde segredos no texto.

Cada conta continua com a própria cota e a própria cobrança. Antes de usar duas contas no mesmo trabalho, leia os [termos da Anthropic](https://www.anthropic.com/legal/consumer-terms) e veja se o seu uso cabe neles. Se você só estoura a cota de vez em quando, os créditos de uso da própria conta podem resolver sem nada disto.

## Limitações

- Abre uma sessão nova que continua o trabalho. A sessão original não aparece na barra lateral da outra conta.
- Ler a conversa gasta cota da conta nova. O padrão é ler até cerca de 60 mil caracteres: o primeiro pedido, o último resumo automático e as mensagens mais recentes.
- Imagens e resultados de ferramentas não vêm junto. O Claude roda de novo o que precisar.
- Se você voltou atrás em uma conversa, as mensagens abandonadas também podem aparecer.
- Nomes e subsessões vêm do índice interno do app desktop. Se o app mudar esse índice, a lista de subsessões pode ficar vazia.
- Conversas que rodaram em um worktree fora da pasta do projeto não aparecem na lista. As de worktrees dentro do projeto aparecem.
- Não use as duas contas ao mesmo tempo nos mesmos arquivos.
- O formato das conversas é interno do Claude Code e pode mudar.

## Testes

```bash
npm ci
```

```bash
npm run typecheck
```

```bash
npm test
```

O `npm ci` só instala o verificador de tipos. Os testes usam perfis e conversas fictícios, em pastas temporárias.

## Licença

[MIT](LICENSE). Projeto independente, sem ligação com a Anthropic.
