/*
  Carrinho RC ESP32 — firmware BLE
  ---------------------------------
  Placa:   ESP32 DevKit 30 pinos (ESP32-WROOM-32) -> "ESP32 Dev Module" na Arduino IDE
  Core:    arduino-esp32 3.x (PWM com ledcAttach / ledcWrite(pino, duty))
  Link:    Bluetooth Clássico (SPP) E Bluetooth Low Energy (Nordic UART) ao mesmo tempo
           - Android: pode usar qualquer um dos dois
           - iOS: só BLE (a Apple não libera SPP)
  Partição: a padrão serve (o sketch ocupa ~85%). Se um dia passar de 100%,
            use Tools > Partition Scheme > "Huge APP (3MB No OTA/1MB SPIFFS)".

  Decisões de projeto aplicadas (doc "Carrinho RC ESP32 — Decisões de projeto"):
    1. Buzzer ativo: HIGH/LOW, desliga sozinho após 160 ms, sem delay()
    2. Polaridade dos motores: INVERT_LEFT / INVERT_RIGHT (troque false por true, sem mexer em fio)
    3. Alimentação 6 V: PWM mínimo ajustável (PWM_MIN_PERCENT) + motivo do reset no Monitor Serial
    4. LEDs: um por pino, direto no GPIO com resistor
    5. Core 3.x: ledcAttach(pino, frequência, resolução)
    6. Clássico + BLE: mesmo app em Android (qualquer modo) e iOS (BLE)
    7. STOP: trava até o comando RELEASE; soltar o joystick só para, sem travar

  Protocolo (texto, uma linha por comando, terminada em '\n'):
    M:<esq>:<dir>   motores, -100..100 (enviar a cada ~100 ms enquanto dirige)
    S               para (sem travar)
    STOP            parada de emergência, trava os motores
    RELEASE         libera a trava do STOP
    LIGHT:0|1       faróis
    LEFT:0|1        seta esquerda
    RIGHT:0|1       seta direita
    HAZARD:0|1      alerta
    H               buzina (160 ms)
    V:<0..100>      velocidade dos comandos legados F/B/L/R/S
  Respostas (notify no BLE / linha no Clássico): READY, STOP:0, STOP:1
*/

#include <Arduino.h>
#include "BluetoothSerial.h"
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <esp_system.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <string.h>
#include <stdlib.h>

#if !defined(CONFIG_BT_ENABLED) || !defined(CONFIG_BLUEDROID_ENABLED)
#error "Bluetooth Classico nao habilitado nesta configuracao do ESP32."
#endif

// ================= PINAGEM =================
// Chassi 4WD: os 2 motores de cada lado ficam em paralelo no mesmo canal do L298N.
// L298N - canal direito (OUT1/OUT2): motores dianteiro e traseiro direitos
static const int IN1 = 18;
static const int IN2 = 19;
static const int ENA = 25;  // remover o jumper ENA do L298N e ligar aqui

// L298N - canal esquerdo (OUT3/OUT4): motores dianteiro e traseiro esquerdos
static const int IN3 = 22;
static const int IN4 = 23;
static const int ENB = 26;  // remover o jumper ENB do L298N e ligar aqui

// LEDs dianteiros (farol + seta)
static const int LED_FAROL_ESQ = 15;  // GPIO15 é pino de boot: LED pode piscar ao ligar, é normal
static const int LED_FAROL_DIR = 4;

// LEDs traseiros vermelhos (freio/ré)
static const int LED_FREIO_ESQ = 33;
static const int LED_FREIO_DIR = 17;

// Buzzer ativo
static const int BUZZER = 27;

// ================= AJUSTES =================
static const char* BT_NAME  = "Carrinho_ESP32";  // nome no Bluetooth Clássico (parear no celular)
static const char* BLE_NAME = "Carrinho_ESP32";  // nome no BLE (aparece só dentro do app)

// (2) Polaridade: se um lado andar ao contrário no teste com rodas no ar, troque para true
static const bool INVERT_LEFT  = true;   // teste real: frente girava para a esquerda -> motor esquerdo invertido
static const bool INVERT_RIGHT = false;

