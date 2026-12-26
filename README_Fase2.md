# Wild Runners — Fase 2 (pista e cartas)

Base: pacote Wild_Runners_Fase2_Pista.zip e CenarioBackground.tsx salvo anteriormente.

## Instalação

Substitua os dois arquivos mantendo os caminhos:
- app/mapa.tsx
- components/Cenarios/CenarioBackground.tsx

Se houver alterações locais, use o patch a partir da raiz do projeto. Primeiro confira com `git apply --check fase2_ajustes.patch` e depois execute `git apply fase2_ajustes.patch`. Caso haja conflito, preserve suas mudanças locais e integre os trechos manualmente. Não é necessário instalar bibliotecas novas.

## Mudanças

- As três camadas da cidade sobem 16 dp, alinhadas ao topo da pista. O céu, o movimento do parallax e a linha de colisões permanecem nos valores anteriores.
- O mesmo componente de carta é utilizado no modo offline e online. A imagem fica em uma camada absoluta permanente, a sombra tem apenas 24% de opacidade, a recarga é exibida em segundos e o custo permanece visível.
- O cadeado do Swap offline acompanha o estado ativo global, inclusive quando um bot inicia a carta. O cadeado e o contador podem coexistir.
- No online, o cadeado acompanha o período de animação do evento alpha15-swap recebido da AWS (até 540 ms). O bloqueio de envio durante esse período é local. Não modifica a política de concorrência do servidor nem adiciona um lock global sincronizado antes da confirmação da AWS.

## Testes no aparelho

1. Offline: usar uma carta com boost suficiente. Conferir se a mesma imagem permanece e o contador decresce até voltar ao estado livre.
2. Usar Swap e conferir cadeado e contador durante o efeito. Aguardar um bot usar Swap e confirmar que o cadeado aparece mesmo sem cooldown próprio.
3. Confirmar que, sem boost, a imagem continua visível. Conferir a recarga mesmo quando não há boost.
4. Online: confirmar cooldown retornado pela AWS e cadeado durante uma troca confirmada entre quaisquer corredores.
5. Confirmar a nova altura do cenário e conferir que carros, HUD e posição das rodas permanecem iguais. Testar outras cidades e tamanhos de tela.
6. Conferir tutorial, revancha e navegação.

Verificação realizada: sintaxe TSX e aplicação do patch sobre a base indicada. Sem execução do app Android ou acesso ao projeto completo para validação de tipos e integração.
