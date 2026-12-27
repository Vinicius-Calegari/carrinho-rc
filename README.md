<h1 align="center">🚗 Carrinho RC ESP32</h1>

<p align="center">
  Carrinho controlado por Bluetooth, com ESP32, ponte H L298N, faróis, setas, luz de freio, buzina e bip de ré.<br>
  Dirija pelo <b>navegador</b>, pelo <b>app de celular</b> ou por qualquer terminal Bluetooth.
</p>

<p align="center">
  <a href="https://vinicius-calegari.github.io/carrinho-rc/"><b>▶ Abrir o controle web</b></a> ·
  <a href="https://www.linkedin.com/feed/update/urn:li:activity:7534398514991374336/"><b>Ver o carrinho andando (vídeo)</b></a>
</p>

<p align="center">
  <img alt="ESP32" src="https://img.shields.io/badge/ESP32-Arduino_Core_3.x-E7352C?logo=espressif&logoColor=white">
  <img alt="Bluetooth" src="https://img.shields.io/badge/Bluetooth-Cl%C3%A1ssico_%2B_BLE-0082FC?logo=bluetooth&logoColor=white">
  <img alt="React Native" src="https://img.shields.io/badge/App-React_Native_%2F_Expo-61DAFB?logo=react&logoColor=black">
  <img alt="Web Bluetooth" src="https://img.shields.io/badge/Web-Web_Bluetooth-4285F4?logo=googlechrome&logoColor=white">
</p>

Projeto da disciplina do primeiro período de Engenharia de Controle e Automação na UFLA. O grupo ajudou a conseguir os componentes; a montagem, as ligações, o firmware, o app e o controle web foram feitos por mim, Vinícius Calegari.

---

## Sumário

