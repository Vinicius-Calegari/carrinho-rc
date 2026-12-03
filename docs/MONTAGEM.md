# Guia de montagem — Carrinho RC ESP32

Monte com **tudo desligado** (pilhas fora do suporte, USB desconectado). Ligue a energia só no passo 6.

## Material

| Item | Qtd | Observação |
| --- | --- | --- |
| ESP32 DevKit 30 pinos (ESP32-WROOM-32) | 1 | "ESP32 Dev Module" na Arduino IDE |
| Ponte H L298N | 1 | |
| Motores DC com rodas (chassi 4WD) | 4 | 2 de cada lado |
| Suporte para 4 pilhas AA + 4 pilhas alcalinas | 1 | 6 V |
| Chave liga/desliga | 1 | no fio + das pilhas |
| LED branco 5 mm | 2 | faróis/setas |
| LED vermelho 5 mm | 2 | freio/ré |
| Resistor 47 Ω | 2 | para os LEDs brancos |
| Resistor 150 Ω | 2 | para os LEDs vermelhos |
| Buzzer **ativo** 3,3–5 V | 1 | o que apita sozinho com tensão contínua |
| Power bank + cabo micro-USB | 1 | alimentação recomendada do ESP32 (opção A) |
| Jumpers macho-fêmea / fios | — | |

## 1. Motores no L298N

Cada motor move uma roda. Os dois motores de cada lado ficam **em paralelo**: os dois fios positivos vão juntos num borne, e os dois negativos juntos no outro. As 4 saídas do L298N ficam assim:

| Borne do L298N | Fios que entram |
| --- | --- |
| OUT1 | **+** do motor dianteiro direito **e** **+** do motor traseiro direito |
| OUT2 | **−** do motor dianteiro direito **e** **−** do motor traseiro direito |
| OUT3 | **+** do motor dianteiro esquerdo **e** **+** do motor traseiro esquerdo |
| OUT4 | **−** do motor dianteiro esquerdo **e** **−** do motor traseiro esquerdo |

Assim cada lado funciona como um motor só (o L298N tem dois canais: OUT1/OUT2 e OUT3/OUT4). Não precisa mudar nada no firmware.

**Os dois motores do mesmo lado têm que girar no mesmo sentido.** Ligue os dois com a mesma polaridade (o fio "de cima" de cada motor no mesmo borne). Se, no teste, uma roda de um lado girar para frente e a outra do mesmo lado para trás, inverta os dois fios **só desse motor**. O firmware não resolve esse caso, porque os dois recebem o mesmo sinal.

Fora isso, não importa a ordem dos fios: se um lado inteiro girar ao contrário, corrige no firmware (passo 7).

## 2. Controle: L298N → ESP32

**Tire os jumpers ENA e ENB** do L298N (os dois pinos de velocidade). Sem tirar, o PWM não funciona e o carrinho anda sempre no máximo.
**Deixe o jumper do regulador 5 V** (perto do borne de energia) no lugar.

| L298N | GPIO do ESP32 |
| --- | --- |
| ENA | 25 |
| IN1 | 18 |
| IN2 | 19 |
| IN3 | 22 |
| IN4 | 23 |
| ENB | 26 |

## 3. LEDs

Cada LED: **GPIO → resistor → perna longa (+) do LED → perna curta (−) → GND**.

| LED | GPIO | Resistor |
| --- | --- | --- |
| Farol/seta esquerdo (branco) | 15 | 47 Ω |
| Farol/seta direito (branco) | 4 | 47 Ω |
| Freio/ré esquerdo (vermelho) | 33 | 150 Ω |
| Freio/ré direito (vermelho) | 17 | 150 Ω |

O GPIO 15 é um pino de boot: o LED esquerdo pode piscar rapidinho quando o ESP32 liga. É normal.
O GPIO 17 fica marcado como **TX2** ou **17** na placa de 30 pinos.

## 4. Buzzer

| Buzzer | Liga em |
| --- | --- |
| + (perna longa / fio vermelho) | GPIO 27 |
| − | GND |

Se o som ficar fraco (buzzer de 5 V), use um transistor NPN (BC547 ou 2N2222): GPIO 27 → resistor 1 kΩ → base; emissor no GND; buzzer entre 5 V e coletor.

