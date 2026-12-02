# Carrinho RC â€” Controle Web

Controle do Carrinho RC ESP32 pelo navegador, via Bluetooth Low Energy (Web Bluetooth).

**Abrir:** https://vinicius-calegari.github.io/carrinho-rc/

## Requisitos

- **Google Chrome** ou **Microsoft Edge** (Windows 10/11, macOS, Android). NÃ£o funciona no Firefox nem no iPhone.
- Computador ou celular com Bluetooth ligado.
- ESP32 com o firmware do carrinho (BLE, Nordic UART Service).

## Uso

1. Ligue o carrinho.
2. Abra a pÃ¡gina e clique em **Conectar**.
3. Escolha `Carrinho_ESP32` na janela do navegador.
4. Dirija com o joystick na tela ou pelo teclado.

| Tecla | AÃ§Ã£o |
| --- | --- |
| `W`/`S` + `A`/`D` (ou setas) | frente/ré virando ao mesmo tempo; `A`/`D` sozinho gira no lugar; soltar = para |
| `EspaÃ§o` | STOP / LIBERAR |
| `H` | buzina |
| `L` | farol |
| `Q` / `E` | seta esquerda / direita |
| `Z` | alerta |
| `1`â€“`9`, `0` | velocidade 10â€“90%, 100% |

## Protocolo

ServiÃ§o `6E400001-B5A3-F393-E0A9-E50E24DCCA9E`. A pÃ¡gina escreve comandos de texto em `6E400002-â€¦` e recebe `READY`, `STOP:0`, `STOP:1` em `6E400003-â€¦`.

`M:<esq>:<dir>` (âˆ’100 a 100, a cada 100 ms), `STOP`, `RELEASE`, `LIGHT:0|1`, `LEFT:0|1`, `RIGHT:0|1`, `HAZARD:0|1`, `H`.

Sem `M:` por 350 ms, o carrinho para sozinho.
