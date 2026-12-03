// Conexão por Bluetooth Low Energy (Android e iOS)
import { BleManager, Device, State, Subscription } from 'react-native-ble-plx';
import {
  Conexao,
  DispositivoEncontrado,
  UUID_RX,
  UUID_SERVICO,
  UUID_TX,
  ehCarrinho,
} from './protocolo';

let gerenciador: BleManager | null = null;
function ble(): BleManager {
  if (!gerenciador) gerenciador = new BleManager();
  return gerenciador;
}

export async function bleLigado(): Promise<boolean> {
  return (await ble().state()) === State.PoweredOn;
}

/**
 * Procura carrinhos por BLE. Chama `aoEncontrar` para cada um (sem repetir).
 * Retorna uma função que para a busca.
 */
export function procurarBle(
  aoEncontrar: (d: DispositivoEncontrado) => void,
  aoErro: (msg: string) => void,
): () => void {
  const vistos = new Set<string>();
  const m = ble();

  // Sem filtro de UUID: alguns celulares não veem o UUID quando o nome ocupa o anúncio
  m.startDeviceScan(null, { allowDuplicates: false }, (erro, dispositivo) => {
    if (erro) {
      aoErro(erro.message);
      return;
    }
    if (!dispositivo || vistos.has(dispositivo.id)) return;
    const nome = dispositivo.localName ?? dispositivo.name;
    const anunciaServico = (dispositivo.serviceUUIDs ?? []).some(
      (u) => u.toLowerCase() === UUID_SERVICO,
    );
    if (!ehCarrinho(nome) && !anunciaServico) return;

    vistos.add(dispositivo.id);
    aoEncontrar({
      id: dispositivo.id,
      nome: nome ?? 'Carrinho_ESP32',
      modo: 'ble',
      sinal: dispositivo.rssi ?? undefined,
      conectar: () => conectarBle(dispositivo.id),
    });
  });

  return () => {
    m.stopDeviceScan();
  };
}

function paraBase64(texto: string): string {
  // comandos são ASCII puro
  return btoa(texto);
}

function deBase64(b64: string | null): string {
  if (!b64) return '';
  try {
    return atob(b64);
  } catch {
    return '';
  }
}

async function conectarBle(id: string): Promise<Conexao> {
  const m = ble();
  m.stopDeviceScan();

  let dispositivo: Device = await m.connectToDevice(id, { timeout: 15000 });
  try {
    dispositivo = await dispositivo.requestMTU(64); // Android; no iOS é ignorado
  } catch {
    // comandos cabem em 20 bytes, MTU maior é só um bônus
  }
  await dispositivo.discoverAllServicesAndCharacteristics();

  const caracteristicas = await dispositivo.characteristicsForService(UUID_SERVICO);
  const rx = caracteristicas.find((c) => c.uuid.toLowerCase() === UUID_RX);
  if (!rx) {
    await m.cancelDeviceConnection(id).catch(() => {});
    throw new Error('Serviço do carrinho não encontrado. O firmware gravado é o novo?');
  }
  const semResposta = rx.isWritableWithoutResponse;

  const ouvintesMsg = new Set<(m: string) => void>();
  const ouvintesFim = new Set<() => void>();
  let encerrado = false;

  const subNotify: Subscription = m.monitorCharacteristicForDevice(
    id,
    UUID_SERVICO,
    UUID_TX,
    (erro, c) => {
      if (erro || !c) return;
      deBase64(c.value)
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((msg) => ouvintesMsg.forEach((cb) => cb(msg)));
    },
  );

  const subFim: Subscription = m.onDeviceDisconnected(id, () => {
    if (encerrado) return;
    encerrado = true;
    subNotify.remove();
    subFim.remove();
    ouvintesFim.forEach((cb) => cb());
  });

  return {
    modo: 'ble',
    nome: dispositivo.localName ?? dispositivo.name ?? 'Carrinho_ESP32',
    async enviar(comando) {
      const dados = paraBase64(`${comando}\n`);
      if (semResposta) {
        await m.writeCharacteristicWithoutResponseForDevice(id, UUID_SERVICO, UUID_RX, dados);
      } else {
        await m.writeCharacteristicWithResponseForDevice(id, UUID_SERVICO, UUID_RX, dados);
      }
    },
    aoReceber(cb) {
      ouvintesMsg.add(cb);
      return () => ouvintesMsg.delete(cb);
    },
    aoDesconectar(cb) {
      ouvintesFim.add(cb);
      return () => ouvintesFim.delete(cb);
    },
    async desconectar() {
      encerrado = true;
      subNotify.remove();
      subFim.remove();
      await m.cancelDeviceConnection(id).catch(() => {});
    },
  };
}
