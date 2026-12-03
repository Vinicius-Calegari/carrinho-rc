// Conexão por Bluetooth Clássico (SPP) — só Android.
// O carrinho precisa estar pareado antes, nas configurações de Bluetooth do celular.
import { Platform } from 'react-native';
import RNBluetoothClassic, { BluetoothDevice } from 'react-native-bluetooth-classic';
import { Conexao, DispositivoEncontrado, ehCarrinho } from './protocolo';

export const classicoDisponivel = Platform.OS === 'android';

export async function classicoLigado(): Promise<boolean> {
  if (!classicoDisponivel) return false;
  try {
    return await RNBluetoothClassic.isBluetoothEnabled();
  } catch {
    return false;
  }
}

export async function pedirParaLigarBluetooth(): Promise<boolean> {
  if (!classicoDisponivel) return false;
  try {
    return await RNBluetoothClassic.requestBluetoothEnabled();
  } catch {
    return false;
  }
}

export function abrirConfiguracoesBluetooth(): void {
  if (classicoDisponivel) RNBluetoothClassic.openBluetoothSettings();
}

/** Lista os carrinhos já pareados no celular. */
export async function listarPareados(): Promise<DispositivoEncontrado[]> {
  if (!classicoDisponivel) return [];
  const pareados = await RNBluetoothClassic.getBondedDevices();
  return pareados
    .filter((d) => ehCarrinho(d.name))
    .map((d) => ({
      id: d.address,
      nome: d.name,
      modo: 'classico' as const,
      conectar: () => conectarClassico(d),
    }));
}

async function conectarClassico(dispositivo: BluetoothDevice): Promise<Conexao> {
  const jaConectado = await dispositivo.isConnected().catch(() => false);
  if (!jaConectado) {
    // delimitador '\n': cada linha do firmware vira um evento de leitura
    const ok = await dispositivo.connect({ delimiter: '\n', charset: 'ascii' });
    if (!ok) throw new Error('O carrinho não aceitou a conexão.');
  }

  const ouvintesMsg = new Set<(m: string) => void>();
  const ouvintesFim = new Set<() => void>();
  let encerrado = false;

  const subDados = dispositivo.onDataReceived((ev) => {
    const msg = String(ev.data ?? '').trim();
    if (msg) ouvintesMsg.forEach((cb) => cb(msg));
  });

  const subFim = RNBluetoothClassic.onDeviceDisconnected((ev) => {
    if (encerrado || ev.device?.address !== dispositivo.address) return;
    encerrado = true;
    subDados.remove();
    subFim.remove();
    ouvintesFim.forEach((cb) => cb());
  });

  return {
    modo: 'classico',
    nome: dispositivo.name,
    async enviar(comando) {
      await dispositivo.write(`${comando}\n`, 'ascii');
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
      subDados.remove();
      subFim.remove();
      await dispositivo.disconnect().catch(() => false);
    },
  };
}