// (3) Com 4 pilhas (6 V) o motor não gira com PWM baixo. Qualquer valor != 0 vira no mínimo isto.
static const int PWM_MIN_PERCENT = 50;

// (5) PWM do L298N
static const uint32_t PWM_FREQ_HZ = 1000;
static const uint8_t  PWM_RES_BITS = 8;  // duty 0..255

static const unsigned long FAILSAFE_MS = 350;   // sem comando de movimento -> para
static const unsigned long BLINK_MS    = 400;
static const unsigned long HORN_MS     = 160;   // (1)

// Bip de ré (como caminhão): bip... bip... enquanto anda para trás
static const bool BIP_RE_LIGADO = true;          // false = ré silenciosa
static const unsigned long BIP_RE_ON_MS  = 400;
static const unsigned long BIP_RE_OFF_MS = 400;
static const int DEADZONE = 3;

// ================= UUIDs (Nordic UART Service) =================
#define NUS_SERVICE_UUID "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define NUS_RX_UUID      "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // app -> carrinho (write)
#define NUS_TX_UUID      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // carrinho -> app (notify)

// ================= ESTADO =================
int velocidadePercentual = 65;
int motorEsquerdo = 0;
int motorDireito = 0;

bool faroisLigados = false;
bool setaEsquerda = false;
bool setaDireita = false;
bool alertaLigado = false;
bool stopTravado = false;  // (7)

unsigned long ultimoComandoMovimento = 0;
unsigned long ultimoPisca = 0;
unsigned long buzinaAte = 0;
bool estadoPisca = false;
bool estavaDeRe = false;
unsigned long inicioRe = 0;

// BLE
BLEServer* servidor = nullptr;
BLECharacteristic* caracTX = nullptr;
volatile bool conectado = false;
volatile bool acabouDeConectar = false;
volatile bool acabouDeDesconectar = false;

// Bluetooth Clássico
BluetoothSerial SerialBT;
volatile bool classicoAbriu = false;
volatile bool classicoFechou = false;
char bufferClassico[80];
size_t indiceClassico = 0;
bool descartarClassico = false;

// Comandos BLE chegam na task do Bluetooth e são processados no loop() através desta fila
struct LinhaComando { char texto[40]; };
QueueHandle_t filaComandos = nullptr;

// ================= MOTORES E LUZES TRASEIRAS =================
int percentualParaDuty(int valor) {
  valor = constrain(abs(valor), 0, 100);
  if (valor == 0) return 0;
  // 1..100 -> PWM_MIN_PERCENT..100
  const int pct = map(valor, 1, 100, PWM_MIN_PERCENT, 100);
  const int maxDuty = (1 << PWM_RES_BITS) - 1;
  return map(pct, 0, 100, 0, maxDuty);
}

// Ré = os dois lados para trás (ou um parado e o outro para trás).
// Girar no lugar (um para frente e outro para trás) não conta como ré.
bool andandoDeRe() {
  return motorEsquerdo <= 0 && motorDireito <= 0 && (motorEsquerdo + motorDireito) < 0;
}

void atualizarLuzesTraseiras() {
  const bool parado = (motorEsquerdo == 0 && motorDireito == 0);
  const bool acender = parado || andandoDeRe() || stopTravado;
  digitalWrite(LED_FREIO_ESQ, acender ? HIGH : LOW);
  digitalWrite(LED_FREIO_DIR, acender ? HIGH : LOW);
}

void controlarMotor(int valor, int pinoA, int pinoB, int pinoEN, bool inverter) {
  if (inverter) valor = -valor;

  if (valor == 0) {
    digitalWrite(pinoA, LOW);
    digitalWrite(pinoB, LOW);
    ledcWrite(pinoEN, 0);
    return;
  }
  digitalWrite(pinoA, valor > 0 ? HIGH : LOW);
  digitalWrite(pinoB, valor > 0 ? LOW : HIGH);
  ledcWrite(pinoEN, percentualParaDuty(valor));
}

