// Carrinho RC ESP32 — app de controle (React Native / Expo)
// Conecta por Bluetooth Low Energy (Android e iOS) ou Bluetooth Clássico (Android).
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Platform, SafeAreaView, StatusBar as RNStatusBar, StyleSheet } from 'react-native';
import TelaConexao from './src/TelaConexao';
import TelaControle from './src/TelaControle';
import { Conexao } from './src/protocolo';
import { cores } from './src/tema';

export default function App() {
  const [conexao, setConexao] = useState<Conexao | null>(null);
  const conexaoRef = useRef<Conexao | null>(null);

  const conectar = useCallback((c: Conexao) => {
    conexaoRef.current = c;
    setConexao(c);
  }, []);

  const sair = useCallback((motivo?: string) => {
    const atual = conexaoRef.current;
    conexaoRef.current = null;
    setConexao(null);
    atual?.desconectar().catch(() => {});
    if (motivo) Alert.alert('Carrinho RC', motivo);
  }, []);

  return (
    <SafeAreaView style={styles.raiz}>
      <StatusBar style="light" />
      {conexao ? (
        <TelaControle conexao={conexao} aoSair={sair} />
      ) : (
        <TelaConexao aoConectar={conectar} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
    backgroundColor: cores.fundo,
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight : 0,
  },
});
