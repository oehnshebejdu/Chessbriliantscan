# Chess Brilliant Scanner

Precisa de internet (API do Chess.com e bibliotecas do cdnjs). Não pede login nem senha.

## Rodar no Android

### Opção A: hospedagem gratuita
1. Extraia o ZIP.
2. Envie a pasta para o Netlify Drop (app.netlify.com/drop) ou para o GitHub Pages. Pode ser preciso criar uma conta gratuita.
3. Abra o link no Chrome. Menu ⋮ > "Adicionar à tela inicial".

### Opção B: no próprio celular, com Termux (instale pelo F-Droid)
    pkg install python unzip
    termux-setup-storage
    unzip ~/storage/downloads/chess-brilliant-scanner.zip -d ~/cbs
    cd ~/cbs && python -m http.server 8000
Abra http://localhost:8000 no Chrome.

Abrir o index.html direto pelo gerenciador de arquivos não é recomendado.

## Como um lance é classificado
Todas as condições precisam valer (a partir do 5º lance de cada lado):
- oferece peça ou qualidade (saldo de 2 pontos ou mais, por troca estática);
- perde no máximo 0,30 peão em relação ao melhor lance do Stockfish;
- a posição resultante não fica pior que -0,50;
- a melhor alternativa não passava de +5,00 (já não estava ganho);
- não é promoção nem lance único.

## Limites
- É uma estimativa; a fórmula do Chess.com (que considera o rating) é diferente.
- Usa Stockfish 10, versão antiga e leve. Profundidades diferentes podem mudar o resultado.
- Peça que já estava pendurada pode contar como sacrifício.
- Variantes (Chess960 etc.) ficam de fora.
- Contas grandes: analise em lotes. Partidas já analisadas são puladas.
  Para reavaliar com outra profundidade, use "Apagar análise".
- Os dados ficam só no navegador deste aparelho.

Ajuste os critérios em `engine.js`, função `isBrilliant`.
