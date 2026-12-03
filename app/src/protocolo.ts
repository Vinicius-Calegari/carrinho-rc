// Constantes e regras compartilhadas com o firmware (carrinho_rc_esp32.ino)

export const NOME_CARRINHO = 'Carrinho_ESP32';

// Nordic UART Service
export const UUID_SERVICO = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const UUID_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // app -> carrinho (write)
export const UUID_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // carrinho -> app (notify)

export const INTERVALO_MOVIMENTO_MS = 100; // firmware para sozinho após 350 ms sem M:

export type ModoBluetooth = 'ble' | 'classico';

/** Conexão aberta com o carrinho, seja BLE ou Clássico. */
export interface Conexao {
  modo: ModoBluetooth;
  nome: string;
  /** Envia um comando (sem '\n'; o transporte acrescenta). */
  enviar(comando: string): Promise<void>;
  /** Mensagens do carrinho: READY, STOP:0, STOP:1 */
  aoReceber(cb: (mensagem: string) => void): () => void;
  aoDesconectar(cb: () => void): () => void;
  desconectar(): Promise<void>;
}

/** Dispositivo encontrado na busca, pronto para conectar. */
export interface DispositivoEncontrado {
  id: string; // BLE: id do dispositivo; Clássico: endereço MAC
  nome: string;
  modo: ModoBluetooth;
  sinal?: number;
  conectar(): Promise<Conexao>;
}

export function ehCarrinho(nome: string | null | undefined): boolean {
  return !!nome && nome.toLowerCase().includes('carrinho');
}

// Mistura "modo carro" (igual à página web)
const ZONA_GIRO = 0.2; // |y| abaixo disto = girar no lugar
const CURVA = 0.8; // virando tudo, a roda de dentro fica com 20% da de fora
const GIRO = 0.7; // velocidade do giro no lugar (70% da máxima)

/**
 * x: -1 (esquerda) a 1 (direita); y: -1 (ré) a 1 (frente); velocidade: 0..100
 * Retorna [motorEsquerdo, motorDireito] entre -100 e 100.
 * - Frente/ré + virar: as duas rodas no mesmo sentido; a de dentro da curva só desacelera.
 * - Só virar: gira no lugar.
 * - Ré virando para a direita: a traseira vai para a direita (como um carro).
 */
export function misturar(x: number, y: number, velocidade: number): [number, number] {
  x = Math.max(-1, Math.min(1, x));
  y = Math.max(-1, Math.min(1, y));
  let esq: number;
  let dir: number;
  if (Math.abs(y) < ZONA_GIRO) {
    esq = x * GIRO;
    dir = -x * GIRO;
  } else {
    const s = Math.sign(y) * Math.min(1, Math.hypot(x, y));
    const dentro = 1 - Math.abs(x) * CURVA;
    esq = s * (x < 0 ? dentro : 1);
    dir = s * (x > 0 ? dentro : 1);
  }
  // "|| 0" evita "-0"
  return [Math.round(esq * velocidade) || 0, Math.round(dir * velocidade) || 0];
}

export function comandoMovimento(esq: number, dir: number): string {
  return `M:${esq}:${dir}`;
}