void atualizarMotores(int esquerdo, int direito) {
  esquerdo = constrain(esquerdo, -100, 100);
  direito = constrain(direito, -100, 100);
  if (abs(esquerdo) < DEADZONE) esquerdo = 0;
  if (abs(direito) < DEADZONE) direito = 0;

  if (stopTravado) {  // (7) travado: nada se move
    esquerdo = 0;
    direito = 0;
  }

  motorEsquerdo = esquerdo;
  motorDireito = direito;

  controlarMotor(motorEsquerdo, IN3, IN4, ENB, INVERT_LEFT);   // OUT3/OUT4
  controlarMotor(motorDireito,  IN1, IN2, ENA, INVERT_RIGHT);  // OUT1/OUT2
  atualizarLuzesTraseiras();
}

void pararMotores() { atualizarMotores(0, 0); }

// ================= BLE: envio =================
void enviar(const char* msg) {
  if (conectado && caracTX != nullptr) {
    caracTX->setValue((uint8_t*)msg, strlen(msg));
    caracTX->notify();
  }
  if (SerialBT.hasClient()) {
    SerialBT.print(msg);
    SerialBT.print('\n');
  }
}

void enviarEstadoStop() { enviar(stopTravado ? "STOP:1" : "STOP:0"); }

// ================= ILUMINAÇÃO E BUZINA =================
void atualizarSetas() {
  const unsigned long agora = millis();
  if (agora - ultimoPisca >= BLINK_MS) {
    ultimoPisca = agora;
    estadoPisca = !estadoPisca;
  }
  const bool piscarEsq = alertaLigado || setaEsquerda;
  const bool piscarDir = alertaLigado || setaDireita;
  digitalWrite(LED_FAROL_ESQ, (piscarEsq ? estadoPisca : faroisLigados) ? HIGH : LOW);
  digitalWrite(LED_FAROL_DIR, (piscarDir ? estadoPisca : faroisLigados) ? HIGH : LOW);
}

void buzinar() {  // (1) buzzer ativo, sem delay()
  buzinaAte = millis() + HORN_MS;
  if (buzinaAte == 0) buzinaAte = 1;
  digitalWrite(BUZZER, HIGH);
}

// Buzina e bip de ré dividem o mesmo buzzer: a buzina tem prioridade
void atualizarBuzina() {
  const unsigned long agora = millis();

  if (buzinaAte != 0 && (long)(agora - buzinaAte) >= 0) buzinaAte = 0;
  const bool buzinando = (buzinaAte != 0);

  const bool deRe = BIP_RE_LIGADO && andandoDeRe();
  if (deRe && !estavaDeRe) inicioRe = agora;  // começou a ré: bipa na hora
  estavaDeRe = deRe;
  const bool bipRe = deRe && ((agora - inicioRe) % (BIP_RE_ON_MS + BIP_RE_OFF_MS)) < BIP_RE_ON_MS;

  digitalWrite(BUZZER, (buzinando || bipRe) ? HIGH : LOW);
}

