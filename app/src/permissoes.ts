import { PermissionsAndroid, Platform } from 'react-native';

/** Pede as permissões de Bluetooth no Android. No iOS o sistema pergunta sozinho. */
export async function pedirPermissoesBluetooth(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  const versao = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);

  const pedidas =
    versao >= 31
      ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];

  const resultado = await PermissionsAndroid.requestMultiple(pedidas);
  return pedidas.every((p) => resultado[p] === PermissionsAndroid.RESULTS.GRANTED);
}