## 5. Energia

**Regra que vale para todas as opções: o GND das pilhas, o GND do L298N e o GND do ESP32 têm que estar ligados entre si.** Sem isso os motores não respondem.

Motores, sempre: **+ das pilhas (pela chave) → borne 12V do L298N**, **− das pilhas → borne GND do L298N**.

ESP32, escolha uma:

| Opção | Como ligar | Quando usar |
| --- | --- | --- |
| **A. Power bank (recomendada)** | Cabo USB do power bank no ESP32 + um fio do GND do ESP32 ao GND do L298N | Evita reinício quando os motores arrancam |
| B. VIN direto | + das pilhas (depois da chave) no pino **VIN** do ESP32 + GND comum | Funciona com pilhas novas; pode reiniciar com pilhas fracas |
| C. Duas 18650 (7,4 V) | Trocar o suporte de pilhas; ESP32 pelo VIN como na opção B | Melhor desempenho a longo prazo |

**Não** ligue o pino 5V do L298N no ESP32: com 6 V na entrada, o regulador do L298N entrega menos de 5 V.
**Não** ligue USB do computador e pilhas no VIN ao mesmo tempo.

Power bank: alguns desligam sozinhos quando o consumo é baixo. Se o ESP32 apagar depois de alguns segundos parado, troque de power bank ou use a opção B.

## 6. Primeiro teste (rodas no ar)

1. Grave o firmware (ver [README](../README.md#firmware)).
2. Ponha o carrinho **apoiado com as rodas no ar**.
3. Abra o Monitor Serial a 115200: deve aparecer `Carrinho RC pronto.`, o motivo do último reset, `Bluetooth Classico: Carrinho_ESP32` e `BLE anunciando como: Carrinho_ESP32`.
4. Ligue a chave das pilhas. As duas luzes de freio acendem (carrinho parado).
5. Conecte pelo [controle web](https://vinicius-calegari.github.io/carrinho-rc/) ou pelo app e aperte **W** (ou empurre o joystick para frente).

## 7. Corrigir a polaridade dos motores

As quatro rodas devem girar **para frente**. O firmware já vem com o motor esquerdo invertido, que foi o que o protótipo precisou:

```cpp
static const bool INVERT_LEFT  = true;   // roda esquerda ao contrário -> troque true/false
static const bool INVERT_RIGHT = false;  // roda direita ao contrário  -> troque true/false
```

Se no seu carrinho uma roda ainda girar ao contrário, troque o valor da constante desse lado e grave de novo. Não precisa mexer em fio.

| O que acontece ao apertar W | Ajuste |
| --- | --- |
| Gira no lugar para a esquerda | troque `INVERT_LEFT` |
| Gira no lugar para a direita | troque `INVERT_RIGHT` |
| Vai de ré | troque os dois |

Se as duas rodas do **mesmo lado** girarem em sentidos opostos, o problema é a fiação de um motor, não o firmware: inverta os dois fios só desse motor (passo 1).

Se o joystick para a **direita** fizer o carrinho virar para a **esquerda**, os motores estão trocados de lado: inverta os conectores OUT1/OUT2 com OUT3/OUT4.

## 8. Ajuste de força

Com 6 V o motor não gira com PWM baixo. O firmware transforma qualquer comando diferente de zero em no mínimo 50%:

```cpp
static const int PWM_MIN_PERCENT = 50;
```

Se o carrinho só "zumbe" e não sai do lugar em velocidade baixa, aumente para 60–70. Se arrancar forte demais, diminua para 40.

## 9. Conferência final

- [ ] As 4 rodas giram para frente com o joystick para frente
- [ ] Joystick para a direita vira para a direita
- [ ] Soltar o joystick para o carrinho; as luzes de freio acendem
- [ ] STOP trava; o joystick não move até tocar em LIBERAR
- [ ] Farol, setas e alerta piscam no lado certo
- [ ] Buzina dá um toque curto
- [ ] Andando de ré, o buzzer faz bip... bip...
- [ ] W + A anda para frente curvando para a esquerda
- [ ] Fechar o app ou sair de alcance para o carrinho em menos de 0,4 s
- [ ] Monitor Serial não mostra "QUEDA DE TENSAO" ao arrancar