// ================= PROTOCOLO =================
void processarComando(char* comando) {
  while (*comando == ' ' || *comando == '\t') comando++;
  size_t n = strlen(comando);
  while (n > 0 && (comando[n - 1] == ' ' || comando[n - 1] == '\t' || comando[n - 1] == '\r')) {
    comando[--n] = '\0';
  }
  if (n == 0) return;

  if (strncmp(comando, "M:", 2) == 0) {
    char* sep = strchr(comando + 2, ':');
    if (!sep) return;
    *sep = '\0';
    atualizarMotores(atoi(comando + 2), atoi(sep + 1));
    ultimoComandoMovimento = millis();
    return;
  }

  if (strcmp(comando, "STOP") == 0) {
    stopTravado = true;
    pararMotores();
    enviarEstadoStop();
    Serial.println("STOP travado");
    return;
  }
  if (strcmp(comando, "RELEASE") == 0 || strcmp(comando, "LIBERAR") == 0) {
    stopTravado = false;
    pararMotores();
    enviarEstadoStop();
    Serial.println("STOP liberado");
    return;
  }

  if (strncmp(comando, "V:", 2) == 0) { velocidadePercentual = constrain(atoi(comando + 2), 0, 100); return; }

  if (strcmp(comando, "LIGHT:1") == 0) { faroisLigados = true;  return; }
  if (strcmp(comando, "LIGHT:0") == 0) { faroisLigados = false; return; }

  if (strcmp(comando, "LEFT:1") == 0)  { setaEsquerda = true;  setaDireita = false; alertaLigado = false; return; }
  if (strcmp(comando, "LEFT:0") == 0)  { setaEsquerda = false; return; }
  if (strcmp(comando, "RIGHT:1") == 0) { setaDireita = true;   setaEsquerda = false; alertaLigado = false; return; }
  if (strcmp(comando, "RIGHT:0") == 0) { setaDireita = false;  return; }
  if (strcmp(comando, "HAZARD:1") == 0){ alertaLigado = true;  setaEsquerda = false; setaDireita = false; return; }
  if (strcmp(comando, "HAZARD:0") == 0){ alertaLigado = false; return; }

  if (strcmp(comando, "H") == 0) { buzinar(); return; }

  // Comandos legados
  const int v = velocidadePercentual;
  if      (strcmp(comando, "F") == 0) atualizarMotores(v, v);
  else if (strcmp(comando, "B") == 0) atualizarMotores(-v, -v);
  else if (strcmp(comando, "L") == 0) atualizarMotores(-v, v);
  else if (strcmp(comando, "R") == 0) atualizarMotores(v, -v);
  else if (strcmp(comando, "S") == 0) pararMotores();
  else return;
  ultimoComandoMovimento = millis();
}

// ================= BLE: callbacks =================
class ServidorCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override {
    conectado = true;
    acabouDeConectar = true;
  }
  void onDisconnect(BLEServer* s) override {
    conectado = false;
    acabouDeDesconectar = true;
  }
};

class RxCallbacks : public BLECharacteristicCallbacks {
  char acumulado[64];
  size_t pos = 0;

  void entregarLinha() {
    acumulado[pos] = '\0';
    if (pos > 0) {
      LinhaComando l;
      strncpy(l.texto, acumulado, sizeof(l.texto) - 1);
      l.texto[sizeof(l.texto) - 1] = '\0';
      xQueueSend(filaComandos, &l, 0);  // fila cheia: descarta (o próximo M: chega em 100 ms)
    }
    pos = 0;
  }

  void onWrite(BLECharacteristic* c) override {
    String dados = c->getValue();
    for (size_t i = 0; i < dados.length(); i++) {
      const char ch = dados[i];
      if (ch == '\n') {
        entregarLinha();
      } else if (ch != '\r') {
        if (pos < sizeof(acumulado) - 1) acumulado[pos++] = ch;
        else pos = 0;  // linha longa demais: descarta
      }
    }
    // Escrita sem '\n' no final também vale como comando completo
    if (pos > 0) entregarLinha();
  }
};