- [Funcionalidades](#funcionalidades)
- [Como funciona](#como-funciona)
- [Hardware](#hardware)
- [Ligações](#ligações)
- [Firmware](#firmware)
- [Controle web](#controle-web)
- [App de celular](#app-de-celular)
- [Protocolo de comandos](#protocolo-de-comandos)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Problemas comuns](#problemas-comuns)
- [Autor](#autor)

## Funcionalidades

| | |
| --- | --- |
| 🕹️ **Direção "modo carro"** | Frente/ré e curva ao mesmo tempo (`W` + `A`); virar sozinho gira no lugar; ré curvando como um carro de verdade |
| 📶 **Dois Bluetooth ao mesmo tempo** | Bluetooth Clássico (SPP) e BLE ligados juntos: Android usa qualquer um, iPhone e navegador usam BLE |
| 🌐 **Controle pelo navegador** | Página no GitHub Pages com joystick e teclado, sem instalar nada (Chrome/Edge) |
| 📱 **App de celular** | React Native (Expo) com busca automática, joystick, luzes e STOP |
| 🛑 **STOP com trava** | Botão de emergência trava os motores até tocar em LIBERAR; soltar o joystick só para |
| 🔒 **Failsafe** | Sem comando por 350 ms, ou se a conexão cair, os motores param na hora |
| 💡 **Luzes** | Faróis, setas, pisca-alerta e luz de freio/ré automática |
| 🔊 **Buzina e bip de ré** | Buzina curta e bip... bip... automático enquanto anda de ré |
| 🔋 **Feito para 4 pilhas (6 V)** | PWM mínimo ajustável e diagnóstico de queda de tensão no Monitor Serial |

## Como funciona

```mermaid
flowchart LR
    subgraph Controles
        W["🌐 Página web<br/>(Chrome / Edge)"]
        A["📱 App React Native<br/>(Android / iOS)"]
        T["⌨️ Terminal Bluetooth<br/>(Serial / nRF Connect)"]
    end

    subgraph ESP32["ESP32 DevKit"]
        BLE["BLE<br/>Nordic UART"]
        SPP["Bluetooth Clássico<br/>SPP"]
        P["Interpretador<br/>de comandos"]
        F["Failsafe 350 ms<br/>+ trava STOP"]
    end

    W -- BLE --> BLE
    A -- BLE --> BLE
    A -- "Clássico (Android)" --> SPP
    T --> SPP
    T --> BLE
    BLE --> P
    SPP --> P
    P --> F
    F --> L298N["Ponte H L298N"] --> M["4 motores<br/>2 à esquerda / 2 à direita"]
    P --> LED["Faróis, setas,<br/>freio/ré"]
    P --> BZ["Buzzer<br/>(buzina + bip de ré)"]
```

O controle calcula a velocidade de cada roda e manda `M:<esquerda>:<direita>` a cada 100 ms. O ESP32 só executa: aplica o PWM em cada motor, acende as luzes de freio e ré e toca o bip de ré. Assim, ajustes na forma de dirigir são feitos na página ou no app, sem regravar o ESP32.

## Hardware

| Item | Qtd | Observação |
| --- | --- | --- |
| ESP32 DevKit 30 pinos (ESP32-WROOM-32) | 1 | "ESP32 Dev Module" na Arduino IDE |
| Ponte H L298N | 1 | jumpers ENA e ENB **removidos** |
| Chassi 4WD com 4 motores DC | 1 | 2 motores por lado, ligados em paralelo |
| Suporte + 4 pilhas AA alcalinas | 1 | 6 V para os motores |
| Chave liga/desliga | 1 | no + das pilhas |
| LED branco 5 mm + resistor 47 Ω | 2 | faróis/setas |
| LED vermelho 5 mm + resistor 150 Ω | 2 | freio/ré |
| Buzzer **ativo** 3,3–5 V | 1 | |
| Power bank + cabo micro-USB | 1 | alimentação recomendada do ESP32 |

## Ligações

| Função | GPIO | Liga em |
| --- | --- | --- |
| ENA (PWM lado direito) | 25 | L298N ENA |
| IN1 / IN2 | 18 / 19 | L298N IN1 / IN2 → OUT1/OUT2 = 2 motores do lado **direito** (em paralelo) |
| ENB (PWM lado esquerdo) | 26 | L298N ENB |
| IN3 / IN4 | 22 / 23 | L298N IN3 / IN4 → OUT3/OUT4 = 2 motores do lado **esquerdo** (em paralelo) |
| Farol/seta esquerdo | 15 | resistor 47 Ω → LED branco → GND |
| Farol/seta direito | 4 | resistor 47 Ω → LED branco → GND |
| Freio/ré esquerdo | 33 | resistor 150 Ω → LED vermelho → GND |
| Freio/ré direito | 17 (TX2) | resistor 150 Ω → LED vermelho → GND |
| Buzzer | 27 | + do buzzer (− no GND) |

**Motores (4WD):** cada motor move uma roda, e os dois de cada lado ficam em paralelo. **OUT1** recebe o + dos 2 motores direitos e **OUT2** o − deles. **OUT3** recebe o + dos 2 motores esquerdos e **OUT4** o − deles.

**Energia:** pilhas (pela chave) → borne 12V do L298N; ESP32 pelo USB do power bank. **O GND das pilhas, do L298N e do ESP32 precisa ser comum.** Não use a saída 5V do L298N para o ESP32: com 6 V na entrada, ela fica abaixo de 5 V.

O passo a passo completo, com opções de alimentação, teste com as rodas no ar e ajustes, está em **[docs/MONTAGEM.md](docs/MONTAGEM.md)**.

## Firmware

📄 [`firmware/carrinho_rc_esp32/carrinho_rc_esp32.ino`](firmware/carrinho_rc_esp32/carrinho_rc_esp32.ino)

1. Arduino IDE 2 → **Gerenciador de placas** → instale `esp32` (Espressif), versão **3.x**.
2. Abra o `.ino`, escolha a placa **ESP32 Dev Module** e a porta COM.
3. Clique em **Carregar**. Se travar em `Connecting...`, segure o botão **BOOT** da placa.
4. No Monitor Serial (115200) deve aparecer:

```text
Carrinho RC pronto.
Motivo do ultimo reset: liga/desliga normal
Bluetooth Classico: Carrinho_ESP32
BLE anunciando como: Carrinho_ESP32
```

Nenhuma biblioteca extra: Bluetooth Clássico e BLE já vêm no pacote do ESP32.

### Ajustes no topo do código

| Constante | Padrão | Para quê |
| --- | --- | --- |
| `INVERT_LEFT` / `INVERT_RIGHT` | `true` / `false` | inverte um motor que gira ao contrário, sem mexer em fio |
| `PWM_MIN_PERCENT` | `50` | força mínima do motor (com 6 V, abaixo disso ele só zumbe) |
| `BIP_RE_LIGADO` | `true` | liga/desliga o bip de ré |
| `BIP_RE_ON_MS` / `BIP_RE_OFF_MS` | `400` / `400` | ritmo do bip de ré |
| `FAILSAFE_MS` | `350` | tempo sem comando até parar |
| `BT_NAME` / `BLE_NAME` | `Carrinho_ESP32` | nome que aparece no Bluetooth |

## Controle web

🌐 **https://vinicius-calegari.github.io/carrinho-rc/** · código em [`index.html`](index.html)

Funciona no **Chrome ou Edge** de um computador com Bluetooth (Windows, macOS) e no Chrome do Android. Não funciona no Firefox nem no iPhone, que não têm Web Bluetooth. Clique em **Conectar**, escolha `Carrinho_ESP32` e dirija pelo joystick na tela ou pelo teclado:

| Tecla | Ação |
| --- | --- |
| `W` / `S` | frente / ré |
| `W` + `A` / `W` + `D` | frente curvando para a esquerda / direita |
| `S` + `A` / `S` + `D` | ré curvando |
| `A` / `D` sozinho | gira no lugar |
| `Espaço` | STOP / LIBERAR |
| `H` | buzina |
| `L` | farol |
| `Q` / `E` | seta esquerda / direita |
| `Z` | pisca-alerta |
| `1`–`9`, `0` | velocidade máxima 10–90%, 100% |

## App de celular

📁 [`app/`](app/) · React Native com Expo e TypeScript

| Celular | Bluetooth Clássico | BLE |
| --- | --- | --- |
| Android | ✅ (pareando antes) | ✅ |
| iPhone | ❌ (a Apple não libera SPP) | ✅ |

O app usa bibliotecas nativas de Bluetooth, então **não abre no Expo Go**: é preciso gerar o app uma vez.

```bash
cd app
npm install

# Opção A — APK na nuvem (sem Android Studio, conta grátis em expo.dev)
npx eas-cli build -p android --profile preview

# Opção B — no PC, com Android Studio e o celular no USB
npx expo run:android
```

O emulador do Android **não** conecta no carrinho, porque não tem acesso ao Bluetooth real do computador. Use um celular físico ou o controle web.

| Arquivo | Conteúdo |
| --- | --- |
| [`src/protocolo.ts`](app/src/protocolo.ts) | UUIDs, comandos e a mistura "modo carro" |
| [`src/ble.ts`](app/src/ble.ts) | conexão BLE (`react-native-ble-plx`) |
| [`src/classico.ts`](app/src/classico.ts) | conexão Clássica, só Android (`react-native-bluetooth-classic`) |
| [`src/TelaConexao.tsx`](app/src/TelaConexao.tsx) | busca e lista os carrinhos (BLE e Clássico) |
| [`src/TelaControle.tsx`](app/src/TelaControle.tsx) | joystick, luzes, buzina, velocidade e STOP |
| [`src/Joystick.tsx`](app/src/Joystick.tsx) | joystick virtual |

## Protocolo de comandos

Texto puro, um comando por linha (`\n` no fim). É o mesmo no Bluetooth Clássico e no BLE.

| Comando | Efeito |
| --- | --- |
| `M:<esq>:<dir>` | velocidade de cada motor, de −100 a 100 (enviar a cada ~100 ms) |
| `S` | para, sem travar |
| `STOP` | parada de emergência, trava os motores |
| `RELEASE` | libera a trava |
| `LIGHT:0` / `LIGHT:1` | faróis |
| `LEFT:0\|1` · `RIGHT:0\|1` · `HAZARD:0\|1` | setas e pisca-alerta |
| `H` | buzina (160 ms) |
| `V:<0–100>` + `F` `B` `L` `R` | comandos simples (frente, ré, esquerda, direita) |

Respostas do carrinho: `READY`, `STOP:1`, `STOP:0`.

**BLE (Nordic UART Service):** serviço `6E400001-B5A3-F393-E0A9-E50E24DCCA9E` · escrita em `6E400002-…` · notificação em `6E400003-…`

Para testar sem app: **Serial Bluetooth Terminal** (Android) ou **nRF Connect** (Android/iOS) → enviar `LIGHT:1`, `H`, `M:60:60`. Com o failsafe, um `M:` sozinho move os motores por só 0,35 s.

## Estrutura do repositório

```text
carrinho-rc/
├── index.html                      # controle web (publicado no GitHub Pages)
├── firmware/
│   └── carrinho_rc_esp32/
│       └── carrinho_rc_esp32.ino   # firmware do ESP32
├── app/                            # app React Native (Expo + TypeScript)
│   ├── App.tsx
│   ├── app.json
│   └── src/
└── docs/
    └── MONTAGEM.md                 # guia de montagem e testes
```

## Problemas comuns

| Sintoma | O que verificar |
| --- | --- |
| Nenhum controle encontra o carrinho | Firmware gravado? Bluetooth do celular/PC ligado? Monitor Serial mostra `BLE anunciando`? |
| Motores não giram, LEDs funcionam | GND comum; jumpers ENA/ENB removidos; pilhas novas |
| Frente faz o carrinho girar | Um lado invertido: ajuste `INVERT_LEFT` / `INVERT_RIGHT` |
| Duas rodas do mesmo lado giram em sentidos opostos | Fiação de um motor invertida: troque os dois fios só desse motor |
| Virar para a direita vira para a esquerda | Motores trocados de lado: troque OUT1/OUT2 com OUT3/OUT4 |
| Só zumbe em baixa velocidade | Aumente `PWM_MIN_PERCENT` |
| ESP32 reinicia ao acelerar | Monitor Serial mostra `QUEDA DE TENSAO`: alimente o ESP32 pelo power bank |
| App fecha ao abrir | Está no Expo Go: gere o APK |
| Página não mostra a versão nova | Ctrl + F5 para limpar o cache |

## Autor

**Vinicius Calegari** · Engenharia de Controle e Automação · Turma 22A
