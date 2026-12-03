// Tela 1: encontrar o carrinho por BLE (Android e iOS) e/ou Clássico (Android, já pareado)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { procurarBle } from './ble';
import {
  abrirConfiguracoesBluetooth,
  classicoDisponivel,
  classicoLigado,
  listarPareados,
  pedirParaLigarBluetooth,
} from './classico';
import { pedirPermissoesBluetooth } from './permissoes';
import { Conexao, DispositivoEncontrado } from './protocolo';
import { cores } from './tema';

interface Props {
  aoConectar: (c: Conexao) => void;
}

const DURACAO_BUSCA_MS = 8000;

export default function TelaConexao({ aoConectar }: Props) {
  const [lista, setLista] = useState<DispositivoEncontrado[]>([]);
  const [procurando, setProcurando] = useState(false);
  const [conectandoId, setConectandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const pararBusca = useRef<(() => void) | null>(null);

  const adicionar = useCallback((d: DispositivoEncontrado) => {
    setLista((atual) =>
      atual.some((x) => x.id === d.id && x.modo === d.modo) ? atual : [...atual, d],
    );
  }, []);

  const procurar = useCallback(async () => {
    setErro(null);
    setLista([]);

    if (!(await pedirPermissoesBluetooth())) {
      setErro('Permissão de Bluetooth negada. Libere nas configurações do app.');
      return;
    }
    if (classicoDisponivel && !(await classicoLigado())) {
      const ligou = await pedirParaLigarBluetooth();
      if (!ligou) {
        setErro('Ligue o Bluetooth do celular.');
        return;
      }
    }

    setProcurando(true);

    // Clássico: carrinhos já pareados aparecem na hora
    if (classicoDisponivel) {
      try {
        (await listarPareados()).forEach(adicionar);
      } catch (e) {
        setErro(`Clássico: ${(e as Error).message}`);
      }
    }

    // BLE: busca por alguns segundos
    pararBusca.current?.();
    pararBusca.current = procurarBle(adicionar, (msg) => setErro(`BLE: ${msg}`));
    setTimeout(() => {
      pararBusca.current?.();
      pararBusca.current = null;
      setProcurando(false);
    }, DURACAO_BUSCA_MS);
  }, [adicionar]);

  useEffect(() => {
    procurar();
    return () => pararBusca.current?.();
  }, [procurar]);

  const conectar = async (d: DispositivoEncontrado) => {
    pararBusca.current?.();
    pararBusca.current = null;
    setProcurando(false);
    setErro(null);
    setConectandoId(`${d.modo}:${d.id}`);
    try {
      const conexao = await d.conectar();
      aoConectar(conexao);
    } catch (e) {
      setErro(`Falha ao conectar: ${(e as Error).message}`);
    } finally {
      setConectandoId(null);
    }
  };

  return (
    <View style={styles.tela}>
      <Pressable
        style={[styles.botao, (procurando || conectandoId) && styles.botaoInativo]}
        disabled={procurando || !!conectandoId}
        onPress={procurar}
      >
        {procurando ? <ActivityIndicator color="#000" /> : null}
        <Text style={styles.botaoTexto}>{procurando ? '  Procurando…' : 'Procurar carrinho'}</Text>
      </Pressable>

      {erro ? <Text style={styles.erro}>{erro}</Text> : null}

      <FlatList
        style={{ flex: 1 }}
        data={lista}
        keyExtractor={(d) => `${d.modo}:${d.id}`}
        ListEmptyComponent={
          <Text style={styles.vazio}>
            {procurando
              ? 'Procurando…'
              : 'Nenhum carrinho encontrado.\nLigue o carrinho e toque em Procurar.'}
          </Text>
        }
        renderItem={({ item }) => {
          const chave = `${item.modo}:${item.id}`;
          return (
            <Pressable
              style={styles.item}
              disabled={!!conectandoId}
              onPress={() => conectar(item)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.itemNome}>{item.nome}</Text>
                <Text style={styles.itemDetalhe}>
                  {item.modo === 'ble' ? 'BLE' : 'Bluetooth Clássico (pareado)'}
                  {item.sinal != null ? `  ·  ${item.sinal} dBm` : ''}
                </Text>
              </View>
              <View style={[styles.etiqueta, item.modo === 'ble' ? styles.etiquetaBle : styles.etiquetaClassico]}>
                <Text style={styles.etiquetaTexto}>{item.modo === 'ble' ? 'BLE' : 'CLÁSSICO'}</Text>
              </View>
              {conectandoId === chave ? <ActivityIndicator style={{ marginLeft: 8 }} color={cores.destaque} /> : null}
            </Pressable>
          );
        }}
      />

      {classicoDisponivel ? (
        <View style={styles.dica}>
          <Text style={styles.dicaTexto}>
            Para usar o modo Clássico, pareie "Carrinho_ESP32" uma vez nas configurações de Bluetooth do
            celular. O BLE não precisa de pareamento.
          </Text>
          <Pressable onPress={abrirConfiguracoesBluetooth}>
            <Text style={styles.link}>Abrir configurações de Bluetooth</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.dicaTexto}>
          {Platform.OS === 'ios' ? 'No iPhone o carrinho conecta por BLE.' : ''}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, padding: 16, gap: 12 },
  botao: {
    backgroundColor: cores.destaque,
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  botaoInativo: { opacity: 0.6 },
  botaoTexto: { color: '#000', fontSize: 16, fontWeight: '700' },
  erro: { color: cores.erro },
  vazio: { color: cores.textoFraco, textAlign: 'center', marginTop: 40, lineHeight: 22 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.cartao,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  itemNome: { color: cores.texto, fontSize: 16, fontWeight: '600' },
  itemDetalhe: { color: cores.textoFraco, marginTop: 2 },
  etiqueta: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  etiquetaBle: { backgroundColor: '#1e3a5f' },
  etiquetaClassico: { backgroundColor: '#3f2d5f' },
  etiquetaTexto: { color: cores.texto, fontSize: 11, fontWeight: '700' },
  dica: { gap: 6 },
  dicaTexto: { color: cores.textoFraco, fontSize: 13 },
  link: { color: cores.destaque, fontWeight: '600' },
});
