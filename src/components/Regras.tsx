export function Regras() {
  return (
    <ul className="rules">
      <li><strong>Na sua vez:</strong> compre do monte ou pegue o lixo inteiro, baixe se quiser e descarte uma carta.</li>
      <li><strong>Jogos:</strong> só sequências do mesmo naipe, com 3 cartas ou mais e no máximo um curinga. Trinca não vale.</li>
      <li><strong>Curinga:</strong> qualquer 2. O 2 do mesmo naipe, no lugar do 2, não suja o jogo.</li>
      <li><strong>Canastra:</strong> 7 cartas ou mais. Limpa vale 200, suja 100, de Ás a 2 limpa (as 13 cartas do naipe) 500, de Ás a Ás limpa 1.000.</li>
      <li><strong>Primeiro morto da dupla:</strong> direto ou com descarte.</li>
      <li><strong>Segundo morto da mesma dupla:</strong> só direto, baixando todas as cartas.</li>
      <li><strong>Último morto da mesa:</strong> só com 3 cartas ou mais no monte.</li>
      <li><strong>Bater:</strong> depois que os dois mortos saírem e com uma canastra limpa. Vale 100.</li>
      <li><strong>Vulnerável:</strong> com 1.500 pontos, a primeira baixada da rodada precisa somar 75.</li>
      <li><strong>Pontos das cartas:</strong> Ás 15; 2 e de 8 a Rei 10; de 3 a 7 valem 5.</li>
      <li><strong>Fim da rodada:</strong> se ninguém bater até o monte acabar, ninguém paga as cartas da mão.</li>
      <li><strong>Fim da partida:</strong> 3.000 pontos.</li>
    </ul>
  )
}