void iniciarBLE() {
  BLEDevice::init(BLE_NAME);
  servidor = BLEDevice::createServer();
  servidor->setCallbacks(new ServidorCallbacks());

  BLEService* servico = servidor->createService(NUS_SERVICE_UUID);

  caracTX = servico->createCharacteristic(NUS_TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  caracTX->addDescriptor(new BLE2902());

  BLECharacteristic* caracRX = servico->createCharacteristic(
      NUS_RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  caracRX->setCallbacks(new RxCallbacks());

  servico->start();

  BLEAdvertising* anuncio = BLEDevice::getAdvertising();
  anuncio->addServiceUUID(NUS_SERVICE_UUID);
  anuncio->setScanResponse(true);
  BLEDevice::startAdvertising();
}

// ================= BLUETOOTH CLÁSSICO =================
void eventoClassico(esp_spp_cb_event_t evento, esp_spp_cb_param_t* param) {
  if (evento == ESP_SPP_SRV_OPEN_EVT) classicoAbriu = true;
  if (evento == ESP_SPP_CLOSE_EVT) classicoFechou = true;
}

void lerBluetoothClassico() {
  while (SerialBT.available()) {
    const char c = (char)SerialBT.read();
    if (c == '\n') {
      if (!descartarClassico) {
        bufferClassico[indiceClassico] = '\0';
        processarComando(bufferClassico);
      }
      indiceClassico = 0;
      descartarClassico = false;
    } else if (c != '\r' && !descartarClassico) {
      if (indiceClassico < sizeof(bufferClassico) - 1) {
        bufferClassico[indiceClassico++] = c;
      } else {
        descartarClassico = true;  // linha longa demais: descarta até o '\n'
        indiceClassico = 0;
      }
    }
  }
}

// ================= DIAGNÓSTICO (3) =================
const char* motivoReset(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON:  return "liga/desliga normal";
    case ESP_RST_BROWNOUT: return "QUEDA DE TENSAO (brownout) - alimentacao fraca na arrancada dos motores";
    case ESP_RST_SW:       return "reinicio por software";
    case ESP_RST_PANIC:    return "erro de firmware (panic)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:      return "watchdog";
    case ESP_RST_EXT:      return "botao EN / reset externo";
    case ESP_RST_DEEPSLEEP:return "saiu do deep sleep";
    default:               return "desconhecido";
  }
}

// ================= SETUP / LOOP =================
void setup() {
  Serial.begin(115200);

  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(LED_FAROL_ESQ, OUTPUT); pinMode(LED_FAROL_DIR, OUTPUT);
  pinMode(LED_FREIO_ESQ, OUTPUT); pinMode(LED_FREIO_DIR, OUTPUT);
  pinMode(BUZZER, OUTPUT);

  // (5) Core 3.x: canal escolhido automaticamente, ledcWrite usa o pino
  ledcAttach(ENA, PWM_FREQ_HZ, PWM_RES_BITS);
  ledcAttach(ENB, PWM_FREQ_HZ, PWM_RES_BITS);

  digitalWrite(BUZZER, LOW);
  digitalWrite(LED_FAROL_ESQ, LOW);
  digitalWrite(LED_FAROL_DIR, LOW);
  pararMotores();  // acende as luzes de freio

  filaComandos = xQueueCreate(16, sizeof(LinhaComando));

  // Clássico primeiro, BLE depois: os dois rodam juntos no modo dual do ESP32
  SerialBT.register_callback(eventoClassico);
  if (!SerialBT.begin(BT_NAME)) Serial.println("ERRO ao iniciar Bluetooth Classico");
  iniciarBLE();
  ultimoComandoMovimento = millis();

  delay(50);
  Serial.println();
  Serial.println("Carrinho RC pronto.");
  Serial.print("Motivo do ultimo reset: ");
  Serial.println(motivoReset(esp_reset_reason()));
  Serial.print("Bluetooth Classico: ");
  Serial.println(BT_NAME);
  Serial.print("BLE anunciando como: ");
  Serial.println(BLE_NAME);
}

void loop() {
  // Comandos recebidos pelo BLE
  LinhaComando l;
  while (xQueueReceive(filaComandos, &l, 0) == pdTRUE) {
    processarComando(l.texto);
  }

  // Comandos recebidos pelo Bluetooth Clássico
  lerBluetoothClassico();

  if (classicoAbriu) {
    classicoAbriu = false;
    Serial.println("App conectado (Classico).");
    enviar("READY");
    enviarEstadoStop();
  }
  if (classicoFechou) {
    classicoFechou = false;
    pararMotores();  // perdeu o app -> para na hora
    indiceClassico = 0;
    Serial.println("App desconectado (Classico).");
  }

  if (acabouDeConectar) {
    acabouDeConectar = false;
    Serial.println("App conectado (BLE).");
    delay(300);  // dá tempo do app ativar as notificações
    enviar("READY");
    enviarEstadoStop();
  }

  if (acabouDeDesconectar) {
    acabouDeDesconectar = false;
    pararMotores();  // perdeu o app -> para na hora
    setaEsquerda = setaDireita = false;
    Serial.println("App desconectado (BLE). Anunciando de novo...");
    delay(200);
    BLEDevice::startAdvertising();
  }

  // Failsafe: sem M: recente, para
  if (millis() - ultimoComandoMovimento > FAILSAFE_MS) {
    if (motorEsquerdo != 0 || motorDireito != 0) pararMotores();
  }

  atualizarBuzina();
  atualizarSetas();
}
